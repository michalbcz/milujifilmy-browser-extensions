# ČSFD-only extension without a backend

**Goal:** show ČSFD ratings with nothing but the browser extension: no Docker, API, or pairing token.
**Non-goals:** IMDb, Wikidata and DuckDuckGo lookups; solving interactive challenges; store publication.

## Approaches

1. **Background `fetch`.** Smallest, but ČSFD answers scripted requests with an Anubis check page (seen 2026-12-23).
2. **Own inactive ČSFD tab (chosen by the user).** The page loads like any other visit; a content script reads it.
3. **Keep a smaller backend.** Rejected: the point is to remove it.

## Behaviour (decided by the user)

- An opened title is looked up immediately.
- On list pages, cached ratings show at once. Missing ones load slowly, one title per 10 s.
- Clicking a title's ČSFD badge (or the panel button) moves it to the front.

## Design

- `src/csfd/parse.ts`: turns a ČSFD `Document` into a report: search, detail, challenge, denied, or unknown.
- `entrypoints/csfd.content.ts`: asks the background whether this is the extension's own tab. Only then does it read the page, so the user's own ČSFD browsing is never read.
- `src/csfd/reader.ts`: owns one inactive tab. Reads are serial, at least 1.5 s apart, 30 s timeout. A challenge page means "wait", because the check finishes and navigates by itself. The tab is closed when idle, and left alone if the user has taken it over.
- `src/csfd/store.ts`: `storage.local`, one entry per key. Match (versioned), detail (24 h, stale data kept with its original timestamp), "not found" (12 h), and manual corrections (never expire).
- `src/csfd/lookup.ts`: search, pick, verify the detail, store.
- `src/csfd/queue.ts`: priority is click, then opened title, then list. Work is derived from what tabs currently show, so abandoned titles drop out.

Rules that are easy to miss:

- A page only counts as an opened title with title metadata (JSON-LD) or a detail-style URL. A home page never triggers a lookup by itself.
- List cards guess their type. An exact name of another type is accepted there, but marked uncertain. An opened title is strict only if its page or address states the type.
- ČSFD lists films under their Czech names, so up to two results with another name are checked against the names on their film page.
- Without a year, several identical names are marked uncertain.
- Timeouts, denials and unexpected pages are "unavailable", never "not found". They back off from 30 s up to 1 h; a click may retry.
- If the user closes the ČSFD tab or switches to it, slow loading pauses until a click or a new opened title.
- The page resends its wanted titles every 20 s while something is pending, so the queue survives service-worker shutdown.

## Steps

1. Types, parsing, matching, store, with unit tests.
2. Reader, lookup, queue, with unit tests using a fake tab and clock.
3. Background, ČSFD content script, catalogue badges, panel, options, manifest.
4. Remove `apps/local-api`, `packages/contracts`, Docker and token tooling.
5. Browser tests with fixture pages; README, docs, `AGENTS.md`.

**Not provable with fixtures:** that ČSFD's check completes in an inactive tab, and that the live markup still matches. This needs a manual check in the user's browser.
