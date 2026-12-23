import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { startCsfdServer } from "./csfd-server.mjs";

// All pages are fixtures and other hosts do not resolve, so the tests never contact the real sites.
// ČSFD needs a real server: Playwright does not intercept the first load of a tab opened by an extension.
const films: Record<string, { id: string; percent: number; type?: string }> = {
  "Helsinský syndrom": { id: "1224558", percent: 78, type: "TVSeries" },
  "Strach nad městem": { id: "32437", percent: 76 },
  "Druhý film": { id: "2002", percent: 62 },
  "Třetí film": { id: "2003", percent: 63 },
  "Čtvrtý film": { id: "2004", percent: 64 },
  "Pomalý film": { id: "2005", percent: 65 },
};
const html = (body: string) => ({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="cs"><meta charset="utf-8"><body>${body}</body></html>` });
const card = (name: string) => `<a href="/porady/${films[name]!.id}-x/" style="display:inline-block;width:200px;height:100px"><img alt="${name}"></a>`;
const titlePage = (name: string, cards: string[] = []) => html(`<main><script id="metadata" type="application/ld+json">{"@type":"${films[name]?.type ?? "Movie"}","name":"${name}"}</script><h1>${name}</h1>${cards.map(card).join("")}<button id="fullscreen" onclick="document.documentElement.requestFullscreen()">Fullscreen</button></main>`);

interface Csfd { requests: string[]; checked: boolean; denied: boolean; hang: boolean; }

async function csfdPage(csfd: Csfd, url: URL): Promise<string> {
  if (csfd.denied) return html("<h1>Oh noes!</h1><p>Přístup zamítnut</p>").body;
  if (!csfd.checked) {
    csfd.checked = true;
    return html('<title>Making sure you\'re not a bot!</title><script id="anubis_challenge" type="application/json">{}</script><script>setTimeout(() => location.reload(), 500)</script>').body;
  }
  if (csfd.hang) return html('<script id="anubis_challenge" type="application/json">{}</script>').body;
  const query = url.searchParams.get("q");
  csfd.requests.push(query ?? url.pathname);
  if (query !== null) {
    const film = films[query];
    if (query === "Pomalý film") await new Promise((done) => setTimeout(done, 1500));
    return html(`<div class="search-results"></div><div id="films">${film ? `<h3><a href="/film/${film.id}-x/prehled/">${query}</a> (2022)${film.type ? " (seriál)" : ""}</h3>` : ""}</div>`).body;
  }
  const [name, film] = Object.entries(films).find(([, item]) => url.pathname.startsWith(`/film/${item.id}-`)) ?? [];
  return html(film ? `<div class="film-rating-average">${film.percent}%</div><script type="application/ld+json">{"@type":"${film.type ?? "Movie"}","name":"${name}","dateCreated":"2022","aggregateRating":{"ratingCount":45}}</script>` : "<h1>ČSFD</h1>").body;
}

async function start(run: (page: Page, csfd: Csfd, context: BrowserContext, pages: Record<string, ReturnType<typeof html>>) => Promise<void>) {
  const extension = resolve(".output/chrome-mv3");
  const csfd: Csfd = { requests: [], checked: true, denied: false, hang: false };
  const server = await startCsfdServer((url) => csfdPage(csfd, url));
  const context = await chromium.launchPersistentContext("", { channel: "chromium", headless: true, args: [
    `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
    `--host-resolver-rules=MAP www.csfd.cz 127.0.0.1:${server.port}, MAP * ~NOTFOUND`, "--ignore-certificate-errors",
  ] });
  try {
    if (!context.serviceWorkers()[0]) await context.waitForEvent("serviceworker");
    const pages: Record<string, ReturnType<typeof html>> = {};
    await context.route("https://www.ceskatelevize.cz/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return pages[path] ? route.fulfill(pages[path]!) : route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => console.error("Page error:", error.message));
    await run(page, csfd, context, pages);
  } finally { await context.close(); server.close(); }
}
const ui = (page: Page) => {
  const panel = page.locator("#milujufilmy-panel");
  return { panel, primary: panel.getByRole("region", { name: "Hlavní titul" }), card: (name: string) => panel.getByRole("region", { name, exact: true }) };
};
const csfdTabs = (context: BrowserContext) => context.pages().filter((page) => page.url().startsWith("https://www.csfd.cz/"));

test("opened title: passes the browser check in an inactive tab, survives SPA navigation, hiding and fullscreen", async () => {
  await start(async (page, csfd, context, pages) => {
    csfd.checked = false;
    pages["/porady/17338616473-helsinsky-syndrom/"] = titlePage("Helsinský syndrom");
    await page.goto("https://www.ceskatelevize.cz/porady/17338616473-helsinsky-syndrom/");
    const { panel, primary } = ui(page);
    await expect(primary).toContainText("78 %", { timeout: 15_000 });
    await expect(primary.getByRole("link", { name: "ČSFD" })).toHaveAttribute("href", "https://www.csfd.cz/film/1224558-x/prehled/");
    await expect(primary).not.toContainText("Možná chybná shoda");
    await expect.poll(() => csfdTabs(context).length, { timeout: 10_000 }).toBe(0);

    await panel.getByRole("button", { name: "Skrýt panel MilujuFilmy" }).click();
    await page.reload();
    await panel.getByRole("button", { name: "Zobrazit panel MilujuFilmy" }).click();
    await expect(primary).toContainText("78 %");
    expect(csfd.requests).toEqual(["Helsinský syndrom", "/film/1224558-x/prehled/"]);

    const navigate = (name: string, path: string) => page.evaluate(({ name, path }) => {
      history.pushState({}, "", path);
      document.querySelector("#metadata")!.textContent = JSON.stringify({ "@type": "Movie", name });
      document.querySelector("h1")!.textContent = name;
    }, { name, path });
    await navigate("Pomalý film", "/porady/3-pomaly/");
    await expect(primary).toContainText("Pomalý film");
    await navigate("Strach nad městem", "/porady/1001879362-strach-nad-mestem/");
    await expect(primary.getByRole("heading")).toHaveText("Strach nad městem");
    await expect(primary).toContainText("76 %", { timeout: 20_000 });

    await page.locator("#fullscreen").click();
    await expect(panel).toBeHidden();
    await page.evaluate(() => document.exitFullscreen());
    await expect(panel).toBeVisible();
  });
});

test("list page: cached ratings at once, the rest slowly, a click goes first, no lookup of the heading", async () => {
  test.setTimeout(90_000);
  await start(async (page, csfd, _context, pages) => {
    pages["/porady/32437-x/"] = titlePage("Strach nad městem");
    pages["/filmy/"] = html(`<main><h1>Filmy</h1>${["Strach nad městem", "Druhý film", "Třetí film", "Čtvrtý film"].map(card).join("")}</main>`);
    const { primary, card: item } = ui(page);
    await page.goto("https://www.ceskatelevize.cz/porady/32437-x/");
    await expect(primary).toContainText("76 %", { timeout: 15_000 });
    csfd.requests.length = 0;

    await page.goto("https://www.ceskatelevize.cz/filmy/");
    await expect(item("Strach nad městem")).toContainText("76 %", { timeout: 2_000 });
    await expect(item("Druhý film")).toContainText("62 %", { timeout: 15_000 });
    await expect(item("Třetí film")).toContainText("ve frontě");
    await expect(primary).toContainText("zatím nenačteno");
    expect(csfd.requests).toEqual(["Druhý film", "/film/2002-x/prehled/"]);

    await page.locator("a[href='/porady/2004-x/'] [data-milujufilmy-badge]").click();
    await expect(item("Čtvrtý film")).toContainText("64 %", { timeout: 8_000 });
    expect(page.url()).toBe("https://www.ceskatelevize.cz/filmy/");
    expect(csfd.requests).not.toContain("Třetí film");
    await expect(item("Třetí film")).toContainText("63 %", { timeout: 20_000 });
    expect(csfd.requests).not.toContain("Filmy");
  });
});

test("opened title without type metadata finds the series", async () => {
  await start(async (page, _csfd, _context, pages) => {
    pages["/porady/17338616473-helsinsky-syndrom/"] = html("<main><h1>Helsinský syndrom</h1></main>");
    await page.goto("https://www.ceskatelevize.cz/porady/17338616473-helsinsky-syndrom/");
    await expect(ui(page).primary).toContainText("78 %", { timeout: 15_000 });
  });
});

test("denied access is reported as unavailable and a click retries; the user's own ČSFD tab is left alone", async () => {
  await start(async (page, csfd, context, pages) => {
    const own = await context.newPage();
    await own.goto("https://www.csfd.cz/film/32437-x/prehled/");
    csfd.denied = true;
    pages["/porady/32437-x/"] = titlePage("Strach nad městem");
    await page.bringToFront();
    await page.goto("https://www.ceskatelevize.cz/porady/32437-x/");
    const { panel, primary } = ui(page);
    await expect(panel.getByRole("alert")).toContainText("ČSFD odmítlo přístup", { timeout: 15_000 });
    await expect(primary).toContainText("nedostupné");
    csfd.denied = false;
    await primary.getByRole("button", { name: /Načíst hodnocení/ }).click();
    await expect(primary).toContainText("76 %", { timeout: 15_000 });
    await expect(panel.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => csfdTabs(context).length, { timeout: 10_000 }).toBe(1);
    expect(own.isClosed()).toBe(false);
  });
});

test("an old rating stays visible when its refresh fails, and can be retried", async () => {
  await start(async (page, csfd, context, pages) => {
    pages["/porady/32437-x/"] = titlePage("Strach nad městem");
    await page.goto("https://www.ceskatelevize.cz/porady/32437-x/");
    const { panel, primary } = ui(page);
    await expect(primary).toContainText("76 %", { timeout: 15_000 });
    await context.serviceWorkers()[0]!.evaluate(async () => {
      const { local } = (globalThis as any).chrome.storage;
      const { "detail:32437": detail } = await local.get("detail:32437");
      await local.set({ "detail:32437": { ...detail, at: 0 } });
    });
    csfd.denied = true;
    await page.reload();
    await expect(panel.getByRole("alert")).toBeVisible({ timeout: 15_000 });
    await expect(primary).toContainText("76 %");
    csfd.denied = false;
    await primary.getByRole("button", { name: /Načíst hodnocení/ }).click({ timeout: 5_000 });
    await expect(panel.getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
    await expect(primary).toContainText("76 %");
    await expect(primary.getByRole("button", { name: /Načíst hodnocení/ })).toHaveCount(0);
  });
});

test("a ČSFD tab the user switches to is theirs, even after switching back", async () => {
  await start(async (page, csfd, context, pages) => {
    csfd.hang = true;
    pages["/porady/32437-x/"] = titlePage("Strach nad městem");
    await page.goto("https://www.ceskatelevize.cz/porady/32437-x/");
    const { primary } = ui(page);
    await expect.poll(() => csfdTabs(context).length, { timeout: 10_000 }).toBe(1);
    const taken = csfdTabs(context)[0]!;
    await context.serviceWorkers()[0]!.evaluate(async () => {
      const { tabs } = (globalThis as any).chrome;
      const [before] = await tabs.query({ active: true });
      const [csfdTab] = await tabs.query({ url: "https://www.csfd.cz/*" });
      await tabs.update(csfdTab.id, { active: true });
      await tabs.update(before.id, { active: true });
    });
    await expect(primary).toContainText("nedostupné");
    csfd.hang = false;
    // The user browses on in that tab: the extension must neither read, navigate nor close it.
    await taken.goto("https://www.csfd.cz/film/32437-x/prehled/");
    await primary.getByRole("button", { name: /Načíst hodnocení/ }).click();
    await expect(primary).toContainText("76 %", { timeout: 15_000 });
    await expect.poll(() => csfdTabs(context).length, { timeout: 10_000 }).toBe(1);
    expect(taken.isClosed()).toBe(false);
  });
});

test("closing the ČSFD tab between two list titles stops the list", async () => {
  await start(async (page, csfd, context, pages) => {
    pages["/filmy/"] = html(`<main>${["Druhý film", "Třetí film"].map(card).join("")}</main>`);
    await page.goto("https://www.ceskatelevize.cz/filmy/");
    const { card: item } = ui(page);
    await expect(item("Druhý film")).toContainText("62 %", { timeout: 15_000 });
    await csfdTabs(context)[0]!.close();
    await expect(item("Třetí film")).toContainText("zatím nenačteno");
    await page.waitForTimeout(11_000);
    expect(csfd.requests).not.toContain("Třetí film");
  });
});

test("closing the ČSFD tab stops automatic loading; a pasted link corrects the match", async () => {
  await start(async (page, csfd, context, pages) => {
    csfd.hang = true;
    pages["/porady/32437-x/"] = titlePage("Strach nad městem", ["Druhý film"]);
    await page.goto("https://www.ceskatelevize.cz/porady/32437-x/");
    const { primary, card: item } = ui(page);
    await expect.poll(() => csfdTabs(context).length, { timeout: 10_000 }).toBe(1);
    await csfdTabs(context)[0]!.close();
    await expect(primary).toContainText("nedostupné");
    await expect(item("Druhý film")).toContainText("zatím nenačteno");
    await page.waitForTimeout(3_000);
    expect(csfdTabs(context)).toHaveLength(0);

    csfd.hang = false;
    await primary.getByText("Změnit shodu").click();
    await primary.getByRole("textbox").fill("https://www.csfd.cz/film/2003-x/recenze/");
    await primary.getByRole("button", { name: "Použít odkaz" }).click();
    await expect(primary).toContainText("63 %", { timeout: 15_000 });
    await expect(primary).not.toContainText("Možná chybná shoda");
    await page.reload();
    await expect(primary).toContainText("63 %");
  });
});
