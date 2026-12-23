import { describe, expect, it } from "vitest";
import config from "../wxt.config.js";

const manifest = (browser: string) => config.manifest({ browser });

describe("per-browser manifest", () => {
  it("keeps the Chromium manifest unchanged", () => {
    const chrome = manifest("chrome");
    expect(chrome.permissions).toEqual(["storage", "sidePanel", "tabs"]);
    expect(chrome.host_permissions).toContain("http://127.0.0.1:47321/*");
    expect(chrome.side_panel).toEqual({ default_path: "sidepanel.html" });
    expect(chrome).not.toHaveProperty("browser_specific_settings");
  });

  it.each(["firefox", "safari"])("omits Chromium-only keys and match pattern ports for %s", (browser) => {
    const result = manifest(browser);
    expect(result.permissions).not.toContain("sidePanel");
    expect(result).not.toHaveProperty("side_panel");
    expect(result.host_permissions).toContain("http://127.0.0.1/*");
    expect(result.host_permissions.join()).not.toMatch(/:\d+\//);
  });

  it("declares the Firefox add-on id and transmitted data", () => {
    expect(manifest("firefox").browser_specific_settings?.gecko).toEqual({
      id: "milujufilmy@milujufilmy.local",
      strict_min_version: "140.0",
      data_collection_permissions: { required: ["browsingActivity", "websiteContent"] },
    });
  });
});
