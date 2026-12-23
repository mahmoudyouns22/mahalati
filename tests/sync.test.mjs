import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../app/js/store.js';
import { GitHub, PER_PAGE, timeLimit } from '../app/js/github.js';
import { syncOnce, readVersion, loadFullPhoto } from '../app/js/sync.js';
import { serialize, parse, merge3, blobSha, stable } from '../app/js/records.js';
import { MockGitHub } from '../tools/mock-github.mjs';

const REPO = 'me/mahalati-data';
let n = 0;

function world(options) {
  const hub = new MockGitHub();
  hub.createRepo(REPO, options);
  const device = async (name, token = 'good-key') => {
    const store = await Store.open(`db-${n++}`);
    const gh = new GitHub({ token, owner: 'me', repo: 'mahalati-data' }, hub.fetch);
    return { store, gh, sync: (extra) => syncOnce(store, gh, { device: name, ...extra }) };
  };
  return { hub, device };
}
const shop = (id, patch = {}) => ({ type: 'shop', id, patch: { name: id, ...patch } });
const payment = (id, amount) => ({ type: 'payment', id, patch: { tenancyId: 't', amount } });
const names = (store) => store.all('shop').map((s) => s.name).sort();
const jpeg = (text) => new TextEncoder().encode(text).buffer;

test('records survive closing the app, and count as waiting until GitHub has them', async () => {
  const name = `db-${n++}`;
  const a = await Store.open(name);
  await a.save([shop('s1'), payment('p1', 5)]);
  a.db.raw.close();
  const b = await Store.open(name);
  assert.equal(b.get('shop', 's1').name, 's1');
  assert.equal(b.pending, 2);
});

test('saving sends records, and a second device receives them', async () => {
  const { hub, device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1', { price: 400000 }), payment('p1', 150000)]);
  await phone.sync();
  assert.equal(phone.store.pending, 0);
  assert.match(hub.files(REPO)['data/shops.json'], /"price":400000/);
  await laptop.sync();
  assert.equal(laptop.store.get('payment', 'p1').amount, 150000);
  assert.equal(laptop.store.pending, 0);
});

test('an empty repository is set up by the first save', async () => {
  const { hub, device } = world({ empty: true });
  const phone = await device('phone');
  await phone.gh.check();
  await phone.store.save([shop('s1')]);
  await phone.sync();
  assert.ok(hub.files(REPO)['README.md'] && hub.files(REPO)['data/shops.json']);
});

test('payments entered on both devices are both kept', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1')]);
  await phone.sync();
  await laptop.sync();
  await phone.store.save([payment('p1', 100)]);
  await laptop.store.save([payment('p2', 200)]);
  await Promise.all([phone.sync(), laptop.sync()]);
  await phone.sync();
  await laptop.sync();
  for (const d of [phone, laptop]) {
    assert.deepEqual(d.store.all('payment').map((p) => p.amount).sort(), [100, 200]);
    assert.equal(d.store.pending, 0);
  }
});

test('different fields of one shop edited on two devices are both kept', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1', { price: 1, area: 'old' })]);
  await phone.sync();
  await laptop.sync();
  await phone.store.save([{ type: 'shop', id: 's1', patch: { price: 2 } }]);
  await laptop.store.save([{ type: 'shop', id: 's1', patch: { area: 'new' } }]);
  await phone.sync();
  await laptop.sync();
  await phone.sync();
  for (const d of [phone, laptop]) {
    const s = d.store.get('shop', 's1');
    assert.deepEqual([s.price, s.area], [2, 'new']);
  }
});

test('the same field edited on both devices keeps the later edit, on both', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1')]);
  await phone.sync();
  await laptop.sync();
  await phone.store.save([{ type: 'shop', id: 's1', patch: { name: 'first' } }]);
  await new Promise((r) => setTimeout(r, 5));
  await laptop.store.save([{ type: 'shop', id: 's1', patch: { name: 'second' } }]);
  await laptop.sync();
  await phone.sync();
  await laptop.sync();
  assert.equal(phone.store.get('shop', 's1').name, 'second');
  assert.equal(laptop.store.get('shop', 's1').name, 'second');
});

test('an edit made while saving stays waiting and is not marked as saved', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.store.save([shop('s1')]);
  hub.before = async ({ method }) => {
    if (method !== 'PATCH') return;
    hub.before = null;
    await phone.store.save([{ type: 'shop', id: 's1', patch: { name: 'typed during save' } }, payment('p9', 9)]);
  };
  await phone.sync();
  assert.equal(phone.store.pending, 2);
  await phone.sync();
  assert.equal(phone.store.pending, 0);
  assert.match(hub.files(REPO)['data/shops.json'], /typed during save/);
});

test('losing the connection at any step loses nothing and never repeats a record', async () => {
  for (let step = 0, done = false; !done; step++) {
    const { hub, device } = world();
    const phone = await device('phone'), laptop = await device('laptop');
    await laptop.store.save([shop('other')]);
    await laptop.sync();
    await phone.store.save([shop('s1'), payment('p1', 100)], [{ id: 'ph1', data: jpeg('photo'), thumb: 'data:x' }]);
    await phone.store.save([{ type: 'photo', id: 'ph1', patch: { shopId: 's1' } }]);
    let calls = 0;
    hub.before = () => { if (calls++ >= step) throw new TypeError('Failed to fetch'); };
    const outcome = await phone.sync().then(() => 'done', (error) => error.kind);
    done = outcome === 'done';
    if (done) assert.ok(step > 10, `only ${step} steps were cut`);
    else assert.equal(outcome, 'offline', `step ${step}`);
    hub.before = null;
    assert.deepEqual(names(phone.store).includes('s1'), true);
    await phone.sync();
    await laptop.sync();
    assert.equal(phone.store.pending, 0);
    assert.deepEqual(names(laptop.store), ['other', 's1']);
    assert.deepEqual(names(phone.store), ['other', 's1']);
    assert.equal(hub.files(REPO)['photos/ph1.jpg'], 'photo');
    assert.equal(laptop.store.thumbs.get('ph1').thumb, 'data:x');
  }
});

test('the answer getting lost after GitHub saved is harmless', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.store.save([shop('s1')]);
  const real = hub.handle.bind(hub);
  phone.gh.fetcher = async (url, options) => {
    const res = await real(url, options);
    if (options.method === 'PATCH') { phone.gh.fetcher = hub.fetch; throw new TypeError('Failed to fetch'); }
    return res;
  };
  await assert.rejects(phone.sync(), { kind: 'offline' });
  assert.equal(phone.store.pending, 1);
  await phone.sync();
  assert.equal(phone.store.pending, 0);
  assert.equal(parse('x', hub.files(REPO)['data/shops.json']).length, 1);
});

test('a late answer with an older save does not bring old values back', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.store.save([shop('s1', { price: 1 })]);
  await phone.sync();
  const old = hub.repos.get(REPO).head;
  await phone.store.save([{ type: 'shop', id: 's1', patch: { price: 2 } }]);
  await phone.sync();
  hub.before = ({ path }) => (path === '/git/ref/heads/main' ? new Response(JSON.stringify({ object: { sha: old } })) : null);
  await phone.sync();
  assert.equal(phone.store.get('shop', 's1').price, 2);
  await phone.store.save([payment('p1', 7)]);
  await phone.sync();
  hub.before = null;
  assert.match(hub.files(REPO)['data/shops.json'], /"price":2/);
  assert.match(hub.files(REPO)['data/payments-' + new Date().getUTCFullYear() + '.json'], /"amount":7/);
});

test('files deleted or emptied by hand on GitHub are written back', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.store.save([shop('s1'), shop('s2'), payment('p1', 5)]);
  await phone.sync();
  hub.write(REPO, { 'data/shops.json': '[]\n', [`data/payments-${new Date().getUTCFullYear()}.json`]: null });
  await phone.sync();
  assert.deepEqual(names(phone.store), ['s1', 's2']);
  assert.equal(parse('x', hub.files(REPO)['data/shops.json']).length, 2);
  assert.equal(phone.store.get('payment', 'p1').amount, 5);
});

test('a damaged file on GitHub stops the save and leaves both sides alone', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.store.save([shop('s1')]);
  await phone.sync();
  hub.write(REPO, { 'data/shops.json': '[{"id":"s1"' });
  await phone.store.save([payment('p1', 5)]);
  await assert.rejects(phone.sync(), { kind: 'damaged' });
  assert.deepEqual(names(phone.store), ['s1']);
  assert.equal(hub.files(REPO)['data/shops.json'], '[{"id":"s1"');
});

test('photos: small previews arrive everywhere, full photos when opened', async () => {
  const { hub, device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  const ids = Array.from({ length: 8 }, (_, i) => `ph${i}`);
  await phone.store.save(ids.map((id) => ({ type: 'photo', id, patch: { shopId: 's1' } })), ids.map((id) => ({ id, data: jpeg(`full ${id}`), thumb: `data:${id}` })));
  assert.equal(phone.store.pending, 16);
  const seen = [];
  await phone.sync({ onProgress: (p) => seen.push(p.done) });
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(phone.store.pending, 0);
  await laptop.sync();
  assert.equal(laptop.store.thumbs.size, 8);
  assert.equal(await laptop.store.fullPhoto('ph3'), null);
  assert.equal(new TextDecoder().decode(await loadFullPhoto(laptop.store, laptop.gh, 'ph3')), 'full ph3');
  hub.before = () => { throw new TypeError('offline'); };
  assert.equal(new TextDecoder().decode(await loadFullPhoto(laptop.store, laptop.gh, 'ph3')), 'full ph3');
});

test('deleting is only a mark, and can be undone on another device', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1')]);
  await phone.store.remove('shop', 's1');
  await phone.sync();
  await laptop.sync();
  assert.deepEqual(names(laptop.store), []);
  await laptop.store.restore('shop', 's1');
  await laptop.sync();
  await phone.sync();
  assert.deepEqual(names(phone.store), ['s1']);
});

test('going back to an older save restores it, and that is itself undoable', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1', { price: 100 }), payment('p1', 5)]);
  await phone.sync();
  await phone.store.save([{ type: 'shop', id: 's1', patch: { price: 999, extra: true } }, shop('s2')]);
  await phone.store.remove('payment', 'p1');
  await phone.sync();
  const history = await phone.gh.history();
  assert.equal(history.length, 2);
  assert.deepEqual(JSON.parse(history[0].message.split('\n\n')[1]), { device: 'phone', counts: { shop: 2, payment: 1 } });
  await phone.store.rewind(await readVersion(phone.gh, history[1].sha));
  await phone.sync();
  await laptop.sync();
  for (const d of [phone, laptop]) {
    assert.deepEqual(names(d.store), ['s1']);
    assert.equal(d.store.get('shop', 's1').price, 100);
    assert.equal(d.store.get('shop', 's1').extra, undefined);
    assert.equal(d.store.all('payment').length, 1);
  }
  await phone.store.rewind(await readVersion(phone.gh, history[0].sha));
  assert.equal(phone.store.get('shop', 's1').price, 999);
  assert.deepEqual(names(phone.store), ['s1', 's2']);
});

test('older saves come a page at a time', async () => {
  const { device } = world();
  const phone = await device('phone');
  for (let i = 0; i < PER_PAGE + 3; i++) {
    await phone.store.save([shop('s1', { price: i })]);
    await phone.sync();
  }
  const pages = [await phone.gh.history(), await phone.gh.history(2), await phone.gh.history(3)];
  assert.deepEqual(pages.map((p) => p.length), [PER_PAGE, 3, 0]);
  assert.equal(new Set(pages.flat().map((v) => v.sha)).size, PER_PAGE + 3);
});

/** A shop with a tenant, a payment and a photo. */
const whole = [[shop('s1'), { type: 'tenancy', id: 't', patch: { shopId: 's1', name: 'X' } }, payment('p1', 5), { type: 'photo', id: 'f1', patch: { shopId: 's1' } }],
  [{ id: 'f1', data: jpeg('big'), thumb: 'small' }]];

test('emptying the bin clears it on every device, and an older save still brings it all back', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save(...whole);
  await phone.store.save([shop('s2')]);
  await phone.sync();
  await laptop.sync();
  await phone.store.remove('shop', 's1');
  await phone.store.emptyBin();
  await phone.sync();
  await laptop.sync();
  for (const { store } of [phone, laptop]) {
    assert.deepEqual(names(store), ['s2']);
    for (const type of ['shop', 'tenancy', 'payment', 'photo']) assert.deepEqual(store.all(type, { deleted: true }), [], type);
    assert.equal(store.get('tenancy', 't').name, undefined);
  }
  assert.equal(await phone.store.fullPhoto('f1'), null);
  const [, before] = await phone.gh.history();
  await phone.store.rewind(await readVersion(phone.gh, before.sha));
  await phone.sync();
  assert.deepEqual(names(phone.store), ['s1', 's2']);
  assert.equal(phone.store.all('payment')[0].amount, 5);
  assert.equal(phone.store.thumbs.get('f1').thumb, 'small');
  assert.equal(new TextDecoder().decode(await loadFullPhoto(phone.store, phone.gh, 'f1')), 'big');
});

test('a device is emptied only once everything on it has been sent', async () => {
  const { device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.setMeta('lang', 'ckb');
  await phone.store.setMeta('pin', 'x');
  await phone.store.save(...whole);
  assert.equal(await phone.store.leave(), false);
  await phone.sync();
  await phone.store.save([shop('s2')]);
  assert.equal(await phone.store.leave(), false);
  assert.deepEqual(names(phone.store), ['s1', 's2']);
  await phone.sync();
  assert.equal(await phone.store.leave(), true);
  assert.deepEqual(names(phone.store), []);
  assert.equal(await phone.store.fullPhoto('f1'), null);
  assert.deepEqual([...phone.store.meta], [['lang', 'ckb']]);
  await laptop.sync();
  assert.deepEqual(names(laptop.store), ['s1', 's2']);
});

test('the subscription arrives with a save, and saving records never touches it', async () => {
  const { hub, device } = world();
  const phone = await device('phone');
  await phone.sync();
  assert.equal(phone.store.meta.get('subscription'), undefined);
  hub.write(REPO, { 'control/subscription.json': '{"paidUntil":"2027-01-19"}' });
  await phone.store.save([shop('s1')]);
  await phone.sync();
  assert.equal(phone.store.meta.get('subscription').paidUntil, '2027-01-19');
  assert.equal(hub.files(REPO)['control/subscription.json'], '{"paidUntil":"2027-01-19"}');
  hub.write(REPO, { 'control/subscription.json': null });
  await phone.sync();
  assert.equal(phone.store.meta.get('subscription'), null);
});

test('keys: wrong, read-only, missing repository and public repository are told apart', async () => {
  const { hub, device } = world();
  await assert.rejects((await device('x', 'nonsense')).gh.check(), { kind: 'auth' });
  await assert.rejects((await device('x', 'read-key')).gh.check(), { kind: 'forbidden' });
  const { gh } = await device('x');
  gh.repo = 'nothing';
  await assert.rejects(gh.check(), { kind: 'missing' });
  hub.createRepo('me/open', { private: false });
  gh.repo = 'open';
  await assert.rejects(gh.check(), { kind: 'public' });
});

test('a phone too old to time its requests by itself can be activated and saves', async (t) => {
  const { timeout } = AbortSignal;
  AbortSignal.timeout = undefined;
  t.after(() => { AbortSignal.timeout = timeout; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { hub, device } = world();
  const phone = await device('old phone');
  await phone.gh.check();
  await phone.store.save([shop('a')]);
  await phone.sync();
  assert.equal(phone.store.pending, 0);
  assert.match(hub.files(REPO)['data/shops.json'], /"id": ?"a"/);
  const signal = timeLimit(1000);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1000);
  assert.equal(signal.aborted, true);
});

test('two windows on one device do not overwrite each other', async () => {
  const { device } = world();
  const name = `db-${n++}`;
  const one = await Store.open(name), two = await Store.open(name);
  const { gh } = await device('x');
  await one.save([shop('s1', { price: 1, area: 'a' })]);
  await two.save([{ type: 'shop', id: 's1', patch: { area: 'b' } }]);
  await syncOnce(one, gh, { device: 'x' });
  await two.reload();
  assert.deepEqual([two.get('shop', 's1').price, two.get('shop', 's1').area], [1, 'b']);
  assert.equal(two.pending, 0);
});

test('file format: stable text, real Git names, safe merging', async () => {
  assert.equal(stable({ b: 1, a: [{ d: undefined, c: 'ڕ' }] }), '{"a":[{"c":"ڕ"}],"b":1}');
  assert.equal(await blobSha('hello world\n'), '3b18e512dba79e4c8300dd08aeb37f8e728b8dad');
  assert.deepEqual(parse('x', serialize([{ id: 'b' }, { id: 'a' }])).map((r) => r.id), ['a', 'b']);
  assert.throws(() => parse('x', '{}'), { kind: 'damaged' });
  assert.throws(() => parse('x', '[{"name":"no id"}]'), { kind: 'damaged' });
  const merged = merge3({ a: 1, b: 1, c: 1, updatedAt: 1 }, { a: 2, b: 1, updatedAt: 5 }, { a: 1, b: 3, c: 1, updatedAt: 4 });
  assert.deepEqual(merged, { a: 2, b: 3, c: undefined, updatedAt: 5 });
});

test('a place the owner rents: saved in its own file, and an update never writes over what it could not read before', async () => {
  const { hub, device } = world();
  const phone = await device('phone'), laptop = await device('laptop');
  await phone.store.save([shop('s1')]);
  await phone.sync();
  await laptop.sync();
  await phone.store.save([{ type: 'place', id: 'one', patch: { name: 'warehouse' } }, { type: 'payment', id: 'p1', patch: { tenancyId: 'one', amount: 5 } }]);
  await phone.sync();
  assert.match(hub.files(REPO)['data/places.json'], /warehouse/);
  await laptop.sync();
  // The laptop as the older version left it: the newest save is known, and the places in it were passed over.
  const { kinds, ...remote } = await laptop.store.readMeta('remote');
  delete remote.files['data/places.json'];
  await laptop.store.setMeta('remote', remote);
  await laptop.store.db.tx(['rows'], 'readwrite', async (use) => { use('rows').delete('place:one'); });
  await laptop.store.reload();
  assert.equal(laptop.store.all('place').length, 0);
  await laptop.store.save([{ type: 'place', id: 'two', patch: { name: 'land' } }]);
  await laptop.sync();
  assert.deepEqual(laptop.store.all('place').map((p) => p.name).sort(), ['land', 'warehouse']);
  assert.match(hub.files(REPO)['data/places.json'], /warehouse/);
  await phone.sync();
  assert.equal(phone.store.all('place').length, 2);
});

test('emptying the bin takes a rented place and its payments, and nothing else', async () => {
  const { device } = world();
  const { store, sync } = await device('phone');
  await store.save([shop('s1'), payment('keep', 1), { type: 'place', id: 'x', patch: { name: 'x' } }, { type: 'payment', id: 'gone', patch: { tenancyId: 'x', amount: 2 } }]);
  await store.remove('place', 'x');
  await store.emptyBin();
  await sync();
  assert.deepEqual([store.all('place').length, store.all('payment').map((p) => p.id), names(store)], [0, ['keep'], ['s1']]);
});
