// Service worker aplikacji Golf – tryb offline.
// Po każdej zmianie index.html podbij numer wersji, żeby telefon pobrał nową wersję.
const WERSJA = 'golf-v42';
// golf-v18: wycinki zdjęć dołków (sat/…) w osobnej, trwałej pamięci – nie kasowane przy zmianie wersji
const SAT_CACHE = 'golf-sat';
const PLIKI = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
// golf-v38: silnik sceny 3D – dodatek; brak tych plików nie blokuje instalacji nowej wersji
const DODATKI = ['./three.min.js?v=r128', './scena3d.js?v=' + WERSJA];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(WERSJA).then(c => c.addAll(PLIKI).then(() => Promise.all(DODATKI.map(u => c.add(u).catch(() => {}))))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(klucze => Promise.all(klucze.filter(k => k.startsWith('golf-') && k !== WERSJA && k !== SAT_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Czcionki Google: z pamięci podręcznej, w tle odświeżane (bez zasięgu – wersja zapisana)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(WERSJA).then(async c => {
        const zapis = await c.match(req);
        const siec = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => zapis);
        return zapis || siec;
      })
    );
    return;
  }

  // Zdjęcia dołków: najpierw pamięć (działa offline na polu), w tle odświeżenie po zmianie zdjęcia; brak – sieć i zapis
  if (url.origin === self.location.origin && url.pathname.includes('/sat/')) {
    e.respondWith(
      caches.open(SAT_CACHE).then(async c => {
        const zapis = await c.match(req);
        const siec = fetch(req.url, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
        if (zapis) { e.waitUntil(siec.catch(() => {})); return zapis; }
        return siec;
      })
    );
    return;
  }

  // Układy dołków: aplikacja sama trzyma kopię w pamięci golf-sat; tutaj tylko sieć
  if (url.origin === self.location.origin && url.pathname.endsWith('/dane/uklady.json')) return;

  // Pliki aplikacji: najpierw sieć (świeża wersja), bez zasięgu – kopia z pamięci
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req)
        .then(r => { const kopia = r.clone(); caches.open(WERSJA).then(c => c.put(req, kopia)); return r; })
        .catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
  }
});
