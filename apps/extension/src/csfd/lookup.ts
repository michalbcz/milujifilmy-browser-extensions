import { accepts, namedExactly, pickLinks } from "../matching.js";
import type { DetectedTitle, RatingCandidate } from "../types.js";
import type { SearchLink } from "./parse.js";
import type { CsfdReader } from "./reader.js";
import type { RatingStore } from "./store.js";

const MAX_DETAILS = 3;
const MAX_TRANSLATED = 2;

/** Finds the title on ČSFD and stores the outcome. Throws when ČSFD is unavailable. */
export async function resolveTitle(title: DetectedTitle, force: boolean, store: RatingStore, reader: Pick<CsfdReader, "search" | "detail">): Promise<void> {
  const cached = await store.cached(title);
  if (cached.settled && !(force && !cached.candidates.length)) return;
  if (cached.ref) return store.saveDetail(await reader.detail(cached.ref.url));
  const rejected = new Set<string>();
  const verify = async (link: SearchLink): Promise<RatingCandidate | undefined> => {
    if (rejected.has(link.id)) return undefined;
    const known = await store.detail(link.id);
    const candidate = known?.fresh ? known.candidate : await reader.detail(link.url);
    if (!known?.fresh) await store.saveDetail(candidate);
    if (accepts(title, candidate)) return candidate;
    rejected.add(link.id);
    return undefined;
  };
  // The original title is the more reliable name.
  for (const name of new Set([title.originalTitle ?? title.title, title.title])) {
    const { links, translated, ambiguous } = pickLinks(title, await reader.search(name));
    for (const link of links.slice(0, MAX_DETAILS)) {
      const candidate = await verify(link);
      if (candidate) return store.saveMatch(title, candidate, ambiguous);
    }
    const found: RatingCandidate[] = [];
    for (const link of translated.slice(0, MAX_TRANSLATED)) {
      const candidate = await verify(link);
      if (candidate) found.push(candidate);
      // Without a year, look for another film of the same name before trusting this one.
      if (candidate && title.year !== undefined) break;
    }
    const exact = found.filter((candidate) => namedExactly(title, candidate));
    const best = exact[0] ?? found[0];
    if (best) return store.saveMatch(title, best, exact.length > 1);
  }
  await store.saveMissing(title);
}
