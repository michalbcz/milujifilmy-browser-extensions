import { browser } from "wxt/browser";
import { readCsfdPage } from "../src/csfd/parse.js";

export default defineContentScript({
  matches: ["https://www.csfd.cz/*"],
  runAt: "document_end",
  async main() {
    // Reads nothing unless this is the tab the extension opened for itself.
    const ours = await browser.runtime.sendMessage({ type: "csfd-ready" }).catch(() => false);
    if (ours === true) await browser.runtime.sendMessage({ type: "csfd-page", report: readCsfdPage(document, location.href) }).catch(() => undefined);
  },
});
