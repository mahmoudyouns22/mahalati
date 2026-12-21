import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { inviteLink, readCode, samePlace } from '../app/js/pairing.js';
import { reminderText, waShare } from '../app/js/whatsapp.js';
import { fillDemo, translateDemo } from '../app/js/demo.js';
import { Store } from '../app/js/store.js';
import { deviceLabel } from '../app/js/i18n.js';

const place = { owner: 'some-one', repo: 'shop.data-2' };
const link = { ...place, token: 'abc_DEF_0123456789xyz' };
const usual = { owner: 'some-one', repo: 'usual-data' };

test('an activation link carries the place and the key, and reads back the same', () => {
  const url = inviteLink(link, 'https://x.test/app/');
  assert.match(url, /^https:\/\/x\.test\/app\/#\/join\/[A-Za-z0-9]+$/); // nothing a chat app could cut the link at
  assert.deepEqual(readCode(url), link);
  assert.deepEqual(readCode(`هذا رابطك:\n${url}\nشكراً`), link);
  assert.deepEqual(readCode(new URL(url).hash), link);
  assert.equal(readCode(url.slice(0, -40)), null);
});

test('a code can also be a bare key, or a place and a key', () => {
  assert.deepEqual(readCode(' abc_123 ', usual), { ...usual, token: 'abc_123' });
  assert.deepEqual(readCode('some-one/shop.data-2 abc_DEF_0123456789xyz', usual), link);
  assert.deepEqual(readCode('mahalati:some-one/shop.data-2:abc_DEF_0123456789xyz'), link);
  for (const junk of ['', null, 'https://x.test/app/', 'two words', 'السلام عليكم', '#/join/']) assert.equal(readCode(junk, usual), null, String(junk));
  assert.equal(readCode('abc_123'), null);
  assert.ok(samePlace(link, { owner: 'Some-One', repo: 'shop.data-2' }) && !samePlace(link, usual));
});

const store = (messages) => ({ get: (type, id) => (type === 'setting' && id === 'messages' ? messages : undefined) });
const row = (name, lang) => ({ shop: { name }, tenancy: { name: 'X', lang, currency: 'IQD' }, book: { owed: 300000, asked: [{ month: '2026-12' }], oldDebtLeft: 0 } });

test('a reminder does not say "shop" twice when the name already begins with it', () => {
  assert.match(reminderText(store(), row('محل الزاوية', 'ar')), /بإيجار محل الزاوية\./);
  assert.match(reminderText(store(), row('أسواق الرحمن', 'ar')), /بإيجار محل أسواق الرحمن\./);
  assert.match(reminderText(store(), row('دوکانی گۆشە', 'ckb')), /کرێی دوکانی گۆشە\./);
  assert.match(reminderText(store({ ar: 'ادفع {amount} مال {shop}' }), row('محل الزاوية', 'ar')), /^ادفع 300,000 دينار مال محل الزاوية$/);
  assert.equal(waShare('أ ب'), `whatsapp://send?text=${encodeURIComponent('أ ب')}`);
});

const SCRIPT = { ar: /^[ء-ي ]+$/, ckb: /^[ئابپتجچحخدرڕزژسشعغفڤقکگلڵمنهھەوۆیێێصضط ]+$/, en: /^[A-Za-zé ]+$/ };
const names = (s) => [...s.all('shop').flatMap((r) => [r.name, r.area]), ...s.all('tenancy').map((r) => r.name)];

test('the samples are wholly in one language, and follow it when it changes', async () => {
  const s = await Store.open('demo-test');
  for (const id of ['ar', 'ckb', 'en']) {
    await fillDemo(s, id);
    assert.equal(names(s).length, 30);
    for (const name of names(s)) assert.match(name, SCRIPT[id], `${id}: ${name}`);
    assert.ok(s.all('tenancy').every((r) => r.lang === id));
  }
  await s.save([{ type: 'shop', id: 'shop-0', patch: { name: 'My own' } }]);
  await translateDemo(s, 'ar');
  assert.equal(s.get('shop', 'shop-0').name, 'My own');
  for (const name of names(s).filter((n) => n !== 'My own')) assert.match(name, SCRIPT.ar, name);
  assert.ok(s.all('tenancy').every((r) => r.lang === 'ar'));
});

test('a device named by itself is called so in the language on screen', () => {
  assert.equal(deviceLabel('Laptop'), 'لابتوب');
  assert.equal(deviceLabel('مۆبایل'), 'موبايل');
  assert.equal(deviceLabel('موبايل أحمد'), 'موبايل أحمد');
  assert.equal(deviceLabel(undefined), undefined);
});
