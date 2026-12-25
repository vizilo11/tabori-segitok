/**
 * Tábori segítők: a Google-táblázatot olvasó és író szkript.
 * Ezt a fájlt teljes egészében másold be a táblázathoz tartozó Apps Script szerkesztőbe.
 *
 * A közös jelszó nem ide kerül, hanem a Project Settings → Script Properties részbe,
 * JELSZO néven. Beállítás után futtasd egyszer a jelszoEllenorzes függvényt.
 *
 * @OnlyCurrentDoc
 */

var LAPOK = {
  segitok: { nev: 'Segítők', fejlec: ['Azonosító', 'Név', 'Más nevek', 'Email'] },
  taborok: { nev: 'Táborok', fejlec: ['Azonosító', 'Név', 'Félnapok száma', 'Állapot', 'Év'] },
  jelenlet: { nev: 'Jelenlét', fejlec: ['Tábor azonosító', 'Segítő azonosító', 'Félnapok', 'Tábor', 'Segítő'] }
};

function doGet() {
  // Adatot csak a doPost ad ki, jelszóval: a címben küldött jelszó naplókba kerülhetne.
  return valasz(function () { throw new Error('Az adatokhoz jelszó kell. Frissítsd az oldalt.'); });
}

function doPost(keres) {
  return valasz(function () {
    var adat = JSON.parse(keres.postData.contents);
    if (egysegesJelszo(adat.jelszo) !== beallitottJelszo()) {
      Utilities.sleep(1500); // lassítja a próbálgatást
      var hiba = new Error('Hibás jelszó.');
      hiba.rosszJelszo = true;
      throw hiba;
    }
    return zarral(function () {
      var a = beolvas();
      if (!adat.muvelet) return a;
      var uj = vegrehajt(a, adat.muvelet);
      kiir(uj);
      return uj;
    });
  });
}

function egysegesJelszo(jelszo) {
  return String(jelszo || '').normalize('NFC').trim();
}

// Ha nincs rendesen beállítva jelszó, senki nem kap adatot.
function beallitottJelszo() {
  var jelszo = egysegesJelszo(PropertiesService.getScriptProperties().getProperty('JELSZO'));
  if (jelszo.length < 10) {
    throw new Error('A Google-szkriptben nincs beállítva legalább 10 karakteres JELSZO.');
  }
  return jelszo;
}

// Kézzel futtatható: megmondja, hogy a jelszó és a táblázat is rendben van-e.
function jelszoEllenorzes() {
  beallitottJelszo();
  beolvas();
  console.log('Rendben, a jelszó be van állítva.');
}

function valasz(feladat) {
  var eredmeny;
  try {
    eredmeny = { allapot: feladat() };
  } catch (hiba) {
    eredmeny = { hiba: hiba.message, rosszJelszo: hiba.rosszJelszo === true };
  }
  return ContentService.createTextOutput(JSON.stringify(eredmeny)).setMimeType(ContentService.MimeType.JSON);
}

// Egyszerre csak egy kérés dolgozhat a táblázaton, így nem írják felül egymást.
function zarral(feladat) {
  var zar = LockService.getScriptLock();
  if (!zar.tryLock(20000)) throw new Error('A táblázat most foglalt, próbáld újra egy kicsit később.');
  try {
    var eredmeny = feladat();
    SpreadsheetApp.flush();
    return eredmeny;
  } finally {
    zar.releaseLock();
  }
}

function lap(leiras) {
  var tabla = SpreadsheetApp.getActiveSpreadsheet();
  var l = tabla.getSheetByName(leiras.nev);
  if (!l) {
    l = tabla.insertSheet(leiras.nev);
    l.getRange(1, 1, 1, leiras.fejlec.length).setValues([leiras.fejlec]).setFontWeight('bold');
    l.setFrozenRows(1);
  }
  return l;
}

function sorok(leiras) {
  var l = lap(leiras);
  var ertekek = l.getRange(1, 1, Math.max(l.getLastRow(), 1), leiras.fejlec.length).getDisplayValues();
  // Régebbi táblázatban még hiányozhat egy később bevezetett oszlop fejléce.
  if (ertekek.shift().indexOf('') >= 0) {
    l.getRange(1, 1, 1, leiras.fejlec.length).setValues([leiras.fejlec]).setFontWeight('bold');
  }
  return ertekek;
}

function beolvas() {
  var potolt = false;
  function azonosito(ertek) {
    if (ertek) return ertek;
    potolt = true; // kézzel beírt sor: most kap azonosítót
    return Utilities.getUuid();
  }

  var a = uresAllapot();
  sorok(LAPOK.segitok).forEach(function (s) {
    if (tisztit(s[1])) a.segitok.push({ id: azonosito(s[0]), nev: tisztit(s[1]), masNevek: tisztit(s[2]), email: tisztit(s[3]) });
  });
  sorok(LAPOK.taborok).forEach(function (s) {
    if (!tisztit(s[1])) return;
    var db = parseInt(s[2], 10);
    var ev = parseInt(s[4], 10);
    a.taborok.push({
      id: azonosito(s[0]),
      nev: tisztit(s[1]),
      ev: ev >= 1950 && ev <= 2100 ? ev : null,
      felnapok: db >= 0 && db <= MAX_FELNAP ? db : 0,
      allapot: kulcs(s[3]) === 'megvolt' ? 'megvolt' : 'tervezett'
    });
  });
  sorok(LAPOK.jelenlet).forEach(function (s) {
    var tabor = a.taborok.find(function (t) { return t.id === s[0]; });
    var segito = a.segitok.find(function (x) { return x.id === s[1]; });
    if (!tabor || !segito || jelenletSor(a, tabor.id, segito.id)) return;
    a.jelenlet.push({ taborId: tabor.id, segitoId: segito.id, felnapok: felnapLista(s[2].match(/\d+/g), tabor.felnapok) });
  });

  if (potolt) kiir(a);
  return a;
}

function kiir(a) {
  var taborNev = {};
  var segitoNev = {};
  a.taborok.forEach(function (t) { taborNev[t.id] = t.nev; });
  a.segitok.forEach(function (s) { segitoNev[s.id] = s.nev; });

  lapotIr(LAPOK.segitok, a.segitok.map(function (s) { return [s.id, s.nev, s.masNevek, s.email]; }));
  lapotIr(LAPOK.taborok, a.taborok.map(function (t) {
    return [t.id, t.nev, String(t.felnapok), t.allapot === 'megvolt' ? 'megvolt' : 'tábor előtt', t.ev ? String(t.ev) : ''];
  }));
  lapotIr(LAPOK.jelenlet, a.jelenlet.map(function (j) {
    return [j.taborId, j.segitoId, j.felnapok.join('; '), taborNev[j.taborId], segitoNev[j.segitoId]];
  }));
}

function lapotIr(leiras, uj) {
  var regi = sorok(leiras);
  if (JSON.stringify(regi) === JSON.stringify(uj)) return;
  var l = lap(leiras);
  var oszlopok = leiras.fejlec.length;
  if (uj.length) {
    if (l.getMaxRows() < uj.length + 1) l.insertRowsAfter(l.getMaxRows(), uj.length + 1 - l.getMaxRows());
    // Szövegként tároljuk, különben a táblázat a „2026-1” típusú neveket dátummá alakítaná.
    l.getRange(2, 1, uj.length, oszlopok).setNumberFormat('@').setValues(uj);
  }
  if (regi.length > uj.length) {
    l.getRange(uj.length + 2, 1, regi.length - uj.length, oszlopok).clearContent();
  }
}

// ---------------------------------------------------------------------------
// Innentől a logika.js másolata. Ne itt módosítsd: npm run build
// ---------------------------------------------------------------------------

// Az adatokon végezhető műveletek. Ugyanez a kód fut a böngészőben és a
// Google-szkriptben is (az apps-script/Kod.gs ebből készül: npm run build).
//
// Állapot: {
//   segitok:  [{id, nev, masNevek, email}],
//   taborok:  [{id, nev, ev, felnapok, allapot: 'tervezett' | 'megvolt'}],
//   jelenlet: [{taborId, segitoId, felnapok: [1, 3, ...]}]
// }

var MAX_FELNAP = 40;

function uresAllapot() {
  return { segitok: [], taborok: [], jelenlet: [] };
}

// A táblázat az = és + jellel kezdődő szöveget képletnek venné, ezért ezeket levágjuk.
function tisztit(szoveg) {
  return String(szoveg == null ? '' : szoveg).replace(/\s+/g, ' ').replace(/^[\s=+']+/, '').trim().slice(0, 300);
}

function kulcs(nev) {
  return tisztit(nev).toLocaleLowerCase('hu');
}

function felnapSzam(ertek) {
  var n = Number(ertek || 0);
  if (!Number.isInteger(n) || n < 0 || n > MAX_FELNAP) {
    throw new Error('A félnapok száma 0 és ' + MAX_FELNAP + ' közötti egész szám legyen.');
  }
  return n;
}

// Üresen hagyható; ilyenkor null.
function evSzam(ertek) {
  if (ertek === null || ertek === undefined || ertek === '') return null;
  var n = Number(ertek);
  if (!Number.isInteger(n) || n < 1950 || n > 2100) throw new Error('Az évet négy számjeggyel add meg, például 2026.');
  return n;
}

function felnapLista(lista, osszes) {
  var jo = (lista || []).map(Number).filter(function (n) {
    return Number.isInteger(n) && n >= 1 && n <= osszes;
  });
  return Array.from(new Set(jo)).sort(function (a, b) { return a - b; });
}

function emailCim(ertek) {
  var email = tisztit(ertek);
  if (email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
    throw new Error('Ez nem tűnik érvényes emailcímnek: ' + email);
  }
  return email;
}

function keres(lista, id, mi) {
  var talalat = lista.find(function (x) { return x.id === id; });
  if (!talalat) throw new Error('Ez a ' + mi + ' már nem szerepel az adatok között.');
  return talalat;
}

function egyediNev(lista, nev, sajatId, mi) {
  var tiszta = tisztit(nev);
  if (!tiszta) throw new Error('Add meg a ' + mi + ' nevét.');
  if (lista.some(function (x) { return x.id !== sajatId && kulcs(x.nev) === kulcs(tiszta); })) {
    throw new Error('Már van ilyen nevű ' + mi + ': ' + tiszta);
  }
  return tiszta;
}

function jelenletSor(allapot, taborId, segitoId) {
  return allapot.jelenlet.find(function (j) {
    return j.taborId === taborId && j.segitoId === segitoId;
  });
}

// Egy művelet végrehajtása. Az eredeti állapotot nem módosítja, az újat adja vissza.
// Az azonosítókat a hívó adja, így egy megismételt kérés nem hoz létre másodpéldányt.
function vegrehajt(regi, muvelet) {
  var a = JSON.parse(JSON.stringify(regi));
  var m = muvelet;
  var segito, tabor, sor;

  switch (m.tipus) {
    case 'ujSegito':
      if (a.segitok.some(function (s) { return s.id === m.id; })) return a;
      a.segitok.push({
        id: ujAzonosito(m.id),
        nev: egyediNev(a.segitok, m.nev, null, 'segítő'),
        masNevek: tisztit(m.masNevek),
        email: emailCim(m.email)
      });
      return a;

    case 'segitoModositas':
      segito = keres(a.segitok, m.id, 'segítő');
      if (m.nev !== undefined) segito.nev = egyediNev(a.segitok, m.nev, m.id, 'segítő');
      if (m.masNevek !== undefined) segito.masNevek = tisztit(m.masNevek);
      if (m.email !== undefined) segito.email = emailCim(m.email);
      return a;

    case 'segitoTorles':
      a.segitok = a.segitok.filter(function (s) { return s.id !== m.id; });
      a.jelenlet = a.jelenlet.filter(function (j) { return j.segitoId !== m.id; });
      return a;

    // Ugyanaz az ember két néven: a „mit" segítő táborai és nevei átkerülnek a „mibe" segítőhöz.
    case 'osszevonas':
      return osszevon(a, m.mit, m.mibe);

    case 'ujTabor':
      if (a.taborok.some(function (t) { return t.id === m.id; })) return a;
      a.taborok.push({
        id: ujAzonosito(m.id),
        nev: egyediNev(a.taborok, m.nev, null, 'tábor'),
        ev: evSzam(m.ev),
        felnapok: felnapSzam(m.felnapok),
        allapot: 'tervezett'
      });
      return a;

    case 'taborModositas':
      tabor = keres(a.taborok, m.id, 'tábor');
      if (m.nev !== undefined) tabor.nev = egyediNev(a.taborok, m.nev, m.id, 'tábor');
      if (m.ev !== undefined) tabor.ev = evSzam(m.ev);
      if (m.felnapok !== undefined) {
        tabor.felnapok = felnapSzam(m.felnapok);
        a.jelenlet.forEach(function (j) {
          if (j.taborId === m.id) j.felnapok = felnapLista(j.felnapok, tabor.felnapok);
        });
      }
      if (m.allapot !== undefined) tabor.allapot = m.allapot === 'megvolt' ? 'megvolt' : 'tervezett';
      return a;

    case 'taborTorles':
      a.taborok = a.taborok.filter(function (t) { return t.id !== m.id; });
      a.jelenlet = a.jelenlet.filter(function (j) { return j.taborId !== m.id; });
      return a;

    case 'segitoTaborba':
      keres(a.taborok, m.taborId, 'tábor');
      keres(a.segitok, m.segitoId, 'segítő');
      if (!jelenletSor(a, m.taborId, m.segitoId)) {
        a.jelenlet.push({ taborId: m.taborId, segitoId: m.segitoId, felnapok: [] });
      }
      return a;

    case 'segitoTaborbol':
      a.jelenlet = a.jelenlet.filter(function (j) {
        return !(j.taborId === m.taborId && j.segitoId === m.segitoId);
      });
      return a;

    case 'felnap':
      tabor = keres(a.taborok, m.taborId, 'tábor');
      sor = jelenletSor(a, m.taborId, m.segitoId);
      if (!sor) throw new Error('Ez a segítő már nem szerepel ebben a táborban.');
      sor.felnapok = felnapLista(
        m.ottVan ? sor.felnapok.concat(m.felnap) : sor.felnapok.filter(function (f) { return f !== m.felnap; }),
        tabor.felnapok
      );
      return a;

    case 'betoltes':
      return betolt(a, m.adatok);

    default:
      throw new Error('Ismeretlen művelet: ' + m.tipus);
  }
}

function osszevon(a, mit, mibe) {
  var megmarad = keres(a.segitok, mibe, 'segítő');
  var regi = a.segitok.find(function (s) { return s.id === mit; });
  if (!regi) return a; // megismételt kérés, már megtörtént
  if (mit === mibe) throw new Error('Két különböző segítőt válassz.');

  if (!megmarad.email) megmarad.email = regi.email;
  megmarad.masNevek = [megmarad.masNevek, regi.nev, regi.masNevek].filter(Boolean).join(', ');
  a.jelenlet = a.jelenlet.filter(function (j) {
    if (j.segitoId !== mit) return true;
    var masik = jelenletSor(a, j.taborId, mibe);
    if (!masik) {
      j.segitoId = mibe;
      return true;
    }
    masik.felnapok = felnapLista(masik.felnapok.concat(j.felnapok), MAX_FELNAP);
    return false;
  });
  a.segitok = a.segitok.filter(function (s) { return s.id !== mit; });
  return a;
}

function ujAzonosito(id) {
  var tiszta = String(id || '');
  if (!/^[A-Za-z0-9-]{1,60}$/.test(tiszta)) throw new Error('Hibás azonosító.');
  return tiszta;
}

// Mentés: a kapcsolatok névvel szerepelnek benne, így szövegszerkesztőben is olvasható.
function mentes(a) {
  return {
    segitok: a.segitok.map(function (s) {
      return { nev: s.nev, masNevek: s.masNevek, email: s.email };
    }),
    taborok: a.taborok.map(function (t) {
      return {
        nev: t.nev,
        ev: t.ev,
        felnapok: t.felnapok,
        allapot: t.allapot,
        segitok: a.jelenlet.filter(function (j) { return j.taborId === t.id; }).map(function (j) {
          return { nev: keres(a.segitok, j.segitoId, 'segítő').nev, felnapok: j.felnapok };
        })
      };
    })
  };
}

// Betöltés: a meglévő adatokat kiegészíti (a hiányzó emailt és évet is pótolja), semmit nem töröl és nem ír felül.
// A párosítás név szerint történik, ezért kétszer betölteni sem baj.
function betolt(a, adatok) {
  if (!adatok || !Array.isArray(adatok.segitok) || !Array.isArray(adatok.taborok)) {
    throw new Error('Ez a fájl nem a segítők adatait tartalmazza.');
  }
  var segitoNevSzerint = {};
  var taborNevSzerint = {};
  var vanJelenlet = {};
  a.segitok.forEach(function (s) { segitoNevSzerint[kulcs(s.nev)] = s; });
  a.taborok.forEach(function (t) { taborNevSzerint[kulcs(t.nev)] = t; });
  a.jelenlet.forEach(function (j) { vanJelenlet[j.taborId + '|' + j.segitoId] = true; });

  function segitoFelvetel(adat) {
    var k = kulcs(adat.nev);
    if (!k) throw new Error('A fájlban van név nélküli segítő.');
    var s = segitoNevSzerint[k];
    if (!s) {
      s = { id: sorszamosId(a.segitok, 's'), nev: tisztit(adat.nev), masNevek: '', email: '' };
      segitoNevSzerint[k] = s;
      a.segitok.push(s);
    }
    if (!s.email) s.email = emailCim(adat.email);
    if (!s.masNevek) s.masNevek = tisztit(adat.masNevek);
    return s;
  }

  adatok.segitok.forEach(segitoFelvetel);
  adatok.taborok.forEach(function (adat) {
    var k = kulcs(adat.nev);
    if (!k) throw new Error('A fájlban van név nélküli tábor.');
    var t = taborNevSzerint[k];
    if (!t) {
      t = {
        id: sorszamosId(a.taborok, 't'),
        nev: tisztit(adat.nev),
        ev: null,
        felnapok: felnapSzam(adat.felnapok),
        allapot: adat.allapot === 'tervezett' ? 'tervezett' : 'megvolt'
      };
      taborNevSzerint[k] = t;
      a.taborok.push(t);
    }
    if (!t.ev) t.ev = evSzam(adat.ev);
    (adat.segitok || []).forEach(function (resztvevo) {
      var s = segitoFelvetel(typeof resztvevo === 'string' ? { nev: resztvevo } : resztvevo);
      if (vanJelenlet[t.id + '|' + s.id]) return;
      vanJelenlet[t.id + '|' + s.id] = true;
      a.jelenlet.push({ taborId: t.id, segitoId: s.id, felnapok: felnapLista(resztvevo.felnapok, t.felnapok) });
    });
  });
  return a;
}

// Betöltéskor a böngésző és a szkript ugyanazt az azonosítót kapja, mert a sorszám kiszámítható.
function sorszamosId(lista, elotag) {
  var legnagyobb = 0;
  lista.forEach(function (x) {
    var talalat = new RegExp('^' + elotag + '(\\d+)$').exec(x.id);
    if (talalat) legnagyobb = Math.max(legnagyobb, Number(talalat[1]));
  });
  return elotag + (legnagyobb + 1);
}
