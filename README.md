# Tábori segítők

Webes nyilvántartás a matektáborok segítőiről: ki melyik táborban segített, mi az emailcíme, és a következő táborban melyik félnapokon tud ott lenni.

Az oldal GitHub Pagesen fut, az adatok egy Google-táblázatban vannak. Megnyitni a táborvezetők közös jelszavával lehet. A jelszót a Google-szkript ellenőrzi: nélküle nem ad ki adatot, és nem is módosít. A jelszót, neveket és emailcímeket ne tedd ebbe a repóba, mert nyilvános.

## Beállítás

### 1. A táblázat és a szkript

1. Nyiss egy új Google-táblázatot: <https://sheets.new>. Adj neki nevet, például „Tábori segítők”.
2. Bővítmények → Apps Script. Töröld, ami a szerkesztőben van, és másold be az [apps-script/Kod.gs](apps-script/Kod.gs) teljes tartalmát. Mentsd el (Ctrl+S).
3. Állítsd be a közös jelszót: bal oldalt a fogaskerék (Project Settings) → Script Properties → Add script property. A neve `JELSZO`, az értéke a legalább 10 karakteres jelszó. Utána a szerkesztőben válaszd ki a `jelszoEllenorzes` függvényt, és nyomd meg a Run gombot; a „Rendben” üzenetnek kell megjelennie.
4. Telepítés → Új telepítés, a fogaskeréknél válaszd a „Webalkalmazás” típust.
   - Végrehajtás a következőként: **Én**
   - Hozzáféréssel rendelkezik: **Bárki** (ne a „Bárki, aki rendelkezik Google-fiókkal”)
5. Telepítés, majd engedélyezd a hozzáférést. Ha a Google azt írja, hogy nem ellenőrizte az alkalmazást: Speciális → Ugrás a projekthez. Ez a saját szkripted, és csak ehhez a táblázathoz fér hozzá.
6. Másold ki a webalkalmazás címét (`https://script.google.com/macros/s/…/exec`), és írd be a [beallitas.js](beallitas.js) fájlba az idézőjelek közé.

Amíg a cím üres, az oldal próbaadatokkal működik.

A jelszó cseréjéhez elég a `JELSZO` értékét átírni, újratelepíteni nem kell. A régi jelszóval ezután senki nem tud belépni.

### 2. Az oldal

Settings → Pages → Deploy from a branch, `main`, `/ (root)`. Ingyenes GitHub-csomagban ehhez a repónak nyilvánosnak kell lennie (Settings → General → Change visibility).

### 3. Kezdőadatok

A jobb felső „⋯” menüben az „Adatok betöltése fájlból” ponttal. A betöltés csak hozzátesz, a meglévő adatokat nem írja felül.

## A táblázat kézi szerkesztése

A cellák átírhatók, új segítőt vagy tábort a lap aljára is fel lehet venni (az azonosítót hagyd üresen). Az azonosítókat, az oszlopok sorrendjét és a lapok nevét ne változtasd meg. Korábbi állapot: Fájl → Korábbi verziók.

## Fejlesztés

- `logika.js`: az adatokon végezhető műveletek, a böngésző és a szkript is ezt használja
- `apps-script/tarolo.gs`: a táblázat olvasása és írása
- `npm run build`: a kettőből elkészíti az `apps-script/Kod.gs` fájlt
- `npm test`: tesztek (Node 22, telepítendő csomag nincs)

Ha a `Kod.gs` változott, be kell másolni újra, majd Telepítés → Telepítések kezelése → Szerkesztés → Új verzió. Így a cím ugyanaz marad.

A logó A Gondolkodás Öröme Alapítványé (agondolkodasorome.hu). A betűtípus az [Andika](https://software.sil.org/andika/), licence: `betutipus/LICENSE`.
