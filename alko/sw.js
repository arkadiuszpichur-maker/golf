// Service worker aplikacji ALKO – tryb offline. Po każdej zmianie index.html podbij WERSJA, żeby telefon pobrał nową wersję.
const WERSJA = 'alko-v6';
const PLIKI = ['./', './index.html', './logika.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './manrope-latin.woff2', './manrope-latin-ext.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(WERSJA).then(c => c.addAll(PLIKI)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== WERSJA).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// Aplikacja: najpierw sieć (nowa wersja po publikacji), bez zasięgu – z pamięci. Zapytania do GitHub API nie są przechwytywane.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(o => { const k = o.clone(); caches.open(WERSJA).then(c => c.put(r, k)); return o; })
    .catch(() => caches.match(r).then(x => x || caches.match('./index.html'))));
});
