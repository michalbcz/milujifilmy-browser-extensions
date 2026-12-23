import type { TabState, TitleStatus } from "../tab-state.js";
import type { DetectedTitle } from "../types.js";
import { CsfdTabClosed, CsfdUnavailable, CsfdUnexpectedPage } from "./reader.js";
import { manualKey, matchKey, type RatingStore, type StorageArea } from "./store.js";

export interface QueueOptions {
  store: RatingStore;
  session: StorageArea;
  resolve: (title: DetectedTitle, force: boolean) => Promise<void>;
  publish: (tabId: number, state: TabState) => Promise<void>;
  /** Called once nothing is left to load for now. */
  idle: () => Promise<void>;
}

interface Wanted { titles: DetectedTitle[]; url?: string; }
interface Health { count: number; retryAt: number; error: string; }
interface Stopped { pausedOn?: Array<string | undefined>; failed: Array<[string, Array<string | undefined>]>; }
type Job = { key: string; title: DetectedTitle; clicked: boolean; slow: boolean };

const HEALTH_KEY = "csfd-health";
const STOPPED_KEY = "csfd-stopped";
export const SLOW_GAP_MS = 10_000;
export const IDLE_CLOSE_MS = 5_000;

const jobKey = (title: DetectedTitle) => `${title.pageRole}|${manualKey(title)}|${matchKey(title)}`;
const isOpened = (title: DetectedTitle) => title.pageRole === "primary" && Boolean(title.titlePage);

/**
 * Loads one title at a time: clicked titles, then opened ones, then slowly those on list pages.
 * Work is derived from what tabs show right now, so titles nobody looks at any more drop out.
 */
export class LookupQueue {
  private readonly wanted = new Map<number, Wanted>();
  private readonly clicked = new Map<string, DetectedTitle>();
  /**
   * Failed on their own (not because ČSFD is down), with the pages that showed them then.
   * A click or a new visit retries them.
   */
  private failed = new Map<string, Array<string | undefined>>();
  private current?: string;
  /** List loading is paused; these pages were open then. A click, or a title opened elsewhere, resumes it. */
  private pausedOn?: Array<string | undefined>;
  private nextSlowAt = 0;
  private waitingSlow = false;
  private running = false;
  private dirty = false;
  private timer?: ReturnType<typeof setTimeout>;
  private publishing: Promise<unknown> = Promise.resolve();

  private readonly restored: Promise<void>;

  constructor(private readonly options: QueueOptions) {
    this.restored = this.restoreStopped().catch(() => undefined);
  }

  async show(tabId: number, titles: DetectedTitle[], url?: string): Promise<TabState> {
    const wanted = { titles, url };
    this.wanted.set(tabId, wanted);
    await this.restored;
    for (const key of titles.map(jobKey)) if (this.failed.get(key)?.includes(url) === false) this.failed.delete(key);
    if (titles.some(isOpened) && this.pausedOn?.includes(url) === false) this.pausedOn = undefined;
    await this.saveStopped();
    await this.publish(tabId);
    void this.pump();
    return this.stateOf(wanted);
  }

  has(tabId: number): boolean { return this.wanted.has(tabId); }
  urlOf(tabId: number): string | undefined { return this.wanted.get(tabId)?.url; }

  forget(tabId: number): void {
    const left = this.wanted.get(tabId);
    if (!left) return;
    this.wanted.delete(tabId);
    for (const key of left.titles.map(jobKey)) if (!this.pagesShowing(key).length) this.failed.delete(key);
    if (!this.openPages().includes(left.url)) this.pausedOn = this.pausedOn?.filter((url) => url !== left.url);
    void this.saveStopped();
    void this.pump();
  }

  /** The user asked for this title: it goes first, even when ČSFD recently failed. */
  async prioritize(title: DetectedTitle): Promise<void> {
    await this.restored;
    const key = jobKey(title);
    this.failed.delete(key);
    this.pausedOn = undefined;
    await this.saveStopped();
    if (this.current !== key) this.clicked.set(key, title);
    await this.publishAll();
    void this.pump();
  }

  /** Losing the ČSFD tab means "stop", also between two titles. With nothing left to load it means nothing. */
  tabLost(): void {
    if (!this.running && !this.waitingSlow) return;
    this.pausedOn = this.openPages();
    void this.saveStopped();
    void this.publishAll();
    void this.pump();
  }

  publishAll(): Promise<unknown> {
    return Promise.all([...this.wanted.keys()].map((tabId) => this.publish(tabId)));
  }

  async pump(): Promise<void> {
    if (this.running) { this.dirty = true; return; }
    this.running = true;
    clearTimeout(this.timer);
    this.waitingSlow = false;
    try {
      for (;;) {
        this.dirty = false;
        const next = await this.next();
        if ("title" in next) await this.run(next);
        else if (!this.dirty) {
          this.timer = next.waitMs === undefined
            ? setTimeout(() => void this.options.idle().catch(() => undefined), IDLE_CLOSE_MS)
            : setTimeout(() => void this.pump(), next.waitMs);
          return;
        }
      }
    } finally { this.running = false; }
  }

  private async next(): Promise<Job | { waitMs?: number }> {
    await this.restored;
    const clicked = this.clicked.entries().next().value;
    if (clicked) return { key: clicked[0], title: clicked[1], clicked: true, slow: false };
    const health = await this.health();
    const slow: Job[] = [];
    let backingOff = false;
    for (const { titles } of this.wanted.values()) {
      for (const title of titles) {
        const key = jobKey(title);
        const opened = isOpened(title);
        if (this.failed.has(key) || (!opened && (title.pageRole === "primary" || this.pausedOn))) continue;
        if ((await this.options.store.cached(title)).settled) continue;
        if (health && health.retryAt > Date.now()) { backingOff = true; continue; }
        if (opened) return { key, title, clicked: false, slow: false };
        slow.push({ key, title, clicked: false, slow: true });
      }
    }
    // It can take up to an hour, so do not keep the ČSFD tab around.
    if (backingOff) void this.options.idle().catch(() => undefined);
    if (backingOff) return { waitMs: health!.retryAt - Date.now() };
    if (!slow[0]) return {};
    const waitMs = this.nextSlowAt - Date.now();
    this.waitingSlow = waitMs > 0;
    return waitMs > 0 ? { waitMs } : slow[0];
  }

  private async run({ key, title, clicked, slow }: Job): Promise<void> {
    this.clicked.delete(key);
    this.current = key;
    await this.publishAll();
    try {
      await this.options.resolve(title, clicked);
      await this.options.session.remove([HEALTH_KEY]);
    } catch (error) {
      if (error instanceof CsfdTabClosed || error instanceof CsfdUnexpectedPage) this.failed.set(key, this.pagesShowing(key));
      if (error instanceof CsfdTabClosed) this.pausedOn = this.openPages();
      else await this.backOff(error);
    } finally {
      this.current = undefined;
      if (slow) this.nextSlowAt = Date.now() + SLOW_GAP_MS;
      await this.saveStopped().catch(() => undefined);
      await this.publishAll();
    }
  }

  private openPages(): Array<string | undefined> { return [...this.wanted.values()].map(({ url }) => url); }

  private pagesShowing(key: string): Array<string | undefined> {
    return [...this.wanted.values()].filter(({ titles }) => titles.some((title) => jobKey(title) === key)).map(({ url }) => url);
  }

  /** The service worker can stop at any time, but what the user stopped has to stay stopped. */
  private saveStopped(): Promise<void> {
    return this.options.session.set({ [STOPPED_KEY]: { pausedOn: this.pausedOn, failed: [...this.failed] } satisfies Stopped });
  }

  private async restoreStopped(): Promise<void> {
    const stopped = (await this.options.session.get([STOPPED_KEY]))[STOPPED_KEY] as Stopped | undefined;
    if (!stopped) return;
    this.pausedOn = stopped.pausedOn;
    this.failed = new Map(stopped.failed);
  }

  private async backOff(error: unknown): Promise<void> {
    const count = ((await this.health())?.count ?? 0) + 1;
    const retryAt = Date.now() + Math.min(3_600_000, 30_000 * 2 ** (count - 1));
    const message = error instanceof CsfdUnavailable ? error.message : "ČSFD se nepodařilo načíst.";
    await this.options.session.set({ [HEALTH_KEY]: { count, retryAt, error: message } satisfies Health });
  }

  private async health(): Promise<Health | undefined> {
    return (await this.options.session.get([HEALTH_KEY]))[HEALTH_KEY] as Health | undefined;
  }

  /** Publishes one after another, so an older state cannot overwrite a newer one. */
  private publish(tabId: number): Promise<unknown> {
    this.publishing = this.publishing.then(async () => {
      const wanted = this.wanted.get(tabId);
      if (!wanted) return;
      const state = await this.stateOf(wanted);
      if (this.wanted.get(tabId) === wanted) await this.options.publish(tabId, state);
    }).catch(() => undefined);
    return this.publishing;
  }

  private async stateOf({ titles, url }: Wanted): Promise<TabState> {
    const health = await this.health();
    const down = health !== undefined && health.retryAt > Date.now();
    const results = await Promise.all(titles.map(async (title) => {
      const { candidates, settled } = await this.options.store.cached(title);
      return { requestId: title.requestId, candidates, status: this.statusOf(title, settled, candidates.length > 0, down) };
    }));
    return { titles, results, url, loading: false, error: down ? health.error : undefined };
  }

  private statusOf(title: DetectedTitle, settled: boolean, found: boolean, down: boolean): TitleStatus {
    const key = jobKey(title);
    if (this.current === key || this.clicked.has(key)) return "loading";
    if (settled) return found ? "ready" : "missing";
    if (this.failed.has(key) || (down && (isOpened(title) || title.pageRole !== "primary"))) return "unavailable";
    if (title.pageRole === "primary") return title.titlePage ? "loading" : "idle";
    return this.pausedOn ? "idle" : "queued";
  }
}
