/* SPRAWY – karteczki (S2, 14.12.2026): interfejs tablicy. Wygląd i działanie wg docs/PROTOTYP_karteczki.html
   (zaakceptowany 14.12.2026). Logika bez DOM – logika.js (KL), dane i synchronizacja – synchronizacja.js (SY).
   W pamięci stan jak w prototypie (tablice items, groups, free, rules, arch); każda zmiana jest stemplowana
   (zm, dev) przez KL.zPamieci i trafia do IndexedDB oraz do kolejki synchronizacji. */
(async function () {
'use strict';
const KL = self.KL, SY = self.SY;
const K = 3.6, CH = 19;
let CAP = 26, HDR = 1.6, MIAR = new Map();
const KOL = KL.KOLORY;
const MIES = ['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'];
const DTYG = ['niedziela','poniedziałek','wtorek','środa','czwartek','piątek','sobota'];
const W = KL.W, SYS = KL.SYS;
const $ = id => document.getElementById(id);
const board = $('board'), menu = $('menu'), im = $('imenu');   // im = okno sprawy (S4)
let S, stan, undo = [], tSave, dragId = null, mCard = null, delArm = false, widok = 'T';
const MIN_DRUK = 6.5 / 7 * 100;       // wydruk: dopasowanie do linijki nie schodzi poniżej 6,5 pt (przy 7 pt)
let FIT = new Map();                 // S4: dopasowanie długiej sprawy do linijki (id → % rozmiaru), liczone w pomiarze
let archTab = 'w', archQ = '', szukF = '';
let sel = new Set(), kMies = null, kDzien = null, edRule = null, lp = null, pend = false, mm = K, zdalneCzekaja = false;
const waski = () => innerWidth <= 700;

const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = KL.norm;

// ---------- daty ----------
const { pad, iso, dt, plus, roznica } = KL;
const dzis = () => KL.dzis();
const fmt = s => KL.fmt(s, dzis());
const wolny = KL.wolny, przesun = KL.przesun;
const termin = (k, base = dzis()) => KL.termin(k, base);
const okno = x => KL.okno(x, dzis());
const zakres = k => KL.zakres(k, dzis());
const parsuj = x => KL.parsuj(x, S.groups, dzis());
const grupaZ = t => KL.grupaZ(t, S.groups);
const ukryta = x => KL.ukryta(x, dzis());
const wystapienia = KL.wystapienia;
function opisCyklu(r) {
  const d = dt(r.start), dz = r.ost ? 'ostatni dzień miesiąca' : d.getDate() + '. dnia';
  return ({T: 'co tydzień, ' + DTYG[d.getDay()], '2T': 'co 2 tygodnie, ' + DTYG[d.getDay()], M: 'co miesiąc, ' + dz, Q: 'co kwartał, ' + dz, H: 'co pół roku, ' + dz, Y: 'co rok, ' + d.getDate() + '.' + pad(d.getMonth() + 1)})[r.co];
}

// ---------- dane ----------
const grupa = id => S.groups.find(g => g.id === id) || S.groups.find(g => g.id === 'inne') || { id: 'inne', name: 'INNE', aliases: [] };
// Zapis: 250 ms po zmianie stan w pamięci → rekordy (zm, dev) → IndexedDB → wysyłka po 2 s.
function utrwal() {
  clearTimeout(tSave); tSave = null;
  const w = KL.zPamieci(S, stan, SY.dev());
  stan = w.stan;
  if (w.zmiany.length) SY.zmieniono(stan, w.zmiany);
}
function save() { clearTimeout(tSave); tSave = setTimeout(utrwal, 250); }
function snap() { undo.push(JSON.stringify(S)); if (undo.length > 80) undo.shift(); }
function cofnij() { if (!undo.length) return; S = JSON.parse(undo.pop()); zamknij(); render(); utrwal(); }
const item = id => S.items.find(x => x.id === id);
const wolna = id => S.free.find(c => c.id === id);
// toast(tekst) – 3,4 s; toast(tekst, { etykieta, f }) – pasek na dole przez 10 s z przyciskiem (np. „Przywróć”)
function toast(t, akcja) {
  const e = $('toast'); clearTimeout(e._t);
  e.textContent = t; e._f = akcja ? akcja.f : null;
  if (akcja) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.textContent = akcja.etykieta; b.onclick = () => { const f = e._f; e.style.display = 'none'; e._f = null; if (f) f(); }; e.appendChild(b); }
  e.style.display = 'flex'; e._t = setTimeout(() => e.style.display = 'none', akcja ? 10000 : 3400);
}
const pierwszaWolna = () => S.order.map(wolna).find(Boolean) || S.free[0];

// Zmiany z innego urządzenia: stan zastąpiony scalonym, przeliczenie dnia, odświeżenie (po zakończeniu edycji).
function zastosujZdalne(nowy) {
  if (tSave) utrwal();
  stan = nowy; S = KL.doPamieci(stan); undo = [];
  tick(); utrwal(); SY.zapiszStan(stan);
  const a = document.activeElement;
  if (a && (a.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(a.tagName)) && !a.closest('.pop')) { zdalneCzekaja = true; pend = true; liczniki(); }
  else if (document.querySelector('.pop[style*="block"]')) { zdalneCzekaja = true; liczniki(); }
  else render();
}

// Wystąpienie zadania cyklicznego: deterministyczne id c_<reguła>_<data>, bez duplikatów między urządzeniami.
function istnieje(id) { return !!(stan.items[id] || stan.arch[id] || S.items.some(x => x.id === id) || S.arch.some(x => x.id === id)); }
function generuj(r, o) {
  S.gen[r.id + '|' + o] = 1;
  const x = KL.sprawaCykliczna(r, o);
  if (istnieje(x.id)) return false;
  const j = S.items.findIndex(y => typeof y.ord === 'number' && y.ord > x.ord);
  if (j < 0) S.items.push(x); else S.items.splice(j, 0, x);
  return true;
}
// Codzienne przeliczenie: powroty przypomnień, automat archiwum (S4 – KL.automat), zadania cykliczne.
function tick() {
  if (tSave) utrwal();                  // własne zmiany dostają stempel przed krokami automatu (automat: zm + 1 ms)
  const t = dzis(); let n = 0;
  for (const x of S.items) if (x.rem && x.rem.d <= t) { x.due = termin(x.rem.w || 'D', x.rem.d); x.rem = null; x.card = null; x.wr = true; n++; }
  n += KL.automat(S, t);
  for (const r of S.rules) {
    if (!r.on) continue;
    const occ = wystapienia(r, r.utw, plus(t, 800));
    for (const o of occ) { if (o > t) break; if (!S.gen[r.id + '|' + o]) { S.gen[r.id + '|' + o] = 1; if (generuj(r, o)) n++; } }
    if (KL.czyPotrzebneNastepne(S.items, r.id, t)) { const o = occ.find(o => o > t && !S.gen[r.id + '|' + o]); if (o && generuj(r, o)) n++; }
  }
  if (n) save();
  return n;
}

// ---------- budowa karteczek ----------
const linie = x => !x ? 1 : MIAR.get(x.id) ?? Math.max(1, Math.ceil((x.t.length + 2) / CH));
// Pomiar w DOM: wysokość kolumny (CAP), nagłówka kategorii (HDR) i każdej sprawy w liniach – nic nie może być ucięte.
// o: { w, h, mm } – rozmiar karteczki w px i skala (S3: karteczka z siatki albo wzorzec wydruku 75 × 125); bez o – jak na telefonie.
// S4: kolejność pomiarów – (1) czcionka załadowana (start), (2) dopasowanie długich spraw do linijki (FIT), (3) wysokość spraw, kreska pozioma, karteczki 2/2.
function dopasujEl(t, minProc = 0) {
  t.style.fontSize = '';
  const w = t.clientWidth; if (!w) return null;
  const ws = t.style.whiteSpace; t.style.whiteSpace = 'nowrap';
  const q = document.createRange(); q.selectNodeContents(t);
  const m = q.getBoundingClientRect().width; t.style.whiteSpace = ws;
  // za długa o najwyżej 12%: proporcjonalnie mniejsze litery, jeden wiersz; dłuższa łamie się w normalnym rozmiarze
  if (m > w && m <= w * 1.12) { const p = Math.floor(w / m * .99 * 1000) / 10; if (p < minProc) return null; t.style.fontSize = p + '%'; return p; }
  return null;
}
function pomiar(o = {}) {
  const mmP = o.mm || mm;
  const m = document.createElement('div'); m.style.cssText = 'position:absolute;visibility:hidden;left:-99999px;top:0';
  m.style.setProperty('--mm', mmP + 'px');
  if (o.druk) m.style.setProperty('--fs', 'var(--fs-druk)');             // wydruk: stały rozmiar (7 pt), nie od okna
  const rozm = o.w ? ` style="width:${o.w}px;height:${o.h}px"` : '';
  m.innerHTML = `<div class="card sys"${rozm}><div class="grip"><div class="title">X</div><span class="rng">X</span></div><div class="body"><div class="kol"></div><div class="kol" style="grid-template-rows:1fr 0fr"><div class="kw"><div class="gb"><div class="gh">X</div><ul>${S.items.map(x => liHTML(x, true)).join('')}</ul></div></div><div class="kw"></div></div></div></div>`;
  board.appendChild(m);
  FIT = new Map();
  m.querySelectorAll('li').forEach(li => { const p = dopasujEl(li.querySelector('.t'), o.druk ? MIN_DRUK : 0); if (p) FIT.set(li.dataset.i, p); });
  const unit = 2.9 * 1.32 * mmP, kol = m.querySelectorAll('.kol')[1];
  CAP = Math.floor(kol.clientHeight / unit) - 1.2;
  // nagłówek kategorii + większy odstęp przed kolejną kategorią (.gb + .gb)
  HDR = (m.querySelector('.gh').getBoundingClientRect().height + 2.4 * mmP) / unit + .15;
  MIAR = new Map([...m.querySelectorAll('li')].map(li => [li.dataset.i, Math.max(1, li.getBoundingClientRect().height / unit)]));
  m.remove();
}
const KW = { LG: 'Kwadrat 1 (lewy górny)', LD: 'Kwadrat 2 (lewy dolny)', PG: 'Kwadrat 3 (prawy górny)', PD: 'Kwadrat 4 (prawy dolny)' };
const kwG = KL.kwG;
function karteczkiTerm(key, its, name, rng, far) {
  const idx = new Map(S.items.map((x, i) => [x.id, i]));
  const lic = far ? 0 : its.filter(x => !x.done).length;       // liczba nieodhaczonych spraw (na pierwszej części; 0 = bez znaczka)
  return KL.podziel(its, S.groups, { CAP, HDR, linie, far, idx: x => idx.get(x.id) })
    .map(p => ({ kind: 'sys', key, name, rng, far, part: p.part, parts: p.parts, kol: p.kol, lic: p.part === 1 ? lic : 0 }));
}
function karteczki() {
  const out = [], widoczne = S.items.filter(x => !ukryta(x));
  for (const key of S.order) {
    if (W[key]) out.push(...karteczkiTerm(key, widoczne.filter(x => okno(x) === key), W[key].n, zakres(key)));
    else { const c = wolna(key); if (c) out.push({ kind: 'free', c }); }
  }
  if (S.far) {
    const y0 = dt(dzis()).getFullYear(), yMax = S.far === 99 ? 9999 : y0 + S.far;
    const dal = S.items.filter(x => (x.due && okno(x) === 'F') || ukryta(x));
    const lata = [...new Set(dal.map(x => +(x.due || x.rem.d).slice(0, 4)))].filter(y => y <= yMax).sort();
    for (const y of lata) out.push(...karteczkiTerm('F' + y, dal.filter(x => +(x.due || x.rem.d).slice(0, 4) === y), 'DALSZE ' + y, '', true));
  }
  return out;
}
function badge(x) {
  if (x.rem) return `<span class="bd rem" title="Przypomnienie: pokaże się ${fmt(x.rem.d)} jako ${W[x.rem.w].n}">↺ ${fmt(x.rem.d)}</span>`;
  if (!x.due) return '';
  const r = roznica(x.due, dzis());
  return `<span class="bd ${!x.done && r < 0 ? 'po' : ''}" title="Termin wykonania ${fmt(x.due)}">${r === 0 ? 'dziś' : r === 1 ? 'jutro' : fmt(x.due)}</span>`;
}
// S4: nazwa przed „ - ” (także „ – ”) pogrubiona, reszta zwykła; wyróżnienie (x.b / „!”) = pomarańczowy zakreślacz; fit = dopasowanie do linijki.
const trescHTML = x => { const c = KL.czesciNazwy(x.t); return c ? `<strong>${esc(c.nazwa)}</strong>${esc(c.reszta)}` : esc(x.t); };
const liHTML = (x, bezFit) => `<li data-i="${x.id}" title="${x.due ? 'Termin: ' + fmt(x.due) : x.rem ? 'Przypomnienie: ' + fmt(x.rem.d) : ''}" class="${x.done ? 'done' : ''} ${x.wr ? 'wr' : ''} ${!x.done && x.due && x.due < dzis() ? 'po' : ''} ${sel.has(x.id) ? 'sel' : ''}"><span class="h" draggable="true" title="Przeciągnij">⋮⋮</span><span class="t ${x.b || x.t.includes('!') ? 'pilne' : ''}" contenteditable="true" spellcheck="false"${bezFit !== true && FIT.has(x.id) ? ` style="font-size:${FIT.get(x.id)}%"` : ''}>${trescHTML(x)}</span>${x.cyk ? '<span class="cy" title="Z zadania cyklicznego">↻</span>' : ''}${badge(x)}</li>`;
function kartaHTML(v) {
  if (v.kind === 'sys') return `<div class="card sys k-${v.key} ${v.key === 'D' ? 'dzis' : ''} ${v.far ? 'far' : ''}" data-c="${v.key}" data-p="${v.part}" data-kid="${v.key}:${v.part}" style="--c:${v.far ? '#dfe9f5' : KOL[0]}">
    <div class="grip" title="Przeciągnij, żeby zmienić kolejność. Dwuklik: powiększ."><div class="title">${esc(v.name)}${v.parts > 1 ? ` <small>${v.part}/${v.parts}</small>` : ''}</div>${v.lic ? `<em class="lic" title="Liczba nieodhaczonych spraw">${v.lic}</em>` : ''}<span class="rng">${v.rng}</span></div>
    <div class="body">${['L', 'P'].map(k => { const st = v.kol[k]; const blok = b => `<div class="gb" data-g="${b.g.id}"><div class="gh ${b.items.length ? '' : 'nul'}">${esc(b.g.name)}</div><ul data-g="${b.g.id}">${b.items.map(x => liHTML(x)).join('')}</ul></div>`; return `<div class="kol" style="grid-template-rows:${st.sp}fr ${CAP - st.sp}fr"><div class="kw" data-kw="${k}G">${st.G.map(blok).join('')}</div><div class="kw" data-kw="${k}D">${st.D.map(blok).join('')}</div></div>`; }).join('')}</div></div>`;
  const c = v.c, wid = S.items.filter(x => x.card === c.id && !x.due && !ukryta(x));
  return `<div class="card free" data-c="${c.id}" data-kid="${c.id}" style="--c:${c.color}">
    <div class="grip" title="Przeciągnij, żeby zmienić kolejność. Dwuklik: powiększ."><div class="title" contenteditable="true" spellcheck="false">${esc(c.title)}</div><button class="mb" aria-label="Opcje karteczki">⋯</button></div>
    <div class="grid" style="--cols:${c.cols};--rows:${c.rows}">${c.labels.map((l, k) => `<div class="cell ${k % c.cols ? 'cl' : ''} ${k >= c.cols ? 'cr' : ''}" data-k="${k}"><div class="lab" contenteditable="true" spellcheck="false">${esc(l)}</div><ul>${wid.filter(x => (x.cell || 0) === k || (k === c.labels.length - 1 && (x.cell || 0) >= c.labels.length)).map(x => liHTML(x)).join('')}</ul></div>`).join('')}</div></div>`;
}
function liczniki() {
  const np = S.items.filter(ukryta).length, nd = S.items.filter(x => !ukryta(x) && okno(x) === 'F').length;
  $('cPrz').textContent = 'Przypomnienia: ' + np; $('cPrz').hidden = !np;     // S4: widoczne tylko, gdy N > 0
  $('cDal').textContent = 'Dalsze: ' + nd; $('cDal').hidden = !nd;
}
// ---------- układ tablicy (S3) ----------
// Szeroki ekran: stała siatka 5 × 2, dziesiąte miejsce = stos, gdy karteczek > 10. Kolejność karteczek zapamiętana na urządzeniu
// (localStorage, nie synchronizowana). Telefon: karteczki jedna pod drugą jak dotąd.
const UKL = 'sprawy-uklad-v1', OD = 10, MIEJSC = 10;
let ukl = { kol: [] }, pelna = [], stosKarty = [], bylWaski = waski();
try { const x = JSON.parse(localStorage.getItem(UKL)); if (x && Array.isArray(x.kol)) ukl = x; } catch (er) {}
function zapiszUkl(kol) { ukl = { kol }; try { localStorage.setItem(UKL, JSON.stringify(ukl)); } catch (er) {} }
const jestD = v => v.kind === 'sys' && v.key === 'D';
const idK = v => v.kind === 'sys' ? v.key + ':' + v.part : v.c.id;
// Kolejność wg zapamiętanego układu; nowe karteczki (np. część 2/2) wchodzą za swoim poprzednikiem z naturalnej kolejności.
function uloz(lista) {
  const poId = new Map(lista.map(v => [idK(v), v]));
  const out = (ukl.kol || []).filter(id => poId.has(id)), ma = new Set(out);
  lista.forEach((v, i) => {
    const id = idK(v); if (ma.has(id)) return;
    let p = -1; for (let j = i - 1; j >= 0 && p < 0; j--) p = out.indexOf(idK(lista[j]));
    out.splice(p + 1, 0, id); ma.add(id);
  });
  return out.map(id => poId.get(id));
}
// Plansza = pierwsze 10 miejsc; gdy karteczek jest więcej – 9 na tablicy i stos. NA DZIŚ nigdy nie trafia na stos.
function rozdziel(u) {
  if (u.length <= MIEJSC) return { plansza: u, stos: [] };
  const pl = u.slice(0, MIEJSC - 1), st = u.slice(MIEJSC - 1);
  for (const v of st.filter(jestD)) {
    let j = -1; pl.forEach((x, i) => { if (!jestD(x)) j = i; });
    if (j < 0) break;
    const x = pl[j]; pl[j] = v; st[st.indexOf(v)] = x;
  }
  return { plansza: pl, stos: st };
}
function zamienKarty(a, b) {
  const ids = pelna.map(idK), i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0 || i === j) return false;
  const naStosie = k => pelna.length > MIEJSC && k >= MIEJSC - 1;
  if ((jestD(pelna[i]) && naStosie(j)) || (jestD(pelna[j]) && naStosie(i))) { toast('NA DZIŚ zostaje na tablicy.'); return false; }
  [ids[i], ids[j]] = [ids[j], ids[i]]; zapiszUkl(ids); return true;
}
// Wyciągnięcie karteczki ze stosu na tablicę: zamiana z ostatnią karteczką tablicy inną niż NA DZIŚ.
function wyciagnij(id) {
  const k = pelna.map(idK).indexOf(id); if (k < MIEJSC - 1 || pelna.length <= MIEJSC) return true;
  let j = -1; pelna.slice(0, MIEJSC - 1).forEach((v, i) => { if (!jestD(v)) j = i; });
  return j >= 0 && zamienKarty(id, idK(pelna[j]));
}
function geom() {
  const m = $('vT'); if (!m.clientWidth || !m.clientHeight) return null;
  return { w: (m.clientWidth - 6 * OD) / 5, h: (m.clientHeight - 3 * OD) / 2 };
}
const ileSpraw = v => v.kind === 'sys' ? ['L', 'P'].reduce((n, k) => n + ['G', 'D'].reduce((m, q) => m + v.kol[k][q].reduce((a, b) => a + b.items.length, 0), 0), 0) : S.items.filter(x => x.card === v.c.id && !x.due && !ukryta(x)).length;
const nazwaK = v => v.kind === 'sys' ? v.name + (v.parts > 1 ? ` ${v.part}/${v.parts}` : '') : v.c.title;
const stosHTML = n => `<div class="stos" id="stosEl" tabindex="0" role="button" aria-label="Stos: ${n} karteczek" title="Kliknij, żeby rozwinąć listę"><div class="et">STOS</div><div class="lic">${n}</div></div>`;
const slotHTML = () => '<div class="slot" tabindex="0" role="button" title="Wolne miejsce – kliknij, żeby dodać własną karteczkę">+</div>';
function renderT() {
  const szeroki = !waski();
  board.classList.toggle('siatka', szeroki);
  board.innerHTML = '';
  dopasuj();
  const g = szeroki ? geom() : null;
  pomiar(g ? { w: g.w, h: g.h } : {});
  const lista = karteczki();
  if (!g) { pelna = lista; stosKarty = []; board.innerHTML = lista.map(kartaHTML).join(''); szukaj(); pokazCel(); return; }
  const { plansza, stos } = rozdziel(uloz(lista));
  pelna = plansza.concat(stos); stosKarty = stos;
  board.innerHTML = plansza.map(kartaHTML).join('') + (stos.length ? stosHTML(stos.length) : Array.from({ length: MIEJSC - plansza.length }, slotHTML).join(''));
  if ($('stos').style.display === 'block') { if (stos.length) rysujStos(); else $('stos').style.display = 'none'; }
  szukaj(); pokazCel();
}
function render() { pend = false; zdalneCzekaja = false; liczniki(); if (widok === 'T') renderT(); else if (widok === 'K') renderK(); else if (widok === 'C') renderC(); else if (widok === 'G') renderG(); else if (widok === 'S') renderS(); else renderA(); }
function pozniej() { setTimeout(() => { const a = document.activeElement; if (a && a.isContentEditable && board.contains(a)) pend = true; else render(); }, 0); }
function setMm(px) { mm = Math.max(1.6, Math.min(7, px)); board.style.setProperty('--mm', mm + 'px'); }
// Skala: telefon – karteczka na całą szerokość; komputer – z rozmiaru karteczki w siatce 5 × 2 (czcionka rośnie z karteczką).
function dopasuj() {
  const m = $('vT'); if (!m.clientWidth) return;
  if (waski()) { setMm((m.clientWidth - 2) / 83); return; }
  const g = geom(); if (g) setMm(Math.max(3, Math.min(6.5, Math.sqrt(g.w * g.h / (75 * 125)))));
}
function focusEnd(el) { if (!el) return; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

// ---------- edycja ----------
function miejsce(el) {
  const c = el.closest('.card'); if (!c || c.classList.contains('far')) return null;
  if (c.classList.contains('sys')) { const kw = el.closest('.kw'); const g = el.closest('.gb')?.dataset.g || (kw ? (S.groups.find(h => kwG(h) === kw.dataset.kw) || grupa('inne')).id : null); return { key: c.dataset.c, g }; }
  const k = el.closest('.cell'); return { card: c.dataset.c, cell: k ? +k.dataset.k : 0 };
}
function nowa(m, poId) {
  const x = { id: uid(), t: '', done: false, grp: m.g || null };
  if (m.key) x.due = termin(m.key); else { x.card = m.card; x.cell = m.cell; }
  const j = poId ? S.items.findIndex(y => y.id === poId) + 1 : S.items.length;
  S.items.splice(j, 0, x); renderT();
  focusEnd(board.querySelector(`li[data-i="${x.id}"] .t`));
}
function zatwierdz(li) {
  const x = item(li.dataset.i); if (!x) return false;
  if (!x.t.trim()) { S.items = S.items.filter(y => y !== x); save(); return true; }
  parsuj(x);
  if (ukryta(x)) toast(`Przypomnienie: pokaże się ${fmt(x.rem.d)} na karteczce ${W[x.rem.w].n}.`);
  else if (okno(x) === 'F') toast(`Termin ${fmt(x.due)}: sprawa jest w „Dalsze” (Pokaż dalsze albo Kalendarz).`);
  save(); return true;
}
function wyczyscSel() { sel.clear(); document.querySelectorAll('li.sel').forEach(l => l.classList.remove('sel')); }

board.addEventListener('focusin', e => {
  const t = e.target; if (!t.isContentEditable) return;
  snap();
  if (t.classList.contains('t') && t.firstElementChild) t.textContent = t.textContent;      // w edycji zwykły tekst; pogrubienie nazwy wraca po zatwierdzeniu
});
board.addEventListener('input', e => {
  const t = e.target; if (!t.isContentEditable) return;
  const cEl = t.closest('.card');
  if (t.classList.contains('title')) { const c = wolna(cEl.dataset.c); if (c) c.title = t.textContent; }
  else if (t.classList.contains('lab')) { const c = wolna(cEl.dataset.c); if (c) c.labels[+t.closest('.cell').dataset.k] = t.textContent; }
  else { const x = item(t.closest('li').dataset.i); if (!x) return; x.t = t.textContent; t.classList.toggle('pilne', !!x.b || t.textContent.includes('!')); dopasujEl(t); }
  save();
});
board.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.stos,.slot')) { e.preventDefault(); e.target.click(); return; }
  const t = e.target; if (!t.isContentEditable) return;
  if (e.key === 'Escape') { t.blur(); return; }
  if ((t.classList.contains('title') || t.classList.contains('lab')) && e.key === 'Enter') { e.preventDefault(); t.blur(); return; }
  if (!t.classList.contains('t')) return;
  const li = t.closest('li');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); const x = item(li.dataset.i); if (!x) return; x.b = !x.b; t.classList.toggle('pilne', x.b || x.t.includes('!')); save(); return; }   // S4: Ctrl+B = wyróżnienie (zakreślacz)
  if (e.key === 'Enter') {
    e.preventDefault();
    if (!t.textContent.trim()) { t.blur(); return; }
    const m = miejsce(li); const x = item(li.dataset.i);
    t.dataset.skip = '1'; zatwierdz(li);
    if (m && m.key && x && !ukryta(x)) { m.key = okno(x) === 'F' ? m.key : okno(x); m.g = x.grp; }
    m ? nowa(m, li.dataset.i) : renderT();
  } else if (e.key === 'Backspace' && !t.textContent) {
    e.preventDefault(); const prev = li.previousElementSibling;
    S.items = S.items.filter(x => x.id !== li.dataset.i); li.remove(); save();
    if (prev) focusEnd(prev.querySelector('.t'));
  }
});
board.addEventListener('focusout', e => {
  const t = e.target;
  if (t.classList?.contains('t')) { if (t.dataset.skip) return; zatwierdz(t.closest('li')); pozniej(); }
  else if (t.isContentEditable && pend) pozniej();
});
board.addEventListener('mousedown', e => {
  const li = e.target.closest('li');
  if (li && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const id = li.dataset.i; sel.has(id) ? sel.delete(id) : sel.add(id); li.classList.toggle('sel'); return; }
  if (sel.size && e.button === 0) wyczyscSel();
});
board.addEventListener('click', e => {
  if (e.target.closest('.stos')) { const p = $('stos'); if (p.style.display === 'block') p.style.display = 'none'; else otworzStos(); return; }
  if (e.target.closest('.slot')) { dodajKarteczke(); return; }
  const mb = e.target.closest('.mb'); if (mb) { otworzMenu(mb.closest('.card').dataset.c, mb); return; }
  const b = e.target.closest('.bd,.cy'); if (b) { const li = b.closest('li'); wyczyscSel(); sel.add(li.dataset.i); li.classList.add('sel'); otworzIm(e.clientX, e.clientY); return; }
  if (e.ctrlKey || e.metaKey || e.target.closest('li')) return;
  if (e.target.matches('.body,.cell,ul,.gh,.gb,.kol,.kw')) { const m = miejsce(e.target); if (!m) return; snap(); nowa(m); }
});
board.addEventListener('dblclick', e => {
  const g = e.target.closest('.grip'); if (!g || (e.target.closest('.title') && e.target.closest('.free'))) return;
  const c = g.closest('.card'), r = c.getBoundingClientRect(), m = $('vT').getBoundingClientRect();
  c.style.transformOrigin = `${r.left + r.width / 2 < m.left + m.width / 2 ? 'left' : 'right'} ${r.top + r.height / 2 < m.top + m.height / 2 ? 'top' : 'bottom'}`;
  c.classList.toggle('zoom');
});
board.addEventListener('contextmenu', e => {
  const li = e.target.closest('li'); if (!li) return;
  e.preventDefault(); if (!sel.has(li.dataset.i)) { wyczyscSel(); sel.add(li.dataset.i); li.classList.add('sel'); }
  otworzIm(e.clientX, e.clientY);
});

// pasek: zmiana kolejności karteczek (myszą); przytrzymanie sprawy palcem: menu sprawy
board.addEventListener('pointerdown', e => {
  const li = e.target.closest('li');
  if (li && e.pointerType !== 'mouse') { const x0 = e.clientX, y0 = e.clientY; lp = { t: setTimeout(() => { const a = document.activeElement; if (a && a.isContentEditable) a.blur(); wyczyscSel(); sel.add(li.dataset.i); li.classList.add('sel'); otworzIm(x0, y0); lp = null; }, 550), x0, y0 }; }
  if (li && e.pointerType === 'mouse' && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.target.closest('input,.bd,.cy') && !li.contains(document.activeElement)) { chwyc(e, li); return; }
  if (e.pointerType !== 'mouse') return;               // telefon: bez przeciągania palcem (przewijanie); przenoszenie przez menu
  const g = e.target.closest('.grip'); if (!g || e.target.closest('.mb')) return;
  const el = g.closest('.card'); if (waski() && el.classList.contains('far')) return;
  const tt = e.target.closest('.free .title'); if (tt && document.activeElement === tt) return;
  e.preventDefault();
  const sx = e.clientX, sy = e.clientY; let ruch = false, cel = null, przed = true;
  g.setPointerCapture(e.pointerId);
  const mv = ev => {
    if (!ruch) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; ruch = true; zamknij(); el.classList.remove('zoom'); el.classList.add('lift'); }
    el.style.transform = `translate(${ev.clientX - sx}px,${ev.clientY - sy}px)`;
    document.querySelectorAll('.card.tgt').forEach(c => c.classList.remove('tgt'));
    el.style.pointerEvents = 'none'; const pod = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.card'); el.style.pointerEvents = '';
    cel = pod && (!waski() || !pod.classList.contains('far')) && pod.dataset.kid !== el.dataset.kid ? pod : null;
    if (cel) { cel.classList.add('tgt'); const r = cel.getBoundingClientRect(); przed = ev.clientX < r.left + r.width / 2; }
  };
  const up = () => {
    g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
    if (!ruch) { if (tt) focusEnd(tt); return; }
    if (cel && !waski()) zamienKarty(el.dataset.kid, cel.dataset.kid);                 // komputer: zamiana miejscami (układ na tym urządzeniu)
    else if (cel) { snap(); const a = el.dataset.c, b = cel.dataset.c; S.order = S.order.filter(k => k !== a); const i = S.order.indexOf(b); S.order.splice(przed ? i : i + 1, 0, a); save(); }
    renderT();
  };
  g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});
function chwyc(e, li) {
  e.preventDefault();
  const sx = e.clientX, sy = e.clientY, ids = sel.has(li.dataset.i) ? [...sel] : [li.dataset.i];
  let drag = false, ghost = null, cel = null, y = sy;
  const mv = ev => {
    if (!drag) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      drag = true; zamknij();
      ghost = document.createElement('div'); ghost.className = 'ghost';
      ghost.textContent = ids.length > 1 ? 'Przenoszę sprawy: ' + ids.length : (item(li.dataset.i)?.t || '');
      document.body.appendChild(ghost); document.body.classList.add('ciagne');
      ids.forEach(id => board.querySelector(`li[data-i="${id}"]`)?.classList.add('drag'));
    }
    ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 10 + 'px'; y = ev.clientY;
    const pod = document.elementFromPoint(ev.clientX, ev.clientY);
    const z = pod && (pod.closest('.gb') || pod.closest('.kw') || pod.closest('.cell'));
    cel = z && miejsce(z) ? z : null;
    document.querySelectorAll('.over').forEach(x => x !== cel && x.classList.remove('over'));
    if (cel) cel.classList.add('over');
  };
  const up = ev => {
    document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
    if (!drag) {
      if (sel.size && !sel.has(li.dataset.i)) wyczyscSel();
      const t = li.querySelector('.t'); t.focus();
      let r = null;
      if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(ev.clientX, ev.clientY);
      else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(ev.clientX, ev.clientY); if (p) { r = document.createRange(); r.setStart(p.offsetNode, p.offset); } }
      if (r && t.contains(r.startContainer)) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); } else focusEnd(t);
      return;
    }
    ghost.remove(); document.body.classList.remove('ciagne');
    document.querySelectorAll('.over,.drag').forEach(x => x.classList.remove('over', 'drag'));
    if (!cel) return;
    const m = miejsce(cel); snap();
    for (const id of ids) { const x = item(id); if (!x) continue; if (m.key) naTerminowa(x, m.key, m.g); else naWolna(x, m.card, m.cell); }
    if (!m.key) {
      const cele = [...cel.querySelectorAll('li')].filter(l => !ids.includes(l.dataset.i));
      const przed = cele.find(l => { const r = l.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (przed) { const ruch = S.items.filter(x => ids.includes(x.id)); S.items = S.items.filter(x => !ids.includes(x.id)); S.items.splice(S.items.findIndex(x => x.id === przed.dataset.i), 0, ...ruch); }
    }
    wyczyscSel(); render(); save();
    toast(m.key ? `Przeniesiono: ${W[m.key].n}${m.g ? ' › ' + grupa(m.g).name : ''}` : 'Przeniesiono na: ' + (wolna(m.card)?.title || ''));
  };
  document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
}
const lpStop = e => { if (lp && (e.type !== 'pointermove' || Math.hypot(e.clientX - lp.x0, e.clientY - lp.y0) > 8)) { clearTimeout(lp.t); lp = null; } };
['pointerup', 'pointercancel', 'pointermove'].forEach(t => board.addEventListener(t, lpStop));

// przenoszenie spraw
function naTerminowa(x, key, g) { x.rem = null; x.card = null; x.wr = false; if (okno(x) !== key) x.due = termin(key); if (g && g !== x.grp) { x.grp = g; x.gm = true; } }
function naWolna(x, cid, k) { x.due = null; x.rem = null; x.wr = false; x.card = cid; x.cell = k; S.items = S.items.filter(y => y !== x); S.items.push(x); }
board.addEventListener('dragstart', e => {
  const h = e.target.closest && e.target.closest('.h'); if (!h) return;
  const li = h.closest('li'); dragId = li.dataset.i;
  e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setDragImage(li, 12, 12); } catch (er) {}
  li.classList.add('drag');
});
board.addEventListener('dragover', e => {
  if (!dragId) return; const m = miejsce(e.target); if (!m) return;
  e.preventDefault(); const z = e.target.closest('.gb') || e.target.closest('.kw') || e.target.closest('.cell') || e.target.closest('.card');
  document.querySelectorAll('.over').forEach(x => x !== z && x.classList.remove('over')); z.classList.add('over');
});
board.addEventListener('drop', e => {
  if (!dragId) return; const m = miejsce(e.target); if (!m) return;
  e.preventDefault(); snap();
  const ids = sel.has(dragId) ? [...sel] : [dragId];
  for (const id of ids) { const x = item(id); if (!x) continue; if (m.key) naTerminowa(x, m.key, m.g); else naWolna(x, m.card, m.cell); }
  dragId = null; wyczyscSel(); render(); save();
});
board.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.over,.drag').forEach(x => x.classList.remove('over', 'drag')); });

// ---------- stos karteczek (S3) ----------
function rysujStos() {
  $('stos').innerHTML = `<div class="tt">Stos: ${stosKarty.length} ${stosKarty.length === 1 ? 'karteczka' : 'karteczek'}</div><div class="mt">Przeciągnij karteczkę na tablicę, żeby zamienić je miejscami (albo kliknij pozycję).</div>`
    + stosKarty.map(v => `<div class="sitem" data-id="${esc(idK(v))}" title="Przeciągnij na karteczkę na tablicy"><b>${esc(nazwaK(v))}</b><span>spraw: ${ileSpraw(v)}</span></div>`).join('');
}
function otworzStos() {
  if (!stosKarty.length) return;
  zamknij(); rysujStos();
  const p = $('stos'), r = $('stosEl').getBoundingClientRect();
  p.style.display = 'block'; pozycja(p, r.right - p.offsetWidth, r.top - p.offsetHeight - 8);
}
$('stos').addEventListener('pointerdown', e => {
  const it = e.target.closest('.sitem'); if (!it || e.button !== 0) return;
  e.preventDefault();
  const id = it.dataset.id, sx = e.clientX, sy = e.clientY, nazwa = it.querySelector('b').textContent;
  let drag = false, ghost = null, cel = null;
  const sprzataj = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); if (ghost) ghost.remove(); document.body.classList.remove('ciagne'); document.querySelectorAll('.card.tgt').forEach(c => c.classList.remove('tgt')); };
  const mv = ev => {
    if (!drag) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return; drag = true; ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.textContent = nazwa; document.body.appendChild(ghost); document.body.classList.add('ciagne'); }
    ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 10 + 'px';
    document.querySelectorAll('.card.tgt').forEach(c => c.classList.remove('tgt'));
    const pod = document.elementFromPoint(ev.clientX, ev.clientY); cel = pod && pod.closest('#board .card');
    if (cel) cel.classList.add('tgt');
  };
  const up = () => {
    sprzataj();
    const ok = drag ? (cel && zamienKarty(id, cel.dataset.kid)) : wyciagnij(id);
    if (ok) { zamknij(); renderT(); if (drag) toast('Zamieniono karteczki miejscami.'); }
  };
  document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
});

// ---------- menu mojej karteczki ----------
function pozycja(p, x, y) { p.style.display = 'block'; p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, x)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - p.offsetHeight - 8, y)) + 'px'; }
function otworzMenu(id, btn) { mCard = id; delArm = false; rysujMenu(); const r = btn.getBoundingClientRect(); pozycja(menu, r.left - 260, r.bottom + 6); }
function zamknij() { terminBezZmian(); menu.style.display = 'none'; im.style.display = 'none'; $('stos').style.display = 'none'; $('pomoc').style.display = 'none'; mCard = null; if (zdalneCzekaja) setTimeout(() => { if (zdalneCzekaja) render(); }, 0); }
function rysujMenu() {
  const c = wolna(mCard); if (!c) return zamknij();
  const b = (m, v, txt, on, cls = '', st = '') => `<button data-m="${m}" data-v="${v}" class="${cls} ${on ? 'on' : ''}" style="${st}">${txt}</button>`;
  menu.innerHTML = `<div class="mt">Podział karteczki (zawsze 2 kolumny)</div>
    <div class="row"><span>Pola w pionie</span>${[1, 2, 3, 4].map(n => b('rows', n, n, c.rows === n)).join('')}</div>
    <div class="mt">Kolor</div><div class="row">${KOL.map(k => b('color', k, '', c.color === k, 'sw', 'background:' + k)).join('')}</div>
    <div class="row">${b('del', 0, delArm ? 'Kliknij jeszcze raz: sprawy trafią do INNE na NA DZIŚ' : 'Usuń karteczkę', false, 'del')}</div>`;
}
menu.addEventListener('click', e => {
  const bt = e.target.closest('button'); if (!bt) return;
  const c = wolna(mCard), m = bt.dataset.m, v = bt.dataset.v; if (!c) return zamknij();
  if (m === 'del' && !delArm) { delArm = true; rysujMenu(); return; }
  snap();
  if (m === 'cols' || m === 'rows') { c[m] = +v; const n = c.cols * c.rows; while (c.labels.length < n) c.labels.push(''); c.labels.length = n; S.items.forEach(x => { if (x.card === c.id && x.cell >= n) x.cell = n - 1; }); }
  else if (m === 'color') c.color = v;
  else if (m === 'del') { S.items.forEach(x => { if (x.card === c.id) { x.card = null; x.due = dzis(); } }); S.free = S.free.filter(x => x !== c); S.order = S.order.filter(k => k !== c.id); zamknij(); }
  renderT(); save(); if (mCard) rysujMenu();
});

// ---------- okno sprawy (S4) ----------
// Prawy przycisk (telefon: przytrzymanie) otwiera okno obok sprawy: treść do edycji, Wykonane / Usuń, termin, kategoria, zwinięte
// przypomnienie i przeniesienie na moją karteczkę. Zaznaczone Ctrl+klik sprawy – jedno okno dla wszystkich (bez edycji treści).
let oknoXY = null, nGgrupa = false;
const KOLOR_OKNA = { D: ['#d32f2f', '#fff'], P: ['#fb8c00', '#1b1b18'], T: ['#e0a800', '#1b1b18'], M: ['#26b5a8', '#1b1b18'], Q: ['#9aa3ad', '#1b1b18'] };
const KR_OKNA = { D: 'DZIŚ', P: 'PILNE', T: 'TYDZIEŃ', M: 'MIESIĄC', Q: 'KWARTAŁ' };
const gdzieJest = x => x.rem ? 'przypomnienie ' + fmt(x.rem.d) : x.due ? (okno(x) === 'F' ? 'Dalsze' : W[okno(x)].n.replace('NAJBLIŻSZY ', '').toLowerCase().replace(/^./, c => c.toUpperCase())) : (wolna(x.card)?.title || 'moja karteczka');
function oknoZaznaczone() { return [...sel].map(item).filter(Boolean); }
function otworzIm(px, py) { oknoXY = { x: px, y: py }; nGgrupa = false; rysujOkno(); pozycjaOkna(); const t = $('oT'); if (t) t.focus(); }
function rysujOkno() {
  const its = oknoZaznaczone(); if (!its.length) { im.style.display = 'none'; return; }
  const one = its.length === 1 ? its[0] : null;
  const q = (a, v, t, cls = '', extra = '') => `<button data-a="${a}" data-v="${v}" class="${cls}" ${extra}>${t}</button>`;
  const wszystkieB = its.every(y => y.b);
  const opis = one ? `${esc(gdzieJest(one))}${one.due ? ', termin ' + DTYG[dt(one.due).getDay()] + ' ' + fmt(one.due) : one.rem ? '' : ', bez terminu'}, ${esc(grupa(one.grp).name)}` : '';
  const wolne = S.order.map(wolna).filter(Boolean).map(c => c.labels.map((l, k) => `<button class="dest" data-a="mv" data-v="${c.id}|${k}">${esc(c.title)}${c.labels.length > 1 ? ' › ' + esc(l || 'pole ' + (k + 1)) : ''}</button>`).join('')).join('');
  im.innerHTML = `<div class="hd">${one ? `<input id="oT" aria-label="Treść sprawy" value="${esc(one.t)}" autocomplete="off" spellcheck="false">` : `<b class="oN">Zaznaczone sprawy: ${its.length}</b>`}
      <button data-a="b" class="${wszystkieB ? 'bon' : ''}" title="Wyróżnij (Ctrl+B)" aria-label="Wyróżnij"><span class="mk">A</span></button><button data-a="x" title="Zamknij (Esc)" aria-label="Zamknij">✕</button>${one ? `<p>${opis}</p>` : ''}</div>
    <div class="big"><button class="ok" data-a="end" data-v="w">✓ Wykonane</button><button class="del" data-a="end" data-v="u">Usuń</button></div>
    <div class="sec"><h2>Termin</h2><div class="five">${SYS.map(k => `<button data-a="w" data-v="${k}" class="${one && okno(one) === k && !one.rem ? 'sel' : ''}" style="--c:${KOLOR_OKNA[k][0]};--fg:${KOLOR_OKNA[k][1]};border-color:${KOLOR_OKNA[k][0]}">${KR_OKNA[k]}</button>`).join('')}</div>
      <div class="wrap"><input type="date" data-a="dueD" value="${one?.due || ''}" aria-label="Data terminu" min="2020-01-01" max="2099-12-31">${q('due', 'x', 'Bez terminu', one && !one.due && !one.rem ? 'sel' : '')}</div><div id="duePot" class="pot"></div>${one && one.cyk ? cykWiersz(one) : ''}</div>
    <div class="sec"><h2>Kategoria</h2><div class="wrap" style="margin:0">${S.groups.map(g => q('g', g.id, esc(g.name), one && one.grp === g.id ? 'sel' : '')).join('')}${q('ngt', 0, '+ nowa')}</div>
      ${nGgrupa ? `<div class="wrap"><input type="text" id="nG" placeholder="nazwa nowej kategorii, np. KOWALSKI" aria-label="Nazwa nowej kategorii">${q('ng', 0, 'Utwórz i przypisz', 'sel')}</div>` : ''}</div>
    <div class="sec"><details><summary>Przypomnienie: ukryj do dnia</summary><div class="wrap"><input type="date" id="remD" value="${one?.rem?.d || ''}" min="2020-01-01" max="2099-12-31" aria-label="Dzień przypomnienia"><select id="remW" aria-label="Pokaż jako">${SYS.map(k => `<option value="${k}" ${one?.rem?.w === k ? 'selected' : ''}>${W[k].n}</option>`).join('')}</select>${q('rem', 0, 'Ustaw')}</div></details>
      ${S.free.length ? `<details><summary>Przenieś na moją karteczkę</summary><div class="lst">${wolne}</div></details>` : ''}</div>`;
  im.style.display = 'block';
}
function pozycjaOkna() {
  const its = oknoZaznaczone(); if (!its.length) return;
  const w = im.offsetWidth, h = im.offsetHeight, li = board.querySelector(`li[data-i="${its[0].id}"]`);
  if (waski()) { im.style.left = '8px'; im.style.top = 'auto'; im.style.bottom = '8px'; return; }
  im.style.bottom = 'auto';
  const r = li ? li.getBoundingClientRect() : { left: oknoXY.x, right: oknoXY.x, top: oknoXY.y };
  let l = r.right + 10; if (l + w > innerWidth - 8) l = r.left - w - 10;
  im.style.left = Math.max(8, Math.min(l, innerWidth - w - 8)) + 'px';
  im.style.top = Math.max(8, Math.min(r.top - 20, innerHeight - h - 8)) + 'px';
}
function oknoOdswiez(przesun) { rysujOkno(); if (przesun) pozycjaOkna(); else { const h = im.offsetHeight; im.style.top = Math.max(8, Math.min(parseFloat(im.style.top) || 8, innerHeight - h - 8)) + 'px'; } }
// Zakończenie sprawy: „Wykonane” → od razu do Wykonanych, „Usuń” → do Usuniętych. Pasek na dole przez 10 s z „Przywróć”.
function zakoncz(ids, st) {
  const its = ids.map(item).filter(Boolean); if (!its.length) return;
  snap(); const dz = dzis();
  for (const x of its) {
    S.items = S.items.filter(y => y !== x);
    Object.assign(x, { status: st === 'w' ? 'wykonana' : 'usunieta', status_od: dz, done: false, doneAt: null, wr: false }); delete x.bylo_wykonane;
    S.arch.unshift(x);
  }
  wyczyscSel(); zamknij(); render(); save();
  const txt = its.length > 1 ? `${its.length} sprawy` : its[0].t;
  toast((st === 'w' ? 'Wykonane: ' : 'Usunięto: ') + txt, { etykieta: 'Przywróć', f: () => przywrocIds(its.map(x => x.id)) });
}
// Przywrócenie z archiwum (też z paska i Ctrl+Z): ta sama treść, termin, kategoria, karteczka i pole; nie jest odhaczona.
function przywrocIds(ids, bezToastu) {
  snap(); let po = 0, dokad = '';
  for (const id of ids) {
    const i = S.arch.findIndex(x => x.id === id); if (i < 0) continue;
    const x = S.arch.splice(i, 1)[0]; KL.przywroc(x, S);
    const j = S.items.findIndex(y => typeof y.ord === 'number' && typeof x.ord === 'number' && y.ord > x.ord);
    if (j < 0) S.items.push(x); else S.items.splice(j, 0, x);
    if (x.due && x.due < dzis()) po++;
    dokad = gdzieJest(x);
  }
  render(); save(); $('toast').style.display = 'none';
  if (!bezToastu) toast('Przywrócono na: ' + dokad + (po ? ' (po terminie)' : ''));
}
function wykonaj(a, v) {
  const its = oknoZaznaczone(); if (!its.length) return;
  if (a === 'x') { zamknij(); wyczyscSel(); return; }
  if (a === 'end') { zakoncz(its.map(x => x.id), v); return; }
  if (a === 'ngt') { nGgrupa = true; rysujOkno(); pozycjaOkna(); const n = $('nG'); if (n) n.focus(); return; }
  if (a === 'ng') { const n = $('nG').value.trim(); if (!n) { $('nG').focus(); return; } snap(); const g = nowaGrupa(n, [n]); its.forEach(x => { x.grp = g.id; x.gm = true; }); nGgrupa = false; render(); save(); oknoOdswiez(); toast(`Kategoria ${g.name}: przypisano ${its.length}. Nowe sprawy „${n} – …” trafią tu same.`); return; }
  if (a === 'rem') { const r = $('remD'); if (r.value && !KL.rokOk(r.value)) { toast('Sprawdź rok'); r.focus(); return; } }   // S4.4: rok 2020-2099, sprawa bez zmian
  snap(); let info = ''; const one1 = its.length === 1;
  if (a === 'b') { const v2 = !its.every(y => y.b); its.forEach(y => y.b = v2); render(); save(); oknoOdswiez(); return; }
  for (const x of its) {
    if (a === 'w') naTerminowa(x, v);
    if (a === 'due') { if (v === 'x') { x.due = null; if (!x.card) { const c = pierwszaWolna(); if (c) { x.card = c.id; x.cell = 0; info = 'Bez terminu: przeniesione na ' + c.title + '.'; } else x.due = dzis(); } } else { x.due = v; x.rem = null; x.card = null; x.wr = false; } }
    if (a === 'rem') { const d = $('remD').value, w = $('remW').value; if (!d) { toast('Wybierz dzień przypomnienia.'); return; } x.rem = { d, w }; x.due = null; x.card = null; x.wr = false; parsuj(x); info = d > dzis() ? `Ukryte do ${fmt(d)}, potem pokaże się jako ${W[w].n}.` : ''; }
    if (a === 'g') { x.grp = v; x.gm = true; }
    if (a === 'mv') { const [cid, k] = v.split('|'); naWolna(x, cid, +k); }
  }
  if (a === 'w') info = 'Termin: ' + W[v].n + ' (' + fmt(its[0].due) + ').';
  render(); save();
  if (a === 'rem' && its.some(ukryta)) { wyczyscSel(); zamknij(); } else oknoOdswiez(true);
  if (info) toast(info);
}
im.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; if (b.dataset.a === 'dueOk') zatwierdzTermin(); else wykonaj(b.dataset.a, b.dataset.v); });
// S4.4: data wpisywana z klawiatury niczego nie zapisuje (Chrome zgłasza „change” już po pierwszej cyfrze roku); zapis dopiero po „ZATWIERDŹ ZMIANĘ” albo Enter.
const dluga = d => DTYG[dt(d).getDay()] + ' ' + d.slice(8) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4);
function podgladTerminu() {
  const f = im.querySelector('[data-a="dueD"]'), p = $('duePot'), x = oknoZaznaczone()[0]; if (!f || !p) return;
  const v = f.value, stary = oknoZaznaczone().length === 1 ? (x?.due || '') : '';
  if (!v || v === stary) { p.innerHTML = ''; return; }
  if (!KL.rokOk(v)) { p.innerHTML = '<span class="blad">Sprawdź rok (2020-2099)</span>'; return; }
  const k = okno({ due: v }), nazwa = k === 'F' ? 'DALSZE' : KR_OKNA[k];
  p.innerHTML = `<button type="button" class="zatw" data-a="dueOk">ZATWIERDŹ ZMIANĘ</button><span>${dluga(v)}, karteczka ${nazwa}</span>`;
}
function zatwierdzTermin() {
  const f = im.querySelector('[data-a="dueD"]'); if (!f || !f.value) return;
  if (!KL.rokOk(f.value)) { toast('Sprawdź rok'); f.focus(); return; }
  wykonaj('due', f.value);
}
// Zamknięcie okna bez zatwierdzenia: termin bez zmian.
function terminBezZmian() {
  if (im.style.display !== 'block') return;
  const f = im.querySelector('[data-a="dueD"]'), its = oknoZaznaczone(); if (!f || its.length !== 1) return;
  if (f.value && f.value !== (its[0].due || '')) toast('Termin bez zmian: ' + (its[0].due ? fmt(its[0].due) : 'brak'));
}
im.addEventListener('input', e => { if (e.target.dataset.a === 'dueD') podgladTerminu(); });
im.addEventListener('change', e => { if (e.target.dataset.a === 'dueD') podgladTerminu(); });
function cykWiersz(x) {
  const r = S.rules.find(y => y.id === x.cyk); if (!r) return '';
  const o = KL.dataWystapienia(x), nast = wystapienia(r, plus(o, 1), plus(o, 800))[0];
  return `<p class="cykinfo"><span class="cy">↻</span> Cykliczne: ${opisCyklu(r)}. Zmiana terminu dotyczy tylko tego wystąpienia.${nast ? ' Następne: ' + nast.slice(8) + '.' + nast.slice(5, 7) + '.' + nast.slice(0, 4) : ''}</p>`;
}
// treść w oknie: zmiana na żywo na karteczce; zatwierdzenie (Enter / wyjście z pola) – składnia „do pt”, kategoria ze słownika
im.addEventListener('input', e => {
  if (e.target.id !== 'oT') return;
  const x = oknoZaznaczone()[0]; if (!x) return;
  x.t = e.target.value;
  const t = board.querySelector(`li[data-i="${x.id}"] .t`); if (t) { t.innerHTML = trescHTML(x); t.classList.toggle('pilne', !!x.b || x.t.includes('!')); dopasujEl(t); }
  save();
});
function zatwierdzOkno() {
  const x = oknoZaznaczone()[0], t = $('oT'); if (!x || !t) return;
  if (!x.t.trim()) return;
  const przed = JSON.stringify([x.due, x.rem, x.grp]);
  parsuj(x); if (JSON.stringify([x.due, x.rem, x.grp]) !== przed || t.value !== x.t) { t.value = x.t; render(); save(); oknoOdswiez(true); }
}
im.addEventListener('focusout', e => { if (e.target.id === 'oT') zatwierdzOkno(); });
im.addEventListener('keydown', e => {
  if (e.target.id === 'oT' && e.key === 'Enter') { e.preventDefault(); zatwierdzOkno(); }
  if (e.target.dataset && e.target.dataset.a === 'dueD' && e.key === 'Enter') { e.preventDefault(); zatwierdzTermin(); }
  if (e.target.id === 'nG' && e.key === 'Enter') { e.preventDefault(); wykonaj('ng'); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); wykonaj('b'); }
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('.pop') && !e.target.closest('.mb') && !e.target.closest('#bNew') && !e.target.closest('#bHelp') && !e.target.closest('.stos') && !e.target.closest('.wiecej')) { const otwarte = [menu, im, $('stos'), $('pomoc')].some(p => p.style.display === 'block'); terminBezZmian(); menu.style.display = 'none'; im.style.display = 'none'; $('stos').style.display = 'none'; $('pomoc').style.display = 'none'; mCard = null; if (otwarte && zdalneCzekaja) setTimeout(render, 0); } });

// ---------- DODAJ WPIS (S4) ----------
// Okno w prawym dolnym rogu (telefon: u góry). Pole treści, zaraz pod nim „Dodaj i następny” (Enter) i „Dodaj i zamknij” (Ctrl+Enter).
// Po „Dodaj i następny” okno zostaje: pole się czyści, termin zostaje, kategoria liczy się od nowa. Esc zamyka, niedokończona treść czeka.
let DS = { w: 'D', g: null, mem: null, t: '', dd: '', dr: '', last: null };
const DNI_OPIS = DTYG;
const dzienOpis = d => DTYG[dt(d).getDay()] + ' ' + fmt(d);
// Wynik z bieżącej treści i wyborów: termin (składnia „do …” ma pierwszeństwo), kategoria (#kategoria ma pierwszeństwo przed przyciskami).
function wynikDodaj() {
  const t = DS.t.trim(), p = t ? parsuj({ id: 'p', t, done: false, grp: null }) : { t: '', grp: null };
  const { slowo, zapisNazwa } = KL.slowoZ(t), znana = t ? grupaZ(p.t) : null;
  const grp = p.gm ? p.grp : (DS.g || znana || 'inne');
  let due = null, rem = null, z = 'przyciski';
  if (p.due) { due = p.due; z = 'tresc'; } else if (p.rem) { rem = p.rem; z = 'tresc'; }
  else if (KL.rokOk(DS.dd)) due = DS.dd; else if (DS.w !== 'X') due = termin(DS.w);
  if (KL.rokOk(DS.dr) && DS.dr > dzis() && !rem) { rem = { d: DS.dr, w: DS.w === 'X' ? 'D' : DS.w }; due = null; }
  return { t, p, slowo, zapisNazwa, znana, grp, due, rem, z, jawna: !!p.gm };
}
function celTerminu(w) { return w.rem ? null : w.due ? (okno({ due: w.due }) === 'F' ? null : okno({ due: w.due })) : 'BZ'; }
function pokazCel() {
  board.querySelectorAll('.card.aim').forEach(c => c.classList.remove('aim'));
  if ($('dodaj').style.display !== 'block') return;
  const k = celTerminu(wynikDodaj()); if (!k) return;
  if (k === 'BZ') { const c = pierwszaWolna(); if (c) board.querySelectorAll(`.card[data-c="${c.id}"]`).forEach(e => e.classList.add('aim')); return; }
  board.querySelectorAll(`.card.sys[data-c="${k}"]`).forEach(e => e.classList.add('aim'));
}
function otworzDodaj() {
  if (widok !== 'T') przelacz('T');
  zamknij(); DS.last = null; rysujDodaj();
  const p = $('dodaj'); p.style.display = 'block'; p.style.left = p.style.top = p.style.right = p.style.bottom = '';
  $('dT').focus(); abody(); pokazCel();
}
function zamknijDodaj() { $('dodaj').style.display = 'none'; pokazCel(); }
function rysujDodaj() {
  $('dodaj').innerHTML = `<div class="hd"><input id="dT" autocomplete="off" spellcheck="false" aria-label="Treść nowej sprawy" placeholder="np. ALFA - odpowiedź na mail" value="${esc(DS.t)}" enterkeyhint="done"><button data-d="x" title="Zamknij (Esc)" aria-label="Zamknij">✕</button>
    <div class="big"><button class="p" data-d="ok2">Dodaj i następny<kbd>Enter</kbd></button><button data-d="ok">Dodaj i zamknij<kbd>Ctrl+Enter</kbd></button></div></div><div id="ab"></div>`;
}
function abody() {
  const w = wynikDodaj(), e = $('ab'); if (!e) return;
  const nazwaK = w.z === 'tresc' && w.due ? `termin z treści: ${dzienOpis(w.due)}` : w.rem ? `przypomnienie ${fmt(w.rem.d)}` : w.due ? dzienOpis(w.due) : 'bez terminu, karteczka ' + (pierwszaWolna()?.title || 'BIEŻĄCE');
  const aktywna = w.z === 'tresc' || w.rem ? null : (w.due ? (KL.rokOk(DS.dd) ? null : DS.w) : 'X');
  const kat = w.jawna ? ': z #kategoria' : DS.g ? '' : w.znana ? ': rozpoznana po słowie ' + esc(w.slowo) : w.slowo && w.t ? `: nie znam słowa ${esc(w.slowo)}, więc INNE` : '';
  const oferta = !!(DS.g && !w.jawna && w.slowo && !w.znana && w.grp !== 'inne');
  const mem = DS.mem ?? w.zapisNazwa;
  e.innerHTML = `${DS.last ? `<div class="last">✓ Dodano: <b>${esc(DS.last.t)}</b>, ${esc(DS.last.gdzie)}, ${esc(DS.last.kat)} <button data-d="cofnij" type="button">Cofnij</button></div>` : ''}
   <div class="sec"><h2 id="abT">Termin: ${esc(nazwaK)}</h2><div class="five" id="abF">${SYS.map((k, i) => `<button data-d="w" data-v="${k}" title="Alt+${i + 1}" class="${aktywna === k ? 'sel' : ''}" style="--c:${KOLOR_OKNA[k][0]};--fg:${KOLOR_OKNA[k][1]};border-color:${KOLOR_OKNA[k][0]}">${KR_OKNA[k]}</button>`).join('')}</div>
     <div class="wrap" id="abW"><input type="date" id="dD" aria-label="Dokładny termin" value="${DS.dd}" min="2020-01-01" max="2099-12-31"><button data-d="w" data-v="X" class="${aktywna === 'X' ? 'sel' : ''}">Bez terminu</button></div></div>
   <div class="sec"><h2>Kategoria${kat}</h2><div class="wrap" style="margin:0">${S.groups.map(g => `<button data-d="g" data-v="${g.id}" class="${w.grp === g.id && (DS.g || w.jawna || w.znana || w.t) ? 'sel' : ''}">${esc(g.name)}</button>`).join('')}</div>
     ${oferta ? `<label class="mem"><input type="checkbox" id="dM" ${mem ? 'checked' : ''}> <span>Zapamiętaj: ${esc(w.slowo)} to zawsze ${esc(grupa(w.grp).name)}</span></label>` : ''}</div>
   <div class="sec"><details><summary>Przypomnienie: ukryj do dnia</summary><div class="wrap"><input type="date" id="dR" aria-label="Dzień przypomnienia" value="${DS.dr}" min="2020-01-01" max="2099-12-31"><span>potem pokaże się na wybranej karteczce</span></div></details></div>`;
}
function dodajWpis(dalej) {
  const f = $('dT'), t = f.value.trim(); if (!t) { f.focus(); return; }
  for (const id of ['dD', 'dR']) { const p = $(id); if (p && p.value && !KL.rokOk(p.value)) { toast('Sprawdź rok'); p.focus(); return; } }
  DS.t = t; const w = wynikDodaj();
  snap(); const x = { id: uid(), t, done: false, grp: null };
  parsuj(x);
  if (!x.gm && DS.g) { x.grp = DS.g; x.gm = true; }
  if (!x.due && !x.rem) { if (KL.rokOk(DS.dd)) x.due = DS.dd; else if (DS.w !== 'X') x.due = termin(DS.w); else { const c = pierwszaWolna(); if (c) { x.card = c.id; x.cell = 0; } else x.due = dzis(); } }
  if (KL.rokOk(DS.dr) && DS.dr > dzis() && !x.rem) { x.rem = { d: DS.dr, w: DS.w === 'X' ? 'D' : DS.w }; x.due = null; x.card = null; }
  // zapamiętanie nazwy: tylko nieznana nazwa i ręcznie wybrana kategoria; słowa zajętego przez inną kategorię nie przenosimy
  let alias = null;
  if (DS.g && !w.jawna && w.slowo && !w.znana && (DS.mem ?? w.zapisNazwa)) { if (KL.zapamietajSlowo(S.groups, w.slowo, DS.g)) alias = { g: DS.g, slowo: w.slowo }; }
  S.items.push(x); save(); render();
  const gdzie = x.rem ? `przypomnienie ${fmt(x.rem.d)}` : x.due ? (okno(x) === 'F' ? 'Dalsze ' + fmt(x.due) : W[okno(x)].n) : (wolna(x.card)?.title || 'moja karteczka');
  DS.last = { id: x.id, t, gdzie, kat: grupa(x.grp).name, manual: !!DS.g, g: DS.g, alias };
  DS.t = ''; DS.g = null; DS.mem = null;                         // termin zostaje, kategoria liczy się od nowa
  if (dalej) { rysujDodaj(); abody(); $('dT').focus(); pokazCel(); }
  else { zamknijDodaj(); toast(`Dodano: ${gdzie} › ${grupa(x.grp).name}`); }
}
function cofnijDodanie() {
  const l = DS.last; if (!l) return;
  snap(); S.items = S.items.filter(y => y.id !== l.id);
  if (l.alias) { const g = S.groups.find(h => h.id === l.alias.g); if (g) g.aliases = (g.aliases || []).filter(a => a !== l.alias.slowo); }
  DS.t = l.t; DS.g = l.manual ? l.g : null; DS.mem = null; DS.last = null;
  save(); render(); rysujDodaj(); abody(); $('dT').focus(); pokazCel();
}
$('dodaj').addEventListener('input', e => { if (e.target.id === 'dT') { DS.t = e.target.value; abody(); pokazCel(); } });
// S4.4: pola dat nie są przerysowywane w trakcie pisania – odświeża się tylko nagłówek terminu i przyciski obok.
function odswiezTermin() {
  const w = wynikDodaj(), h = $('abT'), pole = $('dD'); if (!h) return;
  const zly = pole && pole.value && !KL.rokOk(pole.value);
  h.textContent = zly ? 'Termin: Sprawdź rok (2020-2099)' : 'Termin: ' + (w.z === 'tresc' && w.due ? `termin z treści: ${dzienOpis(w.due)}` : w.rem ? `przypomnienie ${fmt(w.rem.d)}` : w.due ? dzienOpis(w.due) : 'bez terminu, karteczka ' + (pierwszaWolna()?.title || 'BIEŻĄCE'));
  const aktywna = w.z === 'tresc' || w.rem ? null : (w.due ? (KL.rokOk(DS.dd) ? null : DS.w) : 'X');
  $('abF').querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.v === aktywna));
  const bz = $('abW').querySelector('button'); if (bz) bz.classList.toggle('sel', aktywna === 'X');
  pokazCel();
}
$('dodaj').addEventListener('input', e => {
  if (e.target.id === 'dD') { DS.dd = e.target.value; odswiezTermin(); }
  if (e.target.id === 'dR') { DS.dr = e.target.value; pokazCel(); }
});
$('dodaj').addEventListener('change', e => {
  if (e.target.id === 'dM') DS.mem = e.target.checked;
});
$('dodaj').addEventListener('click', e => {
  const b = e.target.closest('button[data-d]'); if (!b) return;
  const d = b.dataset.d;
  if (d === 'x') { zamknijDodaj(); return; }
  if (d === 'w') { DS.w = b.dataset.v; DS.dd = ''; abody(); pokazCel(); $('dT').focus(); return; }
  if (d === 'g') { DS.g = b.dataset.v; DS.mem = null; abody(); $('dT').focus(); return; }
  if (d === 'cofnij') { cofnijDodanie(); return; }
  if (d === 'ok') dodajWpis(false);
  if (d === 'ok2') dodajWpis(true);
});
$('dodaj').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'dT') { e.preventDefault(); dodajWpis(!(e.ctrlKey || e.metaKey)); }
  if (e.key === 'Escape') { e.stopPropagation(); zamknijDodaj(); }
});
// Alt+1…Alt+5 – termin (nie reaguje, gdy wciśnięty jest też Ctrl: to AltGr i polskie znaki)
document.addEventListener('keydown', e => {
  if ($('dodaj').style.display !== 'block' || !e.altKey || e.ctrlKey || e.metaKey) return;
  const m = /^Digit([1-5])$/.exec(e.code); if (!m) return;
  e.preventDefault(); DS.w = SYS[+m[1] - 1]; DS.dd = ''; abody(); pokazCel();
});
document.addEventListener('keydown', e => { if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.isContentEditable && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); otworzDodaj(); } });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.isContentEditable && !/INPUT|SELECT/.test(e.target.tagName)) { e.preventDefault(); cofnij(); }
  if (e.key === 'Escape') { zamknij(); wyczyscSel(); document.querySelectorAll('.zoom').forEach(c => c.classList.remove('zoom')); if (szukF) { $('szuk').value = ''; szukF = ''; szukaj(); } }
});

// ---------- kalendarz ----------
function renderK() {
  const v = $('vK'), t = dzis(); if (!kMies) kMies = t.slice(0, 7);
  const [y, m] = kMies.split('-').map(Number), first = new Date(y, m - 1, 1), st = new Date(first);
  st.setDate(1 - ((first.getDay() + 6) % 7));
  const dni = []; for (let i = 0; i < 42; i++) { const d = new Date(st); d.setDate(st.getDate() + i); dni.push(iso(d)); }
  const od = dni[0], doo = dni[41], mp = {}, add = (s, h) => (mp[s] = mp[s] || []).push(h);
  for (const x of S.items) {
    if (x.done) continue;
    if (x.due && x.due >= od && x.due <= doo) add(x.due, `<button class="ch ${x.due < t ? 'po' : ''}" data-go="${x.id}" title="${esc(grupa(x.grp).name)}: ${esc(x.t)}">${x.cyk ? '↻ ' : ''}${esc(x.t)}</button>`);
    if (x.rem && x.rem.d >= od && x.rem.d <= doo) add(x.rem.d, `<button class="ch od" data-go="${x.id}" title="Przypomnienie, pokaże się jako ${W[x.rem.w].n}">↺ ${esc(x.t)}</button>`);
  }
  for (const r of S.rules) if (r.on) for (const o of wystapienia(r, od, doo)) { if (S.gen[r.id + '|' + o] || o < r.utw) continue; add(o, `<span class="ch cyk" title="Zadanie cykliczne">↻ ${esc(r.t)}</span>`); }
  const form = kDzien ? `<div class="kform"><b>${fmt(kDzien)} (${DTYG[dt(kDzien).getDay()]})</b><input type="text" id="kTxt" placeholder="np. Kowalski – sprawozdanie"><select id="kTyp"><option value="due">termin wykonania tego dnia</option>${SYS.map(k => `<option value="${k}">przypomnienie tego dnia jako ${W[k].n}</option>`).join('')}</select><button class="btn prim" id="kAdd">Dodaj</button><button class="btn" id="kAnul">Anuluj</button></div>` : '';
  v.innerHTML = `<div class="kbar"><button class="btn" data-k="-1" aria-label="Poprzedni miesiąc">‹</button><h2>${MIES[m - 1]} ${y}</h2><button class="btn" data-k="1" aria-label="Następny miesiąc">›</button><button class="btn" data-k="0">Dziś</button>
    <span class="leg"><span class="ch" style="width:auto">termin</span><span class="ch po" style="width:auto">po terminie</span><span class="ch od" style="width:auto">↺ przypomnienie</span><span class="ch cyk" style="width:auto">↻ cykliczne, kolejne</span></span></div>
    ${form}<p class="pusta" style="margin:0 0 8px">Kliknij dzień, żeby dodać sprawę z terminem albo przypomnienie na ten dzień.</p>
    <div class="kal">${['pn','wt','śr','czw','pt','sob','nd'].map(d => `<div class="dn">${d}</div>`).join('')}${dni.map(s => `<div class="day ${s.slice(0, 7) !== kMies ? 'inny' : ''} ${wolny(s) ? 'wolny' : ''} ${s === t ? 'dzis' : ''}" data-d="${s}"><span class="nr">${dt(s).getDate()}</span>${(mp[s] || []).join('')}</div>`).join('')}</div>`;
  if (kDzien) $('kTxt').focus();
}
$('vK').addEventListener('click', e => {
  const k = e.target.closest('[data-k]');
  if (k) { const n = +k.dataset.k; if (!n) kMies = dzis().slice(0, 7); else { const [y, m] = kMies.split('-').map(Number); kMies = iso(new Date(y, m - 1 + n, 1)).slice(0, 7); } kDzien = null; renderK(); return; }
  if (e.target.id === 'kAnul') { kDzien = null; renderK(); return; }
  if (e.target.id === 'kAdd') { dodajZKal(); return; }
  const g = e.target.closest('[data-go]');
  if (g) { const x = item(g.dataset.go); if (!x) return; wyczyscSel(); sel.add(x.id); if (ukryta(x) || okno(x) === 'F') { otworzIm(e.clientX, e.clientY); return; } przelacz('T'); const li = board.querySelector(`li[data-i="${x.id}"]`); if (li) { li.scrollIntoView({ block: 'center', inline: 'center' }); li.classList.add('flash'); } return; }
  const d = e.target.closest('.day'); if (d && !e.target.closest('.kform')) { kDzien = d.dataset.d; renderK(); }
});
$('vK').addEventListener('keydown', e => { if (e.target.id === 'kTxt' && e.key === 'Enter') dodajZKal(); });
function dodajZKal() {
  const txt = $('kTxt').value.trim(); if (!txt) return;
  snap(); const typ = $('kTyp').value, x = { id: uid(), t: txt, done: false };
  parsuj(x);
  if (typ === 'due') x.due = kDzien; else { x.rem = { d: kDzien, w: typ }; x.due = null; if (kDzien <= dzis()) { x.due = termin(typ, kDzien); x.rem = null; } }
  S.items.push(x); kDzien = null; save(); renderK(); liczniki();
  toast(typ === 'due' ? 'Dodano z terminem ' + fmt(x.due) + '.' : 'Przypomnienie ustawione.');
}

// ---------- cykliczne ----------
function renderC() {
  const r = edRule ? S.rules.find(x => x.id === edRule) : null, t = dzis();
  const opt = (v, txt, s) => `<option value="${v}" ${s ? 'selected' : ''}>${txt}</option>`;
  const wiersze = S.rules.map(x => {
    const nast = wystapienia(x, t, plus(t, 800))[0];
    const prz = S.items.filter(y => y.cyk === x.id && !y.done && y.due && y.due !== KL.dataWystapienia(y)).map(y => { const o = KL.dataWystapienia(y); return `<br><small>wystąpienie z ${o.slice(8)}.${o.slice(5, 7)} przesunięte na ${y.due.slice(8)}.${y.due.slice(5, 7)}</small>`; }).join('');
    return `<tr class="${x.on ? '' : 'off'}"><td><b>${esc(x.t)}</b></td><td>${esc(grupa(x.grp).name)}</td><td>${opisCyklu(x)}${x.wolne !== 'brak' ? ', dzień wolny: ' + (x.wolne === 'wczesniej' ? 'wcześniej' : 'później') : ''}</td><td>${nast ? fmt(nast) : '–'}${prz}</td><td><button class="btn" data-r="ed" data-id="${x.id}">Edytuj</button><button class="btn" data-r="on" data-id="${x.id}">${x.on ? 'Wstrzymaj' : 'Wznów'}</button><button class="btn" data-r="del" data-id="${x.id}">Usuń</button></td></tr>`;
  }).join('');
  $('vC').innerHTML = `<h2>Zadania cykliczne</h2>
  ${S.rules.length ? `<table class="lista stack"><thead><tr><th>Sprawa</th><th>Kategoria</th><th>Powtarzanie</th><th>Najbliżej</th><th></th></tr></thead><tbody>${wiersze}</tbody></table>` : '<p class="pusta">Brak zadań cyklicznych.</p>'}
  <p class="pusta">Na karteczkach jest tylko najbliższe wystąpienie i zaległe. Sprawa sama przechodzi przez KWARTAŁ, MIESIĄC, TYDZIEŃ i PILNE na NA DZIŚ.</p>
  <div class="cform"><h3>${r ? 'Edycja zadania' : 'Nowe zadanie cykliczne'}</h3>
    <label class="wide">Treść sprawy<input type="text" id="cT" value="${esc(r?.t || '')}" placeholder="np. WYSTAWIENIE FV KANCELARIA AREK"></label>
    <label>Kategoria<select id="cG">${S.groups.map(g => opt(g.id, esc(g.name), (r?.grp || 'inne') === g.id)).join('')}</select></label>
    <label>Pierwszy raz (wyznacza dzień)<input type="date" id="cS" value="${r?.start || plus(t, 1)}" min="2020-01-01" max="2099-12-31"></label>
    <label>Powtarzaj<select id="cCo">${[['T','co tydzień'],['2T','co 2 tygodnie'],['M','co miesiąc'],['Q','co kwartał'],['H','co pół roku'],['Y','co rok']].map(([v, s]) => opt(v, s, (r?.co || 'M') === v)).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="cOst" ${r?.ost ? 'checked' : ''}> ostatni dzień miesiąca</label>
    <label>Gdy dzień wolny<select id="cWol">${opt('wczesniej', 'poprzedni dzień roboczy', (r?.wolne || 'wczesniej') === 'wczesniej')}${opt('pozniej', 'następny dzień roboczy', r?.wolne === 'pozniej')}${opt('brak', 'bez zmian', r?.wolne === 'brak')}</select></label>
    <div class="akc"><button class="btn prim" id="cZap">${r ? 'Zapisz zmiany' : 'Dodaj zadanie cykliczne'}</button>${r ? '<button class="btn" id="cAnul">Anuluj edycję</button>' : ''}</div>
  </div>`;
}
$('vC').addEventListener('click', e => {
  if (e.target.id === 'cAnul') { edRule = null; renderC(); return; }
  if (e.target.id === 'cZap') {
    const t = $('cT').value.trim(); if (!t) { $('cT').focus(); return; }
    if (!KL.rokOk($('cS').value || dzis())) { toast('Sprawdź rok'); $('cS').focus(); return; }
    snap();
    const d = { t, grp: $('cG').value, start: $('cS').value || dzis(), co: $('cCo').value, ost: $('cOst').checked, wolne: $('cWol').value };
    if (edRule) Object.assign(S.rules.find(x => x.id === edRule), d); else S.rules.push({ id: uid(), on: true, utw: dzis(), ...d });
    edRule = null; tick(); save(); renderC(); liczniki(); toast('Zapisano.'); return;
  }
  const b = e.target.closest('[data-r]'); if (!b) return;
  const r = S.rules.find(x => x.id === b.dataset.id); if (!r) return;
  if (b.dataset.r === 'ed') { edRule = r.id; renderC(); $('cT').scrollIntoView({ block: 'center' }); return; }
  snap(); if (b.dataset.r === 'on') r.on = !r.on; if (b.dataset.r === 'del') S.rules = S.rules.filter(x => x !== r);
  save(); renderC();
});

// ---------- grupy ----------
function nowaGrupa(name, aliases) {
  const g = { id: uid(), name: name.toUpperCase(), aliases, kw: 'LG' };
  const slowa = aliases.map(norm);
  S.groups.forEach(h => { h.aliases = (h.aliases || []).filter(a => !slowa.includes(norm(a))); });
  S.groups.splice(Math.max(0, S.groups.length - 1), 0, g);
  return g;
}
function renderG() {
  const ile = id => S.items.filter(x => (x.grp || 'inne') === id).length;
  $('vG').innerHTML = `<h2>Kategorie</h2>
  <p class="pusta">Każda karteczka terminowa ma 4 kwadraty. Kategorie z tego samego kwadratu układają się w nim w kolejności z tej listy. Kreska pozioma jest w połowie i przesuwa się tylko wtedy, gdy jeden kwadrat się nie mieści, a drugi na tej samej stronie ma wolne miejsce. Gdy obu brakuje miejsca, dochodzi kolejna karteczka. Kategoria <b>stała</b> jest na każdej karteczce terminowej, także bez spraw: kliknięcie pod jej nazwą od razu dodaje do niej sprawę. Kategoria <b>zmienna</b> pojawia się na karteczce tylko wtedy, gdy ma tam sprawę. Kategorie porządkują sprawy na karteczkach terminowych. „Słowa” to nazwy, po których sprawa sama trafia do kategorii (pierwsze słowo albo tekst przed myślnikiem, np. „Kowalski – zarząd”). Zmiany działają od razu.</p>
  <table class="lista stack"><thead><tr><th style="width:20%">Kategoria</th><th>Słowa rozpoznające (po przecinku)</th><th style="width:15%">Kwadrat</th><th style="width:8%">Stała</th><th style="width:6%">Sprawy</th><th></th></tr></thead><tbody>
  ${S.groups.map((g, i) => `<tr><td><input data-gn="${g.id}" value="${esc(g.name)}" aria-label="Nazwa kategorii"></td><td><input data-ga="${g.id}" value="${esc((g.aliases || []).join(', '))}" aria-label="Słowa rozpoznające" ${g.id === 'inne' ? 'disabled placeholder="sprawy nierozpoznane"' : ''}></td><td><select data-gk="${g.id}" aria-label="Kwadrat">${Object.entries(KW).map(([k, n]) => `<option value="${k}" ${kwG(g) === k ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td style="text-align:center"><input type="checkbox" data-gp="${g.id}" ${g.stala ? 'checked' : ''} aria-label="Kategoria stała" style="width:20px;min-height:20px"></td><td>${ile(g.id)}</td><td>${g.id === 'inne' ? '' : `<button class="btn" data-gm="${g.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="W górę">↑</button><button class="btn" data-gm="${g.id}" data-d="1" ${i >= S.groups.length - 2 ? 'disabled' : ''} aria-label="W dół">↓</button><select data-gx="${g.id}" class="btn" aria-label="Usuń kategorię"><option value="">Usuń…</option>${S.groups.filter(h => h.id !== g.id).map(h => `<option value="${h.id}">sprawy do: ${esc(h.name)}</option>`).join('')}</select>`}</td></tr>`).join('')}
  </tbody></table>
  <div class="cform"><h3>Nowa kategoria</h3><label>Nazwa<input type="text" id="gN" placeholder="np. FUNDACJE"></label><label class="wide">Słowa rozpoznające<input type="text" id="gA" placeholder="np. Fundacja, Fundacje"></label><div class="akc"><button class="btn prim" id="gAdd">Dodaj kategorię</button><button class="btn" id="gRe">Przypisz ponownie wszystkie sprawy według słów rozpoznających</button></div></div>`;
}
$('vG').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.gn) { snap(); grupa(t.dataset.gn).name = t.value.trim() || grupa(t.dataset.gn).name; save(); }
  if (t.dataset.gk) { snap(); grupa(t.dataset.gk).kw = t.value; save(); }
  if (t.dataset.gp) { snap(); grupa(t.dataset.gp).stala = t.checked; save(); }
  if (t.dataset.ga) { snap(); grupa(t.dataset.ga).aliases = t.value.split(',').map(s => s.trim()).filter(Boolean); save(); }
  if (t.dataset.gx && t.value) { snap(); const id = t.dataset.gx, cel = t.value; S.items.forEach(x => { if (x.grp === id) x.grp = cel; }); S.rules.forEach(r => { if (r.grp === id) r.grp = cel; }); S.groups = S.groups.filter(g => g.id !== id); save(); renderG(); toast('Kategoria usunięta, sprawy przeniesione.'); }
});
$('vG').addEventListener('click', e => {
  const m = e.target.closest('[data-gm]');
  if (m) { snap(); const i = S.groups.findIndex(g => g.id === m.dataset.gm), j = i + +m.dataset.d; [S.groups[i], S.groups[j]] = [S.groups[j], S.groups[i]]; save(); renderG(); return; }
  if (e.target.id === 'gAdd') { const n = $('gN').value.trim(); if (!n) return; snap(); const al = $('gA').value.split(',').map(s => s.trim()).filter(Boolean); const g = nowaGrupa(n, al.length ? al : [n]); let k = 0; S.items.forEach(x => { if (grupaZ(x.t) === g.id && !x.gm) { x.grp = g.id; k++; } }); save(); renderG(); toast(`Dodano kategorię ${g.name}. Przypisano pasujące sprawy: ${k}.`); return; }
  if (e.target.id === 'gRe') { snap(); let n = 0; S.items.forEach(x => { const g = grupaZ(x.t); if (g && g !== x.grp && !x.gm) { x.grp = g; n++; } }); save(); renderG(); toast('Zmieniono kategorię w sprawach: ' + n); }
});

// ---------- archiwum (S4) ----------
// Wykonane (90 dni, potem automatycznie do Usuniętych na 30 dni z dopiskiem „było wykonane”) i Usunięte (30 dni, potem definitywnie).
const dniTxt = n => n === 1 ? '1 dzień' : n + ' dni';
function wierszeA() {
  const dz = dzis(), q = norm(archQ), st = archTab === 'w' ? 'wykonana' : 'usunieta';
  const L = S.arch.filter(x => x.status === st && (!q || norm(x.t + ' ' + grupa(x.grp).name).includes(q)))
    .sort((a, b) => (a.status_od < b.status_od ? 1 : a.status_od > b.status_od ? -1 : 0));
  let p = null;
  return L.map(x => {
    const left = KL.dniDoKroku(x, dz);
    const h = x.status_od !== p ? `<div class="day">${x.status_od === dz ? 'Dziś, ' : x.status_od === plus(dz, -1) ? 'Wczoraj, ' : ''}${DTYG[dt(x.status_od).getDay()]} ${fmt(x.status_od)}${dt(x.status_od).getFullYear() === dt(dz).getFullYear() ? '.' + dt(x.status_od).getFullYear() : ''}</div>` : '';
    p = x.status_od;
    const z = (x.status === 'wykonana' ? 'do Usuniętych za ' : x.bylo_wykonane ? 'było wykonane, zniknie za ' : 'zniknie za ') + dniTxt(left);
    return h + `<div class="arow"><i class="${x.status === 'wykonana' ? 'w' : 'u'}">${x.status === 'wykonana' ? '✓' : '✕'}</i><span class="at">${esc(x.t)}</span><span class="c">${esc(grupa(x.grp).name)}</span><span class="z ${left <= 7 ? 'soon' : ''}">${z}</span><button class="btn" data-ar="${esc(x.id)}" title="${x.status === 'wykonana' ? 'Przywróć na tablicę' : 'Przywróć usunięte'}">Przywróć</button></div>`;
  }).join('') || `<div class="pusta apusta">${archQ ? 'Nic nie pasuje do wyszukiwania.' : archTab === 'w' ? 'Brak spraw wykonanych w ostatnich 3 miesiącach.' : 'Brak usuniętych spraw.'}</div>`;
}
function renderA() {
  const nw = S.arch.filter(x => x.status === 'wykonana').length, nu = S.arch.filter(x => x.status === 'usunieta').length;
  $('vA').innerHTML = `<h2>Archiwum</h2><div class="atabs"><button class="btn ${archTab === 'w' ? 'prim' : ''}" data-at="w">Wykonane (${nw})</button><button class="btn ${archTab === 'u' ? 'prim' : ''}" data-at="u">Usunięte (${nu})</button><input type="search" id="aq" placeholder="Szukaj w archiwum" aria-label="Szukaj w archiwum" value="${esc(archQ)}" autocomplete="off"></div>
  <p class="pusta">${archTab === 'w' ? 'Wykonane widać przez 3 miesiące (90 dni), potem przechodzą do Usuniętych.' : 'Usunięte można przywrócić przez miesiąc (30 dni), potem znikają na stałe.'} Sprawy odhaczone wcześniej kratką trafiają tu następnego dnia.</p><div id="arows">${wierszeA()}</div>`;
}
$('vA').addEventListener('click', e => {
  const t = e.target.closest('[data-at]'); if (t) { archTab = t.dataset.at; renderA(); return; }
  const b = e.target.closest('[data-ar]'); if (b) przywrocIds([b.dataset.ar]);
});
$('vA').addEventListener('input', e => { if (e.target.id === 'aq') { archQ = e.target.value; $('arows').innerHTML = wierszeA(); } });

// ---------- synchronizacja: ustawienia i dziennik ----------
function renderS() {
  const k = SY.konfig(), st = SY.status(), log = SY.dziennik();
  $('vS').innerHTML = `<h2>Synchronizacja</h2>
  <p class="pusta">Stan: <b>${esc(st.tekst)}</b>${st.tytul ? ' – ' + esc(st.tytul) : ''}. Urządzenie: <code>${esc(SY.dev())}</code>. Zmiany czekające na wysyłkę: ${SY.oczekujace()}.</p>
  <p class="pusta">Sprawy są zapisane na tym urządzeniu i działają bez internetu. Z telefonem i drugim komputerem łączy je jeden plik <code>sprawy.json</code> w prywatnym repozytorium GitHub. Token wpisuje się raz na każdym urządzeniu; zostaje tylko na nim. Instrukcja: README_SPRAWY.md w HUB AI.</p>
  <div class="cform"><h3>Repozytorium danych</h3>
    <label class="wide">Repozytorium (właściciel/nazwa)<input type="text" id="sRepo" value="${esc(k.repo || '')}" autocomplete="off" spellcheck="false"></label>
    <label class="wide">Token GitHub (fine-grained, tylko to repozytorium, Contents: odczyt i zapis)<input type="password" id="sTok" autocomplete="off" placeholder="${k.token ? 'zapisany – wpisz nowy, aby zmienić' : 'github_pat_…'}"></label>
    <div class="akc"><button class="btn prim" id="sZap">Zapisz i synchronizuj</button><button class="btn" id="sTeraz">Synchronizuj teraz</button>${k.token ? '<button class="btn" id="sUsun">Usuń token z tego urządzenia</button>' : ''}</div>
  </div>
  <h3 style="font-size:15px;margin:18px 0 8px">Dziennik synchronizacji</h3>
  ${log.length ? `<table class="lista stack"><thead><tr><th style="width:150px">Kiedy</th><th>Wpis</th></tr></thead><tbody>${log.map(x => `<tr><td>${new Date(x.czas).toLocaleString('pl-PL')}</td><td>${x.rodzaj === 'konflikt' ? '⚠ ' : x.rodzaj === 'blad' ? '✖ ' : ''}${esc(x.tekst)}</td></tr>`).join('')}</tbody></table>` : '<p class="pusta">Brak wpisów.</p>'}`;
}
$('vS').addEventListener('click', async e => {
  if (e.target.id === 'sZap') { const z = { repo: $('sRepo').value.trim() || SY.REPO_DOMYSLNE }; const t = $('sTok').value.trim(); if (t) z.token = t; await SY.ustawKonfig(z); toast('Zapisano ustawienia synchronizacji.'); renderS(); }
  if (e.target.id === 'sTeraz') { await SY.synchronizuj('ręcznie'); renderS(); }
  if (e.target.id === 'sUsun') { await SY.ustawKonfig({ token: '' }); toast('Token usunięty z tego urządzenia.'); renderS(); }
});

// ---------- pasek (menu po prawej, S4) ----------
function przelacz(v) {
  widok = v; zamknij();
  document.querySelectorAll('header [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  ['T', 'K', 'C', 'G', 'A', 'S'].forEach(x => $('v' + x).hidden = x !== v);
  document.querySelectorAll('.tT').forEach(x => x.hidden = v !== 'T');
  render();
}
document.querySelector('header').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) przelacz(b.dataset.v); });
$('cPrz').onclick = () => przelacz('K');
// „Dalsze: N” otwiera wybór „Pokaż dalsze” (w „Więcej”)
$('cDal').onclick = () => { if (widok !== 'T') przelacz('T'); $('wiecej').open = true; $('far').focus(); };
$('far').onchange = e => { S.far = +e.target.value; save(); renderT(); };
// „Szukaj na tablicy”: przygasza niepasujące sprawy, niczego nie przenosi i nie zapisuje; Esc czyści
function szukaj() {
  const q = norm(szukF);
  board.querySelectorAll('li').forEach(li => { const x = item(li.dataset.i); li.classList.toggle('dim', !!q && !(x && norm(x.t + ' ' + grupa(x.grp).name).includes(q))); });
}
$('szuk').addEventListener('input', e => { szukF = e.target.value; szukaj(); });
// Zwijanie menu: wąski pasek z „+”, „☰” i ikoną synchronizacji; stan zapamiętany na urządzeniu (bez synchronizacji); telefon – bez zwijania
const MENU_KLUCZ = 'sprawy-menu-v1';
function menuZwiniete(z, odswiez = true) {
  document.body.classList.toggle('menu-zw', !!z && !waski());
  try { localStorage.setItem(MENU_KLUCZ, z ? '1' : '0'); } catch (er) {}
  if (odswiez && widok === 'T') setTimeout(renderT, 0);
}
$('bZwin').onclick = () => menuZwiniete(true);
$('bRozwin').onclick = () => menuZwiniete(false);
try { if (localStorage.getItem(MENU_KLUCZ) === '1' && !waski()) document.body.classList.add('menu-zw'); } catch (er) {}
function dodajKarteczke() {
  snap(); const c = { id: uid(), title: 'Nowa karteczka', color: KOL[0], cols: 2, rows: 1, labels: ['', ''] };
  S.free.push(c); S.order.push(c.id); renderT(); save();
  if (!waski() && !board.querySelector(`.card[data-c="${c.id}"]`)) { wyciagnij(c.id); renderT(); }   // nowa karteczka od razu na tablicy, nie na stosie
  const t = board.querySelector(`.card[data-c="${c.id}"] .title`); if (!t) { toast('Nowa karteczka jest na stosie.'); return; }
  t.scrollIntoView({ block: 'nearest' }); t.focus();
  const r = document.createRange(); r.selectNodeContents(t); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
}
$('bAdd').onclick = dodajKarteczke;
$('bHelp').onclick = () => { const p = $('pomoc'); if (p.style.display === 'block') { p.style.display = 'none'; return; } zamknij(); const r = $('bHelp').getBoundingClientRect(); p.style.display = 'block'; pozycja(p, r.left - p.offsetWidth - 8, r.bottom - p.offsetHeight); };
$('bUndo').onclick = cofnij;
$('bNew').onclick = otworzDodaj;
$('sync').onclick = () => przelacz('S');
// Wydruk A4: po 4 karteczki 75 × 125 mm w skali 100%, linie cięcia, kolory zachowane.
$('bPrint').onclick = () => {
  const d = $('druk'); pomiar({ w: 75 * K, h: 125 * K, mm: K, druk: true }); const k = karteczki(); let h = '';
  for (let i = 0; i < k.length; i += 4) h += '<div class="strona">' + k.slice(i, i + 4).map(kartaHTML).join('') + '</div>';
  d.innerHTML = h; d.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
  renderT();                                                                          // z powrotem pomiar wg karteczki na ekranie
  try { window.print(); } catch (er) {}
  toast('Drukuj na A4 w skali 100% (bez dopasowania do strony), z grafiką tła.');
};
SY.naStatus(st => { const e = $('sync'); e.querySelector('.tk').textContent = st.tekst; e.className = 'cnt sync ' + (st.klasa || ''); e.title = (st.tekst + (st.tytul ? ' – ' + st.tytul : '')) + ' (kliknij: ustawienia i dziennik)'; if (widok === 'S') renderS(); });

// ---------- start ----------
const zapisany = await SY.start({ stan: () => { if (tSave) utrwal(); return stan; }, utrwal: () => { if (tSave) utrwal(); }, zastosuj: zastosujZdalne });
stan = zapisany && zapisany.format === KL.FORMAT ? zapisany : KL.stanStartowy();
if ((stan.wersja || 1) < KL.WERSJA) KL.migrujS4(stan);     // S4: jednorazowo (powtórzenie nic nie zmienia): arch → sprawy ze statusem, wersja formatu 2
// kolejność pomiarów: najpierw czcionka (inaczej dopasowanie i wysokości liczone na czcionce zastępczej „skaczą”)
try { await Promise.race([Promise.all([document.fonts.load('500 14px "Nunito Sans"', 'Aąćęłńóśźż'), document.fonts.load('700 14px "Nunito Sans"', 'Aąćęłńóśźż'), document.fonts.load('700 20px Caveat', 'Aąź')]), new Promise(r => setTimeout(r, 2500))]); } catch (er) {}
S = KL.doPamieci(stan);
tick(); utrwal(); SY.zapiszStan(stan);
$('far').value = S.far || 0; bylWaski = waski(); render();
SY.uruchomCykl();
addEventListener('resize', () => {
  clearTimeout(window._rz);
  window._rz = setTimeout(() => {
    if (widok !== 'T') return;
    if (waski() && bylWaski) { dopasuj(); return; }
    const a = document.activeElement;
    if (a && a.isContentEditable && board.contains(a)) { pend = true; return; }
    bylWaski = waski(); renderT();
  }, 200);
});
setInterval(() => { const a = document.activeElement; if (tick() && !(a && a.isContentEditable)) render(); }, 60000);
// czcionka doładowana po starcie (wolny dysk) – raz jeszcze pomiar i układ
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { clearTimeout(window._ft); window._ft = setTimeout(() => { const a = document.activeElement; if (widok === 'T' && $('vT').clientWidth && !(a && a.isContentEditable)) renderT(); }, 120); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Haczyk dla testów (tests/test_s2_sprawy.py – dwa profile przeglądarki): odczyt stanu i proste operacje bez myszy.
self.KARTECZKI = {
  stan: () => { if (tSave) utrwal(); return KL.kopia(stan); },
  pamiec: () => KL.kopia(S),
  dodaj(t, w = 'D', g) { const x = { id: uid(), t, done: false, grp: g || null }; parsuj(x); if (g) { x.grp = g; x.gm = true; } if (!x.due && !x.rem) x.due = termin(w); S.items.push(x); utrwal(); render(); return x.id; },
  zmien(id, pola) { const x = item(id); if (!x) return false; Object.assign(x, pola); utrwal(); render(); return true; },
  odhacz(id) { const x = item(id); if (!x) return false; x.done = true; x.doneAt = dzis(); x.wr = false; utrwal(); render(); return true; },
  usun(id) { S.items = S.items.filter(x => x.id !== id); utrwal(); render(); },
  nowaKarteczka(t) { const c = { id: uid(), title: t || 'Karteczka', color: KOL[0], cols: 2, rows: 1, labels: ['', ''] }; S.free.push(c); S.order.push(c.id); utrwal(); render(); return c.id; },
  ustawSync: z => SY.ustawKonfig(z),
  synchronizuj: () => SY.synchronizuj('test'),
  status: () => SY.status(),
  dziennik: () => SY.dziennik(),
  oczekujace: () => SY.oczekujace(),
  tick: () => { const n = tick(); utrwal(); return n; },
  // S4: archiwum (zakończenie / przywrócenie bez myszy), reguły cykliczne, wczytanie stanu jak przy starcie (migracja)
  zakoncz: (ids, st) => { zakoncz(ids, st); utrwal(); },
  przywroc: ids => { przywrocIds(ids, true); utrwal(); },
  regula(r) { const x = { id: uid(), on: true, utw: dzis(), ...r }; S.rules.push(x); tick(); utrwal(); render(); return x.id; },
  wczytaj(nowy) { stan = nowy; if ((stan.wersja || 1) < KL.WERSJA) KL.migrujS4(stan); S = KL.doPamieci(stan); tick(); utrwal(); render(); return KL.kopia(stan); }
};
document.documentElement.dataset.gotowe = '1';
})();
