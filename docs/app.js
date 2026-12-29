/* Aperto. — web app. Testi: i18n.js · dati: store.js · orari: hours.js · quartieri: zones.js */

const CATEGORIES = ['Bar', 'Caffè', 'Pasticceria', 'Ristorante', 'Pizza', 'Osteria', 'Cocktail Bar', 'Aperitivo', 'Vineria', 'Pub',
  'Gelateria', 'Panetteria', 'Street Food', 'Hamburgheria', 'Sushi', 'Rooftop'];
const PRICE = ['', '€', '€€', '€€€', '€€€€'];
const NEAR_KM = 1.5;                  // raggio di "intorno a te"
const FEW_KM = 6;                     // se lì sono pochi, fin dove cercarne altri
const HAS = { instagram: l => l.instagramHandle, facebook: l => l.facebook, site: l => safeUrl(l.websiteURL), phone: l => l.phone };
const SERVICES = ['dehor', 'asporto', 'vegetariano', 'vegano', 'senza glutine', 'accessibile'];
const RINGS = [3, 8, 15, 25, 40];     // si allarga la ricerca finché ci sono abbastanza locali
const ENOUGH = 150;
const PAGE = 20;                      // locali mostrati per sezione

/* ── Stato ── */
let dataState = 'loading';            // 'loading' | 'ready' | 'error'
let geoState = 'pending';             // 'pending' | 'granted' | 'denied'
let geoBlocked = false;               // manca il permesso, non solo il segnale
let me = null;                        // posizione dell'utente
let here = null;                      // punto da cui si cerca: {lat, lon, source: 'gps'|'city', city, km, notice}
let filterZona = null, filterOpenNow = false, searchQuery = '';
const filterCats = new Set(), filterHas = new Set(), filterTags = new Set(); // tipi (uno qualsiasi), contatti e servizi (tutti)
let openView = localStorage.getItem('mlOpenView') === 'lista' ? 'lista' : 'carte';
let currentZona = null, currentDetail = null; // currentZona: {city, name}
let detailMap = null, mainMap = null, mainMarkers = new Map(), mapSelected = null, userMarker = null, mapDirty = true;
let _searchTimer = null, _mapTimer = null, _hereToken = 0;
const _shown = { open: PAGE, opening: PAGE, unknown: PAGE, closed: PAGE };
const _scrollPos = {};
let _version = 0, _filtered = null, _filteredVersion = -1;
let _statusCache = new Map(), _statusMinute = -1;

/* ── Utilità ── */
const $ = id => document.getElementById(id);
const { t, count } = I18N;
const { plain, distKm } = Store;
const isActive = name => $(`screen-${name}`).classList.contains('active');

/* I dati arrivano da OpenStreetMap, modificabile da chiunque:
   ogni valore va neutralizzato prima di finire in innerHTML. */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ESC[c]);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const igUrl = h => `https://www.instagram.com/${encodeURIComponent(h)}/`;
const fbUrl = p => `https://www.facebook.com/${encodeURIComponent(p)}`;
const dirUrl = l => `https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`;
const googleUrl = l => `https://www.google.com/search?q=${encodeURIComponent([l.name, l.address, l.city].filter(Boolean).join(', '))}`;
// il profilo che non conosciamo: lo si cerca per nome, senza inventarlo
const igSearchUrl = l => `https://www.google.com/search?q=${encodeURIComponent(`${l.name} ${l.city} instagram`)}`;
const siteName = u => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[/?#].*$/, '');
const metaLine = parts => esc(parts.filter(Boolean).join(' · '));
const message = text => `<p class="list-message">${esc(text)}</p>`;

function formatDist(km) {
  if (km < 1) return `${Math.round(km * 100) * 10} m`;
  const n = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return `${I18N.lang === 'en' ? n : n.replace('.', ',')} km`;
}
const distOf = l => distKm(here.lat, here.lon, l.latitude, l.longitude);
const distLabel = l => formatDist(distOf(l)) + (here.source === 'gps' ? '' : ` ${t('fromCenter')}`);

function statusOf(l) {
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== _statusMinute) { _statusMinute = minute; _statusCache = new Map(); }
  let s = _statusCache.get(l.id);
  if (!s) { s = Hours.getStatus(l, plan || undefined); _statusCache.set(l.id, s); }
  return s;
}
const isOpen = l => statusOf(l).state === 'open';
const statusLabel = l => Hours.statusLabel(statusOf(l), I18N.lang, !!plan);

/* ── Quando: adesso, oppure un giorno e un'ora scelti ── */
let plan = null;                      // {y, m, d, min} in ora italiana; null = adesso
const SLOTS = { colazione: 510, pranzo: 780, aperitivo: 1110, cena: 1230, dopocena: 1380 };
const tw = key => t(plan ? `${key}Then` : key); // lo stesso testo, per adesso o per il momento scelto
const clockTime = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const dayAt = n => ({ ...Hours.shift(Hours.romeNow(), n) });
const sameDay = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;
const planDay = () => [0, 1, 2, 3, 4, 5, 6].find(n => sameDay(dayAt(n), plan));
const dayName = n => n === 0 ? t('today') : n === 1 ? t('tomorrow') : Hours.DAYS[I18N.lang][Hours.weekday(dayAt(n))];
const planDayName = () => planDay() === 0 && plan.min >= 1080 ? t('tonight') : dayName(planDay());
const planLabel = () => t('atTime', { d: planDayName(), h: clockTime(plan.min) });

function setPlan(day, min) {
  if (day === 0 && min <= Hours.romeNow().min) day = 1; // a quell'ora oggi è già passato
  plan = day == null ? null : { ...dayAt(day), min };
  planChanged();
}
function planChanged() {
  _statusMinute = -1;
  $('vicino-scroll').scrollTop = 0;
  resetShown();
  invalidate();
  syncChips();
  renderCurrent();
  if (mapSelected) showMapSheet(mapSelected);
  syncWhen();
}
/* Il momento scelto è arrivato: si torna ad "adesso" */
function dropOldPlan() {
  if (plan && (planDay() === undefined || (planDay() === 0 && plan.min <= Hours.romeNow().min))) { plan = null; planChanged(); }
}

function chooseDay(n) {
  const now = Hours.romeNow().min, min = plan ? plan.min : SLOTS.cena;
  if (n > 0 || min > now) return setPlan(n, min);
  const next = Object.values(SLOTS).find(x => x > now);
  if (next) setPlan(0, next); else setPlan(null);
}

function syncWhen() {
  const day = plan ? planDay() : null, days = $('when-days'), slots = $('when-slots'), focus = document.activeElement && document.activeElement.dataset.when;
  days.innerHTML = slots.innerHTML = '';
  const chip = (box, id, html, on, onClick) => {
    const b = addChip(box, '', onClick, { when: id });
    b.innerHTML = html;
    setPressed(b, on);
    if (focus === id) b.focus({ preventScroll: true }); // chi usa la tastiera non perde il segno
  };
  for (let n = 0; n < 7; n++) chip(days, `d${n}`, `${esc(dayName(n))}${n > 1 ? ` <small>${dayAt(n).d}</small>` : ''}`, day === n, () => chooseDay(n));
  Object.entries(SLOTS).forEach(([name, min]) => chip(slots, name, `${esc(t(name))} <small>${clockTime(min)}</small>`, !!plan && plan.min === min, () => setPlan(day || 0, min)));
  if (document.activeElement !== $('when-time')) $('when-time').value = plan ? clockTime(plan.min) : '';
  setPressed($('when-now'), !plan);
  const open = here && dataState === 'ready' ? (isActive('mappa') ? inView() : nearby().filter(x => filterZona || x.d <= NEAR_KM).map(x => x.l)).filter(isOpen).length : 0;
  $('when-show').textContent = open ? count('whenShow', open) : t('whenShowNone');
}

function bindWhen() {
  $('when-time').addEventListener('change', () => {
    const [h, m] = $('when-time').value.split(':').map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) setPlan(plan ? planDay() : 0, h * 60 + m);
  });
  $('when-time').addEventListener('blur', syncWhen);
  $('when-now').addEventListener('click', () => { setPlan(null); closeDrawer(); });
  $('when-show').addEventListener('click', closeDrawer);
}
const RANK = { open: 0, unknown: 1, holiday: 1, closed: 2 };
const byOpenThenDistance = list => list
  .map(l => ({ l, r: RANK[statusOf(l).state], d: distOf(l) }))
  .sort((a, b) => a.r - b.r || a.d - b.d).map(x => x.l);

function badgeHtml(l) {
  const { state } = statusOf(l);
  return `<span class="status ${state === 'open' || state === 'closed' ? state : 'unknown'}">${esc(statusLabel(l))}</span>`;
}

const icon = path => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
  ig: icon('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.8h.01"/>'),
  fb: icon('<path d="M10.5 21v-8H8V9.5h2.5V7c0-2.8 1.7-4.5 4.5-4.5h2V6h-1.5c-1 0-1.5.5-1.5 1.5v2h3L16.5 13H14v8z"/>'),
  web: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>'),
  dir: icon('<path d="M3 11 21 3l-8 18-2-8z"/>'),
  tel: icon('<path d="M21 16.9v2.6a2 2 0 0 1-2.2 2A18 18 0 0 1 2.5 5.2 2 2 0 0 1 4.5 3h2.6l2 5-2 1.6a14 14 0 0 0 6.3 6.3L15 14z"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  pin: icon('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  filter: icon('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  clock: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  look: icon('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
};
const heart = on => `<svg width="20" height="20" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
const favButton = l => `<button class="fav-btn" data-id="${esc(l.id)}" aria-label="${t('favorite')}: ${esc(l.name)}" aria-pressed="${favorites.has(l.id)}">${heart(favorites.has(l.id))}</button>`;

/* ── Avvio ── */
document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator && !nativeApp) navigator.serviceWorker.register('./sw.js').catch(() => {});

  const deepLink = location.hash.startsWith('#locale=');
  $('onboarding').classList.toggle('hidden', !!localStorage.getItem('mlObSeen') || deepLink);
  $('ob-start').addEventListener('click', () => {
    localStorage.setItem('mlObSeen', '1');
    $('onboarding').classList.add('hidden');
    locate(); // il permesso si chiede dopo aver spiegato a cosa serve
  });

  try {
    const f = JSON.parse(localStorage.getItem('apFilters')) || {};
    (f.cats || []).filter(c => CATEGORIES.includes(c)).forEach(c => filterCats.add(c));
    (f.has || []).filter(h => h in HAS).forEach(h => filterHas.add(h));
    (f.tags || []).filter(x => SERVICES.includes(x)).forEach(x => filterTags.add(x));
    filterOpenNow = !!f.open;
  } catch { /* filtri illeggibili */ }

  document.querySelectorAll('.filter-bar').forEach(buildFilterBar);
  buildFilterPanel();
  bindLook();
  bindTabs();
  bindSearch();
  bindWhen();
  $('fav-map').addEventListener('click', () => showFavMap());
  $('fav-share').addEventListener('click', pickList);
  $('fav-near').addEventListener('click', () => openTab('vicino'));
  $('city-btn').addEventListener('click', () => openTab('scopri'));
  $('filter-overlay').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.drawer:not(.hidden)')) closeDrawer(); });
  $('filters-clear').addEventListener('click', () => { if (canClear()) clearFilters(); else closeDrawer(); });
  $('filters-show').addEventListener('click', closeDrawer);
  bindHistory();
  bindCompare();
  bindSeen();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) comeBack(); });
  $('vicino-scroll').addEventListener('scroll', () => {
    const bar = $('cat-bar'), box = $('vicino-scroll');
    bar.classList.toggle('stuck', box.scrollTop > 0 && bar.getBoundingClientRect().top <= box.getBoundingClientRect().top + 1);
  }, { passive: true });

  localStorage.removeItem('apPhotos'); // le foto ora sono in zones.js
  Store.onAdd = refreshFavorites;
  initMainMap();
  updateFavBadge();
  tellFavorites();
  if ($('onboarding').classList.contains('hidden')) { recallSpot(); locate(); }
  start();

  // Aggiorna aperto/chiuso ogni minuto, senza disturbare chi sta scorrendo
  setInterval(() => { dropOldPlan(); invalidate(); renderCurrent(); }, 60000);
});

async function start() {
  dataState = 'loading';
  renderCurrent();
  try {
    if (!Store.index) await Store.loadIndex();
    const { updated } = Store.index;
    if (updated) $('data-credit-date').dataset.date = updated;
    showDataDate();
    decideHere();
    openDeepLink();
  } catch {
    dataState = 'error';
    renderCurrent();
  }
}

/* L'app per iPhone (ios/) apre queste stesse pagine e aggiunge window.apertoApp */
const nativeApp = window.apertoApp || null;
const SITE = 'https://aperto-app.github.io/';

/* ── Dove siamo ── */
function askGeo() {
  if (nativeApp) showToast(t('allowGeoApp'), t('settings'), nativeApp.openSettings);
  else showToast(t('allowGeo'));
}

/* L'ultima posizione (a 100 metri circa, solo sul telefono): all'apertura si parte da lì, senza aspettare quella vera */
let oldSpot = '';                     // '', 'updating' o 'stale' finché si mostrano i locali dell'ultima volta
function recallSpot() {
  const [lat, lon] = (localStorage.getItem('apSpot') || '').split(',').map(Number);
  if (!lat || !lon) return;
  me = { lat, lon };
  geoState = 'granted';
  oldSpot = 'updating';
}
function setMe({ latitude, longitude }) {
  me = { lat: latitude, lon: longitude };
  localStorage.setItem('apSpot', `${latitude.toFixed(3)},${longitude.toFixed(3)}`);
  oldSpot = '';
  showUserMarker();
}

function locate() {
  const denied = e => {
    const blocked = !e || e.code === 1;
    if (oldSpot && !blocked) { oldSpot = 'stale'; return renderCurrent(); } // meglio i locali dell'ultima volta che un'altra città
    if (blocked) localStorage.removeItem('apSpot');
    oldSpot = '';
    geoState = 'denied';
    geoBlocked = blocked;
    decideHere();
  };
  if (!navigator.geolocation) return denied();
  if (oldSpot) oldSpot = 'updating'; else geoState = 'pending';
  renderCurrent();
  // prima quella approssimativa, che arriva subito; quella precisa può metterci 10 secondi e corregge dopo
  navigator.geolocation.getCurrentPosition(pos => {
    const recalled = !!oldSpot;
    setMe(pos.coords);
    geoState = 'granted';
    _locatedAt = Date.now();
    if (recalled && here) followMe(); else decideHere();
    if (!(pos.coords.accuracy <= 30) || pos.coords.age > 20) refinePosition();
  }, denied, { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
}

/* La posizione è cambiata: si ricaricano i locali solo se serve */
function followMe() {
  // chi sta cercando, o guarda un'altra città, non va interrotto
  if (!here || here.source !== 'gps' || searchQuery || filterZona || isActive('mappa')) return renderCurrent();
  const moved = distOf({ latitude: me.lat, longitude: me.lon });
  if (moved > 0.2) return decideHere();
  if (moved > 0.02) { Object.assign(here, me); invalidate(); } // stessi locali, distanze giuste
  renderCurrent();
}

function refinePosition() {
  navigator.geolocation.getCurrentPosition(pos => {
    setMe(pos.coords);
    followMe();
  }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 });
}

/* Si riapre l'app dopo un po': orari aggiornati e, se ci si è spostati, locali del posto nuovo */
let _locatedAt = 0;
function comeBack() {
  applyTextSize();
  dropOldPlan();
  invalidate();
  renderCurrent();
  if (nativeApp && geoState === 'denied') return locate(); // magari l'ha appena attivata nelle Impostazioni
  if (geoState !== 'granted' || Date.now() - _locatedAt < 2 * 60000) return;
  _locatedAt = Date.now();
  refinePosition();
}

/* Parte dalla posizione; se manca, o si è all'estero, dall'ultima città scelta (o Milano) */
function decideHere(force) {
  if (!Store.index) return;
  if (here && here.source === 'city' && !here.notice && !force) return renderCurrent(); // l'ha scelta l'utente
  if (geoState === 'pending') return renderCurrent();
  if (geoState === 'granted' && Store.keysWithin(me.lat, me.lon, 30).length) {
    return setHere({ ...me, source: 'gps', city: Store.nearestCities(me.lat, me.lon, 1)[0].c });
  }
  const [name, prov] = (localStorage.getItem('apCity') || 'Milano|MI').split('|');
  const city = Store.city(name, prov) || Store.city('Milano', 'MI');
  setHere({ lat: city.lat, lon: city.lon, source: 'city', city, notice: geoState === 'denied' ? 'geoDenied' : 'geoAbroad' });
}

const cityId = c => `${c.name}|${c.prov}`;
function recentCities() {
  try { return JSON.parse(localStorage.getItem('apRecent')) || []; } catch { return []; }
}

function chooseCity(city) {
  localStorage.setItem('apCity', cityId(city));
  localStorage.setItem('apRecent', JSON.stringify([cityId(city), ...recentCities().filter(x => x !== cityId(city))].slice(0, 6)));
  setHere({ lat: city.lat, lon: city.lon, source: 'city', city });
  openTab('vicino');
  $('vicino-scroll').scrollTop = 0;
}

async function setHere(next) {
  const token = ++_hereToken;
  here = { ...next, km: 0 };
  _early = false;
  filterZona = null;
  setQuery('');
  dataState = 'loading';
  resetShown();
  invalidate();
  syncChips();
  deselect();
  if (mainMap && !favOnly) mainMap.setView([here.lat, here.lon], 15, { animate: false });
  renderCurrent();
  for (const km of RINGS) {
    try {
      const all = Store.loadWithin(here.lat, here.lon, km);
      if (!here.km) await showEarly(all, token, km);
      await all;
    } catch {
      if (token === _hereToken && (!here.km || _early)) { _early = false; here.km = 0; dataState = 'error'; renderCurrent(); }
      return;
    }
    if (token !== _hereToken) return; // nel frattempo si è cambiata città
    _early = false;
    here.km = km;
    dataState = 'ready';
    if (here.source === 'gps') { here.city = cityAround() || here.city; syncChips(); }
    invalidate();
    const found = nearby().length;
    if (found || km === RINGS[RINGS.length - 1]) renderCurrent();
    if (km >= 8 && found >= ENOUGH) break;
  }
}

/* Con poca rete il resto dei locali tarda: intanto si mostrano gli aperti, che arrivano per primi */
async function showEarly(all, token, km) {
  let complete = false;
  const end = all.then(() => { complete = true; }, () => { complete = true; });
  await Promise.race([end, Store.startWithin(here.lat, here.lon, km)]);
  await Promise.race([end, new Promise(r => setTimeout(r, 120))]);
  if (complete || token !== _hereToken) return;
  here.km = km;
  dataState = 'ready';
  invalidate();
  if (nearby().some(x => x.d <= NEAR_KM && isOpen(x.l))) {
    if (here.source === 'gps') { here.city = cityAround() || here.city; syncChips(); }
    _early = true;
    renderCurrent();
  } else { dataState = 'loading'; here.km = 0; }
}
let _early = false;                   // mancano ancora i locali senza orari

/* Il comune del locale più vicino: più preciso della distanza dal centro dei comuni */
function cityAround() {
  let best = null, d = Infinity;
  Store.all().forEach(l => { const x = distOf(l); if (x < d) { d = x; best = l; } });
  return best && d < 5 ? Store.city(best.city, best.prov) : null;
}

/* I quartieri della città in cui si cerca, se li abbiamo */
const zonesHere = () => (here && ZONES[here.city.name]) || null;
const inZone = (l, city, zona) => l.zona === zona && l.city === city;

/* Sceglie un quartiere: carica i suoi locali (può essere dall'altra parte della città) e ci porta la mappa */
async function setZone(zona) {
  filterZona = zona;
  resetShown();
  filtersChanged();
  $('vicino-scroll').scrollTop = 0;
  const at = zona && zonesHere()[zona];
  if (!at) return;
  if (mainMap) mainMap.setView([at[0], at[1]], 15, { animate: false });
  await loadZone(at);
}
async function loadZone(at) {
  try { await Store.loadWithin(at[0], at[1], ZONE_KM); invalidate(); renderCurrent(); } catch { showToast(t('loadError')); }
}

/* ── Link condivisi: #locale=<id>@<riquadro> ── */
function hereFrom(l) {
  if (here) return; // aperto dal link prima di sapere dove si è
  const city = Store.city(l.city, l.prov);
  here = { lat: city.lat, lon: city.lon, source: 'city', city, km: 0, notice: 'geoDenied' };
}

async function openDeepLink() {
  if (!Store.index) return;
  if (location.hash.startsWith('#lista=')) return openSharedList();
  if (!location.hash.startsWith('#locale=')) return;
  let id = '', tile = '';
  try { [id, tile] = decodeURIComponent(location.hash.slice(8)).split('@'); } catch { /* link malformato */ }
  try {
    if (!Store.get(id)) await (tile ? Store.loadTile(tile) : Store.loadWithin(45.4642, 9.19, 10)); // i vecchi link erano solo di Milano
  } catch { /* si avvisa sotto */ }
  const l = Store.get(id);
  if (!l) return showToast(t('notFound'));
  hereFrom(l);
  if (!(isActive('detail') && currentDetail === l)) showDetail(l, false);
}

function renderCurrent() {
  renderHead();
  if (isActive('vicino')) renderVicino();
  else if (isActive('scopri')) renderCities();
  else if (isActive('zona')) renderZona();
  else if (isActive('preferiti')) renderFav();
  else if (isActive('mappa')) refreshMap();
  else if (isActive('detail') && currentDetail) { $('detail-hero').outerHTML = heroHtml(currentDetail); renderCompare(); }
}

/* ── Filtri ── */
function invalidate() { _version++; mapDirty = true; }
function resetShown() { _shown.open = _shown.opening = _shown.unknown = _shown.closed = PAGE; }

function filtersChanged() {
  favOnly = null;
  localStorage.setItem('apFilters', JSON.stringify({ cats: [...filterCats], has: [...filterHas], tags: [...filterTags], open: filterOpenNow }));
  resetShown();
  invalidate();
  if (mapSelected && !filtered().includes(mapSelected)) deselect();
  syncChips();
  renderCurrent();
}

function searchText(l) {
  if (!l._search) {
    l._search = plain([l.name, l.categoria, I18N.catEn(l.categoria), l.zona, l.address, l.city, ...l.tags].join(' '));
  }
  return l._search;
}

let favOnly = null; // la mappa aperta da Preferiti mostra solo questi

/* Tutti i locali caricati che passano i filtri */
function filtered() {
  if (_version === _filteredVersion) return _filtered;
  const words = searchQuery.split(/\s+/).map(plain).filter(w => w.trim()); // "d'oro" resta una parola sola
  _filteredVersion = _version;
  if (favOnly) return (_filtered = favOnly.filter(l => favorites.has(l.id)));
  _filtered = Store.all().filter(l =>
    (!filterZona || inZone(l, here.city.name, filterZona)) &&
    (!filterCats.size || filterCats.has(l.categoria)) &&
    [...filterHas].every(h => HAS[h](l)) &&
    [...filterTags].every(x => l.tags.includes(x)) &&
    words.every(w => searchText(l).includes(w)) &&
    (!filterOpenNow || isOpen(l)));
  return _filtered;
}

/* ...e che stanno nel raggio di ricerca (un quartiere vale tutto), dal più vicino */
const nearby = () => filtered().map(l => ({ l, d: distOf(l) })).filter(x => filterZona || x.d <= here.km).sort((a, b) => a.d - b.d);

function setQuery(text) {
  searchQuery = text.trim();
  ['search-input', 'map-input'].forEach(id => { if ($(id).value.trim() !== searchQuery) $(id).value = searchQuery; });
}

function bindSearch() {
  const later = fn => () => { clearTimeout(_searchTimer); _searchTimer = setTimeout(fn, 150); };
  ['search-input', 'map-input'].forEach(id => $(id).addEventListener('input', later(() => { setQuery($(id).value); filtersChanged(); })));
  $('city-input').addEventListener('input', later(renderCities));
  // "Cerca" sulla tastiera del telefono la chiude e lascia vedere i risultati
  ['search-input', 'city-input'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $(id).blur(); }));
  // sulla mappa il nome di una città ci porta lì
  $('map-input').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const text = $('map-input').value.trim(), english = I18N.cityByEn(text)[0];
    const city = Store.index && text && (Store.searchCities(text, 1)[0] || (english && Store.city(english)));
    $('map-input').blur();
    if (!city || !mainMap || (plain(city.name) !== plain(text) && !english)) return;
    clearTimeout(_searchTimer);
    setQuery('');
    filtersChanged();
    mainMap.setView([city.lat, city.lon], 15);
  });
}

const toggle = (set, v) => { if (!set.delete(v)) set.add(v); filtersChanged(); };
const toggleOpen = () => { filterOpenNow = !filterOpenNow; filtersChanged(); };

function addChip(parent, cls, onClick, data = {}) {
  const b = document.createElement('button');
  b.className = `cat-chip ${cls}`;
  Object.assign(b.dataset, data);
  b.addEventListener('click', onClick);
  parent.appendChild(b);
  return b;
}

/* La stessa barra sta sopra l'elenco e sopra la mappa */
function buildFilterBar(bar) {
  if (bar.id === 'map-bar') addChip(bar, 'fav-chip active', () => { favOnly = null; mapDirty = true; filtersChanged(); });
  addChip(bar, 'all-chip', () => openPanel('filters-drawer'));
  addChip(bar, 'when-chip', () => { syncWhen(); openPanel('when-drawer'); });
  addChip(bar, 'me-chip', () => decideHere(true));
  addChip(bar, '', () => toggle(filterHas, 'instagram'), { has: 'instagram' });
  addChip(bar, 'zone-chip', () => { if (filterZona) setZone(null); else openZones(); });
  addChip(bar, 'open-now-chip', toggleOpen);
  CATEGORIES.forEach(name => addChip(bar, '', () => toggle(filterCats, name), { cat: name }));
}

function buildFilterPanel() {
  const box = $('filters-options');
  const group = key => {
    const p = document.createElement('p'), d = document.createElement('div');
    p.className = 'drawer-label';
    p.dataset.t = key;
    d.className = 'drawer-options';
    box.append(p, d);
    return d;
  };
  addChip(group('when'), 'open-now-chip', toggleOpen);
  const cats = group('kind'), has = group('contacts'), services = group('services');
  CATEGORIES.forEach(name => addChip(cats, '', () => toggle(filterCats, name), { cat: name }));
  Object.keys(HAS).forEach(h => addChip(has, '', () => toggle(filterHas, h), { has: h }));
  SERVICES.forEach(x => addChip(services, '', () => toggle(filterTags, x), { service: x }));
}

const setPressed = (el, on) => { el.classList.toggle('active', on); el.setAttribute('aria-pressed', on); };
const capital = s => s[0].toUpperCase() + s.slice(1);

const activeFilters = () => filterCats.size + filterHas.size + filterTags.size + filterOpenNow;

function syncChips() {
  const n = activeFilters();
  const each = (sel, text, on) => document.querySelectorAll(sel).forEach(b => { b.textContent = text(b); setPressed(b, on(b)); });
  document.querySelectorAll('.all-chip').forEach(b => {
    b.innerHTML = `${ICONS.filter}${esc(t('filters'))}${n ? `<b>${n}</b>` : ''}`;
  });
  document.querySelectorAll('.when-chip').forEach(b => {
    b.innerHTML = `${ICONS.clock}${esc(plan ? `${planDayName()} ${clockTime(plan.min)}` : t('when'))}`;
    setPressed(b, !!plan);
  });
  const favChip = document.querySelector('.fav-chip');
  favChip.hidden = !favOnly;
  favChip.textContent = `${t('tabFav')} ✕`;
  document.querySelectorAll('.me-chip').forEach(b => {
    b.innerHTML = `${ICONS.dir}${esc(t('backToMe'))}`;
    b.hidden = b.parentElement.id === 'map-bar' || !(here && here.source === 'city' && geoState === 'granted' && !here.notice);
  });
  each('.zone-chip', () => filterZona ? `${I18N.zoneName(filterZona)} ✕` : t('zone'), () => !!filterZona);
  document.querySelectorAll('.zone-chip').forEach(b => { b.hidden = !zonesHere(); });
  each('.open-now-chip', () => tw('openNow'), () => filterOpenNow);
  each('[data-cat]', b => I18N.cat(b.dataset.cat), b => filterCats.has(b.dataset.cat));
  each('[data-has]', b => ({ facebook: 'Facebook' })[b.dataset.has] || t(b.dataset.has), b => filterHas.has(b.dataset.has));
  each('[data-service]', b => capital(I18N.tag(b.dataset.service)), b => filterTags.has(b.dataset.service));
  $('filters-clear').textContent = t(canClear() ? 'clearAll' : 'close'); // senza filtri non c'è niente da azzerare
  if (here && dataState === 'ready') $('filters-show').textContent = count('showN', isActive('mappa') ? inView().length : nearby().length);
}

const canClear = () => !!(activeFilters() || filterZona || searchQuery);

function clearFilters() {
  filterZona = null; filterOpenNow = false;
  [filterCats, filterHas, filterTags].forEach(s => s.clear());
  setQuery('');
  filtersChanged();
}

/* ── Tempo che resta prima della chiusura ── */
const closingSoon = s => s.state === 'open' && !s.allDay && s.closesIn <= 45;

// barra piena = almeno 8 ore davanti
const timeBar = s => `<span class="left" aria-hidden="true"><i style="width:${s.allDay ? 100 : Math.max(3, Math.min(100, s.closesIn / 4.8))}%"></i></span>`;

/* ── Scheda in lista ── */
function quickLinks(l) {
  const web = !!l.instagramHandle + !!safeUrl(l.websiteURL) + !!l.facebook; // al massimo tre tasti: con pochi link c'è posto per il telefono
  const link = (href, svg, text) =>
    `<a class="quick-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${text}: ${esc(l.name)}">${svg}${text}</a>`;
  return `<div class="quick-links">
    ${l.instagramHandle ? link(igUrl(l.instagramHandle), ICONS.ig, t('instagram')) : ''}
    ${safeUrl(l.websiteURL) ? link(l.websiteURL, ICONS.web, t('site')) : ''}
    ${l.facebook && !(l.instagramHandle && safeUrl(l.websiteURL)) ? link(fbUrl(l.facebook), ICONS.fb, 'Facebook') : ''}
    ${l.phone && web < 2 ? `<a class="quick-link" href="tel:${esc(l.phone)}" aria-label="${t('call')}: ${esc(l.name)}">${ICONS.tel}${t('call')}</a>` : ''}
    ${link(dirUrl(l), ICONS.dir, t('directions'))}
    ${!web && !l.phone ? link(googleUrl(l), ICONS.search, t('google')) : ''}
  </div>`;
}

const cityUnlessHere = l => l.city && l.city !== here.city.name ? I18N.city(l.city) : '';
const zoneOf = l => l.zona && l.zona !== OTHER_ZONE ? l.zona : '';

const rowMeta = l => metaLine([noteOf(l), formatDist(distOf(l)), I18N.cat(l.categoria), PRICE[l.priceRange || 0], l.address, cityUnlessHere(l)]);
function makeLocaleItem(l) {
  const div = document.createElement('div'), s = statusOf(l), open = s.state === 'open';
  div.className = 'locale-item';
  div.place = l;
  if (closingSoon(s)) div.classList.add('soon');
  div.innerHTML = `
    <button class="locale-open">
      <span class="locale-name">${esc(l.name)}</span>
      <span class="locale-meta">${rowMeta(l)}</span>
      ${open ? `<span class="time-left">${esc(Hours.timeLeft(s, I18N.lang, !!plan))}</span>${timeBar(s)}` : badgeHtml(l)}
    </button>
    ${favButton(l)}
    ${quickLinks(l)}`;
  div.querySelector('.locale-open').addEventListener('click', () => showDetail(l));
  div.querySelector('.fav-btn').addEventListener('click', () => toggleFav(l));
  return div;
}

function appendItems(el, items) {
  const frag = document.createDocumentFragment();
  items.forEach(l => frag.appendChild(makeLocaleItem(l)));
  el.appendChild(frag);
}

function moreButton(text, onClick) {
  const b = document.createElement('button');
  b.className = 'btn load-more-btn';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

const retry = () => { if (Store.index && here) setHere(here); else start(); };

/* Mostra stato di caricamento/errore; true se i dati non sono pronti */
function notReady(el) {
  if (dataState === 'error') {
    el.innerHTML = message(t('loadError'));
    el.appendChild(moreButton(t('retry'), retry));
    return true;
  }
  if (!here || dataState === 'loading') {
    el.innerHTML = message(t(!here && geoState === 'pending' ? 'locating' : 'loading'));
    return true;
  }
  return false;
}

/* ── Vicino ── */
/* "Aperto a Bologna", "Aperto ad Ancona" */
const openIn = (city, shown = city) => t(I18N.lang === 'it' && /^a/i.test(city) ? 'openInA' : 'openIn', { city: shown });

function renderHead() {
  const { min } = Hours.romeNow(), h = Math.floor(min / 60), m = min % 60, mm = String(m).padStart(2, '0');
  $('clock').textContent = plan ? `${planLabel()}.` : h === 0 ? t(m ? 'clock0m' : 'clock0', { m: I18N.lang === 'en' ? mm : m }) : h === 1 ? t('clock1', { m: mm }) : t('clock', { h, m: mm });
  $('city-btn').innerHTML = here ? `<span>${esc(openIn(I18N.city(here.city.name), '\u0001')).replace('\u0001', `<u>${esc(I18N.city(here.city.name))}</u>`)}.</span>` : '<span>Aperto.</span>';
  $('city-btn').setAttribute('aria-label', here ? `${openIn(I18N.city(here.city.name))}. ${t('changeCity')}` : t('changeCity'));
}

function renderVicino() {
  const list = $('vicino-list'), banner = $('geo-banner'), subtitle = $('vicino-subtitle');
  const scroll = $('vicino-scroll').scrollTop, deck = list.querySelector('.deck'), deckScroll = deck ? deck.scrollLeft : 0;
  banner.classList.add('hidden');
  subtitle.textContent = t('looking');
  if (notReady(list)) return;

  if (here.notice) {
    banner.classList.remove('hidden');
    banner.innerHTML = `${esc(t(here.notice, { city: I18N.city(here.city.name) }))} <button class="retry-geo-btn">${t('changeCity')}</button>${here.notice === 'geoDenied' ? ` <button class="retry-geo-btn">${t('retry')}</button>` : ''}`;
    const [change, again] = banner.querySelectorAll('button');
    change.addEventListener('click', () => openTab('scopri'));
    if (again) again.addEventListener('click', nativeApp && geoBlocked ? askGeo : locate);
  }

  if (!here.notice && here.source === 'gps' && oldSpot) {
    banner.classList.remove('hidden');
    banner.innerHTML = oldSpot === 'stale' ? `${esc(t('spotStale'))} <button class="retry-geo-btn">${t('retry')}</button>` : esc(t('spotUpdating'));
    if (oldSpot === 'stale') banner.querySelector('button').addEventListener('click', locate);
  }

  const close = x => filterZona || x.d <= NEAR_KM;
  const groups = { open: [], opening: [], unknown: [], closed: [] };
  nearby().forEach(x => {
    const { state, opensIn } = statusOf(x.l);
    groups[state === 'holiday' ? 'unknown' : state === 'closed' && opensIn <= 60 && close(x) ? 'opening' : state].push(x);
  });
  // nei festivi, prima chi è a due passi e di solito a quest'ora è aperto
  const likely = x => close(x) && !!statusOf(x.l).usually;
  if (groups.unknown.some(likely)) groups.unknown = [...groups.unknown.filter(likely), ...groups.unknown.filter(x => !likely(x))];
  const near = groups.open.filter(close), toCheck = groups.unknown.filter(close).length;
  const where = filterZona ? t(filterZona === OTHER_ZONE ? 'whereOther' : 'whereZone', { z: filterZona }) : t(here.source === 'gps' ? 'whereMe' : 'whereCity');
  // nessun aperto certo a due passi: si dice la cosa più utile; "orari da verificare" lo spiega già l'elenco
  const first = groups.open.find(x => x.d <= FEW_KM);
  subtitle.textContent = near.length ? count('nearOpen', near.length, { where }) : groups.opening.length ? count('nearOpening', groups.opening.length, { where })
    : first ? t('nearFirst', { d: formatDist(first.d) }) : toCheck ? count('nearAll', toCheck, { where }) : t('nearNone', { where });

  list.innerHTML = '';
  // Gli aperti lontani non devono coprire quelli dietro l'angolo senza orari
  const go = cityFromSearch();
  if (go) list.appendChild(cityRow(go, null, t('goTo', { city: I18N.city(go.name) })));
  const few = !filterZona && near.length < 3, openList = filterOpenNow || searchQuery ? groups.open : few ? groups.open.filter(x => x.d <= FEW_KM) : near;
  const festivo = groups.unknown.some(x => statusOf(x.l).state === 'holiday');
  section(list, 'open', openList, few && openList.length ? t('fewOpen') : '');
  section(list, 'opening', groups.opening, '');
  section(list, 'unknown', groups.unknown, tw(festivo ? 'noteHoliday' : 'noteUnknown'));
  section(list, 'closed', groups.closed, '');
  _rows = [openList, groups.opening, groups.unknown, groups.closed].flat().map(x => x.l);
  if (_early) list.insertAdjacentHTML('beforeend', message(t('loading')));
  if (!groups.open.length && !groups.opening.length && !groups.unknown.length && !groups.closed.length) {
    list.insertAdjacentHTML('beforeend', message(filterOpenNow ? tw('noOpen') : t('noResults')));
    if (canClear()) list.appendChild(moreButton(t('clearFilters'), clearFilters));
  }
  $('vicino-scroll').scrollTop = scroll;
  const newDeck = list.querySelector('.deck');
  if (newDeck) newDeck.scrollLeft = deckScroll;
}

/* Chi scrive il nome di una città nella ricerca dei locali di solito vuole andarci */
function cityFromSearch() {
  const text = plain(searchQuery);
  if (text.length < 3) return null;
  const english = I18N.cityByEn(text)[0], c = (english && Store.city(english)) || Store.searchCities(text, 1)[0];
  if (!c || c === here.city) return null;
  const exact = c.key === text || plain(I18N.cityKeys(c.name)) === text;
  return exact || (text.length > 3 && c.n >= 300 && c.key.startsWith(text)) ? c : null;
}

const SECTION = { open: 'secOpen', opening: 'secOpening', unknown: 'secUnknown', closed: 'secClosed' };
function section(list, key, items, note) {
  if (!items.length) return;
  const head = document.createElement('div');
  head.className = `section-head ${key}`;
  head.innerHTML = `<h2>${key === 'open' || key === 'closed' ? tw(SECTION[key]) : t(SECTION[key])} <span>${items.length.toLocaleString(I18N.lang)}</span></h2>${note ? `<p>${esc(note)}</p>` : ''}`;
  list.appendChild(head);
  let target = list;
  if (key === 'open' && !searchQuery) { // quando si cerca, l'elenco è più veloce da leggere
    const cards = openView === 'carte';
    const b = document.createElement('button');
    b.className = 'view-btn';
    b.textContent = t(cards ? 'showList' : 'showCards');
    b.addEventListener('click', () => {
      openView = cards ? 'lista' : 'carte';
      localStorage.setItem('mlOpenView', openView);
      renderVicino();
    });
    head.querySelector('h2').after(b);
    if (cards) {
      target = document.createElement('div');
      target.className = 'deck';
      list.appendChild(target);
    }
  }
  appendItems(target, items.slice(0, _shown[key]).map(x => x.l));
  if (items.length > _shown[key]) {
    target.appendChild(moreButton(t('more'), () => { _shown[key] += PAGE * 2; renderVicino(); }));
  }
}

/* ── Città ── */
function photoCard(photo, name, lines, onClick) {
  const card = document.createElement('button');
  card.className = 'zone-card';
  card.innerHTML = `
    <span class="zone-photo">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" />` : ICONS.pin}</span>
    <span class="zone-name">${esc(name)}</span>${lines}`;
  const img = card.querySelector('img');
  if (img) img.addEventListener('error', () => { img.parentElement.innerHTML = ICONS.pin; });
  card.addEventListener('click', onClick);
  return card;
}

function cityRow(c, d, label) {
  const b = document.createElement('button');
  b.className = 'city-row';
  b.innerHTML = `<span><b>${esc(label || I18N.city(c.name))}</b> <small>${esc(c.prov)}</small></span><span>${metaLine([count('places', c.n), d != null && formatDist(d)])}</span>`;
  b.addEventListener('click', () => chooseCity(c));
  return b;
}

const _openRegions = new Set();
let _homeRegion = null;

function renderCities() {
  const list = $('city-list'), scroll = list.scrollTop, text = $('city-input').value.trim();
  if (!Store.index) { if (dataState === 'error') notReady(list); else list.innerHTML = message(t('loading')); return; }
  const railScroll = {};
  list.querySelectorAll('.rail').forEach(x => { railScroll[x.dataset.rail] = x.scrollLeft; });
  list.innerHTML = '';
  const title = (key, vars) => { const h = document.createElement('h2'); h.className = 'group-title'; h.textContent = t(key, vars); list.appendChild(h); };
  const rail = (key, cards, vars) => {
    if (!cards.length) return;
    title(key, vars);
    const el = document.createElement('div');
    el.className = 'rail';
    el.dataset.rail = key;
    el.append(...cards);
    list.appendChild(el);
    el.scrollLeft = railScroll[key] || 0;
  };

  if (text) {
    const english = I18N.cityByEn(text).map(n => Store.city(n)).filter(Boolean); // "Rome", "Florence"
    const found = [...new Set([...english, ...Store.searchCities(text, 40)])];
    found.forEach(c => list.appendChild(cityRow(c)));
    if (!found.length) list.innerHTML = message(t('noResults'));
    return;
  }

  if (here) {
    const open = Store.all().filter(l => l.city === here.city.name && l.prov === here.city.prov && isOpen(l)).length;
    const card = document.createElement('button');
    card.className = 'here-card';
    card.innerHTML = `<span>${esc(t(here.source === 'gps' ? 'youAreHere' : 'lookingAt'))}</span><b>${esc(I18N.city(here.city.name))}</b>
      <span>${metaLine([count('places', here.city.n), open && count(plan ? 'open' : 'openNowN', open)])}</span>`;
    card.addEventListener('click', () => openTab('vicino'));
    list.appendChild(card);
  }
  if (!here || here.source !== 'gps') {
    const mine = document.createElement('button');
    mine.className = 'btn';
    mine.innerHTML = `${ICONS.dir}${esc(t('myPosition'))}`;
    mine.addEventListener('click', () => {
      if (geoState === 'granted') { decideHere(true); openTab('vicino'); }
      else { if (geoState === 'denied' && geoBlocked) askGeo(); locate(); }
    });
    list.appendChild(mine);
  }

  // città già viste e città dei preferiti
  const favs = {};
  savedPlaces().forEach(l => { const id = `${l.city}|${l.prov}`; favs[id] = (favs[id] || 0) + 1; });
  const yours = [...new Set([...recentCities(), ...Object.keys(favs).sort((a, b) => favs[b] - favs[a])])]
    .filter(id => !here || id !== cityId(here.city)).map(id => [id, Store.city(...id.split('|'))]).filter(x => x[1]).slice(0, 10);
  rail('yourCities', yours.map(([id, c]) => {
    const b = document.createElement('button');
    b.className = 'cat-chip your-city';
    b.innerHTML = `${esc(I18N.city(c.name))}${favs[id] ? `<span>${heart(true)}${favs[id]}</span>` : ''}`;
    b.addEventListener('click', () => chooseCity(c));
    return b;
  }));

  if (zonesHere() && dataState === 'ready') {
    const by = {}, city = here.city.name;
    Store.all().forEach(l => { if (l.city === city) (by[l.zona] = by[l.zona] || []).push(l); });
    const zones = Object.entries(zonesHere()).map(([name, z]) => ({ name, photo: photoUrl(z[2]), d: distKm(here.lat, here.lon, z[0], z[1]) })).sort((a, b) => a.d - b.d);
    rail('districts', [...zones, { name: OTHER_ZONE }].map(({ name, photo }) => {
      const items = by[name] || [], open = items.filter(isOpen).length;
      return photoCard(photo, I18N.zoneName(name),
        `<span class="zone-count${open ? ' open' : ''}">${open ? count('open', open) : items.length ? count('places', items.length) : ''}</span>`, () => showZona(city, name));
    }), { city: I18N.city(city) });
  }
  if (here) {
    // non i paesi più vicini in assoluto, ma quelli dove vale la pena andare: tanti locali e poca strada
    const around = Store.nearestCities(here.lat, here.lon, 400).filter(x => x.c !== here.city && x.d <= 60)
      .sort((a, b) => b.c.n / (b.d + 8) - a.c.n / (a.d + 8)).slice(0, 5);
    if (around.length) title('around');
    around.sort((a, b) => a.d - b.d).forEach(({ c, d }) => list.appendChild(cityRow(c, d)));
  }
  rail('bigCities', BIG_CITIES.map(([name, prov, photo]) => ({ c: Store.city(name, prov), photo: photoUrl(photo) })).filter(({ c }) => c && !(here && c === here.city))
    .map(({ c, photo }) => photoCard(photo, I18N.city(c.name), `<span class="zone-count">${count('places', c.n)}</span>`, () => chooseCity(c))));

  title('capitals');
  const home = here && Store.index.regions.find(r => r.cities.some(c => c.prov === here.city.prov));
  if (home && home.name !== _homeRegion) { _homeRegion = home.name; _openRegions.add(home.name); }
  [...Store.index.regions].sort((a, b) => (b === home) - (a === home)).forEach(r => {
    const d = document.createElement('details');
    d.className = 'region';
    d.innerHTML = `<summary>${esc(I18N.region(r.name))}</summary>`;
    r.cities.forEach(c => d.appendChild(cityRow(c)));
    d.open = _openRegions.has(r.name);
    d.addEventListener('toggle', () => _openRegions[d.open ? 'add' : 'delete'](r.name));
    list.appendChild(d);
  });
  list.scrollTop = scroll;
}

/* ── Quartiere ── */
let _zonaShown = 60;
function showZona(city, name, push = true) {
  if (push) saveScroll();
  currentZona = { city, name };
  _zonaShown = 60;
  $('zona-list').scrollTop = 0;
  showScreen('zona');
  if (push) remember({ zona: currentZona });
  renderZona();
  const at = ZONES[city][name];
  if (at) loadZone(at);
}

/* Tutti i locali del quartiere: i filtri di "Vicino" qui non si vedono, quindi non valgono */
function renderZona() {
  if (currentZona.list) return renderList();
  const list = $('zona-list'), scroll = list.scrollTop, { city, name } = currentZona, at = ZONES[city][name];
  $('zona-title').textContent = I18N.zoneName(name);
  if (!here) { list.innerHTML = message(t('loading')); return; }
  const items = byOpenThenDistance(Store.all().filter(l => inZone(l, city, name))), open = items.filter(isOpen).length;
  $('zona-count').textContent = [I18N.city(city), items.length && count('places', items.length), open && count(plan ? 'open' : 'openNowN', open)].filter(Boolean).join(' · ');
  list.innerHTML = `${at && at[2] ? `<img class="zona-photo" src="${esc(photoUrl(at[2]))}" alt="" />` : ''}
    <p class="zona-desc">${esc(at ? at[I18N.lang === 'en' ? 4 : 3] : t('otherZones', { city: I18N.city(city) }))}</p>
    <div class="btn-row"><button class="btn solid">${ICONS.search}${t('searchHere')}</button>${at && mainMap ? `<button class="btn">${ICONS.pin}${t('tabMap')}</button>` : ''}</div>
    ${items.length ? '' : message(t('noResults'))}`;
  const photo = list.querySelector('img'), [search, map] = list.querySelectorAll('.btn-row .btn');
  if (photo) photo.addEventListener('error', () => photo.remove());
  const go = tab => () => {
    if (here.city.name !== city) chooseCity(Store.city(city));
    openTab(tab);
    setZone(name);
  };
  search.addEventListener('click', go('vicino'));
  if (map) map.addEventListener('click', go('mappa'));
  _rows = items;
  appendItems(list, items.slice(0, _zonaShown));
  if (items.length > _zonaShown) list.appendChild(moreButton(t('more'), () => { _zonaShown += 60; renderZona(); }));
  list.scrollTop = scroll;
}

/* ── Condividi, avvisi, scorrimento ── */
// sempre l'indirizzo ufficiale, anche da chi usa ancora quello vecchio; in prova resta quello locale
const linkTo = hash => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.href.split('#')[0] : SITE) + hash;
const shareLocale = l => share(l.name, [`${l.name} — ${I18N.city(l.city)}`, l.address].filter(Boolean).join('\n'), linkTo(placeHash(l)));
async function share(title, text, url) {
  try {
    if (navigator.share) await navigator.share({ title, text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); showToast(t('copied')); }
  } catch (e) {
    if (e.name !== 'AbortError') showToast(t('shareFail'));
  }
}

let _toastTimer = null;
function showToast(msg, action, onAction) {
  const el = $('toast');
  el.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.addEventListener('click', () => { el.classList.remove('show'); onAction(); });
    el.appendChild(b);
  }
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2500);
}

const SCROLLERS = { vicino: 'vicino-scroll', scopri: 'city-list', zona: 'zona-list', preferiti: 'fav-list' };
const activeScreen = () => document.querySelector('.screen.active').id.slice(7);
function saveScroll() { const s = activeScreen(); if (SCROLLERS[s]) _scrollPos[s] = $(SCROLLERS[s]).scrollTop; }
function restoreScroll(screen) { if (SCROLLERS[screen] && _scrollPos[screen] != null) $(SCROLLERS[screen]).scrollTop = _scrollPos[screen]; }

/* ── Cronologia ──
   Ogni schermata è una voce: il tasto indietro del telefono (o il gesto) torna alla precedente, invece di uscire. */
let _nav = { screen: 'vicino', depth: 0 };
const placeHash = l => '#locale=' + encodeURIComponent(l.tile ? `${l.id}@${l.tile}` : l.id);

function remember(extra = {}, replace = false, depth = replace ? 0 : _nav.depth + 1) {
  _nav = { screen: activeScreen(), depth, ...extra };
  const url = extra.hash || location.pathname + location.search;
  try { history[replace ? 'replaceState' : 'pushState'](_nav, '', url); } catch { _nav.depth = 0; /* file:// */ }
}

function bindHistory() {
  if (!location.hash) remember({}, true);
  const back = () => { if (_nav.depth > 0) history.back(); else openTab('vicino', true); };
  $('back-from-zona').addEventListener('click', back);
  $('back-from-detail').addEventListener('click', back);
  window.addEventListener('hashchange', openDeepLink);
  window.addEventListener('popstate', e => {
    if (document.querySelector('.drawer:not(.hidden)')) { // prima si chiude il pannello
      closeDrawer();
      try { history.pushState(_nav, '', _nav.hash || location.pathname + location.search); } catch { /* file:// */ }
      return;
    }
    if (!e.state) return; // un link #locale= aperto a mano: ci pensa hashchange
    _nav = e.state;
    const { screen, place, zona, fav } = _nav, l = place && Store.get(place);
    if (screen !== 'mappa' || !fav) leaveFavMap();
    if (screen === 'detail') { if (l) showDetail(l, false); return; } // se manca, hashchange lo scarica
    if (screen === 'zona' && zona.list) showList(zona.list, false);
    else if (screen === 'zona') showZona(zona.city, zona.name, false);
    else if (fav && !favOnly) showFavMap(false);
    else { showScreen(screen); renderCurrent(); }
    requestAnimationFrame(() => restoreScroll(screen));
  });
}

/* ── Liste da mandare agli amici ──
   Il link contiene solo i codici dei locali: nessun server le conserva. */
const LIST_MAX = 10;
const placeRef = l => `${l.id}@${l.tile || Store.keyOf(l.latitude, l.longitude)}`;
function pickList() {
  const chosen = new Set(), box = $('list-options'), send = $('list-send');
  box.innerHTML = '';
  const update = () => {
    send.disabled = chosen.size < 2;
    send.textContent = chosen.size < 2 ? t('listChoose') : t('listSend', { n: chosen.size });
    box.querySelectorAll('button').forEach(b => { b.disabled = chosen.size >= LIST_MAX && b.getAttribute('aria-pressed') !== 'true'; });
  };
  shownFavorites().map(l => ({ l, d: here ? distOf(l) : 0 })).sort((a, b) => a.d - b.d).forEach(({ l }) => {
    const b = document.createElement('button');
    b.className = 'pick';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span><b>${esc(l.name)}</b><small>${metaLine([I18N.cat(l.categoria), I18N.city(l.city)])}</small></span><i>${icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}</i>`;
    b.addEventListener('click', () => { if (!chosen.delete(l)) chosen.add(l); b.setAttribute('aria-pressed', chosen.has(l)); update(); });
    box.appendChild(b);
  });
  document.querySelector('#list-drawer .drawer-label').textContent = t('listPickHint', { max: LIST_MAX });
  send.onclick = () => {
    const items = [...chosen];
    closeDrawer();
    share(t('listTitle'), [t('listTitle'), ...items.map(l => `• ${l.name}`)].join('\n'), linkTo('#lista=' + encodeURIComponent(items.map(placeRef).join(','))));
  };
  update();
  openPanel('list-drawer');
}

async function openSharedList() {
  let refs = [];
  try { refs = decodeURIComponent(location.hash.slice(7)).split(','); } catch { /* link malformato */ }
  refs = refs.filter(r => /^[\w-]+@-?\d+_-?\d+$/.test(r)).slice(0, LIST_MAX);
  if (isActive('zona') && currentZona && String(currentZona.list) === String(refs)) return;
  await Promise.allSettled([...new Set(refs.map(r => r.split('@')[1]))].map(Store.loadTile));
  const first = refs.map(r => Store.get(r.split('@')[0])).find(Boolean);
  if (!first) return showToast(t('notFound'));
  hereFrom(first);
  showList(refs, false);
}

function showList(list, push = true) {
  currentZona = { list };
  $('zona-list').scrollTop = 0;
  showScreen('zona');
  if (push || !_nav.zona || String(_nav.zona.list) !== String(list)) remember({ zona: currentZona, hash: '#lista=' + encodeURIComponent(list.join(',')) }, !push);
  renderZona();
}

function renderList() {
  const list = $('zona-list'), scroll = list.scrollTop, items = currentZona.list.map(r => Store.get(r.split('@')[0])).filter(Boolean);
  $('zona-title').textContent = t('listTitle');
  $('zona-count').textContent = items.length ? count('places', items.length) : '';
  list.innerHTML = `<p class="zona-desc">${esc(t('listFrom'))}</p>${items.length ? '' : message(t('notFound'))}`;
  _rows = items;
  appendItems(list, items);
  list.scrollTop = scroll;
}

/* ── Visto, da provare, provato ──
   "Visto" si segna da solo aprendo Instagram, sito o Facebook di un locale. Resta tutto sul telefono. */
const stored = (key, empty) => { try { return JSON.parse(localStorage.getItem(key)) || empty; } catch { return empty; } };
const seen = new Set(stored('apSeen', [])), marks = new Map(Object.entries(stored('apMarks', {})));
const noteOf = l => marks.has(l.id) ? t(marks.get(l.id)) : seen.has(l.id) ? t('seen') : '';
function setMark(id, mark) {
  if (mark) marks.set(id, mark); else marks.delete(id);
  localStorage.setItem('apMarks', JSON.stringify(Object.fromEntries(marks)));
}

function syncMarks() {
  document.querySelectorAll('#detail-body [data-mark]').forEach(b => setPressed(b, marks.get(currentDetail.id) === b.dataset.mark));
}

function toggleMark(l, mark) {
  const on = marks.get(l.id) !== mark;
  if (on && !favorites.has(l.id)) toggleFav(l); // si ritrova nei Preferiti
  setMark(l.id, on && mark);
  syncMarks();
}

function bindSeen() {
  document.addEventListener('click', e => {
    const a = e.target.closest('a[target=_blank]');
    if (!a) return;
    const row = a.closest('.locale-item'), l = a.closest('#detail-body') ? currentDetail : row ? row.place : a.closest('#map-sheet') ? mapSelected : null;
    if (!l || ![l.instagramHandle && igUrl(l.instagramHandle), safeUrl(l.websiteURL), l.facebook && fbUrl(l.facebook)].includes(a.getAttribute('href'))) return;
    seen.delete(l.id);
    seen.add(l.id);
    localStorage.setItem('apSeen', JSON.stringify([...seen].slice(-1000)));
    if (row) row.querySelector('.locale-meta').innerHTML = rowMeta(l);
  });
}

/* Le segnalazioni arrivano nella pagina pubblica del progetto: si manda solo il nome del locale, mai la posizione di chi scrive */
const REPORTS = 'https://github.com/aperto-app/aperto-app.github.io/issues/new';
const reportUrl = l => `${REPORTS}?title=${encodeURIComponent(t('reportTitle', { name: l.name }))}&body=${encodeURIComponent(t('reportBody', { name: l.name, address: [l.address, l.city].filter(Boolean).join(', '), url: SITE + placeHash(l) }))}`;

/* ── Dettaglio ── */
function showDetail(l, push = true) {
  if (push) saveScroll();
  if (push || !_compare.includes(l)) startCompare(l);
  fillDetail(l);
  if (push || _nav.place !== l.id) remember({ place: l.id, hash: placeHash(l) }, !push);
  drawDetailMap();
}

function fillDetail(l) {
  currentDetail = l;
  $('detail-fav').dataset.id = l.id;
  $('detail-fav').onclick = () => toggleFav(l);
  syncFavButtons(l.id);
  $('detail-share-btn').onclick = () => shareLocale(l);
  renderDetail();
  $('detail-body').scrollTop = 0;
  showScreen('detail');
  renderCompare();
}

/* ── Confronto ──
   Dalla scheda si passa al locale seguente dello stesso elenco, con il dito o con la barra in fondo.
   Dalla mappa o da un link non c'è un elenco: si va ai più vicini a quel locale. */
let _rows = [], _compare = [], _mapWait = null; // _rows: l'ultimo elenco mostrato, per intero
function startCompare(l) {
  const from = activeScreen();
  if (SCROLLERS[from] && _rows.includes(l)) { _compare = _rows; return; }
  const far = x => distKm(l.latitude, l.longitude, x.latitude, x.longitude);
  const others = (from === 'mappa' ? filtered() : Store.all()).filter(x => x !== l).map(x => [far(x), x]).filter(([d]) => d <= 2);
  _compare = [l, ...others.sort((a, b) => a[0] - b[0]).slice(0, 40).map(([, x]) => x)];
}

function renderCompare() {
  const i = _compare.indexOf(currentDetail), next = _compare[i + 1], button = $('compare-next');
  $('compare').classList.toggle('hidden', _compare.length < 2);
  $('compare-prev').disabled = i < 1;
  button.disabled = !next;
  button.querySelector('b').textContent = next ? next.name : t('listEnd');
  button.querySelector('small').textContent = next && here ? [formatDist(distOf(next)), statusLabel(next)].filter(Boolean).join(' · ') : '';
  if (next) button.setAttribute('aria-label', t('nextPlace', { name: next.name })); else button.removeAttribute('aria-label');
}

function compareStep(step) {
  const l = _compare[_compare.indexOf(currentDetail) + step];
  if (!l) return;
  if (detailMap) { detailMap.remove(); detailMap = null; }
  fillDetail(l);
  remember({ place: l.id, hash: placeHash(l) }, true, _nav.depth); // "indietro" torna all'elenco, non al locale di prima
  const body = $('detail-body');
  body.classList.remove('from-right', 'from-left');
  void body.offsetWidth; // fa ripartire l'animazione
  body.classList.add(step > 0 ? 'from-right' : 'from-left');
  clearTimeout(_mapWait); // la mappa si disegna solo se ci si ferma
  _mapWait = setTimeout(() => { if (isActive('detail') && currentDetail === l) drawDetailMap(); }, 350);
}

function bindCompare() {
  $('compare-prev').addEventListener('click', () => compareStep(-1));
  $('compare-next').addEventListener('click', () => compareStep(1));
  let start = null;
  const body = $('detail-body');
  body.addEventListener('touchstart', e => {
    const { clientX: x, clientY: y } = e.touches[0];
    // dai bordi parte il gesto "indietro" dell'iPhone
    start = e.touches.length === 1 && x > 28 && x < innerWidth - 28 ? { x, y, at: e.timeStamp } : null;
  }, { passive: true });
  body.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  body.addEventListener('touchend', e => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy) && e.timeStamp - start.at < 700) compareStep(dx < 0 ? 1 : -1);
    start = null;
  }, { passive: true });
}

function heroHtml(l) {
  const s = statusOf(l);
  return `<div id="detail-hero" class="detail-hero${s.state === 'open' ? '' : ' off'}">
      <h1 class="detail-name">${esc(l.name)}</h1>
      <p class="detail-sub">${metaLine([I18N.cat(l.categoria), zoneOf(l) || I18N.city(l.city || ''), PRICE[l.priceRange || 0], distLabel(l)])}</p>
      <p class="detail-status">${esc(plan ? `${planLabel()}: ${statusLabel(l)}` : statusLabel(l))}</p>
      ${s.state === 'open' ? timeBar(s) : ''}
    </div>`;
}

function renderDetail() {
  const l = currentDetail, today = Hours.weekday(plan || Hours.romeNow());
  const row = (day, hours, cls = '') => `
    <div class="schedule-row ${cls}"><span>${day}</span>
    <span>${hours ? esc(hours.replaceAll(',', ' · ').replaceAll('-', '–')) : t('closed')}</span></div>`;
  const schedule = l.hours ? `
    <details class="card schedule">
      <summary>${t('weekHours')}</summary>
      ${Hours.DAYS[I18N.lang].map((d, i) => row(d, l.hours[i], i === today ? 'today' : '')).join('')}
      ${l.holidayHours ? row(t('holidays'), l.holidayHours === 'off' ? null : l.holidayHours) : ''}
      ${l.hoursFrom === 'site' ? `<p class="schedule-note">${t('hoursFromSite')}</p>` : ''}
    </details>` : l.hoursText ? `<p class="card hours-text">${esc(t('hoursAs', { t: l.hoursText }))}</p>` : '';

  const ext = href => `href="${esc(href)}" target="_blank" rel="noopener noreferrer"`;
  const info = (attrs, label, text) =>
    `<a class="info-row" ${attrs}><span class="info-label">${label}</span><span class="info-text">${esc(text)}</span></a>`;
  const query = encodeURIComponent([l.name, l.address, l.city].filter(Boolean).join(', '));
  const site = safeUrl(l.websiteURL);
  // la prima azione disponibile è quella in evidenza
  const actions = [
    l.instagramHandle && [ext(igUrl(l.instagramHandle)), ICONS.ig, t('instagram')],
    site && [ext(site), ICONS.web, t('site')],
    l.facebook && [ext(fbUrl(l.facebook)), ICONS.fb, 'Facebook'],
    !l.instagramHandle && !site && !l.facebook && [ext(googleUrl(l)), ICONS.search, t('google')],
    l.phone && [`href="tel:${esc(l.phone)}"`, ICONS.tel, t('call')],
    [ext(dirUrl(l)), ICONS.dir, t('directions')],
  ].filter(Boolean);
  const rows = [
    l.instagramHandle ? info(ext(igUrl(l.instagramHandle)), t('instagram'), `@${l.instagramHandle}`) : info(ext(igSearchUrl(l)), t('instagram'), t('findProfile')),
    site ? info(ext(site), t('site'), siteName(site)) // la riga c'è sempre: confrontando, ogni cosa resta al suo posto
      : `<div class="info-row"><span class="info-label">${t('site')}</span><span class="info-text none">${t('missing')}</span></div>`,
    l.phone && info(`href="tel:${esc(l.phone)}"`, t('phone'), l.phone),
    info(ext(dirUrl(l)), t('address'), [l.address, l.city].filter(Boolean).join(', ')),
  ].filter(Boolean);

  $('detail-body').innerHTML = `
    ${heroHtml(l)}
    <div class="actions">${actions.map(([attrs, svg, text]) => `<a class="action" ${attrs}>${svg}${text}</a>`).join('')}</div>
    <div class="marks">${['want', 'tried'].map(m => `<button class="cat-chip" data-mark="${m}">${t(m)}</button>`).join('')}</div>
    <div class="card">${rows.join('')}</div>
    ${schedule}
    ${l.description ? `<p class="detail-desc">${esc(I18N.desc(l))}</p>` : ''}
    ${l.tags.length ? `<p class="detail-tags">${metaLine([...new Set(l.tags.map(I18N.tag))])}</p>` : ''}
    <div id="detail-map"></div>
    <div class="btn-row">
      <a class="btn" ${ext(`https://maps.apple.com/?q=${encodeURIComponent(l.name)}&ll=${l.latitude},${l.longitude}`)}>Apple Maps</a>
      <a class="btn" ${ext(`https://www.google.com/maps/search/?api=1&query=${query}`)}>Google Maps</a>
    </div>
    ${/^osm-[nwr]\d+$/.test(l.id) ? `<a class="osm-edit" ${ext(`https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[l.id[4]]}/${l.id.slice(5)}`)}>${t(l.hours || l.hoursText ? 'osmFix' : 'osmAdd')}</a>` : ''}
    <a class="osm-edit" ${ext(reportUrl(l))}>${t(l.instagramHandle ? 'report' : 'reportIg')}</a>`;
  document.querySelectorAll('#detail-body [data-mark]').forEach(b => b.addEventListener('click', () => toggleMark(l, b.dataset.mark)));
  syncMarks();
}

function drawDetailMap() {
  if (detailMap) { detailMap.remove(); detailMap = null; }
  if (!window.L) return;
  const at = [currentDetail.latitude, currentDetail.longitude];
  detailMap = L.map('detail-map', { zoomControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false }).setView(at, 16);
  addTiles(detailMap);
  L.marker(at, { icon: pinIcon(bubbleHtml(currentDetail, 'selected')) }).addTo(detailMap);
}

/* ── Mappa ── */
/* Sfondo vettoriale di OpenFreeMap (gratuito, senza chiave), ricolorato con i toni dell'app.
   La libreria si scarica solo alla prima mappa; se non parte (telefoni vecchi, rete assente) resta la mappa classica. */
const GL = ['lib/maplibre-gl.js', 'lib/leaflet-maplibre-gl.js']; // versioni 4.7.1 e 0.1.1
const PALETTE = {
  light: { ground: '#f2f3f6', urban: '#edeff3', green: '#d8ead9', water: '#bdd7f1', building: '#e5e8ee', road: '#ffffff', edge: '#dfe3ea', path: '#e6e9ef', text: '#5f687b', waterText: '#4f7db0' },
  dark: { ground: '#12151d', urban: '#151923', green: '#172a22', water: '#1a3350', building: '#1b202b', road: '#2d3445', edge: '#12151d', path: '#20263a', text: '#8a94aa', waterText: '#6f97c4' },
};
let _mainTiles = false, _gl = null, _style = null;
const loadScript = src => new Promise((ok, no) => {
  const s = document.createElement('script');
  Object.assign(s, { src, onload: ok, onerror: no });
  document.head.appendChild(s);
});

function loadGl() {
  if (!_gl) {
    _gl = (async () => {
      const style = fetch('https://tiles.openfreemap.org/styles/positron').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
      style.catch(() => {}); // l'errore si gestisce sotto, con la mappa di riserva
      await loadScript(GL[0]);
      await loadScript(GL[1]);
      _style = await style;
    })();
    _gl.catch(() => { _gl = null; });
  }
  return _gl;
}

function mapStyle() {
  const c = PALETTE[document.documentElement.dataset.theme] || PALETTE.light, style = structuredClone(_style);
  const color = l => /water/.test(l.id) ? c.water : /park|wood/.test(l.id) ? c.green : l.id === 'building' ? c.building : /residential/.test(l.id) ? c.urban
    : /casing|boundary|railway/.test(l.id) ? c.edge : /path/.test(l.id) ? c.path : /highway|tunnel|aeroway/.test(l.id) ? c.road : c.ground;
  style.layers = style.layers.filter(l => l.type !== 'raster' && !/shield|dashline/.test(l.id));
  style.layers.forEach(l => {
    if (l.type === 'symbol') {
      l.paint = { ...l.paint, 'text-color': /water/.test(l.id) ? c.waterText : c.text, 'text-halo-color': c.ground, 'text-halo-width': 1.2 };
      if (l.layout && l.layout['text-field']) l.layout['text-field'] = ['coalesce', ['get', `name:${I18N.lang}`], ['get', 'name']];
      if (/water_name_point/.test(l.id)) l.maxzoom = PIN_ZOOM; // da vicino sarebbero i nomi delle fontane
      if (/label_(city|town|village|other)/.test(l.id)) l.minzoom = Math.max(l.minzoom || 0, PIN_ZOOM); // da lontano le città sono le nostre etichette
    } else {
      l.paint = { ...l.paint, [`${l.type}-color`]: color(l) };
      if (l.id === 'building') l.paint['fill-outline-color'] = c.edge;
    }
  });
  return style;
}

const mapLayers = new Set();
async function addTiles(map) {
  map.attributionControl.setPrefix(false);
  let gone = false;
  map.on('unload', () => { gone = true; });
  try {
    await loadGl();
    if (gone) return;
    const layer = L.maplibreGL({ style: mapStyle(), interactive: false }).addTo(map);
    mapLayers.add(layer);
    map.on('unload', () => mapLayers.delete(layer));
  } catch {
    if (!gone) L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);
  }
}
const restyleMaps = () => mapLayers.forEach(l => { const m = l.getMaplibreMap(); if (m) m.setStyle(mapStyle()); });

const GLYPH = {
  cup: '<path d="M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM17 9h1a3 3 0 0 1 0 6h-1M8 2v2M13 2v2"/>',
  fork: '<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M19 21V3c-2.5 1-4 4-4 7v4h4"/>',
  pizza: '<path d="M12 21 3.5 6.5c5.5-3 11.5-3 17 0zM10 9.5h.01M14 9.5h.01M12 14h.01"/>',
  glass: '<path d="M4 4h16l-8 9zM12 13v8M8 21h8"/>',
  wine: '<path d="M8 3h8l1 6a5 5 0 0 1-10 0zM12 14v7M8 21h8"/>',
  beer: '<path d="M5 8h11v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM16 11h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M5 8a3 3 0 0 1 3-4 4 4 0 0 1 6 0 3 3 0 0 1 2 4"/>',
  cone: '<path d="m7 11 5 10 5-10M6.5 11a2.5 2.5 0 0 1 .5-4.5 5 5 0 0 1 10 0 2.5 2.5 0 0 1 .5 4.5z"/>',
  cake: '<path d="m5.5 12 1.5 9h10l1.5-9M5 12a3 3 0 0 1 1-5.5 6 6 0 0 1 12 0A3 3 0 0 1 19 12zM10 15v3M14 15v3"/>',
  bread: '<path d="M6 11a3.5 3.5 0 0 1 1-7h10a3.5 3.5 0 0 1 1 7v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/>',
  burger: '<path d="M4 10c0-7 16-7 16 0zM3 14h18M5 17.5h14c0 2-1 3-3 3H8c-2 0-3-1-3-3z"/>',
  fish: '<path d="M3 12c4-6.5 11-6.5 14.5 0C14 18.5 7 18.5 3 12zM17.5 12 21 8.5v7zM8 11h.01"/>',
};
const GLYPH_OF = { 'Bar': 'cup', 'Caffè': 'cup', 'Pasticceria': 'cake', 'Pizza': 'pizza', 'Cocktail Bar': 'glass', 'Aperitivo': 'glass', 'Rooftop': 'glass',
  'Vineria': 'wine', 'Pub': 'beer', 'Gelateria': 'cone', 'Panetteria': 'bread', 'Street Food': 'burger', 'Hamburgheria': 'burger', 'Sushi': 'fish' };

const bubbleHtml = (l, extra = '', label = '') =>
  `<div class="pin ${statusOf(l).state} ${extra}">${icon(GLYPH[GLYPH_OF[l.categoria] || 'fork'])}</div>${label ? `<span class="pin-label">${esc(label)}</span>` : ''}`;
const pinIcon = html => L.divIcon({ className: 'pin-box', iconSize: [44, 44], iconAnchor: [22, 22], html });

function showUserMarker() {
  if (!mainMap || !me) return;
  if (userMarker) userMarker.remove();
  const icon = L.divIcon({ className: '', html: '<div class="user-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  userMarker = L.marker([me.lat, me.lon], { icon, zIndexOffset: 1000, interactive: false }).addTo(mainMap);
}

function initMainMap() {
  $('map-locate-btn').addEventListener('click', () => {
    if (geoState === 'granted') { if (mainMap) mainMap.setView([me.lat, me.lon], Math.max(mainMap.getZoom(), 16)); }
    else { if (geoState === 'denied' && geoBlocked) askGeo(); locate(); }
  });
  if (!window.L) { $('main-map').innerHTML = message(t('mapOffline')); return; }
  mainMap = L.map('main-map', { zoomControl: false, minZoom: 5 }).setView([42.5, 12.5], 6);
  mainMap.on('moveend', () => {
    mapDirty = true;
    clearTimeout(_mapTimer);
    _mapTimer = setTimeout(() => { if (isActive('mappa')) refreshMap(); }, 150);
  });
  mainMap.on('click', () => { if (mapSelected) { deselect(); mapDirty = true; refreshMap(); } });
}

const PIN_ZOOM = 13, LABEL_ZOOM = 16, MAX_BUBBLES = 45, MAX_DOTS = 130;

/* Locali filtrati nella parte di mappa che si vede */
function inView() {
  if (!mainMap || (mainMap.getZoom() < PIN_ZOOM && !favOnly)) return [];
  const b = mainMap.getBounds();
  return filtered().filter(l => b.contains([l.latitude, l.longitude]));
}

/* Tiene i segnaposto già presenti e cambia solo gli altri, così la mappa non lampeggia */
function setMarkers(wanted) {
  mainMarkers.forEach((m, key) => { if (!wanted.has(key)) { m.remove(); mainMarkers.delete(key); } });
  wanted.forEach(({ at, icon, options, onClick }, key) => {
    if (!mainMarkers.has(key)) mainMarkers.set(key, L.marker(at, { icon, ...options }).addTo(mainMap).on('click', onClick));
  });
}

async function refreshMap() {
  if (!mainMap || !mapDirty || !Store.index) return;
  mapDirty = false;
  const b = mainMap.getBounds(), hint = $('map-hint');
  if (favOnly) return drawPins();
  if (mainMap.getZoom() < PIN_ZOOM) {
    hint.textContent = t('mapZoom');
    const taken = [], wanted = new Map(), size = mainMap.getSize();
    for (const c of Store.index.cities) { // già in ordine di grandezza
      if (taken.length >= 14) break;
      const p = mainMap.latLngToContainerPoint([c.lat, c.lon]);
      const name = I18N.city(c.name), half = 32 + name.length * 4; // mezza larghezza dell'etichetta
      if (p.x < half || p.x > size.x - half || p.y < 150 || p.y > size.y - 120) continue; // sotto ricerca e barre non si leggono
      if (taken.some(q => Math.abs(q.x - p.x) < q.half + half + 4 && Math.abs(q.y - p.y) < 46)) continue;
      p.half = half;
      taken.push(p);
      const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="zone-pill">${esc(name)} <span>${c.n.toLocaleString(I18N.lang)}</span></div>` });
      wanted.set(`c:${name}`, { at: [c.lat, c.lon], icon, options: { title: name }, onClick: () => mainMap.setView([c.lat, c.lon], 15) });
    }
    setMarkers(wanted);
    return;
  }
  const missing = Store.keysInBounds(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
  try { await Promise.all(missing.map(Store.loadTile)); } catch { hint.textContent = t('loadError'); mapDirty = true; return; }
  if (!mainMap.getBounds().equals(b)) return; // si è spostata mentre caricava: ci pensa moveend
  invalidate();
  mapDirty = false;
  drawPins();
}

/* Prima il locale scelto, poi gli aperti dal centro in fuori: chi non trova posto diventa un puntino */
function drawPins() {
  const c = mainMap.getCenter(), wanted = new Map(), bubbles = [], dots = [], boxes = [];
  const visible = inView().map(l => ({ l, r: l === mapSelected ? -1 : RANK[statusOf(l).state], d: distKm(c.lat, c.lng, l.latitude, l.longitude) }))
    .sort((x, y) => x.r - y.r || x.d - y.d);
  if (mapSelected && !visible.some(x => x.l === mapSelected)) visible.unshift({ l: mapSelected, r: -1, d: 0 });
  for (const x of visible) {
    x.p = mainMap.latLngToContainerPoint([x.l.latitude, x.l.longitude]);
    const near = (list, r) => list.some(q => Math.hypot(q.p.x - x.p.x, q.p.y - x.p.y) < r);
    if (bubbles.length < MAX_BUBBLES && !near(bubbles, 38)) bubbles.push(x);
    else if (dots.length < MAX_DOTS && !near(dots, 13) && !near(bubbles, 20)) dots.push(x);
  }
  bubbles.forEach(({ p }) => boxes.push([p.x - 18, p.y - 18, p.x + 18, p.y + 18]));
  bubbles.forEach(x => {
    if (mainMap.getZoom() < LABEL_ZOOM) return;
    const name = x.l.name.length > 20 ? `${x.l.name.slice(0, 19).trim()}…` : x.l.name;
    const box = [x.p.x + 19, x.p.y - 9, x.p.x + 26 + name.length * 7.2, x.p.y + 9];
    if (boxes.some(q => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) return;
    boxes.push(box);
    x.label = name;
  });
  const put = (x, html, z) => wanted.set(`${x.l.id}|${html}`, {
    at: [x.l.latitude, x.l.longitude], icon: pinIcon(html), options: { title: x.l.name, zIndexOffset: z }, onClick: () => mainMap.getZoom() < PIN_ZOOM ? mainMap.setView([x.l.latitude, x.l.longitude], 14) : showMapSheet(x.l),
  });
  dots.forEach(x => put(x, `<div class="dot ${statusOf(x.l).state}"></div>`, 0));
  bubbles.forEach(x => put(x, bubbleHtml(x.l, x.r < 0 ? 'selected' : '', x.label), x.r < 0 ? 2000 : x.r === 0 ? 900 : 500));
  setMarkers(wanted);
  const open = visible.filter(x => isOpen(x.l)).length, n = visible.length;
  $('map-hint').textContent = open ? t('mapCount', { o: open.toLocaleString(I18N.lang), n: n.toLocaleString(I18N.lang) }) : n ? count('places', n) : t('noResults');
}

function deselect() {
  mapSelected = null;
  $('map-sheet').classList.add('hidden');
}

function showMapSheet(l) {
  mapSelected = l;
  const sheet = $('map-sheet');
  sheet.innerHTML = `
    <button class="sheet-open">
      <span class="sheet-name">${esc(l.name)}</span>
      <span class="locale-meta">${metaLine([here && formatDist(distOf(l)), I18N.cat(l.categoria), l.address])}</span>
      ${badgeHtml(l)}<span class="sheet-more">${t('details')}</span>
    </button>
    ${favButton(l)}
    ${quickLinks(l)}`;
  sheet.classList.remove('hidden');
  sheet.querySelector('.sheet-open').addEventListener('click', () => showDetail(l));
  sheet.querySelector('.fav-btn').addEventListener('click', () => toggleFav(l));
  drawPins();
  // il segnaposto non deve finire sotto la scheda o sotto i filtri
  const y = mainMap.latLngToContainerPoint([l.latitude, l.longitude]).y, bottom = sheet.offsetTop - 40;
  if (y > bottom) mainMap.panBy([0, y - bottom]); else if (y < 150) mainMap.panBy([0, y - 150]);
}

/* ── Preferiti ──
   Si salva una copia del locale: così compaiono anche se sono in un'altra città.
   I vecchi preferiti ("mlFav") erano solo id, tutti di Milano. */
let favorites = new Map();
try {
  favorites = new Map(Object.entries(JSON.parse(localStorage.getItem('apFav') || '{}')));
  favorites.forEach(l => { if (l) l.zona = zoneFor(l.city, l.latitude, l.longitude); });
  JSON.parse(localStorage.getItem('mlFav') || '[]').forEach(id => { if (!favorites.has(id)) favorites.set(id, null); });
} catch { /* preferiti illeggibili */ }

function saveFavorites() {
  const copy = {};
  favorites.forEach((l, id) => { copy[id] = l && Object.fromEntries(Object.entries(l).filter(([k]) => k[0] !== '_')); });
  localStorage.setItem('apFav', JSON.stringify(copy));
  localStorage.removeItem('mlFav');
  tellFavorites();
}

/* L'app per iPhone li mette nella ricerca del telefono */
function tellFavorites() {
  nativeApp?.saveFavorites?.(savedPlaces().slice(0, 500).map(l => ({ place: `${l.id}@${l.tile || Store.keyOf(l.latitude, l.longitude)}`, name: l.name, detail: [I18N.cat(l.categoria), l.address, l.city].filter(Boolean).join(' · ') })));
}

/* Le scorciatoie dell'icona dell'iPhone */
function openShortcut(name) {
  if (document.querySelector('.drawer:not(.hidden)')) closeDrawer();
  if (name === 'vicino' && here && here.source === 'city' && geoState === 'granted') decideHere(true);
  openTab(name);
}

function refreshFavorites(items) {
  let changed = false;
  items.forEach(l => { if (favorites.has(l.id)) { favorites.set(l.id, l); changed = true; } });
  if (changed) { saveFavorites(); updateFavBadge(); }
}

const savedPlaces = () => [...favorites.values()].filter(Boolean);
const favFilter = { city: null, cat: null, open: false, mark: null };

/* La copia salvata invecchia: alla prima apertura si riscaricano gli orari dei preferiti, anche delle altre città */
let _favsFresh = false;
function freshenFavorites() {
  if (_favsFresh || !Store.index) return;
  _favsFresh = true;
  const keys = [...new Set(savedPlaces().filter(l => !Store.get(l.id)).map(l => Store.keyOf(l.latitude, l.longitude)))].slice(0, 20);
  if (keys.length) Promise.allSettled(keys.map(Store.loadTile)).then(() => { invalidate(); if (isActive('preferiti')) renderCurrent(); });
}

let _legacyAsked = false;
function renderFav() {
  freshenFavorites();
  const list = $('fav-list'), empty = $('fav-empty'), bars = $('fav-bars'), scroll = list.scrollTop;
  if (!_legacyAsked && Store.index && [...favorites.values()].includes(null)) {
    _legacyAsked = true;
    Store.loadWithin(45.4642, 9.19, 10).then(renderCurrent).catch(() => { _legacyAsked = false; });
  }
  const saved = savedPlaces();
  empty.classList.toggle('hidden', saved.length > 0);
  list.style.display = saved.length ? '' : 'none';
  $('fav-map').hidden = !saved.length || !here;
  $('fav-share').hidden = saved.length < 2;
  $('fav-count').textContent = saved.length ? count('places', saved.length) : '';
  list.innerHTML = '';
  const keep = [...bars.children].map(x => x.scrollLeft);
  bars.innerHTML = '';
  if (!saved.length) return;
  if (!here) { list.innerHTML = message(t('locating')); return; }

  // città dalla più vicina; ogni filtro mostra solo le voci che hanno almeno un locale
  const cities = new Map();
  saved.map(l => ({ l, d: distOf(l) })).sort((a, b) => a.d - b.d).forEach(({ l }) => {
    const id = `${l.city}|${l.prov}`;
    if (!cities.has(id)) cities.set(id, []);
    cities.get(id).push(l);
  });
  if (!cities.has(favFilter.city)) favFilter.city = null;
  const inCity = favFilter.city ? cities.get(favFilter.city) : saved;
  const cats = CATEGORIES.filter(c => inCity.some(l => l.categoria === c));
  if (!cats.includes(favFilter.cat)) favFilter.cat = null;
  const kinds = ['want', 'tried'].filter(m => inCity.some(l => marks.get(l.id) === m));
  if (!kinds.includes(favFilter.mark)) favFilter.mark = null;

  const bar = () => { const el = document.createElement('div'); el.className = 'cat-scroll'; bars.appendChild(el); return el; };
  const chip = (el, label, on, onClick) => {
    const b = addChip(el, '', () => { onClick(); list.scrollTop = 0; renderFav(); });
    b.innerHTML = label;
    setPressed(b, on);
  };
  if (cities.size > 1) {
    const el = bar();
    chip(el, esc(t('allCities')), !favFilter.city, () => { favFilter.city = null; });
    cities.forEach((items, id) => chip(el, `${esc(I18N.city(items[0].city))} <small>${items.length}</small>`, favFilter.city === id,
      () => { favFilter.city = favFilter.city === id ? null : id; }));
  }
  if (saved.length > 1) {
    const el = bar();
    chip(el, esc(tw('openNow')), favFilter.open, () => { favFilter.open = !favFilter.open; });
    kinds.forEach(m => chip(el, esc(t(m === 'tried' ? 'triedN' : m)), favFilter.mark === m, () => { favFilter.mark = favFilter.mark === m ? null : m; }));
    if (cats.length > 1) cats.forEach(c => chip(el, esc(I18N.cat(c)), favFilter.cat === c, () => { favFilter.cat = favFilter.cat === c ? null : c; }));
  }
  [...bars.children].forEach((x, i) => { // la voce scelta resta visibile
    x.scrollLeft = keep[i] || 0;
    const on = [...x.children].filter(b => b.classList.contains('active')).pop();
    if (on && on.offsetLeft + on.offsetWidth > x.scrollLeft + x.clientWidth) x.scrollLeft = on.offsetLeft + on.offsetWidth - x.clientWidth + 16;
  });

  const shown = shownFavorites();
  _rows = [];
  if (!shown.length) list.innerHTML = message(favFilter.open ? tw('noOpen') : t('noResults'));
  cities.forEach((all, id) => {
    const items = shown.filter(l => `${l.city}|${l.prov}` === id);
    if (!items.length) return;
    if (cities.size > 1 && !favFilter.city) {
      const h = document.createElement('h2');
      h.className = 'group-title';
      h.textContent = I18N.city(items[0].city);
      list.appendChild(h);
    }
    const sorted = byOpenThenDistance(items);
    _rows.push(...sorted);
    appendItems(list, sorted);
  });
  list.scrollTop = scroll;
}

const shownFavorites = () => savedPlaces().filter(l => (!favFilter.city || `${l.city}|${l.prov}` === favFilter.city)
  && (!favFilter.cat || l.categoria === favFilter.cat) && (!favFilter.open || isOpen(l))
  && (!favFilter.mark || marks.get(l.id) === favFilter.mark));

function leaveFavMap() {
  if (favOnly) { favOnly = null; invalidate(); syncChips(); }
}

function showFavMap(push = true) {
  const items = shownFavorites();
  if (!mainMap || !items.length) return openTab('mappa');
  saveScroll();
  showScreen('mappa');
  if (push) remember({ fav: true });
  favOnly = items;
  deselect();
  invalidate();
  syncChips();
  mainMap.fitBounds(L.latLngBounds(items.map(l => [l.latitude, l.longitude])), { paddingTopLeft: [40, 150], paddingBottomRight: [40, 150], maxZoom: 16, animate: false });
  renderCurrent();
}

function syncFavButtons(id) {
  const on = favorites.has(id);
  document.querySelectorAll('[data-id]').forEach(b => {
    if (b.dataset.id !== id) return;
    b.setAttribute('aria-pressed', on);
    b.querySelector('svg').setAttribute('fill', on ? 'currentColor' : 'none');
  });
}

function updateFavBadge() { $('fav-badge').textContent = [...favorites.values()].filter(Boolean).length || ''; }

function toggleFav(l) {
  const removed = favorites.delete(l.id), mark = marks.get(l.id);
  if (removed && mark) setMark(l.id, null);
  if (!removed) favorites.set(l.id, l);
  saveFavorites();
  syncFavButtons(l.id);
  updateFavBadge();
  if (isActive('detail') && currentDetail) syncMarks();
  if (!isActive('preferiti')) return;
  renderFav();
  if (removed) showToast(t('favRemoved'), t('undo'), () => { if (favorites.has(l.id)) return; if (mark) setMark(l.id, mark); toggleFav(l); });
}

/* ── Navigazione ── */
function bindTabs() {
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => openTab(tab.dataset.tab)));
}

function openTab(name, replace = false) {
  leaveFavMap();
  const before = activeScreen();
  if (before === name) { if (SCROLLERS[name]) $(SCROLLERS[name]).scrollTo({ top: 0, behavior: 'smooth' }); } // come nelle app per iPhone
  else {
    saveScroll();
    showScreen(name);
    remember({}, replace);
  }
  renderCurrent();
  if (before !== name) restoreScroll(name);
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === `screen-${name}`));
  const tabs = [...document.querySelectorAll('.tab')];
  if (tabs.some(x => x.dataset.tab === name)) tabs.forEach(x => {
    x.classList.toggle('active', x.dataset.tab === name);
    if (x.dataset.tab === name) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
  });
  if (name !== 'detail' && name !== 'mappa') deselect(); // tornando dal dettaglio la scheda resta
  if (name === 'mappa' && mainMap) {
    mainMap.invalidateSize();
    mapDirty = true;
    if (!_mainTiles) { _mainTiles = true; addTiles(mainMap); }
  }
}

/* ── Pannelli ── */
function openZones() {
  const list = $('drawer-zone-list');
  list.innerHTML = '';
  const zones = Object.entries(zonesHere()).sort(([, a], [, b]) => distKm(here.lat, here.lon, a[0], a[1]) - distKm(here.lat, here.lon, b[0], b[1]));
  [null, ...zones.map(z => z[0]), OTHER_ZONE].forEach(zona => {
    const b = document.createElement('button');
    b.className = 'cat-chip';
    b.textContent = zona ? I18N.zoneName(zona) : t('allZones');
    setPressed(b, filterZona === zona);
    b.addEventListener('click', () => { closeDrawer(); setZone(zona); });
    list.appendChild(b);
  });
  openPanel('filter-drawer');
}

let _focusBefore = null;
// con un pannello aperto, quel che c'è dietro non si raggiunge né con VoiceOver né con la tastiera
const setBehind = off => document.querySelectorAll('.screen, .tab-bar').forEach(x => { x.inert = off; });
function openPanel(id) {
  syncChips();
  $('filter-overlay').classList.remove('hidden');
  $(id).classList.remove('hidden');
  setBehind(true);
  _focusBefore = document.activeElement;
  $(id).scrollTop = 0;
  $(id).focus({ preventScroll: true });
}

function closeDrawer() {
  $('filter-overlay').classList.add('hidden');
  document.querySelectorAll('.drawer').forEach(d => d.classList.add('hidden'));
  setBehind(false);
  if (_focusBefore) _focusBefore.focus({ preventScroll: true });
  _focusBefore = null;
}

/* ── Aspetto e lingua ── */
const LOOK = {
  theme: { key: 'mlTheme', options: ['auto', 'light', 'dark'], fallback: 'auto' },
  color: { key: 'mlColor', options: ['blu', 'verde', 'rosso'], fallback: 'blu' },
  lang: { key: 'apLang', options: ['auto', 'it', 'en'], fallback: 'auto' },
};
const LANG_NAMES = { it: 'Italiano', en: 'English' };
const darkDevice = matchMedia('(prefers-color-scheme: dark)');
const saved = name => { const { key, options, fallback } = LOOK[name], v = localStorage.getItem(key); return options.includes(v) ? v : fallback; };

function applyLook() {
  const root = document.documentElement, theme = saved('theme'), lang = saved('lang');
  root.dataset.theme = theme === 'auto' ? (darkDevice.matches ? 'dark' : 'light') : theme;
  root.dataset.color = saved('color');
  document.querySelector('meta[name=theme-color]').content = root.dataset.theme === 'dark' ? '#0d0e11' : '#ffffff';
  // all'estero, o con il telefono in un'altra lingua, meglio l'inglese
  I18N.lang = root.lang = lang === 'auto' ? (/^it\b/i.test(navigator.language || '') ? 'it' : 'en') : lang;
}

/* La dimensione del testo scelta sull'iPhone (17 px è quella normale); altrove non cambia nulla */
function applyTextSize() {
  if (!navigator.maxTouchPoints || !CSS.supports('font', '-apple-system-body')) return;
  const probe = document.createElement('span');
  probe.style.cssText = 'font: -apple-system-body; position: absolute; visibility: hidden';
  document.body.appendChild(probe);
  const ratio = parseFloat(getComputedStyle(probe).fontSize) / 17;
  probe.remove();
  document.documentElement.style.setProperty('--text', Math.min(1.35, Math.max(1, ratio)).toFixed(2));
}

function showDataDate() {
  const el = $('data-credit-date'), d = el.dataset.date;
  el.textContent = d ? t('dataDate', { d: d.split('-').reverse().join('/') }) : '';
}

function applyTexts() {
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll('[data-t-ph]').forEach(el => { el.placeholder = t(el.dataset.tPh); });
  document.querySelectorAll('[data-t-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.tLabel)); });
  $('look-options').innerHTML = Object.entries({ theme: 'theme', color: 'color', lang: 'language' }).map(([name, title]) => `
    <p class="drawer-label">${t(title)}</p>
    <div class="${name === 'color' ? 'swatches' : 'drawer-options'}">${LOOK[name].options.map(v =>
      `<button class="${name === 'color' ? 'swatch' : 'cat-chip'}" data-look="${name}" data-value="${v}">${name === 'color' ? `<i data-color="${v}"></i>` : ''}${LANG_NAMES[v] || t(v)}</button>`).join('')}</div>`).join('');
  document.querySelectorAll('[data-look]').forEach(b => setPressed(b, saved(b.dataset.look) === b.dataset.value));
  showDataDate();
  syncChips();
}

function bindLook() {
  const update = () => { applyLook(); applyTexts(); restyleMaps(); mapDirty = true; renderCurrent(); if (isActive('detail') && currentDetail) { renderDetail(); renderCompare(); drawDetailMap(); } };
  $('look-options').addEventListener('click', e => {
    const b = e.target.closest('[data-look]');
    if (b) { localStorage.setItem(LOOK[b.dataset.look].key, b.dataset.value); update(); }
  });
  document.querySelectorAll('.theme-btn').forEach(b => { b.innerHTML = ICONS.look; b.addEventListener('click', () => openPanel('look-drawer')); });
  $('look-done').addEventListener('click', closeDrawer);
  darkDevice.addEventListener('change', update); // con "Automatico" segue il dispositivo
  applyLook();
  applyTextSize();
  applyTexts();
}
