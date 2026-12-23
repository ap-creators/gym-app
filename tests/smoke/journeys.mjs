// The paths of a real person (issue #213). A scenario of scenarios.mjs asks «does this screen
// answer?»; a journey asks «can a person get the thing done?». It starts from a new account,
// does the whole task with taps and typing only, and is over when the result is where the
// person will look for it: on the other screens, after the app is opened again, and in the
// database behind them.
//
// The journeys run on the stand «journeys»: the whole app on the tester's own copy of the server
// (tests/smoke/database.mjs, backend.mjs), so sign-up, saving and the server rules are real.
//   person          somebody new for this walk: { name, email, password }
//   look()          with --shots: the picture of this step is taken here, not at its end
//   server.rows()   what really is in the database, past every access rule
//   server.expectRefusal(/…/)   a refusal of the server that the walk causes on purpose
// A refusal of the server that nobody expected fails the journey, whatever the screen shows.
//
// The journeys stand in tests/smoke/journeys/, one file a section of the list; what they share is
// in common.mjs there. A new file in that folder is picked up by itself.
//   phone()         one more phone with its own storage: the same app, nobody signed in yet;
//                   open(address, thatPhone) opens the app on it
//   newPerson()     one more person, for a path that takes two
//   server.doors()  what went to the door of another service (a letter, a payment, a push) since
//                   the last call: [{ door, payload, user }]; server.answer(door, answer) says what
//                   that service answers from now on
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const folder = new URL('./journeys/', import.meta.url);
// The order of the sections in the list; a file that is not named here goes after them.
const ORDER = ['account', 'menu', 'home', 'programs', 'workout', 'exercises', 'statistics', 'nutrition', 'sportpit'];
const place = (file) => { const at = ORDER.findIndex((name) => file === `${name}.mjs` || file.startsWith(`${name}-`)); return at < 0 ? ORDER.length : at; };
const files = readdirSync(fileURLToPath(folder)).filter((file) => file.endsWith('.mjs') && file !== 'common.mjs').sort((a, b) => place(a) - place(b) || a.localeCompare(b));

export const journeys = [];
// `file` is where a journey is written: its helpers there are a part of its mark (relevance.mjs).
for (const file of files) for (const journey of (await import(new URL(file, folder))).journeys) journeys.push({ ...journey, file });
