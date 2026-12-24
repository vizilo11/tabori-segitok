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
function hamisGoogle() {
  const lapok = {};
  const ujLap = () => {
    const cellak = [];
    return {
      cellak,
      getLastRow: () => cellak.findLastIndex((s) => s?.some((c) => c !== '')) + 1,
      getMaxRows: () => 1000,
      insertRowsAfter() {},
      setFrozenRows() {},
      deleteColumn: (c) => cellak.forEach((s) => s.splice(c - 1, 1)),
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
    Utilities: { getUuid: () => `uuid-${++sorszam}` },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) }
  });
  vm.runInContext(olvas('apps-script/Kod.gs'), kornyezet);
  return {
    lapok,
    get: () => JSON.parse(kornyezet.doGet()),
    post: (m) => JSON.parse(kornyezet.doPost({ postData: { contents: JSON.stringify(m) } }))
  };
}

const alap = [
  { tipus: 'ujSegito', id: 's1', nev: 'Minta Anna' },
  { tipus: 'ujSegito', id: 's2', nev: 'Próba Őrs' },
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

test('foglalt név és hibás félnapszám elutasítva', () => {
  assert.throws(() => futtat(...alap, { tipus: 'ujSegito', id: 'x', nev: ' minta  ANNA ' }), /Már van ilyen/);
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
  assert.deepEqual(a.segitok, [{ id: 's1', nev: 'Minta Anna', masNevek: 'Próba Őrs' }]);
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
  g.lapok['Segítők'].cellak[1] = ['', 'Kézzel Beírt', ''];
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

test('Google-szkript: a régi Email oszlopot törli, a más nevek megmaradnak', () => {
  const g = hamisGoogle();
  g.get();
  g.lapok['Segítők'].cellak.splice(0, 1, ['Azonosító', 'Név', 'Email', 'Más nevek'], ['s1', 'Minta Anna', 'anna@example.com', 'Panni']);
  assert.deepEqual(g.get().allapot.segitok, [{ id: 's1', nev: 'Minta Anna', masNevek: 'Panni' }]);
  assert.deepEqual(g.lapok['Segítők'].cellak, [['Azonosító', 'Név', 'Más nevek'], ['s1', 'Minta Anna', 'Panni']]);
});

test('emailcím sem művelettel, sem betöltéssel nem kerül az adatok közé', () => {
  const a = futtat(
    { tipus: 'ujSegito', id: 's1', nev: 'Minta Anna', email: 'anna@example.com' },
    { tipus: 'betoltes', adatok: { segitok: [{ nev: 'Próba Őrs', email: 'ors@example.com' }], taborok: [] } });
  assert.doesNotMatch(JSON.stringify(a), /email|@/);
});
