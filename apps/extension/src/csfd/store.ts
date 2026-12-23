import { isStrict, normalizeTitle } from "../matching.js";
import type { DetectedTitle, RatingCandidate } from "../types.js";

export interface StorageArea {
  /** `null` reads everything. */
  get(keys: string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export const DAY = 86_400_000;
const MISSING_TTL = DAY / 2;
// Raise the version when matching changes, so old automatic matches are not replayed.
const MATCH = "match:v2:";
const DETAIL = "detail:";
const MANUAL = "manual:";

type FilmRef = { id: string; url: string };
type Match = (FilmRef & { ambiguous?: boolean }) | { missing: true; at: number };
type Detail = { candidate: RatingCandidate; at: number };

export interface Cached {
  candidates: RatingCandidate[];
  /** Nothing needs to be loaded: the rating is fresh, or the title is known to be missing. */
  settled: boolean;
  /** Known film whose detail is absent or old. */
  ref?: FilmRef;
}

/** Strict and lenient lookups have their own entries, so they cannot keep overwriting each other. */
export function matchKey(title: DetectedTitle, strict = isStrict(title)): string {
  // The raw title keeps names without Latin letters apart.
  const name = (value: string) => normalizeTitle(value) || value;
  return MATCH + JSON.stringify([strict, name(title.title), name(title.originalTitle ?? ""), title.year ?? null, title.kind, title.season ?? null, title.episode ?? null]);
}

export function manualKey(title: DetectedTitle): string {
  return MANUAL + JSON.stringify(title.providerContentId
    ? [title.provider, title.providerContentId]
    : [title.provider, normalizeTitle(title.title) || title.title, title.year ?? null, title.kind]);
}

/** One storage entry per item, so concurrent writes cannot overwrite each other. */
export class RatingStore {
  constructor(private readonly area: StorageArea, private readonly now: () => number = Date.now) {}

  async cached(title: DetectedTitle): Promise<Cached> {
    const keys = [manualKey(title), matchKey(title), matchKey(title, !isStrict(title))];
    const stored = await this.area.get(keys);
    const manual = stored[keys[0]!] as FilmRef | undefined;
    const own = stored[keys[1]!] as Match | undefined;
    // The other kind of lookup can lend a film, but its "missing" says nothing about ours.
    const other = stored[keys[2]!] as Match | undefined;
    const match = manual ?? own ?? (other && "id" in other ? other : undefined);
    if (!match) return { candidates: [], settled: false };
    if ("missing" in match) {
      return { candidates: [], settled: this.now() - match.at < MISSING_TTL };
    }
    const ref = { id: match.id, url: match.url };
    const detail = await this.detail(match.id);
    if (!detail) return { candidates: [], settled: false, ref };
    const otherKind = !manual && detail.candidate.kind !== title.kind;
    if (otherKind && isStrict(title)) return { candidates: [], settled: false };
    const evidence = [manual && "manual", !manual && "ambiguous" in match && match.ambiguous && "ambiguous", otherKind && "kind-mismatch"].filter((item): item is string => Boolean(item));
    return { candidates: [{ ...detail.candidate, evidence }], settled: detail.fresh, ref };
  }

  async detail(id: string): Promise<{ candidate: RatingCandidate; fresh: boolean } | undefined> {
    const key = DETAIL + id;
    const detail = (await this.area.get([key]))[key] as Detail | undefined;
    return detail && { candidate: detail.candidate, fresh: this.now() - detail.at < DAY };
  }

  saveDetail(candidate: RatingCandidate): Promise<void> {
    return this.area.set({ [DETAIL + candidate.sourceId]: { candidate, at: this.now() } satisfies Detail });
  }
  saveMatch(title: DetectedTitle, film: RatingCandidate, ambiguous: boolean): Promise<void> {
    return this.area.set({ [matchKey(title)]: { id: film.sourceId, url: film.sourceUrl, ambiguous } satisfies Match });
  }
  saveMissing(title: DetectedTitle): Promise<void> {
    return this.area.set({ [matchKey(title)]: { missing: true, at: this.now() } satisfies Match });
  }
  saveManual(title: DetectedTitle, film: RatingCandidate): Promise<void> {
    return this.area.set({ [manualKey(title)]: { id: film.sourceId, url: film.sourceUrl } satisfies FilmRef });
  }

  /** Forgets downloaded data; manual corrections stay. */
  async clearCache(): Promise<void> {
    await this.area.remove(Object.keys(await this.area.get(null)).filter((key) => key.startsWith("match:") || key.startsWith(DETAIL)));
  }
}
