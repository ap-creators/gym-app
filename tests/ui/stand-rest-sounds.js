// The stand's replacement for src/lib/restTimerSounds.js. A stand is opened on the developer's
// computer, often by several sessions at once, and every rest timer there would beep on its speakers.
// So a stand is silent unless its address has &sound=1, and what the screen asked to play is kept
// in window.__restSignals for checks that need no ears.
import * as real from '../../src/lib/restTimerSounds.js';

const audible = new URLSearchParams(window.location.search).get('sound') === '1';
const lastKeys = new Map();

export const REST_SIGNALS = real.REST_SIGNALS;

export function primeRestSound() {
  if (audible) real.primeRestSound();
}

export function syncRestSoundToPage(visibilityState) {
  if (audible) real.syncRestSoundToPage(visibilityState);
}

export function playRestSignal(kind, key) {
  // The same rule as the real player: one moment of one rest is one signal.
  const repeated = key !== undefined && lastKeys.get(kind) === key;
  if (!repeated) {
    lastKeys.set(kind, key);
    (window.__restSignals ??= []).push({ kind, key, at: Date.now(), display: document.querySelector('.rest-countdown strong')?.textContent ?? null });
  }
  return audible ? real.playRestSignal(kind, key) : false;
}
