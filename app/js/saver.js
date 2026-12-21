// Decides when to exchange with GitHub and keeps the save button honest about where things stand.

import { GitHub } from './github.js';
import { syncOnce } from './sync.js';

const QUIET = 8000;
const REFRESH = 60000;

export class Saver {
  constructor(store) {
    this.store = store;
    this.busy = null;
    this.error = null;
    this.progress = null;
    this.listeners = new Set();
    this.timer = 0;
    this.lastTry = 0;
  }

  get link() { return this.store.meta.get('github') ?? null; }
  get client() { return this.link && new GitHub(this.link); }

  /** saving, offline, problem, waiting or saved. */
  get state() {
    if (this.busy) return 'saving';
    if (this.error) return this.error.kind === 'offline' ? 'offline' : 'problem';
    if (this.store.pending) return navigator.onLine ? 'waiting' : 'offline';
    return 'saved';
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  #tell() { for (const fn of this.listeners) fn(); }

  start() {
    this.store.subscribe((reason) => { if (reason === 'edit') this.soon(); });
    addEventListener('online', () => this.save());
    addEventListener('offline', () => this.#tell());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { if (this.timer) this.save(); }
      else if (Date.now() - this.lastTry > REFRESH) this.save();
    });
    this.save();
  }

  /** Waits for a short pause in typing, so several quick changes become one save. */
  soon() {
    clearTimeout(this.timer);
    this.timer = this.store.meta.get('autosave') === false ? 0 : setTimeout(() => this.save(), QUIET);
  }

  save() {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.link || this.busy) return this.busy ?? Promise.resolve(false);
    this.lastTry = Date.now();
    this.busy = this.#run().finally(() => {
      this.busy = null;
      this.progress = null;
      this.#tell();
    });
    this.#tell();
    return this.busy;
  }

  /** One window at a time. The others pick up the result from the shared storage. */
  #alone(work) { return navigator.locks ? navigator.locks.request('mahalati-save', work) : work(); }

  async #run() {
    const once = async () => {
      if (!(await this.store.readMeta('github'))) return false; // another window has just taken the app off this device
      await syncOnce(this.store, this.client, {
        device: this.store.meta.get('device') ?? 'device',
        onProgress: (p) => { this.progress = p; this.#tell(); },
      });
      this.error = null;
      await this.store.setMeta('savedAt', Date.now());
      return true;
    };
    try {
      return await this.#alone(once);
    } catch (error) {
      if (!error.kind) console.error(error);
      this.error = error.kind ? error : Object.assign(error, { kind: 'other' });
      return false;
    }
  }

  async connect(link) {
    const gh = new GitHub(link);
    const { repoId, branch } = await gh.check();
    const before = this.link;
    if (before?.repoId !== repoId && (await this.store.readMeta('remote'))) await this.store.forgetRemote();
    await this.store.setMeta('github', { ...link, branch, repoId });
    this.error = null;
    return this.save();
  }

  /** Takes the app off this device: what is waiting is sent first, and nothing goes while anything still waits. */
  async leave() {
    if (!(await this.save())) return false;
    const left = await this.#alone(() => this.store.leave());
    this.#tell();
    return left;
  }
}
