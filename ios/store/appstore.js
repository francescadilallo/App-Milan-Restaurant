// Compila la bozza su App Store Connect con testi.md e immagini/. Non invia mai l'app ad Apple.
// Lo avvia .github/workflows/app-store.yml. MODE=read guarda soltanto. Il registro è pubblico: niente contatti né chiavi.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { APPLE_KEY, APPLE_KEY_ID, APPLE_ISSUER_ID, MODE = 'read', BUILD = '' } = process.env;
const BUNDLE = 'com.francescadilallo.aperto', write = ['write', 'build', 'requisiti'].includes(MODE);
const b64 = x => Buffer.from(x).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ alg: 'ES256', kid: APPLE_KEY_ID, typ: 'JWT' })) + '.' +
    b64(JSON.stringify({ iss: APPLE_ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
  return body + '.' + crypto.sign('sha256', Buffer.from(body), { key: APPLE_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
async function api(method, url, data, included) {
  if (method !== 'GET' && !write) throw new Error('read mode');
  const res = await fetch('https://api.appstoreconnect.apple.com' + url, {
    method, headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: data && JSON.stringify({ data, included }) });
  const text = await res.text();
  if (!res.ok) {
    let why = text;
    try { why = JSON.parse(text).errors.map(e => `${e.code}: ${e.detail}`).join(' | '); } catch (_) {}
    throw new Error(`${method} ${url.split('?')[0]} ${res.status} ${why.replace(/\S+@\S+/g, '(email)').slice(0, 600)}`);
  }
  return text ? JSON.parse(text) : {};
}
const problems = [];
async function step(name, fn) {
  if (MODE === 'requisiti' && !['content rights', 'availability'].includes(name)) return;
  if (MODE === 'build' && name !== 'build') return; // leave texts edited by hand alone
  try { const r = await fn(); console.log('ok   ' + name + (r ? ': ' + r : '')); return r; }
  catch (e) { problems.push(name); console.log(`::error::${name}: ${e.message}`); }
}

// ── texts ──
const md = fs.readFileSync(path.join(__dirname, 'testi.md'), 'utf8');
const section = title => md.split(`## ${title}\n`)[1].split('\n## ')[0];
const field = (text, name) => text.match(new RegExp(`\\*\\*${name}:\\*\\*[ ]*(.*)`))[1].trim();
const row = name => md.match(new RegExp(`\\| ${name} \\| (.*?) \\|`))[1].trim();
const LANGS = {
  it: (s => ({ name: field(s, 'Nome'), subtitle: field(s, 'Sottotitolo'), promo: field(s, 'Testo promozionale'), keywords: field(s, 'Parole chiave'), description: s.split('**Descrizione**\n')[1].trim() }))(section('Italiano')),
  en: (s => ({ name: field(s, 'Name'), subtitle: field(s, 'Subtitle'), promo: field(s, 'Promotional text'), keywords: field(s, 'Keywords'), description: s.split('**Description**\n')[1].trim() }))(section('English')),
};
const SUPPORT = row('URL assistenza'), PRIVACY = row('URL privacy'), COPYRIGHT = '2026 Aperto.';
const NOTES = section('Nota per chi fa la revisione (in inglese)').trim();
for (const [l, x] of Object.entries(LANGS))
  if (x.name.length > 30 || x.subtitle.length > 30 || x.promo.length > 170 || x.keywords.length > 100 || x.description.length > 4000) throw new Error('text too long: ' + l);

(async () => {
  if (MODE === 'check') { console.log(JSON.stringify({ LANGS, SUPPORT, PRIVACY, COPYRIGHT, NOTES }, null, 1)); return; }
  const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data.find(a => a.attributes.bundleId === BUNDLE);
  if (!app) throw new Error('app not found');
  const main = app.attributes.primaryLocale;
  console.log(`app: ${app.attributes.name} | main language ${main}`);
  const done = ['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_VERSION', 'REMOVED_FROM_SALE'];
  const info = (await api('GET', `/v1/apps/${app.id}/appInfos`)).data.find(i => !done.includes(i.attributes.state || i.attributes.appStoreState));
  const version = (await api('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`)).data.find(v => !done.includes(v.attributes.appVersionState || v.attributes.appStoreState));
  if (!info || !version) throw new Error('no editable version');
  const vstate = version.attributes.appVersionState || version.attributes.appStoreState;
  console.log(`version ${version.attributes.versionString} | ${vstate} | release ${version.attributes.releaseType}`);
  const infoLocs = (await api('GET', `/v1/appInfos/${info.id}/appInfoLocalizations`)).data;
  const verLocs = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data;
  for (const l of infoLocs) console.log(`info ${l.attributes.locale}: name "${l.attributes.name}", subtitle "${l.attributes.subtitle || ''}", privacy ${l.attributes.privacyPolicyUrl || '-'}`);
  for (const l of verLocs) {
    const sets = (await api('GET', `/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots`));
    console.log(`version ${l.attributes.locale}: description ${(l.attributes.description || '').length} chars, keywords ${(l.attributes.keywords || '').length}, screenshots ${(sets.included || []).length} (${(sets.included || []).map(x => x.attributes.fileName + ' ' + x.attributes.assetDeliveryState?.state).join(', ')})`);
  }
  const builds = (await api('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=10`)).data;
  console.log('builds: ' + builds.map(b => `${b.attributes.version} ${b.attributes.processingState}`).join(', '));
  const age = (await api('GET', `/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
  console.log('age rating: ' + JSON.stringify(age.attributes));
  const review = await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`).then(r => r.data?.attributes, () => null);
  console.log('review contact: ' + ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].map(k => `${k.slice(7)} ${review?.[k] ? 'yes' : 'no'}`).join(', ') + ` | notes ${(review?.notes || '').length} chars`);
  const cats = await api('GET', `/v1/appInfos/${info.id}?include=primaryCategory,secondaryCategory`).then(r => (r.included || []).map(c => c.id).join(', '), e => e.message);
  console.log('content rights: ' + (app.attributes.contentRightsDeclaration || '-'));
  console.log('categories: ' + (cats || '-'));
  console.log('price: ' + await api('GET', `/v1/apps/${app.id}/appPriceSchedule?include=manualPrices,baseTerritory`).then(async r => {
    const p = await api('GET', `/v1/appPriceSchedules/${r.data.id}/manualPrices?include=appPricePoint&limit=5`);
    return (p.included || []).map(x => x.attributes.customerPrice).join(', ') || 'none';
  }, e => 'not set (' + e.message.slice(0, 120) + ')'));
  console.log('availability: ' + await api('GET', `/v1/apps/${app.id}/appAvailabilityV2`).then(async r => {
    const t = await api('GET', `/v2/appAvailabilities/${r.data.id}/territoryAvailabilities?include=territory&limit=200`);
    return `${t.data.filter(x => x.attributes.available).length} of ${t.data.length} countries, not in: ${t.data.filter(x => !x.attributes.available).map(x => x.relationships.territory.data.id).join(' ') || '-'}`;
  }, e => 'not set (' + e.message.slice(0, 120) + ')'));
  if (!write) return;
  if (!['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(vstate)) throw new Error('version not editable: ' + vstate);

  const locales = { it: 'it', en: [main, ...infoLocs.map(l => l.attributes.locale)].find(l => l.startsWith('en')) || 'en-US' };
  await step('categories', () => api('PATCH', `/v1/appInfos/${info.id}`, { type: 'appInfos', id: info.id, relationships: {
    primaryCategory: { data: { type: 'appCategories', id: 'FOOD_AND_DRINK' } }, secondaryCategory: { data: { type: 'appCategories', id: 'TRAVEL' } } } }).then(() => ''));
  await step('version', () => api('PATCH', `/v1/appStoreVersions/${version.id}`, { type: 'appStoreVersions', id: version.id, attributes: { copyright: COPYRIGHT, releaseType: 'MANUAL' } }).then(() => 'released by hand after approval'));
  await step('age rating', () => {
    const levels = ['alcoholTobaccoOrDrugUseOrReferences', 'contests', 'gamblingSimulated', 'gunsOrOtherWeapons', 'medicalOrTreatmentInformation', 'profanityOrCrudeHumor',
      'sexualContentGraphicAndNudity', 'sexualContentOrNudity', 'horrorOrFearThemes', 'matureOrSuggestiveThemes', 'violenceCartoonOrFantasy', 'violenceRealistic', 'violenceRealisticProlongedGraphicOrSadistic'];
    const flags = ['advertising', 'ageAssurance', 'gambling', 'healthOrWellnessTopics', 'lootBox', 'messagingAndChat', 'parentalControls', 'unrestrictedWebAccess', 'userGeneratedContent',
      'datingAndRelationships', 'sharedLocation', 'socialMedia', 'socialMediaAgeRestricted'];
    const attributes = {};
    for (const k of Object.keys(age.attributes)) if (levels.includes(k)) attributes[k] = k.startsWith('alcohol') ? 'INFREQUENT_OR_MILD' : 'NONE'; else if (flags.includes(k)) attributes[k] = false;
    return api('PATCH', `/v1/ageRatingDeclarations/${age.id}`, { type: 'ageRatingDeclarations', id: age.id, attributes }).then(() => Object.keys(attributes).length + ' answers');
  });
  for (const [lang, x] of Object.entries(LANGS)) {
    const locale = locales[lang];
    await step(`${locale} subtitle and privacy`, async () => {
      const old = infoLocs.find(l => l.attributes.locale === locale), attributes = { subtitle: x.subtitle, privacyPolicyUrl: PRIVACY };
      if (old) await api('PATCH', `/v1/appInfoLocalizations/${old.id}`, { type: 'appInfoLocalizations', id: old.id, attributes });
      else await api('POST', '/v1/appInfoLocalizations', { type: 'appInfoLocalizations', attributes: { locale, name: x.name, ...attributes }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } });
      // il nome è unico in tutto lo store: se è occupato resta quello che c'è
      if (old && old.attributes.name !== x.name) await api('PATCH', `/v1/appInfoLocalizations/${old.id}`, { type: 'appInfoLocalizations', id: old.id, attributes: { name: x.name } });
      return `name "${x.name}"`;
    });
    let loc;
    await step(`${locale} texts`, async () => {
      // adding the language to the app may already have added it to the version
      const now = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data.find(l => l.attributes.locale === locale);
      const attributes = { description: x.description, keywords: x.keywords, promotionalText: x.promo, supportUrl: SUPPORT };
      loc = now ? (await api('PATCH', `/v1/appStoreVersionLocalizations/${now.id}`, { type: 'appStoreVersionLocalizations', id: now.id, attributes })).data
        : (await api('POST', '/v1/appStoreVersionLocalizations', { type: 'appStoreVersionLocalizations', attributes: { locale, ...attributes }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } })).data;
    });
    if (loc) await step(`${locale} screenshots`, async () => {
      const type = 'APP_IPHONE_67', dir = path.join(__dirname, 'immagini', lang);
      const files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort();
      let set = (await api('GET', `/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`)).data.find(s => s.attributes.screenshotDisplayType === type);
      set = set || (await api('POST', '/v1/appScreenshotSets', { type: 'appScreenshotSets', attributes: { screenshotDisplayType: type }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: loc.id } } } })).data;
      // replace only the images this script uploaded before
      for (const s of (await api('GET', `/v1/appScreenshotSets/${set.id}/appScreenshots`)).data) if (files.includes(s.attributes.fileName)) await api('DELETE', `/v1/appScreenshots/${s.id}`);
      const ids = [];
      for (const f of files) {
        const bytes = fs.readFileSync(path.join(dir, f));
        const shot = (await api('POST', '/v1/appScreenshots', { type: 'appScreenshots', attributes: { fileName: f, fileSize: bytes.length }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } } })).data;
        for (const op of shot.attributes.uploadOperations) {
          const r = await fetch(op.url, { method: op.method, headers: Object.fromEntries(op.requestHeaders.map(h => [h.name, h.value])), body: bytes.subarray(op.offset, op.offset + op.length) });
          if (!r.ok) throw new Error(`upload ${f} ${r.status}`);
        }
        await api('PATCH', `/v1/appScreenshots/${shot.id}`, { type: 'appScreenshots', id: shot.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(bytes).digest('hex') } });
        ids.push(shot.id);
      }
      for (let i = 0; i < 40; i++) {
        const states = (await api('GET', `/v1/appScreenshotSets/${set.id}/appScreenshots`)).data.filter(s => ids.includes(s.id)).map(s => s.attributes.assetDeliveryState);
        const failed = states.find(s => s?.state === 'FAILED');
        if (failed) throw new Error(JSON.stringify(failed.errors));
        if (states.length === ids.length && states.every(s => s?.state === 'COMPLETE')) return `${ids.length} images accepted`;
        await new Promise(r => setTimeout(r, 6000));
      }
      throw new Error('Apple is still processing the images');
    });
  }
  await step('price', async () => {
    // Apple risponde con un calendario anche quando dentro non c'è nessun prezzo
    const none = e => { if (/ 404 /.test(e.message)) return { data: [] }; throw e; };
    if ((await api('GET', `/v1/appPriceSchedules/${app.id}/manualPrices?limit=5`).catch(none)).data.length) return 'already set';
    const free = (await api('GET', `/v1/apps/${app.id}/appPricePoints?filter[territory]=ITA&limit=200`)).data.find(p => Number(p.attributes.customerPrice) === 0);
    if (!free) throw new Error('free price not found');
    await api('POST', '/v1/appPriceSchedules', { type: 'appPriceSchedules', relationships: { app: { data: { type: 'apps', id: app.id } },
      baseTerritory: { data: { type: 'territories', id: 'ITA' } }, manualPrices: { data: [{ type: 'appPrices', id: '${gratis}' }] } } },
      [{ type: 'appPrices', id: '${gratis}', attributes: { startDate: null }, relationships: { appPricePoint: { data: { type: 'appPricePoints', id: free.id } } } }]);
    return 'free';
  });
  // i dati dei locali sono di altri (OpenStreetMap, Overture, Foursquare), usati con le loro licenze aperte e citati nei crediti
  await step('content rights', () => api('PATCH', `/v1/apps/${app.id}`, { type: 'apps', id: app.id, attributes: { contentRightsDeclaration: 'USES_THIRD_PARTY_CONTENT' } }).then(r => r.data.attributes.contentRightsDeclaration));
  // la Cina continentale chiede una valutazione di sicurezza e registrazioni locali: l'app riguarda l'Italia, si lascia fuori
  await step('availability', async () => {
    const out = ['CHN'], old = await api('GET', `/v1/apps/${app.id}/appAvailabilityV2`).then(r => r.data, e => { if (/ 404 /.test(e.message)) return null; throw e; });
    if (old) {
      const now = (await api('GET', `/v2/appAvailabilities/${old.id}/territoryAvailabilities?include=territory&limit=200`)).data;
      const extra = now.filter(t => out.includes(t.relationships.territory.data.id) && t.attributes.available);
      for (const t of extra) await api('PATCH', `/v1/territoryAvailabilities/${t.id}`, { type: 'territoryAvailabilities', id: t.id, attributes: { available: false } });
      return `${extra.length} removed`;
    }
    const all = (await api('GET', '/v1/territories?limit=200')).data.map(t => t.id), ref = t => ({ type: 'territoryAvailabilities', id: '${' + t + '}' });
    await api('POST', '/v2/appAvailabilities', { type: 'appAvailabilities', attributes: { availableInNewTerritories: true }, relationships: {
      app: { data: { type: 'apps', id: app.id } }, territoryAvailabilities: { data: all.map(ref) } } },
      all.map(t => ({ ...ref(t), attributes: { available: !out.includes(t) }, relationships: { territory: { data: { type: 'territories', id: t } } } })));
    return all.length - out.length + ' countries';
  });
  await step('review notes', async () => {
    const old = await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`).then(r => r.data, e => { if (/ 404 /.test(e.message)) return null; throw e; });
    const attributes = { notes: NOTES, demoAccountRequired: false };
    if (old) await api('PATCH', `/v1/appStoreReviewDetails/${old.id}`, { type: 'appStoreReviewDetails', id: old.id, attributes });
    else await api('POST', '/v1/appStoreReviewDetails', { type: 'appStoreReviewDetails', attributes, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } });
  });
  await step('build', async () => {
    const build = builds.find(b => b.attributes.version === BUILD);
    if (!build || build.attributes.processingState !== 'VALID') throw new Error(`build ${BUILD} not ready`);
    await api('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { type: 'builds', id: build.id });
    return BUILD;
  });
  if (problems.length) { console.log('not done: ' + problems.join(', ')); process.exitCode = 1; }
  else console.log('::notice::Draft updated, not submitted');
})().catch(e => { console.log('::error::' + e.message); process.exitCode = 1; });
