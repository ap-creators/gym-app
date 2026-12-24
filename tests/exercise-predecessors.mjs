// Issues #222 and #225: an exercise added from the rebuilt base shows the results recorded on the old cards of the
// same exercise: the grey hints, «История» and the past notes. Nothing recorded is moved or rewritten.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXERCISE_PREDECESSORS, exerciseKeysServedBy, historyExerciseKeys } from '../src/lib/exercisePredecessors.js';
import { RETIRED_EXERCISE_SUCCESSORS } from '../src/lib/retiredExerciseSuccessors.js';
import { previousLegacyValues } from '../src/lib/previousWorkoutHints.js';
import { workoutPart } from './workout-screen-source.mjs';

const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// --- The map holds real cards: a card of the base in use on the left, retired ones on the right ---
const { current, retired } = JSON.parse(read('tests/fixtures/exercise-predecessors-catalog.json'));
const idOf = new Map(Object.entries(current).map(([id, [number]]) => [number, id]));
const linked = new Set();
for (const [id, predecessors] of Object.entries(EXERCISE_PREDECESSORS)) {
  assert.ok(current[id], `${id} is a card of the base in use`);
  assert.ok(predecessors.length > 0);
  assert.equal(new Set(predecessors).size, predecessors.length, `${current[id][1]}: an old card is listed once`);
  for (const old of predecessors) {
    assert.ok(retired[old], `${current[id][1]}: ${old} is a retired shared card`);
    linked.add(old);
  }
}
// The names beside the ids are what a person reads when the map is corrected: they must be the real ones.
const named = [...read('src/lib/exercisePredecessors.js').matchAll(/^ {4}'([0-9a-f-]{36})', \/\/ (.+)$/gm)];
assert.equal(named.length, Object.values(EXERCISE_PREDECESSORS).flat().length);
for (const [, id, name] of named) assert.equal(name, retired[id]);
const headed = [...read('src/lib/exercisePredecessors.js').matchAll(/^ {2}\/\/ (\d+) · (.+)\n {2}'([0-9a-f-]{36})': \[$/gm)];
assert.equal(headed.length, Object.keys(EXERCISE_PREDECESSORS).length);
for (const [, number, name, id] of headed) assert.deepEqual([Number(number), name], current[id]);

// --- It agrees with the map of the clips (#189), except where only the clip is the same ---
const CLIP_ONLY = ['7bc6dc14-12ed-4dc8-b913-1d8ce6037379']; // a seated calf raise with dumbbells, not in the machine
for (const [old, { number, old: name }] of Object.entries(RETIRED_EXERCISE_SUCCESSORS)) {
  assert.equal(EXERCISE_PREDECESSORS[idOf.get(number)]?.includes(old) ?? false, !CLIP_ONLY.includes(old), name);
}

// --- What must never be joined ---
for (const old of linked) {
  assert.doesNotMatch(retired[old], / \+ |^Суперсет|^Мини-сет/, 'two exercises in one card have no single history');
  // The base has one exercise with a band; a load in kilograms is never read from the others.
  if (/резин/i.test(retired[old])) assert.ok(EXERCISE_PREDECESSORS[idOf.get(61)].includes(old), retired[old]);
}

// --- The two exercises of the issues ---
const bridge = idOf.get(71);
const press = idOf.get(239);
assert.equal(current[bridge][1], 'Ягодичный мост в тренажёре для ягодичного моста с опорой (ноги на ширине плеч)');
assert.equal(current[press][1], 'Жим гантелей сидя');
const oldNames = (id) => EXERCISE_PREDECESSORS[id].map((old) => retired[old]);
for (const name of ['Ягодичный мост в тренажёре', 'Ягодичный мостик в тренажёре (стопы параллельно, на ширине таза)', 'Ягодичный мостик в тренажёре (стопы широко, носки в стороны)']) {
  assert.ok(oldNames(bridge).includes(name), name);
}
for (const name of ['Жим гантелей сидя', 'Жим гантелей сидя на скамье под углом 90°', 'Жим гантелей сидя без опоры под углом 90°']) {
  assert.ok(oldNames(press).includes(name), name);
}

// --- Looking both ways ---
const [oldBridge, otherBridge] = EXERCISE_PREDECESSORS[bridge];
assert.deepEqual(historyExerciseKeys(bridge), [bridge, ...EXERCISE_PREDECESSORS[bridge]]);
assert.deepEqual(historyExerciseKeys('own'), ['own'], 'an exercise of the user has only its own history');
assert.deepEqual(historyExerciseKeys(oldBridge), [oldBridge], 'an old card is not widened by its siblings');
assert.deepEqual(exerciseKeysServedBy(oldBridge), [oldBridge, bridge]);
assert.deepEqual(exerciseKeysServedBy('snapshot:Моё'), ['snapshot:Моё']);

// --- Loading: what the open workout and «История» get ---
const tables = {
  workout_sessions: [
    { id: 'current', status: 'active', started_at: '2026-12-13T11:00:00Z', ended_at: null },
    { id: 'nov', status: 'completed', started_at: '2026-11-20T10:00:00Z', ended_at: '2026-11-20T11:00:00Z' },
    { id: 'oct', status: 'completed', started_at: '2026-10-20T10:00:00Z', ended_at: '2026-10-20T11:00:00Z' },
  ],
  workout_session_exercises: [
    { id: 'now', workout_session_id: 'current', exercise_id: bridge, position: 1 },
    { id: 'bridge-nov', workout_session_id: 'nov', exercise_id: oldBridge, position: 1, note: 'Валик 2', configuration: { stance_width_setting: 'старая', machine: 'old-machine' } },
    { id: 'bridge-oct', workout_session_id: 'oct', exercise_id: otherBridge, position: 1, note: null, configuration: null },
    { id: 'squat-nov', workout_session_id: 'nov', exercise_id: 'squat', position: 2, note: 'Чужая заметка', configuration: null },
  ],
  performed_sets: [
    { id: 'n1', workout_session_exercise_id: 'bridge-nov', set_number: 1, set_type: 'working', completed: true, weight: null, reps: null, result_v2: { measurement_type: 'weight_reps', load_mode: 'machine_indicated', weight: 45, reps: 10 } },
    { id: 'o1', workout_session_exercise_id: 'bridge-oct', set_number: 1, set_type: 'working', completed: true, weight: 40, reps: 12, result_v2: null },
    { id: 's1', workout_session_exercise_id: 'squat-nov', set_number: 1, set_type: 'working', completed: true, weight: 90, reps: 5, result_v2: null },
  ],
};
const requests = [];
function query(table) {
  const filters = [];
  let order = null;
  let joined = false;
  const value = (row, key) => key.split('.').reduce((at, part) => at?.[part], row);
  const builder = {
    select(columns = '') { joined = /workout_sessions!inner\(/.test(columns); return builder; },
    eq(key, wanted) { filters.push((row) => value(row, key) === wanted); return builder; },
    neq(key, wanted) { filters.push((row) => value(row, key) !== wanted); return builder; },
    not(key, operator, wanted) { filters.push((row) => (value(row, key) ?? null) !== wanted); return builder; },
    in(key, wanted) { filters.push((row) => wanted.includes(value(row, key))); return builder; },
    limit() { return builder; },
    order(key, { ascending = true } = {}) { order = (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (ascending ? 1 : -1); return builder; },
    then(resolve, reject) {
      requests.push(table);
      let rows = tables[table];
      if (joined) rows = rows.map((row) => ({ ...row, workout_sessions: tables.workout_sessions.find((item) => item.id === row.workout_session_id) }));
      rows = rows.filter((row) => filters.every((test) => test(row)));
      return Promise.resolve({ data: order ? rows.sort(order) : rows, error: null }).then(resolve, reject);
    },
  };
  return builder;
}
globalThis.__predecessorsTest = { client: { from: query }, resilience: await import('../src/lib/requestResilience.js'), results: await import('../src/lib/exerciseResultsV2.js') };
const source = read('src/lib/workoutSessions.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__predecessorsTest.client;')
  .replace("import { validateResultV2 } from './exerciseResultsV2.js';", 'const {validateResultV2}=globalThis.__predecessorsTest.results;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__predecessorsTest.resilience;')
  .replace("from './completedWorkoutTonnage.js'", `from '${new URL('../src/lib/completedWorkoutTonnage.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`);
const { getExerciseHistorySummary, getPastExerciseNotes, getPreviousWorkout } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const previous = await getPreviousWorkout([bridge], 'current');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets'], 'no request more than before');
assert.deepEqual(previous.sets.get(bridge).map((set) => [set.id, set.fromPredecessor]), [['n1', true]], 'the latest workout with any of the old cards');
assert.equal(previous.cards.has(bridge), false, 'the machine and the settings of the old card are not taken over');
assert.deepEqual(previousLegacyValues(previous.sets.get(bridge)[0]), { weight: '45', reps: '10' });
assert.equal((await getPreviousWorkout([oldBridge], 'current')).sets.get(oldBridge)[0].fromPredecessor, undefined, 'the old card itself works as before');

const history = await getExerciseHistorySummary(bridge, 'current');
assert.deepEqual(history.workouts.map((workout) => [workout.id, workout.note, workout.sets.map((set) => set.id)]), [['nov', 'Валик 2', ['n1']], ['oct', '', ['o1']]]);
assert.equal(`${history.best.set.weight}x${history.best.set.reps}`, '45x10', 'the best set is looked for among the results v2 sets too');
assert.deepEqual((await getPastExerciseNotes([bridge], 'current')).get(bridge).map((note) => note.note), ['Валик 2']);

// Once the new card has a completed workout of its own, that is the previous one, also beside an old card in the same workout.
tables.workout_session_exercises.push({ id: 'own-nov', workout_session_id: 'nov', exercise_id: bridge, position: 5, note: null, configuration: { stance_width_setting: 'своя' } });
tables.performed_sets.push({ id: 'own1', workout_session_exercise_id: 'own-nov', set_number: 1, set_type: 'working', completed: true, weight: 50, reps: 8, result_v2: null });
const own = await getPreviousWorkout([bridge], 'current');
assert.deepEqual(own.sets.get(bridge).map((set) => [set.id, set.fromPredecessor]), [['own1', undefined]]);
assert.deepEqual(own.cards.get(bridge).map((card) => card.configuration), [{ stance_width_setting: 'своя' }]);
assert.deepEqual((await getExerciseHistorySummary(bridge, 'current')).workouts.map((workout) => workout.sets.map((set) => set.id)), [['own1'], ['o1']]);

// --- The one weight field of the new card gets the number as it was entered on the old one ---
const past = (measurement_type, load_mode, values) => ({ fromPredecessor: true, resultV2: { measurement_type, load_mode, ...values } });
assert.deepEqual(previousLegacyValues(past('weight_reps', 'dumbbell_each', { weight: 12, reps: 10 })), { weight: '12', reps: '10' });
assert.deepEqual(previousLegacyValues(past('assisted_reps', 'assistance', { assistance_weight: 25, reps: 6 })), { weight: '25', reps: '6' });
assert.deepEqual(previousLegacyValues(past('bodyweight_reps', 'bodyweight', { weight: 0, reps: 15 })), { weight: '', reps: '15' });
assert.deepEqual(previousLegacyValues(past('bodyweight_reps', 'bodyweight', { weight: 10, reps: 5 })), { weight: '10', reps: '5' });

// --- The screen opens the new card on its own machine and settings, never on those of the old one ---
assert.match(workoutPart('ActiveWorkout.jsx'), /find\(\(set\) => set\.resultV2 && !set\.fromPredecessor\);/);

console.log(`Exercise predecessors: ${linked.size} old cards give their results to ${Object.keys(EXERCISE_PREDECESSORS).length} cards of the base.`);
