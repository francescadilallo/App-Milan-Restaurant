/* Milano. — web app. Dati: places.json (generato da scripts/build_places.py), orari: hours.js */

/* ── Zone ── */
const ZONES = {
  'Navigli': 'Il quartiere dei canali, cuore della movida milanese. Aperitivi sul Naviglio Grande, cocktail bar storici e osterie autentiche.',
  'Brera': 'Il quartiere degli artisti. Gallerie, boutique e ristoranti raffinati in strade acciottolate. La Milano bohémienne.',
  'Porta Venezia': 'Quartiere multiculturale e vivace. Wine bar naturali, caffè indipendenti e una scena gastronomica in continua evoluzione.',
  'Isola': 'Il quartiere creativo per eccellenza. Dal Ceresio 7 ai cortili nascosti, Isola mescola design e autenticità.',
  'Tortona': 'Ex zona industriale diventata capitale del design. Spazi creativi, ristoranti stellati e cocktail bar botanici.',
  'NoLo': 'North of Loreto: il quartiere più trendy di Milano. Pasticcerie di design, pescherie informali e locali indipendenti.',
  'Centrale': 'Intorno alla maestosa stazione. Osterie autentiche, bar storici e una cucina popolare milanese rimasta intatta.',
  'Duomo': 'Il cuore di Milano. Dalla Galleria Vittorio Emanuele alle trattorie nascoste nei vicoli del centro storico.',
  'Moscova': 'Quartiere elegante e residenziale. Ristoranti stellati, bar raffinati e una clientela che sa cosa vuole.',
  'Lambrate': 'Quartiere east side in piena trasformazione. Il birrificio storico, spazi industriali e una vibe autentica.',
  'Città Studi': 'Il quartiere universitario di Milano. Pizzerie economiche, gastronomie di qualità e caffè da mattina a notte.',
  'Loreto': 'Crocevia tra NoLo e Porta Venezia. Pizza al taglio gourmet, bar di quartiere moderni e una scena in rapida crescita.',
  'Chinatown': 'Il quartiere cinese di Milano lungo Via Paolo Sarpi. Ristoranti autentici, dim sum, pasticcerie e una vivace scena gastronomica asiatica.',
  'Sempione': 'Il polmone verde di Milano. Bar e ristoranti intorno al Parco Sempione, tra l\'Arco della Pace e il Castello Sforzesco.',
  'Porta Romana': 'Quartiere residenziale e gastronomico. Ristoranti di qualità, wine bar e caffè nel cuore della Milano borghese.',
  'Ticinese': 'Tra le Colonne di San Lorenzo e i Navigli. Aperitivo al tramonto, osterie storiche e locali bohémien.',
  'Repubblica': 'Centro business e hotel di lusso. Ristoranti di qualità, cocktail bar e una gastronomia internazionale.',
  'Corvetto': 'Quartiere multiculturale in trasformazione. Cucine del mondo, locali di quartiere e una scena gastronomica autentica.',
  'Bovisa': 'Il quartiere del Politecnico. Pizzerie, bar universitari e una vibrante scena giovane intorno al campus.',
  'Washington': 'Quartiere residenziale vicino alla Fiera. Ristoranti di quartiere, enoteche e una gastronomia autentica milanese.',
  'Niguarda': 'Quartiere nord di Milano in crescita. Bar di quartiere, pizzerie e una scena locale genuina lontana dai turisti.',
  'Greco': 'Quartiere operaio con carattere. Trattorie popolari, bar storici e un\'autenticità milanese difficile da trovare altrove.',
  'Altre zone': 'Tutti gli altri quartieri di Milano.',
};

/* Voce di Wikipedia da cui prendere la foto della zona */
const ZONE_WIKI = {
  'Navigli': 'Navigli',
  'Brera': 'Pinacoteca_di_Brera',
  'Porta Venezia': 'Porta_Venezia',
  'Isola': 'Bosco_Verticale',
  'Tortona': 'Fondazione_Prada',
  'NoLo': 'Via_Padova',
  'Centrale': 'Milano_Centrale_railway_station',
  'Duomo': 'Milan_Cathedral',
  'Moscova': 'Giardini_Pubblici_Indro_Montanelli',
  'Lambrate': 'Parco_Lambro',
  'Città Studi': 'University_of_Milan',
  'Loreto': 'Piazzale_Loreto',
  'Chinatown': 'Via_Paolo_Sarpi',
  'Sempione': 'Parco_Sempione',
  'Porta Romana': 'Porta_Romana,_Milan',
  'Ticinese': 'Colonne_di_San_Lorenzo',
  'Repubblica': 'Piazza_della_Repubblica,_Milan',
  'Corvetto': 'Corvetto',
  'Bovisa': 'Politecnico_di_Milano',
  'Washington': 'Fieramilanocity',
  'Niguarda': 'Niguarda',
  'Greco': 'Greco,_Milan',
};
const zonePhotos = {};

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
    if (ZONE_WIKI[zona]) zonePhotos[zona] = cached[zona];
  }
  if (fresh && Object.keys(cached).length > 10) return;

  // Fetch missing/stale from Wikipedia
  const updated = { ...cached };
  await Promise.all(Object.entries(ZONE_WIKI).map(async ([zona, wiki]) => {
    try {
      const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(wiki)}&prop=pageimages&format=json&pithumbsize=800&origin=*`;
      const r = await fetch(url);
      if (!r.ok) return;
      const data = await r.json();
      const pages = data.query && data.query.pages;
      if (!pages) return;
      const page = Object.values(pages)[0];
      const src = page && page.thumbnail && page.thumbnail.source;
      if (src) {
        zonePhotos[zona] = src;
        updated[zona] = src;
      }
    } catch (e) { /* ignore network errors */ }
  }));
  localStorage.setItem(CACHE_KEY, JSON.stringify(updated));
  localStorage.setItem(CACHE_TIME_KEY, String(Date.now()));
}

const CATEGORIES = ['Bar', 'Caffè', 'Pasticceria', 'Ristorante', 'Pizza', 'Osteria', 'Cocktail Bar', 'Aperitivo', 'Vineria', 'Pub',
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
  const cls = s.state === 'open' || s.state === 'closed' ? s.state : 'unknown';
  return `<span class="status ${cls}">${esc(Hours.statusLabel(s))}</span>`;
}

const icon = path => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
  ig: icon('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.8h.01"/>'),
  web: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>'),
  dir: icon('<path d="M3 11 21 3l-8 18-2-8z"/>'),
  tel: icon('<path d="M21 16.9v2.6a2 2 0 0 1-2.2 2A18 18 0 0 1 2.5 5.2 2 2 0 0 1 4.5 3h2.6l2 5-2 1.6a14 14 0 0 0 6.3 6.3L15 14z"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  pin: icon('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  look: icon('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
};
const heart = on => `<svg width="20" height="20" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
const favButton = l => `<button class="fav-btn" data-id="${esc(l.id)}" aria-label="Preferito: ${esc(l.name)}" aria-pressed="${favorites.has(l.id)}">${heart(favorites.has(l.id))}</button>`;
const metaLine = parts => esc(parts.filter(Boolean).join(' · '));

/* ── Aspetto: tema e colore ── */
const THEMES = { auto: 'Automatico', light: 'Light', dark: 'Dark' };
const COLORS = { blu: 'Blu notte', verde: 'Verde bosco', rosso: 'Rosso Milano' };
const darkDevice = matchMedia('(prefers-color-scheme: dark)');
const savedTheme = () => { const t = localStorage.getItem('mlTheme'); return t === 'light' || t === 'dark' ? t : 'auto'; };

function applyLook() {
  const t = savedTheme(), color = localStorage.getItem('mlColor');
  const theme = t === 'auto' ? (darkDevice.matches ? 'dark' : 'light') : t;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.color = COLORS[color] ? color : 'blu';
  document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#0d0e11' : '#ffffff';
  document.querySelectorAll('[data-set-theme]').forEach(b => setPressed(b, b.dataset.setTheme === t));
  document.querySelectorAll('[data-set-color]').forEach(b => setPressed(b, b.dataset.setColor === root.dataset.color));
}
const setPressed = (el, on) => { el.classList.toggle('active', on); el.setAttribute('aria-pressed', on); };

function bindLook() {
  $('look-themes').innerHTML = Object.entries(THEMES).map(([k, v]) => `<button class="cat-chip" data-set-theme="${k}">${v}</button>`).join('');
  $('look-colors').innerHTML = Object.entries(COLORS).map(([k, v]) => `<button class="swatch" data-set-color="${k}"><i data-color="${k}"></i>${v}</button>`).join('');
  $('look-themes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { localStorage.setItem('mlTheme', b.dataset.setTheme); applyLook(); } });
  $('look-colors').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { localStorage.setItem('mlColor', b.dataset.setColor); applyLook(); } });
  document.querySelectorAll('.theme-btn').forEach(b => {
    b.innerHTML = ICONS.look;
    b.setAttribute('aria-label', 'Aspetto: tema e colore');
    b.addEventListener('click', () => openPanel('look-drawer'));
  });
  $('look-done').addEventListener('click', closeDrawer);
  darkDevice.addEventListener('change', applyLook); // con "Automatico" segue il dispositivo
  applyLook();
}

function quickLinks(l) {
  const link = (href, svg, text) =>
    `<a class="quick-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${text}: ${esc(l.name)}">${svg}${text}</a>`;
  return `<div class="quick-links">
    ${l.instagramHandle ? link(igUrl(l.instagramHandle), ICONS.ig, 'Instagram') : ''}
    ${safeUrl(l.websiteURL) ? link(l.websiteURL, ICONS.web, 'Sito') : ''}
    ${link(dirUrl(l), ICONS.dir, 'Indicazioni')}
  </div>`;
}

const message = text => `<p class="list-message">${esc(text)}</p>`;

/* ── Boot ── */
document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

  bindLook();
  const deepLink = location.hash.startsWith('#locale=');
  $('onboarding').classList.toggle('hidden', !!localStorage.getItem('mlObSeen') || deepLink);
  $('ob-start').addEventListener('click', () => {
    localStorage.setItem('mlObSeen', '1');
    $('onboarding').classList.add('hidden');
    initGeolocation(); // il permesso si chiede dopo aver spiegato a cosa serve
  });

  const savedCat = localStorage.getItem('mlFilterCat');
  if (CATEGORIES.includes(savedCat)) filterCat = savedCat;
  filterOpenNow = localStorage.getItem('mlFilterOpen') === 'true';

  buildCatBar('cat-bar');
  buildCatBar('vicino-cat-bar');
  bindTabs();
  bindSearch();
  $('filter-overlay').addEventListener('click', closeDrawer);
  $('back-from-zona').addEventListener('click', () => goBack(zonaOrigin));
  $('back-from-detail').addEventListener('click', () => {
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* file:// */ }
    goBack(previousScreen);
  });
  window.addEventListener('hashchange', openDeepLink);

  $('vicino-scroll').addEventListener('scroll', () => {
    const bar = $('vicino-cat-bar');
    bar.classList.toggle('stuck', $('vicino-scroll').scrollTop > 0 && bar.getBoundingClientRect().top <= $('vicino-scroll').getBoundingClientRect().top + 1);
  }, { passive: true });
  initMainMap();
  renderVicino();
  loadData();
  loadZonePhotos().then(renderCurrent).catch(() => {});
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
    const r = await fetch('./places.json', { cache: 'no-cache' });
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
  add('zone-chip', '', () => { if (filterZona) { filterZona = null; filtersChanged(); } else openDrawer(); });
  add('open-now-chip', 'Aperto ora', () => {
    filterOpenNow = !filterOpenNow;
    localStorage.setItem('mlFilterOpen', filterOpenNow);
    filtersChanged();
  });
  CATEGORIES.forEach(name => {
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
    c.hidden = !filterZona && !!c.closest('#screen-scopri'); // lì le zone sono già l'elenco
    c.textContent = filterZona ? `${filterZona} ✕` : 'Zona';
    set(c, !!filterZona);
  });
}

/* ── Ora in testata e tempo che resta prima della chiusura ── */
let openView = localStorage.getItem('mlOpenView') === 'lista' ? 'lista' : 'carte';

function renderClock() {
  const { min } = Hours.romeNow(), h = Math.floor(min / 60);
  const mm = String(min % 60).padStart(2, '0');
  $('clock').textContent = h === 0 ? `È mezzanotte${min % 60 ? ` e ${min % 60}` : ''}.` : h === 1 ? `È l'1:${mm}.` : `Sono le ${h}:${mm}.`;
}

const closingSoon = s => s.state === 'open' && !s.allDay && s.closesIn <= 45;

function timeLeft(s) {
  if (s.allDay || s.closesIn <= 45) return Hours.statusLabel(s);
  const h = Math.floor(s.closesIn / 60), m = s.closesIn % 60;
  return `Aperto ancora ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')}`;
}

// barra piena = almeno 8 ore davanti
const timeBar = s => `<span class="left" aria-hidden="true"><i style="width:${s.allDay ? 100 : Math.max(3, Math.min(100, s.closesIn / 4.8))}%"></i></span>`;

/* ── Scheda in lista ── */
function makeLocaleItem(l, from) {
  const div = document.createElement('div');
  const s = statusOf(l), open = s.state === 'open';
  div.className = 'locale-item';
  if (closingSoon(s)) div.classList.add('soon');
  div.innerHTML = `
    <button class="locale-open">
      <span class="locale-name">${esc(l.name)}</span>
      <span class="locale-meta">${metaLine([formatDist(distOf(l)), l.categoria, PRICE[l.priceRange || 0], l.address])}</span>
      ${open ? `<span class="time-left">${timeLeft(s)}</span>${timeBar(s)}` : badgeHtml(l)}
    </button>
    ${favButton(l)}
    ${quickLinks(l)}`;
  div.querySelector('.locale-open').addEventListener('click', () => showDetail(l, from));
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
  b.className = 'btn load-more-btn';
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
  const scroll = $('vicino-scroll').scrollTop, deck = list.querySelector('.deck'), deckScroll = deck ? deck.scrollLeft : 0;
  renderClock();
  banner.classList.add('hidden');
  subtitle.textContent = 'Vediamo chi è aperto intorno a te.';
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
  subtitle.textContent = near.length ? `${near.length} ${near.length === 1 ? 'posto aperto' : 'posti aperti'} ${geoState === 'granted' ? 'intorno a te' : 'intorno al Duomo'}.` : 'Qui vicino nessun orario confermato.';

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
  $('vicino-scroll').scrollTop = scroll;
  const newDeck = list.querySelector('.deck');
  if (newDeck) newDeck.scrollLeft = deckScroll;
}

function section(list, key, title, items, note) {
  if (!items.length) return;
  const head = document.createElement('div');
  head.className = `section-head ${key}`;
  head.innerHTML = `<h2>${title} <span>${items.length.toLocaleString('it')}</span></h2>${note ? `<p>${note}</p>` : ''}`;
  list.appendChild(head);
  let target = list;
  if (key === 'open' && !searchQuery) { // quando si cerca, l'elenco è più veloce da leggere
    const cards = openView === 'carte';
    const b = document.createElement('button');
    b.className = 'view-btn';
    b.textContent = cards ? 'Vedi elenco' : 'Vedi carte';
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
  appendItems(target, items.slice(0, _shown[key]).map(x => x.l), 'vicino');
  if (items.length > _shown[key]) {
    target.appendChild(moreButton('Mostra altri', () => { _shown[key] += PAGE * 2; renderVicino(); }));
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
  const grid = $('zone-list');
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
    const open = items.filter(isOpen).length;
    const card = document.createElement('button');
    card.className = 'zone-card';
    card.innerHTML = `
      <span class="zone-photo">${zonePhotos[zona] ? `<img src="${esc(zonePhotos[zona])}" alt="" loading="lazy" />` : ICONS.pin}</span>
      <span class="zone-name">${esc(zona)}</span>
      <span class="zone-count${open ? ' open' : ''}">${open} ${open === 1 ? 'aperto' : 'aperti'}</span>
      <span class="zone-count">${items.length} ${items.length === 1 ? 'locale' : 'locali'}${dist !== Infinity && geoState === 'granted' ? ` · ${formatDist(dist)}` : ''}</span>`;
    const img = card.querySelector('img');
    if (img) img.addEventListener('error', () => { img.parentElement.innerHTML = ICONS.pin; });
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
  $('zona-list').scrollTop = 0;
  showScreen('zona');
  renderZona();
}

function renderZona() {
  const list = $('zona-list'), scroll = list.scrollTop;
  const items = byOpenThenDistance(filtered().filter(l => l.zona === currentZona));
  list.innerHTML = `<p class="zona-desc">${esc(ZONES[currentZona] || '')}</p>${items.length ? '' : message('Nessun risultato')}`;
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

const _SCROLL_ELS = { vicino: 'vicino-scroll', scopri: 'zone-list', zona: 'zona-list', preferiti: 'fav-list' };
function saveScroll(screen) { if (_SCROLL_ELS[screen]) _scrollPos[screen] = $(_SCROLL_ELS[screen]).scrollTop; }
function restoreScroll(screen) { if (_SCROLL_ELS[screen] && _scrollPos[screen] != null) $(_SCROLL_ELS[screen]).scrollTop = _scrollPos[screen]; }

/* ── Dettaglio ── */
function showDetail(l, from) {
  saveScroll(from);
  previousScreen = from;
  currentDetail = l;
  const favBtn = $('detail-fav');
  favBtn.dataset.id = l.id;
  favBtn.onclick = () => toggleFav(l);
  syncFavButtons(l.id);
  $('detail-share-btn').onclick = () => shareLocale(l);

  const today = Hours.weekday(Hours.romeNow());
  const row = (day, hours, cls = '') => `
    <div class="schedule-row ${cls}"><span>${day}</span>
    <span>${hours ? esc(hours.replaceAll(',', ' · ').replaceAll('-', '–')) : 'Chiuso'}</span></div>`;
  const schedule = l.hours ? `
    <details class="card schedule">
      <summary>Orari della settimana</summary>
      ${DAYS_IT.map((d, i) => row(d, l.hours[i], i === today ? 'today' : '')).join('')}
      ${l.holidayHours ? row('Festivi', l.holidayHours === 'off' ? null : l.holidayHours) : ''}
    </details>` : l.hoursText ? `<p class="card hours-text">Orari indicati: ${esc(l.hoursText)}</p>` : '';

  const ext = href => `href="${esc(href)}" target="_blank" rel="noopener noreferrer"`;
  const info = (attrs, label, text) =>
    `<a class="info-row" ${attrs}><span class="info-label">${label}</span><span class="info-text">${esc(text)}</span></a>`;
  const query = encodeURIComponent([l.name, l.address, 'Milano'].filter(Boolean).join(', '));
  const site = safeUrl(l.websiteURL);
  // la prima azione disponibile è quella in evidenza
  const actions = [
    l.instagramHandle && [ext(igUrl(l.instagramHandle)), ICONS.ig, 'Instagram'],
    site && [ext(site), ICONS.web, 'Sito'],
    !l.instagramHandle && !site && [ext(`https://www.google.com/search?q=${query}`), ICONS.search, 'Cerca'],
    l.phone && [`href="tel:${esc(l.phone)}"`, ICONS.tel, 'Chiama'],
    [ext(dirUrl(l)), ICONS.dir, 'Indicazioni'],
  ].filter(Boolean);
  const rows = [
    l.instagramHandle && info(ext(igUrl(l.instagramHandle)), 'Instagram', `@${l.instagramHandle}`),
    site && info(ext(site), 'Sito', siteName(site)),
    l.phone && info(`href="tel:${esc(l.phone)}"`, 'Telefono', l.phone),
    l.address && info(ext(dirUrl(l)), 'Indirizzo', l.address),
  ].filter(Boolean);

  $('detail-body').innerHTML = `
    <div class="detail-hero${isOpen(l) ? '' : ' off'}">
      <h1 class="detail-name">${esc(l.name)}</h1>
      <p class="detail-sub">${metaLine([l.categoria, l.zona, PRICE[l.priceRange || 0], formatDist(distOf(l)) + (geoState === 'granted' ? '' : ' dal Duomo')])}</p>
      <p class="detail-status">${esc(Hours.statusLabel(statusOf(l)))}</p>
      ${isOpen(l) ? timeBar(statusOf(l)) : ''}
    </div>
    <div class="actions">${actions.map(([attrs, svg, text]) => `<a class="action" ${attrs}>${svg}${text}</a>`).join('')}</div>
    ${rows.length ? `<div class="card">${rows.join('')}</div>` : ''}
    ${schedule}
    ${l.description ? `<p class="detail-desc">${esc(l.description)}</p>` : ''}
    ${l.tags.length ? `<p class="detail-tags">${metaLine(l.tags)}</p>` : ''}
    <div id="detail-map"></div>
    <div class="btn-row">
      <a class="btn" ${ext(`https://maps.apple.com/?q=${encodeURIComponent(l.name)}&ll=${l.latitude},${l.longitude}`)}>Apple Maps</a>
      <a class="btn" ${ext(`https://www.google.com/maps/search/?api=1&query=${query}`)}>Google Maps</a>
    </div>
    ${/^osm-[nwr]\d+$/.test(l.id) ? `<a class="osm-edit" ${ext(`https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[l.id[4]]}/${l.id.slice(5)}`)}>Dati sbagliati? Correggili su OpenStreetMap</a>` : ''}`;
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
  return L.divIcon({ className: '', iconSize: [44, 44], iconAnchor: [22, 22], html: `<div class="pin ${statusOf(l).state}"></div>` });
}

function showUserLocation() {
  if (!mainMap || geoState !== 'granted') return;
  if (userLocationMarker) userLocationMarker.remove();
  const icon = L.divIcon({ className: '', html: '<div class="user-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  userLocationMarker = L.marker([userLat, userLon], { icon, zIndexOffset: 1000, interactive: false }).addTo(mainMap);
}

function initMainMap() {
  if (!window.L) { $('main-map').innerHTML = message('Mappa non disponibile senza connessione.'); return; }
  mainMap = L.map('main-map', { zoomControl: false }).setView(DUOMO, 14);
  addTiles(mainMap);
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
      const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="zone-pill">${esc(zona)} <span>${z.n}</span></div>` });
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
    ? `${open} aperti qui · ingrandisci per altri`
    : `${open} aperti su ${visible.length} qui`;
  visible.slice(0, MAX_PINS).forEach(({ l, r }) => {
    mainMarkers.push(L.marker([l.latitude, l.longitude], { icon: pinIcon(l), title: l.name, zIndexOffset: r === 0 ? 500 : 0 })
      .addTo(mainMap).on('click', () => showMapSheet(l)));
  });
}

function showMapSheet(l) {
  const sheet = $('map-sheet');
  sheet.innerHTML = `
    <div class="sheet-name">${esc(l.name)}</div>
    ${favButton(l)}
    <p class="locale-meta">${metaLine([formatDist(distOf(l)), l.categoria, l.address])}</p>
    ${badgeHtml(l)}
    ${quickLinks(l)}
    <button class="btn solid sheet-detail-btn">Vedi dettagli</button>`;
  sheet.classList.remove('hidden');
  sheet.querySelector('.sheet-detail-btn').addEventListener('click', () => showDetail(l, 'mappa'));
  sheet.querySelector('.fav-btn').addEventListener('click', () => toggleFav(l));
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
  const add = (zona, label) => {
    const b = document.createElement('button');
    b.className = `cat-chip${filterZona === zona ? ' active' : ''}`;
    b.textContent = label;
    b.setAttribute('aria-pressed', filterZona === zona);
    b.addEventListener('click', () => { filterZona = zona; closeDrawer(); filtersChanged(); });
    list.appendChild(b);
  };
  add(null, 'Tutte le zone');
  Object.keys(ZONES).forEach(zona => add(zona, zona));
  const clear = $('drawer-clear');
  clear.onclick = () => {
    filterZona = filterCat = null; filterOpenNow = false; searchQuery = '';
    $('search-input').value = $('vicino-search-input').value = '';
    localStorage.removeItem('mlFilterCat'); localStorage.removeItem('mlFilterOpen');
    closeDrawer(); filtersChanged();
  };
  openPanel('filter-drawer');
}

function openPanel(id) {
  $('filter-overlay').classList.remove('hidden');
  $(id).classList.remove('hidden');
}

function closeDrawer() {
  $('filter-overlay').classList.add('hidden');
  document.querySelectorAll('.drawer').forEach(d => d.classList.add('hidden'));
}
