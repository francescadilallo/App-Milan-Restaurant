/* Prima la rete, poi la copia salvata: l'app resta aggiornata e si apre anche offline o con poco segnale */
const CACHE = 'aperto-v2', LIBS = 'aperto-librerie';
const MAX_TILES = 80;   // riquadri di dati conservati: circa 5 città
const PATIENCE = 4000;  // oltre questi millisecondi, se c'è una copia, si usa quella

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== LIBS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isTile = url => url.pathname.includes('/data/t/');

async function save(request, copy) {
  const c = await caches.open(CACHE);
  // una sola copia per file: "?v=" cambia a ogni aggiornamento
  await c.delete(request, { ignoreSearch: true });
  await c.put(request, copy);
  if (!isTile(new URL(request.url))) return;
  const tiles = (await c.keys()).filter(r => isTile(new URL(r.url))); // dal più vecchio
  await Promise.all(tiles.slice(0, -MAX_TILES).map(r => c.delete(r)));
}

async function networkFirst(e) {
  const cached = await caches.match(e.request, { ignoreSearch: true });
  // stesso riquadro, stessa data dei dati: non è cambiato
  if (cached && isTile(new URL(e.request.url)) && cached.url === e.request.url) return cached;
  const network = fetch(e.request).then(res => {
    if (res.ok) e.waitUntil(save(e.request, res.clone()).catch(() => {}));
    return res;
  });
  if (!cached) return network;
  network.catch(() => {});
  const late = new Promise(r => setTimeout(r, PATIENCE, cached));
  return Promise.race([network, late]).catch(() => cached);
}

/* Le librerie della mappa hanno la versione nell'indirizzo: basta scaricarle una volta */
async function library(request) {
  const c = await caches.open(LIBS), cached = await c.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok && res.type === 'cors') await c.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const { origin } = new URL(e.request.url);
  if (origin === self.location.origin) e.respondWith(networkFirst(e));
  else if (origin === 'https://unpkg.com' && e.request.mode === 'cors') e.respondWith(library(e.request));
});
