import { describe, expect, it } from "vitest";
import { accepts, bestCandidate, pickLinks, scoreCandidate } from "../src/matching.js";
import type { SearchLink } from "../src/csfd/parse.js";
import type { MediaKind, RatingCandidate } from "../src/types.js";
import { detected, opened } from "./helpers.js";

const candidate = (title: string, year: number, extra: Partial<RatingCandidate> = {}): RatingCandidate => ({
  sourceId: title, sourceUrl: "https://www.csfd.cz/film/1/", canonicalTitle: title, year, kind: "movie", evidence: [], ...extra,
});
const link = (id: string, title: string, year?: number, kind: MediaKind = "movie"): SearchLink => ({ id, url: `https://www.csfd.cz/film/${id}/prehled/`, title, year, kind });

describe("candidate matching", () => {
  it("prefers the title and year match and marks uncertain results", () => {
    const result = bestCandidate(detected("Duna: Část druhá", { year: 2024 }), [candidate("Duna Část druhá", 2024), candidate("Duna", 2021)]);
    expect(result?.candidate.year).toBe(2024);
    expect(result?.uncertain).toBe(false);
  });
  it("uses original titles and aliases", () => {
    expect(bestCandidate(detected("Mr 73", { year: 2008 }), [candidate("Strážce zákona", 2008, { originalTitle: "MR 73" })])).toMatchObject({ confidence: 1, uncertain: false });
    expect(bestCandidate(detected("Fear over the City"), [candidate("Strach nad městem", 1975, { aliases: ["Fear over the City"] })])?.uncertain).toBe(false);
  });
  it("trusts manual matches and always doubts ambiguous ones", () => {
    expect(bestCandidate(detected("Úplně jiný"), [candidate("Duna", 2021, { evidence: ["manual"] })])?.uncertain).toBe(false);
    for (const evidence of ["ambiguous", "kind-mismatch"]) expect(bestCandidate(detected("Duna", { year: 2021 }), [candidate("Duna", 2021, { evidence: [evidence] })])?.uncertain).toBe(true);
  });
  it("does not consider two titles without latin letters equal", () => {
    expect(scoreCandidate("Сталкер", undefined, "七人の侍", undefined)).toBe(0);
  });
});

describe("choosing search results", () => {
  it("keeps Strážce zákona (2008) apart from Lawman (1971)", () => {
    const title = opened("Strážce zákona", { originalTitle: "Mr 73", year: 2008 });
    expect(pickLinks(title, [link("12363", "Strážce zákona", 1971), link("228849", "MR 73", 2008)]).links.map(({ id }) => id)).toEqual(["228849"]);
  });
  it("is strict about kind for opened titles, lenient for exact names on cards", () => {
    const links = [link("1", "Most!", 2019, "series"), link("2", "Most přes řeku", 2010, "series")];
    expect(pickLinks(opened("Most!"), links).links).toEqual([]);
    expect(pickLinks(detected("Most!"), links).links.map(({ id }) => id)).toEqual(["1"]);
    expect(accepts(opened("Most!"), candidate("Most!", 2019, { kind: "series" }))).toBe(false);
    expect(accepts(detected("Most!"), candidate("Most!", 2019, { kind: "series" }))).toBe(true);
  });
  it("accepts a series for an opened title whose kind is only a guess", () => {
    expect(pickLinks(opened("Most!", { kindKnown: false }), [link("1", "Most!", 2019, "series")]).links).toHaveLength(1);
  });
  it("flags a film and a series of the same name when the kind is a guess", () => {
    const links = [link("1", "Fargo", 1996), link("2", "Fargo", 2014, "series")];
    expect(pickLinks(detected("Fargo"), links).ambiguous).toBe(true);
    expect(pickLinks(opened("Fargo"), links).ambiguous).toBe(false);
  });
  it("prefers the guessed kind and flags identical names without a year", () => {
    const links = [link("1", "Duna", 2000, "series"), link("2", "Duna", 2021), link("3", "Duna", 1984)];
    expect(pickLinks(detected("Duna"), links)).toMatchObject({ ambiguous: true, links: [{ id: "2" }, { id: "3" }, { id: "1" }] });
    expect(pickLinks(detected("Duna", { year: 2021 }), links).ambiguous).toBe(false);
  });
});
