import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Smoke test in a real Firefox over WebDriver BiDi, with a throwaway profile and fixture data.
// Playwright cannot load extensions into Firefox. Run with `pnpm test:e2e:firefox`.
// The dead proxy guarantees that nothing reaches the real sites: intercepted requests never connect.
const repo = resolvePath(dirname(fileURLToPath(import.meta.url)), "../../..");
const FIREFOX = process.env.FIREFOX_BIN ?? "/Applications/Firefox.app/Contents/MacOS/firefox";
if (!existsSync(FIREFOX)) throw new Error(`Firefox not found at ${FIREFOX}; set FIREFOX_BIN.`);
const csfdRequests = [];
const ID = "milujufilmy@milujufilmy.local";
const UUID = "11111111-2222-3333-4444-555555555555";
const profile = mkdtempSync(join(tmpdir(), "mf-ff-"));
writeFileSync(join(profile, "user.js"), `user_pref("extensions.webextensions.uuids", ${JSON.stringify(JSON.stringify({ [ID]: UUID }))});\nuser_pref("full-screen-api.allow-trusted-requests-only", false);\n${[["type", 1], ["ssl", '"127.0.0.1"'], ["ssl_port", 9], ["http", '"127.0.0.1"'], ["http_port", 9]].map(([name, value]) => `user_pref("network.proxy.${name}", ${value});\n`).join("")}`);
const fx = spawn(FIREFOX, ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "9333", "--remote-allow-system-access"], { stdio: "ignore", env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; for (let i = 0; i < 60 && !ws; i++) { await sleep(500); ws = await new Promise((r) => { const s = new WebSocket("ws://127.0.0.1:9333/session"); s.onopen = () => r(s); s.onerror = () => r(undefined); }); }
let id = 0; const pending = new Map(); const logs = [];
const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++id, { resolve, reject, method }); ws.send(JSON.stringify({ id, method, params })); });
const page = (body) => `<!doctype html><html lang="cs"><meta charset="utf-8"><body><main><script id="metadata" type="application/ld+json">{"@type":"TVSeries","name":"Helsinský syndrom"}</script><h1>Helsinský syndrom</h1><a href="/porady/2-strach-nad-mestem/" style="display:block;width:200px;height:100px"><img alt="Strach nad městem"></a></main></body></html>`;
const csfd = (address) => {
  const url = new URL(address);
  csfdRequests.push(url.searchParams.get("q") ?? url.pathname);
  const series = (url.searchParams.get("q") ?? url.pathname).match(/Helsin|1224558/);
  const [id, name, type] = series ? ["1224558", "Helsinský syndrom", "TVSeries"] : ["32437", "Strach nad městem", "Movie"];
  return `<!doctype html><html lang="cs"><meta charset="utf-8"><body>${url.pathname.startsWith("/hledat")
    ? `<div class="search-results"></div><div id="films"><h3><a href="/film/${id}-x/prehled/">${name}</a> (2022)${series ? " (seriál)" : ""}</h3></div>`
    : `<div class="film-rating-average">78%</div><script type="application/ld+json">{"@type":"${type}","name":"${name}","dateCreated":"2022"}</script>`}</body></html>`;
};
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); return m.type === "error" ? p.reject(new Error(`${p.method}: ${m.message}`)) : p.resolve(m.result); }
  if (m.method === "network.beforeRequestSent" && m.params.isBlocked) void send("network.provideResponse", { request: m.params.request.request, statusCode: 200, headers: [
    { name: "content-type", value: { type: "string", value: "text/html; charset=utf-8" } },
    { name: "content-security-policy", value: { type: "string", value: "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'" } }], body: { type: "string", value: m.params.request.url.startsWith("https://www.csfd.cz/") ? csfd(m.params.request.url) : page() } });
  if (m.method === "log.entryAdded" && m.params.level === "error") logs.push(m.params.text);
};
const evaluate = async (context, expression, userActivation = false) => {
  const r = await send("script.evaluate", { expression: `(async()=>JSON.stringify(await (${expression})))()`, target: { context }, awaitPromise: true, userActivation });
  if (r.type === "exception") throw new Error(r.exceptionDetails.text);
  return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
};
const results = [];
const check = async (name, context, expression, ms = 8000) => {
  let value; const end = Date.now() + ms;
  do { try { value = await evaluate(context, expression); } catch (e) { value = false; } if (value) break; await sleep(200); } while (Date.now() < end);
  results.push([value ? "PASS" : "FAIL", name]); console.log(value ? "PASS" : "FAIL", name, typeof value === "boolean" ? "" : JSON.stringify(value));
};
const shadow = `document.querySelector("#milujufilmy-panel")?.shadowRoot`;
try {
  await send("session.new", { capabilities: {} });
  await send("session.subscribe", { events: ["network.beforeRequestSent", "log.entryAdded"] });
  await send("network.addIntercept", { phases: ["beforeRequestSent"], urlPatterns: [{ type: "pattern", protocol: "https", hostname: "www.ceskatelevize.cz" }, { type: "pattern", protocol: "https", hostname: "www.csfd.cz" }] });
  await send("webExtension.install", { extensionData: { type: "path", path: join(repo, "apps/extension/.output/firefox-mv2") } });
  const { context } = await send("browsingContext.create", { type: "tab" });
  await send("browsingContext.activate", { context });
  const go = (url) => send("browsingContext.navigate", { context, url, wait: "complete" });

  const chromeCtx = (await send("browsingContext.getTree", { "moz:scope": "chrome" })).contexts[0].context;
  await evaluate(chromeCtx, `(openTrustedLinkIn("moz-extension://${UUID}/options.html", "current"), true)`);
  await sleep(1500);
  await check("options page renders", context, `Boolean(document.querySelector("button"))`);

  await go("https://www.ceskatelevize.cz/porady/17338616473-helsinsky-syndrom/");
  await check("lookup rating shown in in-page panel", context, `${shadow}?.textContent.includes("78 %")`, 20000);
  await check("panel styled under strict page CSP", context, `getComputedStyle(${shadow}.querySelector(".panel-shell")).borderTopLeftRadius === "14px"`);
  await check("card badge added", context, `Boolean(document.querySelector("[data-milujufilmy-badge]"))`);
  await evaluate(context, `(${shadow}.querySelector('[aria-label="Skrýt panel MilujuFilmy"]').click(), true)`);
  await go("https://www.ceskatelevize.cz/porady/17338616473-helsinsky-syndrom/");
  await check("hidden state survives reload", context, `Boolean(${shadow}?.querySelector(".launcher"))`);
  await evaluate(context, `(${shadow}.querySelector(".launcher").click(), true)`);
  await evaluate(context, `(history.pushState({},"","/porady/1001879362-strach-nad-mestem/"),document.querySelector("#metadata").textContent=JSON.stringify({"@type":"Movie",name:"Strach nad městem"}),document.querySelector("h1").textContent="Strach nad městem",true)`);
  await check("SPA navigation updates primary title", context, `${shadow}?.querySelector(".title-card.primary h2")?.textContent === "Strach nad městem" && ${shadow}.querySelector(".title-card.primary").textContent.includes("78 %")`, 20000);
  await evaluate(context, `document.documentElement.requestFullscreen().then(()=>true)`, true);
  await check("panel hidden in fullscreen", context, `document.querySelector("#milujufilmy-panel").hidden === true`);
  await evaluate(context, `document.exitFullscreen().then(()=>true)`);
  await check("panel back after fullscreen", context, `document.querySelector("#milujufilmy-panel").hidden === false`);

  const chrome = (await send("browsingContext.getTree", { "moz:scope": "chrome" })).contexts[0].context;
  const clickAction = `(()=>{const w=CustomizableUI.getWidget("milujufilmy_milujufilmy_local-browser-action").forWindow(window).node;const b=w.querySelector(".unified-extensions-item-action-button")??w;b.dispatchEvent(new MouseEvent("mousedown",{bubbles:true,button:0}));b.dispatchEvent(new MouseEvent("mouseup",{bubbles:true,button:0}));b.click();return true})()`;
  await evaluate(chrome, `(CustomizableUI.addWidgetToArea("milujufilmy_milujufilmy_local-browser-action","nav-bar"), true)`);
  await sleep(800);
  await evaluate(chrome, clickAction).catch(e=>console.log("click", e.message));
  await check("toolbar button toggles panel on supported page", context, `Boolean(${shadow}.querySelector(".launcher"))`);
  await go("about:blank");
  await evaluate(chrome, `(SidebarController.hide(), true)`);
  await evaluate(chrome, clickAction);
  await check("toolbar button opens sidebar elsewhere", chrome, `SidebarController.isOpen && SidebarController.currentID.includes("milujufilmy")`);
} catch (e) { console.log("ERROR", e.message); results.push(["FAIL", e.message]); }
console.log("ČSFD fixture requests:", csfdRequests.join(" | "));
console.log("page errors:", logs.slice(0, 8));
await send("browser.close").catch(() => {}); await sleep(1500); fx.kill(); rmSync(profile, { recursive: true, force: true });
process.exit(results.some(([s]) => s === "FAIL") ? 1 : 0);
