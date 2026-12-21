// Every record the app knows, kept on the device. Memory is only a copy of what is on disk:
// each change is read, altered and written inside one disk transaction, so two open windows
// can never overwrite each other.

import { Db } from './db.js';
import { fileOf, typeOfFile, same, merge3 } from './records.js';

const keyOf = (type, id) => `${type}:${id}`;

/**
 * A row is { key, type, rec, dirty, base }. `dirty` means GitHub does not have this version yet,
 * and `base` is the version GitHub last had, which is what makes joining two devices' edits possible.
 */
function edited(old, type, rec, now) {
  const stamped = { ...rec, createdAt: old?.rec.createdAt ?? rec.createdAt ?? now, updatedAt: Math.max(now, (old?.rec.updatedAt ?? 0) + 1) };
  for (const k of Object.keys(stamped)) if (stamped[k] === undefined) delete stamped[k];
  return { key: keyOf(type, rec.id), type, rec: stamped, dirty: true, base: old ? (old.dirty ? old.base : old.rec) : null };
}

export class Store {
  static async open(name = 'mahalati') {
    const store = new Store(await Db.open(name));
    await store.reload();
    return store;
  }

  constructor(db) {
    this.db = db;
    this.rows = new Map();
    this.thumbs = new Map();
    this.meta = new Map();
    this.listeners = new Set();
  }

  async reload() {
    const [rows, thumbs, meta] = await this.db.tx(['rows', 'thumbs', 'meta'], 'readonly',
      (use) => Promise.all([use('rows').all(), use('thumbs').all(), use('meta').all()]));
    this.rows = new Map(rows.map((r) => [r.key, r]));
    this.thumbs = new Map(thumbs.map((t) => [t.id, t]));
    this.meta = new Map(meta.map((m) => [m.key, m.value]));
    this.emit('reload');
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** `reason` is 'edit' for the person's own changes, so autosave does not answer its own writes. */
  emit(reason) {
    for (const fn of this.listeners) fn(reason);
  }

  // Reading

  get(type, id) { return this.rows.get(keyOf(type, id))?.rec; }

  all(type, { deleted = false } = {}) {
    const out = [];
    for (const row of this.rows.values()) if (row.type === type && !row.rec.purged && Boolean(row.rec.deletedAt) === deleted) out.push(row.rec);
    return out;
  }

  /** Changes GitHub does not have yet, counting photos still waiting to upload. */
  get pending() {
    let n = 0;
    for (const row of this.rows.values()) if (row.dirty) n++;
    return n + this.photosToSend().length;
  }

  // Changing records

  /** changes: [{ type, id, patch }]. Photos: [{ id, data, thumb }]. All are saved together or not at all. */
  async save(changes, photos = []) {
    const now = Date.now();
    await this.#write(['rows', 'thumbs', 'fulls'], async (use, out) => {
      const rows = new Map();
      for (const { type, id, patch } of changes) {
        const key = keyOf(type, id);
        const old = rows.get(key) ?? (await use('rows').get(key));
        rows.set(key, edited(old, type, { ...old?.rec, ...patch, id }, now));
      }
      out.rows.push(...rows.values());
      for (const { id, data, thumb } of photos) {
        out.thumbs.push({ id, thumb, thumbSent: false, full: 'waiting' });
        use('fulls').put({ id, data });
      }
    }, 'edit');
  }

  remove(type, id) { return this.save([{ type, id, patch: { deletedAt: Date.now() } }]); }
  restore(type, id) { return this.save([{ type, id, patch: { deletedAt: null } }]); }

  /**
   * Empties the bin. Each record keeps only its name, so the other devices learn it is gone, and what
   * belonged to a deleted shop goes with it. Older saves on GitHub still have everything.
   */
  async emptyBin() {
    const now = Date.now();
    const gone = new Set();
    await this.#write(['rows', 'thumbs', 'fulls'], async (use, out) => {
      const rows = (await use('rows').all()).filter((r) => !r.rec.purged);
      for (const { rec } of rows) if (rec.deletedAt) gone.add(rec.id);
      for (const parent of ['shopId', 'tenancyId']) for (const { rec } of rows) if (gone.has(rec[parent])) gone.add(rec.id);
      for (const row of rows) {
        if (!gone.has(row.rec.id)) continue;
        out.rows.push(edited(row, row.type, { id: row.rec.id, deletedAt: row.rec.deletedAt ?? now, purged: true }, now));
        if (row.type === 'photo') for (const name of ['thumbs', 'fulls']) use(name).delete(row.rec.id);
      }
    }, 'edit');
    for (const id of gone) this.thumbs.delete(id);
  }

  /** Puts every record back the way it was in an older save. Newer records move to the bin. */
  async rewind(old) {
    const now = Date.now();
    const content = ({ createdAt, updatedAt, ...rest }) => rest;
    await this.#write(['rows'], async (use, out) => {
      const current = new Map((await use('rows').all()).map((r) => [r.key, r]));
      const kept = new Set();
      for (const { type, rec } of old) {
        if (type === 'setting') continue;
        const key = keyOf(type, rec.id);
        kept.add(key);
        const row = current.get(key);
        if (!row || !same(content(row.rec), content(rec))) out.rows.push(edited(row, type, rec, now));
      }
      for (const row of current.values()) {
        if (row.type === 'setting' || kept.has(row.key) || row.rec.deletedAt) continue;
        out.rows.push(edited(row, row.type, { ...row.rec, deletedAt: now }, now));
      }
    }, 'edit');
  }

  // Photos

  photosToSend() {
    const out = [];
    for (const t of this.thumbs.values()) {
      const rec = this.get('photo', t.id);
      if (t.full === 'waiting' && rec && !rec.deletedAt) out.push(t.id);
    }
    return out;
  }

  photosWithoutThumb() {
    return this.all('photo').map((p) => p.id).filter((id) => !this.thumbs.has(id));
  }

  async fullPhoto(id) {
    return (await this.db.tx(['fulls'], 'readonly', (use) => use('fulls').get(id)))?.data ?? null;
  }

  addThumb(id, thumb) {
    return this.#write(['thumbs'], async (use, out) => {
      if (!(await use('thumbs').get(id))) out.thumbs.push({ id, thumb, thumbSent: true, full: 'remote' });
    }, 'sync');
  }

  keepFull(id, data) {
    return this.#write(['thumbs', 'fulls'], async (use, out) => {
      const t = await use('thumbs').get(id);
      if (t?.full !== 'remote') return;
      use('fulls').put({ id, data });
      out.thumbs.push({ ...t, full: 'sent' });
    }, 'sync');
  }

  markPhotosSent(ids) {
    return this.#write(['thumbs'], async (use, out) => {
      for (const id of ids) {
        const t = await use('thumbs').get(id);
        if (t) out.thumbs.push({ ...t, full: 'sent' });
      }
    }, 'sync');
  }

  // Exchange with GitHub

  snapshot() {
    return this.db.tx(['rows', 'thumbs'], 'readonly', async (use) => {
      const [rows, thumbs] = await Promise.all([use('rows').all(), use('thumbs').all()]);
      return { rows, thumbs: thumbs.filter((t) => !t.thumbSent) };
    });
  }

  /**
   * Takes in files that changed on GitHub. Records untouched here follow GitHub. Records edited
   * here are joined with GitHub's version. A record GitHub lost but this device still has goes back.
   */
  applyRemote({ files, removed, remote, subscription }) {
    return this.#write(['rows', 'meta'], async (use, out) => {
      const current = new Map((await use('rows').all()).map((r) => [r.key, r]));
      const present = new Set();
      const paths = new Set(removed);
      for (const { path, records } of files) {
        paths.add(path);
        const type = typeOfFile(path);
        for (const rec of records) {
          const key = keyOf(type, rec.id);
          present.add(key);
          const row = current.get(key);
          if (!row?.dirty) {
            if (!row || !same(row.rec, rec)) out.rows.push({ key, type, rec, dirty: false, base: null });
            continue;
          }
          const joined = merge3(row.base, row.rec, rec);
          out.rows.push(same(joined, rec) ? { key, type, rec, dirty: false, base: null } : { key, type, rec: joined, dirty: true, base: rec });
        }
      }
      for (const row of current.values()) {
        if (!row.dirty && !present.has(row.key) && paths.has(fileOf(row.type, row.rec))) out.rows.push({ ...row, dirty: true, base: null });
      }
      out.meta.push({ key: 'remote', value: remote });
      if (subscription !== undefined) out.meta.push({ key: 'subscription', value: subscription });
    }, 'sync');
  }

  /** Only what was really sent counts as saved. An edit made while uploading stays waiting. */
  markSent({ rows, thumbs }, remote) {
    return this.#write(['rows', 'thumbs', 'meta'], async (use, out) => {
      for (const sent of rows) {
        if (!sent.dirty) continue;
        const now = await use('rows').get(sent.key);
        out.rows.push(same(now.rec, sent.rec) ? { ...now, dirty: false, base: null } : { ...now, dirty: true, base: sent.rec });
      }
      for (const { id } of thumbs) {
        const t = await use('thumbs').get(id);
        if (t) out.thumbs.push({ ...t, thumbSent: true });
      }
      out.meta.push({ key: 'remote', value: remote });
    }, 'sync');
  }

  /** For a different repository: everything on this device has to be sent to it again. */
  forgetRemote() {
    return this.#write(['rows', 'thumbs', 'meta'], async (use, out) => {
      for (const row of await use('rows').all()) out.rows.push({ ...row, dirty: true, base: null });
      for (const t of await use('thumbs').all()) out.thumbs.push({ ...t, thumbSent: false, full: t.full === 'remote' ? 'remote' : 'waiting' });
      out.meta.push({ key: 'remote', value: null }, { key: 'subscription', value: null });
    }, 'sync');
  }

  /** Takes everything off this device, unless something on it is not on GitHub yet. Says whether it did. */
  async leave() {
    const left = await this.db.tx(['rows', 'thumbs', 'fulls', 'meta'], 'readwrite', async (use) => {
      const [rows, thumbs, meta] = await Promise.all(['rows', 'thumbs', 'meta'].map((name) => use(name).all()));
      const photos = new Set(rows.filter((r) => r.type === 'photo' && !r.rec.deletedAt).map((r) => r.rec.id));
      if (rows.some((r) => r.dirty) || thumbs.some((t) => !t.thumbSent || (t.full === 'waiting' && photos.has(t.id)))) return false;
      for (const name of ['rows', 'thumbs', 'fulls', 'meta']) use(name).clear();
      for (const m of meta) if (m.key === 'lang' || m.key === 'theme') use('meta').put(m);
      return true;
    });
    if (left) { await this.reload(); this.onWrite?.(); }
    return left;
  }

  /** Empties the records on this device. Only the sample data uses it. */
  async clear() {
    await this.db.tx(['rows', 'thumbs', 'fulls'], 'readwrite', async (use) => { for (const name of ['rows', 'thumbs', 'fulls']) use(name).clear(); });
    await this.reload();
  }

  // Settings that belong to this device only

  setMeta(key, value) {
    return this.#write(['meta'], async (use, out) => { out.meta.push({ key, value }); }, 'meta');
  }

  readMeta(key) {
    return this.db.tx(['meta'], 'readonly', (use) => use('meta').get(key)).then((m) => m?.value);
  }

  async #write(stores, work, reason) {
    const out = { rows: [], thumbs: [], meta: [] };
    await this.db.tx(stores, 'readwrite', async (use) => {
      await work(use, out);
      for (const name of ['rows', 'thumbs', 'meta']) for (const value of out[name]) use(name).put(value);
    });
    for (const row of out.rows) this.rows.set(row.key, row);
    for (const t of out.thumbs) this.thumbs.set(t.id, t);
    for (const m of out.meta) this.meta.set(m.key, m.value);
    this.emit(reason);
    this.onWrite?.();
  }
}
