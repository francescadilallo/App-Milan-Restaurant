const test = require('node:test');
const assert = require('node:assert');
const { getStatus, statusLabel, timeLeft, isHoliday } = require('../docs/hours.js');
const week = s => Array(7).fill(s);
const at = iso => new Date(iso); // orari con offset esplicito di Milano
const lunchDinner = { hours: week('12:00-15:00,19:00-23:00') };

test('pausa tra pranzo e cena', () => {
  assert.equal(getStatus(lunchDinner, at('2026-11-10T13:00+01:00')).state, 'open');
  const s = getStatus(lunchDinner, at('2026-11-10T16:00+01:00'));
  assert.equal(s.state, 'closed'); assert.equal(s.opensAt, '19:00');
  assert.equal(statusLabel(s), 'Chiuso · apre alle 19:00');
});
test('chiusura dopo mezzanotte', () => {
  const p = { hours: ['18:00-02:00', null, null, null, null, null, null] };
  assert.equal(getStatus(p, at('2026-11-10T01:30+01:00')).closesAt, '02:00'); // martedì notte
  assert.equal(getStatus(p, at('2026-11-10T02:00+01:00')).state, 'closed');
  assert.equal(getStatus(p, at('2026-11-09T01:30+01:00')).state, 'closed'); // lunedì notte
});
test('fasce contigue a mezzanotte e 24 ore', () => {
  const p = { hours: ['10:00-24:00', '00:00-03:00', null, null, null, null, null] };
  assert.equal(getStatus(p, at('2026-11-09T23:00+01:00')).closesAt, '03:00');
  assert.equal(getStatus({ hours: week('00:00-24:00') }, at('2026-11-10T10:00+01:00')).allDay, true);
  assert.equal(getStatus({ hours: week('00:00-23:59') }, at('2026-11-10T10:00+01:00')).allDay, true);
  assert.equal(getStatus({ hours: week('18:00-23:59') }, at('2026-11-10T20:00+01:00')).closesAt, '00:00');
});
test('festività', () => {
  const xmas = at('2026-12-25T13:00+01:00');
  assert.equal(getStatus(lunchDinner, xmas).state, 'holiday');
  assert.equal(getStatus(lunchDinner, xmas).usually, true); assert.equal(getStatus(lunchDinner, at('2026-12-25T17:00+01:00')).usually, false);
  assert.equal(statusLabel(getStatus(lunchDinner, xmas), 'en'), 'Holiday · usually open at this time');
  assert.equal(getStatus({ ...lunchDinner, holidayHours: 'off' }, xmas).state, 'closed');
  assert.equal(getStatus({ ...lunchDinner, holidayHours: '12:00-16:00' }, xmas).closesAt, '16:00');
  assert.ok(isHoliday({ y: 2026, m: 4, d: 6 })); assert.ok(isHoliday({ y: 2027, m: 3, d: 29 }));
  assert.ok(isHoliday({ y: 2026, m: 12, d: 7 }, 'Milano')); assert.ok(!isHoliday({ y: 2026, m: 12, d: 7 }, 'Roma')); assert.ok(!isHoliday({ y: 2026, m: 12, d: 24 }));
});
test('prossima apertura e fuso', () => {
  const p = { hours: ['09:00-18:00', null, null, null, null, null, null] };
  assert.equal(statusLabel(getStatus(p, at('2026-11-14T10:00+01:00'))), 'Chiuso · apre lun alle 09:00');
  assert.equal(getStatus(p, at('2026-11-09T08:30Z')).state, 'open'); // 09:30 a Milano
  assert.equal(getStatus(p, at('2026-07-06T07:30Z')).state, 'open'); // ora legale
});
test('senza orari', () => assert.equal(getStatus({}).state, 'unknown'));
test('testi in inglese', () => {
  const p = { hours: ['09:00-18:00', null, null, null, null, null, null] };
  assert.equal(statusLabel(getStatus(p, at('2026-11-14T10:00+01:00')), 'en'), 'Closed · opens Mon at 09:00');
  assert.equal(timeLeft(getStatus(p, at('2026-11-09T12:30+01:00')), 'en'), 'Open for another 5 h 30 min');
  assert.equal(timeLeft(getStatus(p, at('2026-11-09T17:30+01:00')), 'it'), 'Chiude tra 30 min');
});
test('un momento scelto', () => {
  const sat = { y: 2026, m: 11, d: 14, min: 20 * 60 + 30 };
  assert.equal(statusLabel(getStatus(lunchDinner, sat), 'it', true), 'Aperto fino alle 23:00');
  assert.equal(timeLeft(getStatus(lunchDinner, { ...sat, min: 22 * 60 + 40 }), 'en', true), 'Open until 23:00');
  assert.equal(getStatus(lunchDinner, { ...sat, min: 18 * 60 + 15 }).opensIn, 45);
  // "domani" sarebbe il giorno dopo quello scelto: si dice quale
  assert.equal(statusLabel(getStatus(lunchDinner, { ...sat, min: 23 * 60 + 30 }), 'it', true), 'Chiuso · apre dom alle 12:00');
});
