const test = require('node:test');
const assert = require('node:assert');
const { ZONES, BIG_CITIES, OTHER_ZONE, photoUrl, zoneFor } = require('../docs/zones.js');

test('ogni quartiere ha coordinate vicine agli altri e testi in due lingue', () => {
  for (const [city, zones] of Object.entries(ZONES)) {
    assert.ok(BIG_CITIES.some(c => c[0] === city), city);
    const [lat0, lon0] = Object.values(zones)[0];
    for (const [name, [lat, lon, photo, it, en]] of Object.entries(zones)) {
      assert.ok(Math.abs(lat - lat0) < 0.15 && Math.abs(lon - lon0) < 0.2, `${city}, ${name}: fuori città`);
      assert.ok(it.length > 20 && en.length > 20 && it !== en, `${city}, ${name}: testi`);
      assert.ok(!photo || /^https:\/\/\S+\.(jpe?g|png|webp)$/i.test(photoUrl(photo)), `${city}, ${name}: foto`);
      assert.strictEqual(zoneFor(city, lat, lon), name);
    }
  }
});

test('un locale sta nel quartiere più vicino, solo nella sua città', () => {
  assert.strictEqual(zoneFor('Roma', 41.8896, 12.4695), 'Trastevere');
  assert.strictEqual(zoneFor('Milano', 45.53, 9.10), OTHER_ZONE);
  assert.strictEqual(zoneFor('Campobasso', 41.56, 14.66), '');
  assert.strictEqual(zoneFor('toString', 41.56, 14.66), '');
});
