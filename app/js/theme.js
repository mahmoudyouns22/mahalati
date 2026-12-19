// Day by day, night by night, unless the person picked one.

export function applyTheme(choice = 'auto', now = new Date()) {
  const hour = now.getHours();
  const night = choice === 'night' || (choice !== 'day' && (hour >= 18 || hour < 6));
  const root = document.documentElement;
  if (root.dataset.theme === (night ? 'night' : 'day')) return;
  root.dataset.theme = night ? 'night' : 'day';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#0a1530' : '#8ec5ee');
}
