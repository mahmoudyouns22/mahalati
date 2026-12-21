// A pretend GitHub for tests. It answers the same calls as the real one, with the same status
// codes, so saving can be tested without touching anybody's account.

import { createHash } from 'node:crypto';

const hash = (kind, body) => createHash('sha1').update(`${kind} ${body.length}\0`).update(body).digest('hex');
const reply = (status, body, headers = {}) => new Response(
  body instanceof Uint8Array ? body : JSON.stringify(body),
  { status, headers: { 'content-type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json', ...headers } },
);

export class MockGitHub {
  constructor() {
    this.objects = new Map();
    this.repos = new Map();
    this.tokens = new Map([['good-key', { write: true }], ['read-key', { write: false }]]);
    this.log = [];
    this.fetch = (url, options) => this.handle(url, options);
    /** Tests set this to interfere: return a Response or throw to replace the real answer. */
    this.before = null;
  }

  createRepo(name, { private: isPrivate = true, empty = false } = {}) {
    const repo = { id: this.repos.size + 1, private: isPrivate, head: null };
    this.repos.set(name, repo);
    if (!empty) repo.head = this.commit(this.tree({ 'README.md': this.blob('hello') }), [], 'first');
    return repo;
  }

  put(kind, value, body) {
    const sha = hash(kind, Buffer.from(body));
    this.objects.set(sha, { kind, value });
    return sha;
  }
  blob(content) { const b = Buffer.from(content); return this.put('blob', b, b); }
  commit(tree, parents, message) {
    const date = new Date(Date.UTC(2026, 11, 19, 12, 0, this.objects.size)).toISOString();
    return this.put('commit', { tree, parents, message, date }, JSON.stringify({ tree, parents, message, date }));
  }
  /** files: { 'a/b.txt': blobSha } */
  tree(files) {
    const entries = new Map();
    const folders = new Map();
    for (const [path, sha] of Object.entries(files)) {
      const [first, ...rest] = path.split('/');
      if (!rest.length) entries.set(first, { path: first, mode: '100644', type: 'blob', sha });
      else folders.set(first, { ...folders.get(first), [rest.join('/')]: sha });
    }
    for (const [name, inside] of folders) entries.set(name, { path: name, mode: '040000', type: 'tree', sha: this.tree(inside) });
    const list = [...entries.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
    return this.put('tree', list, JSON.stringify(list));
  }
  flat(treeSha, prefix = '') {
    const out = {};
    for (const e of this.objects.get(treeSha).value) {
      if (e.type === 'tree') Object.assign(out, this.flat(e.sha, `${prefix}${e.path}/`));
      else out[prefix + e.path] = e.sha;
    }
    return out;
  }
  /** Current files of a repository, as text. */
  files(name) {
    const { tree } = this.objects.get(this.repos.get(name).head).value;
    return Object.fromEntries(Object.entries(this.flat(tree)).map(([p, sha]) => [p, this.objects.get(sha).value.toString()]));
  }
  /** Someone else saving straight to the repository. A null removes the file. */
  write(name, changes) {
    const repo = this.repos.get(name);
    const files = this.flat(this.objects.get(repo.head).value.tree);
    for (const [path, text] of Object.entries(changes)) { if (text === null) delete files[path]; else files[path] = this.blob(text); }
    repo.head = this.commit(this.tree(files), [repo.head], 'by hand');
  }
  isAncestor(old, sha) {
    for (const queue = [sha]; queue.length;) {
      const at = queue.pop();
      if (at === old) return true;
      queue.push(...this.objects.get(at).value.parents);
    }
    return false;
  }

  async handle(url, options = {}) {
    const { pathname, searchParams } = new URL(url);
    const method = options.method ?? 'GET';
    const [, , owner, repoName, ...rest] = pathname.split('/');
    const path = `/${rest.join('/')}`.replace(/\/$/, '');
    const body = options.body ? JSON.parse(options.body) : null;
    this.log.push(`${method} ${path}`);
    const interfered = await this.before?.({ method, path, body });
    if (interfered) return interfered;

    const headers = new Headers(options.headers);
    const raw = headers.get('accept')?.includes('raw');
    const token = this.tokens.get(headers.get('authorization')?.replace('Bearer ', ''));
    if (!token) return reply(401, { message: 'Bad credentials' });
    const repo = this.repos.get(`${owner}/${repoName}`);
    if (!repo) return reply(404, { message: 'Not Found' });
    if (method !== 'GET' && !token.write) return reply(403, { message: 'Resource not accessible by personal access token' });
    const get = (sha, kind) => (this.objects.get(sha)?.kind === kind ? this.objects.get(sha).value : null);

    if (!path) return reply(200, { id: repo.id, private: repo.private, default_branch: 'main' });
    if (!repo.head && !(method === 'PUT' && path.startsWith('/contents/'))) return reply(409, { message: 'Git Repository is empty.' });

    if (method === 'GET') {
      if (path === '/git/ref/heads/main') return reply(200, { object: { sha: repo.head, type: 'commit' } });
      if (path.startsWith('/git/commits/')) {
        const c = get(path.split('/')[3], 'commit');
        return c ? reply(200, { tree: { sha: c.tree }, message: c.message }) : reply(404, { message: 'Not Found' });
      }
      if (path.startsWith('/git/trees/')) {
        const t = get(path.split('/')[3], 'tree');
        return t ? reply(200, { tree: t, truncated: false }) : reply(404, { message: 'Not Found' });
      }
      if (path.startsWith('/git/blobs/')) {
        const b = get(path.split('/')[3], 'blob');
        return b ? reply(200, new Uint8Array(b)) : reply(404, { message: 'Not Found' });
      }
      if (path.startsWith('/contents/')) {
        const ref = searchParams.get('ref');
        const at = !ref || ref === 'main' ? repo.head : ref;
        const sha = this.flat(get(at, 'commit').tree)[decodeURIComponent(path.slice(10))];
        if (!sha) return reply(404, { message: 'Not Found' });
        const b = get(sha, 'blob');
        return raw ? reply(200, new Uint8Array(b)) : reply(200, { sha, content: b.toString('base64'), encoding: 'base64' });
      }
      if (path === '/commits') {
        const out = [];
        const size = Number(searchParams.get('per_page') ?? 30), end = size * Number(searchParams.get('page') ?? 1);
        for (let sha = repo.head; sha && out.length < end; [sha] = this.objects.get(sha).value.parents) {
          const c = this.objects.get(sha).value;
          const before = c.parents[0] && this.objects.get(c.parents[0]).value.tree;
          const folder = (t) => t && this.objects.get(t).value.find((e) => e.path === searchParams.get('path'))?.sha;
          if (!searchParams.get('path') || folder(c.tree) !== folder(before)) out.push({ sha, commit: { message: c.message, committer: { date: c.date } } });
        }
        return reply(200, out.slice(end - size));
      }
    }
    if (method === 'POST' && path === '/git/blobs') return reply(201, { sha: this.blob(Buffer.from(body.content, body.encoding)) });
    if (method === 'POST' && path === '/git/trees') {
      const files = this.flat(body.base_tree);
      for (const e of body.tree) {
        if (e.sha && !get(e.sha, 'blob')) return reply(422, { message: 'tree.sha is not a valid blob' });
        files[e.path] = e.sha ?? this.blob(e.content);
      }
      return reply(201, { sha: this.tree(files) });
    }
    if (method === 'POST' && path === '/git/commits') return reply(201, { sha: this.commit(body.tree, body.parents, body.message) });
    if (method === 'PATCH' && path === '/git/refs/heads/main') {
      if (!body.force && !this.isAncestor(repo.head, body.sha)) return reply(422, { message: 'Update is not a fast forward' });
      repo.head = body.sha;
      return reply(200, { object: { sha: body.sha } });
    }
    if (method === 'PUT' && path.startsWith('/contents/')) {
      const file = decodeURIComponent(path.slice(10));
      const files = repo.head ? this.flat(this.objects.get(repo.head).value.tree) : {};
      if (files[file] && files[file] !== body.sha) return reply(409, { message: `${file} does not match ${body.sha}` });
      const sha = this.blob(Buffer.from(body.content, 'base64'));
      repo.head = this.commit(this.tree({ ...files, [file]: sha }), repo.head ? [repo.head] : [], body.message);
      return reply(repo.head ? 200 : 201, { commit: { sha: repo.head }, content: { sha } });
    }
    return reply(404, { message: `Not Found: ${method} ${path}` });
  }
}
