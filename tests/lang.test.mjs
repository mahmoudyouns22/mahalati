import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ar from '../app/js/lang/ar.js';
import ckb from '../app/js/lang/ckb.js';
import en from '../app/js/lang/en.js';
import { dateLabel, monthLabel, spanLabel, periodText, when } from '../app/js/i18n.js';
import { TYPES } from '../app/js/ui/shop-bits.js';
import { icons } from '../app/js/ui/icons.js';
import { isoDate } from '../app/js/dates.js';

const all = { ar, ckb, en };
const keys = (o) => Object.keys(o).filter((k) => typeof o[k] === 'string').sort();
const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();

test('every sentence exists in all three languages, with the same blanks to fill', () => {
  for (const id of ['ckb', 'en']) {
    assert.deepEqual(keys(all[id]), keys(ar), id);
    for (const key of keys(ar)) assert.equal(holes(all[id][key]), holes(ar[key]), `${id} ${key}`);
  }
});

test('no long dashes, and no Arabic-Indic digits, in anything people read', () => {
  for (const [id, words] of Object.entries(all)) for (const key of keys(words)) assert.doesNotMatch(words[key], /[—–٠-٩۰-۹]/, `${id} ${key}`);
});

test('Kurdish uses Kurdish letters, not their Arabic look-alikes', () => {
  for (const key of keys(ckb)) assert.doesNotMatch(ckb[key], /[يىكة]/, key);
  assert.doesNotMatch(ckb.month(1), /[يىكة]/);
});

test('each language keeps to its own letters, and none says whose service holds the data', () => {
  const own = { ar: /[ڕێۆەڤگپچژکیھڵ]/, ckb: /[يىكةأإؤثذظ]/, en: /[\u0600-\u06FF]/ };
  const quoted = /Google( Maps)?|"Add to Home Screen"|\{\w+\}|\\n/g; // names of things outside the app
  for (const [id, words] of Object.entries(all)) {
    for (const key of keys(words)) {
      assert.doesNotMatch(words[key], own[id], `${id} ${key}`);
      assert.doesNotMatch(words[key], /github|git hub|token|repositor/i, `${id} ${key}`);
      if (id !== 'en') assert.doesNotMatch(words[key].replace(quoted, ''), /[a-z]/i, `${id} ${key}`);
    }
  }
});

test('dates and months are numbers, never names', () => {
  const year = new Date().getFullYear();
  const owed = (id, ...months) => periodText({ asked: months.map((month) => ({ month })) }, id);
  assert.equal(dateLabel('2026-12-05'), '5/12/2026');
  assert.deepEqual(['ar', 'ckb', 'en'].map((id) => monthLabel(`${year}-03`, id)), ['شهر 3', 'مانگی 3', `3/${year}`]);
  assert.equal(monthLabel(`${year + 1}-01`, 'ar'), `شهر 1/${year + 1}`);
  assert.deepEqual([{ firstMonth: '2025-11', endMonth: '2026-02' }, { firstMonth: '2025-11', endMonth: '2025-11' }].map(spanLabel), ['من 11/2025 لحد 2/2026', '11/2025']);
  assert.equal(owed('ar', `${year}-04`), 'شهر 4');
  assert.equal(owed('ar', `${year}-04`, `${year}-05`), 'شهر 4 وشهر 5');
  assert.equal(owed('ar', `${year - 1}-12`, `${year}-01`), `شهر 12/${year - 1} وشهر 1/${year}`);
  assert.equal(owed('ckb', `${year}-01`, `${year}-02`, `${year}-03`), '3 مانگ، لە مانگی 1 تا مانگی 3');
  assert.equal(owed('en', `${year}-01`, `${year}-02`, `${year}-03`), `3 months, 1/${year} to 3/${year}`);
  const past = new Date(Date.now() - 3 * 86400000);
  assert.ok(when(past.getTime()).startsWith(`${dateLabel(isoDate(past))} `));
  const names = /كانون|شباط|آذار|نيسان|أيار|حزيران|تموز|أيلول|تشرين|شوبات|ئازار|نیسان|ئایار|حوزەیران|تەممووز|ئەیلوول|January|February|March|April|June|July|August|September|October|November|December/;
  for (const words of Object.values(all)) for (const key of keys(words)) assert.doesNotMatch(words[key], names, key);
});

test('counts', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 103].map((n) => ar.count(n, 'month')), ['شهر', 'شهرين', '3 أشهر', '10 أشهر', '11 شهر', '103 أشهر']);
  assert.equal(en.count(1, 'month'), '1 month');
  assert.equal(ckb.count(2, 'month'), '2 مانگ');
});

test('the code asks only for sentences that exist, and none is left unused', () => {
  const files = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (e.name !== 'lang') walk(p); } else if (p.endsWith('.js')) files.push(p); } };
  walk(fileURLToPath(new URL('../app/js', import.meta.url)));
  const code = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const known = new Set(keys(ar));
  const groups = new Set([...known].map((k) => k.split('.')[0]).filter((g) => g !== g.toUpperCase()));
  const used = new Set([...code.matchAll(/['"`]([a-z]+(?:\.[a-zA-Z]+)?)['"`]/g)].map((m) => m[1]));
  for (const key of used) if (key.includes('.') && groups.has(key.split('.')[0])) assert.ok(known.has(key), `missing sentence: ${key}`);
  const open = [...code.matchAll(/`([a-z]+)\.\$\{/g)].map((m) => `${m[1]}.`);
  const unused = [...known].filter((k) => k !== 'message' && !used.has(k) && !open.some((prefix) => k.startsWith(prefix)));
  assert.deepEqual(unused, []);
});

test('every kind of place has a name and a sign, and every sentence turned round has its first version', () => {
  const kinds = Object.keys(TYPES).sort();
  assert.deepEqual(keys(ar).filter((k) => k.startsWith('type.')).map((k) => k.slice(5)).sort(), kinds);
  for (const kind of kinds) assert.ok(icons[TYPES[kind]], kind);
  const turned = ['home.received', 'home.allIn', 'form.name', 'form.tenant', 'form.owed', 'form.calcOwes', 'form.calcClear', 'shop.owes', 'shop.clear', 'shop.leave', 'shop.delete', 'shop.deleted', 'pay.owes', 'pay.clear', 'price.debt', 'leave.title', 'leave.last', 'leave.note', 'leave.done'];
  for (const key of turned) assert.equal(holes(ar[`mine.${key.replace(/\.(.)/, (all, c) => c.toUpperCase())}`]), holes(ar[key]), key);
});
