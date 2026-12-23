import { beforeEach, describe, expect, it } from "vitest";
import { DAY, RatingStore } from "../src/csfd/store.js";
import type { RatingCandidate } from "../src/types.js";
import { detected, memoryArea, opened } from "./helpers.js";

const film: RatingCandidate = { sourceId: "1", sourceUrl: "https://www.csfd.cz/film/1/prehled/", canonicalTitle: "Duna", kind: "movie", year: 2021, rating: { value: 83, fetchedAt: "2026-12-01T00:00:00.000Z" }, evidence: [] };
let now = 0;
let area = memoryArea();
let store = new RatingStore(area, () => now);
beforeEach(() => { now = 1_000_000; area = memoryArea(); store = new RatingStore(area, () => now); });

describe("rating store", () => {
  it("shares matches between providers and survives a restart", async () => {
    await store.saveDetail(film);
    await store.saveMatch(detected("Duna"), film, false);
    const restarted = new RatingStore(area, () => now);
    expect(await restarted.cached(detected("DUNA", { provider: "max" }))).toMatchObject({ settled: true, candidates: [{ sourceId: "1" }] });
  });
  it("keeps showing an old rating with its original timestamp once it needs a refresh", async () => {
    await store.saveDetail(film);
    await store.saveMatch(detected("Duna"), film, false);
    now += DAY;
    expect(await store.cached(detected("Duna"))).toMatchObject({ settled: false, candidates: [{ rating: { value: 83, fetchedAt: "2026-12-01T00:00:00.000Z" } }] });
  });
  it("retries a missing title after twelve hours", async () => {
    await store.saveMissing(detected("Nic"));
    expect(await store.cached(detected("Nic"))).toMatchObject({ settled: true, candidates: [] });
    now += DAY / 2;
    expect((await store.cached(detected("Nic"))).settled).toBe(false);
  });
  it("does not let strict and lenient lookups poison each other", async () => {
    await store.saveMissing(opened("Most"));
    expect((await store.cached(detected("Most"))).settled).toBe(false);
    const series = { ...film, kind: "series" as const };
    await store.saveDetail(series);
    await store.saveMatch(detected("Most"), series, false);
    expect((await store.cached(detected("Most"))).candidates[0]?.evidence).toContain("kind-mismatch");
    expect(await store.cached(opened("Most"))).toMatchObject({ settled: true, candidates: [] });
  });
  it("reuses what an opened title found for its card on list pages", async () => {
    await store.saveDetail(film);
    await store.saveMatch(opened("Duna"), film, false);
    expect(await store.cached(detected("Duna"))).toMatchObject({ settled: true, candidates: [{ sourceId: "1" }] });
  });
  it("keeps manual corrections to their provider, across metadata changes and cache clearing", async () => {
    await store.saveDetail(film);
    await store.saveManual(detected("Duna", { providerContentId: "80" }), film);
    expect((await store.cached(detected("Dune", { providerContentId: "80", year: 1984 }))).candidates[0]?.evidence).toContain("manual");
    expect((await store.cached(detected("Duna", { provider: "max", providerContentId: "80" }))).candidates).toEqual([]);
    await store.clearCache();
    expect(await store.cached(detected("Duna", { providerContentId: "80" }))).toMatchObject({ settled: false, ref: { id: "1" } });
  });
});
