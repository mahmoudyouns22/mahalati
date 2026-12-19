// The only settings that depend on where the app is hosted.
// The test server swaps this file for one that points at a pretend GitHub.

export const API = 'https://api.github.com';

/**
 * Hosted at https://OWNER.github.io/APP/, the data lives in OWNER's private repository "APP-data".
 * Anyone who hosts a copy under another account gets the right default without touching the code.
 */
export function defaultRepo(url = globalThis.location) {
  const owner = url?.hostname?.endsWith('.github.io') ? url.hostname.split('.')[0] : '';
  const app = url?.pathname?.split('/')[1] || 'mahalati';
  return { owner, repo: `${/^[\w.-]+$/.test(app) && !app.includes('.') ? app : 'mahalati'}-data` };
}
