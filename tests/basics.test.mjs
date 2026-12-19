import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, dateInMonth, daysBetween, isDate, isoDate } from '../app/js/dates.js';
import { latinDigits, parseAmount, money, waNumber } from '../app/js/format.js';
import { readPlace, place } from '../app/js/geo.js';
import { subscriptionState, nextYear } from '../app/js/subscription.js';

test('months and days', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-05', -17), '2024-12');
  assert.equal(dateInMonth('2028-02', 31), '2028-02-29');
  assert.equal(daysBetween('2026-12-19', '2027-01-01'), 13);
  assert.equal(isoDate(new Date(2026, 11, 19, 0, 5)), '2026-12-19');
  assert.ok(isDate('2026-02-28') && !isDate('2026-02-30') && !isDate('') && !isDate(undefined));
});

test('typed amounts, in either kind of digits', () => {
  assert.equal(latinDigits('٠٧٧٠ ۱۲۳'), '0770 123');
  assert.equal(parseAmount('٢٥٠,٠٠٠'), 250000);
  assert.equal(parseAmount(' 1,250,000 دينار'), 1250000);
  assert.equal(parseAmount(''), null);
  assert.equal(money(1500000, 'IQD'), '1,500,000');
  assert.equal(money(500, 'USD'), '$500');
});

test('Iraqi phone numbers, however they are written', () => {
  for (const raw of ['07701234567', '7701234567', '+9647701234567', '009647701234567', '+964 0770 123 4567', '٠٧٧٠١٢٣٤٥٦٧', '0770-123-4567'])
    assert.equal(waNumber(raw), '9647701234567', raw);
  for (const raw of ['', null, '0770123', '077012345678', 'abc', '+964 1 234']) assert.equal(waNumber(raw), null, String(raw));
  assert.equal(waNumber('+90 532 123 45 67'), '905321234567');
});

test('positions from pasted text and Google Maps links', () => {
  const baghdad = { lat: 33.3128, lng: 44.3615 };
  assert.deepEqual(readPlace('33.3128, 44.3615'), baghdad);
  assert.deepEqual(readPlace('٣٣.٣١٢٨ ، ٤٤.٣٦١٥'), baghdad);
  assert.deepEqual(readPlace('https://www.google.com/maps?q=33.3128,44.3615'), baghdad);
  assert.deepEqual(readPlace('https://www.google.com/maps/@33.3128,44.3615,17z'), baghdad);
  assert.deepEqual(readPlace('https://www.google.com/maps/place/X/@33.1,44.1,17z/data=!3d33.3128!4d44.3615'), baghdad);
  assert.deepEqual(readPlace('https://maps.google.com/?q=loc%3A33.3128%2C44.3615'), baghdad);
  assert.equal(readPlace('https://maps.app.goo.gl/abc123'), null);
  assert.equal(readPlace('الكرادة'), null);
  assert.equal(place(0, 0), null);
  assert.equal(place(91, 10), null);
});

test('yearly subscription: a message for 30 days, then locked until the seller says yes', () => {
  const sub = { paidUntil: '2027-12-19' };
  assert.equal(subscriptionState(null, '2026-12-19').state, 'none');
  assert.equal(subscriptionState(sub, '2027-11-18').state, 'active');
  assert.deepEqual(subscriptionState(sub, '2027-11-19'), { state: 'ending', daysLeft: 30 });
  assert.deepEqual(subscriptionState(sub, '2027-12-19'), { state: 'ending', daysLeft: 0 });
  assert.equal(subscriptionState(sub, '2027-12-20').state, 'locked');
  assert.equal(subscriptionState({ ...sub, graceDays: 3 }, '2027-12-22').state, 'ending');
  assert.equal(subscriptionState({ ...sub, graceDays: 3 }, '2027-12-23').state, 'locked');
  assert.equal(subscriptionState({ ...sub, stopped: true }, '2026-12-19').state, 'locked');
  assert.equal(subscriptionState({ stopped: true }, '2026-12-19').state, 'locked');
});

test('renewing keeps the anniversary, unless the client was gone for months', () => {
  assert.equal(nextYear('2027-12-19', '2027-12-29'), '2028-12-19');
  assert.equal(nextYear('2027-12-19', '2027-11-25'), '2028-12-19');
  assert.equal(nextYear('2027-12-19', '2028-06-01'), '2029-06-01');
  assert.equal(nextYear(null, '2026-12-19'), '2027-12-19');
  assert.equal(nextYear(null, '2028-02-29'), '2029-02-28');
});
