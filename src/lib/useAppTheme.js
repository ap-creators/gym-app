import { useSyncExternalStore } from 'react';

// The theme the app shows right now: 'light' or 'dark', as lib/appearance.js put it on <html data-theme>.
// For what CSS cannot switch by itself, such as a picture drawn separately for each theme.
function currentTheme() {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function watchTheme(onChange) {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes:true, attributeFilter:['data-theme'] });
  return () => observer.disconnect();
}

export function useAppTheme() {
  return useSyncExternalStore(watchTheme, currentTheme, () => 'light');
}
