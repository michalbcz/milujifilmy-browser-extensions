import { describe, expect, it, vi } from "vitest";
import { handleActionClick } from "../src/panel-actions.js";

const netflix = { id: 7, url: "https://www.netflix.com/title/1" };
const other = { id: 8, url: "https://example.com/" };

describe("handleActionClick", () => {
  it("toggles the in-page panel on a supported page", () => {
    const sendToggle = vi.fn().mockResolvedValue(undefined);
    const sidebarAction = { open: vi.fn() };
    handleActionClick(netflix, { sendToggle, sidebarAction, openOptions: vi.fn() });
    expect(sendToggle).toHaveBeenCalledWith(7);
    expect(sidebarAction.open).not.toHaveBeenCalled();
  });

  it("opens the Firefox sidebar synchronously elsewhere, keeping the user gesture", () => {
    const sendToggle = vi.fn();
    const sidebarAction = { open: vi.fn().mockResolvedValue(undefined) };
    handleActionClick(other, { sendToggle, sidebarAction, openOptions: vi.fn() });
    expect(sidebarAction.open).toHaveBeenCalledOnce();
    expect(sendToggle).not.toHaveBeenCalled();
  });

  it("falls back to the Chrome side panel when no content script answers", async () => {
    const sidePanel = { open: vi.fn().mockResolvedValue(undefined) };
    handleActionClick(other, { sendToggle: vi.fn().mockRejectedValue(new Error("no receiver")), sidePanel, openOptions: vi.fn() });
    await vi.waitFor(() => expect(sidePanel.open).toHaveBeenCalledWith({ tabId: 8 }));
  });

  it("opens options when the browser has no panel API (Safari)", async () => {
    const openOptions = vi.fn().mockResolvedValue(undefined);
    handleActionClick(other, { sendToggle: vi.fn().mockRejectedValue(new Error("no receiver")), openOptions });
    await vi.waitFor(() => expect(openOptions).toHaveBeenCalledOnce());
  });
});
