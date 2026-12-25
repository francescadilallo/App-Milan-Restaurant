/* Prima la rete, poi la copia salvata: l'app resta aggiornata e si apre anche offline */
const CACHE = 'aperto-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          // una sola copia per file: i riquadri cambiano "?v=" a ogni aggiornamento dei dati
          e.waitUntil(caches.open(CACHE).then(async c => {
            await c.delete(e.request, { ignoreSearch: true });
            await c.put(e.request, copy);
          }).catch(() => {}));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error())
  );
});
