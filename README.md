# MilujuFilmy

Osobní, nekomerční rozšíření pro Chrome, Edge, Brave, Firefox, Zen a Safari. Na Netflixu, HBO Max, Disney+, Prime Video, Oneplay, prima+, iVysílání a Stream.cz rozpozná otevřený titul a viditelné karty a ukáže k nim hodnocení z ČSFD. Nepotřebuje žádný server ani párování. Panel hodnocení se otevře automaticky přímo na stránce; hlavní titul je zvýrazněný a ostatní jsou pod „Další nalezené filmy na stránce“.

**Kdy se co načítá:** otevřený titul hned. Na stránkách se seznamem se uložená hodnocení ukážou okamžitě a chybějící se načítají pomalu, jeden titul za 10 sekund. Kliknutím na odznak „ČSFD ↻“ na kartě (nebo na „Načíst hned“ v panelu) titul předběhne ostatní. Rozšíření si k tomu otevírá jednu vlastní kartu s ČSFD na pozadí a po dokončení ji zavře.

> **Stav ověření:** automatické testy běží jen nad ukázkovými stránkami. Čtení skutečného ČSFD, včetně jeho kontroly prohlížeče v kartě na pozadí, zatím ověřené není.

Panel zavřete křížkem. Vrátíte ho tlačítkem „MilujuFilmy · hodnocení“ nebo ikonou rozšíření. Skrytí se pamatuje pro danou kartu během aktuální relace prohlížeče, včetně změny stránky. Při změně URL (i bez reloadu v SPA), zpět/vpřed a změně metadat se údaje obnoví. Ve fullscreenu se panel i odznaky skryjí. Nativní postranní panel (Chrome, Firefox) má stejné zobrazení a sleduje aktivní kartu; automatické otevírání zajišťuje panel ve Shadow DOM, protože nativní `sidePanel.open()` vyžaduje uživatelské gesto.

## Instalace krok za krokem

Rozšíření není v žádném obchodě, proto si ho sestavíte a načtete ručně. Potřebujete [Node.js 22+](https://nodejs.org) a [Git](https://git-scm.com).

### 1. Sestavení

```sh
npm i -g pnpm@12.4.2
git clone https://github.com/michalbcz/milujifilmy-browser-extensions.git
cd milujifilmy-browser-extensions
pnpm install
pnpm build            # Chrome, Edge, Brave
pnpm build:firefox    # Firefox, Zen
```

Stačí příkaz pro váš prohlížeč. Hotové rozšíření najdete v `apps/extension/.output/chrome-mv3`, resp. `apps/extension/.output/firefox-mv2`. Složka `.output` začíná tečkou, takže ji systém může skrývat; na Macu ji v dialogu pro výběr zobrazíte zkratkou **Cmd+Shift+.** (tečka).

### 2a. Chrome, Edge a Brave

1. Do adresního řádku napište `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Zapněte **Režim pro vývojáře**.
3. Klikněte na **Načíst rozbalené** a vyberte celou složku `apps/extension/.output/chrome-mv3`.
4. V seznamu se objeví **MilujuFilmy**. Ikonu si můžete připnout přes nabídku rozšíření (puzzle) vedle adresního řádku.

Složku pak nemažte ani nepřesouvejte, prohlížeč z ní rozšíření načítá.

### 2b. Firefox

1. Do adresního řádku napište `about:debugging#/runtime/this-firefox`.
2. Klikněte na **Načíst dočasný doplněk** a vyberte soubor `apps/extension/.output/firefox-mv2/manifest.json`.

Takto načtený doplněk po ukončení Firefoxu zmizí. Trvalou instalaci, Zen a Safari popisuje [podrobný návod](docs/lokalni-instalace.md).

### 3. Vyzkoušení

1. Obnovte už otevřené karty s videotékami.
2. Otevřete libovolný film, například na [iVysílání](https://www.ceskatelevize.cz/ivysilani/). Vpravo nahoře se objeví panel a na chvíli i karta s ČSFD na pozadí.
3. Pokud panel hlásí nedostupné ČSFD, otevřete [www.csfd.cz](https://www.csfd.cz/) v běžné kartě, dokončete případnou kontrolu a v panelu klikněte na **Zkusit znovu**.

### Aktualizace

Ve složce projektu spusťte `git pull`, `pnpm install` a znovu příkaz pro sestavení. Potom na stránce rozšíření klikněte u MilujuFilmy na **Obnovit** (⟳), ve Firefoxu na **Znovu načíst**, a obnovte karty s videotékami. Rozšíření neodstraňujte, smazala by se uložená hodnocení i ruční opravy.

## Návody

- [Sestavení a lokální používání](docs/lokalni-instalace.md) v Chrome, Brave, Firefoxu, Zen a Safari, včetně míry ověření jednotlivých prohlížečů.
- [Balení a publikace v oficiálních obchodech](docs/publikace.md) pro vývojáře.

## Přechod z verze s backendem

Docker, párovací token ani lokální API už nejsou potřeba. Starý kontejner zastavte **před** aktualizací repozitáře příkazem `docker compose down` (nová verze už `docker-compose.yml` neobsahuje, později ho zastavíte v Docker Desktopu). Pak rozšíření znovu sestavte, načtěte a povolte mu přístup na `www.csfd.cz`, pokud se prohlížeč zeptá.

IMDb hodnocení a ruční opravy uložené ve starém backendu se nepřenášejí. Složku `data/` nová verze nepoužívá; obsahuje starou databázi a token, takže ji nikde nesdílejte.

## Vývoj

### Požadavky

- Node.js 22 nebo novější a `pnpm` ve verzi z `package.json` (`npm i -g pnpm@12.4.2`, nebo přes Corepack, pokud ho máte);
- jeden z podporovaných prohlížečů.

### První spuštění

```sh
just setup
just dev
```

`just dev` ponechte běžet. V Chrome přejděte na `chrome://extensions`, v Edge na `edge://extensions`, zapněte **Režim pro vývojáře** a zvolte **Načíst rozbalené**. Vyberte `apps/extension/.output/chrome-mv3` (vývojový i produkční build používají stejnou složku).

Při úpravě content scriptu, panelu nebo manifestu WXT výstup aktualizuje; na stránce rozšíření pak použijte tlačítko pro opětovné načtení rozšíření.

## Testování

Před odesláním změny spusťte kompletní kontrolu:

```sh
just test
just typecheck
just test-e2e
```

`just test` spustí unit testy, `just typecheck` kontroluje TypeScript. Po změně adaptérů proveďte také ruční UAT na přihlášeném účtu: u každé služby alespoň 3 filmy, 3 seriály a 2 epizody, včetně navigace SPA a fullscreenu.

Pro E2E nejprve nainstalujte testovací prohlížeč: `pnpm --filter @milujufilmy/extension exec playwright install chromium`. Testy používají dočasný profil, místo ČSFD lokální HTTPS server s ukázkovými stránkami (vyžaduje `openssl`) a jiné adresy blokují, takže skutečné weby nekontaktují. Ověřují kontrolu prohlížeče na ČSFD, frontu na stránce se seznamem, kliknutí, odepřený přístup, opakování neúspěšné obnovy, zavření a převzetí karty s ČSFD, ruční opravu, SPA navigaci a fullscreen.

Skutečné ČSFD automatické testy neověřují. Po změně čtení ČSFD zkuste ručně na iVysílání tituly Strážce zákona (2008, ČSFD 228849), Helsinský syndrom (1224558), Strach nad městem (32437) a Tohle bude bolet (1131100) a zkontrolujte, že odkaz vede na správné ID. Vyzkoušejte i titul, který ČSFD nemá: panel má hlásit „nenalezeno“, ne „nedostupné“.

## Build a distribuce

| Cíl | Build | ZIP |
| --- | --- | --- |
| Chrome, Edge, Brave | `just build` | `just package` |
| Firefox, Zen | `just build-firefox` | `just package-firefox` |
| Safari | `just build-safari` | – |

Výstupy jsou v `apps/extension/.output`. Postup publikace, podpisu a podmínky pro obchody popisuje [docs/publikace.md](docs/publikace.md).

## Jak to funguje

- Content script pracuje výhradně s URL a veřejně vykresleným DOM; nečte cookies ani interní API videoték.
- Nejdřív zpracuje aktuální titul, následně další viditelné karty (celkem nejvýše 25 titulů). `MutationObserver`, `IntersectionObserver` a sledování URL zajišťují SPA navigaci a virtualizované seznamy. Opožděná odpověď pro starou stránku nesmí přepsat nový titul. Panel rozlišuje načítání, čekání ve frontě, nenalezený titul a nedostupný zdroj. Nadpis úvodní stránky nebo seznamu se sám nevyhledává.
- ČSFD odpovídá na skriptové požadavky kontrolou prohlížeče (Anubis). Rozšíření proto otevře běžnou neaktivní kartu, kde kontrola proběhne jako při každé jiné návštěvě, a content script z ní přečte výsledky hledání a detail filmu. Čte výhradně tuto svou kartu; ČSFD, které si otevřete sami, ne.
- Pokud ČSFD přístup odmítne, chce ruční zásah, vrátí nečekanou stránku nebo neodpoví do 30 sekund, titul se označí jako nedostupný (ne jako nenalezený) a další automatický pokus přijde po 30 sekundách, postupně až po hodině. Tlačítkem „Zkusit znovu“ to zkusíte hned, i když je vidět starší hodnocení. Titul s nečekanou stránkou se sám znovu nezkouší, dokud ho neotevřete znovu. Interaktivní ochranu rozšíření neřeší.
- Stránky se načítají po jedné s odstupem alespoň 1,5 sekundy. Jakmile se do karty s ČSFD přepnete, je vaše: rozšíření ji už nečte, nepřesměruje ani nezavře. Po přepnutí nebo zavření se načítání seznamu zastaví do dalšího kliknutí nebo otevření titulu.
- Hodnocení se ukládají v prohlížeči (`storage.local`) a jsou společná pro všechny videotéky. Po 24 hodinách se obnoví; do té doby i při výpadku zůstává poslední hodnota s původním časem. Nenalezený titul se zkusí znovu po 12 hodinách.
- Výsledky se rozlišují podle názvu, roku a typu. U karet v seznamu a u stránek bez údaje o typu je typ jen odhad, proto se u nich přesná shoda názvu jiného typu přijme jako „Možná chybná shoda“. Stejně se označí více stejných názvů, když není znám rok.
- ČSFD vypisuje filmy pod českým názvem. Když žádný výsledek názvem neodpovídá, rozšíření ověří až dva z nich podle ostatních názvů na stránce filmu (např. „Fear over the City“ → „Strach nad městem“).
- Ruční oprava („Změnit shodu“) platí pro danou videotéku a titul, nevyprší a zůstane i po vymazání uložených hodnocení v Možnostech.

## Omezení v1

Adaptéry mají obecné veřejné DOM selektory a izolují chybu konkrétní služby. HTML konkrétní videotéky se proto může změnit; před běžným používáním je nutné udělat plánované ruční UAT na přihlášených účtech (3 filmy, 3 seriály a 2 epizody na službu). Rozšíření zatím není publikované v žádném obchodě. Jediným zdrojem je ČSFD; IMDb hodnocení tato verze nemá.

Rozšíření je pro osobní nekomerční použití a odkazuje na ČSFD jako zdroj. [robots.txt ČSFD](https://www.csfd.cz/robots.txt) nepovoluje robotům stránky hledání (`/hledat`); berte na to ohled a rozšíření nepoužívejte k hromadnému stahování.
