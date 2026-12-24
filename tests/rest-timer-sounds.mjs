import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRestTimer, extendRestTimer, shortenRestTimer, shouldAlertRestEnding } from '../src/lib/workoutTimers.js';
import { workoutPart } from './workout-screen-source.mjs';

// Issue #148: a sound when 15 seconds of the rest are left and another when it ends.
// Issue #159: the signals have to be heard through music in the headphones.

// A stand-in for Web Audio that records what was scheduled and where each node leads.
const contexts = [];
class FakeAudioContext {
  constructor() { this.state = 'suspended'; this.clock = 10; this.stalled = false; this.destination = { name: 'speakers' }; this.oscillators = []; this.buffers = 0; this.resumes = 0; this.suspends = 0; contexts.push(this); }
  resume() { this.resumes += 1; if (this.refuseResume) return Promise.reject(new Error('needs a tap')); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.suspends += 1; this.state = 'suspended'; this.stalled = false; return Promise.resolve(); }
  // The clock of a healthy output moves on; the one of a stalled output stands still.
  get currentTime() { if (this.state === 'running' && !this.stalled) this.clock += 0.001; return this.clock; }
  createBuffer() { return {}; }
  createBufferSource() { const audio = this; return { connect() {}, start() { audio.buffers += 1; } }; }
  createGain() {
    const node = { peak: 0, gain: { value: 1, setValueAtTime(value) { node.peak = Math.max(node.peak, value); }, exponentialRampToValueAtTime(value) { node.peak = Math.max(node.peak, value); } }, connect(target) { node.target = target; }, disconnect() { node.target = null; } };
    return node;
  }
  createOscillator() {
    const oscillator = { frequency: { value: 0 }, connect(target) { oscillator.target = target; }, start(at) { oscillator.startedAt = at; }, stop(at) { oscillator.stoppedAt = at; } };
    this.oscillators.push(oscillator);
    return oscillator;
  }
}
// Follows a node to the end of its chain: a tone is heard only if the chain ends at the speakers.
const reachesSpeakers = (node, audio) => { let at = node; while (at?.target) at = at.target; return at === audio.destination; };

// A browser without Web Audio: nothing sounds and nothing throws.
delete globalThis.AudioContext;
delete globalThis.webkitAudioContext;
const silent = await import('../src/lib/restTimerSounds.js?without-web-audio');
silent.primeRestSound();
silent.syncRestSoundToPage('hidden');
silent.syncRestSoundToPage('visible');
assert.equal(silent.playRestSignal('finished', 1), false);

globalThis.AudioContext = FakeAudioContext;
const { REST_SIGNALS, REST_TONE_PARTIALS, playRestSignal, primeRestSound, syncRestSoundToPage } = await import('../src/lib/restTimerSounds.js');
// Every tone is a stack of partials, one oscillator each; the first of a stack carries the pitch.
const PARTIALS = REST_TONE_PARTIALS.length;
const tonesOf = (audio) => audio.oscillators.filter((_, index) => index % PARTIALS === 0);

// Before the first tap the page has no sound output, and a signal does not try to open one.
assert.equal(playRestSignal('ending', 'before-tap'), false);
syncRestSoundToPage('visible');
assert.equal(contexts.length, 0, 'No audio output is opened without a tap.');

// A tap opens the output once; further taps reuse it.
primeRestSound();
assert.equal(contexts.length, 1);
const audio = contexts[0];
assert.equal(audio.resumes, 1);
assert.equal(audio.buffers, 1, 'Older iOS needs something played inside the tap.');
assert.equal(audio.state, 'running');
primeRestSound();
primeRestSound();
assert.equal(contexts.length, 1, 'One output for the whole workout.');
assert.equal(audio.resumes, 1, 'A running output is left alone.');

// 0:15: one tone.
assert.equal(playRestSignal('ending', 1000), true);
assert.equal(tonesOf(audio).length, 1);
assert.equal(audio.oscillators.length, PARTIALS);
assert.equal(audio.oscillators[0].frequency.value, 1760);
assert.ok(audio.oscillators[0].startedAt >= audio.currentTime, 'A tone never starts in the past.');
assert.ok(audio.oscillators[0].stoppedAt > audio.oscillators[0].startedAt);
assert.ok(audio.oscillators.every((oscillator) => reachesSpeakers(oscillator, audio)), 'Every partial is wired to the speakers.');
// The partials of one tone: the pitch and its multiples, each at its own level, under one fade that opens fully.
assert.deepEqual(audio.oscillators.map((oscillator) => oscillator.frequency.value), REST_TONE_PARTIALS.map((partial) => 1760 * partial.harmonic));
assert.deepEqual(audio.oscillators.map((oscillator) => oscillator.target.gain.value), REST_TONE_PARTIALS.map((partial) => partial.level));
assert.ok(audio.oscillators.every((oscillator) => oscillator.target.target === audio.oscillators[0].target.target), 'The partials of a tone share its fade.');
assert.equal(audio.oscillators[0].target.target.peak, 1, 'The fade opens fully: the loudness is set by the partial levels alone.');

// 0:00: three rising tones, so the two signals are told apart without looking at the phone.
assert.equal(playRestSignal('finished', 1000), true);
const finished = tonesOf(audio).slice(1);
assert.equal(finished.length, 3);
assert.deepEqual(finished.map((oscillator) => oscillator.frequency.value), [1760, 2093, 2637]);
assert.ok(finished[0].startedAt < finished[1].startedAt && finished[1].startedAt < finished[2].startedAt);
assert.ok(finished[0].stoppedAt <= finished[1].startedAt && finished[1].stoppedAt <= finished[2].startedAt, 'The tones do not overlap.');
const signalLength = (tones) => Math.max(...tones.map((tone) => tone.at + tone.length));
assert.ok(signalLength(REST_SIGNALS.finished) > 2 * signalLength(REST_SIGNALS.ending), 'The end is clearly longer than the warning.');
assert.ok(signalLength(REST_SIGNALS.finished) < 1, 'Still a signal, not a melody.');

// #159: heard through music. Music carries most of its energy below 1 kHz, and hearing is keenest at 2-4 kHz:
// every tone sits between the two, lasts long enough to be noticed and plays close to full scale without clipping.
const allTones = [...REST_SIGNALS.ending, ...REST_SIGNALS.finished];
assert.ok(allTones.every((tone) => tone.frequency >= 1500 && tone.frequency <= 3200), 'Pitched above the body of the music.');
assert.ok(allTones.every((tone) => tone.length >= 0.2), 'A tone shorter than 0.2 s needs more level to be noticed.');
assert.ok(REST_TONE_PARTIALS.length >= 2 && REST_TONE_PARTIALS[0].harmonic === 1, 'A bare sine blends into music like one more note.');
assert.ok(allTones.every((tone) => REST_TONE_PARTIALS.every((partial) => tone.frequency * partial.harmonic < 8000)), 'No partial is lost on small earphones.');
let peak = 0;
for (let step = 0; step < 4096; step += 1) {
  const angle = (2 * Math.PI * step) / 4096;
  peak = Math.max(peak, Math.abs(REST_TONE_PARTIALS.reduce((sum, partial) => sum + partial.level * Math.sin(partial.harmonic * angle), 0)));
}
assert.ok(peak >= 0.75, `The first version peaked at 0.5 and was lost in music; this one peaks at ${peak.toFixed(2)}.`);
assert.ok(peak <= 0.85, `Headroom is kept so the tone never clips: peak ${peak.toFixed(2)}.`);

// The same moment of the same rest sounds once, even if the countdown is mounted again.
assert.equal(playRestSignal('ending', 1000), false);
assert.equal(playRestSignal('finished', 1000), false);
assert.equal(tonesOf(audio).length, 4);
// «+30 сек» moves the end, and the new end has its own signals.
assert.equal(playRestSignal('ending', 31_000), true);
assert.equal(tonesOf(audio).length, 5);
assert.equal(playRestSignal('unknown', 1), false);

// The phone suspended the output (a call, the app in the background). A browser that reopens it at once still plays the signal.
audio.state = 'suspended';
assert.equal(playRestSignal('finished', 31_000), false, 'Nothing is scheduled on a suspended output.');
assert.equal(audio.resumes, 2);
await Promise.resolve();
await Promise.resolve();
assert.equal(tonesOf(audio).length, 8, 'The signal sounds as soon as the output is back.');
// A browser that wants a tap first: no signal, no error, and the next tap brings the output back.
audio.state = 'suspended';
audio.refuseResume = true;
assert.equal(playRestSignal('ending', 61_000), false);
await Promise.resolve();
await Promise.resolve();
assert.equal(tonesOf(audio).length, 8);
audio.refuseResume = false;
primeRestSound();
assert.equal(audio.state, 'running');
assert.equal(playRestSignal('finished', 61_000), true);

// #159: the output follows the page into the background and back. Left to the phone, an iPhone can hand it
// back silent while it still reports «running» (WebKit bugs 276687 and 291892): a look into the music player
// between two sets is enough. The page suspends the output itself and resumes it on the return.
assert.equal(playRestSignal('ending', 71_000), true);
const caught = audio.oscillators.at(-1);
assert.ok(reachesSpeakers(caught, audio));
syncRestSoundToPage('hidden');
assert.equal(audio.suspends, 1);
assert.equal(audio.state, 'suspended');
assert.equal(reachesSpeakers(caught, audio), false, 'A tone caught halfway does not finish out of nowhere after the return.');
const resumesBeforeReturn = audio.resumes;
syncRestSoundToPage('visible');
assert.equal(audio.resumes, resumesBeforeReturn + 1);
assert.equal(audio.state, 'running');
assert.equal(playRestSignal('finished', 71_000), true);
assert.ok(reachesSpeakers(audio.oscillators.at(-1), audio), 'After the return the signals are heard again.');
assert.equal(contexts.length, 1, 'Still one output for the whole workout.');
// A browser that wants a tap after the return: no error, and the tap brings the output back as before.
syncRestSoundToPage('hidden');
audio.refuseResume = true;
syncRestSoundToPage('visible');
await Promise.resolve();
assert.equal(audio.state, 'suspended');
audio.refuseResume = false;
primeRestSound();
assert.equal(audio.state, 'running');

// #186: after a visit to another app (a VPN is turned on in one) the output can say «running» with its clock
// standing still. It is restarted, after the return and after a signal, and a healthy one is left alone.
const clockChecked = () => new Promise((resolve) => setTimeout(resolve, 300));
await clockChecked();
const suspendsBefore = audio.suspends;
assert.equal(playRestSignal('ending', 81_000), true);
await clockChecked();
assert.equal(audio.suspends, suspendsBefore, 'A healthy output is not interrupted.');
audio.stalled = true;
assert.equal(playRestSignal('finished', 81_000), true);
await clockChecked();
assert.equal(audio.suspends, suspendsBefore + 1, 'A stalled output is restarted when a signal meets it.');
assert.equal(audio.state, 'running');
assert.ok(reachesSpeakers(audio.oscillators.at(-1), audio), 'The tones that were waiting play after the restart.');
syncRestSoundToPage('hidden');
syncRestSoundToPage('visible');
audio.stalled = true;
await clockChecked();
assert.equal(audio.suspends, suspendsBefore + 3, 'A stalled output is restarted after the return, before any signal.');
assert.equal(audio.state, 'running');
// A page that is hidden again before the check stays silent.
syncRestSoundToPage('hidden');
syncRestSoundToPage('visible');
syncRestSoundToPage('hidden');
await clockChecked();
assert.equal(audio.state, 'suspended');
syncRestSoundToPage('visible');
await clockChecked();

// When the warning is due: at the moment the display reaches 0:15.
const T0 = Date.parse('2026-11-29T10:00:00.000Z');
const rest = createRestTimer({ sessionId: 's1', setId: 'set-1', exerciseName: 'Жим', seconds: 90, now: T0 });
assert.equal(shouldAlertRestEnding(rest, T0), false);
assert.equal(shouldAlertRestEnding(rest, T0 + 74_999), false, 'At 0:16 it is too early.');
assert.equal(shouldAlertRestEnding(rest, T0 + 75_000), true, 'At 0:15 the warning is due.');
assert.equal(shouldAlertRestEnding(rest, T0 + 75_015), true, 'The tick lands a few milliseconds past the second.');
assert.equal(shouldAlertRestEnding(rest, T0 + 80_000), false, 'A page that comes back at 0:10 stays quiet.');
assert.equal(shouldAlertRestEnding(rest, T0 + 90_000), false, 'The end has its own signal.');
// «+30 сек» in the last seconds: the warning is due again when the longer rest reaches 0:15.
const longer = extendRestTimer(rest, 30, T0 + 80_000);
assert.equal(shouldAlertRestEnding(longer, T0 + 80_000), false);
assert.equal(shouldAlertRestEnding(longer, T0 + 105_000), true);
assert.notEqual(longer.endsAt, rest.endsAt, 'A moved end is a new signal for the player.');
// «−30 сек» that lands far below 0:15 does not beep for a moment that was skipped.
assert.equal(shouldAlertRestEnding(shortenRestTimer(rest, 30, T0 + 50_000), T0 + 50_000), false);
// A rest of 15 seconds or less never shows more than 0:15, so starting it is silent.
assert.equal(shouldAlertRestEnding(createRestTimer({ sessionId: 's1', seconds: 15, now: T0 }), T0), false);
assert.equal(shouldAlertRestEnding(extendRestTimer(rest, 30, T0 + 400_000), T0 + 400_000 + 15_000), true, 'A rest added after the end warns as well.');

// The screen wires it together.
const between = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const timerDock = workoutPart('RestTimerDock.jsx');
const activeWorkout = workoutPart('ActiveWorkout.jsx');
const countdown = between(timerDock, 'function RestCountdown(', 'function RestTimerDock(');
assert.match(timerDock, /import \{ playRestSignal \} from '\.\.\/\.\.\/lib\/restTimerSounds\.js';/);
assert.match(activeWorkout, /import \{ primeRestSound, syncRestSoundToPage \} from '\.\.\/\.\.\/lib\/restTimerSounds\.js';/);
assert.match(countdown, /if \(shouldAlertRestEnding\(timer, now\)\) playRestSignal\('ending', timer\.endsAt\);/);
// The end sound shares the rule of the vibration: not for a rest that ended while the page was suspended.
assert.match(countdown, /if \(!shouldAlertRestEnd\(timer, now\)\) return;\n\s*playRestSignal\('finished', timer\.endsAt\);\n\s*if \(navigator\.vibrate\) navigator\.vibrate\(\[160, 80, 160\]\);/);
// Taps on the workout open the sound output; the listeners are removed with the screen.
const active = activeWorkout.slice(activeWorkout.indexOf('function ActiveWorkout('));
assert.match(active, /const gestures = \['click', 'touchend', 'keydown'\];/);
assert.match(active, /gestures\.forEach\(\(name\) => document\.addEventListener\(name, primeRestSound, true\)\);/);
assert.match(active, /gestures\.forEach\(\(name\) => document\.removeEventListener\(name, primeRestSound, true\)\);/);
// The same effect tells the player when the page leaves the screen and comes back (#159).
assert.match(active, /const followPage = \(\) => syncRestSoundToPage\(document\.visibilityState\);/);
assert.match(active, /document\.addEventListener\('visibilitychange', followPage\);/);
assert.match(active, /document\.removeEventListener\('visibilitychange', followPage\);/);
// Synthesized in the page: no audio file to load, so the signals work offline and add nothing to the bundle.
const sounds = fs.readFileSync('src/lib/restTimerSounds.js', 'utf8');
assert.doesNotMatch(sounds, /new Audio\(|\.mp3|\.wav|\.ogg|fetch\(/);
// #159: on an iPhone an audio element, or any audio session type that ignores the silent switch, stops the
// music of the other app and does not start it again. Web Audio left alone plays over the music.
assert.doesNotMatch(sounds, /audioSession/, 'The phone keeps deciding how the signal mixes with music and the silent switch.');

// The stands are silent unless asked: they run on the developer's computer, often several at once,
// and every rest timer there would beep on its speakers.
const standConfig = fs.readFileSync('tests/ui/workout.vite.config.mjs', 'utf8');
const standAlias = standConfig.match(/\{ find: \/(.+restTimerSounds.+)\/, replacement: restSounds \}/);
assert.ok(standAlias, 'The active workout stand replaces the sound player.');
assert.match(standConfig, /const restSounds = fileURLToPath\(new URL\('\.\/stand-rest-sounds\.js', import\.meta\.url\)\);/);
const standPattern = new RegExp(standAlias[1]);
for (const part of [timerDock, activeWorkout]) {
  const screenImport = part.match(/from '([^']*restTimerSounds\.js)'/)[1];
  assert.ok(standPattern.test(screenImport), 'The pattern catches both imports of the screen.');
}
const standSource = fs.readFileSync('tests/ui/stand-rest-sounds.js', 'utf8');
const realImport = standSource.match(/from '([^']*restTimerSounds\.js)'/)[1];
assert.equal(standPattern.test(realImport), false, 'The stand module must reach the real player, not itself.');

const oscillatorsBefore = audio.oscillators.length;
globalThis.document = { querySelector: () => ({ textContent: '00:15' }) };
globalThis.window = { location: { search: '?exercises=3&sets=3' } };
const quiet = await import('./ui/stand-rest-sounds.js?quiet');
quiet.primeRestSound();
quiet.syncRestSoundToPage('hidden');
assert.equal(audio.state, 'running', 'A silent stand leaves the real output alone.');
assert.equal(quiet.playRestSignal('ending', 91_000), false);
assert.equal(quiet.playRestSignal('ending', 91_000), false);
assert.equal(quiet.playRestSignal('finished', 91_000), false);
assert.equal(audio.oscillators.length, oscillatorsBefore, 'A stand opened as usual plays nothing.');
// What the screen asked to play is still on record, once per moment, for checks that need no ears.
assert.deepEqual(window.__restSignals.map(({ kind, key, display }) => ({ kind, key, display })), [
  { kind: 'ending', key: 91_000, display: '00:15' },
  { kind: 'finished', key: 91_000, display: '00:15' },
]);
assert.deepEqual(quiet.REST_SIGNALS, REST_SIGNALS);

// With &sound=1 the stand plays through the real player.
globalThis.window = { location: { search: '?exercises=3&sound=1' } };
const audible = await import('./ui/stand-rest-sounds.js?audible');
assert.equal(audible.playRestSignal('ending', 121_000), true);
assert.equal(audio.oscillators.length, oscillatorsBefore + PARTIALS);
audible.syncRestSoundToPage('hidden');
assert.equal(audio.state, 'suspended', 'An audible stand follows the page like the app.');
assert.equal(window.__restSignals.length, 1);
assert.match(fs.readFileSync('tests/ui/README.md', 'utf8'), /&sound=1/);
assert.match(fs.readFileSync('tests/ui/README.md', 'utf8'), /window\.__restSignals/);

console.log('Rest timer sound tests passed.');
