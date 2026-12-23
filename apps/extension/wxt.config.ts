const SITES = [
  "*://*.netflix.com/*", "*://*.max.com/*", "*://*.disneyplus.com/*", "*://*.primevideo.com/*",
  "*://*.oneplay.cz/*", "*://*.iprima.cz/*", "*://*.primaplus.cz/*", "*://*.ceskatelevize.cz/*", "*://*.stream.cz/*",
];

export default {
  modules: ["@wxt-dev/module-react"],
  manifest: ({ browser }: { browser: string }) => {
    const chromium = browser !== "firefox" && browser !== "safari";
    return {
      name: "MilujuFilmy",
      description: "IMDb a ČSFD hodnocení u podporovaných videoték (osobní použití).",
      // WXT turns the side panel entrypoint into `sidebar_action` on Firefox.
      permissions: chromium ? ["storage", "sidePanel", "tabs"] : ["storage", "tabs"],
      // Firefox rejects ports in match patterns; Safari support for them is undocumented, so omit it too.
      host_permissions: [chromium ? "http://127.0.0.1:47321/*" : "http://127.0.0.1/*", ...SITES],
      action: { default_title: "Otevřít MilujuFilmy" },
      ...(chromium ? { side_panel: { default_path: "sidepanel.html" } } : {}),
      ...(browser === "firefox" ? {
        browser_specific_settings: {
          gecko: {
            // Permanent once the add-on is submitted to AMO.
            id: "milujufilmy@milujufilmy.local",
            strict_min_version: "140.0",
            data_collection_permissions: { required: ["browsingActivity", "websiteContent"] },
          },
        },
      } : {}),
      options_ui: { page: "options.html", open_in_tab: true },
    };
  },
  // The default WXT source archive lacks the workspace root; see `package:source`.
  zip: { zipSources: false },
};
