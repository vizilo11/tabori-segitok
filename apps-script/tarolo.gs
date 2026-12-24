/**
 * Tábori segítők: a Google-táblázatot olvasó és író szkript.
 * Ezt a fájlt teljes egészében másold be a táblázathoz tartozó Apps Script szerkesztőbe.
 *
 * @OnlyCurrentDoc
 */

var LAPOK = {
  segitok: { nev: 'Segítők', fejlec: ['Azonosító', 'Név', 'Más nevek'] },
  taborok: { nev: 'Táborok', fejlec: ['Azonosító', 'Név', 'Félnapok száma', 'Állapot', 'Év'] },
  jelenlet: { nev: 'Jelenlét', fejlec: ['Tábor azonosító', 'Segítő azonosító', 'Félnapok', 'Tábor', 'Segítő'] }
};

function doGet() {
  return valasz(function () { return zarral(function () { return beolvas(); }); });
}

function doPost(keres) {
  return valasz(function () {
    var muvelet = JSON.parse(keres.postData.contents);
    return zarral(function () {
      var uj = vegrehajt(beolvas(), muvelet);
      kiir(uj);
      return uj;
    });
  });
}

function valasz(feladat) {
  var eredmeny;
  try {
    eredmeny = { allapot: feladat() };
  } catch (hiba) {
    eredmeny = { hiba: hiba.message };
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
  // A régebbi táblázatokban volt Email oszlop; emailcímet már nem tárolunk.
  if (leiras === LAPOK.segitok && ertekek[0][2] === 'Email') {
    l.deleteColumn(3);
    return sorok(leiras);
  }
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
    if (tisztit(s[1])) a.segitok.push({ id: azonosito(s[0]), nev: tisztit(s[1]), masNevek: tisztit(s[2]) });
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

  lapotIr(LAPOK.segitok, a.segitok.map(function (s) { return [s.id, s.nev, s.masNevek]; }));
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
