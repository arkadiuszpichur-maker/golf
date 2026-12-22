// Service worker aplikacji SPRAWY (karteczki) – tryb offline.
// Pliki aplikacji: najpierw sieć (świeża wersja), bez sieci – kopia z pamięci. Dane (IndexedDB) i API GitHub – bez pamięci.
// Po zmianie plików aplikacji podbij WERSJA.
const WERSJA = 'sprawy-v6';
const PLIKI = ['./', './index.html', './karteczki.css', './logika.js', './synchronizacja.js', './karteczki.js',
  './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './karteczki-v2-32.png', './karteczki-v2-192.png', './karteczki-v2-512.png', './karteczki-v2-maskable-192.png', './karteczki-v2-maskable-512.png', './caveat-latin.woff2', './caveat-latin-ext.woff2',
  './nunito-sans-latin.woff2', './nunito-sans-latin-ext.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(WERSJA).then(c => c.addAll(PLIKI)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(klucze => Promise.all(klucze.filter(k => k.startsWith('sprawy-') && k !== WERSJA).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(req)
      .then(r => { if (r.ok) { const kopia = r.clone(); caches.open(WERSJA).then(c => c.put(req, kopia)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
