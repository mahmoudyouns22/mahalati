// Addresses inside the app, like #/shop/abc/pay. Every screen and every sheet has one, so the
// phone's Back button always closes the thing on top instead of leaving the app.

let depth = history.state?.depth ?? 0;
let listener = () => {};
/** How far down each earlier screen was, so going back lands on the same shop in the list. */
const scrolled = new Map();
history.scrollRestoration = 'manual';

export const depthNow = () => depth;
export const scrollAt = (level) => scrolled.get(level) ?? 0;

export const path = () => location.hash.slice(1) || '/';

export function onRoute(fn) {
  listener = fn;
  addEventListener('popstate', (event) => {
    depth = event.state?.depth ?? 0;
    listener({ swiped: event.hasUAVisualTransition });
  });
}

export function go(to) {
  if (to === path()) return;
  scrolled.set(depth, scrollY);
  scrolled.delete(depth + 1);
  history.pushState({ depth: ++depth }, '', `#${to}`);
  listener({});
}

export function replace(to) {
  history.replaceState({ depth }, '', `#${to}`);
  listener({});
}

/** Back to where the person came from, or to `home` if this screen was opened directly. */
export function back(home = '/') {
  if (depth > 0) history.back();
  else replace(home);
}

addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href^="#/"]');
  if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  go(link.getAttribute('href').slice(1));
});
