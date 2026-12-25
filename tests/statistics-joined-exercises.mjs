// Issue #222: in statistics an old card of the base and its new card are one exercise,
// and the sets of both count by their weight and reps.
import assert from 'node:assert/strict';
import { IMPLEMENT_FAMILIES } from '../src/lib/exerciseImplements.js';
import fs from 'node:fs';
import { EXERCISE_PREDECESSORS } from '../src/lib/exercisePredecessors.js';

const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const bridge = 'e9fbcdb5-d334-4abc-a5ce-bd8d781e9a62';
const [oldBridge, otherOldBridge] = EXERCISE_PREDECESSORS[bridge];
const press = 'b4cd7130-ca8a-4580-9f3c-a8be31f55194';
const oldPress = 'd117af6f-af63-446f-a0d1-ff6a3e3ae75f';
// Issue #178: the cards of one movement, one for each implement: barbell, dumbbells, kettlebell…
const pull = IMPLEMENT_FAMILIES.find((family) => family.name === 'Румынская тяга').members.map((member) => member.id);
const oldPull = EXERCISE_PREDECESSORS[pull[0]]?.[0];

const set = (card, id, type, weight, reps) => ({ id, workout_session_exercise_id: card, set_number: 1, set_type: type, completed: true, weight, reps });
const tables = {
  workout_sessions: [
    { id: 'nov', scheduled_workout_id: 'w', status: 'completed', started_at: '2026-11-08T10:00:00Z', ended_at: '2026-11-08T11:00:00Z', completed_on: '2026-11-08' },
    { id: 'dec', scheduled_workout_id: 'w', status: 'completed', started_at: '2026-12-11T10:00:00Z', ended_at: '2026-12-11T11:00:00Z', completed_on: '2026-12-11' },
  ],
  scheduled_workouts: [{ id: 'w', workout_name: 'Ноги', scheduled_date: '2026-12-11' }],
  workout_session_exercises: [
    { id: 'b-nov', workout_session_id: 'nov', exercise_id: oldBridge, position: 1 },
    { id: 'c-nov', workout_session_id: 'nov', exercise_id: otherOldBridge, position: 2 },
    { id: 'p-nov', workout_session_id: 'nov', exercise_id: oldPress, position: 3 },
    { id: 'own-nov', workout_session_id: 'nov', exercise_id: 'plank', position: 4 },
    { id: 'r0-nov', workout_session_id: 'nov', exercise_id: oldPull, position: 5 },
    { id: 'r1-nov', workout_session_id: 'nov', exercise_id: pull[1], position: 6 },
    { id: 'r2-dec', workout_session_id: 'dec', exercise_id: pull[2], position: 6 },
    { id: 'b-dec', workout_session_id: 'dec', exercise_id: bridge, position: 1 },
    { id: 'g-dec', workout_session_id: 'dec', exercise_id: 'gravitron', position: 2 },
    { id: 'u-dec', workout_session_id: 'dec', exercise_id: 'pull-ups', position: 3 },
    { id: 'h-dec', workout_session_id: 'dec', exercise_id: 'hang', position: 4 },
    { id: 'w-dec', workout_session_id: 'dec', exercise_id: 'lunges', position: 5 },
  ],
  exercises: [{ id: oldPull, name: 'Старая тяга' }, { id: pull[1], name: 'Румынская тяга' }, { id: pull[2], name: 'Румынская тяга' }, { id: 'plank', name: 'Планка', measurement_type: 'duration', load_mode: 'none' }, { id: bridge, name: 'Новый мост' }, { id: oldBridge, name: 'Старый мост' }, { id: otherOldBridge, name: 'Старый мостик' }, { id: oldPress, name: 'Старый жим' }, { id: press, name: 'Новый жим' },
    { id: 'gravitron', name: 'Гравитрон', equipment: 'Гравитрон' }, { id: 'pull-ups', name: 'Подтягивания', equipment: 'Турник' },
    { id: 'hang', name: 'Вис', equipment: 'Турник', movement_filter_type: 'Удержание' }, { id: 'lunges', name: 'Выпады в ходьбе', equipment: 'Свой вес', canonical_key: 'rebuild_legs_33' }],
  performed_sets: [
    set('b-nov', 'b1', 'working', 30, 10),
    set('b-nov', 'bw', 'warmup', 20, 12),
    set('c-nov', 'c1', 'working', 25, 10),
    set('p-nov', 'p1', 'working', 5, 12),
    set('own-nov', 'o1', 'working', null, 60),
    set('r0-nov', 'r0', 'working', 80, 5), set('r1-nov', 'r1', 'working', 20, 10), set('r2-dec', 'r2', 'working', 24, 12),
    set('b-dec', 'b2', 'working', 40, 12),
    set('g-dec', 'g1', 'working', 20, 8), set('u-dec', 'u1', 'working', 10, 8), set('u-dec', 'u2', 'working', null, 12),
    set('h-dec', 'h1', 'working', 5, 45), set('w-dec', 'w1', 'working', 10, 24),
  ],
};
function query(table) {
  const filters = [];
  const builder = {
    select: () => builder, order: () => builder,
    eq(key, value) { filters.push((row) => row[key] === value); return builder; },
    in(key, values) { filters.push((row) => values.includes(row[key])); return builder; },
    then: (resolve, reject) => Promise.resolve({ data: tables[table].filter((row) => filters.every((test) => test(row))), error: null }).then(resolve, reject),
  };
  return builder;
}
globalThis.__statisticsTest = { from: query };
const at = (file) => new URL(`../src/lib/${file}`, import.meta.url);
const source = read('src/lib/statistics.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__statisticsTest;')
  .replace("'./setResult.js'", `'${at('setResult.js')}'`)
  .replace("'./exercisePredecessors.js'", `'${at('exercisePredecessors.js')}'`)
  .replace("'./exerciseImplements.js'", `'${at('exerciseImplements.js')}'`);
const { joinedExerciseId, loadStatistics } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const { sets, exercises } = await loadStatistics();
const of = (id) => sets.find((item) => item.id === id);
// One exercise under the new name: both old cards and the new one.
for (const id of ['b1', 'c1', 'b2']) assert.deepEqual([of(id).exerciseKey, of(id).exerciseName], [bridge, 'Новый мост'], id);
assert.equal(exercises.filter((item) => item.exerciseKey === bridge).length, 3);
// The new press has never been done, so the old one stays by itself under its own name.
assert.deepEqual([of('p1').exerciseKey, of('p1').exerciseName], [oldPress, 'Старый жим']);
assert.equal(of('o1').exerciseKey, 'plank');
// Issue #178: dumbbells, a kettlebell and the old barbell card are one exercise, under the name of the movement.
for (const id of ['r0', 'r1', 'r2']) assert.deepEqual([of(id).exerciseKey, of(id).exerciseName], [pull[0], 'Румынская тяга'], id);
assert.deepEqual(exercises.filter((item) => item.exerciseKey === pull[0]).map((item) => item.name), ['Румынская тяга', 'Румынская тяга', 'Румынская тяга']);
assert.deepEqual(['r0', 'r1', 'r2'].map((id) => of(id).volume), [400, 200, 288], 'each set counts by the weight recorded on its own card');
// Old and new cards count alike; the weight of one dumbbell is not doubled; a warm-up and a hold give nothing.
assert.deepEqual(['b1', 'c1', 'p1', 'b2'].map((id) => of(id).volume), [300, 250, 60, 480]);
assert.equal(of('b1').estimatedOneRepMax, 40);
assert.deepEqual([of('b1').weight, of('b1').reps], [30, 10], 'the row names the weight of its best set');
for (const id of ['bw', 'o1']) assert.deepEqual([of(id).volume, of(id).estimatedOneRepMax], [0, 0], id);
// Issue #206: help and seconds are no tonnage, an added weight and steps are; e1RM is of a lifted weight by reps only.
assert.deepEqual(['g1', 'u1', 'u2', 'h1', 'w1'].map((id) => [of(id).volume, of(id).estimatedOneRepMax]), [[0, 0], [80, 0], [0, 0], [0, 0], [240, 0]]);
// An old card that stands under two new ones joins the one that was done.
const shared = Object.values(EXERCISE_PREDECESSORS).flat().find((id, index, all) => all.indexOf(id) !== index);
const [first, second] = Object.keys(EXERCISE_PREDECESSORS).filter((id) => EXERCISE_PREDECESSORS[id].includes(shared));
assert.equal(joinedExerciseId(shared, new Set([second])), second);
assert.equal(joinedExerciseId(shared, new Set([first, second])), first);
assert.equal(joinedExerciseId(shared, new Set([shared])), shared);
assert.equal(joinedExerciseId(null, new Set()), null);
// Issue #178: the cards of one movement, one for each implement, are one exercise of the statistics.
for (const id of pull) assert.equal(joinedExerciseId(id, new Set([id])), pull[0], 'every implement counts for the movement');
// An old card joins the movement once any card of it has been done, with whatever implement.
assert.ok(oldPull, 'the barbell card of the pull has an old card');
assert.equal(joinedExerciseId(oldPull, new Set([oldPull])), oldPull, 'alone, the old card stays by itself');
assert.equal(joinedExerciseId(oldPull, new Set([oldPull, pull[1]])), pull[0], 'done with dumbbells: the old barbell results are the same exercise');

// The list by load types holds only what the totals leave out, and says so.
const list = read('src/components/ResultStatistics.jsx');
assert.match(list, /set\.setType==='working' && !set\.volume && Boolean\(set\.result\) && resultKind\(set\.result\)!=='lifted:reps'/);
assert.match(list, /не входят в тоннаж и силовые показатели/);
console.log('Statistics join old and new cards and count the sets of both.');
