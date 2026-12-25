'use strict';

const HELYI_KULCS = 'tabori-segitok-proba-3';
const JELSZO_KULCS = 'tabori-segitok-jelszo';
const probauzem = !SZKRIPT_CIME;

let allapot = null;          // amit a felhasználó lát
let mentett = null;          // a táblázat legutóbb kapott állapota
let sor = Promise.resolve(); // a mentések sorban, egymás után mennek ki
let fuggoben = 0;
let kereses = '';
// Az évszűrők állapota. minden: true, ha mindegyik kiválasztott évnek illeszkednie kell.
const segitoSzuro = { evek: new Set(), minden: false, nyitva: false, alapEvek: 4 }; // induláskor az utolsó 4 év
const taborSzuro = { evek: new Set(), minden: false, nyitva: false };
const nyitott = new Set(); // a kinyitott listák azonosítói

// A segítők dobozának színe: legalább hány táborban segített. (stilus.css: .szint-0 … .szint-5)
const SZINTEK = [0, 4, 9, 16, 26, 41];
const szint = (db) => SZINTEK.findLastIndex((hatar) => db >= hatar);

const $ = (id) => document.getElementById(id);

/* ---------- Adatok ---------- */

async function hivas(muvelet) {
  let valasz;
  try {
    valasz = await (await fetch(SZKRIPT_CIME, {
      method: 'POST',
      // Szövegként küldjük: a JSON típusú kérést a Google-szkript nem fogadná más oldalról.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ jelszo: localStorage.getItem(JELSZO_KULCS), muvelet })
    })).json();
  } catch {
    throw new Error('Nem sikerült elérni a táblázatot. Ellenőrizd az internetkapcsolatot, és próbáld újra.');
  }
  if (valasz.rosszJelszo) {
    kilepes('A jelszó nem jó. Lehet, hogy közben megváltozott.');
    throw Object.assign(new Error(valasz.hiba), { rosszJelszo: true });
  }
  // A jelszó nélküli, régi szkript nem ismeri ezt a kérésformát.
  if (valasz.hiba === 'Ismeretlen művelet: undefined') {
    throw new Error('A Google-szkript régebbi változata fut. Másold be az új Kod.gs fájlt, és telepíts belőle új verziót.');
  }
  if (valasz.hiba) throw new Error(valasz.hiba);
  return valasz.allapot;
}

function frissAllapot(uj) {
  if (JSON.stringify(uj) === JSON.stringify(allapot)) return;
  allapot = uj;
  rajzol();
}

async function betoltAdatok() {
  if (probauzem) {
    const helyi = localStorage.getItem(HELYI_KULCS);
    frissAllapot(helyi ? JSON.parse(helyi) : betolt(uresAllapot(), PROBAADATOK));
    return;
  }
  const uj = await hivas();
  if (fuggoben || !localStorage.getItem(JELSZO_KULCS)) return;
  mentett = uj;
  frissAllapot(uj);
}

// Azonnal megjeleníti a változást, a mentés a háttérben történik.
// Hibás adatnál kivételt dob, és semmi nem változik.
function modosit(muvelet) {
  allapot = vegrehajt(allapot, muvelet);
  hibat('');
  rajzol();

  if (probauzem) {
    localStorage.setItem(HELYI_KULCS, JSON.stringify(allapot));
    return;
  }
  fuggoben++;
  sor = sor.then(async () => {
    try {
      mentett = await hivas(muvelet);
      fuggoben--;
      if (!fuggoben) frissAllapot(mentett);
    } catch (hiba) {
      fuggoben--;
      if (hiba.rosszJelszo) return;
      hibat(`A legutóbbi változtatást nem sikerült menteni. ${hiba.message}`);
      // A valódi állapotot mutatjuk, ne azt, ami nem mentődött el.
      if (!fuggoben) {
        frissAllapot(mentett);
        await betoltAdatok().catch(() => {});
      }
    }
  });
}

function hibat(szoveg) {
  $('hiba').textContent = szoveg;
  $('hiba').hidden = !szoveg;
}

/* ---------- Segédek a megjelenítéshez ---------- */

// Elem létrehozása. A szövegek mindig szövegként kerülnek be, HTML-ként soha.
function h(nev, tulajdonsagok = {}, ...gyerekek) {
  const elem = document.createElement(nev);
  for (const [k, v] of Object.entries(tulajdonsagok)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) elem.addEventListener(k.slice(2), v);
    else if (k in elem && k !== 'list') elem[k] = v;
    else elem.setAttribute(k, v);
  }
  elem.append(...gyerekek.flat().filter((g) => g !== null && g !== undefined && g !== false));
  return elem;
}

const gomb = (szoveg, onclick, osztaly = '') => h('button', { type: 'button', className: osztaly, onclick }, szoveg);
const nevSzerint = (a, b) => a.nev.localeCompare(b.nev, 'hu', { numeric: true });
const ekezetNelkul = (s) => s.toLocaleLowerCase('hu').normalize('NFD').replace(/\p{M}/gu, '');
const illik = (s, keresett) => ekezetNelkul(`${s.nev} ${s.masNevek} ${s.email}`).includes(ekezetNelkul(keresett.trim()));
const ujId = () => crypto.randomUUID();
const evvel = (t) => (t.ev ? `${t.nev} (${t.ev})` : t.nev);
const segitoje = (id) => allapot.segitok.find((s) => s.id === id);

// Az egyes segítők megvolt táborai, a legutóbbival kezdve.
function megvoltTaborok() {
  const lista = new Map(allapot.segitok.map((s) => [s.id, []]));
  const hely = new Map(allapot.taborok.map((t, i) => [t.id, i]));
  for (const j of allapot.jelenlet) {
    if (allapot.taborok[hely.get(j.taborId)].allapot === 'megvolt') lista.get(j.segitoId).push(j.taborId);
  }
  for (const [id, taborok] of lista) {
    lista.set(id, taborok.sort((a, b) => hely.get(b) - hely.get(a)).map((t) => allapot.taborok[hely.get(t)]));
  }
  return lista;
}

/* ---------- Oldalak ---------- */

function rajzol() {
  if (!allapot) return;
  const [oldal, id] = location.hash.slice(1).split('/');
  const tabor = oldal === 'tabor' && allapot.taborok.find((t) => t.id === id);
  const aktivNev = document.activeElement?.dataset?.fokusz;

  for (const link of document.querySelectorAll('nav a')) {
    const aktiv = link.hash === (oldal.startsWith('tabor') ? '#taborok' : '#segitok');
    if (aktiv) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('tartalom').replaceChildren(...(tabor ? taborOldal(tabor) : oldal.startsWith('tabor') ? taborokOldal() : segitokOldal())
    .filter(Boolean));

  // Újrarajzolás után a billentyűzettel dolgozók ott folytathatják, ahol voltak.
  if (aktivNev) document.querySelector(`[data-fokusz="${CSS.escape(aktivNev)}"]`)?.focus({ preventScroll: true });
}

function segitokOldal() {
  const taborai = megvoltTaborok();
  const racs = h('div', { className: 'racs' });
  const darab = h('p', { className: 'halvany', role: 'status' });

  function evreIllik(s) {
    const { evek, minden } = segitoSzuro;
    // Aki még nem volt táborban, mindig látszik, különben az új segítő eltűnne a szűrő mögött.
    if (!evek.size || !taborai.get(s.id).length) return true;
    const segitett = new Set(taborai.get(s.id).map((t) => t.ev));
    return minden ? [...evek].every((ev) => segitett.has(ev)) : [...evek].some((ev) => segitett.has(ev));
  }

  function szur() {
    const talalat = allapot.segitok.filter((s) => illik(s, kereses));
    const lista = talalat.filter(evreIllik).sort(nevSzerint);
    const kimaradt = kereses.trim() ? talalat.length - lista.length : 0;
    racs.replaceChildren(...lista.map((s) => segitoDoboz(s, taborai.get(s.id))));
    darab.textContent = !allapot.segitok.length ? 'Még nincs segítő. Vedd fel az elsőt az „Új segítő” gombbal.'
      : lista.length ? `${lista.length} segítő` : 'Nincs a keresésnek megfelelő segítő.';
    if (kimaradt) darab.append(` A többi évben még ${kimaradt} találat van. `, gomb('Keresés minden évben', () => { segitoSzuro.evek.clear(); rajzol(); }, 'szoveges'));
  }

  const mezo = h('input', {
    type: 'search', value: kereses, placeholder: 'Keresés név vagy email szerint', 'aria-label': 'Keresés a segítők között',
    'data-fokusz': 'kereses', oninput: () => { kereses = mezo.value; szur(); }
  });
  szur();
  return [
    h('div', { className: 'fejsor' }, h('h1', { className: 'rejtett' }, 'Segítők'), mezo, gomb('Új segítő', () => segitoAblak(), 'fo')),
    evszuro(segitoSzuro, [...taborai.values()].flat(), szur, ['bármelyik évben segített', 'mindegyik évben segített']),
    h('div', { className: 'listafej' }, darab, allapot.segitok.length > 0 && jelmagyarazat()), racs
  ];
}

function jelmagyarazat() {
  return h('p', { className: 'jelmagyarazat' }, 'Táborok száma:', SZINTEK.map((tol, i) => {
    const ig = SZINTEK[i + 1] - 1;
    return h('span', { className: `szint-${i}` }, ig ? `${tol}–${ig}` : `${tol}+`);
  }));
}

// Kinyitható évválasztó. A módok feliratait csak ott kell megadni, ahol egy elemhez több év is tartozhat.
function evszuro(szuro, taborok, szur, modFeliratok) {
  const { evek } = szuro;
  const valaszthato = [...new Set(taborok.map((t) => t.ev).filter(Boolean))].sort((a, b) => b - a);
  if (szuro.alapEvek && valaszthato.length) {
    valaszthato.slice(0, szuro.alapEvek).forEach((ev) => evek.add(ev));
    szuro.alapEvek = 0; // csak egyszer, utána a felhasználó választása számít
  }
  for (const ev of evek) if (!valaszthato.includes(ev)) evek.delete(ev);
  if (!valaszthato.length) return null;

  const szamlalo = h('span', {});
  const cim = h('summary', { 'data-fokusz': 'evszuro' }, 'Szűrés évek szerint', szamlalo);
  const jelolok = valaszthato.map((ev) => h('input', {
    type: 'checkbox', checked: evek.has(ev), 'data-fokusz': `ev-${ev}`, onchange: (e) => {
      if (e.target.checked) evek.add(ev); else evek.delete(ev);
      valtozott();
    }
  }));
  const mod = (felirat, ertek) => h('label', {}, h('input', {
    type: 'radio', name: 'evmod', checked: szuro.minden === ertek, 'data-fokusz': `evmod-${ertek}`,
    onchange: () => { szuro.minden = ertek; valtozott(); }
  }), felirat);
  const modok = modFeliratok && h('div', { className: 'evmod', role: 'radiogroup', 'aria-label': 'Több év esetén' },
    mod(modFeliratok[0], false), mod(modFeliratok[1], true));
  const torles = gomb('Évek törlése', () => {
    evek.clear();
    jelolok.forEach((j) => { j.checked = false; });
    valtozott();
    cim.focus();
  }, 'szoveges');

  function valtozott() {
    szamlalo.textContent = evek.size ? ` (${evek.size} év kiválasztva)` : ''; // csak becsukva látszik
    if (modok) modok.hidden = evek.size < 2;
    torles.hidden = !evek.size;
    szur();
  }
  valtozott();
  return h('details', { className: 'evszuro', open: szuro.nyitva, ontoggle: (e) => { szuro.nyitva = e.target.open; } },
    cim, h('div', { className: 'evek' }, valaszthato.map((ev, i) => h('label', {}, jelolok[i], String(ev)))), modok, torles);
}

function segitoDoboz(s, taborok) {
  return h('article', { className: `doboz segito szint-${szint(taborok.length)}` },
    h('div', { className: 'nevsor' },
      h('h2', {}, s.nev),
      h('div', { className: 'ikonok' },
        s.email && sugo('boritek', 'Emailcím', [s.email]),
        s.masNevek && sugo('nevjegy', 'Más nevei', s.masNevek.split(',').map((nev) => nev.trim()).filter(Boolean)),
        h('button', {
          type: 'button', className: 'ikon', title: 'Szerkesztés', 'aria-label': `${s.nev} szerkesztése`,
          'data-fokusz': `szerkesztes-${s.id}`, onclick: () => segitoAblak(segitoje(s.id))
        }, ikon('ceruza')))),
    taborok.length
      ? lenyilo(`taborok-${s.id}`, `${taborok.length} tábor`,
          taborok.map((t) => h('a', { href: `#tabor/${t.id}` }, evvel(t))))
      : h('p', { className: 'halvany nincs' }, 'Még nem volt táborban')
  );
}

const IKONOK = {
  boritek: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  nevjegy: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="2"/><path d="M5.5 16c.5-3 5.5-3 6 0M15 10h3M15 14h3"/>',
  ceruza: '<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>'
};

function ikon(nev) {
  const sablon = document.createElement('template');
  sablon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${IKONOK[nev]}</svg>`;
  return sablon.content.firstChild;
}

// Ikon, amely fölé víve az egeret (telefonon koppintásra) megjelennek a sorok.
function sugo(nev, cim, sorok) {
  return h('span', { className: 'ikon', tabIndex: 0, role: 'img', 'aria-label': `${cim}: ${sorok.join(', ')}` },
    ikon(nev), h('span', { className: 'buborek' }, sorok.map((sor) => h('span', {}, sor))));
}

// Kinyitható lista, amely újrarajzolás után is nyitva marad.
function lenyilo(azonosito, cim, elemek) {
  return h('details', {
    open: nyitott.has(azonosito),
    ontoggle: (e) => (e.target.open ? nyitott.add(azonosito) : nyitott.delete(azonosito))
  }, h('summary', { 'data-fokusz': azonosito }, cim), h('ul', {}, elemek.map((elem) => h('li', {}, elem))));
}

function taborokOldal() {
  const segitoi = new Map(allapot.taborok.map((t) => [t.id, []]));
  for (const j of allapot.jelenlet) segitoi.get(j.taborId).push(segitoje(j.segitoId));
  const racs = (taborok, evNelkul) => h('div', { className: 'racs' },
    taborok.map((t) => taborDoboz(t, segitoi.get(t.id).sort(nevSzerint), evNelkul)));

  const tervezett = allapot.taborok.filter((t) => t.allapot === 'tervezett');
  const megvolt = allapot.taborok.filter((t) => t.allapot === 'megvolt').reverse();
  const lista = h('div', {});
  function szur() {
    const evenkent = new Map();
    for (const t of megvolt) {
      if (!taborSzuro.evek.size || taborSzuro.evek.has(t.ev)) evenkent.set(t.ev, [...(evenkent.get(t.ev) || []), t]);
    }
    const evek = [...evenkent.keys()].sort((a, b) => b - a); // az év nélküliek (null) a végére kerülnek
    lista.replaceChildren(...evek.flatMap((ev) => [
      h('h2', { className: 'ev' }, ev ? String(ev) : 'Év nélkül'), racs(evenkent.get(ev), true)
    ]));
  }
  szur();

  return [
    h('div', { className: 'fejsor' }, h('h1', { className: 'rejtett' }, 'Táborok'), h('h2', {}, 'Tábor előtt'), gomb('Új tábor', () => taborAblak(), 'fo')),
    tervezett.length ? racs(tervezett) : h('p', { className: 'halvany' }, 'Most nincs előkészületben tábor. Az „Új tábor” gombbal indíthatsz egyet.'),
    megvolt.length > 0 && h('h2', { className: 'szakasz' }, 'Megvolt táborok'),
    evszuro(taborSzuro, megvolt, szur),
    lista
  ];
}

function taborDoboz(t, segitok, evNelkul) {
  return h('article', { className: `doboz tabor ${t.allapot}` },
    h('div', { className: 'nevsor' },
      h('h3', {}, evNelkul ? t.nev : evvel(t)),
      h('a', { href: `#tabor/${t.id}`, 'aria-label': `${t.nev} megnyitása` }, 'Megnyitás')),
    t.felnapok > 0 && h('p', { className: 'halvany' }, `${t.felnapok} félnap`),
    segitok.length
      ? lenyilo(`segitok-${t.id}`, `${segitok.length} segítő`, segitok.map((s) => s.nev))
      : h('p', { className: 'halvany nincs' }, t.allapot === 'megvolt' ? 'Nincs feljegyzett segítő' : 'Még nincs segítő'));
}

function taborOldal(t) {
  const megvolt = t.allapot === 'megvolt';
  const resztvevok = allapot.jelenlet.filter((j) => j.taborId === t.id)
    .map((j) => ({ ...segitoje(j.segitoId), felnapok: j.felnapok })).sort(nevSzerint);

  return [
    h('a', { className: 'vissza', href: '#taborok' }, 'Vissza a táborokhoz'),
    h('div', { className: 'fejsor' },
      h('h1', {}, evvel(t)),
      h('span', { className: `cimke ${t.allapot}` }, megvolt ? 'Megvolt' : 'Tábor előtt'),
      gomb('Szerkesztés', () => taborAblak(t), 'szoveges')),
    resztvevok.length ? beosztas(t, resztvevok)
      : h('p', { className: 'halvany' }, megvolt ? 'Ehhez a táborhoz nincs segítő feljegyezve.' : 'Még nincs segítő ebben a táborban.'),
    !megvolt && resztvevok.length > 0 && cimMasolo(resztvevok),
    h('div', { className: 'gombsor' },
      gomb('Segítő hozzáadása', () => hozzaadoAblak(t.id), megvolt ? '' : 'fo'),
      megvolt
        ? gomb('Vissza „tábor előtt” állapotba', () => modosit({ tipus: 'taborModositas', id: t.id, allapot: 'tervezett' }))
        : gomb('Megvolt a tábor', () => lezaroAblak(t, resztvevok)))
  ];
}

// A tábor segítőinek címei vesszővel elválasztva, ahogy a levelezők címzettmezője várja.
function cimMasolo(resztvevok) {
  const cimek = [...new Set(resztvevok.map((s) => s.email).filter(Boolean))];
  const hianyzik = resztvevok.filter((s) => !s.email).map((s) => s.nev);
  const uzenet = h('span', { role: 'status' });
  const masol = async () => {
    try {
      await navigator.clipboard.writeText(cimek.join(', '));
      uzenet.textContent = `${cimek.length} cím a vágólapon, beillesztheted a címzettekhez.`;
    } catch {
      const { input, elem } = mezo('Jelöld ki és másold ki innen', { value: cimek.join(', '), readOnly: true });
      ablak('Emailcímek', elem, h('div', { className: 'gombsor' }, gomb('Kész', bezar, 'fo')));
      input.select();
    }
  };
  return h('div', { className: 'cimek' },
    cimek.length > 0 && h('p', {}, gomb('Emailcímek másolása', masol), uzenet),
    hianyzik.length > 0 && h('p', { className: 'halvany' }, `Nincs megadva emailcíme: ${hianyzik.join(', ')}`));
}

function beosztas(t, resztvevok) {
  const felnapok = Array.from({ length: t.felnapok }, (_, i) => i + 1);
  const kivesz = (s) => h('button', {
    type: 'button', className: 'szoveges', 'aria-label': `${s.nev} kivétele a táborból`,
    onclick: () => (s.felnapok.length
      ? megerosites(`${s.nev} kivétele`, `A bejelölt félnapjai is törlődnek ebből a táborból.`, 'Kiveszem',
          () => modosit({ tipus: 'segitoTaborbol', taborId: t.id, segitoId: s.id }))
      : modosit({ tipus: 'segitoTaborbol', taborId: t.id, segitoId: s.id }))
  }, 'Kivétel');

  return h('div', { className: 'gorgeto', tabIndex: 0, role: 'region', 'aria-label': 'Segítők és félnapok' }, h('table', {},
    felnapok.length > 0 && h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Félnap'), felnapok.map((f) => h('th', { scope: 'col' }, `${f}.`)), h('td'))),
    h('tbody', {}, resztvevok.map((s) => h('tr', {},
      h('th', { scope: 'row' }, s.nev),
      felnapok.map((f) => h('td', { className: 'kocka' }, h('label', {}, h('input', {
        type: 'checkbox', checked: s.felnapok.includes(f), 'aria-label': `${s.nev}, ${f}. félnap`, 'data-fokusz': `${s.id}-${f}`,
        onchange: (e) => modosit({ tipus: 'felnap', taborId: t.id, segitoId: s.id, felnap: f, ottVan: e.target.checked })
      })))),
      h('td', {}, kivesz(s))))),
    felnapok.length > 0 && h('tfoot', {}, h('tr', {},
      h('th', { scope: 'row' }, t.allapot === 'megvolt' ? 'Hányan voltak' : 'Hányan lesznek'),
      felnapok.map((f) => {
        const db = resztvevok.filter((s) => s.felnapok.includes(f)).length;
        return h('td', { className: db ? '' : 'ures' }, String(db));
      }), h('td')))));
}

/* ---------- Ablakok ---------- */

function ablak(cim, ...tartalom) {
  const a = $('ablak');
  a.replaceChildren(h('h2', { id: 'ablak-cim' }, cim), ...tartalom);
  if (!a.open) a.showModal();
}

const bezar = () => $('ablak').close();

function mezo(felirat, tulajdonsagok, segitseg) {
  const input = h('input', tulajdonsagok);
  return { input, elem: h('label', { className: 'mezo' }, felirat, input, segitseg && h('small', {}, segitseg)) };
}

// Űrlap az ablakban. Ha a művelet hibát dob, az ablak nyitva marad, és az üzenet látszik.
function urlapAblak(cim, mezok, felirat, mentes, tovabbi = []) {
  const uzenet = h('p', { className: 'mezohiba', role: 'alert', hidden: true });
  ablak(cim, h('form', {
    noValidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      try {
        mentes();
      } catch (hiba) {
        uzenet.textContent = hiba.message;
        uzenet.hidden = false;
      }
    }
  }, mezok, uzenet, h('div', { className: 'gombsor' }, h('button', { className: 'fo' }, felirat), gomb('Mégse', bezar))), ...tovabbi);
}

function megerosites(cim, szoveg, felirat, muvelet) {
  ablak(cim, h('p', {}, szoveg), h('div', { className: 'gombsor' },
    gomb(felirat, () => { bezar(); muvelet(); }, 'fo'), gomb('Mégse', bezar)));
}

function segitoAblak(s) {
  const nev = mezo('Név', { value: s?.nev || '', autocomplete: 'off' });
  const email = mezo('Emailcím', { type: 'email', value: s?.email || '', autocomplete: 'off' });
  const mas = mezo('Más nevek', { value: s?.masNevek || '', autocomplete: 'off' }, 'Becenév vagy más írásmód. A keresés ezeket is megtalálja.');

  urlapAblak(s ? 'Segítő szerkesztése' : 'Új segítő', [nev.elem, email.elem, mas.elem], s ? 'Mentés' : 'Felvétel', () => {
    modosit({
      tipus: s ? 'segitoModositas' : 'ujSegito', id: s?.id || ujId(),
      nev: nev.input.value, email: email.input.value, masNevek: mas.input.value
    });
    bezar();
  }, s ? [h('div', { className: 'gombsor elvalaszt' },
    gomb('Összevonás másik segítővel', () => osszevonoAblak(s), 'szoveges'),
    gomb('Törlés', () => {
      const db = allapot.jelenlet.filter((j) => j.segitoId === s.id).length;
      megerosites(`${s.nev} törlése`, db ? `${db} táborból is kikerül. Ezt itt nem lehet visszavonni.` : 'Ezt itt nem lehet visszavonni.',
        'Törlöm', () => modosit({ tipus: 'segitoTorles', id: s.id }));
    }, 'szoveges veszely'))] : []);
}

// Kereshető névlista; a választáskor lefut a megadott művelet.
function valaszto({ jeloltek, felirat, valaszt, ujNev }) {
  const lista = h('ul', { className: 'valaszto' });
  const { input, elem } = mezo('Név', { type: 'search', autocomplete: 'off', oninput: () => frissit() });
  function frissit() {
    const keresett = input.value.trim();
    const talalatok = jeloltek().filter((s) => illik(s, keresett)).sort(nevSzerint);
    const vanIlyen = allapot.segitok.some((s) => kulcs(s.nev) === kulcs(keresett));
    lista.replaceChildren(...talalatok.map((s) => h('li', {},
      h('span', {}, s.nev, s.masNevek && h('small', {}, s.masNevek)),
      h('button', { type: 'button', 'aria-label': `${s.nev}: ${felirat}`, onclick: () => { valaszt(s); } }, felirat))),
      ...(ujNev && keresett && !vanIlyen
        ? [h('li', {}, h('span', {}, `„${keresett}” még nincs a segítők között`), gomb('Új segítőként felveszem', () => ujNev(keresett)))] : []),
      ...(!talalatok.length && !(ujNev && keresett && !vanIlyen) ? [h('li', { className: 'halvany' }, 'Nincs választható segítő.')] : []));
  }
  frissit();
  return { elem: h('div', {}, elem, lista), frissit, input };
}

function hozzaadoAblak(taborId) {
  const hozzaad = (segitoId) => {
    try {
      modosit({ tipus: 'segitoTaborba', taborId, segitoId });
    } catch (hiba) {
      bezar();
      hibat(hiba.message);
      return;
    }
    v.input.value = '';
    v.frissit();
    v.input.focus();
  };
  const v = valaszto({
    felirat: 'Hozzáadás',
    jeloltek: () => allapot.segitok.filter((s) => !jelenletSor(allapot, taborId, s.id)),
    valaszt: (s) => hozzaad(s.id),
    ujNev: (nev) => {
      const id = ujId();
      modosit({ tipus: 'ujSegito', id, nev });
      hozzaad(id);
    }
  });
  ablak('Segítő hozzáadása', v.elem, h('div', { className: 'gombsor' }, gomb('Kész', bezar, 'fo')));
}

function osszevonoAblak(s) {
  const v = valaszto({
    felirat: 'Ezzel',
    jeloltek: () => allapot.segitok.filter((x) => x.id !== s.id),
    valaszt: (masik) => megerosites('Összevonás',
      `${s.nev} minden tábora átkerül ide: ${masik.nev}. Ez a név marad meg, a másik a „más nevek” közé kerül. Ezt itt nem lehet visszavonni.`,
      'Összevonom', () => modosit({ tipus: 'osszevonas', mit: s.id, mibe: masik.id }))
  });
  ablak(`${s.nev} összevonása`, h('p', {}, 'Melyik segítővel azonos?'), v.elem, h('div', { className: 'gombsor' }, gomb('Mégse', bezar)));
}

function taborAblak(t) {
  const nev = mezo('Név és sorszám', { value: t?.nev || '', autocomplete: 'off' });
  const ev = mezo('Év', { type: 'number', min: 1950, max: 2100, value: t ? t.ev || '' : new Date().getFullYear() });
  const db = mezo('Hány félnapból áll?', { type: 'number', min: 0, max: MAX_FELNAP, value: t ? t.felnapok : 5 });

  urlapAblak(t ? 'Tábor szerkesztése' : 'Új tábor', [nev.elem, ev.elem, db.elem], t ? 'Mentés' : 'Létrehozás', () => {
    const felnapok = db.input.value;
    const id = t?.id || ujId();
    const ment = () => modosit({ tipus: t ? 'taborModositas' : 'ujTabor', id, nev: nev.input.value, ev: ev.input.value, felnapok });
    const elveszne = t && allapot.jelenlet.some((j) => j.taborId === t.id && j.felnapok.some((f) => f > felnapSzam(felnapok)));
    if (elveszne) {
      egyediNev(allapot.taborok, nev.input.value, t.id, 'tábor');
      evSzam(ev.input.value);
      megerosites('Kevesebb félnap', `A(z) ${felnapok}. félnap utáni bejelölések törlődnek.`, 'Mentés', ment);
      return;
    }
    ment();
    bezar();
    if (!t) location.hash = `#tabor/${id}`;
  }, t ? [h('div', { className: 'gombsor elvalaszt' }, gomb('Tábor törlése', () => megerosites(`${t.nev} törlése`,
    'A tábor a segítők listájából is eltűnik. Ezt itt nem lehet visszavonni.', 'Törlöm', () => {
      modosit({ tipus: 'taborTorles', id: t.id });
      location.hash = '#taborok';
    }), 'szoveges veszely'))] : []);
}

function lezaroAblak(t, resztvevok) {
  const jeloletlen = t.felnapok ? resztvevok.filter((s) => !s.felnapok.length).map((s) => s.nev) : [];
  megerosites(`Megvolt: ${t.nev}?`,
    (resztvevok.length ? `A tábor bekerül ${resztvevok.length} segítő listájába.` : 'Ehhez a táborhoz még nincs segítő hozzáadva.')
    + (jeloletlen.length ? ` Egy félnap sincs bejelölve náluk: ${jeloletlen.join(', ')}. Ha nem voltak ott, előbb vedd ki őket.` : ''),
    'Megvolt', () => modosit({ tipus: 'taborModositas', id: t.id, allapot: 'megvolt' }));
}

/* ---------- Mentés fájlba, betöltés fájlból ---------- */

function mentesLetoltese() {
  const cim = URL.createObjectURL(new Blob([JSON.stringify(mentes(allapot), null, 1)], { type: 'application/json' }));
  h('a', { href: cim, download: `tabori-segitok-${new Date().toLocaleDateString('sv')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(cim), 1000);
}

async function fajlBetoltese(fajl) {
  try {
    let adatok;
    try {
      adatok = JSON.parse(await fajl.text());
    } catch {
      throw new Error('Ezt a fájlt nem lehet beolvasni. A biztonsági mentés .json fájlját válaszd ki.');
    }
    const uj = vegrehajt(allapot, { tipus: 'betoltes', adatok });
    const segito = uj.segitok.length - allapot.segitok.length;
    const tabor = uj.taborok.length - allapot.taborok.length;
    const evvelVan = (a) => a.taborok.filter((t) => t.ev).length;
    const potoltEv = evvelVan(uj) - evvelVan(allapot);
    const emaillelVan = (a) => a.segitok.filter((s) => s.email).length;
    const potoltEmail = emaillelVan(uj) - emaillelVan(allapot);
    megerosites('Adatok betöltése',
      `${segito} új segítő, ${tabor} új tábor, ${potoltEmail} emailcím és ${potoltEv} évszám kerül be. A meglévő adatok megmaradnak.`,
      'Betöltöm', () => modosit({ tipus: 'betoltes', adatok }));
  } catch (hiba) {
    hibat(hiba.message);
  }
}

/* ---------- Indulás ---------- */

// A jelszót a szkript ellenőrzi; itt csak megjegyezzük, hogy ne kelljen mindig beírni.
function belepoOldal(uzenet = '') {
  $('savok').hidden = true;
  const jelszo = mezo('Jelszó', { type: 'password', autocomplete: 'current-password', required: true });
  $('tartalom').replaceChildren(h('form', {
    className: 'belepo',
    onsubmit: (e) => {
      e.preventDefault();
      localStorage.setItem(JELSZO_KULCS, jelszo.input.value);
      indul();
    }
  }, h('h1', {}, 'Belépés'), h('p', {}, 'Az oldalt a táborvezetők közös jelszavával lehet megnyitni.'), jelszo.elem,
  uzenet && h('p', { className: 'mezohiba', role: 'alert' }, uzenet), h('button', { className: 'fo' }, 'Belépés')));
  jelszo.input.focus();
}

function kilepes(uzenet) {
  localStorage.removeItem(JELSZO_KULCS);
  allapot = null;
  mentett = null;
  if ($('ablak').open) bezar();
  hibat('');
  belepoOldal(uzenet);
}

async function indul() {
  if (!probauzem && !localStorage.getItem(JELSZO_KULCS)) return belepoOldal();
  $('tartalom').replaceChildren(h('p', { className: 'halvany' }, 'Adatok betöltése…'));
  try {
    await betoltAdatok();
    $('savok').hidden = false;
    hibat('');
  } catch (hiba) {
    if (hiba.rosszJelszo) return;
    hibat(hiba.message);
    $('tartalom').replaceChildren(gomb('Újrapróbálom', indul, 'fo'));
  }
}

$('proba').hidden = !probauzem;
// A menü a választás után, máshová kattintva és Escape-re is bezárul.
document.addEventListener('click', (e) => { if (!e.target.closest('#menu summary')) $('menu').open = false; });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('menu').open) return;
  $('menu').open = false;
  $('menu').querySelector('summary').focus();
});
$('kilepes').hidden = probauzem;
$('kilepes').onclick = () => {
  if (fuggoben) hibat('Még tart a mentés, próbáld újra pár másodperc múlva.');
  else kilepes();
};
$('mentes').onclick = () => allapot && mentesLetoltese();
$('betoltes').onclick = () => allapot && $('fajl').click();
$('fajl').onchange = (e) => {
  if (e.target.files[0]) fajlBetoltese(e.target.files[0]);
  e.target.value = '';
};
window.addEventListener('hashchange', () => { hibat(''); rajzol(); window.scrollTo(0, 0); });
window.addEventListener('beforeunload', (e) => { if (fuggoben) e.preventDefault(); });
// Visszatéréskor megnézzük, mit változtattak közben mások.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && allapot && !fuggoben && !$('ablak').open && !probauzem) betoltAdatok().catch(() => {});
});
indul();
