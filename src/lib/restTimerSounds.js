// Sound signals of the rest timer (#148), synthesized with Web Audio: no audio files to load or cache.
// A phone plays nothing until the page has been touched, so the screen primes the output on a tap
// and the signals themselves need no gesture.

// Each signal is a list of tones: start offset and length in seconds, pitch in Hz.
// «ending» is one short tone at 0:15, «finished» three rising ones at 0:00: told apart without looking.
export const REST_SIGNALS = {
  ending: [{ at: 0, length: 0.16, frequency: 880 }],
  finished: [
    { at: 0, length: 0.14, frequency: 880 },
    { at: 0.2, length: 0.14, frequency: 1047 },
    { at: 0.4, length: 0.32, frequency: 1319 },
  ],
};

const PEAK_GAIN = 0.5;
const ATTACK_SECONDS = 0.01;
const RELEASE_SECONDS = 0.06;
const START_DELAY_SECONDS = 0.02;
const RESUME_WAIT_MS = 1000;

let context = null;
const playedKeys = new Map();

function audioContext() {
  if (context) return context;
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContextClass) return null;
  try { context = new AudioContextClass(); } catch { context = null; }
  return context;
}

// Call from a tap or key handler. Opens the output once and reopens it after the phone
// suspended it (a call, the app in the background); later calls cost nothing.
export function primeRestSound() {
  const audio = audioContext();
  if (!audio || audio.state === 'running') return;
  try {
    const resumed = audio.resume();
    if (resumed?.catch) resumed.catch(() => {});
    // Older iOS opens the output only after something has actually been played inside the gesture.
    const silence = audio.createBufferSource();
    silence.buffer = audio.createBuffer(1, 1, 22050);
    silence.connect(audio.destination);
    silence.start(0);
  } catch {}
}

// The same moment of the same rest sounds once, even if the countdown is mounted again while it lasts.
export function playRestSignal(kind, key) {
  const tones = REST_SIGNALS[kind];
  if (!tones) return false;
  if (key !== undefined) {
    if (playedKeys.get(kind) === key) return false;
    playedKeys.set(kind, key);
  }
  // No output opened by a tap yet: creating one here would only log an autoplay warning.
  if (!context) return false;
  if (context.state === 'running') return scheduleTones(context, tones);
  try {
    // The phone suspended the output since the last tap. Where the browser lets the page reopen it,
    // the signal still sounds; one reopened only by a later tap would come out of nowhere, so it is dropped.
    const askedAt = Date.now();
    const resumed = context.resume();
    if (resumed?.then) resumed.then(() => { if (Date.now() - askedAt <= RESUME_WAIT_MS) scheduleTones(context, tones); }).catch(() => {});
  } catch {}
  return false;
}

function scheduleTones(audio, tones) {
  try {
    const startAt = audio.currentTime + START_DELAY_SECONDS;
    for (const tone of tones) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const from = startAt + tone.at;
      const to = from + tone.length;
      oscillator.type = 'sine';
      oscillator.frequency.value = tone.frequency;
      // A short fade in and out: a tone cut at full level clicks.
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(PEAK_GAIN, from + ATTACK_SECONDS);
      gain.gain.setValueAtTime(PEAK_GAIN, Math.max(from + ATTACK_SECONDS, to - RELEASE_SECONDS));
      gain.gain.exponentialRampToValueAtTime(0.0001, to);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(from);
      oscillator.stop(to + 0.02);
    }
    return true;
  } catch { return false; }
}
