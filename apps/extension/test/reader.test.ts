import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CsfdPage } from "../src/csfd/parse.js";
import { CsfdReader, CsfdTabClosed, CsfdUnavailable } from "../src/csfd/reader.js";
import { memoryArea } from "./helpers.js";

const SEARCH: CsfdPage = { type: "search", links: [] };
function setup() {
  const open = new Map<number, { active: boolean; url?: string }>();
  let id = 10;
  const tabs = {
    create: vi.fn(async ({ url, active }: { url: string; active: boolean }) => { open.set(++id, { url, active }); return { id }; }),
    update: vi.fn(async (tabId: number, options: { url?: string }) => { if (options.url) open.get(tabId)!.url = options.url; }),
    get: vi.fn(async (tabId: number) => { const tab = open.get(tabId); if (!tab) throw new Error("No tab"); return tab; }),
    remove: vi.fn(async (tabId: number) => { open.delete(tabId); }),
  };
  const session = memoryArea();
  const onLost = vi.fn();
  return { open, tabs, session, onLost, reader: new CsfdReader(tabs, session, onLost) };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("ČSFD tab reader", () => {
  it("waits out the browser check and accepts only the page it asked for", async () => {
    const { reader, tabs } = setup();
    const result = reader.search("Duna");
    await settle();
    expect(tabs.create).toHaveBeenCalledWith({ url: "https://www.csfd.cz/hledat/?q=Duna", active: false });
    await reader.report(11, { target: "search:Duna", page: { type: "challenge" } });
    await reader.report(11, { target: "search:Starý dotaz", page: { type: "search", links: [{ id: "9", url: "", title: "Špatně", kind: "movie" }] } });
    await reader.report(99, { target: "search:Duna", page: { type: "search", links: [{ id: "9", url: "", title: "Cizí karta", kind: "movie" }] } });
    await reader.report(11, { target: "search:Duna", page: SEARCH });
    await expect(result).resolves.toEqual([]);
  });

  it("reads serially with a gap, reusing one tab", async () => {
    const { reader, tabs } = setup();
    const first = reader.search("A"); const second = reader.search("B");
    await settle();
    await reader.report(11, { target: "search:A", page: SEARCH }); await first;
    await vi.advanceTimersByTimeAsync(1_400);
    expect(tabs.update).not.toHaveBeenCalledWith(11, expect.objectContaining({ url: expect.anything() }));
    await vi.advanceTimersByTimeAsync(200);
    expect(tabs.update).toHaveBeenCalledWith(11, { url: "https://www.csfd.cz/hledat/?q=B" });
    await reader.report(11, { target: "search:B", page: SEARCH }); await second;
    expect(tabs.create).toHaveBeenCalledOnce();
  });

  it("reports denial, timeout and a closed tab as different from no results", async () => {
    const { reader, open } = setup();
    const denied = expect(reader.search("A")).rejects.toThrow(CsfdUnavailable);
    await settle(); await reader.report(11, { page: { type: "denied" } }); await denied;
    const late = expect(reader.search("B")).rejects.toThrow("včas");
    await vi.advanceTimersByTimeAsync(32_000); await late;
    const closed = expect(reader.search("C")).rejects.toThrow(CsfdTabClosed);
    await vi.advanceTimersByTimeAsync(1_500); open.delete(11); await reader.removed(11); await closed;
  });

  it("notices a tab closed between two reads and does not open another one", async () => {
    const { reader, tabs, open, onLost } = setup();
    const first = reader.search("A"); await settle();
    await reader.report(11, { target: "search:A", page: SEARCH }); await first;
    const second = expect(reader.search("B")).rejects.toThrow(CsfdTabClosed);
    await settle(); open.delete(11); await reader.removed(11); await second;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tabs.create).toHaveBeenCalledOnce();
    expect(onLost).toHaveBeenCalledOnce();
  });

  it("gives the tab up for good once the user switches to it, even during a read", async () => {
    const { reader, tabs } = setup();
    const read = expect(reader.search("A")).rejects.toThrow(CsfdTabClosed);
    await settle();
    await reader.activated(99);
    expect(await reader.owns(11)).toBe(true);
    await reader.activated(11);
    await read;
    // The user has already switched back, so the tab is inactive again.
    expect(await reader.owns(11)).toBe(false);
    await reader.close();
    expect(tabs.remove).not.toHaveBeenCalled();
    void reader.search("B").catch(() => undefined);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(tabs.create).toHaveBeenCalledTimes(2);
    expect(tabs.update).not.toHaveBeenCalledWith(11, expect.objectContaining({ url: expect.anything() }));
  });

  it("does not let a late denial of one read fail the next", async () => {
    const { reader } = setup();
    const first = expect(reader.search("A")).rejects.toThrow("včas");
    await settle();
    const second = reader.search("B");
    second.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(30_000); await first;
    // Still in the gap: nothing was requested for B yet, so no denial can be about it.
    await reader.report(11, { target: "search:A", page: { type: "denied" } });
    await reader.report(11, { page: { type: "denied" } });
    await vi.advanceTimersByTimeAsync(1_500);
    await reader.report(11, { target: "search:A", page: { type: "denied" } });
    await reader.report(11, { target: "search:B", page: SEARCH });
    await expect(second).resolves.toEqual([]);
  });

  it("finds its tab again after a service-worker restart", async () => {
    const { reader, tabs, session } = setup();
    void reader.search("A").catch(() => undefined); await settle();
    const restarted = new CsfdReader(tabs, session);
    expect(await restarted.owns(11)).toBe(true);
    await restarted.close();
    expect(tabs.remove).toHaveBeenCalledWith(11);
  });

  it.each([{ active: true, url: "https://www.csfd.cz/film/1/" }, { active: false, url: "https://example.com/" }])("leaves a tab alone once the user took it over: %o", async (state) => {
    const { reader, tabs, open } = setup();
    const first = reader.search("A"); await settle();
    await reader.report(11, { target: "search:A", page: SEARCH }); await first;
    open.set(11, state);
    await reader.close();
    expect(tabs.remove).not.toHaveBeenCalled();
    expect(await reader.owns(11)).toBe(false);
  });
});
