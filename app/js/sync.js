// One full exchange with GitHub: read what changed there, join it with this device, send the result.
// Records go first because they are small and matter most. Photos follow in their own saves.

import { GitHubError } from './github.js';
import { KINDS, fileOf, typeOfFile, serialize, parse, blobSha } from './records.js';

const NOTHING = { commit: null, tree: null, files: {}, control: null, seen: [] };
const TRIES = 6;
const PHOTOS_PER_SAVE = 6;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function dataFiles(gh, root) {
  const folder = root.find((e) => e.path === 'data' && e.type === 'tree');
  if (!folder) return [];
  return (await gh.list(folder.sha)).map((e) => ({ path: `data/${e.path}`, sha: e.sha })).filter((f) => typeOfFile(f.path));
}

async function pull(store, gh) {
  const known = (await store.readMeta('remote')) ?? NOTHING;
  const head = await gh.head();
  // After an update that knows a new kind of file, the same save is read once more: writing that file
  // without having read it would leave out what other devices put in it.
  const again = known.commit && known.kinds !== KINDS;
  const commit = again && known.seen.includes(head) ? known.commit : head;
  // GitHub can briefly answer with a save this device has already moved past. Going back to it
  // would undo newer records here for a moment, so it is ignored.
  if (!again && (commit === known.commit || known.seen.includes(commit))) return known;

  const tree = await gh.treeOf(commit);
  const root = await gh.list(tree);
  const listed = await dataFiles(gh, root);
  const files = Object.fromEntries(listed.map((f) => [f.path, f.sha]));
  const changed = listed.filter((f) => known.files[f.path] !== f.sha);
  const loaded = await Promise.all(changed.map(async (f) => ({ path: f.path, records: parse(f.path, await gh.blobText(f.sha)) })));

  const folder = root.find((e) => e.path === 'control' && e.type === 'tree');
  const control = folder ? (await gh.list(folder.sha)).find((e) => e.path === 'subscription.json')?.sha ?? null : null;
  let subscription;
  if (control !== known.control) {
    subscription = null;
    if (control) try { subscription = JSON.parse(await gh.blobText(control)); } catch (error) { if (error instanceof GitHubError) throw error; }
  }

  const remote = { commit, tree, files, control, kinds: KINDS, seen: after(known) };
  await store.applyRemote({ files: loaded, removed: Object.keys(known.files).filter((p) => !files[p]), remote, subscription });
  return remote;
}

const after = (remote) => (remote.commit ? [...remote.seen, remote.commit].slice(-40) : remote.seen);

/** Builds one save on top of `remote` and returns the new position, or null if another device got in first. */
async function commitFiles(gh, remote, entries, message) {
  const tree = await gh.createTree(remote.tree, entries);
  const commit = await gh.createCommit(message, tree, remote.commit);
  return (await gh.moveBranch(commit)) ? { ...remote, commit, tree, seen: after(remote) } : null;
}

async function retrying(work) {
  for (let i = 1; i <= TRIES; i++) {
    const result = await work();
    if (result !== null) return result;
    await pause(150 * i + Math.random() * 200);
  }
  throw new GitHubError('conflict', 409);
}

function describe(rows, device) {
  const counts = {};
  // A device with an older version has no word for a place, so it is counted as a shop.
  for (const { dirty, type } of rows) if (dirty) { const unit = type === 'place' ? 'shop' : type; counts[unit] = (counts[unit] ?? 0) + 1; }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return `حفظ من ${device} (${total})\n\n${JSON.stringify({ device, counts })}`;
}

async function pushRecords(store, gh, device) {
  return retrying(async () => {
    const remote = await pull(store, gh);
    const sent = await store.snapshot();
    const byFile = new Map();
    for (const row of sent.rows) {
      const path = fileOf(row.type, row.rec);
      if (!byFile.has(path)) byFile.set(path, []);
      byFile.get(path).push(row.rec);
    }
    const files = { ...remote.files };
    const entries = [];
    for (const [path, records] of byFile) {
      const content = serialize(records);
      const sha = await blobSha(content);
      if (files[path] === sha) continue;
      files[path] = sha;
      entries.push({ path, content });
    }
    for (const t of sent.thumbs) entries.push({ path: `thumbs/${t.id}.txt`, content: t.thumb });
    if (!entries.length) {
      if (sent.rows.some((r) => r.dirty)) await store.markSent(sent, remote);
      return 0;
    }
    const saved = await commitFiles(gh, remote, entries, describe(sent.rows, device));
    if (!saved) return null;
    await store.markSent(sent, { ...saved, files });
    return entries.length;
  });
}

async function pushPhotos(store, gh, device, onProgress) {
  const waiting = store.photosToSend();
  for (let i = 0; i < waiting.length; i += PHOTOS_PER_SAVE) {
    const batch = waiting.slice(i, i + PHOTOS_PER_SAVE);
    const entries = [];
    for (const [k, id] of batch.entries()) {
      onProgress({ done: i + k, total: waiting.length });
      const data = await store.fullPhoto(id);
      if (data) entries.push({ path: `photos/${id}.jpg`, sha: await gh.createBlob(data) });
    }
    if (entries.length) {
      await retrying(async () => {
        const saved = await commitFiles(gh, await pull(store, gh), entries, `صور من ${device} (${entries.length})`);
        if (saved) await store.setMeta('remote', saved);
        return saved;
      });
    }
    await store.markPhotosSent(batch);
  }
}

/** Small previews of photos taken on other devices. Full photos load when someone opens them. */
async function pullThumbs(store, gh) {
  const missing = store.photosWithoutThumb();
  const next = async () => {
    for (let id = missing.pop(); id; id = missing.pop()) {
      try { await store.addThumb(id, await gh.fileText(`thumbs/${id}.txt`)); } catch (error) { if (error.kind !== 'missing') throw error; }
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
}

export async function syncOnce(store, gh, { device = '?', onProgress = () => {} } = {}) {
  await pushRecords(store, gh, device);
  await pullThumbs(store, gh);
  await pushPhotos(store, gh, device, onProgress);
}

export async function loadFullPhoto(store, gh, id) {
  const here = await store.fullPhoto(id);
  if (here || !gh) return here;
  const data = await gh.fileBytes(`photos/${id}.jpg`);
  await store.keepFull(id, data);
  return data;
}

/** Every record as it was in one older save. */
export async function readVersion(gh, commit) {
  const files = await dataFiles(gh, await gh.list(await gh.treeOf(commit)));
  const loaded = await Promise.all(files.map(async (f) => parse(f.path, await gh.blobText(f.sha)).map((rec) => ({ type: typeOfFile(f.path), rec }))));
  return loaded.flat();
}
