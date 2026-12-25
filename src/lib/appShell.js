// The worker that keeps the app's files on the phone (public/sw.js, #207). Registered for every
// person of a published build: until now only those who turned notifications on had it.
const UPDATE_GAP_MS = 60 * 60 * 1000;

export const appShellUrl = () => `${import.meta.env.BASE_URL}sw.js`;

export function registerAppShell() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  let askedAt = Date.now();
  const register = () => {
    navigator.serviceWorker.register(appShellUrl()).then((registration) => {
      // The app stays open for days as a Home Screen icon: the browser looks for a new worker
      // only when a page is opened, so the app asks when it comes back to the screen.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - askedAt < UPDATE_GAP_MS) return;
        askedAt = Date.now();
        registration.update().catch(() => {});
      });
    }).catch((error) => { console.warn('The app could not be kept for use without a connection:', error); });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
