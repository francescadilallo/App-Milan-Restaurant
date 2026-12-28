/* Prove nel browser, come su un iPhone (serve Google Chrome):
     node tests/browser.mjs                        sul server locale, http://localhost:8080/
     node tests/browser.mjs https://…/ [cartella]  su un altro indirizzo; con la cartella salva anche le schermate */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL_ = process.argv[2] || 'http://localhost:8080/', SHOTS = process.argv[3];
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aperto-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--hide-scrollbars', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });

let target;
for (let i = 0; i < 60 && !target; i++) {
  await sleep(300);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page'); } catch { /* si sta avviando */ }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0, failed = 0, passed = 0;
const waiting = {}, errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id) waiting[d.id]?.(d);
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise(r => { waiting[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const js = async expression => {
  const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || expression);
  return r.result.value;
};
const until = async (expression, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { try { if (await js(expression)) return true; } catch { /* non ancora pronta */ } }
  return false;
};
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok || detail === '' ? '' : ` — ${JSON.stringify(detail)}`}`); };
const shot = async name => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
const tab = name => js(`document.querySelector('[data-tab=${name}]').click()`);
const active = name => js(`document.getElementById('screen-${name}').classList.contains('active')`);
const size = (width, height = 844) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
const at = (latitude, longitude) => send('Emulation.setGeolocationOverride', { latitude, longitude, accuracy: 10 });
const ready = `typeof dataState !== 'undefined' && dataState === 'ready' && !!here`;
// niente esce di lato e ogni pulsante visibile ha un nome e una misura che si tocca bene
const layout = async name => {
  const r = await js(`(() => {
    const seen = [...document.querySelectorAll('.screen.active button, .screen.active a, .tab-bar button')].filter(e => e.checkVisibility() && e.getBoundingClientRect().width);
    return { wide: document.documentElement.scrollWidth > innerWidth,
      small: seen.filter(e => { const b = e.getBoundingClientRect(); return !e.closest('.leaflet-control, .screen#screen-mappa .leaflet-container, .data-credit') && (b.height < 32 || b.width < 32); }).slice(0, 3).map(e => e.outerHTML.slice(0, 90)),
      mute: seen.filter(e => !(e.textContent.trim() || e.getAttribute('aria-label') || e.title)).slice(0, 3).map(e => e.outerHTML.slice(0, 90)) };
  })()`);
  check(`${name}: impaginazione`, !r.wide && !r.small.length && !r.mute.length, r);
};

try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await size(390);
  // venerdì 18 dicembre 2026, 18:30: un giorno feriale qualunque
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const R = Date, off = new R('2026-12-18T18:30:00+01:00') - R.now();
    window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + off); } static now() { return R.now() + off; } }; }` });
  await send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'granted' });
  await at(45.4655, 9.189);

  await send('Page.navigate', { url: URL_ });
  check('benvenuto alla prima apertura', await until(`document.readyState === 'complete' && document.getElementById('ob-start').checkVisibility() && document.getElementById('ob-start').textContent.length > 2`));
  await js(`document.getElementById('ob-start').click()`);
  check('dati caricati', await until(ready, 40000));
  await js(`I18N.lang = 'it'; applyTexts(); renderCurrent()`);
  await sleep(600);

  check('città riconosciuta', (await js(`document.getElementById('city-btn').textContent`)).includes('Milano'));
  check('aperti intorno al Duomo', await js(`nearby().filter(x => isOpen(x.l)).length`) > 50);
  check('ogni aperto ha orari', await js(`nearby().filter(x => isOpen(x.l)).every(x => Array.isArray(x.l.hours) && x.l.hours.length === 7)`));
  check('quartieri di Milano', await js(`Object.keys(zonesHere() || {}).length`) >= 10);
  await layout('Vicino'); await shot('vicino');

  const all = await js(`filtered().length`);
  await js(`toggle(filterCats, 'Pizza')`);
  check('filtro per tipo', await js(`filtered().length > 0 && filtered().length < ${all} && filtered().every(l => l.categoria === 'Pizza')`));
  await js(`clearFilters()`);
  check('filtri azzerati', await js(`filtered().length`) === all);
  const find = await js(`(() => { const row = f => { showDetail(nearby().find(x => f(x.l)).l, false); return document.querySelector('#detail-body .info-row'); }, no = row(l => !l.instagramHandle), href = no.href, text = no.textContent; const yes = row(l => l.instagramHandle).href; openTab('vicino', true); return [href.includes('google.com/search') && href.includes('instagram') && text.includes(t('findProfile')), yes.includes('instagram.com/')]; })()`);
  check('senza Instagram si può cercare il profilo', find.every(Boolean), find);
  const foot = await js(`(() => { const b = $('filters-clear'), shut = () => $('filters-drawer').classList.contains('hidden'), out = []; openPanel('filters-drawer'); out.push(b.textContent === t('close'));
    document.querySelector('#filters-drawer [data-cat]').click(); out.push(b.textContent === t('clearAll')); b.click(); out.push(!activeFilters() && !shut() && b.textContent === t('close')); b.click(); out.push(shut()); return out; })()`);
  check('senza filtri "Azzera" diventa "Chiudi"', foot.every(Boolean), foot);
  await js(`{ const i = document.getElementById('search-input'); i.value = 'marchesi'; i.dispatchEvent(new Event('input', { bubbles: true })); }`);
  check('ricerca', await until(`filtered().length > 0 && filtered().length < 30`, 5000));
  await js(`clearFilters()`); await sleep(400);

  // "Quando": sono le 18:30 di venerdì
  check('aprono entro un\u2019ora', await js(`!!document.querySelector('.section-head.opening') && nearby().filter(x => x.d <= NEAR_KM && statusOf(x.l).opensIn <= 60).length > 5`));
  const openNow = await js(`nearby().filter(x => isOpen(x.l)).length`);
  await js(`document.querySelector('#cat-bar .when-chip').click(); document.querySelector('[data-when=cena]').click()`);
  const tonight = await js(`[$('clock').textContent, nearby().filter(x => isOpen(x.l)).length, document.querySelector('.time-left').textContent]`);
  check('stasera a cena', tonight[0] === 'Stasera alle 20:30.' && tonight[1] !== openNow && tonight[2].startsWith('Aperto'), tonight);
  await sleep(200); await shot('quando');
  const small = await js(`[...document.querySelectorAll('#when-drawer button, #when-drawer input')].filter(b => b.getBoundingClientRect().height < 40).length + (document.documentElement.scrollWidth > innerWidth)`);
  check('pannello Quando: impaginazione', small === 0, small);
  await js(`document.querySelector('[data-when=pranzo]').click()`); // oggi è già passato
  check('un\u2019ora passata diventa domani', await js(`$('clock').textContent`) === 'Domani alle 13:00.');
  await js(`document.querySelector('[data-when=d2]').click(); $('when-time').value = '21:15'; $('when-time').dispatchEvent(new Event('change'))`);
  check('giorno e ora a scelta', await js(`$('clock').textContent`) === 'Domenica alle 21:15.', await js(`$('clock').textContent`));
  await js(`closeDrawer()`); await sleep(200); await layout('Vicino, un altro giorno'); await shot('quando-elenco');
  await js(`$('when-now').click()`);
  check('si torna ad adesso', await js(`!plan && nearby().filter(x => isOpen(x.l)).length`) === openNow);

  await js(`showDetail(nearby().find(x => isOpen(x.l) && x.l.instagramHandle).l)`); await sleep(900);
  check('scheda del locale', await active('detail') && await js(`!!document.querySelector('.detail-name').textContent.trim()`));
  check('link a Instagram', await js(`!!document.querySelector('#detail-body a[href^="https://www.instagram.com/"]')`));
  check('i link esterni sono sicuri', await js(`[...document.querySelectorAll('#detail-body a[target=_blank]')].filter(a => !a.closest('.leaflet-control')).every(a => /^https?:/.test(a.href) && a.rel.includes('noopener'))`));
  await layout('Scheda'); await shot('scheda');
  const bare = await js(`(() => { const l = Store.all().find(x => !x.instagramHandle && !x.facebook && !x.websiteURL && !x.phone && !x.hours && x.id.startsWith('osm-')), was = currentDetail;
    const texts = [...makeLocaleItem(l).querySelectorAll('.quick-link')].map(a => a.textContent.trim()); showDetail(l, false); const osm = document.querySelector('.osm-edit').textContent; showDetail(was, false); return [texts.join(), osm]; })()`);
  check('senza contatti si cerca su Google', bare[0] === 'Indicazioni,Cerca' && bare[1].startsWith('Conosci'), bare);
  await js(`{ const l = { ...currentDetail, hoursFrom: 'site' }; currentDetail = l; renderDetail(); }`);
  check('fonte degli orari dichiarata', await js(`document.querySelector('.schedule-note')?.textContent.includes('sito del locale')`));
  await js(`document.getElementById('detail-fav').click()`);
  check('preferito salvato', await js(`document.getElementById('fav-badge').textContent`) === '1');
  await js(`history.back()`);
  check('tasto indietro', await until(`isActive('vicino')`, 3000));

  // visto, da provare, provato
  await js(`window.open = () => null; addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); })`);
  await js(`document.querySelector('#vicino-list .locale-item a[href*="instagram.com"]').click()`);
  check('visto dopo aver aperto Instagram', await js(`document.querySelector('#vicino-list .locale-item:has(a[href*="instagram.com"]) .locale-meta').textContent.startsWith('Visto')`));
  await js(`showDetail(nearby().find(x => !favorites.has(x.l.id) && !x.l.instagramHandle).l)`); await sleep(500);
  const report = await js(`(() => { const a = [...document.querySelectorAll('.osm-edit')].pop(), u = new URL(a.href); return [a.textContent, u.searchParams.get('title').includes(currentDetail.name), u.searchParams.get('body').includes(placeHash(currentDetail)), /45\\.4655|9\\.189/.test(u.search)]; })()`);
  check('segnalazione già compilata, senza la posizione', JSON.stringify(report) === JSON.stringify(['Manca Instagram? Segnalacelo', true, true, false]), report);
  await js(`document.querySelector('[data-mark=want]').click()`);
  check('da provare: finisce nei preferiti', await js(`favorites.has(currentDetail.id) && marks.get(currentDetail.id) === 'want' && document.querySelector('[data-mark=want]').getAttribute('aria-pressed') === 'true'`));
  await layout('Scheda con i segni'); await shot('segni');
  await tab('preferiti'); await sleep(300);
  await js(`[...document.querySelectorAll('#fav-bars button')].find(b => b.textContent === 'Da provare').click()`);
  check('preferiti: filtro da provare', await js(`document.querySelectorAll('#fav-list .fav-btn').length`) === 1);
  await js(`document.querySelector('#fav-list .fav-btn').click()`);
  check('tolto dai preferiti: via anche il segno', await js(`marks.size`) === 0);
  await js(`document.querySelector('#toast button').click()`);
  check('annulla: torna anche il segno', await js(`marks.size === 1 && favorites.size === 2`));

  // una lista per gli amici
  await js(`favFilter.mark = null; renderFav(); $('fav-share').click()`); await sleep(300);
  check('lista: ne servono almeno due', await js(`$('list-send').disabled`));
  await js(`window.shared = null; Object.defineProperty(navigator, 'share', { configurable: true, value: async x => { window.shared = x; } }); document.querySelectorAll('.pick').forEach(b => b.click())`);
  await shot('lista-scelta');
  await js(`$('list-send').click()`); await sleep(200);
  const link = await js(`shared && shared.url`), names = await js(`shared.text`);
  check('lista: link e nomi', /#lista=.+%40.+%2C.+/.test(link || '') && names.split('\n').length === 3, [link, names]);
  await js(`location.hash = ${JSON.stringify((link || '#').replace(/^[^#]*/, ''))}`);
  check('lista: chi la riceve vede i locali', await until(`isActive('zona') && document.querySelectorAll('#zona-list .locale-item').length === 2`, 8000));
  await layout('Lista ricevuta'); await shot('lista');
  await js(`document.querySelector('#zona-list .locale-open').click()`); await sleep(400);
  check('lista: si confrontano solo quei locali', await js(`_compare.length`) === 2);
  await js(`$('compare-next').click()`); await js(`history.back()`); await sleep(500);
  check('lista: indietro torna alla lista', await js(`isActive('zona') && document.querySelectorAll('#zona-list .locale-item').length`) === 2);
  await js(`location.hash = '#lista=<script>,pippo@1'`); await sleep(500);
  check('lista: un link rovinato si dice, senza errori', await js(`$('toast').textContent`) === await js(`t('notFound')`));
  await js(`toggleFav([...favorites.values()].find(l => marks.has(l.id)))`);
  await tab('vicino'); await sleep(300);

  // dalla scheda al locale seguente dell'elenco, con la barra e con il dito
  const name = () => js(`document.querySelector('.detail-name').textContent`);
  const swipe = (from, to, y2 = 400) => js(`{ const b = $('detail-body'), touch = (x, y) => new Touch({ identifier: 1, target: b, clientX: x, clientY: y });
    b.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(${from}, 400)], changedTouches: [touch(${from}, 400)] }));
    b.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touch(${to}, ${y2})] })); }`);
  await js(`document.querySelector('#vicino-list .locale-open').click()`); await sleep(500);
  const order = await js(`_rows.slice(0, 3).map(l => l.name)`), one = await name();
  await js(`$('compare-next').click()`); const two = await name();
  await swipe(300, 120); const three = await name();
  check('confronto: si va avanti nello stesso ordine dell\u2019elenco', JSON.stringify([one, two, three]) === JSON.stringify(order), [one, two, three, order]);
  await swipe(120, 300); check('confronto: si torna al precedente', await name() === two);
  await swipe(10, 300); await swipe(200, 260, 700); check('confronto: bordo e scorrimento in verticale non contano', await name() === two);
  await sleep(1200); await layout('Confronto'); await shot('confronto');
  check('confronto: una sola mappa', await js(`document.querySelectorAll('#detail-map .leaflet-map-pane').length`) === 1);
  check('confronto: il link è quello del locale mostrato', await js(`location.hash === placeHash(currentDetail)`));
  await js(`document.querySelector('.icon-btn#compare-prev').click()`);
  check('confronto: all\u2019inizio non si va indietro', await js(`$('compare-prev').disabled`));
  await js(`{ const last = _compare[_compare.length - 1]; fillDetail(last); }`);
  check('confronto: fine elenco', await js(`$('compare-next').disabled && $('compare-next').textContent.trim() === t('listEnd')`));
  await js(`history.back()`);
  check('confronto: indietro riporta all\u2019elenco', await until(`isActive('vicino')`, 3000));
  await js(`{ openTab('mappa'); showDetail(nearby()[5].l); }`);
  check('confronto dalla mappa: i più vicini', await js(`_compare[0] === currentDetail && _compare.length > 10`));
  await js(`history.back()`); await until(`isActive('mappa')`, 3000);

  await tab('mappa');
  check('segnaposti sulla mappa', await until(`document.querySelectorAll('.pin-box').length > 10`));
  check('sfondo della mappa', await until(`!!document.querySelector('#main-map canvas, #main-map img.leaflet-tile-loaded')`));
  await sleep(1500); await layout('Mappa'); await shot('mappa');

  await tab('scopri'); await sleep(700);
  check('elenco delle città', await js(`document.querySelectorAll('#city-list button').length`) > 15);
  await layout('Città'); await shot('citta');
  await js(`showZona('Milano', Object.keys(ZONES.Milano)[0])`);
  check('pagina del quartiere', await until(`isActive('zona') && document.querySelectorAll('#zona-list .fav-btn').length > 3`));
  await layout('Quartiere');

  await tab('preferiti'); await sleep(500);
  check('preferiti in elenco', await js(`document.querySelectorAll('#fav-list .fav-btn').length`) === 1);
  await layout('Preferiti');

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await tab('vicino'); await sleep(500);
  const dark = await js(`getComputedStyle(document.body).backgroundColor.match(/\\d+/g).slice(0, 3).every(n => n < 60)`);
  check('versione scura', dark); await shot('scuro');
  await js(`I18N.lang = 'en'; applyTexts(); renderCurrent()`); await sleep(300);
  check('inglese', /open/i.test(await js(`document.getElementById('vicino-subtitle').textContent`)) && !(await js(`document.body.innerText`)).includes('undefined'));
  await size(320, 568); await sleep(400); await layout('Schermo piccolo');
  await js(`openTab('vicino'); $('vicino-scroll').scrollTop = 0; setPlan(1, 780); document.querySelector('#cat-bar .when-chip').click()`); await sleep(300);
  check('Quando su schermo piccolo', await js(`(() => { const d = $('when-drawer').getBoundingClientRect(), b = $('when-show').getBoundingClientRect(); return d.top > 0 && b.bottom <= innerHeight && $('when-drawer').scrollWidth <= innerWidth; })()`)); await shot('quando-scuro');
  check('dietro al pannello non si arriva', await js(`document.querySelector('#screen-vicino').inert && document.querySelector('.tab-bar').inert`));
  // alle 23:40 del 31 dicembre
  const nye = await js(`(() => { const real = Hours.romeNow, out = []; Hours.romeNow = () => ({ y: 2026, m: 12, d: 31, min: 1420 });
    setPlan(0, 1230); out.push(planLabel(), plan.y, nearby().every(x => statusOf(x.l).state !== 'closed' || x.l.holidayHours));
    chooseDay(0); out.push(plan); setPlan(0, 1430); out.push(planLabel());
    Hours.romeNow = () => ({ y: 2026, m: 12, d: 31, min: 1431 }); dropOldPlan(); out.push(plan);
    Hours.romeNow = real; setPlan(null); closeDrawer(); return out; })()`);
  check('Quando a Capodanno', JSON.stringify(nye) === JSON.stringify(['Tomorrow at 20:30', 2027, true, null, 'Tonight at 23:50', null]), nye);
  check('chiuso il pannello si torna a usare tutto', await js(`!document.querySelector('[inert]')`));
  // testo ingrandito dall'iPhone
  await size(375, 667); await js(`document.documentElement.style.setProperty('--text', 1.35)`); await sleep(300);
  await layout('Testo grande'); await shot('testo-grande');
  await js(`showDetail(nearby().find(x => isOpen(x.l) && x.l.phone).l, false)`); await sleep(300); await layout('Testo grande, scheda'); await shot('testo-grande-scheda');
  await js(`openTab('vicino', true); syncWhen(); openPanel('when-drawer')`); await sleep(200);
  check('Testo grande, Quando', await js(`(() => { const b = $('when-show').getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.right <= innerWidth && $('when-drawer').getBoundingClientRect().top >= 0; })()`)); await shot('testo-grande-quando');
  await js(`closeDrawer(); document.documentElement.style.removeProperty('--text')`);
  await size(390);

  await at(41.5603, 14.6627);
  await send('Page.navigate', { url: URL_ + '?campobasso' });
  await until(ready, 40000); await sleep(800);
  check('centro piccolo: Campobasso', (await js(`here.city.name`)) === 'Campobasso' && await js(`nearby().length`) > 100, await js(`here.city.name`));
  console.log(`  (a Campobasso ${await js(`nearby().filter(x => isOpen(x.l)).length`)} aperti, ${await js(`nearby().filter(x => x.l.hours).length`)} con orari)`);

  // rete lenta: gli aperti compaiono mentre il resto si scarica; se cade a metà (i riquadri in momenti diversi) si può riprovare
  const slowly = (city, breaks) => js(`(() => { window.realFetch = window.realFetch || fetch; let nth = 0; window.fetch = async (u, o) => { const wait = 2500 + (${breaks} ? 700 * nth++ : 0); const r = await realFetch(u, o); if (!String(u).includes('data/t/')) return r;
      const text = await r.text(), at = text.indexOf('}', text.length * .9), enc = new TextEncoder();
      return new Response(new ReadableStream({ async start(c) { c.enqueue(enc.encode(text.slice(0, at))); await new Promise(r => setTimeout(r, wait)); if (${breaks}) return c.error(new Error('caduta')); c.enqueue(enc.encode(text.slice(at))); c.close(); } })); };
    chooseCity(Store.city('${city}')); })()`);
  if (await js(`!!Store.index.hoursFirst`)) {
    await slowly('Torino', false);
    const early = await until(`_early && document.querySelectorAll('.locale-item').length > 0`, 2300), n = await js(`document.getElementById('vicino-subtitle').textContent`), some = await js(`Store.all().length`);
    check('rete lenta: prima gli aperti', early && await until(`!_early && here.km >= 3`, 8000) && await js(`Store.all().length`) > some && n === await js(`document.getElementById('vicino-subtitle').textContent`), [early, n]);
    check('nessun locale perso', await js(`Store.all().filter(l => l.tile === Store.keyOf(here.lat, here.lon)).length === Store.index.tiles[Store.keyOf(here.lat, here.lon)]`));
    await slowly('Genova', true);
    check('rete che cade a metà', await until(`dataState === 'error' && !_early && document.querySelector('#vicino-list .load-more-btn')`, 8000));
    await js(`window.fetch = realFetch; document.querySelector('#vicino-list .load-more-btn').click()`);
    check('riprova e carica', await until(`dataState === 'ready' && here.km >= 8 && nearby().length > 100`, 15000), await js(`[dataState, here.km, _early, nearby().length]`));
    await js(`decideHere(true)`); await until(`${ready} && here.km >= 8`, 20000);
  }

  // la tastiera dell'iPhone scrive l'apostrofo curvo
  const cities = await js(`['L\u2019Aquila', "l'aquila", 'laquila'].map(x => Store.searchCities(x, 1)[0]?.name)`);
  check('ricerca con apostrofo: città', cities.every(c => c === "L'Aquila"), cities);
  const [curly, straight] = await js(`(() => { const l = Store.all().find(x => /\\w'\\w{3}/.test(x.name)); return [l.name.replaceAll("'", '\u2019'), l.name].map(q => { setQuery(q); invalidate(); return filtered().length; }); })()`);
  await js(`setQuery(''); filtersChanged()`);
  check('ricerca con apostrofo: locali', curly > 0 && curly === straight, [curly, straight]);

  // un preferito di un'altra città salvato tempo fa: gli orari si aggiornano da soli
  await js(`(async () => { await Store.loadWithin(41.9, 12.49, 0.5); })()`);
  const old = await js(`(() => { const l = Store.all().find(x => x.city === 'Roma' && x.hours); localStorage.apFav = JSON.stringify({ [l.id]: { ...l, hours: null, _search: undefined } }); return l.id; })()`);
  await send('Page.navigate', { url: URL_ + '?preferiti' });
  await until(ready, 40000); await tab('preferiti');
  check('preferiti aggiornati', await until(`!!favorites.get('${old}').hours`, 15000));

  // Instagram è a un tocco anche come filtro
  const [every, only, back] = await js(`(() => { const chip = document.querySelector('#cat-bar [data-has=instagram]'), n = () => nearby().length, a = n();
    chip.click(); const b = nearby().every(x => x.l.instagramHandle) && chip.getAttribute('aria-pressed') === 'true' ? n() : -1; chip.click(); return [a, b, n()]; })()`);
  check('filtro Instagram nella barra', only > 0 && only < every && back === every, [every, only, back]);

  // senza aperti certi a due passi il titolo resta utile: chi apre tra poco, il primo aperto, quanti posti ci sono
  const titles = await js(`(() => { const real = statusOf, list = nearby(), title = f => { statusOf = l => f(list.find(x => x.l === l)?.d ?? 99); renderVicino(); return $('vicino-subtitle').textContent; };
    const no = { state: 'unknown' }, out = [title(() => no), title(d => d > NEAR_KM ? { state: 'open', closesIn: 90 } : no), title(d => d < 0.3 ? { state: 'closed', opensIn: 20 } : no)];
    statusOf = real; renderVicino(); return out; })()`);
  check('titolo senza aperti vicini', /^[\d.]+ posti (intorno a te|in centro)\.$/.test(titles[0]) && /^Il primo aperto sicuro è a 1,\d km\.$/.test(titles[1]) && /apr\S+ entro un’ora/.test(titles[2]), titles);

  // la posizione precisa può tardare: i locali si vedono già con quella approssimativa, poi si correggono le distanze
  await js(`{ window._vera = navigator.geolocation.getCurrentPosition; here = null; const dai = (lat, longitude, accuracy) => ({ coords: { latitude: lat, longitude, accuracy } });
    navigator.geolocation.getCurrentPosition = (ok, no, o) => o.enableHighAccuracy ? (window._precisa = lat => ok(dai(lat, 9.189, 10))) : ok(dai(45.4655, 9.189, 150)); locate(); }`);
  const early = await until(`${ready} && here.source === 'gps' && here.km >= 8 && nearby().length > 50`, 40000);
  await js(`_precisa(45.4664)`);
  const near = await js(`here.lat === 45.4664 && dataState === 'ready'`);
  await js(`_precisa(45.4755)`);
  check('posizione subito, precisa dopo', early && near && await until(`${ready} && here.lat === 45.4755 && nearby().length > 50`, 20000), [early, near]);
  await js(`navigator.geolocation.getCurrentPosition = _vera`);

  // app per iPhone: scorciatoie dell'icona e preferiti nella ricerca del telefono
  const shortcuts = await js(`(() => { const out = ['mappa', 'preferiti', 'vicino'].map(x => { openShortcut(x); return activeScreen(); });
    here = { ...here, source: 'city', notice: undefined }; openShortcut('vicino'); return [...out, here.source].join(); })()`);
  check('scorciatoie dell’icona', shortcuts === 'mappa,preferiti,vicino,gps', shortcuts);
  await until(`${ready} && here.km >= 8`, 20000);
  const rows = await js(`savedPlaces().map(l => l.id + '@' + (l.tile || Store.keyOf(l.latitude, l.longitude)))`);
  check('preferiti per la ricerca', rows.length > 0 && rows.every(x => /^[A-Za-z0-9_-]+@-?\d+_-?\d+$/.test(x)), rows);

  // riapertura: si parte dall'ultima posizione, senza aspettare quella nuova
  const reopen = async spot => {
    const { identifier } = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `navigator.geolocation.getCurrentPosition = (ok, no, o) => { if (!o.enableHighAccuracy) { window._ok = (latitude, longitude) => ok({ coords: { latitude, longitude, accuracy: 10 } }); window._no = code => no({ code }); } };` })).result;
    await js(`localStorage.apSpot = '${spot}'`);
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: URL_ });
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  };
  const banner = `(document.getElementById('geo-banner').checkVisibility() ? document.getElementById('geo-banner').textContent : '')`;
  await reopen('45.466,9.189');
  const recalled = await until(`${ready} && here.source === 'gps' && here.km >= 8 && nearby().length > 50 && /Aggiorno|Updating/.test(${banner})`, 20000);
  await js(`_ok(45.4664, 9.189)`);
  check('riapertura: subito i locali dell’ultima volta', recalled && await js(`here.lat === 45.4664 && ${banner} === ''`), await js(`${banner} + here?.lat`));
  await reopen('45.466,9.189');
  await until(`${ready} && here.km >= 8`, 20000);
  await js(`_ok(41.5603, 14.6627)`);
  check('riapertura in un’altra città', await until(`${ready} && here.city.name === 'Campobasso' && nearby().length > 20 && localStorage.apSpot === '41.560,14.663'`, 20000));
  await reopen('45.466,9.189');
  await until(`${ready} && here.km >= 8`, 20000);
  await js(`_no(2)`);
  const kept = await js(`here.source === 'gps' && /non trovata|not found/.test(${banner})`);
  await js(`_no(1)`);
  check('riapertura senza posizione', kept && await js(`here.source === 'city' && !localStorage.apSpot`), kept);

  // posizione che manca: le impostazioni si nominano solo se manca il permesso
  const refuse = code => js(`navigator.geolocation.getCurrentPosition = (ok, no) => no({ code: ${code} }); $('toast').textContent = ''; locate(); openTab('scopri'); [...document.querySelectorAll('.btn')].find(b => b.textContent.includes(t('myPosition'))).click(); $('toast').textContent + '|' + here.notice`);
  const [noSignal, noPermission] = [await refuse(2), await refuse(1)];
  check('posizione non disponibile', noSignal === '|geoDenied' && /^.+\|geoDenied$/.test(noPermission), [noSignal, noPermission]);

  if (await until(`navigator.serviceWorker?.controller`, 8000)) {
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send('Page.navigate', { url: URL_ });
    check('senza rete', await until(`${ready} && nearby().length > 50`, 20000));
  } else check('senza rete', false, 'service worker non attivo');
  check('nessun errore JavaScript', !errors.length, errors.slice(0, 3));
} catch (e) { check('le prove arrivano in fondo', false, String(e.stack || e)); }

ws.close(); chrome.kill(); await sleep(500);
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
console.log(`\n${passed} superate, ${failed} fallite`);
process.exit(failed ? 1 : 0);
