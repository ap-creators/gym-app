// Replacing an exercise during a workout, on the tester's copy of the server (#202, #279).
// The row of the workout remembers the exercise it had before a replacement (replaced_from), and the
// person's client can ask which exercises they have a completed set of (performed_exercise_ids).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createBackend } from './smoke/backend.mjs';

const backend = await createBackend();
assert.deepEqual(backend.problems, [], 'every file of the schema and every migration applies to the copy');
const ask = (userId, request) => backend.handle(userId, request);
const secret = () => randomBytes(9).toString('base64url');
const signUp = async (email) => (await ask(null, { kind: 'auth', action: 'signUp', email, password: secret(), data: { display_name: email.split('@')[0] } })).data.user.id;
const anna = await signUp('anna@replace.test');
const boris = await signUp('boris@replace.test');

const exerciseId = async (name) => (await backend.rows("select id from exercises where name = $1 and owner_id is null and status <> 'retired'", [name]))[0]?.id ?? assert.fail(`No «${name}» in the base`);
const legPress = await exerciseId('Жим ногами в наклонном тренажёре (в две ноги)');
// Issue #178: the cards of one movement share its name, so such a card is taken by its key.
const cardId = async (key) => (await backend.rows("select id from exercises where canonical_key = $1 and owner_id is null and status <> 'retired'", [key]))[0]?.id ?? assert.fail(`No card ${key} in the base`);
const squat = await cardId('rebuild_legs_2');   // «Приседания», a barbell on the shoulders
const lunges = await cardId('rebuild_legs_23'); // «Выпады вперёд»

// A program of one workout with two exercises, started today.
const program = { name: 'Замена', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 1, schedule_mode: 'custom',
  weeks: [{ workouts: [{ name: 'Ноги', rest_days_after: 1, exercises: [
    { exercise_id: legPress, exercise_name_snapshot: 'Жим ногами', prescription_snapshot: '3×10', sets: [{ reps: 10 }] },
    { exercise_id: squat, exercise_name_snapshot: 'Приседания', prescription_snapshot: '3×8', sets: [{ reps: 8 }] },
  ] }] }] };
const created = await ask(anna, { kind: 'rpc', name: 'create_program_with_schedule', args: { p_program: program } });
assert.equal(created.error, null);
const today = (await backend.rows('select current_date::text as day'))[0].day;
assert.equal((await ask(anna, { kind: 'rpc', name: 'start_program', args: { p_program_id: created.data, p_start_date: today } })).error, null);
const [{ id: scheduledId }] = await backend.rows('select sw.id from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.sequence_number limit 1', [anna]);
const started = await ask(anna, { kind: 'rpc', name: 'start_workout', args: { p_scheduled_workout_id: scheduledId } });
assert.equal(started.error, null);

const COLUMNS = 'id, exercise_id, exercise_name_snapshot, prescription_snapshot, note, configuration, replaced_from';
const rowsOf = async (userId) => (await ask(userId, { kind: 'query', table: 'workout_session_exercises', action: 'select', select: COLUMNS, order: [{ column: 'position', ascending: true }] })).data;
const update = (userId, id, values) => ask(userId, { kind: 'query', table: 'workout_session_exercises', action: 'update', values, filters: [{ column: 'id', op: 'eq', value: id }], select: COLUMNS });
const performed = async (userId) => { const answer = await ask(userId, { kind: 'rpc', name: 'performed_exercise_ids', args: {} }); assert.equal(answer.error, null); return (answer.data ?? []).map((row) => String(row?.performed_exercise_ids ?? row?.exercise_id ?? row)).sort(); };

const [first, second] = await rowsOf(anna);
assert.deepEqual([first.exercise_id, second.exercise_id], [legPress, squat]);
assert.equal(first.replaced_from, null, 'A row that was never replaced remembers nothing');
assert.deepEqual(await rowsOf(boris), [], 'Another person does not read the workout');

// ---- What the person has done: only exercises with a completed set, only their own.
assert.deepEqual(await performed(anna), [], 'A started workout without a ticked set is not «done»');
const ticked = await ask(anna, { kind: 'query', table: 'performed_sets', action: 'update', values: { weight: 100, reps: 10, completed: true, completed_at: new Date().toISOString() },
  filters: [{ column: 'workout_session_exercise_id', op: 'eq', value: first.id }], select: 'id' });
assert.equal(ticked.error, null);
assert.equal(ticked.data.length, 1);
assert.deepEqual(await performed(anna), [legPress], 'The exercise with a completed set');
assert.deepEqual(await performed(boris), [], 'Nothing of another person');
const anonymous = await ask(null, { kind: 'rpc', name: 'performed_exercise_ids', args: {} });
assert.ok(anonymous.error || (anonymous.data ?? []).length === 0, 'Nor for somebody who is not signed in');

// ---- A replacement keeps the exercise that leaves, as the app writes it.
const original = { exercise_id: second.exercise_id, exercise_name_snapshot: second.exercise_name_snapshot, prescription_snapshot: second.prescription_snapshot, note: second.note, configuration: second.configuration };
const replaced = await update(anna, second.id, { exercise_id: lunges, exercise_name_snapshot: null, prescription_snapshot: null, note: null, configuration: null, replaced_from: original });
assert.equal(replaced.error, null);
assert.deepEqual([replaced.data[0].exercise_id, replaced.data[0].replaced_from.exercise_id], [lunges, squat]);
assert.deepEqual((await update(boris, second.id, { replaced_from: null })).data, [], 'Another person changes nothing');
for (const wrong of ['text', [squat], 5]) {
  const refused = await update(anna, second.id, { replaced_from: wrong });
  assert.match(refused.error?.message ?? '', /replaced_from_check/, `replaced_from holds an object, not ${JSON.stringify(wrong)}`);
}
// ---- A second replacement keeps the step in between with the first one inside it, so «Вернуть» goes
// one step back at a time (the owner's choice).
const between = { exercise_id: lunges, exercise_name_snapshot: null, prescription_snapshot: null, note: null, configuration: null, replaced_from: original };
const again = await update(anna, second.id, { exercise_id: legPress, exercise_name_snapshot: null, prescription_snapshot: null, note: null, configuration: null, replaced_from: between });
assert.equal(again.error, null);
assert.deepEqual([again.data[0].exercise_id, again.data[0].replaced_from.exercise_id, again.data[0].replaced_from.replaced_from.exercise_id], [legPress, lunges, squat]);
const stepBack = (await rowsOf(anna))[1].replaced_from;
const oneBack = await update(anna, second.id, { ...stepBack, replaced_from: stepBack.replaced_from ?? null });
assert.equal(oneBack.error, null);
assert.deepEqual([oneBack.data[0].exercise_id, oneBack.data[0].replaced_from.exercise_id], [lunges, squat], 'One step back, and the first exercise is still remembered');
const kept = (await rowsOf(anna))[1].replaced_from;
const back = await update(anna, second.id, { ...kept, replaced_from: kept.replaced_from ?? null });
assert.equal(back.error, null);
assert.deepEqual({ ...back.data[0], id: undefined }, { ...second, id: undefined }, 'The row is as it was before the replacement');

console.log('exercise replacement on the server copy: ok');
await backend.close();
