import type { RatingCandidate } from "../types.js";
import { searchUrl, targetOf, type CsfdPage, type CsfdReport, type SearchLink } from "./parse.js";
import type { StorageArea } from "./store.js";

export interface TabsApi {
  create(options: { url: string; active: boolean }): Promise<{ id?: number }>;
  update(tabId: number, options: { url?: string; muted?: boolean }): Promise<unknown>;
  get(tabId: number): Promise<{ active: boolean; url?: string }>;
  remove(tabId: number): Promise<void>;
}

export class CsfdUnavailable extends Error {}
/** ČSFD answered, but not with a page we can read: a problem of this title, not only of the site. */
export class CsfdUnexpectedPage extends CsfdUnavailable {
  constructor() { super("ČSFD vrátilo nečekanou stránku."); }
}
/** We no longer have our tab: the user closed it or took it over. */
export class CsfdTabClosed extends Error {}

const TAB_KEY = "csfd-tab";
const GAP_MS = 1_500;
const TIMEOUT_MS = 30_000;

interface Pending { target: string; requested: boolean; resolve: (page: CsfdPage) => void; reject: (error: Error) => void; }

/** Reads ČSFD pages in one inactive tab of our own, strictly one after another. */
export class CsfdReader {
  private queue: Promise<unknown> = Promise.resolve();
  private pending?: Pending;
  private opening?: Promise<unknown>;
  private nextAt = 0;

  constructor(private readonly tabs: TabsApi, private readonly session: StorageArea,
    /** Our tab was closed or taken over, possibly between two reads. */
    private readonly onLost: () => void = () => undefined) {}

  async search(title: string): Promise<SearchLink[]> {
    const page = await this.read(searchUrl(title));
    if (page.type !== "search") throw new CsfdUnexpectedPage();
    return page.links;
  }

  async detail(url: string): Promise<RatingCandidate> {
    const page = await this.read(url);
    if (page.type !== "detail") throw new CsfdUnexpectedPage();
    return page.candidate;
  }

  /** Only our own tab may be read; the user's ČSFD browsing is none of our business. */
  async owns(tabId: number | undefined): Promise<boolean> {
    await this.opening?.catch(() => undefined);
    return tabId !== undefined && tabId === await this.tabId();
  }

  async report(tabId: number | undefined, report: CsfdReport): Promise<void> {
    if (!await this.owns(tabId) || !this.pending) return;
    const { page, target } = report;
    if (page.type === "challenge") return;
    // A denial may be shown at an address of its own; every other page has to be the requested one.
    const elsewhere = target === undefined && page.type === "denied" && this.pending.requested;
    if (target !== this.pending.target && !elsewhere) return;
    if (page.type === "denied") this.pending.reject(new CsfdUnavailable("ČSFD odmítlo přístup."));
    else this.pending.resolve(page);
  }

  removed(tabId: number): Promise<void> { return this.lose(tabId, "Karta s ČSFD byla zavřena."); }

  /** A tab the user switches to is theirs from then on, even if they switch back. */
  activated(tabId: number): Promise<void> { return this.lose(tabId, "Kartu s ČSFD jste převzali."); }

  private async lose(tabId: number, reason: string): Promise<void> {
    if (!await this.owns(tabId)) return;
    await this.session.remove([TAB_KEY]);
    this.pending?.reject(new CsfdTabClosed(reason));
    this.onLost();
  }

  /** Closes the tab, unless the user has taken it over. */
  async close(): Promise<void> {
    const tabId = await this.reusableTab();
    if (tabId === undefined || this.pending) return;
    await this.session.remove([TAB_KEY]);
    await this.tabs.remove(tabId).catch(() => undefined);
  }

  private read(url: string): Promise<CsfdPage> {
    const task = this.queue.then(() => this.readNow(url));
    this.queue = task.catch(() => undefined);
    return task;
  }

  private async readNow(url: string): Promise<CsfdPage> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = new Promise<CsfdPage>((resolve, reject) => {
      this.pending = { target: targetOf(url)!, requested: false, resolve, reject };
    });
    // Navigation can fail first, which would leave this rejection unhandled.
    answer.catch(() => undefined);
    try {
      // Already pending here, so losing the tab during the gap cancels the read as well.
      const delay = this.nextAt - Date.now();
      if (delay > 0) await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, delay))]);
      timer = setTimeout(() => this.pending?.reject(new CsfdUnavailable("ČSFD neodpovědělo včas.")), TIMEOUT_MS);
      if (this.pending) this.pending.requested = true;
      this.opening = this.navigate(url);
      await this.opening;
      return await answer;
    } finally {
      clearTimeout(timer);
      this.pending = undefined;
      this.nextAt = Date.now() + GAP_MS;
    }
  }

  private async navigate(url: string): Promise<void> {
    const existing = await this.reusableTab();
    if (existing !== undefined) {
      await this.tabs.update(existing, { url });
      return;
    }
    const { id } = await this.tabs.create({ url, active: false });
    if (id === undefined) throw new CsfdUnavailable("Kartu s ČSFD se nepodařilo otevřít.");
    await this.session.set({ [TAB_KEY]: id });
    void this.tabs.update(id, { muted: true }).catch(() => undefined);
  }

  private async tabId(): Promise<number | undefined> {
    return (await this.session.get([TAB_KEY]))[TAB_KEY] as number | undefined;
  }

  private async reusableTab(): Promise<number | undefined> {
    const tabId = await this.tabId();
    if (tabId === undefined) return undefined;
    const tab = await this.tabs.get(tabId).catch(() => undefined);
    // A tab the user switched to, or navigated elsewhere, is theirs now.
    if (tab && !tab.active && (!tab.url || tab.url === "about:blank" || tab.url.startsWith("https://www.csfd.cz/"))) return tabId;
    await this.session.remove([TAB_KEY]);
    return undefined;
  }
}
