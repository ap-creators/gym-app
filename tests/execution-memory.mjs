import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chosenInWorkout, ownSettings, rememberedExecution, rememberedMachine, rememberedSettings, sameSettings, startingSettings } from '../src/lib/executionMemory.js';
import { workoutPart } from './workout-screen-source.mjs';

// Issue #290: a workout of a program opens an exercise on the machine and with the settings of the
// earlier workouts of that program. A one-off workout remembers the machine only.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// --- The rule, on the cards of an exercise (oldest first) ---
const card = (configuration, { plan = null, sameProgram = false, sameWorkout = false } = {}) => ({ configuration, plan, sameProgram, sameWorkout });
const inWorkout = { sameProgram: true, sameWorkout: true };
const inProgram = { sameProgram: true, sameWorkout: false };
const WIDE = { grip_width_setting: 'широкий', grip_type_setting: null };
const NARROW = { grip_width_setting: 'узкий', grip_type_setting: 'обратный' };

assert.equal(ownSettings(null), null);
assert.equal(ownSettings({ equipment_instance_id: 'm1' }), null, 'the machine is not a setting');
assert.deepEqual(ownSettings({ ...WIDE, equipment_instance_id: 'm1' }), WIDE);
assert.ok(sameSettings({ a: '1', b: null }, { b: null, a: '1' }), 'the order of the fields does not matter');
assert.ok(!sameSettings({ a: '1' }, { a: '1', b: null }), 'a field set to «Не выбрано» is still a field');
assert.ok(chosenInWorkout(WIDE, null));
assert.ok(!chosenInWorkout({ bench_angle_setting: '30°', equipment_instance_id: 'm1' }, { bench_angle_setting: '30°' }), 'a machine chosen on a planned card leaves its settings as planned');
assert.ok(!chosenInWorkout({ equipment_instance_id: null }, null));

// The machine: of the last workout with the exercise, whatever that workout was.
assert.equal(rememberedMachine([card(WIDE)]), undefined, 'no card names a machine');
assert.equal(rememberedMachine([card({ equipment_instance_id: 'm1' }), card(WIDE), card({ ...WIDE, equipment_instance_id: 'm2' }), card(NARROW)]), 'm2');
assert.equal(rememberedMachine([card({ equipment_instance_id: 'm1' }), card({ equipment_instance_id: null })]), null, '«Без тренажёра» is remembered too');

// A one-off workout: the machine and nothing else, whatever the earlier workouts were.
const everything = [card({ ...NARROW, equipment_instance_id: 'm1' }, inWorkout), card({ ...WIDE, equipment_instance_id: 'm2' })];
assert.deepEqual(rememberedExecution(everything, { standalone: true }), { equipmentInstanceId: 'm2', settings: null });
assert.deepEqual(rememberedExecution(undefined, { standalone: true }), { equipmentInstanceId: undefined, settings: null });
assert.deepEqual(startingSettings({ card: null, plan: null, remembered: null }), {}, 'a one-off workout starts empty');
assert.deepEqual(startingSettings({ card: WIDE, plan: null, remembered: null }), WIDE, 'and keeps what is chosen in it');

// A workout of a program: the settings of its program only; the machine still of the last workout.
const afterOneOff = rememberedExecution(everything, { standalone: false });
assert.equal(afterOneOff.equipmentInstanceId, 'm2', 'the machine of a one-off workout is taken');
assert.deepEqual(afterOneOff.settings.values, NARROW, 'the settings of a one-off workout are not');
assert.equal(rememberedExecution([card(WIDE), card(WIDE, { sameProgram: false })], { standalone: false }).settings, null, 'another program does not count either');

// The same workout of the program («День А») has the last word; the other ones serve until it is done.
const twoDays = [card(NARROW, inWorkout), card(WIDE, inProgram)];
assert.deepEqual(rememberedExecution(twoDays, { standalone: false }).settings.values, NARROW, 'a newer «День Б» does not change «День А»');
assert.deepEqual(rememberedExecution([card(WIDE, inProgram)], { standalone: false }).settings.values, WIDE, '«День А» done for the first time takes «День Б»');
assert.deepEqual(rememberedExecution([card(NARROW, inWorkout), card(WIDE, inWorkout)], { standalone: false }).settings.values, WIDE, 'the last one of the same workout');

// A field set back to «Не выбрано» does not return; a field named later is added to the older ones.
assert.deepEqual(rememberedSettings([card(NARROW), card({ grip_width_setting: null, grip_type_setting: null })]).values, { grip_width_setting: null, grip_type_setting: null });
assert.deepEqual(rememberedSettings([card({ grip_width_setting: 'узкий' }), card({ bench_angle_setting: '45°' })]).values, { grip_width_setting: 'узкий', bench_angle_setting: '45°' });
assert.equal(rememberedSettings([card(null), card({ equipment_instance_id: 'm1' })]), null);

// --- A program that plans «Как выполнять» ---
const PLAN = { grip_width_setting: 'узкий' };
// Nobody changed the planned card: it is passed over, so the plan stays the plan.
assert.equal(rememberedSettings([card(PLAN, { plan: PLAN })]), null);
assert.deepEqual(startingSettings({ card: PLAN, plan: PLAN, remembered: null }), PLAN, 'the first workout opens as planned');
// The grip was changed in a workout: the next workouts open with it, not with the plan.
const changed = card({ grip_width_setting: 'широкий', grip_type_setting: null }, { plan: PLAN });
const remembered = rememberedSettings([changed]);
assert.deepEqual(remembered, { values: { grip_width_setting: 'широкий', grip_type_setting: null }, plannedThen: PLAN });
assert.deepEqual(startingSettings({ card: PLAN, plan: PLAN, remembered }), { grip_width_setting: 'широкий', grip_type_setting: null }, 'as in the last workout');
// ...and stays so after a workout in which nothing was touched (its card is the copy of the plan).
assert.deepEqual(startingSettings({ card: PLAN, plan: PLAN, remembered: rememberedSettings([changed, card(PLAN, { plan: PLAN })]) }).grip_width_setting, 'широкий');
// The program is edited afterwards: what it plans now comes first.
const EDITED = { grip_width_setting: 'средний' };
assert.deepEqual(startingSettings({ card: EDITED, plan: EDITED, remembered }), { grip_width_setting: 'средний', grip_type_setting: null });
// A field the program did not plan then and plans now follows the program too.
assert.equal(startingSettings({ card: { bench_angle_setting: '30°' }, plan: { bench_angle_setting: '30°' }, remembered: rememberedSettings([card({ bench_angle_setting: '45°' })]) }).bench_angle_setting, '30°');
// Chosen in this workout (the card is not the copy of its plan any more): the card decides.
assert.deepEqual(startingSettings({ card: { grip_width_setting: null, grip_type_setting: 'обратный' }, plan: PLAN, remembered }), { grip_width_setting: null, grip_type_setting: 'обратный' });
// Until the plan is known the card stands over last time's, as it always did.
assert.deepEqual(startingSettings({ card: PLAN, plan: undefined, remembered }), { grip_width_setting: 'узкий', grip_type_setting: null });
// A card without settings takes last time's, whatever was planned for the exercise it replaced.
assert.deepEqual(startingSettings({ card: { equipment_instance_id: 'm1' }, plan: PLAN, remembered }), remembered.values);

// --- Loading: a workout of a program asks which workouts are of its program and what was planned ---
const scheduled = (workout_name, program_id) => ({ workout_name, user_program_id: `up-${program_id}`, user_programs: { program_id } });
const tables = {
  scheduled_workouts: [{ id: 'sw-open', ...scheduled('День А', 'p1') }],
  workout_sessions: [
    { id: 'open', status: 'active', started_at: '2026-12-20T10:00:00Z', ended_at: null, scheduled_workouts: scheduled('День А', 'p1') },
    { id: 'a-old', status: 'completed', started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T11:00:00Z', scheduled_workouts: scheduled('День А', 'p1') },
    { id: 'b', status: 'completed', started_at: '2026-12-05T10:00:00Z', ended_at: '2026-12-05T11:00:00Z', scheduled_workouts: scheduled('День Б', 'p1') },
    { id: 'other', status: 'completed', started_at: '2026-12-08T10:00:00Z', ended_at: '2026-12-08T11:00:00Z', scheduled_workouts: scheduled('День А', 'p2') },
    { id: 'one-off', status: 'completed', started_at: '2026-12-10T10:00:00Z', ended_at: '2026-12-10T11:00:00Z', scheduled_workouts: { workout_name: 'Разовая тренировка', user_program_id: null, user_programs: null } },
  ],
  workout_session_exercises: [
    { id: 'open-row', workout_session_id: 'open', exercise_id: 'row', position: 1, configuration: PLAN, scheduled_workout_exercises: { configuration: PLAN } },
    { id: 'open-added', workout_session_id: 'open', exercise_id: 'curl', position: 2, configuration: null, scheduled_workout_exercises: null },
    { id: 'a-row', workout_session_id: 'a-old', exercise_id: 'row', position: 1, configuration: { ...NARROW, equipment_instance_id: 'm1' }, scheduled_workout_exercises: { configuration: PLAN } },
    { id: 'b-row', workout_session_id: 'b', exercise_id: 'row', position: 1, configuration: WIDE, scheduled_workout_exercises: { configuration: null } },
    { id: 'other-row', workout_session_id: 'other', exercise_id: 'row', position: 1, configuration: { grip_width_setting: 'средний' }, scheduled_workout_exercises: null },
    { id: 'one-off-row', workout_session_id: 'one-off', exercise_id: 'row', position: 1, configuration: { grip_width_setting: 'свой', equipment_instance_id: 'm2' }, scheduled_workout_exercises: null },
  ],
  performed_sets: [
    { id: 's1', workout_session_exercise_id: 'one-off-row', set_number: 1, set_type: 'working', completed: true, weight: 40, reps: 10, result_v2: null },
  ],
};
const requests = [];
const selects = {};
function query(table) {
  const filters = [];
  let order = null;
  let limit = Infinity;
  const builder = {
    select(columns) { selects[table] = columns; return builder; },
    eq(key, value) { filters.push((row) => row[key] === value); return builder; },
    neq(key, value) { filters.push((row) => row[key] !== value); return builder; },
    in(key, values) { filters.push((row) => values.includes(row[key])); return builder; },
    order(key, { ascending = true } = {}) { order = { key, ascending }; return builder; },
    limit(count) { limit = count; return builder; },
    then(resolve, reject) {
      requests.push(table);
      let rows = tables[table].filter((row) => filters.every((test) => test(row)));
      if (order) rows = [...rows].sort((a, b) => (a[order.key] < b[order.key] ? -1 : a[order.key] > b[order.key] ? 1 : 0) * (order.ascending ? 1 : -1));
      return Promise.resolve({ data: rows.slice(0, limit), error: null }).then(resolve, reject);
    },
  };
  return builder;
}
globalThis.__memoryTest = { client: { from: query }, resilience: await import('../src/lib/requestResilience.js'), results: await import('../src/lib/exerciseResultsV2.js') };
const sessionsText = read('src/lib/workoutSessions.js');
const sessionsSource = sessionsText
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__memoryTest.client;')
  .replace("import { validateResultV2 } from './exerciseResultsV2.js';", 'const {validateResultV2}=globalThis.__memoryTest.results;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__memoryTest.resilience;')
  .replace("from './completedWorkoutTonnage.js'", `from '${new URL('../src/lib/completedWorkoutTonnage.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`);
const { getPreviousWorkout } = await import(`data:text/javascript;base64,${Buffer.from(sessionsSource).toString('base64')}`);

const found = await getPreviousWorkout(['row', 'curl'], 'open', 'sw-open');
assert.deepEqual([...requests].sort(), ['performed_sets', 'scheduled_workouts', 'workout_session_exercises', 'workout_sessions'], 'the program of the open workout is asked beside the first request');
assert.match(selects.workout_sessions, /scheduled_workouts\(workout_name, user_program_id, user_programs\(program_id\)\)/);
assert.match(selects.workout_session_exercises, /scheduled_workout_exercises\(configuration\)/);
assert.deepEqual(found.cards.get('row').map((item) => [item.configuration.grip_width_setting, item.sameProgram, item.sameWorkout]),
  [['узкий', true, true], ['широкий', true, false], ['средний', false, false], ['свой', false, false]], 'oldest first, each marked by its program and workout');
assert.deepEqual(found.cards.get('row')[0].plan, PLAN, 'what the program planned for the card then');
assert.equal(found.cards.has('curl'), false);
assert.deepEqual([...found.plans], [['open-row', PLAN], ['open-added', null]], 'the plan of every card of the open workout');
assert.deepEqual(found.sets.get('row').map((set) => [set.id, set.sameProgram]), [['s1', undefined]], 'the grey hints are of the last workout, here a one-off one');
// What the open «День А» takes: the machine of the one-off workout, the grip of the last «День А».
const taken = rememberedExecution(found.cards.get('row'), { standalone: false });
assert.equal(taken.equipmentInstanceId, 'm2');
assert.deepEqual(startingSettings({ card: PLAN, plan: found.plans.get('open-row'), remembered: taken.settings }), NARROW);

// A one-off workout asks as before: three requests, no word about programs.
requests.length = 0;
const oneOff = await getPreviousWorkout(['row'], 'open');
assert.deepEqual(requests, ['workout_sessions', 'workout_session_exercises', 'performed_sets']);
assert.equal(selects.workout_sessions, 'id, started_at, ended_at');
assert.equal(selects.workout_session_exercises, 'id, exercise_id, exercise_name_snapshot, workout_session_id, position, configuration');
assert.deepEqual(rememberedExecution(oneOff.cards.get('row'), { standalone: true }), { equipmentInstanceId: 'm2', settings: null });
assert.equal(oneOff.plans.size, 0);

// The program of the open workout could not be read: the cards open as planned, the machine is still found.
tables.scheduled_workouts.length = 0;
const unknown = await getPreviousWorkout(['row'], 'open', 'sw-open');
assert.ok(unknown.cards.get('row').every((item) => !item.sameProgram && !item.sameWorkout));
assert.equal(rememberedExecution(unknown.cards.get('row'), { standalone: false }).settings, null);

// --- Wiring ---
const screen = workoutPart('ActiveWorkout.jsx');
assert.match(screen, /import \{ rememberedExecution, startingSettings \} from '\.\.\/\.\.\/lib\/executionMemory\.js';/);
assert.match(screen, /const programScheduledWorkoutId = workout\.standalone \? null : session\.scheduledWorkoutId;/);
assert.match(screen, /const kept = rememberedExecution\(previousCards\.cards\.get\(key\), \{ standalone: workout\.standalone \}\);/);
assert.match(screen, /const settings = kept\.settings \?\? \(lastSet\?\.sameProgram && !workout\.standalone \? \{ values: parseConfigurationKey\(lastSet\.resultV2\.configuration_key \|\| 'standard'\), plannedThen: \{\} \} : null\);/,
  'results v2 sets tell the settings only of a workout of the same program');
assert.match(screen, /const plan = workout\.standalone \|\| exercise\.addedInWorkout \? null : previousCards\.plans\.get\(exercise\.id\);/);
assert.match(screen, /startingSettings\(\{ card, plan, remembered: inherited\?\.settings \}\)/);
assert.doesNotMatch(sessionsText, /from '\.\/executionMemory\.js'/, 'the loader only brings the cards; the rule lives in executionMemory.js');

// --- The stand and the documents ---
const mock = read('tests/ui/workout-mock-services.js');
assert.match(mock, /const lastCard = \(configuration\) => \(\{ configuration, plan: null, sameProgram: !standalone, sameWorkout: !standalone \}\);/);
assert.match(mock, /return \{ sets: await getPreviousWorkoutSets\(exerciseKeys\), cards, plans: new Map\(\) \};/);
assert.match(read('docs/design-system.md'), /## What a new workout remembers: the machine always, the settings in a program — December 2026 \(#290\)/);
assert.match(read('docs/user-journeys.md'), /Т16[^\n]*по программе[^\n]*разов/i);
assert.match(read('package.json'), /"test:ui-audit": "[^"]*node tests\/execution-memory\.mjs/);

console.log('Execution memory passed: a program workout takes the machine and the settings of its program, a one-off workout the machine only.');
