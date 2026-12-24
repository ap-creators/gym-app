// The source of the workout screen for the contract tests (#211): `WorkoutSessionScreen.jsx` and its parts
// in `workout-session/`. Not a test itself. Line ends are LF: Windows checkouts get CRLF.
import { readdirSync, readFileSync } from 'node:fs';

const components = new URL('../src/components/', import.meta.url);
const read = (path) => readFileSync(new URL(path, components), 'utf8').replace(/\r\n/g, '\n');

// The parts a check is about, one after another in the order given.
export const workoutPart = (...files) => files.map((file) => read(`workout-session/${file}`)).join('\n');
// Everything: for what must be nowhere on the screen, and for what is counted on all of it.
export const workoutScreen = () => [read('WorkoutSessionScreen.jsx'), workoutPart(...readdirSync(new URL('workout-session/', components)).sort())].join('\n');
