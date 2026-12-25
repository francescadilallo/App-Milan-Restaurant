/* Aperto. — web app. Testi: i18n.js · dati: store.js · orari: hours.js */

/* ── Milano è divisa in zone ── */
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


/* Città in evidenza, con la voce di Wikipedia (inglese) da cui prendere la foto; poi le zone di Milano */
const BIG_CITIES = [['Roma', 'RM', 'Rome'], ['Milano', 'MI', 'Milan'], ['Napoli', 'NA', 'Naples'], ['Torino', 'TO', 'Turin'], ['Firenze', 'FI', 'Florence'],
  ['Bologna', 'BO', 'Bologna'], ['Venezia', 'VE', 'Venice'], ['Palermo', 'PA', 'Palermo'], ['Genova', 'GE', 'Genoa'], ['Verona', 'VR', 'Verona'],
  ['Bari', 'BA', 'Bari'], ['Catania', 'CT', 'Catania'], ['Padova', 'PD', 'Padua'], ['Trieste', 'TS', 'Trieste'], ['Lecce', 'LE', 'Lecce'], ['Cagliari', 'CA', 'Cagliari']];
const WIKI = {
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
BIG_CITIES.forEach(([name, , page]) => { WIKI[`città:${name}`] = page; });

const CATEGORIES = ['Bar', 'Caffè', 'Pasticceria', 'Ristorante', 'Pizza', 'Osteria', 'Cocktail Bar', 'Aperitivo', 'Vineria', 'Pub',
  'Gelateria', 'Panetteria', 'Street Food', 'Hamburgheria', 'Sushi', 'Rooftop'];
const PRICE = ['', '€', '€€', '€€€', '€€€€'];
const NEAR_KM = 1.5;                  // raggio di "intorno a te"
const RINGS = [3, 8, 15, 25, 40];     // si allarga la ricerca finché ci sono abbastanza locali
const ENOUGH = 150;
const PAGE = 20;                      // locali mostrati per sezione

/* ── Stato ── */
let dataState = 'loading';            // 'loading' | 'ready' | 'error'
let geoState = 'pending';             // 'pending' | 'granted' | 'denied'
let me = null;                        // posizione dell'utente
let here = null;                      // punto da cui si cerca: {lat, lon, source: 'gps'|'city', city, km, notice}
let filterZona = null, filterCat = null, filterOpenNow = false, searchQuery = '';
let openView = localStorage.getItem('mlOpenView') === 'lista' ? 'lista' : 'carte';
let previousScreen = 'vicino', currentZona = null, currentDetail = null;
let detailMap = null, mainMap = null, mainMarkers = [], userMarker = null, mapDirty = true;
let _searchTimer = null, _mapTimer = null, _hereToken = 0;
const _shown = { open: PAGE, unknown: PAGE, closed: PAGE };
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
const dirUrl = l => `https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`;
const siteName = u => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[/?#].*$/, '');
const metaLine = parts => esc(parts.filter(Boolean).join(' · '));
const message = text => `<p class="list-message">${esc(text)}</p>`;
const clearHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch { /* file:// */ } };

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
  if (!s) { s = Hours.getStatus(l); _statusCache.set(l.id, s); }
  return s;
}
const isOpen = l => statusOf(l).state === 'open';
const statusLabel = l => Hours.statusLabel(statusOf(l), I18N.lang);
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
  web: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>'),
  dir: icon('<path d="M3 11 21 3l-8 18-2-8z"/>'),
  tel: icon('<path d="M21 16.9v2.6a2 2 0 0 1-2.2 2A18 18 0 0 1 2.5 5.2 2 2 0 0 1 4.5 3h2.6l2 5-2 1.6a14 14 0 0 0 6.3 6.3L15 14z"/>'),
  search: icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  pin: icon('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  look: icon('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
};
const heart = on => `<svg width="20" height="20" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
const favButton = l => `<button class="fav-btn" data-id="${esc(l.id)}" aria-label="${t('favorite')}: ${esc(l.name)}" aria-pressed="${favorites.has(l.id)}">${heart(favorites.has(l.id))}</button>`;

/* ── Avvio ── */
document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

  const deepLink = location.hash.startsWith('#locale=');
  $('onboarding').classList.toggle('hidden', !!localStorage.getItem('mlObSeen') || deepLink);
  $('ob-start').addEventListener('click', () => {
    localStorage.setItem('mlObSeen', '1');
    $('onboarding').classList.add('hidden');
    locate(); // il permesso si chiede dopo aver spiegato a cosa serve
  });

  const savedCat = localStorage.getItem('mlFilterCat');
  if (CATEGORIES.includes(savedCat)) filterCat = savedCat;
  filterOpenNow = localStorage.getItem('mlFilterOpen') === 'true';

  buildCatBar();
  bindLook();
  bindTabs();
  bindSearch();
  $('city-btn').addEventListener('click', () => openTab('scopri'));
  $('filter-overlay').addEventListener('click', closeDrawer);
  $('drawer-clear').addEventListener('click', clearFilters);
  $('back-from-zona').addEventListener('click', () => goBack('scopri'));
  $('back-from-detail').addEventListener('click', () => { clearHash(); goBack(previousScreen); });
  window.addEventListener('hashchange', openDeepLink);
  $('vicino-scroll').addEventListener('scroll', () => {
    const bar = $('cat-bar'), box = $('vicino-scroll');
    bar.classList.toggle('stuck', box.scrollTop > 0 && bar.getBoundingClientRect().top <= box.getBoundingClientRect().top + 1);
  }, { passive: true });

  Store.onAdd = refreshFavorites;
  initMainMap();
  updateFavBadge();
  start();
  loadPhotos().then(renderCurrent).catch(() => {});
  if ($('onboarding').classList.contains('hidden')) locate();

  // Aggiorna aperto/chiuso ogni minuto, senza disturbare chi sta scorrendo
  setInterval(() => { invalidate(); renderCurrent(); }, 60000);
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

/* ── Dove siamo ── */
function locate() {
  const denied = () => { geoState = 'denied'; decideHere(); };
  if (!navigator.geolocation) return denied();
  geoState = 'pending';
  renderCurrent();
  navigator.geolocation.getCurrentPosition(pos => {
    me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    geoState = 'granted';
    showUserMarker();
    decideHere();
  }, denied, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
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

function chooseCity(city) {
  localStorage.setItem('apCity', `${city.name}|${city.prov}`);
  setHere({ lat: city.lat, lon: city.lon, source: 'city', city });
  openTab('vicino');
  $('vicino-scroll').scrollTop = 0;
}

async function setHere(next) {
  const token = ++_hereToken;
  here = { ...next, km: 0 };
  filterZona = null;
  searchQuery = $('search-input').value = '';
  dataState = 'loading';
  resetShown();
  invalidate();
  syncChips();
  if (mainMap) mainMap.setView([here.lat, here.lon], 15, { animate: false });
  renderCurrent();
  for (const km of RINGS) {
    try { await Store.loadWithin(here.lat, here.lon, km); } catch {
      if (token === _hereToken && !here.km) { dataState = 'error'; renderCurrent(); }
      return;
    }
    if (token !== _hereToken) return; // nel frattempo si è cambiata città
    here.km = km;
    dataState = 'ready';
    if (here.source === 'gps') here.city = cityAround() || here.city;
    invalidate();
    const found = nearby().length;
    if (found || km === RINGS[RINGS.length - 1]) renderCurrent();
    if (km >= 8 && found >= ENOUGH) break;
  }
}

/* Il comune del locale più vicino: più preciso della distanza dal centro dei comuni */
function cityAround() {
  let best = null, d = Infinity;
  Store.all().forEach(l => { const x = distOf(l); if (x < d) { d = x; best = l; } });
  return best && d < 5 ? Store.city(best.city, best.prov) : null;
}

const inMilano = () => !!here && here.city.name === 'Milano' && here.city.prov === 'MI';

/* ── Link condivisi: #locale=<id>@<riquadro> ── */
async function openDeepLink() {
  if (!Store.index || !location.hash.startsWith('#locale=')) return;
  let id = '', tile = '';
  try { [id, tile] = decodeURIComponent(location.hash.slice(8)).split('@'); } catch { /* link malformato */ }
  try {
    if (!Store.get(id)) await (tile ? Store.loadTile(tile) : Store.loadWithin(45.4642, 9.19, 10)); // i vecchi link erano solo di Milano
  } catch { /* si avvisa sotto */ }
  const l = Store.get(id);
  if (!l) return showToast(t('notFound'));
  if (!here) { // aperto dal link prima di sapere dove si è
    const city = Store.city(l.city, l.prov);
    here = { lat: city.lat, lon: city.lon, source: 'city', city, km: 0, notice: 'geoDenied' };
  }
  if (!(isActive('detail') && currentDetail === l)) showDetail(l, 'vicino');
}

function goBack(target) {
  showScreen(target);
  renderCurrent();
  requestAnimationFrame(() => restoreScroll(target));
}

function renderCurrent() {
  renderHead();
  if (isActive('vicino')) renderVicino();
  else if (isActive('scopri')) renderCities();
  else if (isActive('zona')) renderZona();
  else if (isActive('preferiti')) renderFav();
  else if (isActive('mappa')) refreshMap();
}

/* ── Filtri ── */
function invalidate() { _version++; mapDirty = true; }
function resetShown() { _shown.open = _shown.unknown = _shown.closed = PAGE; }

function filtersChanged() {
  resetShown();
  invalidate();
  syncChips();
  renderCurrent();
}

function searchText(l) {
  if (!l._search) {
    l._search = plain([l.name, l.categoria, I18N.catEn(l.categoria), l.zona, l.address, l.city, ...l.tags].join(' '));
  }
  return l._search;
}

/* Tutti i locali caricati che passano i filtri */
function filtered() {
  if (_version === _filteredVersion) return _filtered;
  const words = plain(searchQuery).split(/\s+/).filter(Boolean);
  _filteredVersion = _version;
  _filtered = Store.all().filter(l =>
    (!filterZona || l.zona === filterZona) &&
    (!filterCat || l.categoria === filterCat) &&
    words.every(w => searchText(l).includes(w)) &&
    (!filterOpenNow || isOpen(l)));
  return _filtered;
}

/* ...e che stanno nel raggio di ricerca, dal più vicino */
const nearby = () => filtered().map(l => ({ l, d: distOf(l) })).filter(x => x.d <= here.km).sort((a, b) => a.d - b.d);

function bindSearch() {
  const later = fn => () => { clearTimeout(_searchTimer); _searchTimer = setTimeout(fn, 150); };
  $('search-input').addEventListener('input', later(() => { searchQuery = $('search-input').value.trim(); filtersChanged(); }));
  $('city-input').addEventListener('input', later(renderCities));
}

function buildCatBar() {
  const bar = $('cat-bar');
  bar.innerHTML = '';
  const add = (cls, onClick) => {
    const b = document.createElement('button');
    b.className = `cat-chip ${cls}`;
    b.addEventListener('click', onClick);
    bar.appendChild(b);
    return b;
  };
  add('me-chip', () => decideHere(true));
  add('zone-chip', () => { if (filterZona) { filterZona = null; filtersChanged(); } else openZones(); });
  add('open-now-chip', () => {
    filterOpenNow = !filterOpenNow;
    localStorage.setItem('mlFilterOpen', filterOpenNow);
    filtersChanged();
  });
  CATEGORIES.forEach(name => {
    add('', () => {
      filterCat = filterCat === name ? null : name;
      localStorage.setItem('mlFilterCat', filterCat || '');
      filtersChanged();
    }).dataset.cat = name;
  });
  syncChips();
}

const setPressed = (el, on) => { el.classList.toggle('active', on); el.setAttribute('aria-pressed', on); };

function syncChips() {
  const bar = $('cat-bar'), meChip = bar.querySelector('.me-chip'), open = bar.querySelector('.open-now-chip'), zone = bar.querySelector('.zone-chip');
  meChip.innerHTML = `${ICONS.dir}${esc(t('backToMe'))}`;
  meChip.hidden = !(here && here.source === 'city' && geoState === 'granted' && !here.notice);
  open.textContent = t('openNow');
  setPressed(open, filterOpenNow);
  zone.hidden = !inMilano();
  zone.textContent = filterZona ? `${I18N.zoneName(filterZona)} ✕` : t('zone');
  setPressed(zone, !!filterZona);
  bar.querySelectorAll('[data-cat]').forEach(c => { c.textContent = I18N.cat(c.dataset.cat); setPressed(c, c.dataset.cat === filterCat); });
}

function clearFilters() {
  filterZona = filterCat = null; filterOpenNow = false; searchQuery = $('search-input').value = '';
  localStorage.removeItem('mlFilterCat'); localStorage.removeItem('mlFilterOpen');
  closeDrawer();
  filtersChanged();
}

/* ── Tempo che resta prima della chiusura ── */
const closingSoon = s => s.state === 'open' && !s.allDay && s.closesIn <= 45;

// barra piena = almeno 8 ore davanti
const timeBar = s => `<span class="left" aria-hidden="true"><i style="width:${s.allDay ? 100 : Math.max(3, Math.min(100, s.closesIn / 4.8))}%"></i></span>`;

/* ── Scheda in lista ── */
function quickLinks(l) {
  const link = (href, svg, text) =>
    `<a class="quick-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${text}: ${esc(l.name)}">${svg}${text}</a>`;
  return `<div class="quick-links">
    ${l.instagramHandle ? link(igUrl(l.instagramHandle), ICONS.ig, t('instagram')) : ''}
    ${safeUrl(l.websiteURL) ? link(l.websiteURL, ICONS.web, t('site')) : ''}
    ${link(dirUrl(l), ICONS.dir, t('directions'))}
  </div>`;
}

const cityUnlessHere = l => l.city && l.city !== here.city.name ? I18N.city(l.city) : '';

function makeLocaleItem(l, from) {
  const div = document.createElement('div'), s = statusOf(l), open = s.state === 'open';
  div.className = 'locale-item';
  if (closingSoon(s)) div.classList.add('soon');
  div.innerHTML = `
    <button class="locale-open">
      <span class="locale-name">${esc(l.name)}</span>
      <span class="locale-meta">${metaLine([formatDist(distOf(l)), I18N.cat(l.categoria), PRICE[l.priceRange || 0], l.address, cityUnlessHere(l)])}</span>
      ${open ? `<span class="time-left">${esc(Hours.timeLeft(s, I18N.lang))}</span>${timeBar(s)}` : badgeHtml(l)}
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
  $('clock').textContent = h === 0 ? t(m ? 'clock0m' : 'clock0', { m: I18N.lang === 'en' ? mm : m }) : h === 1 ? t('clock1', { m: mm }) : t('clock', { h, m: mm });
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
    if (again) again.addEventListener('click', locate);
  }

  const groups = { open: [], unknown: [], closed: [] };
  nearby().forEach(x => {
    const s = statusOf(x.l).state;
    groups[s === 'holiday' ? 'unknown' : s].push(x);
  });
  const near = groups.open.filter(x => x.d <= NEAR_KM);
  subtitle.textContent = near.length ? count(here.source === 'gps' ? 'nearMe' : 'nearCity', near.length) : t('nearNone');

  list.innerHTML = '';
  // Gli aperti lontani non devono coprire quelli dietro l'angolo senza orari
  const few = near.length < 3, openList = filterOpenNow || searchQuery || few ? groups.open : near;
  const festivo = groups.unknown.some(x => statusOf(x.l).state === 'holiday');
  section(list, 'open', openList, few && groups.open.length ? t('fewOpen') : '');
  section(list, 'unknown', groups.unknown, t(festivo ? 'noteHoliday' : 'noteUnknown'));
  section(list, 'closed', groups.closed, '');
  if (!list.children.length) list.innerHTML = message(t(filterOpenNow ? 'noOpen' : 'noResults'));
  $('vicino-scroll').scrollTop = scroll;
  const newDeck = list.querySelector('.deck');
  if (newDeck) newDeck.scrollLeft = deckScroll;
}

const SECTION = { open: 'secOpen', unknown: 'secUnknown', closed: 'secClosed' };
function section(list, key, items, note) {
  if (!items.length) return;
  const head = document.createElement('div');
  head.className = `section-head ${key}`;
  head.innerHTML = `<h2>${t(SECTION[key])} <span>${items.length.toLocaleString(I18N.lang)}</span></h2>${note ? `<p>${esc(note)}</p>` : ''}`;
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
  appendItems(target, items.slice(0, _shown[key]).map(x => x.l), 'vicino');
  if (items.length > _shown[key]) {
    target.appendChild(moreButton(t('more'), () => { _shown[key] += PAGE * 2; renderVicino(); }));
  }
}

/* ── Città ── */
const photos = {};

/* Foto da Wikipedia, conservate per 7 giorni */
async function loadPhotos() {
  let cached = {}, at = 0;
  try { ({ at, urls: cached } = JSON.parse(localStorage.getItem('apPhotos')) || { at: 0, urls: {} }); } catch { /* cache illeggibile */ }
  Object.assign(photos, cached);
  if (Date.now() - at < 7 * 864e5) return;
  const pages = Object.entries(WIKI);
  // l'API accetta fino a 50 voci per richiesta
  const url = `https://en.wikipedia.org/w/api.php?action=query&redirects=1&titles=${encodeURIComponent(pages.map(p => p[1].replaceAll('_', ' ')).join('|'))}&prop=pageimages&pilimit=50&format=json&pithumbsize=500&origin=*`;
  const { query } = await (await fetch(url)).json();
  const rename = {};
  [...(query.normalized || []), ...(query.redirects || [])].forEach(r => { rename[r.from] = r.to; });
  const byTitle = {};
  Object.values(query.pages).forEach(p => { if (p.thumbnail) byTitle[p.title] = p.thumbnail.source; });
  pages.forEach(([key, page]) => {
    let title = page.replaceAll('_', ' ');
    for (let i = 0; i < 3 && rename[title]; i++) title = rename[title];
    if (byTitle[title]) photos[key] = byTitle[title];
  });
  localStorage.setItem('apPhotos', JSON.stringify({ at: Date.now(), urls: photos }));
}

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

function cityRow(c, d) {
  const b = document.createElement('button');
  b.className = 'city-row';
  b.innerHTML = `<span><b>${esc(I18N.city(c.name))}</b> <small>${esc(c.prov)}</small></span><span>${metaLine([count('places', c.n), d != null && formatDist(d)])}</span>`;
  b.addEventListener('click', () => chooseCity(c));
  return b;
}

function renderCities() {
  const list = $('city-list'), scroll = list.scrollTop, text = $('city-input').value.trim();
  if (!Store.index) { if (dataState === 'error') notReady(list); else list.innerHTML = message(t('loading')); return; }
  list.innerHTML = '';
  const title = key => { const h = document.createElement('h2'); h.className = 'group-title'; h.textContent = t(key); list.appendChild(h); };
  const grid = () => { const g = document.createElement('div'); g.className = 'zone-grid'; list.appendChild(g); return g; };

  if (text) {
    const english = I18N.cityByEn(text).map(n => Store.city(n)).filter(Boolean); // "Rome", "Florence"
    const found = [...new Set([...english, ...Store.searchCities(text, 40)])];
    found.forEach(c => list.appendChild(cityRow(c)));
    if (!found.length) list.innerHTML = message(t('noResults'));
    return;
  }

  const mine = document.createElement('button');
  mine.className = 'btn solid';
  mine.innerHTML = `${ICONS.dir}${esc(t('myPosition'))}`;
  mine.addEventListener('click', () => {
    if (geoState === 'granted') { decideHere(true); openTab('vicino'); }
    else { if (geoState === 'denied') showToast(t('allowGeo')); locate(); }
  });
  list.appendChild(mine);

  if (here && dataState === 'ready') {
    if (inMilano()) {
      title('districts');
      const g = grid(), by = {};
      filtered().forEach(l => { if (l.zona) (by[l.zona] = by[l.zona] || []).push(l); });
      Object.entries(by).map(([zona, items]) => ({ zona, items, d: zona === 'Altre zone' ? Infinity : Math.min(...items.map(distOf)) }))
        .sort((a, b) => a.d - b.d || b.items.length - a.items.length).forEach(({ zona, items }) => {
          const open = items.filter(isOpen).length;
          g.appendChild(photoCard(photos[zona], I18N.zoneName(zona),
            `<span class="zone-count${open ? ' open' : ''}">${count('open', open)}</span><span class="zone-count">${count('places', items.length)}</span>`, () => showZona(zona)));
        });
    }
    title('around');
    Store.nearestCities(here.lat, here.lon, 7).filter(x => x.c !== here.city).slice(0, 5).forEach(({ c, d }) => list.appendChild(cityRow(c, d)));
  }
  title('bigCities');
  const g = grid();
  BIG_CITIES.forEach(([name, prov]) => {
    const c = Store.city(name, prov);
    if (c) g.appendChild(photoCard(photos[`città:${name}`], I18N.city(name), `<span class="zone-count">${count('places', c.n)}</span>`, () => chooseCity(c)));
  });
  list.scrollTop = scroll;
}

/* ── Zona di Milano ── */
let _zonaShown = 60;
function showZona(zona) {
  saveScroll('scopri');
  currentZona = zona;
  _zonaShown = 60;
  $('zona-list').scrollTop = 0;
  showScreen('zona');
  renderZona();
}

function renderZona() {
  const list = $('zona-list'), scroll = list.scrollTop;
  $('zona-title').textContent = I18N.zoneName(currentZona);
  const items = byOpenThenDistance(filtered().filter(l => l.zona === currentZona));
  list.innerHTML = `<p class="zona-desc">${esc(I18N.zoneDesc(currentZona, ZONES[currentZona] || ''))}</p>${items.length ? '' : message(t('noResults'))}`;
  appendItems(list, items.slice(0, _zonaShown), 'zona');
  if (items.length > _zonaShown) list.appendChild(moreButton(t('more'), () => { _zonaShown += 60; renderZona(); }));
  list.scrollTop = scroll;
}

/* ── Condividi, avvisi, scorrimento ── */
async function shareLocale(l) {
  const text = [`${l.name} — ${I18N.city(l.city)}`, l.address].filter(Boolean).join('\n');
  try {
    if (navigator.share) await navigator.share({ title: l.name, text, url: location.href });
    else { await navigator.clipboard.writeText(`${text}\n${location.href}`); showToast(t('copied')); }
  } catch (e) {
    if (e.name !== 'AbortError') showToast(t('shareFail'));
  }
}

let _toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

const SCROLLERS = { vicino: 'vicino-scroll', scopri: 'city-list', zona: 'zona-list', preferiti: 'fav-list' };
function saveScroll(screen) { if (SCROLLERS[screen]) _scrollPos[screen] = $(SCROLLERS[screen]).scrollTop; }
function restoreScroll(screen) { if (SCROLLERS[screen] && _scrollPos[screen] != null) $(SCROLLERS[screen]).scrollTop = _scrollPos[screen]; }

/* ── Dettaglio ── */
function showDetail(l, from) {
  saveScroll(from);
  previousScreen = from;
  currentDetail = l;
  $('detail-fav').dataset.id = l.id;
  $('detail-fav').onclick = () => toggleFav(l);
  syncFavButtons(l.id);
  $('detail-share-btn').onclick = () => shareLocale(l);
  renderDetail();
  $('detail-body').scrollTop = 0;
  try { history.replaceState(null, '', '#locale=' + encodeURIComponent(l.tile ? `${l.id}@${l.tile}` : l.id)); } catch { /* file:// */ }
  showScreen('detail');
  drawDetailMap();
}

function renderDetail() {
  const l = currentDetail, s = statusOf(l), today = Hours.weekday(Hours.romeNow());
  const row = (day, hours, cls = '') => `
    <div class="schedule-row ${cls}"><span>${day}</span>
    <span>${hours ? esc(hours.replaceAll(',', ' · ').replaceAll('-', '–')) : t('closed')}</span></div>`;
  const schedule = l.hours ? `
    <details class="card schedule">
      <summary>${t('weekHours')}</summary>
      ${Hours.DAYS[I18N.lang].map((d, i) => row(d, l.hours[i], i === today ? 'today' : '')).join('')}
      ${l.holidayHours ? row(t('holidays'), l.holidayHours === 'off' ? null : l.holidayHours) : ''}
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
    !l.instagramHandle && !site && [ext(`https://www.google.com/search?q=${query}`), ICONS.search, t('google')],
    l.phone && [`href="tel:${esc(l.phone)}"`, ICONS.tel, t('call')],
    [ext(dirUrl(l)), ICONS.dir, t('directions')],
  ].filter(Boolean);
  const rows = [
    l.instagramHandle && info(ext(igUrl(l.instagramHandle)), t('instagram'), `@${l.instagramHandle}`),
    site && info(ext(site), t('site'), siteName(site)),
    l.phone && info(`href="tel:${esc(l.phone)}"`, t('phone'), l.phone),
    info(ext(dirUrl(l)), t('address'), [l.address, l.city].filter(Boolean).join(', ')),
  ].filter(Boolean);
  const place = l.zona && l.zona !== 'Altre zone' ? l.zona : I18N.city(l.city || '');

  $('detail-body').innerHTML = `
    <div class="detail-hero${s.state === 'open' ? '' : ' off'}">
      <h1 class="detail-name">${esc(l.name)}</h1>
      <p class="detail-sub">${metaLine([I18N.cat(l.categoria), place, PRICE[l.priceRange || 0], distLabel(l)])}</p>
      <p class="detail-status">${esc(statusLabel(l))}</p>
      ${s.state === 'open' ? timeBar(s) : ''}
    </div>
    <div class="actions">${actions.map(([attrs, svg, text]) => `<a class="action" ${attrs}>${svg}${text}</a>`).join('')}</div>
    <div class="card">${rows.join('')}</div>
    ${schedule}
    ${l.description ? `<p class="detail-desc">${esc(I18N.desc(l))}</p>` : ''}
    ${l.tags.length ? `<p class="detail-tags">${metaLine([...new Set(l.tags.map(I18N.tag))])}</p>` : ''}
    <div id="detail-map"></div>
    <div class="btn-row">
      <a class="btn" ${ext(`https://maps.apple.com/?q=${encodeURIComponent(l.name)}&ll=${l.latitude},${l.longitude}`)}>Apple Maps</a>
      <a class="btn" ${ext(`https://www.google.com/maps/search/?api=1&query=${query}`)}>Google Maps</a>
    </div>
    ${/^osm-[nwr]\d+$/.test(l.id) ? `<a class="osm-edit" ${ext(`https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[l.id[4]]}/${l.id.slice(5)}`)}>${t('osmFix')}</a>` : ''}`;
}

function drawDetailMap() {
  if (detailMap) { detailMap.remove(); detailMap = null; }
  if (!window.L) return;
  const at = [currentDetail.latitude, currentDetail.longitude];
  detailMap = L.map('detail-map', { zoomControl: false, dragging: false, scrollWheelZoom: false, touchZoom: false, doubleClickZoom: false }).setView(at, 16);
  addTiles(detailMap);
  L.marker(at, { icon: pinIcon(currentDetail) }).addTo(detailMap);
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

function showUserMarker() {
  if (!mainMap || !me) return;
  if (userMarker) userMarker.remove();
  const icon = L.divIcon({ className: '', html: '<div class="user-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  userMarker = L.marker([me.lat, me.lon], { icon, zIndexOffset: 1000, interactive: false }).addTo(mainMap);
}

function initMainMap() {
  $('map-locate-btn').addEventListener('click', () => {
    if (geoState === 'granted') { if (mainMap) mainMap.setView([me.lat, me.lon], Math.max(mainMap.getZoom(), 16)); }
    else { if (geoState === 'denied') showToast(t('allowGeo')); locate(); }
  });
  if (!window.L) { $('main-map').innerHTML = message(t('mapOffline')); return; }
  mainMap = L.map('main-map', { zoomControl: false, minZoom: 5 }).setView([42.5, 12.5], 6);
  addTiles(mainMap);
  mainMap.on('moveend', () => {
    mapDirty = true;
    clearTimeout(_mapTimer);
    _mapTimer = setTimeout(() => { if (isActive('mappa')) refreshMap(); }, 150);
  });
  mainMap.on('click', () => $('map-sheet').classList.add('hidden'));
}

const MAX_PINS = 80, PIN_ZOOM = 13;
async function refreshMap() {
  if (!mainMap || !mapDirty || !Store.index) return;
  mapDirty = false;
  const b = mainMap.getBounds(), hint = $('map-hint');
  if (mainMap.getZoom() < PIN_ZOOM) {
    clearMarkers();
    hint.textContent = t('mapZoom');
    const taken = [];
    for (const c of Store.index.cities) { // già in ordine di grandezza
      if (taken.length >= 14) break;
      if (!b.contains([c.lat, c.lon])) continue;
      const p = mainMap.latLngToContainerPoint([c.lat, c.lon]);
      if (taken.some(q => Math.abs(q.x - p.x) < 120 && Math.abs(q.y - p.y) < 42)) continue;
      taken.push(p);
      const icon = L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="zone-pill">${esc(I18N.city(c.name))} <span>${c.n.toLocaleString(I18N.lang)}</span></div>` });
      mainMarkers.push(L.marker([c.lat, c.lon], { icon, title: c.name }).addTo(mainMap).on('click', () => mainMap.setView([c.lat, c.lon], 15)));
    }
    return;
  }
  const missing = Store.keysInBounds(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
  try { await Promise.all(missing.map(Store.loadTile)); } catch { hint.textContent = t('loadError'); mapDirty = true; return; }
  if (!mainMap.getBounds().equals(b)) return; // si è spostata mentre caricava: ci pensa moveend
  invalidate();
  mapDirty = false;
  clearMarkers();
  const c = mainMap.getCenter();
  const visible = filtered().filter(l => b.contains([l.latitude, l.longitude]))
    .map(l => ({ l, r: RANK[statusOf(l).state], d: distKm(c.lat, c.lng, l.latitude, l.longitude) }))
    .sort((x, y) => x.r - y.r || x.d - y.d);
  const o = visible.filter(x => x.r === 0).length;
  hint.textContent = t(visible.length > MAX_PINS ? 'mapMore' : 'mapCount', { o, n: visible.length });
  visible.slice(0, MAX_PINS).forEach(({ l, r }) => {
    mainMarkers.push(L.marker([l.latitude, l.longitude], { icon: pinIcon(l), title: l.name, zIndexOffset: r === 0 ? 500 : 0 })
      .addTo(mainMap).on('click', () => showMapSheet(l)));
  });
}
function clearMarkers() { mainMarkers.forEach(m => m.remove()); mainMarkers = []; }

function showMapSheet(l) {
  const sheet = $('map-sheet');
  sheet.innerHTML = `
    <div class="sheet-name">${esc(l.name)}</div>
    ${favButton(l)}
    <p class="locale-meta">${metaLine([here && formatDist(distOf(l)), I18N.cat(l.categoria), l.address])}</p>
    ${badgeHtml(l)}
    ${quickLinks(l)}
    <button class="btn solid sheet-detail-btn">${t('details')}</button>`;
  sheet.classList.remove('hidden');
  sheet.querySelector('.sheet-detail-btn').addEventListener('click', () => showDetail(l, 'mappa'));
  sheet.querySelector('.fav-btn').addEventListener('click', () => toggleFav(l));
}

/* ── Preferiti ──
   Si salva una copia del locale: così compaiono anche se sono in un'altra città.
   I vecchi preferiti ("mlFav") erano solo id, tutti di Milano. */
let favorites = new Map();
try {
  favorites = new Map(Object.entries(JSON.parse(localStorage.getItem('apFav') || '{}')));
  JSON.parse(localStorage.getItem('mlFav') || '[]').forEach(id => { if (!favorites.has(id)) favorites.set(id, null); });
} catch { /* preferiti illeggibili */ }

function saveFavorites() {
  const copy = {};
  favorites.forEach((l, id) => { copy[id] = l && Object.fromEntries(Object.entries(l).filter(([k]) => k[0] !== '_')); });
  localStorage.setItem('apFav', JSON.stringify(copy));
  localStorage.removeItem('mlFav');
}

function refreshFavorites(items) {
  let changed = false;
  items.forEach(l => { if (favorites.has(l.id)) { favorites.set(l.id, l); changed = true; } });
  if (changed) { saveFavorites(); updateFavBadge(); }
}

let _legacyAsked = false;
function renderFav() {
  const list = $('fav-list'), empty = $('fav-empty');
  if (!_legacyAsked && Store.index && [...favorites.values()].includes(null)) {
    _legacyAsked = true;
    Store.loadWithin(45.4642, 9.19, 10).then(renderCurrent).catch(() => { _legacyAsked = false; });
  }
  const saved = [...favorites.values()].filter(Boolean);
  empty.classList.toggle('hidden', saved.length > 0);
  list.style.display = saved.length ? '' : 'none';
  list.innerHTML = '';
  if (!saved.length) return;
  if (!here) { list.innerHTML = message(t('locating')); return; }
  appendItems(list, byOpenThenDistance(saved), 'preferiti');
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
  if (!favorites.delete(l.id)) favorites.set(l.id, l);
  saveFavorites();
  syncFavButtons(l.id);
  updateFavBadge();
  if (isActive('preferiti')) renderFav();
}

/* ── Navigazione ── */
function bindTabs() {
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => openTab(tab.dataset.tab)));
}

function openTab(name) {
  if (isActive('detail')) clearHash();
  showScreen(name);
  renderCurrent();
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === `screen-${name}`));
  const tabs = [...document.querySelectorAll('.tab')];
  if (tabs.some(x => x.dataset.tab === name)) tabs.forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  $('map-sheet').classList.add('hidden');
  if (name === 'mappa' && mainMap) { mainMap.invalidateSize(); mapDirty = true; }
}

/* ── Pannelli ── */
function openZones() {
  const list = $('drawer-zone-list');
  list.innerHTML = '';
  [null, ...Object.keys(ZONES)].forEach(zona => {
    const b = document.createElement('button');
    b.className = 'cat-chip';
    b.textContent = zona ? I18N.zoneName(zona) : t('allZones');
    setPressed(b, filterZona === zona);
    b.addEventListener('click', () => { filterZona = zona; closeDrawer(); filtersChanged(); });
    list.appendChild(b);
  });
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
  const update = () => { applyLook(); applyTexts(); renderCurrent(); if (isActive('detail') && currentDetail) { renderDetail(); drawDetailMap(); } };
  $('look-options').addEventListener('click', e => {
    const b = e.target.closest('[data-look]');
    if (b) { localStorage.setItem(LOOK[b.dataset.look].key, b.dataset.value); update(); }
  });
  document.querySelectorAll('.theme-btn').forEach(b => { b.innerHTML = ICONS.look; b.addEventListener('click', () => openPanel('look-drawer')); });
  $('look-done').addEventListener('click', closeDrawer);
  darkDevice.addEventListener('change', update); // con "Automatico" segue il dispositivo
  applyLook();
  applyTexts();
}
