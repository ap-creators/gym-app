import { useSyncExternalStore } from 'react';

// Whether the server answers from this phone right now (#207). Every request to it reports here:
// one lost to the network says «no», any answer says «yes». While it is «no» the app shows what
// it kept from before (offlineReads.js) and looks again by itself, so nobody has to press «Повторить».
//
// `stale` is the second reason to show kept data: the person was let in by the session stored on
// the phone, and the server has not confirmed it yet (App.jsx).
const LOOK_AGAIN_MS = 15_000;
// One request can be lost on a connection that is otherwise fine: the first look comes soon.
const FIRST_LOOK_MS = 2_000;

export function createConnection({
  online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  visible = () => (typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'),
  lookAgainMs = LOOK_AGAIN_MS,
  firstLookMs = FIRST_LOOK_MS,
  setTimer = (work, ms) => setTimeout(work, ms),
  clearTimer = (timer) => clearTimeout(timer),
} = {}) {
  let reachable = online();
  let stale = false;
  let probe = null;
  let looking = null;
  let timer = null;
  const listeners = new Set();
  const offline = () => !reachable || stale;

  function changed(work) {
    const before = `${reachable}:${stale}`;
    work();
    if (before === `${reachable}:${stale}`) return;
    for (const listener of [...listeners]) listener();
  }

  function schedule(delay = lookAgainMs) {
    clearTimer(timer);
    timer = !reachable && probe ? setTimer(() => { timer = null; void look(); }, delay) : null;
  }

  // Asks the server once. Several callers share one question.
  function look() {
    if (!probe || reachable) return Promise.resolve(reachable);
    if (!visible()) { schedule(); return Promise.resolve(false); }
    looking ??= Promise.resolve().then(probe).catch(() => false).then((answered) => {
      looking = null;
      if (answered) changed(() => { reachable = true; });
      schedule();
      return reachable;
    });
    return looking;
  }

  return {
    get reachable() { return reachable; },
    get stale() { return stale; },
    get offline() { return offline(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    // How the server is asked whether it is there: resolves to true or false.
    setProbe(work) { probe = work; schedule(); },
    lost() {
      const wasReachable = reachable;
      changed(() => { reachable = false; });
      if (wasReachable) schedule(firstLookMs);
    },
    answered() { changed(() => { reachable = true; }); schedule(); },
    setStale(value) { changed(() => { stale = Boolean(value); }); },
    look,
  };
}

export const connection = createConnection();

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => connection.lost());
  // «online» only says the phone has a network again, not that the server answers through it.
  window.addEventListener('online', () => { void connection.look(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void connection.look(); });
}

const subscribe = (listener) => connection.subscribe(listener);

// True while the screen shows what was kept on the phone instead of what the server says now.
export function useOffline() {
  return useSyncExternalStore(subscribe, () => connection.offline, () => false);
}

// True while the server does not answer, whatever the session is.
export function useUnreachable() {
  return useSyncExternalStore(subscribe, () => !connection.reachable, () => false);
}
