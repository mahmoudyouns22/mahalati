// How records are written to GitHub, and how two devices' changes to one record are joined.

// A `place` is somewhere the owner is the tenant: the shop and its rent in one record, in a file of its
// own. A version of the app from before it existed does not read that file, and leaves it as it is.
const FILE_TYPES = { shops: 'shop', tenants: 'tenancy', payments: 'payment', photos: 'photo', settings: 'setting', places: 'place' };

/** Payments get one file per year they were entered, so saving one never re-sends old years. */
export function fileOf(type, rec) {
  if (type === 'payment') return `data/payments-${new Date(rec.createdAt).getUTCFullYear()}.json`;
  const name = Object.keys(FILE_TYPES).find((k) => FILE_TYPES[k] === type);
  return `data/${name}.json`;
}

/** Grows with every new kind of file. A device that updates the app then looks again for files it could not read before. */
export const KINDS = Object.keys(FILE_TYPES).length;

export const typeOfFile = (path) => FILE_TYPES[path.match(/^data\/([a-z]+)(?:-\d{4})?\.json$/)?.[1]] ?? null;

/** JSON with sorted keys, so the same record always gives the same text on every device. */
export function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const parts = Object.keys(value).filter((k) => value[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const same = (a, b) => stable(a) === stable(b);

/** One record per line: GitHub then shows exactly which record each save changed. */
export function serialize(records) {
  const lines = [...records].sort((a, b) => (a.id < b.id ? -1 : 1)).map(stable);
  return lines.length ? `[\n${lines.join(',\n')}\n]\n` : '[]\n';
}

export class DamagedFile extends Error {
  constructor(path) { super(`Damaged file: ${path}`); this.kind = 'damaged'; this.path = path; }
}

/** Refuses a file it cannot fully read. Treating it as empty would wipe the records on this device. */
export function parse(path, text) {
  let records;
  try { records = JSON.parse(text); } catch { throw new DamagedFile(path); }
  if (!Array.isArray(records) || records.some((r) => !r || typeof r.id !== 'string' || !r.id)) throw new DamagedFile(path);
  return records;
}

/**
 * Joins two versions of one record that both grew from `base`. Each field keeps whichever side
 * changed it. Only when both changed the same field does the later edit win.
 */
export function merge3(base, mine, theirs) {
  const mineIsLater = (mine.updatedAt ?? 0) >= (theirs.updatedAt ?? 0);
  const out = {};
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const was = base?.[key], a = mine[key], b = theirs[key];
    if (same(a, b)) out[key] = a;
    else if (base && same(a, was)) out[key] = b;
    else if (base && same(b, was)) out[key] = a;
    else out[key] = mineIsLater ? a : b;
  }
  out.updatedAt = Math.max(mine.updatedAt ?? 0, theirs.updatedAt ?? 0);
  return out;
}

/** The name Git gives this text. Comparing names tells us what changed without downloading it. */
export async function blobSha(text) {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newId() {
  const random = crypto.getRandomValues(new Uint8Array(8));
  return Date.now().toString(36) + Array.from(random, (b) => (b % 36).toString(36)).join('');
}
