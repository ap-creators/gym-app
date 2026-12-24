// Issue #211: the workout screen is one component with parts named by what they are. It was a chain of
// versions (V5 around V4 around V3), each adding its own behaviour and styles; the chain does not come back.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const sources = readdirSync('src', { recursive: true }).map((name) => `src/${name.replaceAll('\\', '/')}`).filter((name) => /\.(jsx?|css)$/.test(name));
assert.ok(sources.length > 100, 'the app code is found');

// --- No version of the screen or of its parts, neither a file nor a name in the code.
for (const file of sources) {
  assert.doesNotMatch(file, /WorkoutSession\w*V\d/, `${file}: a version of the workout screen`);
  assert.doesNotMatch(read(file), /WorkoutSession\w*V\d/, `${file}: names a version of the workout screen`);
}
const parts = readdirSync('src/components/workout-session');
for (const part of parts) assert.doesNotMatch(part, /V\d+\.jsx?$/, `${part}: a part is named by what it is, not by a version`);

// --- `WorkoutSessionScreen.jsx` is the screen: it reads the workout itself and hands nothing over whole.
const screen = read('src/components/WorkoutSessionScreen.jsx');
assert.match(screen, /^export function WorkoutSessionScreen\(\{ scheduledWorkoutId, onBack, onCompleted, onOpenWorkout \}\) \{$/m);
assert.doesNotMatch(screen, /^export (?:\*|\{)/m, 'not a re-export of another file');
assert.match(screen, /getWorkoutEntry\(scheduledWorkoutId\)/);
assert.match(screen, /<PlannedWorkout /);
assert.match(read('src/App.jsx'), /import \{ WorkoutSessionScreen \} from '\.\/components\/WorkoutSessionScreen\.jsx';/);
for (const file of ['src/components/WorkoutSessionScreen.jsx', ...parts.map((part) => `src/components/workout-session/${part}`)]) {
  assert.doesNotMatch(read(file), /\{\.\.\.props\} |export function WorkoutSessionScreen\([^{]/, `${file}: a wrapper that passes its props through`);
}

// --- What starts over, and when: another workout drops `OpenedWorkout`, a changed one gives `LoadedWorkout` a new key.
assert.match(screen, /if \(entryRequestChanged\) \{[^}]*setOpened\(false\);/);
assert.match(screen, /if \(opened\) return <OpenedWorkout /);
assert.match(workoutPart('OpenedWorkout.jsx'), /<LoadedWorkout key=\{version\} [^\n]*initialEntry=\{version === 0 \? initialEntry : undefined\}/);

console.log(`Workout screen: one component, ${parts.length} parts, no versions.`);
