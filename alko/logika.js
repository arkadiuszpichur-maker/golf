// ALKO-T2: obliczenia aplikacji na telefon, oddzielone od rysowania ekranu (da się je testować bez interfejsu).
// Wzorcem jest alko.py na komputerze: zmiana obliczeń w alko.py wymaga zmiany tutaj i przejścia testu zgodności
// (tests/test_alko_t2.py). Daty to lokalne daty kalendarzowe RRRR-MM-DD, liczone w UTC bez przesunięć
// (zmiana czasu nie ma wpływu). Brak zależności od DOM, sieci i pamięci urządzenia.
(function (root) {
'use strict';

const GESTOSC = 0.789;
const PORY = ['dopołudnie', 'popołudnie', 'wieczór'];
const ETYKIETY_PORY = { 'dopołudnie': 'DOPOŁUDNIE', 'popołudnie': 'POPOŁUDNIE', 'wieczór': 'WIECZÓR' };
const MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const SKROTY_MIESIECY = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DNI_SK = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];
const OKRESY = ['Tydzień', 'Miesiąc', 'Ostatnie 4 tygodnie', 'Rok'];
const POZIOMY_WHO = ['niskie ryzyko', 'ryzykowne', 'wysokie', 'bardzo wysokie'];
const KAT_DOM = 'dom na co dzień';

// ====== daty ======
const dwa = n => String(n).padStart(2, '0');
const utc = s => { const [r, m, d] = s.split('-').map(Number); return Date.UTC(r, m - 1, d); };
const iso = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${dwa(d.getUTCMonth() + 1)}-${dwa(d.getUTCDate())}`; };
const plus = (s, n) => iso(utc(s) + n * 864e5);
const roznica = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const dow = s => (new Date(utc(s)).getUTCDay() + 6) % 7;                 // 0 = poniedziałek
const pon = s => plus(s, -dow(s));                                       // poniedziałek tygodnia pon-niedz
const dniMiesiaca = (r, m) => new Date(Date.UTC(r, m, 0)).getUTCDate();
const pierwszyMiesiaca = (r, m) => `${r}-${dwa(m)}-01`;
const ostatniMiesiaca = (r, m) => `${r}-${dwa(m)}-${dwa(dniMiesiaca(r, m))}`;
const miesiacOd = s => ({ rok: Number(s.slice(0, 4)), mies: Number(s.slice(5, 7)) });
const plDzien = s => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
const plKrotka = s => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const plPelna = s => `${plDzien(s)} (${DNI_SK[dow(s)]})`;
const dzisLokalnie = () => { const d = new Date(); return `${d.getFullYear()}-${dwa(d.getMonth() + 1)}-${dwa(d.getDate())}`; };
const maks = (a, b) => (a > b ? a : b), min = (a, b) => (a < b ? a : b);   // porównanie dat ISO jako tekst

function siatka(rok, mies) {                                             // pełne tygodnie pon-niedz z dniami sąsiednich miesięcy
  const p = pierwszyMiesiaca(rok, mies), o = ostatniMiesiaca(rok, mies);
  const start = pon(p), koniec = plus(o, 6 - dow(o)), tyg = [];
  for (let d = start; d <= koniec; d = plus(d, 7)) tyg.push([0, 1, 2, 3, 4, 5, 6].map(i => plus(d, i)));
  return tyg;
}

// ====== liczby ======
// T4: zaokrąglenie do 0,01 dokładnie jak round(x, 2) w Pythonie (na dokładnej wartości liczby, remis do parzystej),
// żeby sumy na telefonie i na komputerze były takie same (np. 5 × 500 ml 5% = 98,62 g).
function r2(x) {
  if (!Number.isFinite(x)) return x;
  const s = Math.abs(x).toFixed(30), k = s.indexOf('.');
  const reszta = s.slice(k + 3), polowa = '5' + '0'.repeat(reszta.length - 1);
  let n = Number(s.slice(0, k) + s.slice(k + 1, k + 3));
  if (reszta > polowa || (reszta === polowa && n % 2 === 1)) n++;
  return (x < 0 ? -n : n) / 100;
}
function gramy(ilosc, ml, proc) { return r2(Number(ilosc) * Number(ml) * Number(proc) / 100 * GESTOSC); }
const pl = (x, n = 1) => (Math.round(x * 10 ** n) / 10 ** n).toFixed(n).replace('.', ',');
function iloscTxt(q) {                                                    // jak alko.ilosc_txt: 3 -> "3", 0.5 -> "0,5"
  q = Number(q);
  if (q === Math.floor(q)) return String(q);
  return (Math.round(q * 100) / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
}
const etykietaMiejsca = nazwa => { const n = (nazwa || '').trim(); return (n.toLowerCase() === 'dom' ? 'w domu' : n).toUpperCase(); };

// ====== dane wspólne dla kalendarza, statystyk i podsumowania ======
// Jedna funkcja składa wpisy i wydarzenia z: stanu z komputera (snapshot, słowniki) oraz zdarzeń zapisanych na telefonie.
// UUID z listy `przetworzone` (PC już je rozpatrzył): obowiązuje wyłącznie stan z PC; doliczane są tylko zdarzenia
// nieprzetworzone. Cofnięte wpisy znikają.
function zlozDane(src) {
  const sl = src.slowniki || { napoje: [], miejsca: [], kategorie: [], wydarzenia: [], ustawienia: {} };
  const sn = src.snapshot || null;
  const lokalne = src.lokalne || [];
  const przetw = new Set((sn && sn.przetworzone) || []);
  const cofnieteEv = src.cofnieteEv || {};
  const cof = new Set(src.cofniete || []);
  for (const zd of Object.keys(cofnieteEv)) if (!przetw.has(zd)) for (const i of cofnieteEv[zd]) cof.add(i);
  const miejsca = new Map();
  for (const m of (sn && sn.miejsca) || []) miejsca.set(m.id, m.nazwa);
  for (const m of sl.miejsca || []) if (!miejsca.has(m.id)) miejsca.set(m.id, m.nazwa);
  const kat = new Map((sl.kategorie || []).map(k => [k.id, k]));
  const domId = [...miejsca].find(([, n]) => (n || '').trim().toLowerCase() === 'dom');
  const domowaKat = id => { const k = kat.get(id); return !!k && (k.nazwa || '').toLowerCase() === KAT_DOM; };

  // wydarzenia: z snapshotu (pełna historia), a dla starego snapshotu ze słowników; plus lokalne nieprzetworzone
  const zrodloWyd = sn && Array.isArray(sn.wydarzenia) ? sn.wydarzenia : (sl.wydarzenia || []);
  const wydarzenia = zrodloWyd.map(e => ({
    id: e.id, nazwa: e.nazwa, kategoria_id: e.kategoria_id || null, miejsce_id: e.miejsce_id || null,
    data_od: e.data_od, data_do: e.data_do || e.data_od, pora: e.pora || null,
    domowa: e.domowa !== undefined ? !!e.domowa : domowaKat(e.kategoria_id),
    kolor: e.kolor || (kat.get(e.kategoria_id) || {}).kolor || null }));
  for (const e of lokalne) {
    if (e.typ !== 'wydarzenie_dodane' || przetw.has(e.id) || wydarzenia.some(x => x.id === e.id)) continue;
    wydarzenia.push({ id: e.id, nazwa: e.nazwa, kategoria_id: e.kategoria_id || null, miejsce_id: e.miejsce_id || null,
      data_od: e.data_od, data_do: e.data_do || e.data_od, pora: e.pora || null, domowa: domowaKat(e.kategoria_id),
      kolor: (kat.get(e.kategoria_id) || {}).kolor || null });
  }

  const m = new Map();
  for (const w of (sn && sn.wpisy) || []) {
    m.set(w.id, { id: w.id, data: w.data, pora: w.pora, napoj_id: w.napoj_id || null, nazwa: w.nazwa, ilosc: w.ilosc, ml: w.ml,
      procent: w.procent, okazja_id: w.okazja_id || null, miejsce_id: w.miejsce_id || null, zmieniono: w.zmieniono || null,
      gramy: w.gramy !== undefined && w.gramy !== null ? Number(w.gramy) : gramy(w.ilosc, w.ml, w.procent) });
  }
  // miejsce jak alko._kontekst: miejsce wydarzenia, inaczej domyślne miejsce kategorii, inaczej dom
  const dom = domId ? domId[0] : null;
  const miejsceDla = okId => {
    const ev = okId ? wydarzenia.find(x => x.id === okId) : null;
    return (ev && (ev.miejsce_id || (kat.get(ev.kategoria_id) || {}).domyslne_miejsce_id)) || dom;
  };
  // zdarzenia z telefonu w kolejności powstania: nowe wpisy, zmiany i usunięcia (ALKO-T4, B6)
  for (const e of lokalne) {
    if (przetw.has(e.id)) continue;
    if (e.typ === 'wpis_dodany') {
      const okId = e.kontekst === 'dom' || e.kontekst === 'auto' || !e.kontekst ? null : e.kontekst;
      const miejsce = (!okId && e.miejsce_id) || miejsceDla(okId);
      for (const l of e.linie) {
        if (m.has(l.id)) continue;
        m.set(l.id, { id: l.id, data: e.data, pora: e.pora, napoj_id: l.napoj_id || null, nazwa: l.opis, ilosc: l.ilosc, ml: l.ml,
          procent: l.procent, okazja_id: okId, miejsce_id: miejsce, zmieniono: null, gramy: gramy(l.ilosc, l.ml, l.procent) });
      }
    } else if (e.typ === 'wpis_zmieniony') {
      const w = m.get(e.wpis_id);
      if (!w) continue;                                         // usunięty na komputerze: zostaje usunięty
      const z = e.zmiany || {}, n = Object.assign({}, w);
      for (const k of ['data', 'pora', 'napoj_id', 'ml', 'procent', 'ilosc']) if (k in z) n[k] = z[k];
      if ('opis' in z) n.nazwa = z.opis;
      if ('okazja_id' in z || 'miejsce_id' in z) {
        if ('okazja_id' in z) n.okazja_id = z.okazja_id || null;
        n.miejsce_id = z.miejsce_id || miejsceDla(n.okazja_id);
      }
      if ('ilosc' in z || 'ml' in z || 'procent' in z) n.gramy = gramy(n.ilosc, n.ml, n.procent);
      m.set(e.wpis_id, n);
    } else if (e.typ === 'wpis_usuniety') m.delete(e.wpis_id);
  }
  const wpisy = [...m.values()].filter(w => !cof.has(w.id));
  const u = sl.ustawienia || {};
  return { wpisy, wydarzenia, miejsca, domId: dom, miejsceDla, ustawienia: u, referencje: sl.referencje || [], przetworzone: przetw };
}

// ====== kalendarz (alko.kalendarz_miesiaca) ======
function stopien(g, progi) {                                              // 0 = bez alkoholu; 1..n wg progów z komputera
  if (!g || g <= 0) return 0;
  g = Math.round(g * 1e6) / 1e6;             // PC8 (A2): wartość dokładna, usuwany tylko błąd dodawania (jak alko.stopien)
  let s = 1;
  for (const p of progi.slice(1)) if (g > p) s++;
  return s;
}
function liniaNapojow(lista) {                                            // jak alko._linie_napojow: [opis, ilość, ml łącznie]
  const agr = new Map();
  for (const w of lista) {
    const opis = (w.nazwa || '').trim() || '(bez opisu)';
    const k = typeof w.napoj_id === 'string' && w.napoj_id ? w.napoj_id : opis.toLowerCase();
    let e = agr.get(k);
    if (!e) { e = [opis, 0, 0]; agr.set(k, e); }
    e[1] += Number(w.ilosc); e[2] += Number(w.ilosc) * Number(w.ml);
  }
  return [...agr.values()];
}
const jednodniowe = e => !e.data_do || e.data_do === e.data_od;

function kalendarz(D, rok, mies) {
  const tygodnie = siatka(rok, mies);
  const od = tygodnie[0][0], do_ = tygodnie[tygodnie.length - 1][6];
  const poza = D.wydarzenia.filter(e => !e.domowa && e.data_od);
  const pk = new Map(poza.map(e => [e.id, e]));
  const jedn = poza.filter(jednodniowe), wiel = poza.filter(e => !jednodniowe(e));
  const jednId = new Set(jedn.map(e => e.id)), wielMap = new Map(wiel.map(e => [e.id, e]));
  const klucze = new Map();
  for (const w of D.wpisy) {
    if (w.data < od || w.data > do_) continue;
    const oid = w.okazja_id && pk.has(w.okazja_id) ? w.okazja_id : null;
    const mid = w.miejsce_id || null;
    if (!klucze.has(w.data)) klucze.set(w.data, new Map());
    const g = klucze.get(w.data), k = JSON.stringify([w.pora, oid, mid]);
    if (!g.has(k)) g.set(k, { pora: w.pora, oid, mid, lista: [] });
    g.get(k).lista.push(w);
  }
  const dni = {};
  const nazwaMiejsca = id => (id && D.miejsca.get(id)) || '';
  for (const [dzien, grupy] of klucze) {
    const bloki = [];
    let suma = 0;
    for (const g of grupy.values()) {
      let miejsce = nazwaMiejsca(g.mid), plak = null;
      if (g.oid && jednId.has(g.oid)) plak = pk.get(g.oid).nazwa;
      else if (g.oid && wielMap.has(g.oid)) {
        const mw = nazwaMiejsca(wielMap.get(g.oid).miejsce_id);
        if (miejsce && mw && mw.toLowerCase() === miejsce.toLowerCase()) miejsce = '';   // w trakcie wyjazdu tylko pora
      }
      const gr = g.lista.reduce((a, x) => a + Number(x.gramy), 0);
      suma += gr;
      bloki.push({ pora: g.pora, etykieta: ETYKIETY_PORY[g.pora] || 'CAŁY DZIEŃ', miejsce: miejsce ? etykietaMiejsca(miejsce) : '',
        plakietka: plak, okazja_id: g.oid, napoje: liniaNapojow(g.lista), gramy: r2(gr) });
    }
    dni[dzien] = { gramy: r2(suma), bloki };
  }
  for (const e of jedn) {                                                 // wydarzenie jednodniowe bez wpisów: sama plakietka
    if (e.data_od < od || e.data_od > do_) continue;
    if (!dni[e.data_od]) dni[e.data_od] = { gramy: 0, bloki: [] };
    const d = dni[e.data_od];
    if (!d.bloki.some(b => b.okazja_id === e.id)) {
      d.bloki.push({ pora: PORY.includes(e.pora) ? e.pora : null, etykieta: ETYKIETY_PORY[e.pora] || 'CAŁY DZIEŃ', miejsce: '',
        plakietka: e.nazwa, okazja_id: e.id, napoje: [], gramy: 0 });
    }
  }
  for (const d of Object.values(dni)) d.bloki.sort((a, b) => (PORY.includes(a.pora) ? PORY.indexOf(a.pora) : 99) - (PORY.includes(b.pora) ? PORY.indexOf(b.pora) : 99));
  const paski = [];
  for (const e of wiel) {
    if (e.data_do < od || e.data_od > do_) continue;
    paski.push({ id: e.id, nazwa: e.nazwa, od: maks(e.data_od, od), do: min(e.data_do, do_), od_pelne: e.data_od, do_pelne: e.data_do,
      kolor: e.kolor || '#475569' });
  }
  paski.sort((a, b) => (a.od < b.od ? -1 : a.od > b.od ? 1 : 0) || (roznica(b.od, b.do) - roznica(a.od, a.do)) || (a.nazwa < b.nazwa ? -1 : a.nazwa > b.nazwa ? 1 : 0));
  const konce = [];
  for (const p of paski) {                                                // pasy: stały numer wiersza paska dla całego miesiąca
    let n = konce.findIndex(k => k < p.od);
    if (n < 0) { konce.push(p.do); n = konce.length - 1; } else konce[n] = p.do;
    p.pas = n;
  }
  return { dni, paski, tygodnie };
}

function sumaZakresu(D, a, b) {                                           // alko.suma: gramy i dni z piciem w zakresie
  let g = 0; const dni = new Set();
  for (const w of D.wpisy) if (w.data >= a && w.data <= b) { g += Number(w.gramy); dni.add(w.data); }
  return { gramy: r2(g), dni_z_piciem: dni.size };
}
const sumaMiesiaca = (D, rok, mies) => sumaZakresu(D, pierwszyMiesiaca(rok, mies), ostatniMiesiaca(rok, mies));
const sumaDnia = (D, d) => sumaZakresu(D, d, d).gramy;
function sumaTygodnia(D, dzis) {                                          // bieżący tydzień do dziś, od startu śledzenia
  const start = (D.ustawienia || {}).data_startu, p = pon(dzis);
  return sumaZakresu(D, start && start > p ? start : p, dzis).gramy;
}

// ====== szczegóły dnia (okno pod kalendarzem) ======
function szczegolyDnia(D, dzien, kal) {
  kal = kal || (() => { const { rok, mies } = miesiacOd(dzien); return kalendarz(D, rok, mies); })();
  const d = kal.dni[dzien] || { gramy: 0, bloki: [] };
  const wyd = D.wydarzenia.filter(e => !e.domowa && e.data_od && e.data_od <= dzien && (e.data_do || e.data_od) >= dzien)
    .sort((a, b) => (roznica(a.data_od, a.data_do) - roznica(b.data_od, b.data_do)) || (a.data_od < b.data_od ? -1 : 1) || (a.nazwa < b.nazwa ? -1 : 1))
    .map(e => ({ id: e.id, nazwa: e.nazwa, od: e.data_od, do: e.data_do || e.data_od, pora: e.pora, jednodniowe: jednodniowe(e) }));
  return { data: dzien, wydarzenia: wyd, bloki: d.bloki.filter(b => b.napoje.length), gramy: d.gramy };
}

// ====== statystyki (alko.okres, statystyki_okresu, porownanie, tygodnie_do) ======
function okres(rodzaj, kotwica, dzis) {
  if (!OKRESY.includes(rodzaj)) throw new Error('Nieznany rodzaj okresu.');
  let k = kotwica || null, od, do_, et;
  if (rodzaj === 'Tydzień') {
    k = k || plus(pon(dzis), -1); od = pon(k); do_ = plus(od, 6);
    et = `${plKrotka(od)}-${plDzien(do_)}`;
  } else if (rodzaj === 'Miesiąc') {
    k = k || dzis; const { rok, mies } = miesiacOd(k);
    od = pierwszyMiesiaca(rok, mies); do_ = ostatniMiesiaca(rok, mies);
    et = `${MIESIACE[mies - 1][0].toUpperCase()}${MIESIACE[mies - 1].slice(1)} ${rok}`;
  } else if (rodzaj === 'Rok') {
    k = k || dzis; od = `${k.slice(0, 4)}-01-01`; do_ = `${k.slice(0, 4)}-12-31`; et = k.slice(0, 4);
  } else {
    k = dzis; od = plus(dzis, -27); do_ = dzis; et = `${plKrotka(od)}-${plDzien(do_)}`;
  }
  return { rodzaj, od, do: do_, kotwica: k, etykieta: et };
}
function okresSasiedni(okr, kierunek, dzis) {                             // kotwica poprzedniego / następnego okresu albo null
  if (okr.rodzaj === 'Ostatnie 4 tygodnie') return null;
  if (kierunek < 0) return plus(okr.od, -1);
  const n = plus(okr.do, 1);
  return n <= dzis ? n : null;
}
// PC7 (C1), jak alko.koniec_zakonczonych: dzisiejszy dzień BEZ wpisu jeszcze się nie liczy (średnia, liczba dni, dni bez alkoholu)
function koniecZakonczonych(D, b, dzis) {
  if (b >= dzis && !D.wpisy.some(w => w.data === dzis)) return plus(dzis, -1);
  return b;
}
function zakresEfektywny(od, do_, dzis, start, D) { return { a: maks(start, od), b: D ? koniecZakonczonych(D, min(dzis, do_), dzis) : min(dzis, do_) }; }
function poziomWho(g, p) {
  if (g === null || g === undefined || Number.isNaN(g) || g <= 0) return 'bez alkoholu';
  if (g <= p.niskie_g) return POZIOMY_WHO[0];
  if (g <= p.ryzykowne_g) return POZIOMY_WHO[1];
  if (g <= p.wysokie_g) return POZIOMY_WHO[2];
  return POZIOMY_WHO[3];
}
function brakUstawien(u) {                                                // telefon niczego nie zakłada: brak progów = brak statystyk
  return !u || !u.data_startu || !u.progi || !u.kalendarz || u.min_dni_porownania === undefined;
}
function statystykiOkresu(D, od, do_, dzis) {
  const u = D.ustawienia, { a, b } = zakresEfektywny(od, do_, dzis, u.data_startu, D);
  const dni = b >= a ? roznica(a, b) + 1 : 0;
  const dzienne = new Map();
  if (dni) for (const w of D.wpisy) if (w.data >= a && w.data <= b) dzienne.set(w.data, (dzienne.get(w.data) || 0) + Number(w.gramy));
  let g = 0; for (const v of dzienne.values()) g += v;
  g = r2(g);
  const gDz = dni ? g / dni : null;
  const wart = [...dzienne.values()];
  return { od: a, do: b, dni, gramy: g, g_dzien: gDz, g_tydzien: gDz === null ? null : gDz * 7, g_miesiac: gDz === null ? null : gDz * 365 / 12,
    poziom: dni ? poziomWho(gDz, u.progi) : 'brak danych',
    dni_bez: dni - dzienne.size, dni_okres: dni, dni_z_piciem: dzienne.size,
    dni_ge_epizod: wart.filter(v => v >= u.progi.epizod_g).length, prog_epizod: u.progi.epizod_g,
    dni_ge_niskie: wart.filter(v => v >= u.progi.niskie_g).length, prog_niskie: u.progi.niskie_g,
    za_malo_danych: dni < u.min_dni_porownania };
}
function porownanie(D, gDzienTy) {                                        // „Ty na tle odniesień”
  const ty = gDzienTy;
  const wiersze = [{ nazwa: 'Ty (średnia z okresu, przeliczona)', ty: true, g_dzien: ty, g_tydzien: ty === null ? null : ty * 7,
    g_miesiac: ty === null ? null : ty * 365 / 12, ty_vs: null, klucz: 'ty' }];
  for (const r of D.referencje) {
    const gd = r.g_dzien;
    wiersze.push({ nazwa: r.nazwa, ty: false, g_dzien: gd, g_tydzien: r.g_tydzien, g_miesiac: r.g_miesiac,
      ty_vs: (ty !== null && gd) ? (ty - gd) / gd : null, rok: r.rok, zrodlo: r.zrodlo, uwaga: r.uwaga, klucz: r.klucz });
  }
  return wiersze;
}
function tygodnieDo(D, koniec, n = 12, dzis = null) {
  const p = pon(koniec), pierwszy = plus(p, -7 * (n - 1)), wyn = [], start = (D.ustawienia || {}).data_startu;
  const dz = new Map();
  for (const w of D.wpisy) if (w.data >= pierwszy && w.data <= plus(p, 6) && (!start || w.data >= start) && (!dzis || w.data <= dzis)) dz.set(w.data, (dz.get(w.data) || 0) + Number(w.gramy));
  for (let i = 0; i < n; i++) {
    const o = plus(pierwszy, 7 * i), k = plus(o, 6);
    let g = 0; for (const [d, v] of dz) if (d >= o && d <= k) g += v;
    wyn.push({ od: o, do: k, gramy: r2(g), przed_startem: !!start && k < start });   // PC7 (C2): tydzień w całości przed startem
  }
  return wyn;
}
// komplet liczb STATYSTYK dla okresu (te same liczby co PRZEGLĄD na komputerze)
function przeglad(D, rodzaj, kotwica, dzis) {
  const okr = okres(rodzaj, kotwica, dzis);
  const s = statystykiOkresu(D, okr.od, okr.do, dzis);
  return { okres: okr, stat: s, odniesienia: porownanie(D, s.g_dzien), tygodnie: tygodnieDo(D, min(okr.do, dzis), 12, dzis),
    dzis: sumaDnia(D, dzis), tydzien: sumaTygodnia(D, dzis), pop: okresSasiedni(okr, -1, dzis), nast: okresSasiedni(okr, 1, dzis) };
}

root.ALKOL = { GESTOSC, PORY, ETYKIETY_PORY, MIESIACE, SKROTY_MIESIECY, DNI_SK, OKRESY,
  utc, iso, plus, roznica, dow, pon, dniMiesiaca, pierwszyMiesiaca, ostatniMiesiaca, miesiacOd, plDzien, plKrotka, plPelna, dzisLokalnie, siatka,
  r2, gramy, pl, iloscTxt, etykietaMiejsca, zlozDane, stopien, kalendarz, sumaZakresu, sumaMiesiaca, sumaDnia, sumaTygodnia,
  szczegolyDnia, okres, okresSasiedni, zakresEfektywny, koniecZakonczonych, poziomWho, brakUstawien, statystykiOkresu, porownanie, tygodnieDo, przeglad };
})(typeof self !== 'undefined' ? self : this);
