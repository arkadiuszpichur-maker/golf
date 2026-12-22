/* SPRAWY – karteczki (S2): przechowywanie na urządzeniu (IndexedDB) i synchronizacja w obie strony.
   - GitHub: jeden plik sprawy.json w prywatnym repo (domyślnie hub-sprawy-dane); token wpisywany raz na urządzeniu,
     przechowywany tylko lokalnie (IndexedDB), nigdy w plikach aplikacji.
   - HUB AI (tylko na PC, adres 127.0.0.1): kopia stanu do lustra w SQLite (/api/stan) i odbiór danych z HUB
     (stan startowy ze słowami klientów, migracja S1).
   Algorytm: pobierz z sha → scal rekord po rekordzie (KL.scal) → zapisz lokalnie → wyślij z sha, jeśli lokalnie są nowsze
   zmiany → przy konflikcie sha od nowa (maks. 5 prób). Wysyłka 2 s po zmianie, pobranie przy otwarciu, przy powrocie
   do karty i co 30 s; offline – kolejka. */
(function (root) {
'use strict';
const KL = root.KL;
const BAZA = 'hub-sprawy', SKLEP = 'kv';
const REPO_DOMYSLNE = 'arkadiuszpichur-maker/hub-sprawy-dane';
const API = 'https://api.github.com';
const PLIK = 'sprawy.json';
const PROBY = 5, OPOZNIENIE = 2000, CO_ILE = 30000, MAKS_LOG = 200;
// ?bezhub=1 – tylko testy (dwa profile przeglądarki synchronizują się wyłącznie przez GitHub / atrapę API)
const lokalnyHub = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && location.port !== '' && !/[?&]bezhub=1/.test(location.search);

let db = null, meta = null, cb = null, tWys = null, biezacy = null, kolejny = null, stanStatusu = { tekst: '', klasa: '' }, nowszyFormat = false;
const sluchacze = [];

// ---------- IndexedDB (zapas: localStorage) ----------
function otworz() {
  return new Promise(res => {
    try {
      const r = indexedDB.open(BAZA, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(SKLEP);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
function czytaj(k) {
  if (!db) { try { const j = localStorage.getItem(BAZA + ':' + k); return Promise.resolve(j ? JSON.parse(j) : undefined); } catch (e) { return Promise.resolve(undefined); } }
  return new Promise(res => { const t = db.transaction(SKLEP).objectStore(SKLEP).get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(undefined); });
}
function pisz(k, v) {
  if (!db) { try { localStorage.setItem(BAZA + ':' + k, JSON.stringify(v)); } catch (e) {} return Promise.resolve(); }
  return new Promise(res => { const t = db.transaction(SKLEP, 'readwrite'); t.objectStore(SKLEP).put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); });
}
const zapiszMeta = () => pisz('meta', meta);

function noweUrzadzenie() {
  const tel = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
  return (tel ? 'tel-' : 'pc-') + Math.random().toString(36).slice(2, 8);
}

// ---------- dziennik ----------
function wpis(tekst, rodzaj = 'info') {
  meta.log.unshift({ czas: new Date().toISOString(), tekst, rodzaj, wyslany: false });
  if (meta.log.length > MAKS_LOG) meta.log.length = MAKS_LOG;
}

// ---------- status w pasku ----------
const hhmm = d => d ? new Date(d).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : '';
function ustawStatus(tekst, klasa, tytul = '') { stanStatusu = { tekst, klasa, tytul }; sluchacze.forEach(f => f(stanStatusu)); }
function odswiezStatus(blad) {
  const n = meta.pending.length, k = meta.konfig;
  if (nowszyFormat) { ustawStatus('Zaktualizuj aplikację', 'err', 'Dane pochodzą z nowszej wersji aplikacji (format pliku sprawy.json). Zaktualizuj aplikację – do tego czasu nic nie jest wysyłane.'); return; }
  if (!k.token) {
    ustawStatus(lokalnyHub ? (meta.hub ? 'tylko ten komputer · kopia w HUB AI ' + hhmm(meta.hub) : 'tylko ten komputer') : 'tylko to urządzenie',
      'wyl', 'Synchronizacja z telefonem wyłączona – kliknij, żeby wpisać token GitHub.');
    return;
  }
  if (blad === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false)) { ustawStatus(n ? `offline, ${n} ${n === 1 ? 'zmiana czeka' : n < 5 ? 'zmiany czekają' : 'zmian czeka'}` : 'offline', 'off'); return; }
  if (blad) { ustawStatus(`błąd synchronizacji${n ? ', ' + n + ' zmian czeka' : ''}`, 'err', blad); return; }
  if (n) { ustawStatus(`${n} ${n === 1 ? 'zmiana czeka' : 'zmian czeka'}`, 'wait'); return; }
  ustawStatus(meta.ostatnia ? 'zsynchronizowano ' + hhmm(meta.ostatnia) : 'synchronizacja…', 'ok');
}

// ---------- kodowanie ----------
function b64(str) { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
function zB64(s) { const bin = atob(String(s).replace(/\s/g, '')); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); }

// ---------- GitHub ----------
class BladSieci extends Error {}
class NowszyFormat extends Error {}   // S4: plik z nowszej wersji formatu – niczego nie wysyłamy
const naglowki = (k, raw) => ({ Authorization: 'Bearer ' + k.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
const adres = k => `${k.api || API}/repos/${k.repo}/contents/${PLIK}`;
function bladHttp(r, przy) {
  if (r.status === 401) return new Error('nieprawidłowy lub wygasły token');
  if (r.status === 403) return new Error('token nie ma uprawnień do repozytorium ' + przy + ' (Contents: odczyt i zapis)');
  if (r.status === 404) return new Error('nie znaleziono repozytorium ' + przy + ' albo token nie ma do niego dostępu');
  return new Error('GitHub odpowiedział HTTP ' + r.status);
}
async function zapytaj(url, opcje) {
  try { return await fetch(url, opcje); } catch (e) { throw new BladSieci('brak połączenia'); }
}
async function ghPobierz(k) {
  const r = await zapytaj(adres(k) + '?t=' + Date.now(), { headers: naglowki(k), cache: 'no-store' });
  if (r.status === 404) return { sha: null, stan: null };
  if (!r.ok) throw bladHttp(r, k.repo);
  const j = await r.json();
  let tekst = j.content ? zB64(j.content) : '';
  if (!tekst && j.size) {
    const raw = await zapytaj(adres(k) + '?t=' + Date.now(), { headers: naglowki(k, true), cache: 'no-store' });
    if (!raw.ok) throw bladHttp(raw, k.repo);
    tekst = await raw.text();
  }
  const stan = tekst ? JSON.parse(tekst) : null;
  if (stan && stan.format !== KL.FORMAT) throw new Error('nieznany format pliku ' + PLIK);
  if (KL.nowszaWersja(stan)) throw new NowszyFormat('Zaktualizuj aplikację');
  return { sha: j.sha, stan };
}
async function ghWyslij(k, stan, sha) {
  const body = { message: 'Karteczki: ' + meta.dev + ' ' + new Date().toISOString(), content: b64(JSON.stringify(stan)) };
  if (sha) body.sha = sha;
  const r = await zapytaj(adres(k), { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, naglowki(k)), body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) return { konflikt: true };
  if (!r.ok) throw bladHttp(r, k.repo);
  const j = await r.json();
  return { sha: j.content && j.content.sha };
}

// ---------- HUB AI (tylko PC) ----------
async function hubPobierz() {
  try { const r = await fetch('/api/stan', { cache: 'no-store' }); if (r.status !== 200) return null; return await r.json(); } catch (e) { return null; }
}
async function hubWyslij(stan) {
  const log = meta.log.filter(x => !x.wyslany);
  try {
    const r = await fetch('/api/stan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dev: meta.dev, stan, log }) });
    if (r.ok) { log.forEach(x => x.wyslany = true); meta.hub = new Date().toISOString(); return true; }
  } catch (e) {}
  return false;
}

// ---------- cykl synchronizacji ----------
function przyjmij(zdal, zrodlo, zKonfliktami) {
  const lok = cb.stan();
  const o = zKonfliktami ? { zmiany: new Set(meta.pending), bazowe: meta.bazowe } : {};
  const { stan, konflikty, przejete } = KL.przyjmijStan(lok, zdal, o);
  if (przejete) meta.pending = [];   // urządzenie bez własnych zmian: stan zdalny zamiast scalania
  for (const k of konflikty) wpis(`Konflikt: „${k.opis}” zmieniona na dwóch urządzeniach – została nowsza zmiana (${k.wygral}, ${k.zm})${k.usunieta ? ', sprawa usunięta' : ''}.`, 'konflikt');
  KL.czysc(stan);
  const zmienilo = KL.kanon(stan) !== KL.kanon(lok);
  if (przejete && zmienilo) {
    meta.przejeto = meta.przejeto || {};
    if (!meta.przejeto[zrodlo]) { meta.przejeto[zrodlo] = new Date().toISOString(); wpis(`Pierwsza synchronizacja (${zrodlo === 'hub' ? 'HUB AI' : 'repo'}): urządzenie bez własnych zmian – przejęto stan zdalny bez scalania.`, 'info'); }
  }
  if (zmienilo) cb.zastosuj(stan, zrodlo);
  return konflikty.length;
}
// Jedna synchronizacja naraz; wywołanie w trakcie czeka na kolejną rundę (zmiany z tej chwili też zostaną wysłane).
function synchronizuj(powod = '') {
  if (!meta) return Promise.resolve();
  if (biezacy) { if (!kolejny) kolejny = biezacy.then(() => { kolejny = null; return synchronizuj(powod); }); return kolejny; }
  biezacy = runda(powod).finally(() => { biezacy = null; });
  return biezacy;
}
async function runda(powod) {
  clearTimeout(tWys);
  {
    cb.utrwal();
    nowszyFormat = false;
    if (lokalnyHub) {
      const h = await hubPobierz();
      if (h && h.format === KL.FORMAT && KL.nowszaWersja(h)) nowszyFormat = true;
      else if (h && h.format === KL.FORMAT) przyjmij(h, 'hub', false);
    }
    const k = meta.konfig;
    let blad = '';
    if (k.token && !nowszyFormat) {
      try {
        for (let p = 1; ; p++) {
          const { sha, stan: zdal } = await ghPobierz(k);
          if (zdal) przyjmij(zdal, 'github', true);
          cb.utrwal();
          meta.bazowe = KL.znaczniki(zdal);
          const lok = cb.stan();
          if (!KL.doWyslania(lok, zdal)) { meta.pending = []; meta.sha = sha; break; }
          const wyslane = KL.kopia(lok);
          const w = await ghWyslij(k, wyslane, sha);
          if (!w.konflikt) {
            meta.sha = w.sha; meta.bazowe = KL.znaczniki(wyslane);
            const teraz = KL.znaczniki(cb.stan());
            meta.pending = meta.pending.filter(x => teraz[x] !== meta.bazowe[x]);
            break;
          }
          if (p >= PROBY) { wpis(`Plik zmieniał się w trakcie wysyłki ${PROBY} razy – ponowię za chwilę.`, 'blad'); blad = 'konflikt zapisu – ponowię'; break; }
        }
        if (!blad) meta.ostatnia = new Date().toISOString();
      } catch (e) {
        if (e instanceof NowszyFormat) { nowszyFormat = true; if (meta.ostatniBlad !== 'nowszy') wpis('Plik ' + PLIK + ' pochodzi z nowszej wersji aplikacji – zaktualizuj aplikację. Nic nie zostało wysłane.', 'blad'); blad = 'nowszy'; }
        else if (e instanceof BladSieci) blad = 'offline';
        else { blad = e.message; if (meta.ostatniBlad !== blad) wpis('Błąd synchronizacji: ' + blad, 'blad'); }
      }
    }
    meta.ostatniBlad = blad;
    if (lokalnyHub && !nowszyFormat) await hubWyslij(cb.stan());
    await zapiszMeta();
    odswiezStatus(blad);
  }
}

// ---------- interfejs dla aplikacji ----------
const SY = {
  lokalnyHub,
  REPO_DOMYSLNE,
  async start(wywolania) {
    cb = wywolania;
    db = await otworz();
    meta = Object.assign({ dev: null, pending: [], bazowe: {}, sha: null, ostatnia: null, hub: null, log: [], konfig: {} }, (await czytaj('meta')) || {});
    if (!meta.dev) meta.dev = noweUrzadzenie();
    meta.konfig = Object.assign({ repo: REPO_DOMYSLNE, token: '' }, meta.konfig);
    await zapiszMeta();
    return (await czytaj('stan')) || null;
  },
  dev: () => meta ? meta.dev : 'start',
  // Wywoływane po każdej zmianie lokalnej (stan już ostemplowany zm / dev).
  zmieniono(stan, zmiany) {
    const zb = new Set(meta.pending); zmiany.forEach(z => zb.add(z)); meta.pending = [...zb];
    pisz('stan', stan); zapiszMeta();
    odswiezStatus(meta.ostatniBlad);
    clearTimeout(tWys); tWys = setTimeout(() => synchronizuj('zmiana'), OPOZNIENIE);
  },
  zapiszStan: stan => pisz('stan', stan),
  synchronizuj,
  status: () => stanStatusu,
  naStatus(f) { sluchacze.push(f); },
  konfig: () => Object.assign({}, meta.konfig),
  async ustawKonfig(z) { Object.assign(meta.konfig, z); meta.ostatniBlad = ''; wpis(z.token === '' ? 'Usunięto token z tego urządzenia.' : 'Zmieniono ustawienia synchronizacji.'); await zapiszMeta(); odswiezStatus(); synchronizuj('konfiguracja'); },
  dziennik: () => meta.log.slice(),
  oczekujace: () => meta.pending.length,
  wpis,
  uruchomCykl() {
    odswiezStatus();
    synchronizuj('otwarcie');
    setInterval(() => { if (document.visibilityState === 'visible') synchronizuj('co 30 s'); }, CO_ILE);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchronizuj('powrót'); });
    addEventListener('online', () => synchronizuj('sieć'));
    addEventListener('offline', () => odswiezStatus('offline'));
    addEventListener('pagehide', () => { if (meta.pending.length) synchronizuj('zamknięcie'); });
  }
};
root.SY = SY;
})(typeof self !== 'undefined' ? self : this);
