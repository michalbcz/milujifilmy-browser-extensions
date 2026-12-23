import type { MediaKind, RatingCandidate } from "../types.js";

export interface SearchLink { id: string; url: string; title: string; year?: number; kind: MediaKind; }

export type CsfdPage =
  | { type: "search"; links: SearchLink[] }
  | { type: "detail"; candidate: RatingCandidate }
  /** The browser check: it finishes and navigates to the requested page by itself. */
  | { type: "challenge" }
  | { type: "denied" }
  | { type: "unknown" };

/** `target` says which request the page answers, so a late page cannot answer the wrong one. */
export interface CsfdReport { target?: string; page: CsfdPage; }

const ORIGIN = "https://www.csfd.cz";

export function searchUrl(title: string): string {
  return `${ORIGIN}/hledat/?q=${encodeURIComponent(title)}`;
}

/** Episodes and seasons live below their series (`/film/1-series/2-episode/`): the innermost id counts. */
export function filmRef(value: string): { id: string; url: string } | undefined {
  if (!URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.origin !== ORIGIN || url.username || url.password) return undefined;
  const match = url.pathname.match(/^(\/film\/(\d+)(?:-[^/]*)?(?:\/(\d+)(?:-[^/]*)?)?)(?:\/|$)/);
  return match ? { id: match[3] ?? match[2]!, url: `${ORIGIN}${match[1]}/prehled/` } : undefined;
}

export function targetOf(value: string): string | undefined {
  const film = filmRef(value);
  if (film) return `film:${film.id}`;
  const url = new URL(value);
  const query = url.searchParams.get("q");
  return url.pathname.startsWith("/hledat") && query ? `search:${query}` : undefined;
}

function parseSearch(document: Document): SearchLink[] {
  return [...document.querySelectorAll("#films h3 a[href^='/film/'], #series h3 a[href^='/film/']")].flatMap((link) => {
    const ref = filmRef(new URL(link.getAttribute("href")!, ORIGIN).href);
    if (!ref) return [];
    const text = link.closest("h3")?.textContent ?? "";
    return [{
      ...ref, title: (link.textContent ?? "").trim(),
      year: Number(text.match(/\((\d{4})\)/)?.[1]) || undefined,
      kind: /epizoda/.test(text) ? "episode" as const : /seriál|série/.test(text) ? "series" as const : "movie" as const,
    }];
  });
}

const DETAIL_KINDS: Record<string, MediaKind> = { Movie: "movie", TVSeries: "series", TVEpisode: "episode" };

function parseDetail(document: Document, ref: { id: string; url: string }): RatingCandidate | undefined {
  for (const node of document.querySelectorAll("script[type='application/ld+json']")) {
    try {
      const data = JSON.parse(node.textContent ?? "");
      const kind = DETAIL_KINDS[data?.["@type"]];
      if (!data?.name || !kind) continue;
      const names = [...document.querySelectorAll(".film-names li")].map((item) => {
        const name = item.cloneNode(true) as Element;
        name.querySelectorAll("span").forEach((span) => span.remove());
        return (name.textContent ?? "").trim().replace(/\s+/g, " ");
      }).filter(Boolean);
      const year = Number(String(data.dateCreated ?? "").slice(0, 4));
      const percent = document.querySelector(".film-rating-average, .rating-average")?.textContent?.match(/\b(100|[1-9]?\d)\s*%/)?.[1];
      const votes = Number(data.aggregateRating?.ratingCount);
      return {
        sourceId: ref.id, sourceUrl: ref.url, canonicalTitle: String(data.name), originalTitle: names[0], aliases: names.slice(1),
        year: year >= 1888 && year <= 2100 ? year : undefined, kind,
        rating: percent === undefined ? undefined : { value: Number(percent), votes: Number.isInteger(votes) && votes >= 0 ? votes : undefined, fetchedAt: new Date().toISOString() },
        evidence: [],
      };
    } catch { /* Ignore unrelated or invalid JSON-LD. */ }
  }
  return undefined;
}

function readPage(document: Document, url: string, target: string | undefined): CsfdPage {
  const check = document.querySelector("#anubis_challenge, #anubis_version");
  if (!check) {
    const ref = filmRef(url);
    const candidate = ref && parseDetail(document, ref);
    if (candidate) return { type: "detail", candidate };
    // Without this marker an unexpected page would look like "nothing found".
    if (target?.startsWith("search:") && document.querySelector("[class*='search-results'], script[type='application/ld+json'], #films, #series")) {
      return { type: "search", links: parseSearch(document) };
    }
  }
  if (/Oh noes!|Přístup zamítnut|Access denied/i.test(document.body?.textContent ?? "")) return { type: "denied" };
  return { type: check ? "challenge" : "unknown" };
}

export function readCsfdPage(document: Document, url: string): CsfdReport {
  const target = targetOf(url);
  return { target, page: readPage(document, url, target) };
}
