import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRestTimer, extendRestTimer, shortenRestTimer, shouldAlertRestEnding } from '../src/lib/workoutTimers.js';

// Issue #148: a sound when 15 seconds of the rest are left and another when it ends.

// A stand-in for Web Audio that records what was scheduled.
const contexts = [];
class FakeAudioContext {
  constructor() { this.state = 'suspended'; this.currentTime = 10; this.destination = { name: 'speakers' }; this.oscillators = []; this.buffers = 0; this.resumes = 0; contexts.push(this); }
  resume() { this.resumes += 1; if (this.refuseResume) return Promise.reject(new Error('needs a tap')); this.state = 'running'; return Promise.resolve(); }
  createBuffer() { return {}; }
  createBufferSource() { const audio = this; return { connect() {}, start() { audio.buffers += 1; } }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createOscillator() {
    const oscillator = { frequency: { value: 0 }, connect() {}, start(at) { oscillator.startedAt = at; }, stop(at) { oscillator.stoppedAt = at; } };
    this.oscillators.push(oscillator);
    return oscillator;
  }
}

// A browser without Web Audio: nothing sounds and nothing throws.
delete globalThis.AudioContext;
delete globalThis.webkitAudioContext;
const silent = await import('../src/lib/restTimerSounds.js?without-web-audio');
silent.primeRestSound();
assert.equal(silent.playRestSignal('finished', 1), false);

globalThis.AudioContext = FakeAudioContext;
const { REST_SIGNALS, playRestSignal, primeRestSound } = await import('../src/lib/restTimerSounds.js');

// Before the first tap the page has no sound output, and a signal does not try to open one.
assert.equal(playRestSignal('ending', 'before-tap'), false);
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

// 0:15: one short tone.
assert.equal(playRestSignal('ending', 1000), true);
assert.equal(audio.oscillators.length, 1);
assert.equal(audio.oscillators[0].frequency.value, 880);
assert.ok(audio.oscillators[0].startedAt >= audio.currentTime, 'A tone never starts in the past.');
assert.ok(audio.oscillators[0].stoppedAt > audio.oscillators[0].startedAt);

// 0:00: three rising tones, so the two signals are told apart without looking at the phone.
assert.equal(playRestSignal('finished', 1000), true);
const finished = audio.oscillators.slice(1);
assert.equal(finished.length, 3);
assert.deepEqual(finished.map((oscillator) => oscillator.frequency.value), [880, 1047, 1319]);
assert.ok(finished[0].startedAt < finished[1].startedAt && finished[1].startedAt < finished[2].startedAt);
assert.ok(finished[0].stoppedAt <= finished[1].startedAt && finished[1].stoppedAt <= finished[2].startedAt, 'The tones do not overlap.');
const signalLength = (tones) => Math.max(...tones.map((tone) => tone.at + tone.length));
assert.ok(signalLength(REST_SIGNALS.finished) > 2 * signalLength(REST_SIGNALS.ending), 'The end is clearly longer than the warning.');
assert.ok(signalLength(REST_SIGNALS.finished) < 1, 'Still a signal, not a melody.');

// The same moment of the same rest sounds once, even if the countdown is mounted again.
assert.equal(playRestSignal('ending', 1000), false);
assert.equal(playRestSignal('finished', 1000), false);
assert.equal(audio.oscillators.length, 4);
// «+30 сек» moves the end, and the new end has its own signals.
assert.equal(playRestSignal('ending', 31_000), true);
assert.equal(audio.oscillators.length, 5);
assert.equal(playRestSignal('unknown', 1), false);

// The phone suspended the output (a call, the app in the background). A browser that reopens it at once still plays the signal.
audio.state = 'suspended';
assert.equal(playRestSignal('finished', 31_000), false, 'Nothing is scheduled on a suspended output.');
assert.equal(audio.resumes, 2);
await Promise.resolve();
await Promise.resolve();
assert.equal(audio.oscillators.length, 8, 'The signal sounds as soon as the output is back.');
// A browser that wants a tap first: no signal, no error, and the next tap brings the output back.
audio.state = 'suspended';
audio.refuseResume = true;
assert.equal(playRestSignal('ending', 61_000), false);
await Promise.resolve();
await Promise.resolve();
assert.equal(audio.oscillators.length, 8);
audio.refuseResume = false;
primeRestSound();
assert.equal(audio.state, 'running');
assert.equal(playRestSignal('finished', 61_000), true);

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
const v3 = fs.readFileSync('src/components/WorkoutSessionScreenV3.jsx', 'utf8').replace(/\r\n/g, '\n');
const countdown = between(v3, 'function RestCountdown(', 'function RestTimerDock(');
assert.match(v3, /import \{ playRestSignal, primeRestSound \} from '\.\.\/lib\/restTimerSounds\.js';/);
assert.match(countdown, /if \(shouldAlertRestEnding\(timer, now\)\) playRestSignal\('ending', timer\.endsAt\);/);
// The end sound shares the rule of the vibration: not for a rest that ended while the page was suspended.
assert.match(countdown, /if \(!shouldAlertRestEnd\(timer, now\)\) return;\n\s*playRestSignal\('finished', timer\.endsAt\);\n\s*if \(navigator\.vibrate\) navigator\.vibrate\(\[160, 80, 160\]\);/);
// Taps on the workout open the sound output; the listeners are removed with the screen.
const active = between(v3, 'function ActiveWorkout(', 'function CompletedWorkout(');
assert.match(active, /const gestures = \['click', 'touchend', 'keydown'\];\n\s*gestures\.forEach\(\(name\) => document\.addEventListener\(name, primeRestSound, true\)\);\n\s*return \(\) => gestures\.forEach\(\(name\) => document\.removeEventListener\(name, primeRestSound, true\)\);/);
// Synthesized in the page: no audio file to load, so the signals work offline and add nothing to the bundle.
const sounds = fs.readFileSync('src/lib/restTimerSounds.js', 'utf8');
assert.doesNotMatch(sounds, /new Audio\(|\.mp3|\.wav|\.ogg|fetch\(/);
assert.doesNotMatch(sounds, /audioSession/, 'The phone keeps deciding how the signal mixes with music and the silent switch.');

// The stands are silent unless asked: they run on the developer's computer, often several at once,
// and every rest timer there would beep on its speakers.
const standConfig = fs.readFileSync('tests/ui/workout.vite.config.mjs', 'utf8');
const standAlias = standConfig.match(/\{ find: \/(.+restTimerSounds.+)\/, replacement: restSounds \}/);
assert.ok(standAlias, 'The active workout stand replaces the sound player.');
assert.match(standConfig, /const restSounds = fileURLToPath\(new URL\('\.\/stand-rest-sounds\.js', import\.meta\.url\)\);/);
const standPattern = new RegExp(standAlias[1]);
const screenImport = v3.match(/from '([^']*restTimerSounds\.js)'/)[1];
assert.ok(standPattern.test(screenImport), 'The pattern catches the import of the screen.');
const standSource = fs.readFileSync('tests/ui/stand-rest-sounds.js', 'utf8');
const realImport = standSource.match(/from '([^']*restTimerSounds\.js)'/)[1];
assert.equal(standPattern.test(realImport), false, 'The stand module must reach the real player, not itself.');

const oscillatorsBefore = audio.oscillators.length;
globalThis.document = { querySelector: () => ({ textContent: '00:15' }) };
globalThis.window = { location: { search: '?exercises=3&sets=3' } };
const quiet = await import('./ui/stand-rest-sounds.js?quiet');
quiet.primeRestSound();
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
assert.equal(audio.oscillators.length, oscillatorsBefore + 1);
assert.equal(window.__restSignals.length, 1);
assert.match(fs.readFileSync('tests/ui/README.md', 'utf8'), /&sound=1/);
assert.match(fs.readFileSync('tests/ui/README.md', 'utf8'), /window\.__restSignals/);

console.log('Rest timer sound tests passed.');
