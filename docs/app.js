/* Milano. — web app. Dati: places.json (generato da scripts/build_places.py), orari: hours.js */

/* ── Zone config ── */
const ZONE_META = {
  'Navigli':       { color: '#4A9EBF', wiki: 'Navigli',                          photo: '', desc: 'Il quartiere dei canali, cuore della movida milanese. Aperitivi sul Naviglio Grande, cocktail bar storici e osterie autentiche.' },
  'Brera':         { color: '#C4813A', wiki: 'Pinacoteca_di_Brera',              photo: '', desc: 'Il quartiere degli artisti. Gallerie, boutique e ristoranti raffinati in strade acciottolate. La Milano bohémienne.' },
  'Porta Venezia': { color: '#5B9E6B', wiki: 'Porta_Venezia',                    photo: '', desc: 'Quartiere multiculturale e vivace. Wine bar naturali, caffè indipendenti e una scena gastronomica in continua evoluzione.' },
  'Isola':         { color: '#3A7DC4', wiki: 'Bosco_Verticale',                  photo: '', desc: 'Il quartiere creativo per eccellenza. Dal Ceresio 7 ai cortili nascosti, Isola mescola design e autenticità.' },
  'Tortona':       { color: '#8B5E9E', wiki: 'Fondazione_Prada',                 photo: '', desc: 'Ex zona industriale diventata capitale del design. Spazi creativi, ristoranti stellati e cocktail bar botanici.' },
  'NoLo':          { color: '#D4607A', wiki: 'Via_Padova',                       photo: '', desc: 'North of Loreto: il quartiere più trendy di Milano. Pasticcerie di design, pescherie informali e locali indipendenti.' },
  'Centrale':      { color: '#5E7A9E', wiki: 'Milano_Centrale_railway_station',  photo: '', desc: 'Intorno alla maestosa stazione. Osterie autentiche, bar storici e una cucina popolare milanese rimasta intatta.' },
  'Duomo':         { color: '#B8963C', wiki: 'Milan_Cathedral',                  photo: '', desc: 'Il cuore di Milano. Dalla Galleria Vittorio Emanuele alle trattorie nascoste nei vicoli del centro storico.' },
  'Moscova':       { color: '#4E9E7A', wiki: 'Giardini_Pubblici_Indro_Montanelli', photo: '', desc: 'Quartiere elegante e residenziale. Ristoranti stellati, bar raffinati e una clientela che sa cosa vuole.' },
  'Lambrate':      { color: '#C4783A', wiki: 'Parco_Lambro',                    photo: '', desc: 'Quartiere east side in piena trasformazione. Il birrificio storico, spazi industriali e una vibe autentica.' },
  'Città Studi':   { color: '#7A5EC4', wiki: 'University_of_Milan',              photo: '', desc: 'Il quartiere universitario di Milano. Pizzerie economiche, gastronomie di qualità e caffè da mattina a notte.' },
  'Loreto':        { color: '#3A9EC4', wiki: 'Piazzale_Loreto',                  photo: '', desc: 'Crocevia tra NoLo e Porta Venezia. Pizza al taglio gourmet, bar di quartiere moderni e una scena in rapida crescita.' },
  'Chinatown':     { color: '#C0392B', wiki: 'Via_Paolo_Sarpi',                  photo: '', desc: 'Il quartiere cinese di Milano lungo Via Paolo Sarpi. Ristoranti autentici, dim sum, pasticcerie e una vivace scena gastronomica asiatica.' },
  // Secondary zones
  'Sempione':      { color: '#2ECC71', wiki: 'Parco_Sempione',                  photo: '', desc: 'Il polmone verde di Milano. Bar e ristoranti intorno al Parco Sempione, tra l\'Arco della Pace e il Castello Sforzesco.' },
  'Porta Romana':  { color: '#E67E22', wiki: 'Porta_Romana,_Milan',             photo: '', desc: 'Quartiere residenziale e gastronomico. Ristoranti di qualità, wine bar e caffè nel cuore della Milano borghese.' },
  'Ticinese':      { color: '#16A085', wiki: 'Colonne_di_San_Lorenzo',          photo: '', desc: 'Tra le Colonne di San Lorenzo e i Navigli. Aperitivo al tramonto, osterie storiche e locali bohémien.' },
  'Repubblica':    { color: '#8E44AD', wiki: 'Piazza_della_Repubblica,_Milan',  photo: '', desc: 'Centro business e hotel di lusso. Ristoranti di qualità, cocktail bar e una gastronomia internazionale.' },
  'Corvetto':      { color: '#27AE60', wiki: 'Corvetto',                        photo: '', desc: 'Quartiere multiculturale in trasformazione. Cucine del mondo, locali di quartiere e una scena gastronomica autentica.' },
  'Bovisa':        { color: '#2980B9', wiki: 'Politecnico_di_Milano',           photo: '', desc: 'Il quartiere del Politecnico. Pizzerie, bar universitari e una vibrante scena giovane intorno al campus.' },
  'Washington':    { color: '#D35400', wiki: 'Fieramilanocity',                 photo: '', desc: 'Quartiere residenziale vicino alla Fiera. Ristoranti di quartiere, enoteche e una gastronomia autentica milanese.' },
  'Niguarda':      { color: '#1ABC9C', wiki: 'Niguarda',                        photo: '', desc: 'Quartiere nord di Milano in crescita. Bar di quartiere, pizzerie e una scena locale genuina lontana dai turisti.' },
  'Greco':         { color: '#7F8C8D', wiki: 'Greco,_Milan',                   photo: '', desc: 'Quartiere operaio con carattere. Trattorie popolari, bar storici e un\'autenticità milanese difficile da trovare altrove.' },
  'Altre zone':    { color: '#8E8E93', desc: 'Tutti gli altri quartieri di Milano.' },
};

/* Fetch zone hero images from Wikipedia at runtime (CORS-enabled).
   Cached in localStorage for 7 days. */
async function loadZonePhotos() {
  const CACHE_KEY = 'mlZonePhotos_v2';
  const CACHE_TIME_KEY = 'mlZonePhotosTime_v2';
  const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
  const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  const cachedAt = parseInt(localStorage.getItem(CACHE_TIME_KEY) || '0', 10);
  const fresh = Date.now() - cachedAt < FRESH_MS;

  // Apply cached values immediately if present
  for (const zona in cached) {
    if (ZONE_META[zona]) ZONE_META[zona].photo = cached[zona];
  }
  if (fresh && Object.keys(cached).length > 10) return;

  // Fetch missing/stale from Wikipedia
  const updated = { ...cached };
  await Promise.all(Object.entries(ZONE_META).map(async ([zona, meta]) => {
    if (!meta.wiki) return;
    try {
      const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(meta.wiki)}&prop=pageimages&format=json&pithumbsize=800&origin=*`;
      const r = await fetch(url);
      if (!r.ok) return;
      const data = await r.json();
      const pages = data.query && data.query.pages;
      if (!pages) return;
      const page = Object.values(pages)[0];
      const src = page && page.thumbnail && page.thumbnail.source;
      if (src) {
        ZONE_META[zona].photo = src;
        updated[zona] = src;
      }
    } catch (e) { /* ignore network errors */ }
  }));
  localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  localStorage.setItem(CACHE_TIME_KEY, String(Date.now()));
}

/* ── Category config — SVG icons, no emoji ── */
const CAT_META = {
  'Ristorante':   { color: '#FF6B6B', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/></svg>' },
  'Cocktail Bar': { color: '#9B59B6', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 22h8"/><path d="M12 11v11"/><path d="m19 3-7 8-7-8z"/></svg>' },
  'Aperitivo':    { color: '#E67E22', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M6 2h12l-2 8H8z"/></svg>' },
  'Caffè':        { color: '#795548', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>' },
  'Pizza':        { color: '#FF5722', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 0 1 10 10"/><path d="M12 2 2 22l10-4 10 4Z"/><path d="m12 2-5 10"/></svg>' },
  'Osteria':      { color: '#C0392B', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 11h.01"/><path d="M11 15h.01"/><path d="M16 16h.01"/><path d="m2 16 20 6-6-20A20 20 0 0 0 2 16"/><path d="M5.71 17.11a17.04 17.04 0 0 1 11.4-11.4"/></svg>' },
  'Sushi':        { color: '#1ABC9C', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z"/><path d="M12 12H2.1"/><path d="M12 2v10"/></svg>' },
  'Street Food':  { color: '#F39C12', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>' },
  'Rooftop':      { color: '#3498DB', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' },
  'Vineria':      { color: '#8E44AD', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 3 8 10h8z"/></svg>' },
  'Gelateria':    { color: '#00BCD4', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22c-4 0-7-3.5-7-8a7 7 0 0 1 14 0c0 4.5-3 8-7 8z"/><path d="M12 22v-8"/><path d="M9 13l3-3 3 3"/></svg>' },
  'Pasticceria':  { color: '#FF9800', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9"/><path d="M3 11l9 9 9-9"/><path d="M12 20v-9"/></svg>' },
  'Hamburgheria': { color: '#8D4E1A', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11h18"/><path d="M3 7a9 9 0 0 1 18 0"/><path d="M5 11v4a7 7 0 0 0 14 0v-4"/></svg>' },
  'Bar':          { color: '#0A84C6', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>' },
  'Pub':          { color: '#B7791F', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 22h8"/><path d="M12 11v11"/><path d="m19 3-7 8-7-8z"/></svg>' },
  'Panetteria':   { color: '#A9713A', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l19-9"/><path d="M3 11l9 9 9-9"/><path d="M12 20v-9"/></svg>' },
};

const CAT_ORDER = ['Bar', 'Caffè', 'Pasticceria', 'Ristorante', 'Pizza', 'Osteria', 'Cocktail Bar', 'Aperitivo', 'Vineria', 'Pub',
  'Gelateria', 'Panetteria', 'Street Food', 'Hamburgheria', 'Sushi', 'Rooftop'];
const PRICE = ['', '€', '€€', '€€€', '€€€€'];
const DAYS_IT = ['Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato','Domenica'];
const DUOMO = [45.4642, 9.1900];
const NEAR_KM = 1.5;       // raggio di "vicino a te"
const FAR_KM = 15;         // oltre, l'utente non è a Milano
const PAGE = 20;           // locali mostrati per sezione

/* ── State ── */
let allLocali = [];
let dataState = 'loading'; // 'loading'|'ready'|'error'
let filterZona = null;
let filterCat  = null;
let filterOpenNow = false;
let searchQuery = '';
let favorites = new Set();
try { favorites = new Set(JSON.parse(localStorage.getItem('mlFav') || '[]')); } catch { /* preferiti illeggibili */ }
let detailMap = null;
let mainMap   = null;
let mainMarkers = [];
let userLocationMarker = null;
let previousScreen = 'vicino';
let zonaOrigin = 'scopri';  // da dove si è aperta la schermata zona
let currentZona = null;
let currentDetail = null;
let mapDirty = true;
let _searchTimer = null;
let _mapMoveTimer = null;
let userLat = null, userLon = null, geoState = 'pending'; // 'pending'|'granted'|'denied'
const _shown = { open: PAGE, unknown: PAGE, closed: PAGE };
const _scrollPos = {};
let _filterVersion = 0, _filteredCache = null, _filteredCacheVer = -1;
let _statusCache = new Map(), _statusMinute = -1;

/* ── Helpers ── */
const $ = id => document.getElementById(id);
const isActive = name => $(`screen-${name}`).classList.contains('active');

/* I dati arrivano da OpenStreetMap, modificabile da chiunque:
   ogni valore va neutralizzato prima di finire in innerHTML. */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ESC[c]);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const igUrl = h => `https://www.instagram.com/${encodeURIComponent(h)}/`;
const dirUrl = l => `https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`;
const siteName = u => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[/?#].*$/, '');

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function haversine(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
const formatDist = km => km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(1).replace('.', ',')} km`;

/* Punto da cui si misurano le distanze: l'utente, altrimenti il Duomo */
const origin = () => geoState === 'granted' ? [userLat, userLon] : DUOMO;
const distOf = l => haversine(...origin(), l.latitude, l.longitude);

function statusOf(l) {
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== _statusMinute) { _statusMinute = minute; _statusCache = new Map(); }
  let s = _statusCache.get(l.id);
  if (!s) { s = Hours.getStatus(l); _statusCache.set(l.id, s); }
  return s;
}
const isOpen = l => statusOf(l).state === 'open';
const RANK = { open: 0, unknown: 1, holiday: 1, closed: 2 };
const byOpenThenDistance = list => list
  .map(l => ({ l, r: RANK[statusOf(l).state], d: distOf(l) }))
  .sort((a, b) => a.r - b.r || a.d - b.d).map(x => x.l);

function badgeHtml(l) {
  const s = statusOf(l);
  const cls = s.state === 'open' ? (s.closesIn <= 45 ? 'soon' : 'open') : s.state === 'closed' ? 'closed' : 'unknown';
  return `<span class="hours-badge ${cls}">${esc(Hours.statusLabel(s))}</span>`;
}

const ICONS = {
  ig: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg>',
  web: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  dir: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>',
  tel: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  heart: on => `<svg width="18" height="18" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  chev: '<svg class="info-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>',
};

function quickLinks(l) {
  const link = (href, cls, icon, text) =>
    `<a class="quick-link ${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${text}: ${esc(l.name)}">${icon}<span>${text}</span></a>`;
  return `<div class="quick-links">
    ${l.instagramHandle ? link(igUrl(l.instagramHandle), 'ig', ICONS.ig, 'Instagram') : ''}
    ${safeUrl(l.websiteURL) ? link(l.websiteURL, 'web', ICONS.web, 'Sito') : ''}
    ${link(dirUrl(l), 'dir', ICONS.dir, 'Indicazioni')}
  </div>`;
}

const message = text => `<p class="list-message">${esc(text)}</p>`;

/* ── Boot ── */
document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

  const deepLink = location.hash.startsWith('#locale=');
  $('onboarding').classList.toggle('hidden', !!localStorage.getItem('mlObSeen') || deepLink);
  $('ob-start').addEventListener('click', () => {
    localStorage.setItem('mlObSeen', '1');
    $('onboarding').classList.add('hidden');
    initGeolocation(); // il permesso si chiede dopo aver spiegato a cosa serve
  });

  const savedCat = localStorage.getItem('mlFilterCat');
  if (CAT_META[savedCat]) filterCat = savedCat;
  filterOpenNow = localStorage.getItem('mlFilterOpen') === 'true';

  buildCatBar('cat-bar');
  buildCatBar('vicino-cat-bar');
  bindTabs();
  bindSearch();
  $('btn-filter').addEventListener('click', openDrawer);
  $('filter-overlay').addEventListener('click', closeDrawer);
  $('back-from-zona').addEventListener('click', () => goBack(zonaOrigin));
  $('back-from-detail').addEventListener('click', () => {
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* file:// */ }
    goBack(previousScreen);
  });
  window.addEventListener('hashchange', openDeepLink);

  initMainMap();
  renderVicino();
  loadData();
  loadZonePhotos().then(renderScopri).catch(() => {});
  if ($('onboarding').classList.contains('hidden')) initGeolocation();

  // Aggiorna aperto/chiuso ogni minuto, senza disturbare chi sta scorrendo
  setInterval(() => {
    invalidateFilters();
    renderCurrent();
  }, 60000);
});

async function loadData() {
  dataState = 'loading';
  renderCurrent();
  try {
    const r = await fetch('./places.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    allLocali = data.places;
    allLocali.forEach(l => {
      l.tags = l.tags || [];
      l.address = l.address || '';
      l._search = plain([l.name, l.categoria, l.zona, l.address, ...l.tags].join(' '));
    });
    dataState = 'ready';
    if (data.updated) $('data-credit-date').textContent = ` · dati del ${data.updated.split('-').reverse().join('/')}`;
  } catch {
    dataState = 'error';
  }
  invalidateFilters();
  updateFavBadge();
  renderCurrent();
  openDeepLink();
}

function openDeepLink() {
  if (dataState !== 'ready' || !location.hash.startsWith('#locale=')) return;
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(8)); } catch { /* link malformato */ }
  const l = allLocali.find(x => x.id === id);
  if (!l) showToast('Locale non trovato');
  else if (!(isActive('detail') && currentDetail === l)) showDetail(l, 'vicino');
}

function goBack(target) {
  showScreen(target);
  renderCurrent();
  requestAnimationFrame(() => restoreScroll(target));
}

function renderCurrent() {
  if (isActive('vicino')) renderVicino();
  else if (isActive('scopri')) renderScopri();
  else if (isActive('zona')) renderZona();
  else if (isActive('preferiti')) renderFav();
  else if (isActive('mappa')) refreshMap();
}

/* ── Filtri ── */
function invalidateFilters() { _filterVersion++; mapDirty = true; }

function filtersChanged() {
  _shown.open = _shown.unknown = _shown.closed = PAGE;
  invalidateFilters();
  syncChips();
  renderCurrent();
}

function filtered() {
  if (_filterVersion === _filteredCacheVer) return _filteredCache;
  const words = plain(searchQuery).split(/\s+/).filter(Boolean);
  _filteredCacheVer = _filterVersion;
  _filteredCache = allLocali.filter(l =>
    (!filterZona || l.zona === filterZona) &&
    (!filterCat || l.categoria === filterCat) &&
    words.every(w => l._search.includes(w)) &&
    (!filterOpenNow || isOpen(l)));
  return _filteredCache;
}

function bindSearch() {
  const inputs = [$('search-input'), $('vicino-search-input')];
  inputs.forEach(input => input.addEventListener('input', () => {
    clearTimeout(_searchTimer);
    _searchTimer = setTimeout(() => {
      searchQuery = input.value.trim();
      inputs.forEach(other => { if (other !== input) other.value = input.value; });
      filtersChanged();
    }, 150);
  }));
}

function buildCatBar(containerId) {
  const bar = $(containerId);
  const add = (cls, text, onClick) => {
    const b = document.createElement('button');
    b.className = `cat-chip ${cls}`;
    b.textContent = text;
    b.addEventListener('click', onClick);
    bar.appendChild(b);
    return b;
  };
  add('zone-chip', '', () => { filterZona = null; filtersChanged(); });
  add('open-now-chip', 'Aperto ora', () => {
    filterOpenNow = !filterOpenNow;
    localStorage.setItem('mlFilterOpen', filterOpenNow);
    filtersChanged();
  });
  CAT_ORDER.forEach(name => {
    add('', name, () => {
      filterCat = filterCat === name ? null : name;
      localStorage.setItem('mlFilterCat', filterCat || '');
      filtersChanged();
    }).dataset.cat = name;
  });
  syncChips();
}

function syncChips() {
  const set = (el, on) => { el.classList.toggle('active', on); el.setAttribute('aria-pressed', on); };
  document.querySelectorAll('.open-now-chip').forEach(c => set(c, filterOpenNow));
  document.querySelectorAll('.cat-chip[data-cat]').forEach(c => set(c, c.dataset.cat === filterCat));
  document.querySelectorAll('.zone-chip').forEach(c => {
    c.hidden = !filterZona;
    c.textContent = `${filterZona} ✕`;
    set(c, !!filterZona);
  });
  $('btn-filter').classList.toggle('active', !!filterZona);
}

/* ── Scheda in lista ── */
function makeLocaleItem(l, from) {
  const meta = CAT_META[l.categoria] || { color: '#888', icon: '' };
  const fav = favorites.has(l.id);
  const div = document.createElement('div');
  div.className = 'locale-item';
  div.innerHTML = `
    <div class="locale-icon-wrap" style="background:${meta.color}18">${meta.icon.replaceAll('currentColor', meta.color)}</div>
    <div class="locale-body">
      <button class="locale-open">
        <span class="locale-name">${esc(l.name)}</span>
        <span class="locale-meta">
          <span class="dist-badge">${formatDist(distOf(l))}</span>
          <span class="cat-text">${esc(l.categoria)}${l.priceRange ? ` · ${PRICE[l.priceRange] || ''}` : ''}</span>
        </span>
        ${badgeHtml(l)}
        ${l.address ? `<span class="locale-address">${esc(l.address)}</span>` : ''}
      </button>
      ${quickLinks(l)}
    </div>
    <button class="fav-btn${fav ? ' active' : ''}" data-id="${esc(l.id)}" aria-label="Preferito" aria-pressed="${fav}">${ICONS.heart(fav)}</button>`;
  const open = () => showDetail(l, from);
  div.querySelector('.locale-open').addEventListener('click', open);
  div.querySelector('.locale-icon-wrap').addEventListener('click', open);
  div.querySelector('.fav-btn').addEventListener('click', () => toggleFav(l));
  return div;
}

function appendItems(el, items, from) {
  const frag = document.createDocumentFragment();
  items.forEach(l => frag.appendChild(makeLocaleItem(l, from)));
  el.appendChild(frag);
}

function moreButton(text, onClick) {
  const b = document.createElement('button');
  b.className = 'load-more-btn';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

/* Mostra stato di caricamento/errore; true se i dati non sono pronti */
function notReady(el) {
  if (dataState === 'ready') return false;
  el.innerHTML = message(dataState === 'loading' ? 'Carico i locali…' : 'Non riesco a caricare i locali. Controlla la connessione.');
  if (dataState === 'error') el.appendChild(moreButton('Riprova', loadData));
  return true;
}

/* ── Vicino a te ── */
function renderVicino() {
  const list = $('vicino-list'), banner = $('geo-banner'), subtitle = $('vicino-subtitle');
  const scroll = list.scrollTop;
  banner.classList.add('hidden');
  subtitle.textContent = 'Vicino a te';
  if (notReady(list)) return;
  if (geoState === 'pending') { list.innerHTML = message('Cerco la tua posizione…'); return; }

  const far = geoState === 'granted' && haversine(userLat, userLon, ...DUOMO) > FAR_KM;
  if (geoState === 'denied' || far) {
    banner.classList.remove('hidden');
    banner.innerHTML = far
      ? 'Sembra che tu non sia a Milano: le distanze sono dalla tua posizione.'
      : 'Posizione non disponibile: distanze dal Duomo. <button class="retry-geo-btn">Riprova</button>';
    const retry = banner.querySelector('button');
    if (retry) retry.addEventListener('click', initGeolocation);
  }

  const groups = { open: [], unknown: [], closed: [] };
  filtered().map(l => ({ l, d: distOf(l) })).sort((a, b) => a.d - b.d).forEach(x => {
    const s = statusOf(x.l).state;
    groups[s === 'holiday' ? 'unknown' : s].push(x);
  });
  const near = groups.open.filter(x => x.d <= NEAR_KM);
  subtitle.textContent = near.length ? `${near.length} ${near.length === 1 ? 'aperto' : 'aperti'} entro 1,5 km` : 'Vicino a te';

  list.innerHTML = '';
  // Gli aperti lontani non devono coprire quelli dietro l'angolo senza orari
  const openList = filterOpenNow || searchQuery || near.length < 3 ? groups.open : near;
  const festivo = groups.unknown.some(x => statusOf(x.l).state === 'holiday');
  section(list, 'open', 'Aperti ora', openList,
    openList === groups.open && near.length < 3 && groups.open.length ? 'Pochi aperti confermati qui vicino: ecco i più vicini in città.' : '');
  section(list, 'unknown', 'Orari da verificare', groups.unknown,
    festivo ? 'Oggi è festivo: controlla su Instagram, sul sito o per telefono.' : 'Potrebbero essere aperti: controlla su Instagram o sul sito.');
  section(list, 'closed', 'Chiusi ora', groups.closed, '');
  if (!list.children.length) {
    list.innerHTML = message(filterOpenNow ? 'Nessun locale con orari confermati risulta aperto ora con questi filtri.' : 'Nessun risultato');
  }
  list.scrollTop = scroll;
}

function section(list, key, title, items, note) {
  if (!items.length) return;
  const head = document.createElement('div');
  head.className = `section-head ${key}`;
  head.innerHTML = `<h2>${title} <span>${items.length.toLocaleString('it')}</span></h2>${note ? `<p>${note}</p>` : ''}`;
  list.appendChild(head);
  appendItems(list, items.slice(0, _shown[key]).map(x => x.l), 'vicino');
  if (items.length > _shown[key]) {
    list.appendChild(moreButton('Mostra altri', () => { _shown[key] += PAGE * 2; renderVicino(); }));
  }
}

function initGeolocation() {
  const denied = () => { geoState = 'denied'; renderCurrent(); };
  if (!navigator.geolocation) return denied();
  geoState = 'pending';
  renderCurrent();
  navigator.geolocation.getCurrentPosition(pos => {
    userLat = pos.coords.latitude; userLon = pos.coords.longitude; geoState = 'granted';
    showUserLocation();
    if (mainMap && haversine(userLat, userLon, ...DUOMO) <= FAR_KM) mainMap.setView([userLat, userLon], 15);
    renderCurrent();
  }, denied, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

/* ── Scopri ── */
function renderScopri() {
  const grid = $('zone-grid');
  if (notReady(grid)) return;
  const scroll = grid.scrollTop;
  const byZona = {};
  filtered().forEach(l => { (byZona[l.zona] = byZona[l.zona] || []).push(l); });
  const zones = Object.entries(byZona).map(([zona, items]) => {
    const lat = items.reduce((s, l) => s + l.latitude, 0) / items.length;
    const lon = items.reduce((s, l) => s + l.longitude, 0) / items.length;
    return { zona, items, dist: zona === 'Altre zone' ? Infinity : haversine(...origin(), lat, lon) };
  }).sort((a, b) => a.dist - b.dist);
  grid.innerHTML = zones.length ? '' : message('Nessun risultato');
  zones.forEach(({ zona, items, dist }) => {
    const meta = ZONE_META[zona] || { color: '#888' };
    const open = items.filter(isOpen).length;
    const card = document.createElement('button');
    card.className = 'zone-card';
    card.style.background = `linear-gradient(145deg,${meta.color}e0,${meta.color}88)`;
    card.innerHTML = `
      ${meta.photo ? `<img class="zone-card-img" src="${esc(meta.photo)}" alt="" loading="lazy" />` : ''}
      <span class="zone-card-overlay">
        <span class="zone-name">${esc(zona)}</span>
        <span class="zone-count">${items.length} locali${dist !== Infinity && geoState === 'granted' ? ` · ${formatDist(dist)}` : ''}</span>
        ${open ? `<span class="zone-open-pill">${open} ${open === 1 ? 'aperto' : 'aperti'}</span>` : ''}
      </span>`;
    const img = card.querySelector('img');
    if (img) img.addEventListener('error', () => img.remove());
    card.addEventListener('click', () => showZona(zona, 'scopri'));
    grid.appendChild(card);
  });
  grid.scrollTop = scroll;
}

/* ── Zona ── */
let _zonaShown = 60;
function showZona(zona, from) {
  saveScroll(from);
  zonaOrigin = from;
  currentZona = zona;
  _zonaShown = 60;
  $('zona-title').textContent = zona;
  $('back-zona-label').textContent = from === 'mappa' ? 'Mappa' : 'Scopri';
  const meta = ZONE_META[zona] || {};
  $('zona-hero').style.display = meta.photo ? 'block' : 'none';
  if (meta.photo) $('zona-hero-img').src = meta.photo;
  $('zona-hero-desc').textContent = meta.desc || '';
  $('zona-list').scrollTop = 0;
  showScreen('zona');
  renderZona();
}

function renderZona() {
  const list = $('zona-list'), scroll = list.scrollTop;
  const items = byOpenThenDistance(filtered().filter(l => l.zona === currentZona));
  list.innerHTML = items.length ? '' : message('Nessun risultato');
  appendItems(list, items.slice(0, _zonaShown), 'zona');
  if (items.length > _zonaShown) list.appendChild(moreButton(`Mostra altri (${items.length - _zonaShown})`, () => { _zonaShown += 60; renderZona(); }));
  list.scrollTop = scroll;
}

/* ── Condividi, toast, scroll ── */
async function shareLocale(l) {
  const text = [`${l.name} — ${l.zona}, Milano`, l.address].filter(Boolean).join('\n');
  try {
    if (navigator.share) await navigator.share({ title: l.name, text, url: location.href });
    else { await navigator.clipboard.writeText(`${text}\n${location.href}`); showToast('Link copiato'); }
  } catch (e) {
    if (e.name !== 'AbortError') showToast('Condivisione non riuscita');
  }
}

let _toastTimer = null;
function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

const _SCROLL_ELS = { vicino: 'vicino-list', scopri: 'zone-grid', zona: 'zona-list', preferiti: 'fav-list' };
function saveScroll(screen) { if (_SCROLL_ELS[screen]) _scrollPos[screen] = $(_SCROLL_ELS[screen]).scrollTop; }
function restoreScroll(screen) { if (_SCROLL_ELS[screen] && _scrollPos[screen] != null) $(_SCROLL_ELS[screen]).scrollTop = _scrollPos[screen]; }

/* ── Dettaglio ── */
function showDetail(l, from) {
  saveScroll(from);
  previousScreen = from;
  currentDetail = l;
  const meta = CAT_META[l.categoria] || { color: '#888' };

  $('detail-hero').style.background = `linear-gradient(145deg,${meta.color},${meta.color}99)`;
  $('detail-hero-overlay').innerHTML = `
    <div class="detail-hero-name">${esc(l.name)}</div>
    <div class="detail-hero-sub">${esc([l.categoria, l.zona, PRICE[l.priceRange || 0]].filter(Boolean).join(' · '))}</div>`;
  const favBtn = $('detail-fav-floating');
  favBtn.dataset.id = l.id;
  favBtn.onclick = () => toggleFav(l);
  syncFavButtons(l.id);
  $('detail-share-btn').onclick = () => shareLocale(l);

  const today = Hours.weekday(Hours.romeNow());
  const row = (day, hours, cls = '') => `
    <div class="schedule-row ${cls}"><span class="schedule-day">${day}</span>
    <span class="schedule-hours${hours ? '' : ' schedule-closed'}">${hours ? esc(hours.replaceAll(',', ' · ').replaceAll('-', '–')) : 'Chiuso'}</span></div>`;
  const schedule = l.hours ? `
    <details class="schedule-section">
      <summary class="schedule-toggle">Orari settimanali</summary>
      <div class="schedule-body">
        ${DAYS_IT.map((d, i) => row(d, l.hours[i], i === today ? 'today' : '')).join('')}
        ${l.holidayHours ? row('Festivi', l.holidayHours === 'off' ? null : l.holidayHours) : ''}
      </div>
    </details>` : l.hoursText ? `<p class="hours-text">Orari indicati: ${esc(l.hoursText)}</p>` : '';

  const info = (href, icon, text) =>
    `<a class="info-row" href="${esc(href)}" ${href.startsWith('tel:') ? '' : 'target="_blank" rel="noopener noreferrer"'}><span class="info-icon">${icon}</span><span class="info-text">${esc(text)}</span>${ICONS.chev}</a>`;
  const place = `${l.latitude},${l.longitude}`;
  const query = encodeURIComponent([l.name, l.address, 'Milano'].filter(Boolean).join(', '));

  $('detail-body').innerHTML = `
    <div class="detail-status">${badgeHtml(l)} <span class="dist-badge">${formatDist(distOf(l))}${geoState === 'granted' ? '' : ' dal Duomo'}</span></div>
    <div class="detail-card">
      ${l.instagramHandle ? info(igUrl(l.instagramHandle), ICONS.ig, `@${l.instagramHandle}`) : ''}
      ${safeUrl(l.websiteURL) ? info(l.websiteURL, ICONS.web, siteName(l.websiteURL)) : ''}
      ${l.phone ? info(`tel:${l.phone}`, ICONS.tel, l.phone) : ''}
      ${info(dirUrl(l), ICONS.dir, l.address || 'Indicazioni stradali')}
      ${!l.instagramHandle && !safeUrl(l.websiteURL) ? info(`https://www.google.com/search?q=${query}`, ICONS.web, 'Cerca orari e info su Google') : ''}
    </div>
    ${schedule}
    ${l.tags.length ? `<div class="tag-row">${l.tags.map(t => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${l.description ? `<p class="detail-desc">${esc(l.description)}</p>` : ''}
    <div class="map-collapsible open"><div id="detail-map"></div></div>
    <div class="maps-row">
      <a class="detail-maps-btn" href="https://maps.apple.com/?q=${encodeURIComponent(l.name)}&amp;ll=${place}" target="_blank" rel="noopener noreferrer">Apple Maps</a>
      <a class="detail-maps-btn maps-btn-google" href="https://www.google.com/maps/search/?api=1&amp;query=${query}" target="_blank" rel="noopener noreferrer">Google Maps</a>
    </div>
    ${/^osm-[nwr]\d+$/.test(l.id) ? `<a class="osm-edit" href="https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[l.id[4]]}/${l.id.slice(5)}" target="_blank" rel="noopener noreferrer">Dati sbagliati? Correggili su OpenStreetMap</a>` : ''}`;
  $('detail-body').scrollTop = 0;

  try { history.replaceState(null, '', '#locale=' + encodeURIComponent(l.id)); } catch { /* file:// */ }
  showScreen('detail');

  if (detailMap) { detailMap.remove(); detailMap = null; }
  if (!window.L) return;
  detailMap = L.map('detail-map', { zoomControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false })
    .setView([l.latitude, l.longitude], 16);
  addTiles(detailMap);
  L.marker([l.latitude, l.longitude], { icon: pinIcon(l) }).addTo(detailMap);
}

/* ── Mappa ── */
function addTiles(map) {
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);
}

function pinIcon(l) {
  const meta = CAT_META[l.categoria] || { color: '#007AFF', icon: '' };
  return L.divIcon({
    className: '', iconSize: [32, 40], iconAnchor: [16, 40],
    html: `<div class="map-pin ${statusOf(l).state}"><div class="map-pin-circle">${meta.icon.replaceAll('currentColor', meta.color)}</div><div class="map-pin-tail"></div></div>`,
  });
}

function showUserLocation() {
  if (!mainMap || geoState !== 'granted') return;
  if (userLocationMarker) userLocationMarker.remove();
  const icon = L.divIcon({ className: '', html: '<div class="user-pin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
  userLocationMarker = L.marker([userLat, userLon], { icon, zIndexOffset: 1000, interactive: false }).addTo(mainMap);
}

function initMainMap() {
  if (!window.L) { $('main-map').innerHTML = message('Mappa non disponibile senza connessione.'); return; }
  mainMap = L.map('main-map', { zoomControl: false }).setView(DUOMO, 14);
  addTiles(mainMap);
  L.control.zoom({ position: 'topright' }).addTo(mainMap);
  mainMap.on('moveend', () => {
    mapDirty = true;
    clearTimeout(_mapMoveTimer);
    _mapMoveTimer = setTimeout(() => { if (isActive('mappa')) refreshMap(); }, 150);
  });
  mainMap.on('click', () => $('map-sheet').classList.add('hidden'));
  $('map-locate-btn').addEventListener('click', () => {
    if (geoState === 'granted') mainMap.flyTo([userLat, userLon], Math.max(mainMap.getZoom(), 16), { duration: 0.5 });
    else { if (geoState === 'denied') showToast('Consenti la posizione nelle impostazioni del browser'); initGeolocation(); }
  });
}

const MAX_PINS = 80;
function refreshMap() {
  if (!mainMap || !mapDirty || dataState !== 'ready') return;
  mapDirty = false;
  mainMarkers.forEach(m => m.remove());
  mainMarkers = [];
  const hint = $('map-hint');

  if (mainMap.getZoom() < 14) {
    hint.textContent = 'Ingrandisci o tocca una zona';
    const count = {};
    filtered().forEach(l => {
      const z = count[l.zona] = count[l.zona] || { n: 0, lat: 0, lon: 0 };
      z.n++; z.lat += l.latitude; z.lon += l.longitude;
    });
    Object.entries(count).forEach(([zona, z]) => {
      if (zona === 'Altre zone') return;
      const color = (ZONE_META[zona] || {}).color || '#007AFF';
      const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="zone-pill" style="background:${color}">${esc(zona)} <b>${z.n}</b></div>` });
      mainMarkers.push(L.marker([z.lat / z.n, z.lon / z.n], { icon, title: zona }).addTo(mainMap).on('click', () => showZona(zona, 'mappa')));
    });
    return;
  }

  const c = mainMap.getCenter(), bounds = mainMap.getBounds();
  const visible = filtered().filter(l => bounds.contains([l.latitude, l.longitude]))
    .map(l => ({ l, r: RANK[statusOf(l).state], d: haversine(c.lat, c.lng, l.latitude, l.longitude) }))
    .sort((a, b) => a.r - b.r || a.d - b.d);
  const open = visible.filter(x => x.r === 0).length;
  hint.textContent = visible.length > MAX_PINS
    ? `${open} aperti · ingrandisci per vedere tutti i ${visible.length} locali`
    : `${open} aperti su ${visible.length} locali`;
  visible.slice(0, MAX_PINS).forEach(({ l, r }) => {
    mainMarkers.push(L.marker([l.latitude, l.longitude], { icon: pinIcon(l), title: l.name, zIndexOffset: r === 0 ? 500 : 0 })
      .addTo(mainMap).on('click', () => showMapSheet(l)));
  });
}

function showMapSheet(l) {
  const sheet = $('map-sheet'), fav = favorites.has(l.id);
  $('map-sheet-content').innerHTML = `
    <div class="sheet-name">${esc(l.name)}</div>
    <div class="sheet-sub">${esc([l.categoria, l.address].filter(Boolean).join(' · '))}</div>
    <div class="detail-status">${badgeHtml(l)}</div>
    ${quickLinks(l)}
    <div class="sheet-actions">
      <button class="sheet-detail-btn">Vedi dettagli</button>
      <button class="sheet-fav-btn${fav ? ' active' : ''}" data-id="${esc(l.id)}" aria-label="Preferito">${ICONS.heart(fav)}</button>
    </div>`;
  sheet.classList.remove('hidden');
  sheet.querySelector('.sheet-detail-btn').addEventListener('click', () => showDetail(l, 'mappa'));
  sheet.querySelector('.sheet-fav-btn').addEventListener('click', () => toggleFav(l));
}

/* ── Preferiti ── */
function renderFav() {
  const list = $('fav-list'), empty = $('fav-empty');
  if (notReady(list)) return;
  const items = byOpenThenDistance(allLocali.filter(l => favorites.has(l.id)));
  empty.classList.toggle('hidden', items.length > 0);
  list.style.display = items.length ? '' : 'none';
  list.innerHTML = '';
  appendItems(list, items, 'preferiti');
}

function syncFavButtons(id) {
  const on = favorites.has(id);
  document.querySelectorAll('[data-id]').forEach(b => {
    if (b.dataset.id !== id) return;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
    b.querySelector('svg').setAttribute('fill', on ? 'currentColor' : 'none');
  });
}

function updateFavBadge() {
  $('fav-badge').textContent = allLocali.filter(l => favorites.has(l.id)).length || '';
}

function toggleFav(l) {
  if (!favorites.delete(l.id)) favorites.add(l.id);
  localStorage.setItem('mlFav', JSON.stringify([...favorites]));
  syncFavButtons(l.id);
  updateFavBadge();
  if (isActive('preferiti')) renderFav();
}

/* ── Navigazione ── */
function bindTabs() {
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
    if (isActive('detail')) { try { history.replaceState(null, '', location.pathname + location.search); } catch { /* file:// */ } }
    showScreen(tab.dataset.tab);
    renderCurrent();
  }));
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === `screen-${name}`));
  document.querySelectorAll('.tab').forEach(t => { if (_isTab(name)) t.classList.toggle('active', t.dataset.tab === name); });
  $('map-sheet').classList.add('hidden');
  if (name === 'mappa' && mainMap) { mainMap.invalidateSize(); mapDirty = true; }
}
const _isTab = name => !!document.querySelector(`.tab[data-tab="${name}"]`);

/* ── Selettore zona ── */
function openDrawer() {
  const list = $('drawer-zone-list');
  list.innerHTML = '';
  const add = (zona, label, color) => {
    const b = document.createElement('button');
    b.className = 'drawer-item';
    b.innerHTML = `<span class="drawer-item-left"><span class="drawer-zone-dot" style="background:${color}"></span>${esc(label)}</span>${filterZona === zona ? '<span class="drawer-check">✓</span>' : ''}`;
    b.addEventListener('click', () => { filterZona = zona; closeDrawer(); filtersChanged(); });
    list.appendChild(b);
  };
  add(null, 'Tutte le zone', '#AEAEB2');
  Object.entries(ZONE_META).forEach(([zona, meta]) => add(zona, zona, meta.color));
  const clear = document.createElement('button');
  clear.className = 'drawer-clear';
  clear.textContent = 'Azzera tutti i filtri';
  clear.addEventListener('click', () => {
    filterZona = filterCat = null; filterOpenNow = false; searchQuery = '';
    $('search-input').value = $('vicino-search-input').value = '';
    localStorage.removeItem('mlFilterCat'); localStorage.removeItem('mlFilterOpen');
    closeDrawer(); filtersChanged();
  });
  list.appendChild(clear);
  $('filter-overlay').classList.remove('hidden');
  $('filter-drawer').classList.remove('hidden');
}

function closeDrawer() {
  $('filter-overlay').classList.add('hidden');
  $('filter-drawer').classList.add('hidden');
}
