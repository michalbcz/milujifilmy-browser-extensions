# MilujuFilmy agent guide

## Scope and working conventions

- Personal, non-commercial extension that reads ratings from ČSFD, without any backend: MV3 for Chrome/Edge/Brave, MV2 for Firefox/Zen/Safari. Czech is the primary UI language. Actual store submission and commercial distribution need an explicit request.
- Read [README.md](README.md) for user setup and deployment. Treat current source and fresh command output as authoritative over old task summaries.
- Check `git status --short` first, preserve unrelated user changes, and keep edits scoped. Do not commit, push, publish, or reinstall the user's extension unless requested.
- Use the pnpm version declared in `package.json`; do not introduce npm/yarn lockfiles. Keep `pnpm-lock.yaml` updated with dependency changes.
- If the user invokes `/graphify`, use the installed graphify skill. Do not create a knowledge graph as a prerequisite for ordinary development.

## Where to work

- `apps/extension/src/types.ts`: shared title and rating types.
- `apps/extension/src/providers.ts`: provider registry, public DOM/URL title detection, and what counts as an opened title page.
- `apps/extension/src/csfd/parse.ts`: turns ČSFD documents into search, detail, challenge, denied, or unknown reports.
- `apps/extension/src/csfd/reader.ts`: the extension's own inactive ČSFD tab, serial reads, gaps, and timeouts.
- `apps/extension/src/csfd/queue.ts`: priorities (click, opened title, list), slow loading, back-off, and per-title status.
- `apps/extension/src/csfd/lookup.ts`, `store.ts`, `src/matching.ts`: finding, caching, and scoring matches.
- `apps/extension/entrypoints/`: `background.ts` (wiring and messages), `catalog.content.ts` (observers, badges, panel, navigation), `csfd.content.ts` (reads the ČSFD tab).
- `apps/extension/src/ui/`: shared ratings UI, embedded/native panels, and options.
- `apps/extension/test/` contains Vitest tests; `apps/extension/e2e/` contains browser tests.

## Commands (run from the repository root)

Use Node.js 22+ and pnpm. `justfile` provides convenience wrappers; the pnpm commands below also work without `just`.

```sh
pnpm install
pnpm --filter @milujufilmy/extension exec wxt prepare
pnpm test
pnpm typecheck
pnpm build
pnpm package
```

Extension TypeScript configuration extends generated `.wxt/tsconfig.json`; prepare it on a fresh checkout and do not commit it.

- `just dev` / `pnpm dev`: extension development server.
- `pnpm --filter @milujufilmy/extension exec playwright install chromium`: install the isolated E2E browser when needed.
- `just test-e2e`: build the extension and run browser tests against fixtures. Needs `openssl` for the local ČSFD stand-in.
- `just test-e2e-firefox` / `pnpm test:e2e:firefox`: smoke test in an installed Firefox with fixture data. Override the binary with `FIREFOX_BIN`.

## Verification

- Add a regression test for a behavior change, reproducing the failure before fixing it. Prefer synthetic DOM/HTML fixtures over network-dependent unit tests.
- For code changes, run `pnpm test`, `pnpm typecheck`, and `pnpm build`. For panel/content-script/navigation changes, also run fixture E2E. Run `pnpm package` when delivering an installable ZIP.
- For docs-only changes, check referenced paths/commands and whitespace; do not report application tests as freshly passing unless actually run.
- Automated tests must never contact the real ČSFD: its `robots.txt` disallows AI agents and `/hledat`. Ask the user for live checks of Strážce zákona (2008, ČSFD 228849), Helsinský syndrom (1224558), Strach nad městem (32437), and Tohle bude bolet (1131100); verify source identity, not just the rating.
- Playwright does not intercept the first load of a tab opened by an extension. Keep the host-resolver rules and the local HTTPS server in the E2E tests.
- Keep four claims separate: local tests, isolated browser E2E, live ČSFD checks by the user, and the user's installed Chrome extension. None proves broad acceptance across all providers or logged-in playback.
- After provider changes, report which services were actually checked. The broader manual UAT target is 3 movies, 3 series, and 2 episodes per service, including SPA navigation and fullscreen.

## Data and source invariants

- ČSFD is the only source. It is read only in the extension's own inactive tab. An ordinary page load there may run ČSFD's automatic browser check with the user's normal cookies; the user approved this on 2026-12-23. Never solve interactive challenges, read or copy cookies, or add other evasion.
- Read only the tab the extension opened. Never read ČSFD pages the user browses, and leave the tab alone once the user takes it over.
- Challenge, denied, timed-out, and unexpected pages mean "unavailable", never "not found". Keep serial reads, gaps, slow list loading (one title per 10 s), and exponential back-off. Only an explicit click may bypass them.
- An opened title loads automatically. Home and list page headings do not. List pages show cached ratings first.
- Keep the persistent cache, stale-data fallback with original timestamps, and short negative caching. Repeated or concurrent lookups reuse results.
- Manual corrections are provider-specific, never expire, survive cache clearing, and must not leak into automatic matches shared by providers.
- Known original titles and production years take precedence over ambiguous translated names. In particular, Strážce zákona / MR 73 (2008) must not become Lawman (1971). Preserve movie/series/episode distinctions (strict only when the page states the kind) and uncertainty warnings below 0.80.
- When changing matching semantics, raise the match key version in `store.ts` so old incorrect matches are not replayed. Do not invalidate manual corrections.
- The service worker can stop at any time: keep the tab id, back-off, and stopped state in session storage, and the page's periodic resend while work is pending.
- Never commit or distribute user browser profiles or a leftover `data/` folder (it may hold the former backend's token), and do not delete it without asking.

## Extension invariants and delivery

- Read public DOM metadata and URLs only; do not intercept provider private APIs, cookies, profiles, or browsing history. Send only the minimal title metadata needed for lookup.
- Handle at most 25 titles per page. Ignore late responses for obsolete tab/page generations and clean up observers and old badges.
- Keep styles isolated in Shadow DOM. The automatic panel is embedded in the page; do not depend on gesture-restricted native side-panel opening for automatic display.
- Preserve hide/show state per tab session, URL/SPA refresh, the prominent primary-title section, and “Další nalezené filmy na stránce”. Hide the panel and badges during player fullscreen without disturbing playback controls.
- Firefox and Safari builds (`pnpm build:firefox`, `pnpm build:safari`) go to `.output/firefox-mv2` and `.output/safari-mv2`. Keep per-browser differences in `wxt.config.ts` and `src/panel-actions.ts`.
- Production Chromium unpacked output is `apps/extension/.output/chrome-mv3`; `pnpm dev` overwrites the same directory, so rebuild before packaging or testing a production build. Edit source, never generated output.
- A new build does not itself reload an installed extension. Reload it through an allowed mechanism and refresh provider tabs; if browser automation denies an action, explain the specific blocker and request the minimal manual step rather than bypassing it or claiming deployment succeeded.
- Removing the extension deletes stored ratings and manual corrections. Keep test screenshots and reports in ignored output directories.
