import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchPreviousSets, previousValues, rowHints } from '../src/lib/previousWorkoutHints.js';
import { workoutPart } from './workout-screen-source.mjs';

// Issue #100: an empty cell of a set row shows, in light grey, what the same set held in the previous
// workout; with nothing from last time the cell stays empty.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// --- Pairing: the Nth warm-up with the Nth warm-up, the Nth working set with the Nth working set.
const shown = [
  { id: 'w1', setType: 'warmup', setNumber: 1 },
  { id: 's1', setType: 'working', setNumber: 2 },
  { id: 's2', setType: 'working', setNumber: 3 },
  { id: 's3', setType: 'working', setNumber: 4 },
];
const last = [
  { id: 'p2', setType: 'working', setNumber: 3, reps: '5' },
  { id: 'p1', setType: 'working', setNumber: 2, reps: '8' },
  { id: 'pw', setType: 'warmup', setNumber: 1, reps: '15' },
];
const paired = matchPreviousSets(shown, last);
assert.equal(paired.get('w1').id, 'pw');
assert.equal(paired.get('s1').id, 'p1', 'set numbers decide the order of last time, not the order rows arrive in');
assert.equal(paired.get('s2').id, 'p2');
assert.equal(paired.get('s3'), null, 'a set that was not done last time gets nothing');
assert.equal(matchPreviousSets(shown, undefined).get('s1'), null, 'an exercise done for the first time gets nothing');
// Warm-ups never borrow from working sets: without a warm-up last time, the warm-up stays empty.
assert.equal(matchPreviousSets(shown, [{ id: 'x', setType: 'working', setNumber: 1 }]).get('w1'), null);

// --- What a row takes from its set of last time: the two numbers as they were recorded, whatever the card (#206).
assert.deepEqual(previousValues({ weight: '42.5', reps: '8' }), { weight: '42.5', reps: '8' });
assert.deepEqual(previousValues({ weight: '0', reps: '8' }), { weight: '0', reps: '8' }, 'a zero added weight is still last time\'s value');
assert.deepEqual(previousValues({ weight: '', reps: '' }), { weight: '', reps: '' }, 'no value last time, no hint');
assert.deepEqual(previousValues(null), { weight: '', reps: '' }, 'no set last time, no hint');
// Issue #222: a set of the old card holds the number the new card asks for; its zero stands for no weight.
assert.deepEqual(previousValues({ weight: '20', reps: '10', fromPredecessor: true }), { weight: '20', reps: '10' });
assert.deepEqual(previousValues({ weight: '0', reps: '10', fromPredecessor: true }), { weight: '', reps: '10' });

// --- Loading: one batch for the whole workout, from the latest completed workout with each exercise.
const tables = {
  workout_sessions: [
    { id: 'current', status: 'active', started_at: '2026-11-11T10:00:00Z', ended_at: null },
    { id: 'old', status: 'completed', started_at: '2026-11-01T10:00:00Z', ended_at: '2026-11-01T11:00:00Z' },
    { id: 'last', status: 'completed', started_at: '2026-11-08T10:00:00Z', ended_at: '2026-11-08T11:00:00Z' },
    { id: 'gave-up', status: 'abandoned', started_at: '2026-11-10T10:00:00Z', ended_at: '2026-11-10T10:10:00Z' },
  ],
  workout_session_exercises: [
    { id: 'ex-old', workout_session_id: 'old', exercise_id: 'pull-up', exercise_name_snapshot: 'Подтягивания', position: 1, configuration: { grip_width_setting: 'узкий', grip_type_setting: 'обратный' } },
    { id: 'ex-last', workout_session_id: 'last', exercise_id: 'pull-up', exercise_name_snapshot: 'Подтягивания', position: 2, configuration: null },
    { id: 'ex-custom', workout_session_id: 'old', exercise_id: null, exercise_name_snapshot: 'Моё упражнение', position: 2 },
    { id: 'ex-other', workout_session_id: 'last', exercise_id: 'squat', exercise_name_snapshot: 'Присед', position: 1 },
    { id: 'ex-gave-up', workout_session_id: 'gave-up', exercise_id: 'pull-up', exercise_name_snapshot: 'Подтягивания', position: 1, configuration: { grip_width_setting: 'широкий' } },
    // Issue #173. A bench press: chosen in full in the older workout, then planned by a program (its own field only).
    { id: 'bench-old', workout_session_id: 'old', exercise_id: 'bench', exercise_name_snapshot: 'Жим лёжа', position: 3, configuration: { grip_width_setting: 'узкий', grip_type_setting: null, bench_angle_setting: '30°' } },
    { id: 'bench-last', workout_session_id: 'last', exercise_id: 'bench', exercise_name_snapshot: 'Жим лёжа', position: 3, configuration: { bench_angle_setting: '45°' } },
    // Dips: chosen in the older workout, everything set back to «Не выбрано» in the last one.
    { id: 'dips-old', workout_session_id: 'old', exercise_id: 'dips', exercise_name_snapshot: 'Брусья', position: 4, configuration: { grip_width_setting: 'широкий', grip_type_setting: null } },
    { id: 'dips-last', workout_session_id: 'last', exercise_id: 'dips', exercise_name_snapshot: 'Брусья', position: 4, configuration: { grip_width_setting: null, grip_type_setting: null } },
  ],
  performed_sets: [
    { id: 'a', workout_session_exercise_id: 'ex-old', set_number: 1, set_type: 'working', completed: true, reps: 6, weight: null },
    { id: 'b2', workout_session_exercise_id: 'ex-last', set_number: 2, set_type: 'working', completed: true, reps: 5, weight: 0 },
    { id: 'b1', workout_session_exercise_id: 'ex-last', set_number: 1, set_type: 'working', completed: true, reps: 8, weight: 0 },
    { id: 'b3', workout_session_exercise_id: 'ex-last', set_number: 3, set_type: 'working', completed: false, reps: null, weight: null },
    { id: 'c', workout_session_exercise_id: 'ex-custom', set_number: 1, set_type: 'working', completed: true, reps: 12, weight: 30 },
    { id: 'g', workout_session_exercise_id: 'ex-gave-up', set_number: 1, set_type: 'working', completed: true, reps: 99, weight: null },
    // The bench press and the dips were done in the last workout.
    { id: 'bn', workout_session_exercise_id: 'bench-last', set_number: 1, set_type: 'working', completed: true, reps: 8, weight: 60 },
    { id: 'dp', workout_session_exercise_id: 'dips-last', set_number: 1, set_type: 'working', completed: true, reps: 10, weight: 0 },
  ],
};
const requests = [];
// A stand-in for supabase-js that answers from the tables above.
function query(table) {
  const filters = [];
  let order = null;
  let limit = Infinity;
  let withWorkout = false;
  // «workout_sessions.status» is asked of the workout of a card (`workout_sessions!inner(…)`).
  const read = (row, key) => (key.startsWith('workout_sessions.') ? row.workout_sessions?.[key.slice('workout_sessions.'.length)] : row[key]);
  const builder = {
    select(columns = '') { withWorkout = columns.includes('workout_sessions!inner('); return builder; },
    eq(key, value) { filters.push((row) => read(row, key) === value); return builder; },
    is(key, value) { filters.push((row) => (read(row, key) ?? null) === value); return builder; },
    neq(key, value) { filters.push((row) => row[key] !== value); return builder; },
    in(key, values) { filters.push((row) => values.includes(row[key])); return builder; },
    order(key, { ascending = true } = {}) { order = { key, ascending }; return builder; },
    limit(count) { limit = count; return builder; },
    then(resolve, reject) {
      requests.push(table);
      const source = withWorkout ? tables[table].map((row) => ({ ...row, workout_sessions: tables.workout_sessions.find((session) => session.id === row.workout_session_id) })) : tables[table];
      let rows = source.filter((row) => filters.every((test) => test(row)));
      if (order) rows = [...rows].sort((a, b) => (a[order.key] < b[order.key] ? -1 : a[order.key] > b[order.key] ? 1 : 0) * (order.ascending ? 1 : -1));
      return Promise.resolve({ data: rows.slice(0, limit), error: null }).then(resolve, reject);
    },
  };
  return builder;
}
globalThis.__previousTest = { client: { from: query }, resilience: await import('../src/lib/requestResilience.js') };
const sessionsSource = read('src/lib/workoutSessions.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__previousTest.client;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__previousTest.resilience;')
  .replace("from './setResult.js'", `from '${new URL('../src/lib/setResult.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`);
const { getPreviousWorkoutSets, getPreviousWorkout } = await import(`data:text/javascript;base64,${Buffer.from(sessionsSource).toString('base64')}`);

const found = await getPreviousWorkoutSets(['pull-up', 'snapshot:Моё упражнение', 'new-exercise', 'pull-up'], 'current');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets'], 'three requests for the whole workout');
assert.deepEqual(found.get('pull-up').map((set) => set.id), ['b1', 'b2'], 'the latest completed workout, its completed sets in order');
assert.equal(found.get('pull-up')[0].reps, '8');
assert.deepEqual(found.get('snapshot:Моё упражнение').map((set) => set.reps), ['12'], 'an exercise without a catalog id is found by its name');
assert.equal(found.has('new-exercise'), false, 'an exercise never done gets nothing');
assert.equal(found.has('squat'), false, 'only the exercises of this workout');

// Issue #173: the same three requests also bring the cards of each exercise in those workouts, oldest
// first. What a new workout takes from them is decided in executionMemory.js (tests/execution-memory.mjs).
requests.length = 0;
const previous = await getPreviousWorkout(['pull-up', 'bench', 'dips', 'snapshot:Моё упражнение'], 'current');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets'], 'no request more for the settings');
assert.deepEqual(previous.sets.get('pull-up').map((set) => set.id), ['b1', 'b2'], 'the sets as before');
const configurations = (key) => previous.cards.get(key).map((card) => card.configuration);
assert.deepEqual(configurations('pull-up'), [{ grip_width_setting: 'узкий', grip_type_setting: 'обратный' }],
  'a card nobody touched holds nothing and is left out; an abandoned workout does not count');
assert.deepEqual(configurations('bench'), [{ grip_width_setting: 'узкий', grip_type_setting: null, bench_angle_setting: '30°' }, { bench_angle_setting: '45°' }], 'the older card first');
assert.deepEqual(configurations('dips'), [{ grip_width_setting: 'широкий', grip_type_setting: null }, { grip_width_setting: null, grip_type_setting: null }]);
assert.equal(previous.cards.has('snapshot:Моё упражнение'), false, 'no settings were ever kept for it');
assert.equal(previous.cards.has('squat'), false, 'only the exercises of this workout');
// Issue #290: a one-off workout does not ask about a program, so no card is of its program.
assert.ok([...previous.cards.values()].flat().every((card) => card.plan === null && !card.sameProgram && !card.sameWorkout));
assert.equal(previous.plans.size, 0);

// --- Issues #350, #356: the last time is the latest workout where the exercise was done, not the latest
// workout that holds its card. A workout closed without the exercise left the cells empty, although
// «История» showed the workout before it.
const ids = (sets) => sets?.map((set) => set.id);
// A newer workout: the squat was done, the pull-ups were left untouched, the bench got a warm-up only.
tables.workout_sessions.push({ id: 'left-out', status: 'completed', started_at: '2026-11-09T10:00:00Z', ended_at: '2026-11-09T11:00:00Z' });
tables.workout_session_exercises.push(
  { id: 'ex-left-out', workout_session_id: 'left-out', exercise_id: 'pull-up', exercise_name_snapshot: 'Подтягивания', position: 1, configuration: null },
  { id: 'squat-done', workout_session_id: 'left-out', exercise_id: 'squat', exercise_name_snapshot: 'Присед', position: 2 },
  { id: 'bench-warm', workout_session_id: 'left-out', exercise_id: 'bench', exercise_name_snapshot: 'Жим лёжа', position: 3, configuration: null },
);
tables.performed_sets.push(
  { id: 'lo1', workout_session_exercise_id: 'ex-left-out', set_number: 1, set_type: 'working', completed: false, reps: 8, weight: null },
  { id: 'sq1', workout_session_exercise_id: 'squat-done', set_number: 1, set_type: 'working', completed: true, reps: 5, weight: 100 },
  { id: 'bw1', workout_session_exercise_id: 'bench-warm', set_number: 1, set_type: 'warmup', completed: true, reps: 10, weight: 20 },
);
requests.length = 0;
const afterLeftOut = await getPreviousWorkoutSets(['pull-up', 'squat', 'bench', 'new-exercise'], 'current');
assert.deepEqual(ids(afterLeftOut.get('pull-up')), ['b1', 'b2'], 'a workout closed without the exercise is not its last time: the workout before it is');
assert.deepEqual(ids(afterLeftOut.get('squat')), ['sq1'], 'an exercise done in the newest workout takes it');
assert.deepEqual(ids(afterLeftOut.get('bench')), ['bn'], 'a warm-up alone is no result, as in «История»');
assert.equal(afterLeftOut.has('new-exercise'), false);
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets', 'performed_sets'],
  'one request more, for the older cards of the exercises whose newest card holds nothing');
// Nothing was left out: the usual three requests.
requests.length = 0;
assert.deepEqual(ids((await getPreviousWorkoutSets(['squat'], 'current')).get('squat')), ['sq1']);
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets']);

// An exercise last done before the 40 latest workouts: found by itself, as «История» finds it.
for (let day = 0; day < 40; day += 1) {
  const id = `later-${day}`;
  const date = new Date(Date.UTC(2026, 10, 12 + day, 10)).toISOString();
  tables.workout_sessions.push({ id, status: 'completed', started_at: date, ended_at: date });
  tables.workout_session_exercises.push({ id: `${id}-squat`, workout_session_id: id, exercise_id: 'squat', exercise_name_snapshot: 'Присед', position: 1 });
  tables.performed_sets.push({ id: `${id}-set`, workout_session_exercise_id: `${id}-squat`, set_number: 1, set_type: 'working', completed: true, reps: 5, weight: 100 + day });
}
requests.length = 0;
const longAgo = await getPreviousWorkoutSets(['pull-up', 'squat', 'snapshot:Моё упражнение', 'new-exercise'], 'current');
assert.deepEqual(ids(longAgo.get('squat')), ['later-39-set'], 'the newest of the latest workouts');
assert.deepEqual(ids(longAgo.get('pull-up')), ['b1', 'b2'], 'before the latest workouts: the newest workout with a result, not the newest card');
assert.deepEqual(ids(longAgo.get('snapshot:Моё упражнение')), ['c'], 'an exercise without a catalog id is found by its name there as well');
assert.equal(longAgo.has('new-exercise'), false, 'an exercise never done gets nothing');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets', 'workout_session_exercises', 'workout_session_exercises', 'performed_sets', 'performed_sets'],
  'the cards before the latest workouts are asked once by id and once by name, then their sets');
// With every exercise found in the latest workouts nothing is asked before them.
requests.length = 0;
await getPreviousWorkoutSets(['squat'], 'current');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets']);
// An abandoned workout is no last time there either.
assert.ok(!ids(longAgo.get('pull-up')).includes('g'));

const nothing = await getPreviousWorkout([], 'current');
assert.deepEqual([nothing.sets.size, nothing.cards.size, nothing.plans.size], [0, 0, 0]);
requests.length = 0;
assert.equal((await getPreviousWorkoutSets([], 'current')).size, 0);
assert.deepEqual(requests, [], 'a workout without exercises asks for nothing');

// --- Wiring: every set row gets last time's set and shows it as a placeholder.
const screen = workoutPart('SetRow.jsx', 'ActiveWorkout.jsx');
assert.match(screen, /getPreviousWorkout\(JSON\.parse\(previousKeys\), session\.id, programScheduledWorkoutId\)\.then\(\(found\) => \{ if \(active\) \{ setPreviousSets\(found\.sets\); setPreviousCards\(\{ cards: found\.cards, plans: found\.plans \}\); \} \}\)\.catch\(\(\) => \{\}\)/,
  'the hints load once per workout and a failure leaves the cells empty, without an error');
assert.match(screen, /const previousBySet = matchPreviousSets\(displaySets, previousSets\.get\(String\(exercise\.exerciseId\)\)\);/);
assert.match(screen, /const previous = previousBySet\.get\(set\.id\);\n\s*return <SetRow key=\{set\.id\} exercise=\{exercise\} set=\{set\} previous=\{previous\}/);
const setRow = screen.slice(screen.indexOf('function SetRow('), screen.indexOf('function ActiveWorkout('));
assert.match(setRow, /placeholder=\{weightHint\}/);
assert.match(setRow, /placeholder=\{repsHint\}/);
// Issue #289: the grey values are worked out once (`rowHints`), for the cells and for what ✓ records.
assert.match(setRow, /const hints=rowHints\(previous,plannedAmount\(exercise,set\)\);/);
assert.match(setRow, /const repsHint=hints\.reps\|\|'—';/);
assert.deepEqual(rowHints(null, 10), { weight: '', reps: '10' }, 'without last time, the planned reps as before');
assert.deepEqual(rowHints({ weight: '40', reps: '8' }, 10), { weight: '40', reps: '8' }, 'last time comes first');

// --- Light grey, from theme tokens only.
// The screen imports no sheet of its own (#210). The rule of the grey values stands in the sheet of the
// workout under its own heading, up to the heading of #123: the checks are about that part only.
assert.doesNotMatch(screen, /import '[^']+\.css';/);
const sheet = read('src/styles/workout.css');
const part = (start, end) => {
  const from = sheet.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = sheet.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return sheet.slice(from, to);
};
const css = part('/* Issue #100: an empty cell of a set row shows what the same set held in the previous workout,', '/* Issue #123: switching').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(css, /\.workout-exercise-card\.v3 \.exercise-set-row input::placeholder \{[^}]*color: var\(--muted\);[^}]*opacity: \.75;/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no literal colours, so the dark theme applies');

console.log('workout previous hints: ok');
