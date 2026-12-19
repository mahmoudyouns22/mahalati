import test from 'node:test';
import assert from 'node:assert/strict';
import { readRate, convert, countsFor, inView, joinTotals } from '../app/js/rate.js';

test('the rate is understood however it is typed', () => {
  assert.deepEqual([142000, 1420, 142, 141500, 1415].map(readRate), [142000, 142000, 142000, 141500, 141500]);
  assert.deepEqual([null, 0, 1, 14, 14200, 5000000].map(readRate), [null, null, null, null, null, null]);
});

test('converting both ways', () => {
  assert.equal(convert(500, 'USD', 'IQD', 142000), 710000);
  assert.equal(convert(710000, 'IQD', 'USD', 142000), 500);
  assert.equal(convert(400000, 'IQD', 'IQD', 142000), 400000);
});

test('dinars handed over for a rent in dollars', () => {
  assert.equal(countsFor(710000, 'IQD', 'USD', 142000), 500);
  assert.equal(countsFor(355000, 'IQD', 'USD', 142000, [500]), 250);
});

test('paying the rounded amount the screen offered settles exactly what was owed', () => {
  // 800,000 dinars shows as 563 dollars, which alone would come back as 799,460.
  assert.equal(countsFor(563, 'USD', 'IQD', 142000, [800000, 400000]), 800000);
  assert.equal(countsFor(282, 'USD', 'IQD', 142000, [800000, 400000]), 400000);
  assert.equal(countsFor(100, 'USD', 'IQD', 142000, [800000, 400000]), 142000);
});

test('seeing everything in one currency changes nothing but the view', () => {
  const totals = [{ currency: 'IQD', expected: 1420000, received: 710000, older: 0 }, { currency: 'USD', expected: 500, received: 500, older: 100 }];
  assert.deepEqual(joinTotals(totals, null), totals);
  assert.deepEqual(joinTotals(totals, { to: 'USD', per100: 142000 }), [{ currency: 'USD', expected: 1500, received: 1000, older: 100 }]);
  assert.deepEqual(inView(500, 'USD', { to: 'IQD', per100: 142000 }), [710000, 'IQD']);
  assert.deepEqual(inView(500, 'USD', null), [500, 'USD']);
});
