// A thin promise layer over IndexedDB, the storage that stays on the device.

const request = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export class Db {
  static open(name) {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('rows', { keyPath: 'key' });
      req.result.createObjectStore('thumbs', { keyPath: 'id' });
      req.result.createObjectStore('fulls', { keyPath: 'id' });
      req.result.createObjectStore('meta', { keyPath: 'key' });
    };
    return request(req).then((raw) => new Db(raw));
  }

  constructor(raw) {
    this.raw = raw;
    // Lets a newer version of the app in another window upgrade instead of hanging.
    raw.onversionchange = () => raw.close();
  }

  /**
   * Runs `work` as one all-or-nothing step and resolves only once it is safely on disk.
   * `work` may await the store calls it is given and nothing else.
   */
  tx(stores, mode, work) {
    return new Promise((resolve, reject) => {
      const t = this.raw.transaction(stores, mode, { durability: 'strict' });
      let result, failure;
      t.oncomplete = () => resolve(result);
      t.onabort = () => reject(failure ?? t.error ?? new Error('The browser cancelled the save'));
      const use = (name) => {
        const s = t.objectStore(name);
        return {
          get: (key) => request(s.get(key)),
          all: () => request(s.getAll()),
          put: (value) => { s.put(value); },
          delete: (key) => { s.delete(key); },
          clear: () => { s.clear(); },
        };
      };
      Promise.resolve(work(use)).then((r) => { result = r; }, (e) => {
        failure = e;
        try { t.abort(); } catch { reject(e); }
      });
    });
  }
}
