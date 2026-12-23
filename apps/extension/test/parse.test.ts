import { describe, expect, it } from "vitest";
import { filmRef, readCsfdPage, targetOf } from "../src/csfd/parse.js";
import { documentOf, fixture } from "./helpers.js";

const SEARCH = "https://www.csfd.cz/hledat/?q=Helsinsk%C3%BD%20syndrom";
const read = (html: string, url: string) => readCsfdPage(documentOf(html), url);

describe("ČSFD pages", () => {
  it("distinguishes the series from its episodes in search results", () => {
    const { page, target } = read('<div class="search-results"></div><div id="series"><h3><a href="/film/1224558-helsinsky-syndrom/prehled/">Helsinský syndrom</a> (2022) (seriál)</h3><h3><a href="/film/1224558-helsinsky-syndrom/1588090-alkuviikko/prehled/">Helsinský syndrom - Alkuviikko</a> (2024) (epizoda)</h3></div>', SEARCH);
    expect(target).toBe("search:Helsinský syndrom");
    expect(page).toEqual({ type: "search", links: [
      { id: "1224558", url: "https://www.csfd.cz/film/1224558-helsinsky-syndrom/prehled/", title: "Helsinský syndrom", year: 2022, kind: "series" },
      { id: "1588090", url: "https://www.csfd.cz/film/1224558-helsinsky-syndrom/1588090-alkuviikko/prehled/", title: "Helsinský syndrom - Alkuviikko", year: 2024, kind: "episode" },
    ] });
  });

  it.each([
    ["helsinki", "1224558", "Helsinský syndrom", "Helsinki-syndrooma", "Helsinki Syndrome", 2022, "series", 78, 45],
    ["strach", "32437", "Strach nad městem", "Peur sur la ville", "Fear over the City", 1975, "movie", 76, 5375],
  ])("reads metadata and aliases for %s", (name, id, title, originalTitle, alias, year, kind, value, votes) => {
    const report = read(fixture(name), `https://www.csfd.cz/film/${id}/prehled/`);
    expect(report.target).toBe(`film:${id}`);
    expect(report.page).toMatchObject({ type: "detail", candidate: { sourceId: id, canonicalTitle: title, originalTitle, aliases: [alias], year, kind, rating: { value, votes } } });
  });

  it("treats the Anubis check as a challenge, never as an empty result", () => {
    const html = '<title>Making sure you&#39;re not a bot!</title><script id="anubis_challenge" type="application/json">{"rules":{}}</script><h1>Making sure you\'re not a bot!</h1><p>50%</p>';
    expect(read(html, SEARCH).page).toEqual({ type: "challenge" });
    expect(read(html, "https://www.csfd.cz/film/32437/prehled/").page).toEqual({ type: "challenge" });
  });

  it("recognizes denial, and does not mistake an unexpected page for no results", () => {
    expect(read("<h1>Jejda!</h1>Přístup zamítnut: kód chyby 123.", SEARCH).page).toEqual({ type: "denied" });
    expect(read('<script id="anubis_version" type="application/json">"v1"</script><h1>Oh noes!</h1>', SEARCH).page).toEqual({ type: "denied" });
    const metadata = '<script type="application/ld+json">{"@type":"WebSite","name":"ČSFD"}</script>';
    expect(read(`${metadata}<h1>Přístup zamítnut</h1>`, SEARCH).page).toEqual({ type: "denied" });
    expect(read(`${metadata}<h1>Chyba serveru</h1>`, SEARCH).page).toEqual({ type: "unknown" });
    expect(read("<h1>500</h1>", SEARCH).page).toEqual({ type: "unknown" });
    expect(read('<div class="search-results"></div>', SEARCH).page).toEqual({ type: "search", links: [] });
  });

  it("does not call a film named like a denial message denied", () => {
    const html = fixture("strach").replaceAll("Strach nad městem", "Access denied");
    expect(read(html, "https://www.csfd.cz/film/32437/prehled/").page.type).toBe("detail");
  });

  it("identifies films by the innermost id and accepts only ČSFD film links", () => {
    expect(filmRef("https://www.csfd.cz/film/12-serial/34-dil/recenze/?x=1")).toEqual({ id: "34", url: "https://www.csfd.cz/film/12-serial/34-dil/prehled/" });
    expect(filmRef("https://www.csfd.cz/film/32437-strach/")).toEqual({ id: "32437", url: "https://www.csfd.cz/film/32437-strach/prehled/" });
    for (const bad of ["http://www.csfd.cz/film/1/", "https://www.csfd.cz.evil.test/film/1/", "https://u:p@www.csfd.cz/film/1/", "https://www.csfd.cz/uzivatel/1/", "nonsense"]) expect(filmRef(bad)).toBeUndefined();
    expect(targetOf("https://www.csfd.cz/")).toBeUndefined();
  });
});
