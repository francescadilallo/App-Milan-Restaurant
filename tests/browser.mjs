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
  await js(`{ const i = document.getElementById('search-input'); i.value = 'marchesi'; i.dispatchEvent(new Event('input', { bubbles: true })); }`);
  check('ricerca', await until(`filtered().length > 0 && filtered().length < 30`, 5000));
  await js(`setQuery(''); document.getElementById('search-input').value = ''`); await sleep(400);

  await js(`showDetail(nearby().find(x => isOpen(x.l) && x.l.instagramHandle).l)`); await sleep(900);
  check('scheda del locale', await active('detail') && await js(`!!document.querySelector('.detail-name').textContent.trim()`));
  check('link a Instagram', await js(`!!document.querySelector('#detail-body a[href^="https://www.instagram.com/"]')`));
  check('i link esterni sono sicuri', await js(`[...document.querySelectorAll('#detail-body a[target=_blank]')].filter(a => !a.closest('.leaflet-control')).every(a => /^https?:/.test(a.href) && a.rel.includes('noopener'))`));
  await layout('Scheda'); await shot('scheda');
  await js(`{ const l = { ...currentDetail, hoursFrom: 'site' }; currentDetail = l; renderDetail(); }`);
  check('fonte degli orari dichiarata', await js(`document.querySelector('.schedule-note')?.textContent.includes('sito del locale')`));
  await js(`document.getElementById('detail-fav').click()`);
  check('preferito salvato', await js(`document.getElementById('fav-badge').textContent`) === '1');
  await js(`history.back()`);
  check('tasto indietro', await until(`isActive('vicino')`, 3000));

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
  await size(320, 568); await sleep(400); await layout('Schermo piccolo'); await size(390);

  await at(41.5603, 14.6627);
  await send('Page.navigate', { url: URL_ + '?campobasso' });
  await until(ready, 40000); await sleep(800);
  check('centro piccolo: Campobasso', (await js(`here.city.name`)) === 'Campobasso' && await js(`nearby().length`) > 100, await js(`here.city.name`));
  console.log(`  (a Campobasso ${await js(`nearby().filter(x => isOpen(x.l)).length`)} aperti, ${await js(`nearby().filter(x => x.l.hours).length`)} con orari)`);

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
