import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveTitle } from "../src/csfd/lookup.js";
import type { SearchLink } from "../src/csfd/parse.js";
import { CsfdUnavailable } from "../src/csfd/reader.js";
import { DAY, RatingStore } from "../src/csfd/store.js";
import type { RatingCandidate } from "../src/types.js";
import { memoryArea, opened } from "./helpers.js";

const film = (id: string, title: string, year: number, extra: Partial<RatingCandidate> = {}): RatingCandidate => ({ sourceId: id, sourceUrl: `https://www.csfd.cz/film/${id}/prehled/`, canonicalTitle: title, year, kind: "movie", evidence: [], rating: { value: 70, fetchedAt: "2026-12-01T00:00:00.000Z" }, ...extra });
const link = (id: string, title: string, year: number): SearchLink => ({ id, title, year, kind: "movie", url: `https://www.csfd.cz/film/${id}/prehled/` });
const films = [film("12363", "Strážce zákona", 1971, { originalTitle: "Lawman" }), film("228849", "Strážce zákona", 2008, { originalTitle: "MR 73" })];
let now = 0; let store: RatingStore;
const reader = { search: vi.fn(), detail: vi.fn() };
beforeEach(() => {
  now = DAY; store = new RatingStore(memoryArea(), () => now); vi.resetAllMocks();
  reader.detail.mockImplementation(async (url: string) => films.find((item) => item.sourceUrl === url)!);
});
const title = opened("Strážce zákona", { originalTitle: "Mr 73", year: 2008 });

describe("title lookup", () => {
  it("falls back to the Czech name and never picks Lawman (1971)", async () => {
    reader.search.mockImplementation(async (name: string) => name === "Mr 73" ? [] : [link("12363", "Strážce zákona", 1971), link("228849", "Strážce zákona", 2008)]);
    await resolveTitle(title, false, store, reader);
    expect((await store.cached(title)).candidates[0]?.sourceId).toBe("228849");
    expect(reader.detail).toHaveBeenCalledOnce();
    await resolveTitle(title, false, store, reader);
    expect(reader.search).toHaveBeenCalledTimes(2);
  });
  describe("results listed under their Czech name only", () => {
    const strach = film("32437", "Strach nad městem", 1975, { originalTitle: "Peur sur la ville", aliases: ["Fear over the City"] });
    const dunes = [film("8", "Duna", 2021, { aliases: ["Dune"] }), film("9", "Duna", 1984, { aliases: ["Dune"] })];
    beforeEach(() => reader.detail.mockImplementation(async (url: string) => [strach, ...dunes, film("7", "Něco jiného", 1975)].find((item) => item.sourceUrl === url)!));

    it("verifies the other names on the film page", async () => {
      reader.search.mockResolvedValue([link("7", "Něco jiného", 1975), link("32437", "Strach nad městem", 1975)]);
      const fear = opened("Fear over the City", { originalTitle: "Peur sur la ville", year: 1975 });
      await resolveTitle(fear, false, store, reader);
      expect((await store.cached(fear)).candidates[0]).toMatchObject({ sourceId: "32437", evidence: [] });
    });
    it("marks equal translated names without a year as uncertain", async () => {
      reader.search.mockResolvedValue([link("8", "Duna", 2021), link("9", "Duna", 1984)]);
      await resolveTitle(opened("Dune"), false, store, reader);
      expect((await store.cached(opened("Dune"))).candidates[0]).toMatchObject({ sourceId: "8", evidence: ["ambiguous"] });
    });
    it("checks only a few unrelated results and none of the wrong year", async () => {
      reader.search.mockResolvedValue(Array.from({ length: 9 }, () => link("7", "Něco jiného", 1975)).map((item, i) => ({ ...item, id: String(100 + i) })));
      await resolveTitle(opened("Fear", { year: 2020 }), false, store, reader);
      expect(reader.detail).not.toHaveBeenCalled();
      await resolveTitle(opened("Fear", { year: 1975 }), false, store, reader);
      expect(reader.detail).toHaveBeenCalledTimes(2);
    });
  });
  it("refreshes a known film without searching again, and keeps the old rating on failure", async () => {
    reader.search.mockResolvedValue([link("228849", "MR 73", 2008)]);
    await resolveTitle(title, false, store, reader);
    now += DAY;
    reader.detail.mockRejectedValueOnce(new CsfdUnavailable("x"));
    await expect(resolveTitle(title, false, store, reader)).rejects.toThrow(CsfdUnavailable);
    expect((await store.cached(title)).candidates[0]?.rating?.value).toBe(70);
    await resolveTitle(title, false, store, reader);
    expect(reader.search).toHaveBeenCalledOnce();
    expect((await store.cached(title)).settled).toBe(true);
  });
  it("remembers only a real miss, and a click searches again", async () => {
    reader.search.mockRejectedValueOnce(new CsfdUnavailable("x"));
    await expect(resolveTitle(title, false, store, reader)).rejects.toThrow();
    expect((await store.cached(title)).settled).toBe(false);
    reader.search.mockResolvedValue([]);
    await resolveTitle(title, false, store, reader);
    expect((await store.cached(title)).settled).toBe(true);
    const calls = reader.search.mock.calls.length;
    await resolveTitle(title, false, store, reader);
    expect(reader.search).toHaveBeenCalledTimes(calls);
    await resolveTitle(title, true, store, reader);
    expect(reader.search.mock.calls.length).toBeGreaterThan(calls);
  });
});
