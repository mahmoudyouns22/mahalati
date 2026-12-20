import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ar from '../app/js/lang/ar.js';
import ckb from '../app/js/lang/ckb.js';
import en from '../app/js/lang/en.js';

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
  assert.doesNotMatch([...ckb.months, ...ckb.monthsShort].join(), /[يىكة]/);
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

test('months and counts', () => {
  for (const words of Object.values(all)) {
    assert.equal(words.months.length, 12);
    assert.equal(words.monthsShort.length, 12);
  }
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
