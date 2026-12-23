// The few GitHub calls the app needs. No API version is pinned on purpose: these are GitHub's
// oldest, most stable calls, and a pinned version stops working the day GitHub retires it.

import { API } from './config.js';

/** kind: offline, auth, forbidden, missing, limit, conflict, server, public, other */
export class GitHubError extends Error {
  constructor(kind, status = 0, detail = '') {
    super(detail || kind);
    this.kind = kind;
    this.status = status;
  }
}

function kindOf(res, message) {
  if (res.status === 401) return 'auth';
  if (res.status === 429 || (res.status === 403 && (res.headers.get('retry-after') || res.headers.get('x-ratelimit-remaining') === '0' || /rate limit|abuse/i.test(message)))) return 'limit';
  if (res.status === 403) return 'forbidden';
  if (res.status === 404) return 'missing';
  if (res.status === 409 || res.status === 422) return 'conflict';
  return res.status >= 500 ? 'server' : 'other';
}

export function toBase64(bytes) {
  const view = new Uint8Array(bytes);
  let text = '';
  for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text);
}

export const PER_PAGE = 40;

const README = `# بيانات تطبيق محلاتي

هذا المخزن ينكتب من التطبيق وحده. لا تمسحه، ولا تخليه عام، ولا تعدل ملفاته بيدك.

Data for the Mahalati app, written by the app. Keep this repository private.
`;

/** Gives up on an answer that never comes. Phones from before 2022 cannot make this signal by themselves. */
export function timeLimit(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}

export class GitHub {
  constructor({ token, owner, repo, branch = 'main' }, fetcher = (...args) => fetch(...args)) {
    Object.assign(this, { token, owner, repo, branch, fetcher });
  }

  async call(method, path, { body, raw = false } = {}) {
    let res;
    try {
      res = await this.fetcher(`${API}/repos/${this.owner}/${this.repo}${path}`, {
        method,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: timeLimit(body?.encoding === 'base64' ? 180000 : 45000),
      });
      if (res.ok) return raw ? await res.arrayBuffer() : await res.json();
    } catch (error) {
      throw new GitHubError('offline', 0, error.message);
    }
    const message = (await res.json().catch(() => null))?.message ?? '';
    throw new GitHubError(kindOf(res, message), res.status, message);
  }

  async text(path) { return new TextDecoder().decode(await this.call('GET', path, { raw: true })); }

  /** Checks the key before trusting it: right repository, private, and allowed to write. */
  async check() {
    const info = await this.call('GET', '');
    if (!info.private) throw new GitHubError('public');
    this.branch = info.default_branch || 'main';
    await this.head();
    await this.createBlob(new Uint8Array());
    return { repoId: info.id, branch: this.branch };
  }

  /** The latest save. An empty repository gets its first file here. */
  async head() {
    try {
      return (await this.call('GET', `/git/ref/heads/${this.branch}`)).object.sha;
    } catch (error) {
      if (error.status !== 409) throw error;
      const made = await this.call('PUT', '/contents/README.md', {
        body: { message: 'محلاتي', content: toBase64(new TextEncoder().encode(README)) },
      });
      return made.commit.sha;
    }
  }

  async treeOf(commit) { return (await this.call('GET', `/git/commits/${commit}`)).tree.sha; }
  async list(tree) { return (await this.call('GET', `/git/trees/${tree}`)).tree; }
  blobText(sha) { return this.text(`/git/blobs/${sha}`); }
  fileText(path, ref) { return this.text(`/contents/${path}?ref=${ref ?? this.branch}`); }
  fileBytes(path) { return this.call('GET', `/contents/${path}?ref=${this.branch}`, { raw: true }); }

  async createBlob(bytes) {
    return (await this.call('POST', '/git/blobs', { body: { content: toBase64(bytes), encoding: 'base64' } })).sha;
  }

  async createTree(base, files) {
    const tree = files.map((f) => ({ mode: '100644', type: 'blob', ...f }));
    return (await this.call('POST', '/git/trees', { body: { base_tree: base, tree } })).sha;
  }

  async createCommit(message, tree, parent) {
    return (await this.call('POST', '/git/commits', { body: { message, tree, parents: [parent] } })).sha;
  }

  /** False means another device saved first, so its changes have to be read before trying again. */
  async moveBranch(commit) {
    try {
      await this.call('PATCH', `/git/refs/heads/${this.branch}`, { body: { sha: commit, force: false } });
      return true;
    } catch (error) {
      if (error.kind === 'conflict') return false;
      throw error;
    }
  }

  /** The saves, newest first, PER_PAGE at a time. */
  async history(page = 1) {
    const commits = await this.call('GET', `/commits?sha=${this.branch}&path=data&per_page=${PER_PAGE}&page=${page}`);
    return commits.map(({ sha, commit }) => ({ sha, date: commit.committer.date, message: commit.message }));
  }
}
