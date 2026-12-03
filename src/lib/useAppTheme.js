import { useEffect, useState } from 'react';

// The theme the app shows right now: 'light' or 'dark', as lib/appearance.js put it on <html data-theme>.
// For what CSS cannot switch by itself, such as a picture drawn separately for each theme.
function currentTheme() {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function useAppTheme() {
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    setTheme(currentTheme());
    if (typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver(() => setTheme(currentTheme()));
    observer.observe(document.documentElement, { attributes:true, attributeFilter:['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
