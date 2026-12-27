/* Dati dei locali, divisi in riquadri di 0,1 gradi: si scaricano solo quelli che servono.
   Generati da scripts/build_places.py in docs/data/. */
const Store = (() => {
  let index = null;
  const tiles = new Map();   // chiave -> Promise
  const starts = new Map();  // chiave -> Promise: arrivati i locali con gli orari, che nel file vengono prima
  const places = new Map();  // id -> locale
  let onAdd = () => {};

  // la tastiera dell'iPhone scrive ’ e non ': per la ricerca apostrofi e trattini valgono uno spazio
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’‘`´\-–\s]+/g, ' ');

  function distKm(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
  }

  async function getJson(url, options) {
    const r = await fetch(url, options);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  async function loadIndex() {
    const data = await getJson('./data/index.json', { cache: 'no-cache' });
    data.cities = data.cities.map(([name, prov, lat, lon, n, id], i) => ({ id: id ?? i, name, prov, lat, lon, n, key: plain(name), tight: plain(name).replace(/ /g, '') }));
    data.regions = data.regions.map(([name, ids]) => ({ name, cities: ids.map(i => data.cities[i]) }));
    data.byId = new Map(data.cities.map(c => [c.id, c]));
    index = data;
  }

  /* Un locale per riga: la prima parte si usa appena arriva, il resto alla fine */
  async function readTile(url, add, started) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!index.hoursFirst || !r.body || !r.body.getReader) return add(await r.json());
    const reader = r.body.getReader(), decoder = new TextDecoder(), rows = text => JSON.parse(`[${text.trim().replace(/,$/, '')}]`);
    let text = '', line = 2, split = 0; // la prima riga è "["
    for (;;) {
      const { done, value } = await reader.read();
      text += done ? decoder.decode() : decoder.decode(value, { stream: true });
      for (let end; !split && (end = text.indexOf('\n', line)) > 0; line = end + 1) if (!text.slice(line, end).includes('"hours":[')) split = line;
      if (split && started) { add(rows(text.slice(2, split))); started(); started = null; }
      if (done) break;
    }
    add(rows(text.slice(split || 2, text.lastIndexOf(']'))));
  }

  const keyOf = (lat, lon) => `${Math.floor(lat * 10)}_${Math.floor(lon * 10)}`;

  /* Chi si aggancia a uno scaricamento già partito, se quello cade ne prova uno nuovo: "Riprova" non eredita l'errore di prima */
  function loadTile(key) {
    if (!index.tiles[key]) return Promise.resolve();
    return tiles.has(key) ? tiles.get(key).catch(() => fetchTile(key)) : fetchTile(key);
  }

  function fetchTile(key) {
    if (!tiles.has(key)) {
      const add = items => {
        items.forEach(l => {
          const city = index.byId.get(l.c);
          if (!city) return; // copia vecchia di un comune che non c'è più
          delete l.c;
          l.city = city.name;
          l.prov = city.prov;
          l.tile = key;
          l.zona = zoneFor(city.name, l.latitude, l.longitude);
          l.tags = l.tags || [];
          l.address = l.address || '';
          places.set(l.id, l);
        });
        onAdd(items.filter(l => l.city));
      };
      let started;
      starts.set(key, new Promise(r => { started = r; }));
      tiles.set(key, readTile(`./data/t/${key}.json?v=${index.build || index.updated}`, add, started)
        .catch(e => { tiles.delete(key); throw e; }).finally(started));
    }
    return tiles.get(key);
  }

  /* Riquadri che toccano il cerchio */
  function keysWithin(lat, lon, km) {
    const dLat = km / 111.2, dLon = dLat / Math.cos(lat * Math.PI / 180), out = [];
    for (let y = Math.floor((lat - dLat) * 10); y <= Math.floor((lat + dLat) * 10); y++) {
      for (let x = Math.floor((lon - dLon) * 10); x <= Math.floor((lon + dLon) * 10); x++) {
        const nearLat = Math.min(Math.max(lat, y / 10), (y + 1) / 10), nearLon = Math.min(Math.max(lon, x / 10), (x + 1) / 10);
        if (index.tiles[`${y}_${x}`] && distKm(lat, lon, nearLat, nearLon) <= km) out.push(`${y}_${x}`);
      }
    }
    return out;
  }
  const loadWithin = (lat, lon, km) => Promise.all(keysWithin(lat, lon, km).map(loadTile));

  const startWithin = (lat, lon, km) => Promise.all(keysWithin(lat, lon, km).map(k => starts.get(k)));

  function keysInBounds(south, west, north, east) {
    const out = [];
    for (let y = Math.floor(south * 10); y <= Math.floor(north * 10); y++) {
      for (let x = Math.floor(west * 10); x <= Math.floor(east * 10); x++) if (index.tiles[`${y}_${x}`]) out.push(`${y}_${x}`);
    }
    return out;
  }

  /* Comuni che iniziano con il testo, poi quelli che lo contengono; i più grandi prima (l'indice è già ordinato) */
  function searchCities(text, max) {
    const q = plain(text).trim(), joined = q.replace(/ /g, ''); // "laquila"
    if (!q) return [];
    const starts = [], has = [];
    for (const c of index.cities) {
      if (c.key.startsWith(q) || c.tight.startsWith(joined)) starts.push(c);
      else if (c.key.includes(` ${q}`)) has.push(c);
    }
    return starts.concat(has).slice(0, max);
  }

  const nearestCities = (lat, lon, max) => index.cities.map(c => ({ c, d: distKm(lat, lon, c.lat, c.lon) }))
    .sort((a, b) => a.d - b.d).slice(0, max);

  return {
    plain, distKm, keyOf, loadIndex, loadTile, loadWithin, startWithin, keysWithin, keysInBounds, searchCities, nearestCities,
    city: (name, prov) => index.cities.find(c => c.name === name && (!prov || c.prov === prov)),
    get: id => places.get(id),
    all: () => [...places.values()],
    get index() { return index; },
    set onAdd(fn) { onAdd = fn; },
  };
})();
