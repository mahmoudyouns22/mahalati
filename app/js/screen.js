// Keeps every form inside the part of the screen a person can see. An iPhone lays its keyboard over the
// page without telling it, so the end of a form, with its save button, would stay underneath.

export function watchKeyboard() {
  const seen = window.visualViewport;
  if (!seen) return;
  const root = document.documentElement;
  let width = 0, tallest = 0;
  const fit = () => {
    if (seen.scale > 1.01) return; // zoomed in with two fingers: the page itself has not changed
    if (seen.width !== width) { width = seen.width; tallest = 0; } // the phone was turned
    tallest = Math.max(tallest, innerHeight, seen.height);
    root.style.setProperty('--seen', `${seen.height}px`);
    // Some iPhones keep a few pixels of offset after the keyboard has gone. Only what really fits counts.
    const free = Math.max(innerHeight, root.clientHeight) - seen.height;
    root.style.setProperty('--seen-top', `${Math.max(0, Math.min(seen.offsetTop, free))}px`);
    const field = document.activeElement;
    const typing = tallest - seen.height > 140 && Boolean(field?.matches('input, textarea'));
    if (typing === (root.dataset.keyboard === '')) return;
    if (typing) root.dataset.keyboard = ''; else delete root.dataset.keyboard;
    if (typing && field.closest('dialog')) requestAnimationFrame(() => field.scrollIntoView({ block: 'center', behavior: 'instant' }));
  };
  seen.addEventListener('resize', fit);
  seen.addEventListener('scroll', fit);
  fit();
}
