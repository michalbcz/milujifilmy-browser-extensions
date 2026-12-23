# Sestavení a lokální používání

## Co je ověřené

| Prohlížeč | Build | Stav ověření (prosinec 2026) |
| --- | --- | --- |
| Chrome (a Edge) | `chrome-mv3` | automatický E2E test v Playwright Chromium |
| Brave | `chrome-mv3` | **neověřeno**, stejný build jako Chrome |
| Firefox 140+ | `firefox-mv2` | automatický test s testovacími daty ve Firefoxu 161, headless (`just test-e2e-firefox`) |
| Zen | `firefox-mv2` | **neověřeno**, stejný build jako Firefox |
| Safari | `safari-mv2` | **jen sestaveno**, v prohlížeči nespuštěno |

Testy používají ukázkové stránky. Žádný neprošel přihlášeným přehráváním na skutečných videotékách ani proti skutečnému ČSFD.

## Společné kroky

### 1. Požadavky

- Node.js 22+, `pnpm` 12.4.2 (`npm i -g pnpm@12.4.2`, nebo `corepack enable`, pokud Corepack máte);
- volitelně [`just`](https://just.systems). Bez něj použijte uvedené příkazy `pnpm`.

```sh
just doctor   # nebo: node scripts/doctor.mjs
just setup    # nebo: pnpm install
```

### 2. Po instalaci

Po instalaci i po každém novém načtení rozšíření **obnovte karty s videotékami**.

## Chrome (a Edge)

1. `just build` (nebo `pnpm build`).
2. Otevřete `chrome://extensions` (Edge: `edge://extensions`).
3. Zapněte **Režim pro vývojáře**.
4. **Načíst rozbalené** → `apps/extension/.output/chrome-mv3`.

Aktualizace: `just build`, na stránce rozšíření **Obnovit** (⟳), obnovit karty.
Vývoj: `just dev` a načtěte stejnou složku. Vývojový build ji přepíše, takže před dalším běžným používáním spusťte znovu `just build`.

## Brave

Stejný build a postup jako Chrome, adresa je `brave://extensions`. Pokud se hodnocení nenačtou, zkontrolujte, zda se v běžné kartě otevře ČSFD a neblokují ho Brave Shields.

## Firefox

### Dočasné načtení (vývoj a zkoušení)

1. `just build-firefox` (nebo `pnpm build:firefox`).
2. Otevřete `about:debugging#/runtime/this-firefox`.
3. **Načíst dočasný doplněk** (*Load Temporary Add-on*) → vyberte `apps/extension/.output/firefox-mv2/manifest.json`.

Dočasný doplněk **zmizí po ukončení Firefoxu**.

Aktualizace: `just build-firefox`, v `about:debugging` **Znovu načíst**, obnovit karty.
Vývoj s automatickým spuštěním Firefoxu: `just dev-firefox`. Přepisuje `.output/firefox-mv2`; před běžným používáním spusťte znovu `just build-firefox`.

### Trvalá instalace

Běžný (release) Firefox nainstaluje jen soubor XPI podepsaný Mozillou. Možnosti:

- **Unlisted podpis přes AMO** (doporučeno): doplněk se nezveřejní, dostanete podepsané XPI, které otevřete ve Firefoxu. Postup je v [publikace.md](publikace.md#firefox-add-ons-amo).
- **Developer Edition, Nightly nebo ESR**: v `about:config` nastavte `xpinstall.signatures.required` na `false` a nainstalujte ZIP z `just package-firefox` přes `about:addons` → ozubené kolo → *Instalovat doplněk ze souboru*.

### Odlišnosti od Chrome

- Tlačítko rozšíření je v nabídce doplňků (ikona puzzle); můžete si ho připnout na lištu.
- Na podporované videotéce tlačítko skrývá a zobrazuje panel ve stránce, jinde otevírá postranní panel Firefoxu.
- Vyžadován je Firefox 140 nebo novější.

## Zen

Zen vychází z Firefoxu, použijte **build pro Firefox** a stejný postup s `about:debugging`. Na Zenu jsme nic neověřili:

- Trvalá instalace: počítejte s podepsaným (unlisted) XPI. Zda Zen respektuje `xpinstall.signatures.required=false`, ověřte sami.
- Postranní panel: Zen má vlastní rozhraní a nemusí postranní panel doplňků zobrazit. Panel přímo ve stránce na něm nezávisí.

## Safari

Podporovaný cíl je jen **macOS**; iPhone ani iPad jsme nezkoušeli.

### Dočasné rozšíření (bez Xcode)

1. `just build-safari` (nebo `pnpm build:safari`).
2. Safari → **Nastavení → Pokročilé** → zobrazit funkce pro webové vývojáře.
3. Záložka **Vývojář**: povolte nepodepsaná rozšíření (*Allow unsigned extensions*).
4. **Přidat dočasné rozšíření** (*Add Temporary Extension…*) → složka `apps/extension/.output/safari-mv2`.
5. **Nastavení → Rozšíření** → MilujuFilmy zapněte a povolte přístup na videotéky a na `www.csfd.cz`.

Safari dočasné rozšíření odstraní po 24 hodinách nebo po ukončení a povolení nepodepsaných rozšíření se po ukončení vynuluje ([dokumentace Apple](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)). Pokud vaše verze Safari tlačítko nemá, použijte Xcode.

### Aplikace přes Xcode

Vyžaduje plný Xcode (samotné Command Line Tools nestačí):

```sh
just build-safari
xcrun safari-web-extension-packager apps/extension/.output/safari-mv2 \
  --project-location ~/MilujuFilmy-safari --app-name MilujuFilmy \
  --bundle-identifier cz.example.milujufilmy --macos-only
```

Starší Xcode má nástroj pod názvem `safari-web-extension-converter`. V Xcode projekt spusťte (**Run**) a rozšíření zapněte v nastavení Safari. Projekt odkazuje na sestavené soubory, takže po novém buildu stačí spustit znovu.

### Omezení

- Safari nemá postranní panel; používá se panel ve stránce. Mimo videotéky tlačítko otevře možnosti.
- Čtení ČSFD z karty na pozadí v Safari **není ověřené**. Pokud panel hlásí nedostupné ČSFD, podívejte se do konzole pozadí rozšíření (nabídka Vývojář).

## Řešení potíží

| Příznak | Postup |
| --- | --- |
| „ČSFD odmítlo přístup“ nebo „neodpovědělo včas“ | Otevřete `https://www.csfd.cz/` v běžné kartě, dokončete případnou kontrolu a v panelu zvolte **Zkusit znovu**. |
| Seznam se přestal načítat („zatím nenačteno“) | Zavřeli jste kartu s ČSFD. Klikněte na titul nebo **Načíst hned**. |
| „ČSFD vrátilo nečekanou stránku“ | ČSFD zřejmě změnilo vzhled stránek; je potřeba upravit `apps/extension/src/csfd/parse.ts`. |
| Špatný film | **Změnit shodu** → vložte odkaz na ČSFD. |
| Panel se neobjeví | Obnovte kartu; zkontrolujte oprávnění rozšíření pro daný web. |
