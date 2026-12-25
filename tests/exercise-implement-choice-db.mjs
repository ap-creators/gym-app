// Issue #178 on the server: «Снаряд» moves an exercise of a running workout to the card of the same
// movement done with another implement, and the cards of one movement carry one name.
//   * The row of the workout keeps its plan, note and sets; its settings start again.
//   * In a workout of a program the same exercise of the program and of its workouts not yet started
//     follows; a finished or running workout, another exercise and another person's rows do not.
//   * The names: the card and the copies of its catalogue name in programs and planned workouts.
// Runs both migrations on a disposable PostgreSQL (PGlite, no network).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { IMPLEMENT_FAMILIES } from '../src/lib/exerciseImplements.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const choice = read('../supabase/migrations/20261225130000_exercise_implement_choice.sql');
const rename = read('../supabase/migrations/20261225140000_exercise_names_without_implement.sql');

const db = new PGlite();
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const login = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('set role authenticated'); };
const rejects = async (promise, pattern, label) => {
  await assert.rejects(promise, (error) => { assert.match(error.message, pattern, label); return true; }, label);
};

const family = IMPLEMENT_FAMILIES.find((item) => item.name === 'Румынская тяга');
const [BARBELL, DUMBBELLS] = family.members;
const ALICE = uuid(9, 1), BOB = uuid(9, 2);
const OTHER = uuid(1, 3), RETIRED = uuid(1, 4), OWN = uuid(1, 5);
const PROGRAM_ROW = uuid(2, 1), PROGRAM_OTHER = uuid(2, 2);
const PLAN = uuid(3, 1);
// Workouts of the plan: done, running, next, skipped; and a one-off workout without a plan.
const [W_DONE, W_NOW, W_NEXT, W_SKIPPED, W_ONE_OFF, W_BOB] = [1, 2, 3, 4, 5, 6].map((n) => uuid(4, n));
const [S_DONE, S_NOW, S_ONE_OFF, S_BOB] = [1, 2, 5, 6].map((n) => uuid(5, n));
const planned = (workout, n) => uuid(6, Number(workout.slice(-1)) * 10 + n);
const [ROW, ROW_OTHER, ROW_ADDED, ROW_DONE, ROW_ONE_OFF, ROW_BOB] = [1, 2, 3, 4, 5, 6].map((n) => uuid(7, n));

try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create function public.catalog_normalize(p_text text) returns text language sql immutable set search_path to '' as $$select regexp_replace(translate(lower(btrim(coalesce(p_text,''))),'ё','е'),'[[:space:]]+',' ','g')$$;
    create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.exercises (id uuid primary key, canonical_key text unique, owner_id uuid, status text not null default 'legacy', name text not null);
    create table public.exercise_aliases (id uuid primary key default gen_random_uuid(), exercise_id uuid not null references public.exercises(id), alias text not null, language text not null, alias_type text not null);
    create table public.program_workout_exercises (id uuid primary key, exercise_id uuid references public.exercises(id), exercise_name_snapshot text, prescription_snapshot text, configuration jsonb);
    create table public.scheduled_workouts (id uuid primary key, user_program_id uuid, status text not null default 'scheduled');
    create table public.scheduled_workout_exercises (id uuid primary key, scheduled_workout_id uuid not null references public.scheduled_workouts(id), source_program_workout_exercise_id uuid, exercise_id uuid, exercise_name_snapshot text, prescription_snapshot text, configuration jsonb);
    create table public.workout_sessions (id uuid primary key, user_id uuid not null, scheduled_workout_id uuid, status text not null default 'active');
    create table public.workout_session_exercises (id uuid primary key, workout_session_id uuid not null references public.workout_sessions(id), source_scheduled_workout_exercise_id uuid, exercise_id uuid, note text, exercise_name_snapshot text, prescription_snapshot text, configuration jsonb, replaced_from jsonb);
    create table public.performed_sets (id serial primary key, workout_session_exercise_id uuid not null, weight numeric, reps int, completed boolean);
    grant usage on schema public, auth to authenticated;
    grant select, update on all tables in schema public to authenticated;`);
  await db.exec(`insert into public.exercises (id, canonical_key, owner_id, status, name) values
      ('${BARBELL.id}', '${BARBELL.key}', null, 'legacy', '${BARBELL.was}'),
      ('${DUMBBELLS.id}', '${DUMBBELLS.key}', null, 'legacy', '${DUMBBELLS.was}'),
      ('${OTHER}', 'rebuild_legs_115', null, 'legacy', 'Разгибания ног в рычажном тренажёре'),
      ('${RETIRED}', 'old_rdl', null, 'retired', 'Румынская тяга (старая)'),
      ('${OWN}', null, '${ALICE}', 'legacy', '${BARBELL.was}');
    insert into public.program_workout_exercises (id, exercise_id, exercise_name_snapshot, prescription_snapshot, configuration) values
      ('${PROGRAM_ROW}', '${BARBELL.id}', '${BARBELL.was}', '3×8', '{"grip":"прямой"}'),
      ('${PROGRAM_OTHER}', '${OTHER}', 'Разгибания', '3×12', null);
    insert into public.scheduled_workouts (id, user_program_id, status) values
      ('${W_DONE}', '${PLAN}', 'completed'), ('${W_NOW}', '${PLAN}', 'scheduled'), ('${W_NEXT}', '${PLAN}', 'scheduled'),
      ('${W_SKIPPED}', '${PLAN}', 'skipped'), ('${W_ONE_OFF}', null, 'scheduled'), ('${W_BOB}', '${uuid(3, 2)}', 'scheduled');
    insert into public.scheduled_workout_exercises (id, scheduled_workout_id, source_program_workout_exercise_id, exercise_id, exercise_name_snapshot, prescription_snapshot, configuration)
      select ('60000000-0000-4000-8000-' || lpad((right(w.id::text, 1)::int * 10 + 1)::text, 12, '0'))::uuid, w.id, '${PROGRAM_ROW}'::uuid, '${BARBELL.id}'::uuid, '${BARBELL.was}', '3×8', '{"grip":"прямой"}'::jsonb
      from public.scheduled_workouts w where w.user_program_id is not null
      union all
      select ('60000000-0000-4000-8000-' || lpad((right(w.id::text, 1)::int * 10 + 2)::text, 12, '0'))::uuid, w.id, '${PROGRAM_OTHER}'::uuid, '${OTHER}'::uuid, 'Разгибания', '3×12', null::jsonb
      from public.scheduled_workouts w where w.user_program_id = '${PLAN}';
    insert into public.workout_sessions (id, user_id, scheduled_workout_id, status) values
      ('${S_DONE}', '${ALICE}', '${W_DONE}', 'completed'), ('${S_NOW}', '${ALICE}', '${W_NOW}', 'active'),
      ('${S_ONE_OFF}', '${ALICE}', '${W_ONE_OFF}', 'active'), ('${S_BOB}', '${BOB}', '${W_BOB}', 'active');
    insert into public.workout_session_exercises (id, workout_session_id, source_scheduled_workout_exercise_id, exercise_id, note, exercise_name_snapshot, prescription_snapshot, configuration) values
      ('${ROW}', '${S_NOW}', '${planned(W_NOW, 1)}', '${BARBELL.id}', 'спина прямая', '${BARBELL.was}', '3×8', '{"grip":"прямой"}'),
      ('${ROW_OTHER}', '${S_NOW}', '${planned(W_NOW, 2)}', '${OTHER}', null, 'Разгибания', '3×12', null),
      ('${ROW_ADDED}', '${S_NOW}', null, '${BARBELL.id}', null, '${BARBELL.was}', null, null),
      ('${ROW_DONE}', '${S_DONE}', '${planned(W_DONE, 1)}', '${BARBELL.id}', null, '${BARBELL.was}', '3×8', '{"grip":"прямой"}'),
      ('${ROW_ONE_OFF}', '${S_ONE_OFF}', null, '${BARBELL.id}', null, '${BARBELL.was}', null, '{"grip":"прямой"}'),
      ('${ROW_BOB}', '${S_BOB}', '${planned(W_BOB, 1)}', '${BARBELL.id}', null, '${BARBELL.was}', '3×8', null);
    insert into public.performed_sets (workout_session_exercise_id, weight, reps, completed) values ('${ROW}', 60, 8, true);`);

  // --- The names -------------------------------------------------------------------------------------
  await db.exec(rename);
  const names = async () => Object.fromEntries((await q('select id, name from public.exercises')).map((row) => [row.id, row.name]));
  assert.deepEqual(await names(), { [BARBELL.id]: family.name, [DUMBBELLS.id]: family.name, [OTHER]: 'Разгибания ног в рычажном тренажёре', [RETIRED]: 'Румынская тяга (старая)', [OWN]: BARBELL.was },
    'the two cards carry the name of the movement; another card, a retired one and an own exercise keep theirs');
  assert.equal((await q('select exercise_name_snapshot v from public.program_workout_exercises where id=$1', [PROGRAM_ROW]))[0].v, family.name, 'a program shows the copy first: it follows the card');
  assert.equal((await q('select exercise_name_snapshot v from public.program_workout_exercises where id=$1', [PROGRAM_OTHER]))[0].v, 'Разгибания', 'a name a person worded stays');
  assert.deepEqual((await q('select distinct exercise_name_snapshot v from public.scheduled_workout_exercises where exercise_id=$1', [BARBELL.id])).map((row) => row.v), [family.name]);
  assert.deepEqual((await q('select distinct exercise_name_snapshot v from public.workout_session_exercises where exercise_id=$1', [BARBELL.id])).map((row) => row.v), [BARBELL.was], 'a workout says what was written then');
  const renamedOnce = await q('select id, name from public.exercises order by id');
  const hiddenOnce = await q('select exercise_id, alias, alias_type from public.exercise_aliases order by exercise_id, alias');
  await db.exec(rename);
  assert.deepEqual(await q('select id, name from public.exercises order by id'), renamedOnce, 'the second run changes nothing');
  assert.deepEqual(await q('select exercise_id, alias, alias_type from public.exercise_aliases order by exercise_id, alias'), hiddenOnce, 'nor adds a hidden name twice');

  // A program of the catalogue names its exercises: the name a card had still means that card, and
  // the name of the movement its first card; a name of two cards is never guessed.
  const meant = async (name) => (await q('select public.resolve_catalog_exercise($1) v', [name]))[0].v;
  const first = family.members.find((member) => member.was === family.name) ?? family.members[0];
  assert.equal(await meant(BARBELL.was), BARBELL.id, 'the name a card had');
  assert.equal(await meant(DUMBBELLS.was), DUMBBELLS.id);
  assert.equal(await meant(`  ${DUMBBELLS.was.toUpperCase()} `), DUMBBELLS.id, 'whatever the case and the spaces');
  assert.equal(await meant(family.name), first.id, 'the name of the movement: its first card');
  assert.equal(await meant('Разгибания ног в рычажном тренажёре'), OTHER, 'a card with a name of its own, as before');
  assert.equal(await meant('Румынская тяга (старая)'), null, 'a retired card is not offered');
  assert.equal(await meant('Такого упражнения нет'), null);
  await db.query("insert into public.exercise_aliases (exercise_id, alias, language, alias_type) values ($1, $2, 'ru', 'legacy')", [OTHER, DUMBBELLS.was]);
  assert.equal(await meant(DUMBBELLS.was), null, 'a name two cards had is never guessed');
  await db.query('delete from public.exercise_aliases where exercise_id = $1', [OTHER]);

  // --- «Снаряд» ----------------------------------------------------------------------------------------
  await db.exec(choice);
  const change = (row, exercise, configuration = {}) => q('select public.change_session_exercise_implement($1,$2,$3::jsonb) value', [row, exercise, JSON.stringify(configuration)]);
  const row = async (table, id) => (await q(`select exercise_id, exercise_name_snapshot name, prescription_snapshot plan, configuration from public.${table} where id=$1`, [id]))[0];

  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  await db.exec('set role authenticated');
  await rejects(change(ROW, DUMBBELLS.id), /Authentication required/, 'nobody signed in');
  await login(BOB);
  await rejects(change(ROW, DUMBBELLS.id), /not found or access denied/, 'another person\'s workout');
  await login(ALICE);
  await rejects(change(ROW_DONE, DUMBBELLS.id), /not found or access denied/, 'a finished workout is corrected in its editor, not here');
  await rejects(change(ROW, RETIRED), /shared base not found/, 'a retired card is never chosen');
  await rejects(change(ROW, OWN), /shared base not found/, 'an own exercise is not an implement of a card of the base');
  await rejects(change(ROW, DUMBBELLS.id, ['x']), /Settings must be an object/, 'the settings are an object');
  assert.equal((await row('workout_session_exercises', ROW)).exercise_id, BARBELL.id, 'a refused change leaves the row as it was');

  await change(ROW, DUMBBELLS.id, {});
  assert.deepEqual(await row('workout_session_exercises', ROW), { exercise_id: DUMBBELLS.id, name: family.name, plan: '3×8', configuration: {} }, 'the row is the other card; its plan stays, its settings start again');
  assert.equal((await q('select note from public.workout_session_exercises where id=$1', [ROW]))[0].note, 'спина прямая', 'the note stays');
  assert.deepEqual(await q('select weight::int, reps, completed from public.performed_sets where workout_session_exercise_id=$1', [ROW]), [{ weight: 60, reps: 8, completed: true }], 'the sets already done stay with the row');
  assert.equal((await row('workout_session_exercises', ROW_OTHER)).exercise_id, OTHER, 'another exercise of the workout');
  assert.equal((await row('workout_session_exercises', ROW_ADDED)).exercise_id, BARBELL.id, 'the same card added a second time is its own row');
  // The program remembers the choice for the workouts still to do.
  assert.deepEqual(await row('program_workout_exercises', PROGRAM_ROW), { exercise_id: DUMBBELLS.id, name: family.name, plan: '3×8', configuration: {} });
  assert.equal((await row('program_workout_exercises', PROGRAM_OTHER)).exercise_id, OTHER);
  assert.equal((await row('scheduled_workout_exercises', planned(W_NEXT, 1))).exercise_id, DUMBBELLS.id, 'the next workout opens with what was used last');
  assert.deepEqual((await row('scheduled_workout_exercises', planned(W_NEXT, 1))).configuration, {});
  assert.equal((await row('scheduled_workout_exercises', planned(W_NEXT, 2))).exercise_id, OTHER);
  assert.equal((await row('scheduled_workout_exercises', planned(W_DONE, 1))).exercise_id, BARBELL.id, 'a finished workout keeps what it was done with');
  assert.equal((await row('scheduled_workout_exercises', planned(W_NOW, 1))).exercise_id, BARBELL.id, 'the plan of the running workout is its past: the row of the workout holds the choice');
  assert.equal((await row('scheduled_workout_exercises', planned(W_SKIPPED, 1))).exercise_id, BARBELL.id, 'a skipped workout is not planned again');
  assert.equal((await row('scheduled_workout_exercises', planned(W_BOB, 1))).exercise_id, BARBELL.id, 'another person\'s plan');
  assert.equal((await row('workout_session_exercises', ROW_BOB)).exercise_id, BARBELL.id);

  // The same choice again changes nothing; a card with an axis of its own starts with the implement.
  await change(ROW, DUMBBELLS.id, { 'variation:Пятки': 'на полу' });
  assert.deepEqual((await row('workout_session_exercises', ROW)).configuration, {}, 'the same card: the settings are changed as settings, not here');
  await change(ROW_ONE_OFF, DUMBBELLS.id, { 'variation:Отягощение': 'гантели' });
  assert.deepEqual(await row('workout_session_exercises', ROW_ONE_OFF), { exercise_id: DUMBBELLS.id, name: family.name, plan: null, configuration: { 'variation:Отягощение': 'гантели' } }, 'a one-off workout has no plan to change');
  // An exercise added during the workout changes only itself.
  await change(ROW_ADDED, DUMBBELLS.id);
  assert.equal((await row('workout_session_exercises', ROW_ADDED)).exercise_id, DUMBBELLS.id);
  // And back: the program follows again.
  await change(ROW, BARBELL.id);
  assert.equal((await row('program_workout_exercises', PROGRAM_ROW)).exercise_id, BARBELL.id);
  assert.equal((await row('scheduled_workout_exercises', planned(W_NEXT, 1))).exercise_id, BARBELL.id);

  await db.exec('reset role');
  assert.deepEqual((await q("select has_function_privilege('anon', 'public.change_session_exercise_implement(uuid,uuid,jsonb)', 'execute') anon, has_function_privilege('authenticated', 'public.change_session_exercise_implement(uuid,uuid,jsonb)', 'execute') signed"))[0], { anon: false, signed: true });
} finally {
  await db.close();
}

assert.match(read('../package.json'), /"test:catalog-db": "[^"]*node tests\/exercise-implements\.mjs && node tests\/exercise-implement-choice-db\.mjs/);
console.log('«Снаряд» on the server: the row moves to the card of the implement with its plan, note and sets; the program remembers; the names of a movement are one.');
