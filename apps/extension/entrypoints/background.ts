import { browser } from "wxt/browser";
import { resolveTitle } from "../src/csfd/lookup.js";
import { filmRef } from "../src/csfd/parse.js";
import { LookupQueue } from "../src/csfd/queue.js";
import { CsfdReader } from "../src/csfd/reader.js";
import { RatingStore, type StorageArea } from "../src/csfd/store.js";
import { handleActionClick, type PanelApis } from "../src/panel-actions.js";
import { resolveRequestedTabId, tabStateStorageKey, type TabState } from "../src/tab-state.js";
import type { DetectedTitle, RatingCandidate } from "../src/types.js";

const EMPTY: TabState = { titles: [], results: [] };

async function readTabState(tabId: number): Promise<TabState> {
  const key = tabStateStorageKey(tabId);
  return (await browser.storage.session.get(key))[key] as TabState | undefined ?? EMPTY;
}

async function publish(tabId: number, state: TabState): Promise<void> {
  await browser.storage.session.set({ [tabStateStorageKey(tabId)]: state });
  void browser.tabs.sendMessage(tabId, { type: "tab-state-updated", state }).catch(() => undefined);
  // Fails when no side panel is open; session storage still preserves the state.
  void browser.runtime.sendMessage({ type: "tab-state-updated", tabId, state }).catch(() => undefined);
}

type PanelGlobals = {
  chrome?: { sidePanel?: PanelApis["sidePanel"] };
  browser?: { sidebarAction?: PanelApis["sidebarAction"] };
};

function panelApis(): PanelApis {
  const globals = globalThis as unknown as PanelGlobals;
  return {
    sendToggle: (tabId) => browser.tabs.sendMessage(tabId, { type: "toggle-panel" }),
    sidePanel: globals.chrome?.sidePanel,
    sidebarAction: globals.browser?.sidebarAction,
    openOptions: () => browser.runtime.openOptionsPage(),
  };
}

export default defineBackground(() => {
  const local = browser.storage.local as unknown as StorageArea;
  const session = browser.storage.session as unknown as StorageArea;
  const store = new RatingStore(local);
  const reader: CsfdReader = new CsfdReader(browser.tabs, session, () => queue.tabLost());
  const queue: LookupQueue = new LookupQueue({
    store, session, publish,
    resolve: (title, force) => resolveTitle(title, force, store, reader),
    idle: () => reader.close(),
  });
  // Pairing token of the former backend version.
  void local.remove(["settings"]);
  // Closes a ČSFD tab left behind when the service worker was shut down.
  void queue.pump();

  async function saveMatch(title: DetectedTitle, pick: { url?: unknown; selected?: RatingCandidate }): Promise<void> {
    if (pick.selected) {
      await store.saveManual(title, pick.selected);
    } else {
      const ref = filmRef(String(pick.url));
      if (!ref) throw new Error("Vložte HTTPS odkaz na detail filmu na www.csfd.cz.");
      const film = await reader.detail(ref.url);
      await store.saveDetail(film);
      await store.saveManual(title, film);
    }
    await queue.publishAll();
    // Closes the ČSFD tab when nothing else needs it.
    void queue.pump();
  }

  // Manifest V2 builds (Firefox, Safari) name this API `browserAction`.
  const action = browser.action ?? browser.browserAction;
  action.onClicked.addListener((tab) => handleActionClick(tab, panelApis()));
  browser.tabs.onUpdated.addListener((tabId, change) => {
    const url = change.url;
    if (!url || queue.urlOf(tabId) === url) return;
    void reader.owns(tabId).then((ours) => {
      // The page may have reported its new titles meanwhile.
      if (ours || queue.urlOf(tabId) === url) return;
      queue.forget(tabId);
      void publish(tabId, { ...EMPTY, url, loading: true });
      void browser.tabs.sendMessage(tabId, { type: "navigation" }).catch(() => undefined);
    });
  });
  browser.tabs.onActivated.addListener(({ tabId }) => void reader.activated(tabId));
  browser.tabs.onRemoved.addListener((tabId) => {
    void reader.removed(tabId);
    queue.forget(tabId);
    void browser.storage.session.remove([tabStateStorageKey(tabId), `panel-hidden:${tabId}`]);
  });
  browser.runtime.onMessage.addListener(async (message: any, sender: any) => {
    const tabId: number | undefined = sender.tab?.id;
    if (message?.type === "csfd-ready") return reader.owns(tabId);
    if (message?.type === "csfd-page") return reader.report(tabId, message.report);
    if (message?.type === "panel-preference" && tabId !== undefined) {
      const key = `panel-hidden:${tabId}`;
      if (typeof message.hidden === "boolean") await browser.storage.session.set({ [key]: message.hidden });
      return { hidden: Boolean((await browser.storage.session.get(key))[key]) };
    }
    if (message?.type === "tab-state") {
      const active = await browser.tabs.query({ active: true, lastFocusedWindow: true });
      const requestedTabId = resolveRequestedTabId(
        typeof message.tabId === "number" ? message.tabId : undefined,
        tabId,
        active[0]?.id,
      );
      return requestedTabId === undefined ? EMPTY : readTabState(requestedTabId);
    }
    if (message?.type === "load-title" && message.detected) {
      const target: number | undefined = message.tabId ?? tabId;
      // After a service-worker restart the queue no longer knows what the tab shows.
      if (target !== undefined && !queue.has(target)) {
        const state = await readTabState(target);
        await queue.show(target, state.titles, state.url);
      }
      return queue.prioritize(message.detected as DetectedTitle);
    }
    if (message?.type === "save-match" && message.detected) {
      try {
        await saveMatch(message.detected as DetectedTitle, message);
        return { ok: true };
      } catch (error) { return { error: error instanceof Error ? error.message : "Uložení se nezdařilo." }; }
    }
    if (message?.type === "lookup" && Array.isArray(message.items) && tabId !== undefined) {
      return queue.show(tabId, (message.items as DetectedTitle[]).slice(0, 25), message.url);
    }
    return undefined;
  });
});
