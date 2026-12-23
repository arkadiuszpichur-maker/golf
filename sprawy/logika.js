/* SPRAWY – karteczki (S2, 14.12.2026): logika bez DOM, wspólna dla PC, telefonu i testów (test.html).
   Te same reguły liczy sprawy_logika.py (wektory w tests/dane/sprawy_wektory.json).
   Zawiera: daty i polskie święta, okna karteczek i termin automatyczny, parser składni, rozpoznawanie kategorii,
   zadania cykliczne, podział na kwadraty i karteczki 2/2, scalanie stanów (rekord po rekordzie), stan startowy. */
(function (root) {
'use strict';
const KL = {};
KL.zegar = () => new Date();            // podmieniany w testach

// ---------- daty ----------
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dt = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const dzis = () => iso(KL.zegar());
const plus = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
const roznica = (a, b) => Math.round((dt(a) - dt(b)) / 864e5);
const fmt = (s, dz = dzis()) => { const d = dt(s); return d.getDate() + '.' + pad(d.getMonth() + 1) + (d.getFullYear() !== dt(dz).getFullYear() ? '.' + d.getFullYear() : ''); };
Object.assign(KL, { pad, iso, dt, dzis, plus, roznica, fmt });

function wielkanoc(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mo - 1, da);
}
const swC = {};
// Dni wolne: stałe (z Wigilią 24.12 – od 2025 r.), Wielkanoc i poniedziałek wielkanocny, Zielone Świątki, Boże Ciało.
function swieta(y) {
  if (swC[y]) return swC[y];
  const s = new Set(['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26'].map(x => y + '-' + x));
  const e = wielkanoc(y);
  [0, 1, 49, 60].forEach(n => { const d = new Date(e); d.setDate(d.getDate() + n); s.add(iso(d)); });
  return swC[y] = s;
}
const wolny = s => { const d = dt(s), w = d.getDay(); return w === 0 || w === 6 || swieta(d.getFullYear()).has(s); };
function przesun(s, tryb) { let n = 0; if (tryb === 'brak') return s; while (wolny(s) && n++ < 10) s = plus(s, tryb === 'wczesniej' ? -1 : 1); return s; }
Object.assign(KL, { wielkanoc, swieta, wolny, przesun });

// ---------- karteczki terminowe ----------
const W = {
  D: { n: 'NA DZIŚ', set: 0, min: -1e9, max: 0 },
  P: { n: 'PILNE (3 dni)', set: 3, min: 1, max: 3 },
  T: { n: 'NAJBLIŻSZY TYDZIEŃ (7 dni)', set: 7, min: 4, max: 7 },
  M: { n: 'NAJBLIŻSZY MIESIĄC (30 dni)', set: 30, min: 8, max: 30 },
  Q: { n: 'NAJBLIŻSZY KWARTAŁ (90 dni)', set: 90, min: 31, max: 90 }
};
const SYS = ['D', 'P', 'T', 'M', 'Q'];
// Termin po wrzuceniu na karteczkę: dziś + n, z soboty / niedzieli / święta cofnięty na dzień roboczy, ale nie poniżej okna.
function termin(k, base = dzis()) {
  const w = W[k]; let d = plus(base, w.set);
  if (k !== 'D') { const s = przesun(d, 'wczesniej'); if (roznica(s, base) >= w.min) d = s; }
  return d;
}
function okno(x, dz = dzis()) {
  if (!x.due) return null;
  const r = roznica(x.due, dz);
  return r <= 0 ? 'D' : r <= 3 ? 'P' : r <= 7 ? 'T' : r <= 30 ? 'M' : r <= 90 ? 'Q' : 'F';
}
const zakres = (k, dz = dzis()) => k === 'D' ? fmt(dz, dz) : 'do ' + fmt(plus(dz, W[k].max), dz);
Object.assign(KL, { W, SYS, termin, okno, zakres });

// ---------- parser składni ----------
const norm = s => String(s || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const DMAP = { pn: 1, pon: 1, wt: 2, 'śr': 3, sr: 3, czw: 4, pt: 5, sob: 6, so: 6, nd: 0, niedz: 0 };
function naDate(tok, dz = dzis()) {
  tok = tok.toLowerCase(); const t = dz;
  if (['dziś', 'dzis', 'dzisiaj'].includes(tok)) return t;
  if (tok === 'jutra' || tok === 'jutro') return plus(t, 1);
  if (tok === 'pojutrze') return plus(t, 2);
  if (tok in DMAP) { let s = t; for (let i = 0; i < 7; i++) { if (dt(s).getDay() === DMAP[tok]) return s; s = plus(s, 1); } }
  const m = tok.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?$/);
  if (m) {
    let y = m[3] ? +m[3] : dt(t).getFullYear(); if (y < 100) y += 2000;
    const d = new Date(y, +m[2] - 1, +m[1]); if (d.getMonth() !== +m[2] - 1) return null;
    let s = iso(d); if (!m[3] && s < t) s = iso(new Date(y + 1, +m[2] - 1, +m[1]));
    return s;
  }
  return null;
}
const OKNA = { 'dziś': 'D', dzis: 'D', dzisiaj: 'D', pilne: 'P', 'tydzień': 'T', tydzien: 'T', 'miesiąc': 'M', miesiac: 'M', 'kwartał': 'Q', kwartal: 'Q' };
const DATA = '(dziś|dzis|dzisiaj|jutra|jutro|pojutrze|pon|pn|wt|śr|sr|czw|pt|sob|so|nd|niedz|\\d{1,2}\\.\\d{1,2}(?:\\.\\d{2,4})?)';
const R_DO = new RegExp('(^|\\s)do\\s+' + DATA + '(?=$|[\\s,;.!?])', 'gi');
const R_OD = new RegExp('(^|\\s)od\\s+' + DATA + '(?:\\s+(dziś|dzis|dzisiaj|pilne|tydzień|tydzien|miesiąc|miesiac|kwartał|kwartal))?(?=$|[\\s,;.!?])', 'gi');
const R_GR = /(^|\s)#(\S+)/g;

// Kategoria ze słów rozpoznających: tekst przed myślnikiem albo pierwsze słowo.
function grupaZ(txt, groups) {
  const kand = [norm(txt.split(/\s[-–—]\s/)[0]), norm(txt.split(/[\s,–—-]/)[0])];
  for (const k of kand) { if (!k) continue; const g = groups.find(g => norm(g.name) === k || (g.aliases || []).some(a => norm(a) === k)); if (g) return g.id; }
  return null;
}
// Składnia w treści: „do jutra / do pt / do 20.12”, „od 1.04.2027 pilne”, „#kategoria”. Wybór ręczny (gm) ma pierwszeństwo.
function parsuj(x, groups, dz = dzis()) {
  let jawnaGr = null;
  x.t = x.t.replace(R_DO, (all, pre, v) => { const d = naDate(v, dz); if (!d) return all; x.due = d; x.rem = null; return pre; })
    .replace(R_OD, (all, pre, v, w) => { const d = naDate(v, dz); if (!d) return all; x.rem = { d, w: OKNA[(w || 'dziś').toLowerCase()] || 'D' }; return pre; })
    .replace(R_GR, (all, pre, n) => { const g = groups.find(g => norm(g.name).replace(/\s/g, '') === norm(n) || (g.aliases || []).some(a => norm(a) === norm(n))); if (!g) return all; jawnaGr = g.id; return pre; })
    .replace(/\s{2,}/g, ' ').trim();
  if (x.rem) { if (x.rem.d <= dz) { x.due = termin(x.rem.w, x.rem.d); x.rem = null; } else { x.due = null; x.card = null; } }
  if (jawnaGr) { x.grp = jawnaGr; x.gm = true; } else if (!x.gm) x.grp = grupaZ(x.t, groups) || x.grp || 'inne';
  if (!x.grp) x.grp = 'inne';
  if (x.due) x.card = null;
  return x;
}
const ukryta = (x, dz = dzis()) => !!(x.rem && x.rem.d > dz);
Object.assign(KL, { norm, naDate, OKNA, grupaZ, parsuj, ukryta });

// ---------- zadania cykliczne ----------
function wystapienia(r, od, doo) {
  const out = [], st = dt(r.start), mies = { M: 1, Q: 3, H: 6, Y: 12 }[r.co];
  for (let k = 0; k < 800; k++) {
    let d;
    if (!mies) { d = new Date(st); d.setDate(st.getDate() + k * (r.co === '2T' ? 14 : 7)); }
    else { const y = st.getFullYear(), mo = st.getMonth() + k * mies, last = new Date(y, mo + 1, 0).getDate(); d = new Date(y, mo, r.ost ? last : Math.min(st.getDate(), last)); }
    const s = przesun(iso(d), r.wolne);
    if (s > doo) break;
    if (s >= od) out.push(s);
  }
  return out;
}
// Deterministyczny identyfikator wystąpienia – dwa urządzenia nie tworzą duplikatu.
const idCyklu = (rid, o) => `c_${rid}_${o}`;
// Wygenerowana sprawa jest identyczna na każdym urządzeniu (stały zm i dev), więc scalanie nie ma konfliktu.
const ZM_GEN = '1970-01-01T00:00:00.000Z';
function sprawaCykliczna(r, o) {
  return { id: idCyklu(r.id, o), t: r.t, done: false, due: o, grp: r.grp || 'inne', cyk: r.id, ord: 1e12 + roznica(o, '2000-01-01'), zm: ZM_GEN, dev: 'gen', del: null };
}
// S4.4: pierwotna data wystąpienia (z id c_<reguła>_<data>), niezależnie od ręcznie przesuniętego terminu x.due.
const dataWystapienia = x => { const m = /^c_.+_(\d{4}-\d{2}-\d{2})$/.exec(x.id || ''); return m ? m[1] : x.due; };
// Następne wystąpienie powstaje, gdy żadne niewykonane wystąpienie reguły nie ma pierwotnej daty w przyszłości.
const czyPotrzebneNastepne = (items, rid, t) => !items.some(x => x.cyk === rid && !x.done && dataWystapienia(x) > t);
// Rok daty z pola: tylko 2020-2099 (S4.4 – wpisywanie roku cyfra po cyfrze nie może zapisać roku 0002).
const rokOk = v => { const m = /^(\d{4})-\d{2}-\d{2}$/.exec(v || ''); return !!m && +m[1] >= 2020 && +m[1] <= 2099; };
Object.assign(KL, { wystapienia, idCyklu, sprawaCykliczna, ZM_GEN, dataWystapienia, czyPotrzebneNastepne, rokOk });

// ---------- podział karteczki terminowej na kwadraty (bez DOM) ----------
// o: { CAP – wysokość kolumny w liniach, HDR – wysokość nagłówka kategorii, linie(x) – wysokość sprawy, far, idx(x) }
const kwG = g => g.kw || (g.kol === 'P' ? 'PG' : 'LG');
function potrzeba(arr, i, o) { let n = 0, g = null; for (let j = i; j < arr.length; j++) { if (arr[j].g !== g) { n += o.HDR; g = arr[j].g; } n += arr[j].x ? o.linie(arr[j].x) : 1; } return n; }
function napelnij(arr, i, cap, wymus, o) {
  const bloki = []; let u = 0, akt = null;
  while (i < arr.length) {
    const e = arr[i], koszt = (e.x ? o.linie(e.x) : 1) + (akt && akt.g === e.g ? 0 : o.HDR);
    if (u + koszt > cap && !(wymus && !bloki.length)) break;
    if (!akt || akt.g !== e.g) { akt = { g: e.g, items: [] }; bloki.push(akt); }
    if (e.x) akt.items.push(e.x); u += koszt; i++;
  }
  return [bloki, i];
}
function podziel(its, groups, o) {
  const pozycja = new Map(its.map((x, i) => [x.id, i])), idx = o.idx || (x => pozycja.get(x.id));
  const dk = x => x.due || (x.rem && x.rem.d) || '';
  its = its.slice().sort((a, b) => dk(a) < dk(b) ? -1 : dk(a) > dk(b) ? 1 : idx(a) - idx(b));
  const inne = groups.find(h => h.id === 'inne');
  const gOf = x => groups.find(h => h.id === x.grp) || inne;
  // S4.2: pusta stała kategoria nigdy nie tworzy karteczki 2/2 ani nie przesuwa kreski – układ liczy się tylko ze spraw;
  // nazwa pustej kategorii trafia na PIERWSZĄ karteczkę, i tylko gdy w kwadracie zostaje na nią miejsce.
  const grupy = kw => groups.filter(g => kwG(g) === kw);
  const lista = kw => grupy(kw).flatMap(g => its.filter(x => gOf(x) === g).map(x => ({ g, x })));
  const uzyte = bl => bl.reduce((u, b) => u + o.HDR + b.items.reduce((s2, x) => s2 + o.linie(x), 0), 0);
  const zPustymi = (kw, bloki, cap) => {
    if (o.far) return bloki;
    let u = uzyte(bloki); const wynik = [];
    for (const g of grupy(kw)) {
      const b = bloki.find(y => y.g === g);
      if (b) wynik.push(b);
      else if (g.stala && !its.some(x => gOf(x) === g) && u + o.HDR + 1 <= cap) { wynik.push({ g, items: [] }); u += o.HDR + 1; }
    }
    return wynik;
  };
  const CAP = o.CAP, H = CAP / 2, strony = {};
  for (const bok of ['L', 'P']) {
    const gora = lista(bok + 'G'), dol = lista(bok + 'D'), st = strony[bok] = []; let ti = 0, bi = 0;
    do {
      const T = potrzeba(gora, ti, o), B = potrzeba(dol, bi, o);
      // Kreska pozioma w połowie; przesuwa się tylko, gdy jeden kwadrat się nie mieści, a drugi ma miejsce.
      let sp = H; if (T > H && B < H) sp = Math.min(T, CAP - B); else if (B > H && T < H) sp = Math.max(T, CAP - B);
      let [tb, ti2] = napelnij(gora, ti, sp, false, o), [bb, bi2] = napelnij(dol, bi, CAP - sp, false, o);
      if (ti2 === ti && bi2 === bi) { if (ti < gora.length) [tb, ti2] = napelnij(gora, ti, sp, true, o); else if (bi < dol.length) [bb, bi2] = napelnij(dol, bi, CAP - sp, true, o); }
      if (!st.length) { tb = zPustymi(bok + 'G', tb, sp); bb = zPustymi(bok + 'D', bb, CAP - sp); }
      st.push({ sp, G: tb, D: bb }); ti = ti2; bi = bi2;
    } while (ti < gora.length || bi < dol.length);
  }
  const n = Math.max(strony.L.length, strony.P.length), pusta = { sp: H, G: [], D: [] };
  return Array.from({ length: n }, (_, i) => ({ part: i + 1, parts: n, kol: { L: strony.L[i] || pusta, P: strony.P[i] || pusta } }));
}
Object.assign(KL, { kwG, podziel });

// ---------- rekordy i scalanie ----------
// Plik sprawy.json: { format, items{id:rek}, groups, free, rules, arch, settings{zm,dev,order,far,skala}, gen{"reguła|data":1} }.
// Każdy rekord: id, zm (UTC z ms), dev, del (nagrobek: czas usunięcia albo null).
const FORMAT = 'hub-sprawy-1';
// S4: numer wersji formatu pliku (pole „wersja”). 1 = brak pola (S2 / S3), 2 = status spraw (wykonana / usunięta) zamiast kolekcji arch.
// Aplikacja, która widzi nowszą wersję niż zna, niczego nie wysyła („Zaktualizuj aplikację”).
const WERSJA = 2;
const KOLEKCJE = ['items', 'groups', 'free', 'rules', 'arch'];
const POLA_TECH = new Set(['zm', 'dev', 'del']);
const kopia = o => JSON.parse(JSON.stringify(o));
function kanon(v) {                       // porównanie treści: bez zm/dev/del, bez null / undefined / false
  if (Array.isArray(v)) return '[' + v.map(kanon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter(k => !POLA_TECH.has(k) && v[k] !== null && v[k] !== undefined && v[k] !== false).sort()
      .map(k => JSON.stringify(k) + ':' + kanon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
const znacznik = r => r ? (r.zm || '') + '|' + (r.dev || '') : '';
const nowszy = (a, b) => (a.zm || '') > (b.zm || '') || ((a.zm || '') === (b.zm || '') && (a.dev || '') > (b.dev || ''));
function pusty() { const s = { format: FORMAT, wersja: WERSJA, gen: {}, settings: null }; KOLEKCJE.forEach(k => s[k] = {}); return s; }
function opis(r) { return r ? (r.t || r.name || r.title || r.id) : ''; }
// Scalanie rekord po rekordzie: wygrywa nowszy zm, przy remisie porządek po dev; gen – suma.
// o.zmiany: Set „kolekcja/id” zmienionych lokalnie od ostatniej synchronizacji; o.bazowe: znaczniki z ostatnio pobranego pliku
// – rekord zmieniony po obu stronach trafia do listy konfliktów (wpis w dzienniku).
function scal(A, B, o = {}) {
  A = A || pusty(); B = B || pusty();
  const w = pusty(), konflikty = [];
  for (const kol of KOLEKCJE) {
    const a = A[kol] || {}, b = B[kol] || {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const ra = a[id], rb = b[id];
      const zw = !ra ? rb : !rb ? ra : nowszy(rb, ra) ? rb : ra;
      w[kol][id] = zw;
      const k = kol + '/' + id;
      if (ra && rb && o.zmiany && o.zmiany.has(k) && znacznik(ra) !== znacznik(rb) && znacznik(rb) !== (o.bazowe || {})[k] && kanon(ra) !== kanon(rb))
        konflikty.push({ kol, id, opis: opis(ra.del ? rb : ra), wygral: zw.dev, zm: zw.zm, usunieta: !!zw.del });
    }
  }
  const sa = A.settings, sb = B.settings;
  w.settings = !sa ? sb || null : !sb ? sa : nowszy(sb, sa) ? sb : sa;
  w.gen = Object.assign({}, A.gen || {}, B.gen || {});
  return { stan: w, konflikty };
}
// Nagrobki starsze niż 180 dni znikają z pliku.
function czysc(s, terazMs = KL.zegar().getTime(), dni = 180) {
  for (const kol of KOLEKCJE) for (const [id, r] of Object.entries(s[kol] || {})) if (r.del && terazMs - Date.parse(r.del) > dni * 864e5) delete s[kol][id];
  return s;
}
// Czy plik zdalny nie ma którejś z lokalnych zmian (po scaleniu lokalny ≥ zdalny).
function doWyslania(lok, zdal) {
  if (!zdal) return true;
  for (const kol of KOLEKCJE) for (const [id, r] of Object.entries(lok[kol] || {})) if (znacznik(r) !== znacznik((zdal[kol] || {})[id])) return true;
  if (znacznik(lok.settings) !== znacznik(zdal.settings)) return true;
  return Object.keys(lok.gen || {}).some(k => !(zdal.gen || {})[k]);
}
function znaczniki(s) { const m = {}; if (s) for (const kol of KOLEKCJE) for (const [id, r] of Object.entries(s[kol] || {})) m[kol + '/' + id] = znacznik(r); return m; }

// ---------- przyjęcie stanu zdalnego (repo GitHub albo lustro HUB AI) ----------
// Rekordy, których urządzenie nie zmieniało: stan startowy (dev start / start-hub) i wystąpienia cykliczne (dev gen).
const DEV_NIETKNIETE = new Set(['start', 'start-hub', 'gen']);
function bezWlasnychZmian(s) {
  if (!s) return true;
  for (const kol of KOLEKCJE) for (const r of Object.values(s[kol] || {})) if (!DEV_NIETKNIETE.has(r.dev)) return false;
  return !s.settings || DEV_NIETKNIETE.has(s.settings.dev);
}
// Urządzenie bez własnych zmian przejmuje stan zdalny (nie scala): rekord startowy usunięty w repo dawniej niż 180 dni
// (nagrobek już wyczyszczony) nie wraca, a znaczniki gen z repo nie pozwalają odtworzyć zarchiwizowanych wystąpień.
// Zostają tylko lokalne nadpisania HUB AI (start-hub – słowa rozpoznające klientów) dla rekordów obecnych w repo, gdy nowsze.
function przejmij(lok, zdal) {
  const w = kopia(zdal);
  for (const kol of KOLEKCJE) for (const [id, r] of Object.entries((lok && lok[kol]) || {}))
    if (r.dev === 'start-hub' && w[kol] && w[kol][id] && nowszy(r, w[kol][id])) w[kol][id] = kopia(r);
  if (lok && lok.settings && lok.settings.dev === 'start-hub' && w.settings && nowszy(lok.settings, w.settings)) w.settings = kopia(lok.settings);
  return w;
}
// Urządzenie z własnymi zmianami scala, ale bez wskrzeszania: pomija nietknięte rekordy startowe, których nie ma w stanie
// zdalnym, i wystąpienia cykliczne (dev gen), których znacznik gen jest w stanie zdalnym, a rekordu już nie ma.
function bezWskrzeszen(lok, zdal) {
  const w = kopia(lok), g = zdal.gen || {};
  for (const kol of KOLEKCJE) for (const [id, r] of Object.entries(w[kol] || {})) {
    if ((zdal[kol] || {})[id]) continue;
    if (r.dev === 'start' || r.dev === 'start-hub' || (r.dev === 'gen' && r.cyk && g[r.cyk + '|' + r.due])) delete w[kol][id];
  }
  return w;
}
// Jedno wejście: { stan, konflikty, przejete }. o – jak w scal (zmiany, bazowe – do wpisów o konfliktach).
function przyjmijStan(lok, zdal, o = {}) {
  if (zdal && (zdal.wersja || 1) < WERSJA) { zdal = kopia(zdal); KL.migrujS4(zdal); }   // stary format zdalny: ta sama deterministyczna migracja
  // brak stanu zdalnego albo stan zupełnie pusty (np. puste lustro) – nic do przejęcia, lokalny bez zmian
  if (!zdal || (!zdal.settings && KOLEKCJE.every(k => !Object.keys(zdal[k] || {}).length))) return { stan: lok, konflikty: [], przejete: false };
  if (bezWlasnychZmian(lok)) return { stan: przejmij(lok, zdal), konflikty: [], przejete: true };
  return Object.assign(scal(bezWskrzeszen(lok, zdal), zdal, o), { przejete: false });
}
const nowszaWersja = s => !!(s && typeof s.wersja === 'number' && s.wersja > WERSJA);
Object.assign(KL, { FORMAT, WERSJA, nowszaWersja, KOLEKCJE, kanon, znacznik, nowszy, pusty, scal, czysc, doWyslania, znaczniki, kopia,
  bezWlasnychZmian, przejmij, bezWskrzeszen, przyjmijStan });

// Kolejność (ord): zachowuje najdłuższy rosnący podciąg, reszcie nadaje wartości pośrednie – zmienia się minimum rekordów.
function nadajOrd(arr) {
  const n = arr.length, kand = [];
  for (let i = 0; i < n; i++) if (typeof arr[i].ord === 'number' && isFinite(arr[i].ord)) kand.push(i);
  const ogon = [], poprz = new Array(n).fill(-1), ogonIdx = [];
  for (const i of kand) {
    const v = arr[i].ord; let lo = 0, hi = ogon.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ogon[m] < v) lo = m + 1; else hi = m; }
    ogon[lo] = v; ogonIdx[lo] = i; poprz[i] = lo > 0 ? ogonIdx[lo - 1] : -1;
  }
  const zost = new Set(); let j = ogon.length ? ogonIdx[ogon.length - 1] : -1;
  while (j >= 0) { zost.add(j); j = poprz[j]; }
  let i = 0;
  while (i < n) {
    if (zost.has(i)) { i++; continue; }
    let k = i; while (k < n && !zost.has(k)) k++;
    const lo = i > 0 ? arr[i - 1].ord : null, hi = k < n ? arr[k].ord : null, ile = k - i;
    for (let m = 0; m < ile; m++) arr[i + m].ord = lo === null && hi === null ? m + 1 : hi === null ? Math.floor(lo) + m + 1 : lo === null ? hi - (ile - m) : lo + (hi - lo) * (m + 1) / (ile + 1);
    i = k;
  }
  return arr;
}
// Stan w pamięci (tablice jak w prototypie) ← rekordy.
function doPamieci(s) {
  const zyw = kol => Object.values(s[kol] || {}).filter(r => !r.del).map(kopia).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0) || (a.id < b.id ? -1 : 1));
  const st = s.settings || {};
  const wszystkie = zyw('items');
  // S4: sprawy ze statusem (wykonana / usunięta) to archiwum – osobna tablica w pamięci, rekordy zostają w kolekcji items.
  const S = { items: wszystkie.filter(x => !x.status), groups: zyw('groups'), free: zyw('free'), rules: zyw('rules'), arch: wszystkie.filter(x => x.status),
    gen: Object.assign({}, s.gen || {}), far: st.far || 0, skala: st.skala || null, auto: {} };
  S.arch.sort((a, b) => (a.status_od < b.status_od ? 1 : a.status_od > b.status_od ? -1 : 0));
  const wolne = S.free.map(c => c.id), order = (st.order || []).filter(k => SYS.includes(k) || wolne.includes(k));
  SYS.forEach(k => { if (!order.includes(k)) order.push(k); });
  wolne.forEach(k => { if (!order.includes(k)) order.push(k); });
  S.order = order;
  return S;
}
// Rekordy ← stan w pamięci: rekordy o zmienionej treści dostają zm = teraz i dev tego urządzenia, usunięte – nagrobek.
function zPamieci(S, s, dev, teraz = KL.zegar().toISOString()) {
  const w = pusty(), zmiany = [], auto = S.auto || {};
  s = s || pusty();
  w.gen = Object.assign({}, s.gen || {}, S.gen || {});
  for (const kol of KOLEKCJE) {
    // items = sprawy aktywne + archiwum (status); kolekcja arch (S2 / S3) nie ma już żywych rekordów – migracja przenosi je do items.
    if (kol === 'items') nadajOrd(S.items);                 // ord tylko aktywnych – rekordy archiwum nie zmieniają się przy porządkowaniu
    const arr = kol === 'arch' ? [] : kol === 'items' ? S.items.concat(S.arch || []) : (S[kol] || []), poprz = s[kol] || {}, zywe = new Set();
    for (const r of arr) {
      zywe.add(r.id);
      const p = poprz[r.id];
      if (p && !p.del && kanon(p) === kanon(r)) { w[kol][r.id] = p; continue; }
      const rek = kopia(r); delete rek.del;
      const a = kol === 'items' ? auto[r.id] : null;
      if (a && !a.del) { rek.zm = a.zm; rek.dev = a.dev; }   // krok automatu: zm = poprzednie + 1 ms, dev bez zmian (deterministycznie)
      else if (!(!p && rek.dev === 'gen' && rek.zm)) { rek.zm = teraz; rek.dev = dev; }
      rek.del = null;
      w[kol][r.id] = rek; r.zm = rek.zm; r.dev = rek.dev;
      zmiany.push(kol + '/' + r.id);
    }
    for (const [id, p] of Object.entries(poprz)) {
      if (zywe.has(id)) continue;
      if (p.del) { w[kol][id] = p; continue; }
      const a = kol === 'items' ? auto[id] : null;
      w[kol][id] = a && a.del ? { id, zm: a.zm, dev: a.dev, del: a.del } : { id, zm: teraz, dev, del: teraz };
      zmiany.push(kol + '/' + id);
    }
  }
  const ust = { order: S.order || [], far: S.far || 0, skala: S.skala || null };
  if (!s.settings || kanon(s.settings) !== kanon(ust)) { w.settings = Object.assign(ust, { zm: teraz, dev, del: null }); zmiany.push('settings'); }
  else w.settings = s.settings;
  S.auto = {};
  return { stan: w, zmiany };
}
Object.assign(KL, { nadajOrd, doPamieci, zPamieci });


// ---------- S4: archiwum (status spraw), automat, migracja, nazwy ----------
// Sprawa ma status: brak = aktywna, „wykonana” albo „usunieta”, z datą zmiany statusu (status_od, RRRR-MM-DD).
// bylo_wykonane – sprawa przeszła z Wykonanych do Usuniętych po 90 dniach. Dni kalendarzowe.
const DNI_WYKONANE = 90, DNI_USUNIETE = 30;
const plusMs = (zm, n) => new Date((Date.parse(zm) || Date.parse('2026-12-14T00:00:00.000Z')) + n).toISOString();
// Automat: deterministyczny – nie używa czasu bieżącego poza dzisiejszą datą; każdy krok to zm + 1 ms rekordu, dev bez zmian, więc dwa urządzenia
// liczą ten sam wynik, a ręczne przywrócenie (zm = teraz) na innym urządzeniu wygrywa. S.auto[id] = { zm, dev[, del] } zapamiętuje stemple kroków.
// Kolejne kroki wykonują się po kolei (także kilka naraz po długiej przerwie). Zwraca liczbę zmian.
function automat(S, dz = dzis()) {
  S.auto = S.auto || {};
  let n = 0;
  const krok = (x, pola) => { Object.assign(x, pola); x.zm = plusMs(x.zm, 1); S.auto[x.id] = { zm: x.zm, dev: x.dev }; n++; };
  const zost = [];
  for (const x of S.items) {                              // odhaczona kratką do końca dnia, następnego dnia w Wykonanych
    if (x.done && x.doneAt && x.doneAt < dz) { krok(x, { status: 'wykonana', status_od: x.doneAt }); S.arch.unshift(x); } else zost.push(x);
  }
  S.items = zost;
  const arch = [];
  for (const x of S.arch) {
    let zywa = true;
    while (zywa) {
      const dni = x.status_od ? roznica(dz, x.status_od) : 0;
      if (x.status === 'wykonana' && dni >= DNI_WYKONANE) krok(x, { status: 'usunieta', bylo_wykonane: true, status_od: plus(x.status_od, DNI_WYKONANE) });
      else if (x.status === 'usunieta' && dni >= DNI_USUNIETE) {   // usunięcie definitywne: nagrobek bez treści, 180 dni jak dotąd
        S.auto[x.id] = { zm: plusMs(x.zm, 1), dev: x.dev, del: plus(x.status_od, DNI_USUNIETE) + 'T00:00:00.000Z' }; n++; zywa = false;
      } else break;
    }
    if (zywa) arch.push(x);
  }
  S.arch = arch;
  return n;
}
// Dni do następnego kroku: wykonane – do przejścia w Usunięte, usunięte – do zniknięcia.
const dniDoKroku = (x, dz = dzis()) => (x.status === 'wykonana' ? DNI_WYKONANE : DNI_USUNIETE) - roznica(dz, x.status_od);
// Przywrócenie z archiwum: ta sama treść, termin, kategoria, karteczka i pole. Termin minął – zostaje w przeszłości (NA DZIŚ, na czerwono);
// brak kategorii – INNE; brak mojej karteczki – BIEŻĄCE (albo pierwsza własna); nie jest odhaczona.
function przywroc(x, S) {
  delete x.status; delete x.status_od; delete x.bylo_wykonane;
  x.done = false; x.doneAt = null; x.wr = false;
  if (x.grp && !S.groups.some(g => g.id === x.grp)) x.grp = 'inne';
  if (!x.grp) x.grp = 'inne';
  if (x.card && !S.free.some(c => c.id === x.card)) {
    const c = S.free.find(c => c.id === 'bz') || S.free[0];
    if (c && !x.due && !x.rem) { x.card = c.id; x.cell = 0; } else x.card = null;
  }
  if (x.card) { const c = S.free.find(c => c.id === x.card); if (c && (x.cell || 0) >= c.labels.length) x.cell = c.labels.length - 1; }
  if (!x.due && !x.rem && !x.card) x.due = dzis();
  return x;
}
// Migracja jednorazowa na poziomie rekordów (powtórzenie nic nie zmienia): wpisy kolekcji arch → sprawy ze statusem „wykonana”
// (data = data archiwizacji, brak – data migracji), stary rekord arch dostaje nagrobek. Stemple deterministyczne (zm starego rekordu + 1 ms).
function migrujS4(stan, dz = dzis()) {
  let n = 0;
  stan.items = stan.items || {}; stan.arch = stan.arch || {};
  for (const [id, r] of Object.entries(stan.arch)) {
    if (r.del) continue;
    const zm = plusMs(r.zm, 1);
    if (!stan.items[id]) {
      const x = kopia(r);
      ['zam', 'gname', 'zm', 'dev', 'del'].forEach(k => delete x[k]);
      Object.assign(x, { done: false, doneAt: null, status: 'wykonana', status_od: String(r.zam || r.doneAt || dz).slice(0, 10), zm, dev: r.dev, del: null });
      stan.items[id] = x;
    }
    stan.arch[id] = { id, zm, dev: r.dev, del: zm };
    n++;
  }
  stan.wersja = WERSJA;
  return n;
}
// Nazwa sprawy: tekst przed pierwszym „ - ” (także „ – ”, „ — ”) – pogrubiony; reszta zwykła. Zwraca { nazwa, reszta } albo null.
const R_MYSLNIK = /\s[-–—]\s/;
function czesciNazwy(t) {
  t = String(t || ''); const m = R_MYSLNIK.exec(t);
  return m && m.index > 0 ? { nazwa: t.slice(0, m.index), reszta: t.slice(m.index) } : null;
}
// Słowo rozpoznające ze wpisu: tekst przed myślnikiem albo pierwsze słowo (jak w grupaZ). zapisNazwa – wpis w formie „NAZWA - treść”.
function slowoZ(t) {
  t = String(t || '').trim(); const c = czesciNazwy(t);
  return { slowo: (c ? c.nazwa : t.split(/[\s,–—-]/)[0] || '').trim(), zapisNazwa: !!c };
}
// Zapamiętanie nazwy w kategorii; słowa przypisanego już do innej kategorii (nazwa albo słowo) nie przenosi. Zwraca true, gdy dopisano.
function zapamietajSlowo(groups, slowo, gid) {
  const k = norm(slowo); if (!k) return false;
  if (groups.some(g => norm(g.name) === k || (g.aliases || []).some(a => norm(a) === k))) return false;
  const g = groups.find(g => g.id === gid); if (!g || g.id === 'inne') return false;
  g.aliases = (g.aliases || []).concat(slowo.trim());
  return true;
}
Object.assign(KL, { DNI_WYKONANE, DNI_USUNIETE, plusMs, automat, dniDoKroku, przywroc, migrujS4, czesciNazwy, slowoZ, zapamietajSlowo });

// ---------- stan startowy ----------
// Bez nazw klientów (plik aplikacji jest publiczny). Słowa rozpoznające klientów dokłada HUB AI z sprawy_config.json
// (rekordy z późniejszym zm). Stałe id i zm – stan startowy z dwóch urządzeń scala się bez duplikatów.
const ZM_START = '2026-12-14T00:00:00.000Z';
const KOLORY = ['#fff176', '#ffd180', '#ccff90', '#f8bbd0', '#b3e5fc'];
function stanStartowy() {
  const s = pusty(), m = { zm: ZM_START, dev: 'start', del: null };
  const G = (id, name, aliases, kw, stala, ord) => s.groups[id] = Object.assign({ id, name, aliases, kw, stala, ord }, m);
  G('kl', 'KLIENCI', [], 'LG', true, 1);
  G('pc', 'PROCASE DPIE', ['DPIE', 'ProCase', 'Raporty', 'Marketing'], 'LG', false, 2);
  G('ka', 'KANCELARIA SKA', ['Kancelaria'], 'LG', false, 3);
  G('pr', 'PRYWATNE', ['Remont', 'Obligacje', 'IKZE', 'Garaż'], 'PG', true, 4);
  G('mf', 'MOREFLOW', ['Moreflow'], 'PG', false, 5);
  G('in', 'INVITE/INSERVIS', ['Invite', 'Inservis'], 'PD', true, 6);
  G('inne', 'INNE', [], 'LD', true, 7);
  s.free.bz = Object.assign({ id: 'bz', title: 'BIEŻĄCE', color: KOLORY[0], cols: 2, rows: 2, labels: ['', '', '', ''], ord: 1 }, m);
  s.free.pm = Object.assign({ id: 'pm', title: 'PAMIĘTAĆ', color: KOLORY[2], cols: 2, rows: 1, labels: ['TELEFONY', 'POMYSŁY'], ord: 2 }, m);
  s.rules.fv = Object.assign({ id: 'fv', t: 'WYSTAWIENIE FV KANCELARIA AREK', grp: 'ka', start: '2026-12-28', co: 'M', ost: false, wolne: 'wczesniej', on: true, utw: '2026-12-14', ord: 1 }, m);
  s.settings = Object.assign({ order: [...SYS, 'bz', 'pm'], far: 0, skala: null }, m);
  return s;
}
Object.assign(KL, { ZM_START, KOLORY, stanStartowy });

root.KL = KL;
if (typeof module === 'object' && module.exports) module.exports = KL;
})(typeof self !== 'undefined' ? self : this);
