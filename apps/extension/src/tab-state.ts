import type { DetectedTitle, RatingCandidate } from "./types.js";

/** `idle` waits for a click, `queued` for its turn in slow loading. */
export type TitleStatus = "ready" | "missing" | "loading" | "queued" | "idle" | "unavailable";

export interface TitleResult {
  requestId: string;
  candidates: RatingCandidate[];
  status: TitleStatus;
}

export interface TabState {
  titles: DetectedTitle[];
  results: TitleResult[];
  url?: string;
  /** Titles on the page are still being recognized. */
  loading?: boolean;
  error?: string;
}

/** While true, the page keeps resending its titles, so work survives a service-worker shutdown. */
export function hasPendingWork(state: TabState): boolean {
  return state.results.some(({ status }) => status === "loading" || status === "queued" || status === "unavailable");
}

export function tabStateStorageKey(tabId: number): string {
  return `tab-state:${tabId}`;
}

export function resolveRequestedTabId(
  explicitTabId: number | undefined,
  senderTabId: number | undefined,
  activeTabId: number | undefined,
): number | undefined {
  return explicitTabId ?? senderTabId ?? activeTabId;
}
