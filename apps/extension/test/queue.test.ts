import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveTitle } from "../src/csfd/lookup.js";
import { LookupQueue, SLOW_GAP_MS } from "../src/csfd/queue.js";
import { CsfdTabClosed, CsfdUnavailable, CsfdUnexpectedPage } from "../src/csfd/reader.js";
import { RatingStore } from "../src/csfd/store.js";
import type { TabState } from "../src/tab-state.js";
import type { DetectedTitle } from "../src/types.js";
import { detected, memoryArea, opened } from "./helpers.js";

function setup(session = memoryArea()) {
  const store = new RatingStore(memoryArea());
  const asked: string[] = [];
  const states = new Map<number, TabState>();
  const save = async (title: DetectedTitle) => {
    const film = { sourceId: title.title, sourceUrl: "https://www.csfd.cz/film/1/", canonicalTitle: title.title, kind: title.kind, evidence: [], rating: { value: 70, fetchedAt: "2026-12-01T00:00:00.000Z" } };
    await store.saveDetail(film); await store.saveMatch(title, film, false);
  };
  const resolve = vi.fn(async (title: DetectedTitle) => { asked.push(title.title); await save(title); });
  const idle = vi.fn(async () => undefined);
  const queue = new LookupQueue({ store, session, resolve, idle, publish: async (tabId, state) => { states.set(tabId, state); } });
  const status = (name: string, tabId = 1) => { const state = states.get(tabId)!; return state.results[state.titles.findIndex(({ title }) => title === name)]?.status; };
  return { queue, resolve, idle, asked, states, status, save };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe("lookup queue", () => {
  it("stops searching when a card and an opened title disagree about the kind", async () => {
    const store = new RatingStore(memoryArea());
    const series = { sourceId: "1", sourceUrl: "https://www.csfd.cz/film/1/prehled/", canonicalTitle: "X", kind: "series" as const, evidence: [] };
    const reader = { search: vi.fn(async () => [{ id: "1", url: series.sourceUrl, title: "X", kind: "series" as const }]), detail: vi.fn(async () => series) };
    const queue = new LookupQueue({ store, session: memoryArea(), resolve: (title, force) => resolveTitle(title, force, store, reader), idle: async () => undefined, publish: async () => undefined });
    await queue.show(1, [detected("X")]); await pass(SLOW_GAP_MS);
    await queue.show(2, [opened("X")]);
    await pass(SLOW_GAP_MS * 12);
    expect(reader.search).toHaveBeenCalledTimes(2);
  });

  it("answers at once from the cache, then loads the opened title before the list, slowly", async () => {
    const { queue, asked, save, status } = setup();
    await save(detected("Známý"));
    const state = await queue.show(1, [detected("Známý"), detected("A"), detected("B"), opened("Otevřený")]);
    expect(state.results[0]).toMatchObject({ status: "ready", candidates: [{ rating: { value: 70 } }] });
    await pass();
    expect(asked).toEqual(["Otevřený", "A"]);
    expect(status("B")).toBe("queued");
    await pass(SLOW_GAP_MS - 100); expect(asked).toHaveLength(2);
    await pass(200); expect(asked).toEqual(["Otevřený", "A", "B"]);
  });

  it("lets a click skip the queue", async () => {
    const { queue, asked, status } = setup();
    const c = detected("C");
    await queue.show(1, [detected("A"), detected("B"), c]); await pass();
    await queue.prioritize(c); await pass();
    expect(asked).toEqual(["A", "C"]);
    expect(status("C")).toBe("ready");
  });

  it("does not look up a home page heading until clicked", async () => {
    const { queue, asked, status } = setup();
    const heading = opened("Netflix", { titlePage: false });
    await queue.show(1, [heading]); await pass(60_000);
    expect(asked).toEqual([]); expect(status("Netflix")).toBe("idle");
    await queue.prioritize(heading); await pass();
    expect(asked).toEqual(["Netflix"]);
  });

  it("does not lose work when the page refreshes its titles, and drops titles nobody shows", async () => {
    const { queue, asked } = setup();
    await queue.show(1, [detected("A"), detected("B"), detected("C")]); await pass();
    for (let i = 0; i < 4; i++) { await queue.show(1, [detected("B")]); await pass(SLOW_GAP_MS / 4); }
    await pass(SLOW_GAP_MS * 3);
    expect(asked).toEqual(["A", "B"]);
  });

  it("asks once for a title shown in two tabs and updates both", async () => {
    const { queue, asked, status } = setup();
    await queue.show(1, [opened("A")]); await queue.show(2, [opened("A")]); await pass();
    expect(asked).toEqual(["A"]);
    expect([status("A", 1), status("A", 2)]).toEqual(["ready", "ready"]);
  });

  it("backs off for everyone when ČSFD is unavailable, also after a restart, but obeys a click", async () => {
    const session = memoryArea();
    const { queue, resolve, status, states, idle } = setup(session);
    const a = opened("A");
    resolve.mockRejectedValueOnce(new CsfdUnavailable("ČSFD odmítlo přístup."));
    await queue.show(1, [a, detected("B")]); await pass(29_000);
    expect(resolve).toHaveBeenCalledOnce();
    expect(states.get(1)?.error).toBe("ČSFD odmítlo přístup.");
    expect(status("A")).toBe("unavailable");
    expect(idle).toHaveBeenCalled();
    const restarted = setup(session);
    await restarted.queue.show(1, [a]); await pass();
    expect(restarted.resolve).not.toHaveBeenCalled();
    await restarted.queue.prioritize(a); await pass();
    expect(restarted.status("A")).toBe("ready");
    expect(restarted.states.get(1)?.error).toBeUndefined();
  });

  it("retries by itself after the back-off", async () => {
    const { queue, resolve, status } = setup();
    resolve.mockRejectedValueOnce(new CsfdUnavailable("x"));
    await queue.show(1, [opened("A")]); await pass(31_000);
    expect(status("A")).toBe("ready");
  });

  it("does not let one unreadable title block the others", async () => {
    const { queue, resolve, asked, status } = setup();
    resolve.mockRejectedValueOnce(new CsfdUnexpectedPage());
    await queue.show(1, [opened("A"), detected("B")]); await pass(31_000);
    expect(asked).toEqual(["B"]); expect(status("A")).toBe("unavailable");
  });

  it("stops loading the list when the user closes the ČSFD tab, until the next click", async () => {
    const { queue, resolve, asked, status } = setup();
    const b = detected("B");
    resolve.mockRejectedValueOnce(new CsfdTabClosed("x"));
    await queue.show(1, [detected("A"), b, detected("C")]); await pass(120_000);
    expect(asked).toEqual([]); expect(status("B")).toBe("idle");
    await queue.prioritize(b); await pass(SLOW_GAP_MS + 100);
    expect(asked).toEqual(["B", "C"]);
  });

  it("also stops when the tab is lost between two titles, but not when nothing is waiting", async () => {
    const { queue, asked, status } = setup();
    await queue.show(1, [detected("A"), detected("B")]); await pass(1_000);
    queue.tabLost(); await pass(SLOW_GAP_MS * 3);
    expect(asked).toEqual(["A"]); expect(status("B")).toBe("idle");
    // Closing a tab also reaches the queue as `forget`, and the loss can arrive while it is choosing work.
    const busy = setup();
    await busy.queue.show(1, [detected("A"), detected("B")]); await pass(1_000);
    busy.queue.forget(99); void busy.queue.pump(); busy.queue.tabLost(); await pass(SLOW_GAP_MS * 3);
    expect(busy.asked).toEqual(["A"]);
    const other = setup();
    await other.queue.show(1, [detected("A")]); await pass(1_000);
    other.queue.tabLost();
    await other.queue.show(1, [detected("C")]); await pass(SLOW_GAP_MS);
    expect(other.asked).toEqual(["A", "C"]);
  });

  it("stays stopped after a service-worker restart, until a click or a new visit", async () => {
    const session = memoryArea();
    const { queue, resolve } = setup(session);
    const a = opened("A"); const b = detected("B");
    resolve.mockRejectedValueOnce(new CsfdTabClosed("x"));
    await queue.show(1, [a, b], "u"); await pass(1_000);

    const restarted = setup(session);
    await restarted.queue.show(1, [a, b], "u"); await pass(SLOW_GAP_MS * 3);
    expect(restarted.asked).toEqual([]);
    expect([restarted.status("A"), restarted.status("B")]).toEqual(["unavailable", "idle"]);
    await restarted.queue.prioritize(b); await pass();
    expect(restarted.asked).toEqual(["B"]);

    const visited = setup(session);
    await visited.queue.show(1, [a], "u"); await pass();
    expect(visited.asked).toEqual([]);
    visited.queue.forget(1);
    await visited.queue.show(1, [a], "u"); await pass();
    expect(visited.asked).toEqual(["A"]);
  });

  it("resumes the list when a title is opened, even one with a cached rating, but not on a resend", async () => {
    const session = memoryArea();
    const { queue, resolve } = setup(session);
    const known = opened("Známý"); const b = detected("B");
    resolve.mockRejectedValueOnce(new CsfdTabClosed("x"));
    await queue.show(1, [detected("A")], "list"); await pass(1_000);

    const restarted = setup(session);
    await restarted.save(known);
    await restarted.queue.show(1, [b], "list"); await pass(SLOW_GAP_MS);
    expect(restarted.asked).toEqual([]);
    await restarted.queue.show(1, [known, b], "film"); await pass(SLOW_GAP_MS);
    expect(restarted.asked).toEqual(["B"]);

    // Paused on the title page itself: its resends change nothing, coming back to it does.
    const c = detected("C"); const d = detected("D");
    await restarted.queue.show(1, [known, c, d], "film"); await pass(1_000);
    restarted.queue.tabLost();
    await restarted.queue.show(1, [known, c, d], "film"); await pass(SLOW_GAP_MS * 2);
    expect(restarted.asked).toEqual(["B", "C"]);
    restarted.queue.forget(1);
    await restarted.queue.show(1, [known, d], "film"); await pass(SLOW_GAP_MS);
    expect(restarted.asked).toEqual(["B", "C", "D"]);
  });

  it("does not retry an unreadable title because two pages show it", async () => {
    const { queue, resolve } = setup();
    resolve.mockRejectedValue(new CsfdUnexpectedPage());
    await queue.show(1, [opened("A")], "u"); await queue.show(2, [opened("A")], "v"); await pass(60_000);
    await queue.show(1, [opened("A")], "u"); await queue.show(2, [opened("A")], "v"); await pass(60_000);
    queue.forget(2); await pass(60_000);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("closes the ČSFD tab only after the work is done", async () => {
    const { queue, idle } = setup();
    await queue.show(1, [detected("A"), detected("B")]); await pass(SLOW_GAP_MS - 1);
    expect(idle).not.toHaveBeenCalled();
    await pass(6_000); expect(idle).toHaveBeenCalledOnce();
  });
});
