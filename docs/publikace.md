# Balení a publikace (pro vývojáře)

Stav k prosinci 2026. Pravidla obchodů se mění, před odesláním je ověřte v odkazované dokumentaci. Rozšíření zatím v žádném obchodě publikované není a tento postup nebyl vyzkoušen odesláním.

## Nejdřív vyřešit

Bez těchto bodů publikace pravděpodobně neprojde nebo nebude v pořádku:

1. **Ikony.** Repozitář žádné nemá. Přidejte PNG 16, 32, 48, 96 a 128 px do `apps/extension/public/icon/` (WXT je zapíše do manifestu) a připravte snímky obrazovky.
2. **Licence dat.** IMDb datasety jsou jen pro [osobní nekomerční použití](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) a ČSFD se čte z veřejného HTML. Před veřejnou distribucí ověřte, že to podmínky obou služeb dovolují; případně zůstaňte u neveřejné distribuce.
3. **Zásady ochrany soukromí** na veřejné URL. Uveďte: z videoték se čte název, rok, typ, poskytovatel a ID obsahu; posílá se na backend na stejném počítači; ten název dohledává na ČSFD, Wikidata a DuckDuckGo; token a nastavení zůstávají lokálně; žádná analytika.
4. **Závislost na backendu.** Recenzent bez Dockeru rozšíření nevyzkouší. Přiložte postup spuštění (nikdy svůj token) a krátké video.
5. **Zdůvodnění oprávnění:**

| Oprávnění | Důvod |
| --- | --- |
| `storage` | párovací token, stav panelu |
| `tabs` | sledování změny URL a stavu pro kartu |
| `sidePanel` (jen Chromium) | postranní panel |
| `127.0.0.1` | lokální API |
| domény videoték | čtení viditelných názvů a vložení panelu |

## Před každým vydáním

1. Zvyšte `version` v `apps/extension/package.json` (obchody nepřijmou stejnou verzi dvakrát).
2. Zkontrolujte:

```sh
just test && just typecheck && just test-e2e
just build-firefox && just lint-firefox
just test-e2e-firefox   # backend musí být zastavený
just build-safari
```

3. Commitněte a označte tagem.
4. Zabalte:

| Obchod | Příkaz | Výstup v `apps/extension/.output` |
| --- | --- | --- |
| Chrome Web Store, Edge Add-ons | `just package` | `…-chrome.zip` |
| AMO | `just package-firefox` | `…-firefox.zip` |
| AMO (zdrojové kódy) | `just package-source` | `milujufilmy-source.zip` v kořeni repozitáře |

`data/`, token ani `.env` do žádného balíčku nepatří. `package-source` používá `git archive`, takže obsahuje jen commitnuté soubory.

## Chrome Web Store

Slouží i uživatelům Brave.

1. [Zaregistrujte vývojářský účet](https://developer.chrome.com/docs/webstore/register) (jednorázový poplatek) a zapněte [dvoufázové ověření](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification).
2. V [Developer Dashboard](https://chrome.google.com/webstore/devconsole): **Add new item** → nahrajte `…-chrome.zip`.
3. Vyplňte popis, snímky, záložku soukromí (jeden účel, zdůvodnění oprávnění, nakládání s daty, URL zásad) a testovací pokyny.
4. Zvolte viditelnost (Public, Unlisted, Private). Pro osobní nástroj dává smysl Unlisted nebo Private.
5. Odešlete ke kontrole ([postup](https://developer.chrome.com/docs/webstore/publish)).

## Edge Add-ons

1. Zaregistrujte se v Partner Center ([bez poplatku](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/publish/create-dev-account)).
2. Nahrajte stejný `…-chrome.zip`, vyplňte dostupnost, vlastnosti, soukromí a popisy.
3. Viditelnost je Public nebo Hidden. Certifikace může trvat až sedm pracovních dní ([postup](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/publish/publish-extension)).

## Firefox Add-ons (AMO)

Slouží i pro Zen.

**ID doplňku** `milujufilmy@milujufilmy.local` je v `apps/extension/wxt.config.ts`. Po prvním odeslání ho už nelze změnit, proto ho případně upravte předem (i v `test/manifest.test.ts`).

**Sběr dat:** manifest deklaruje `browsingActivity` a `websiteContent` ([pravidla](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)). Data sice míří na lokální backend, ale opouštějí doplněk a název putuje dál k externím zdrojům. Deklaraci držte v souladu se skutečností.

**Zdrojové kódy** jsou povinné, protože build používá bundler ([pravidla](https://extensionworkshop.com/documentation/publish/source-code-submission/)). Recenzent musí z archivu dostat shodný výstup. Do poznámek pro recenzenta vložte:

```text
Requirements: Node.js 22+, pnpm 12.4.2 (npm i -g pnpm@12.4.2)
pnpm install --frozen-lockfile
pnpm build:firefox
Output: apps/extension/.output/firefox-mv2
```

**Podpis a odeslání.** API klíče vytvoříte na [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/). Neukládejte je do repozitáře.

```sh
export WEB_EXT_API_KEY=…
export WEB_EXT_API_SECRET=…
just build-firefox && just package-source

# neveřejné podepsané XPI pro vlastní instalaci
npx web-ext@8 sign --source-dir apps/extension/.output/firefox-mv2 \
  --artifacts-dir apps/extension/.output \
  --channel unlisted --upload-source-code milujufilmy-source.zip
```

Podepsané XPI se uloží do `apps/extension/.output`.

Pro veřejný záznam použijte `--channel listed`; při první verzi je navíc potřeba `--amo-metadata` (kategorie, shrnutí, licence), nebo ZIP nahrajte ručně v Developer Hubu. Volby popisuje [reference web-ext](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/).

Unlisted XPI se samo neaktualizuje, pokud nenastavíte vlastní `update_url`; novou verzi rozešlete ručně.

`just lint-firefox` aktuálně hlásí 0 chyb a 4 varování `UNSAFE_VAR_ASSIGNMENT` z knihovny React.

## Safari (App Store)

Publikujte jen pro **macOS**: na iPhonu ani iPadu backend na `127.0.0.1` neběží.

1. [Apple Developer Program](https://developer.apple.com/programs/whats-included/) (99 USD ročně).
2. Balíček vytvořte jedním ze způsobů:
   - **Xcode:** `xcrun safari-web-extension-packager` (viz [lokální instalace](lokalni-instalace.md#aplikace-přes-xcode)), nastavte tým, vlastní bundle ID, ikony, pak **Product → Archive → Distribute App**.
   - **Bez Macu:** ZIP složky `safari-mv2` nahrajte do [Safari Web Extension Packager v App Store Connect](https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect).

```sh
just build-safari
(cd apps/extension/.output/safari-mv2 && zip -r ../milujufilmy-safari.zip .)
```

3. V App Store Connect doplňte záznam aplikace, soukromí, snímky a pokyny pro recenzenta, otestujte přes TestFlight a odešlete.

Před odesláním je nutné rozšíření v Safari skutečně vyzkoušet; zatím ověřené není.
