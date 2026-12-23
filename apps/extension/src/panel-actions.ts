import { providerForUrl } from "./providers.js";

export interface PanelApis {
  sendToggle: (tabId: number) => Promise<unknown>;
  /** Chromium only. */
  sidePanel?: { open: (options: { tabId: number }) => Promise<unknown> };
  /** Firefox only. */
  sidebarAction?: { open: () => Promise<unknown> | void };
  openOptions: () => Promise<unknown>;
}

function isSupported(url: string | undefined): boolean {
  return url !== undefined && URL.canParse(url) && Boolean(providerForUrl(new URL(url)));
}

export function handleActionClick(tab: { id?: number; url?: string }, apis: PanelApis): void {
  const { id: tabId } = tab;
  if (tabId === undefined) return;
  // Firefox drops the user gesture after an await, so decide before sending anything.
  if (apis.sidebarAction && !isSupported(tab.url)) {
    void apis.sidebarAction.open();
    return;
  }
  void apis.sendToggle(tabId).catch(() => {
    if (apis.sidePanel) return apis.sidePanel.open({ tabId });
    if (!apis.sidebarAction) return apis.openOptions();
    return undefined;
  });
}
