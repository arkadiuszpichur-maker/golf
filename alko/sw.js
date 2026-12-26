// Service worker aplikacji ALKO (ALKO-T4). Po każdej zmianie aplikacji podnieś numer w wersja.js i tutaj.
// Zasady: komplet plików jednej wersji w jednej pamięci, pobierany z sieci z pominięciem pamięci podręcznej HTTP
// (GitHub Pages wysyła max-age=600); albo cały komplet, albo nic (stara wersja działa dalej). Nowa wersja czeka na
// „Odśwież” albo na następne uruchomienie. Zapytania do GitHub API nie są przechwytywane.
const WERSJA = 'alko-v9';
const NR = WERSJA.split('-v')[1];
const PLIKI = ['./', './index.html', './wersja.js?w=' + NR, './logika.js?w=' + NR, './manifest.webmanifest', './icon-180.png',
  './icon-192.png', './icon-512.png', './manrope-latin.woff2', './manrope-latin-ext.woff2'];
const STARE_BEZ_PRZYCISKU = /^alko-v[1-7]$/;              // te wersje nie mają „Odśwież”: przejście od razu

const sieciowy = p => fetch(p + (p.includes('?') ? '&' : '?') + 'i=' + NR + '-' + Date.now(), { cache: 'no-store' })
  .then(r => { if (!r.ok) throw new Error(p + ': HTTP ' + r.status); return r; });

async function pobierz(lista) {
  const odp = await Promise.all(lista.map(sieciowy));
  for (let i = 0; i < lista.length; i++) {          // kontrola spójności: serwer mógł jeszcze podać starszy plik
    const p = lista[i];
    if (p.startsWith('./wersja.js') && !new RegExp('wersja:\\s*' + NR + '\\s*,').test(await odp[i].clone().text())) throw new Error('inna wersja w wersja.js');
    if ((p === './index.html' || p === './') && !(await odp[i].clone().text()).includes('logika.js?w=' + NR)) throw new Error('inna wersja index.html');
  }
  const c = await caches.open(WERSJA);
  await Promise.all(lista.map((p, i) => c.put(p, odp[i])));
}
async function uzupelnij() {                          // pamięć mogła zostać skasowana (np. przez inną aplikację z tego adresu)
  const c = await caches.open(WERSJA);
  const brak = [];
  for (const p of PLIKI) if (!(await c.match(p))) brak.push(p);
  if (brak.length) await pobierz(brak);
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await pobierz(PLIKI);
    if ((await caches.keys()).some(k => STARE_BEZ_PRZYCISKU.test(k))) await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  // tylko własne pamięci: pod tym samym adresem są też GOLF i SPRAWY
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('alko-') && x !== WERSJA).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (!e.data) return;
  if (e.data.typ === 'aktywuj') self.skipWaiting();
  if (e.data.typ === 'uzupelnij') e.waitUntil(uzupelnij().catch(() => {}));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || u.searchParams.has('sprawdz')) return;
  e.respondWith(caches.open(WERSJA).then(async c => {
    const x = r.mode === 'navigate' ? await c.match('./index.html') : (await c.match(r) || await c.match(r, { ignoreSearch: true }));
    return x || fetch(r);
  }));
});
