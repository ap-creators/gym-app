// Sound signals of the rest timer (#148), synthesized with Web Audio: no audio files to load or cache.
// A phone plays nothing until the page has been touched, so the screen primes the output on a tap
// and the signals themselves need no gesture.

// Each signal is a list of tones: start offset and length in seconds, pitch in Hz.
// «ending» is one tone at 0:15, «finished» three rising ones at 0:00: told apart without looking.
// Pitched at 1.7–2.7 kHz and never shorter than 0.2 s (#159): music in the headphones carries far less
// energy up there than around 900 Hz, where the first version sat, and a shorter tone is easy to miss.
export const REST_SIGNALS = {
  ending: [{ at: 0, length: 0.32, frequency: 1760 }],
  finished: [
    { at: 0, length: 0.2, frequency: 1760 },
    { at: 0.26, length: 0.2, frequency: 2093 },
    { at: 0.52, length: 0.46, frequency: 2637 },
  ],
};

// A tone is its pitch plus a quieter octave above it: a bare sine blends into music like one more note.
// Together they peak at 0.8 of full scale: as loud as the output allows without clipping.
export const REST_TONE_PARTIALS = [
  { harmonic: 1, level: 0.72 },
  { harmonic: 2, level: 0.18 },
];

const ATTACK_SECONDS = 0.01;
const RELEASE_SECONDS = 0.06;
const START_DELAY_SECONDS = 0.02;
const RESUME_WAIT_MS = 1000;
const CLOCK_CHECK_MS = 250;

let context = null;
// What the tones of the current stay on screen play through; cut off when the page is hidden.
let output = null;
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

// Call on every visibilitychange with document.visibilityState (#159). An iPhone that takes the output
// from a page in the background can hand it back silent while it still reports «running» (WebKit bugs
// 276687 and 291892). An output the page itself suspends on the way out and resumes on the way back
// does not get into that state. Typical with music: a look into the player between two sets.
export function syncRestSoundToPage(visibilityState) {
  if (!context) return;
  try {
    if (visibilityState === 'hidden') {
      // A tone caught halfway would otherwise finish when the page is back, out of nowhere.
      output?.disconnect();
      output = null;
    }
    const audio = context;
    const changed = visibilityState === 'hidden' ? audio.suspend() : audio.resume();
    if (changed?.then) changed.then(() => { if (visibilityState !== 'hidden') reviveStalledOutput(audio); }).catch(() => {});
  } catch {}
}

// After a visit to another app (the player, a VPN) an iPhone can also return an output that says «running»
// while its clock stands still: nothing sounds (WebKit bug 276016, #186). Suspending and resuming it starts
// the clock again, and tones already scheduled on it then play.
function reviveStalledOutput(audio) {
  const clock = audio.currentTime;
  setTimeout(() => {
    if (audio.state !== 'running' || audio.currentTime !== clock) return;
    try { audio.suspend().then(() => { if (globalThis.document?.visibilityState !== 'hidden') return audio.resume(); }).catch(() => {}); } catch {}
  }, CLOCK_CHECK_MS);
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
    if (!output) {
      output = audio.createGain();
      output.connect(audio.destination);
    }
    const startAt = audio.currentTime + START_DELAY_SECONDS;
    for (const tone of tones) {
      const envelope = audio.createGain();
      const from = startAt + tone.at;
      const to = from + tone.length;
      // A short fade in and out: a tone cut at full level clicks.
      envelope.gain.setValueAtTime(0.0001, from);
      envelope.gain.exponentialRampToValueAtTime(1, from + ATTACK_SECONDS);
      envelope.gain.setValueAtTime(1, Math.max(from + ATTACK_SECONDS, to - RELEASE_SECONDS));
      envelope.gain.exponentialRampToValueAtTime(0.0001, to);
      envelope.connect(output);
      for (const partial of REST_TONE_PARTIALS) {
        const oscillator = audio.createOscillator();
        const level = audio.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = tone.frequency * partial.harmonic;
        level.gain.value = partial.level;
        oscillator.connect(level);
        level.connect(envelope);
        oscillator.start(from);
        oscillator.stop(to + 0.02);
      }
    }
    reviveStalledOutput(audio);
    return true;
  } catch { return false; }
}
