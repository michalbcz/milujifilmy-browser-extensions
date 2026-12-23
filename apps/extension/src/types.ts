export type MediaKind = "movie" | "series" | "episode";

export interface DetectedTitle {
  requestId: string;
  provider: string;
  providerContentId?: string;
  title: string;
  originalTitle?: string;
  year?: number;
  kind: MediaKind;
  /** False when the page does not say what it shows and `kind` is a guess. */
  kindKnown?: boolean;
  season?: number;
  episode?: number;
  locale: "cs-CZ" | "en";
  pageRole?: "primary" | "related";
  /** The page is really about this title, not just a home or list page with a heading. */
  titlePage?: boolean;
}

export interface Rating {
  /** Percent, 0–100. */
  value: number;
  votes?: number;
  fetchedAt: string;
}

export interface RatingCandidate {
  sourceId: string;
  sourceUrl: string;
  canonicalTitle: string;
  originalTitle?: string;
  aliases?: string[];
  year?: number;
  kind: MediaKind;
  rating?: Rating;
  /** `manual`: chosen by the user. `ambiguous` and `kind-mismatch`: always shown as uncertain. */
  evidence: string[];
}
