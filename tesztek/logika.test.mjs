import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const olvas = (nev) => readFileSync(new URL(`../${nev}`, import.meta.url), 'utf8');
const sima = (x) => JSON.parse(JSON.stringify(x));

const L = vm.createContext({});
vm.runInContext(olvas('logika.js'), L);
const futtat = (...muveletek) => sima(muveletek.reduce((a, m) => L.vegrehajt(a, m), L.uresAllapot()));

// A Google-táblázat kicsinyített mása, hogy a bemásolandó szkriptet is ki lehessen próbálni.
const JELSZO = 'Árvíztűrő-2026';

function hamisGoogle(tulajdonsagok = { JELSZO }) {
  const lapok = {};
  const ujLap = () => {
    const cellak = [];
    return {
      cellak,
      getLastRow: () => cellak.findLastIndex((s) => s?.some((c) => c !== '')) + 1,
      getMaxRows: () => 1000,
      insertRowsAfter() {},
      setFrozenRows() {},
      getRange: (r, c, db, szel) => {
        const tart = {
          setNumberFormat: () => tart,
          setFontWeight: () => tart,
          getDisplayValues: () => Array.from({ length: db }, (_, i) => Array.from({ length: szel }, (_, j) => cellak[r - 1 + i]?.[c - 1 + j] ?? '')),
          setValues: (ertekek) => {
            assert.equal(ertekek.length, db);
            ertekek.forEach((s, i) => { assert.equal(s.length, szel); assert.ok(s.every((x) => typeof x === 'string')); cellak[r - 1 + i] = [...s]; });
            return tart;
          },
          clearContent: () => { for (let i = 0; i < db; i++) cellak[r - 1 + i] = Array(szel).fill(''); }
        };
        return tart;
      }
    };
  };
  const tabla = { getSheetByName: (n) => lapok[n] ?? null, insertSheet: (n) => (lapok[n] = ujLap()) };
  let sorszam = 0;
  const kornyezet = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => tabla, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => `uuid-${++sorszam}`, sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (nev) => tulajdonsagok[nev] ?? null }) },
    console: { log() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) }
  });
  vm.runInContext(olvas('apps-script/Kod.gs'), kornyezet);
  return {
    lapok,
    kornyezet,
    tulajdonsagok,
    nyers: (adat) => JSON.parse(kornyezet.doPost({ postData: { contents: JSON.stringify(adat) } })),
    get() { return this.nyers({ jelszo: JELSZO }); },
    post(muvelet) { return this.nyers({ jelszo: JELSZO, muvelet }); }
  };
}

const alap = [
  { tipus: 'ujSegito', id: 's1', nev: 'Minta Anna' },
  { tipus: 'ujSegito', id: 's2', nev: 'Próba Őrs', email: 'ors@example.com' },
  { tipus: 'ujTabor', id: 't1', nev: 'Tábor 1', ev: '2026', felnapok: '4' },
  { tipus: 'segitoTaborba', taborId: 't1', segitoId: 's1' },
  { tipus: 'felnap', taborId: 't1', segitoId: 's1', felnap: 3, ottVan: true },
  { tipus: 'felnap', taborId: 't1', segitoId: 's1', felnap: 1, ottVan: true }
];

test('új tábor „tábor előtt” állapotban indul, a félnapok bejelölhetők', () => {
  const a = futtat(...alap);
  assert.deepEqual(a.taborok, [{ id: 't1', nev: 'Tábor 1', ev: 2026, felnapok: 4, allapot: 'tervezett' }]);
  assert.deepEqual(a.jelenlet, [{ taborId: 't1', segitoId: 's1', felnapok: [1, 3] }]);
});

test('megismételt kérés nem duplikál', () => {
  assert.deepEqual(futtat(...alap, alap[0], alap[2], alap[3]), futtat(...alap));
});

test('foglalt név, hibás email és félnapszám elutasítva', () => {
  assert.throws(() => futtat(...alap, { tipus: 'ujSegito', id: 'x', nev: ' minta  ANNA ' }), /Már van ilyen/);
  assert.throws(() => futtat(...alap, { tipus: 'segitoModositas', id: 's1', email: 'nem email' }), /emailcím/);
  assert.throws(() => futtat({ tipus: 'ujTabor', id: 't', nev: 'X', felnapok: '2.5' }), /félnapok/);
});

test('kevesebb félnapnál a fölösleges bejelölések eltűnnek', () => {
  assert.deepEqual(futtat(...alap, { tipus: 'taborModositas', id: 't1', felnapok: 2 }).jelenlet[0].felnapok, [1]);
});

test('összevonás: a táborok átkerülnek, a közös tábor félnapjai egyesülnek', () => {
  const a = futtat(...alap,
    { tipus: 'segitoTaborba', taborId: 't1', segitoId: 's2' },
    { tipus: 'felnap', taborId: 't1', segitoId: 's2', felnap: 4, ottVan: true },
    { tipus: 'osszevonas', mit: 's2', mibe: 's1' });
  assert.deepEqual(a.segitok, [{ id: 's1', nev: 'Minta Anna', masNevek: 'Próba Őrs', email: 'ors@example.com' }]);
  assert.deepEqual(a.jelenlet, [{ taborId: 't1', segitoId: 's1', felnapok: [1, 3, 4] }]);
});

test('a mentés visszatölthető, és kétszer betöltve sem duplikál', () => {
  const m = sima(L.mentes(futtat(...alap)));
  const betoltes = { tipus: 'betoltes', adatok: m };
  assert.deepEqual(sima(L.mentes(futtat(betoltes))), m);
  assert.deepEqual(futtat(betoltes, betoltes), futtat(betoltes));
});

test('betöltéskor a meglévő tábor megkapja a hiányzó évet, de más nem változik', () => {
  const evNelkul = alap.map((m) => (m.tipus === 'ujTabor' ? { ...m, ev: '' } : m));
  const evek = (ev) => ({ tipus: 'betoltes', adatok: { segitok: [], taborok: [{ nev: 'Tábor 1', ev }] } });
  assert.equal(futtat(...evNelkul).taborok[0].ev, null);
  assert.deepEqual(futtat(...evNelkul, evek(2026)), futtat(...alap));
  assert.deepEqual(futtat(...alap, evek(1999)), futtat(...alap));
  assert.throws(() => futtat(...evNelkul, evek(26)), /évet/);
});

test('a bemásolandó szkript a legfrissebb logikát tartalmazza', () => {
  assert.ok(olvas('apps-script/Kod.gs').endsWith(olvas('logika.js')), 'Futtasd: npm run build');
});

test('Google-szkript: ugyanazt az állapotot adja, mint a böngésző, és meg is őrzi', () => {
  const g = hamisGoogle();
  assert.deepEqual(g.get(), { allapot: { segitok: [], taborok: [], jelenlet: [] } });
  let utolso;
  for (const m of alap) utolso = g.post(m);
  assert.deepEqual(utolso.allapot, futtat(...alap));
  assert.deepEqual(g.get().allapot, futtat(...alap));
  assert.deepEqual(g.lapok['Jelenlét'].cellak[1], ['t1', 's1', '1; 3', 'Tábor 1', 'Minta Anna']);

  g.post({ tipus: 'segitoTorles', id: 's1' });
  assert.deepEqual(g.get().allapot.segitok.map((s) => s.id), ['s2']);
  assert.deepEqual(g.get().allapot.jelenlet, []);
  assert.match(g.post({ tipus: 'ujSegito', id: 'z', nev: '' }).hiba, /Add meg/);
});

test('Google-szkript: a táblázatba kézzel beírt sor tartós azonosítót kap', () => {
  const g = hamisGoogle();
  g.get();
  g.lapok['Segítők'].cellak[1] = ['', 'Kézzel Beírt', '', ''];
  const elso = g.get();
  assert.equal(elso.allapot.segitok[0].id, 'uuid-1');
  assert.deepEqual(g.get(), elso);
});

test('Google-szkript: az Év oszlop nélküli, régebbi táblázat adatai megmaradnak', () => {
  const g = hamisGoogle();
  for (const m of alap) g.post(m);
  const lap = g.lapok['Táborok'].cellak;
  lap.forEach((s) => s.pop());
  assert.equal(g.get().allapot.taborok[0].ev, null);
  assert.equal(lap[0][4], 'Év');
  g.post({ tipus: 'taborModositas', id: 't1', ev: 2026 });
  assert.deepEqual(g.get().allapot, futtat(...alap));
});

test('Google-szkript: jelszó nélkül nem ad ki adatot, és nem módosít', () => {
  const g = hamisGoogle();
  g.post(alap[1]);
  const elotte = JSON.stringify(g.lapok['Segítők'].cellak);
  const kiserletek = [
    JSON.parse(g.kornyezet.doGet({ parameter: { jelszo: JELSZO } })),
    ...[undefined, null, '', 'rossz', JELSZO.toLowerCase(), [JELSZO, 'x'], {}].flatMap((jelszo) => [
      g.nyers({ jelszo }), g.nyers({ jelszo, muvelet: { tipus: 'segitoTorles', id: 's2' } })]),
    g.nyers({ tipus: 'segitoTorles', id: 's2' }) // a régi, jelszó nélküli kérésforma
  ];
  for (const valasz of kiserletek) {
    assert.ok(valasz.hiba);
    assert.equal(valasz.allapot, undefined);
  }
  assert.equal(kiserletek[1].rosszJelszo, true);
  assert.equal(JSON.stringify(g.lapok['Segítők'].cellak), elotte);
});

test('Google-szkript: beállított jelszó nélkül senkit nem enged be', () => {
  for (const ertek of [undefined, '', '   ', 'rovid']) {
    const g = hamisGoogle({ JELSZO: ertek });
    for (const jelszo of [undefined, '', '   ', ertek]) {
      const valasz = g.nyers({ jelszo });
      assert.match(valasz.hiba, /nincs beállítva/);
      assert.equal(valasz.allapot, undefined);
    }
    assert.throws(() => g.kornyezet.jelszoEllenorzes(), /nincs beállítva/);
  }
  hamisGoogle().kornyezet.jelszoEllenorzes();
});

test('Google-szkript: másképp kódolt ékezettel és szóközzel is jó a jelszó', () => {
  assert.ok(hamisGoogle().nyers({ jelszo: ` ${JELSZO.normalize('NFD')} ` }).allapot);
});

test('Google-szkript: az Email nélküli, régebbi táblázat adatai megmaradnak', () => {
  const g = hamisGoogle();
  g.post(alap[0]);
  g.lapok['Segítők'].cellak.forEach((s) => s.pop());
  assert.deepEqual(g.get().allapot.segitok, [{ id: 's1', nev: 'Minta Anna', masNevek: '', email: '' }]);
  assert.deepEqual(g.lapok['Segítők'].cellak[0], ['Azonosító', 'Név', 'Más nevek', 'Email']);
});

test('betöltéskor a meglévő segítő megkapja a hiányzó emailt, de a meglévőt nem írja felül', () => {
  const a = futtat(...alap, { tipus: 'betoltes', adatok: { taborok: [], segitok: [
    { nev: 'Minta Anna', email: 'anna@example.com' }, { nev: 'Próba Őrs', email: 'masik@example.com' }] } });
  assert.deepEqual(a.segitok.map((s) => s.email), ['anna@example.com', 'ors@example.com']);
});
