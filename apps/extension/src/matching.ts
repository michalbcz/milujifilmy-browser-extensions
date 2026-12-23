import type { SearchLink } from "./csfd/parse.js";
import type { DetectedTitle, RatingCandidate } from "./types.js";

export interface RankedCandidate {
  candidate: RatingCandidate;
  confidence: number;
  uncertain: boolean;
}

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];

export function normalizeTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((word) => ROMAN.includes(word) ? String(ROMAN.indexOf(word) + 1) : word)
    .join(" ");
}

export function scoreCandidate(requestedTitle: string, requestedYear: number | undefined, candidateTitle: string, candidateYear: number | undefined): number {
  const requested = normalizeTitle(requestedTitle);
  const candidate = normalizeTitle(candidateTitle);
  // Titles without Latin letters normalize to nothing and must not all look equal.
  if (!requested || !candidate) return 0;
  const requestedWords = new Set(requested.split(" "));
  const candidateWords = new Set(candidate.split(" "));
  const shared = [...requestedWords].filter((word) => candidateWords.has(word)).length;
  const titleScore = requested === candidate ? 0.85 : 0.65 * shared / Math.max(requestedWords.size, candidateWords.size);
  const yearScore = requestedYear === undefined || candidateYear === undefined ? 0 : requestedYear === candidateYear ? 0.15 : -0.25;
  return Math.max(0, Math.min(1, Number((titleScore + yearScore).toFixed(2))));
}

const requestedNames = (title: DetectedTitle) => [title.title, title.originalTitle].filter((name): name is string => Boolean(name));
const candidateNames = (candidate: RatingCandidate) => [candidate.canonicalTitle, candidate.originalTitle, ...(candidate.aliases ?? [])].filter((name): name is string => Boolean(name));

function score(title: DetectedTitle, names: string[], year: number | undefined): number {
  return Math.max(0, ...requestedNames(title).flatMap((requested) => names.map((name) => scoreCandidate(requested, title.year, name, year))));
}

function sameName(title: DetectedTitle, names: string[]): boolean {
  return requestedNames(title).some((requested) => normalizeTitle(requested) !== "" && names.some((name) => normalizeTitle(name) === normalizeTitle(requested)));
}

export function bestCandidate(title: DetectedTitle, candidates: RatingCandidate[]): RankedCandidate | undefined {
  return candidates.map((candidate) => {
    const doubtful = candidate.evidence.includes("ambiguous") || candidate.evidence.includes("kind-mismatch");
    const matched = score(title, candidateNames(candidate), candidate.year);
    const confidence = candidate.evidence.includes("manual") ? 1 : doubtful ? Math.min(matched, 0.6) : matched;
    return { candidate, confidence, uncertain: confidence < 0.8 };
  }).sort((a, b) => b.confidence - a.confidence)[0];
}

/** Catalogue cards, and some title pages, only guess whether they show a film or a series. */
export const isStrict = (title: DetectedTitle) => title.pageRole === "primary" && Boolean(title.kindKnown);

function fits(title: DetectedTitle, names: string[], year: number | undefined, kind: string): boolean {
  if (title.year !== undefined && year !== undefined && Math.abs(title.year - year) > 1) return false;
  if (kind !== title.kind && (isStrict(title) || !sameName(title, names))) return false;
  return score(title, names, year) >= 0.5;
}

export function accepts(title: DetectedTitle, candidate: RatingCandidate): boolean {
  return fits(title, candidateNames(candidate), candidate.year, candidate.kind);
}

export function pickLinks(title: DetectedTitle, links: SearchLink[]): { links: SearchLink[]; ambiguous: boolean } {
  const picked = links
    .filter((link) => fits(title, [link.title], link.year, link.kind))
    .map((link) => ({ link, sameKind: Number(link.kind === title.kind), score: score(title, [link.title], link.year) }))
    .sort((a, b) => b.sameKind - a.sameKind || b.score - a.score)
    .map(({ link }) => link);
  const twins = picked.filter((link) => sameName(title, [link.title]));
  return { links: picked, ambiguous: title.year === undefined && new Set(twins.map((link) => link.id)).size > 1 };
}
