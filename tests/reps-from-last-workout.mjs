// Issue #362: the repetitions of a set come from the last workout, not from the plan of the program, and
// an exercise put in place of another one during the workout does not take the plan of the one that left.
//
// A started workout used to hold the planned repetitions as if they were typed, so the grey value of the
// last workout was never seen, and after a replacement the card showed the plan of the old exercise.
// Now the server leaves the field empty and the app shows in grey: last time's repetitions; without a
// last time, the plan; after a replacement, nothing of the plan.
// What the person sees is walked by the tester (the paths Т19 and Т30).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fillEmptyFromHints, plannedAmount, rowHints } from '../src/lib/previousWorkoutHints.js';
import { createBackend } from './smoke/backend.mjs';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// ---- What a row shows in grey.
const planned = { plannedReps: 12 };
const fromProgram = { name: 'Румынская тяга', replacedFrom: null };
const putInPlace = { name: 'Ягодичный мост', replacedFrom: { exerciseId: 'deadlift', name: 'Румынская тяга' } };
assert.equal(plannedAmount(fromProgram, planned), 12, 'the plan of the exercise the program put on the card');
assert.equal(plannedAmount(putInPlace, planned), null, 'no plan for an exercise put in its place');
assert.equal(plannedAmount(fromProgram, { plannedReps: null }), null, 'a set added in the workout has no plan');
assert.equal(plannedAmount(null, planned), 12);

const lastTime = { weight: '40', reps: '10' };
// From the second workout on: last time's repetitions, whatever the program planned.
assert.deepEqual(rowHints(lastTime, plannedAmount(fromProgram, planned)), { weight: '40', reps: '10' });
// The first workout: the plan.
assert.deepEqual(rowHints(null, plannedAmount(fromProgram, planned)), { weight: '', reps: '12' });
// After a replacement: the last time of the new exercise, and without one nothing at all.
assert.deepEqual(rowHints(lastTime, plannedAmount(putInPlace, planned)), { weight: '40', reps: '10' });
assert.deepEqual(rowHints(null, plannedAmount(putInPlace, planned)), { weight: '', reps: '' });
// ✓ records what the row shows, so a replaced exercise never done before has nothing to record.
assert.deepEqual(fillEmptyFromHints({ weight: '', reps: '' }, rowHints(null, plannedAmount(fromProgram, planned))), { weight: '', reps: '12' });
const empty = { weight: '', reps: '' };
assert.equal(fillEmptyFromHints(empty, rowHints(null, plannedAmount(putInPlace, planned))), empty);

// ---- The row reads the plan through that rule, and takes the exercise it is a row of.
const row = workoutPart('SetRow.jsx');
assert.match(row, /import \{ fillEmptyFromHints, plannedAmount, rowHints \} from '\.\.\/\.\.\/lib\/previousWorkoutHints\.js';/);
assert.match(row, /const hints=rowHints\(previous,plannedAmount\(exercise,set\)\);/);
assert.doesNotMatch(row, /rowHints\(previous,set\.plannedReps\)/);
// «Вернуть» brings the exercise back as the server keeps it, with `replacedFrom` of the step before.
assert.match(read('src/lib/workoutSessions.js'), /replacedFrom: replacedFrom\(row, exerciseNames\),/);

// ---- The migration: the two functions, each changed in one place.
const migrations = readdirSync('supabase/migrations').filter((name) => name.endsWith('.sql')).sort();
const newestWith = (text) => read(`supabase/migrations/${migrations.filter((name) => read(`supabase/migrations/${name}`).includes(text)).at(-1)}`);
const functionBody = (sql, name) => { const from = sql.indexOf(`function public.${name}(`); return sql.slice(from, sql.indexOf('$function$;', from)); };
const start = functionBody(newestWith('function public.start_workout('), 'start_workout');
assert.match(start, /insert into public\.performed_sets\(workout_session_exercise_id,source_scheduled_set_id,set_number,set_type,planned_reps\)\n\s+values\(v_session_exercise_id,v_set\.source_id,v_set\.set_number,'working',v_set\.planned_reps\);/);
assert.doesNotMatch(start, /planned_reps,reps\)|v_set\.planned_reps,v_set\.planned_reps/, 'the plan is not written as a result');
// The rest of start_workout is the live function of the schema snapshot, word for word.
const snapshot = read('tests/fixtures/catalog-live-schema-20261015.json');
const liveStart = JSON.parse(`"${snapshot.match(/"sql": "(CREATE OR REPLACE FUNCTION public\.start_workout\((?:[^"\\]|\\.)*)"/)[1]}"`);
const sameBut = (text) => text.replace(/\s+/g, ' ').toLowerCase().replace(',planned_reps,reps)', ',planned_reps)').replace(",v_set.planned_reps,v_set.planned_reps);", ',v_set.planned_reps);');
assert.equal(sameBut(`create or replace ${start}`).trim(), sameBut(liveStart.slice(0, liveStart.indexOf('$function$\n', liveStart.indexOf('begin')))).trim(), 'nothing else in start_workout changed');
const mark = functionBody(newestWith('function public.mark_scheduled_workout_completed('), 'mark_scheduled_workout_completed');
assert.match(mark, /select ps\.id, ps\.reps, ps\.planned_reps, ps\.set_number, e\.exercise_id, e\.exercise_name_snapshot/);
assert.match(mark, /v_result_reps:=coalesce\(v_previous\.reps,v_row\.reps,v_row\.planned_reps\);/);

// ---- On the tester's copy of the server.
const backend = await createBackend();
try {
  assert.deepEqual(backend.problems, [], 'every file of the schema and every migration applies to the copy');
  const ask = (userId, request) => backend.handle(userId, request);
  const signUp = async (email) => (await ask(null, { kind: 'auth', action: 'signUp', email, password: randomBytes(9).toString('base64url'), data: { display_name: email.split('@')[0] } })).data.user.id;
  const cardId = async (key) => (await backend.rows("select id from exercises where canonical_key = $1 and owner_id is null and status <> 'retired'", [key]))[0]?.id ?? assert.fail(`No card ${key} in the base`);
  const squat = await cardId('rebuild_legs_2');
  const lunges = await cardId('rebuild_legs_23');
  const program = { name: 'Повторы', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 1, schedule_mode: 'custom',
    weeks: [{ workouts: [{ name: 'Ноги', rest_days_after: 1, exercises: [
      { exercise_id: squat, exercise_name_snapshot: 'Приседания', prescription_snapshot: '3×8', sets: [{ reps: 8 }, { reps: 8 }, { reps: 6 }] },
      { exercise_id: lunges, exercise_name_snapshot: 'Выпады', prescription_snapshot: '2×12', sets: [{ reps: 12 }, { reps: 12 }] },
    ] }] }] };
  const today = (await backend.rows('select current_date::text as day'))[0].day;
  const firstWorkoutOf = async (userId) => {
    const created = await ask(userId, { kind: 'rpc', name: 'create_program_with_schedule', args: { p_program: program } });
    assert.equal(created.error, null);
    assert.equal((await ask(userId, { kind: 'rpc', name: 'start_program', args: { p_program_id: created.data, p_start_date: today } })).error, null);
    return (await backend.rows('select sw.id from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.sequence_number limit 1', [userId]))[0].id;
  };
  const setsOf = (sessionId) => backend.rows(`select ps.reps, ps.planned_reps as planned, ps.weight::float8 as weight, ps.completed
    from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id
    where e.workout_session_id = $1 order by e.position, ps.set_number`, [sessionId]);

  // «Начать»: the plan is kept as the plan, and nothing stands in the field of what was done.
  const anna = await signUp('anna@reps.test');
  const started = await ask(anna, { kind: 'rpc', name: 'start_workout', args: { p_scheduled_workout_id: await firstWorkoutOf(anna) } });
  assert.equal(started.error, null);
  const fresh = await setsOf(started.data);
  assert.deepEqual(fresh.map((set) => set.planned), [8, 8, 6, 12, 12], 'the plan of every set');
  assert.deepEqual(fresh.map((set) => set.reps), [null, null, null, null, null], 'no repetitions before the person records them');
  assert.ok(fresh.every((set) => set.weight === null && !set.completed));

  // «Отметить выполненной» without a workout before it: every set is recorded with its plan, as before.
  const boris = await signUp('boris@reps.test');
  const marked = await ask(boris, { kind: 'rpc', name: 'mark_scheduled_workout_completed', args: { p_scheduled_workout_id: await firstWorkoutOf(boris), p_completed_on: today } });
  assert.equal(marked.error, null);
  const done = await setsOf(marked.data);
  assert.deepEqual(done.map((set) => [set.reps, set.completed]), [[8, true], [8, true], [6, true], [12, true], [12, true]], 'a workout marked done holds the plan as its result');
} finally { await backend.close(); }

assert.match(read('package.json'), /node tests\/reps-from-last-workout\.mjs/);
assert.match(read('docs/design-system.md'), /Repetitions from the last workout — December 2026 \(#362\)/);
console.log('repetitions from the last workout: ok');
