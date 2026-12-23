import { accepts, pickLinks } from "../matching.js";
import type { DetectedTitle, RatingCandidate } from "../types.js";
import type { CsfdReader } from "./reader.js";
import type { RatingStore } from "./store.js";

const MAX_DETAILS = 3;

/** Finds the title on ČSFD and stores the outcome. Throws when ČSFD is unavailable. */
export async function resolveTitle(title: DetectedTitle, force: boolean, store: RatingStore, reader: Pick<CsfdReader, "search" | "detail">): Promise<void> {
  const cached = await store.cached(title);
  if (cached.settled && !(force && !cached.candidates.length)) return;
  if (cached.ref) return store.saveDetail(await reader.detail(cached.ref.url));
  const rejected = new Set<string>();
  // The original title is the more reliable name.
  for (const name of new Set([title.originalTitle ?? title.title, title.title])) {
    const { links, ambiguous } = pickLinks(title, await reader.search(name));
    for (const link of links.slice(0, MAX_DETAILS)) {
      if (rejected.has(link.id)) continue;
      const known = await store.detail(link.id);
      let candidate: RatingCandidate;
      if (known?.fresh) candidate = known.candidate;
      else {
        candidate = await reader.detail(link.url);
        await store.saveDetail(candidate);
      }
      if (accepts(title, candidate)) return store.saveMatch(title, candidate, ambiguous);
      rejected.add(link.id);
    }
  }
  await store.saveMissing(title);
}
