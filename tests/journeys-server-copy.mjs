// Issue #213: the journeys of the tester (tests/smoke/journeys.mjs) run on its own copy of the
// server. The copy is worth something only while it is the twin of the real one, so this check
// builds it and compares it with what the real database answered on the day of the snapshot:
// every table, function, trigger and access rule, by short marks
// (tests/fixtures/live-schema-fingerprint-*.json, taken with FINGERPRINT_QUERIES of database.mjs).
// Then it asks the copy the way the app does and looks at the answers a person depends on:
// one's own rows come back, somebody else's do not.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createBackend } from './smoke/backend.mjs';
import { fingerprint } from './smoke/database.mjs';

const live = JSON.parse(readFileSync('tests/fixtures/live-schema-fingerprint-20261218.json', 'utf8'));
const backend = await createBackend();
assert.deepEqual(backend.problems, [], 'every file of the schema and every migration applies to the copy');

// ---- The twin of the real database.
// On the real server only, and nothing of the app goes there: the tables and the function of the
// Telegram bot, and a table of own exercises that was replaced long ago.
const NOT_COPIED = [/^telegram_issue_/, /^user_exercises[=/]/, /^gym_telegram_append_image\//];
const copy = await fingerprint(backend.db);
// This PR's migration is intentionally not applied to production. Keep the real snapshot intact;
// check the two new RPCs separately until a post-deploy fingerprint is captured.
const pendingFunctions = [/^add_completed_workout_exercises\/2=/, /^resume_completed_workout\/1=/];
for (const pattern of pendingFunctions) assert.ok(copy.functions.some(mark => pattern.test(mark)), 'new RPC exists on the copy');
for (const kind of ['tables', 'functions', 'triggers', 'policies', 'storage_policies']) {
  assert.ok(live[kind].length > 10, `${kind}: the snapshot of the real database is there`);
  assert.deepEqual(copy[kind].filter(mark => kind !== 'functions' || !pendingFunctions.some(pattern => pattern.test(mark)) || live[kind].includes(mark)), live[kind].filter((mark) => !NOT_COPIED.some((pattern) => pattern.test(mark))), `${kind}: the copy and the real database are the same`);
}

// ---- The base of exercises a person chooses from.
const [base] = await backend.rows("select count(*)::int as total, count(distinct source_sheet)::int as sheets from exercises where owner_id is null and status <> 'retired'");
assert.ok(base.total >= 300 && base.sheets === 5, `the five sheets of exercises are loaded (${base.total} of ${base.sheets})`);

// ---- Accounts.
const secret = () => randomBytes(9).toString('base64url');
const ask = (userId, request) => backend.handle(userId, request);
const signUp = async (email, password) => (await ask(null, { kind: 'auth', action: 'signUp', email, password, data: { display_name: email.split('@')[0] } }));
const anna = { email: 'anna@copy.test', password: secret() };
const boris = { email: 'boris@copy.test', password: secret() };
const annaId = (await signUp(anna.email, anna.password)).data.user.id;
const borisId = (await signUp(boris.email, boris.password)).data.user.id;
assert.match(annaId, /^[0-9a-f-]{36}$/);
assert.equal((await signUp(anna.email, secret())).error.message, 'User already registered');
assert.equal((await signUp('short@copy.test', '12345')).error.message, 'Password should be at least 6 characters.');
assert.equal((await ask(null, { kind: 'auth', action: 'signIn', email: anna.email, password: secret() })).error.message, 'Invalid login credentials');
assert.equal((await ask(null, { kind: 'auth', action: 'signIn', email: anna.email.toUpperCase(), password: anna.password })).data.user.id, annaId, 'the letter case of an address does not matter');
// The profile is made by the trigger of the database, as on the real server.
const profile = await ask(annaId, { kind: 'query', table: 'profiles', action: 'select', select: 'id, display_name, plan_code', filters: [{ column: 'id', op: 'eq', value: annaId }], single: 'maybe' });
assert.deepEqual(profile.data, { id: annaId, display_name: 'anna', plan_code: 'free' });

// ---- A program through the real server function, then the access rules.
const program = { name: 'Проверка копии', week_count: 1, structure_mode: 'cycle', cycle_repeat_count: 2, schedule_mode: 'custom',
  weeks: [{ workouts: [{ name: 'A', rest_days_after: 1, exercises: [{ exercise_id: null, exercise_name_snapshot: 'Жим', prescription_snapshot: '3×10', sets: [{ reps: 10 }] }] }] }] };
const created = await ask(annaId, { kind: 'rpc', name: 'create_program_with_schedule', args: { p_program: program } });
assert.equal(created.error, null);
const programId = created.data;
const programs = (userId) => ask(userId, { kind: 'query', table: 'programs', action: 'select', select: 'id, name, program_weeks(id, program_workouts(name))', order: [{ column: 'created_at', ascending: false }] });
assert.deepEqual((await programs(annaId)).data.map((row) => [row.name, row.program_weeks[0].program_workouts[0].name]), [['Проверка копии', 'A']], 'the owner reads the program with what is inside it');
assert.deepEqual((await programs(borisId)).data, [], 'another person does not see it');
assert.ok((await programs(null)).error || (await programs(null)).data.length === 0, 'nor does somebody who is not signed in');
const stolen = await ask(borisId, { kind: 'query', table: 'programs', action: 'update', values: { name: 'Чужая' }, filters: [{ column: 'id', op: 'eq', value: programId }], select: '*' });
assert.deepEqual(stolen.data, [], 'another person changes nothing');
assert.equal((await backend.rows('select name from programs where id = $1', [programId]))[0].name, 'Проверка копии');
const renamed = await ask(annaId, { kind: 'query', table: 'programs', action: 'update', values: { description: 'Для проверки' }, filters: [{ column: 'id', op: 'eq', value: programId }], select: 'id, description', single: 'single' });
assert.deepEqual(renamed.data, { id: programId, description: 'Для проверки' });

// ---- The shapes of requests the app uses: a count with a page, a filter through a link, an upsert, «one row».
const page = await ask(annaId, { kind: 'query', table: 'exercises', action: 'select', select: 'id, name', count: 'exact', filters: [{ column: 'owner_id', op: 'is', value: null }], order: [{ column: 'name', ascending: true }], range: [0, 1] });
assert.equal(page.data.length, 2);
assert.equal(page.count, base.total, 'the count is of the whole list, not of the page');
const today = (await backend.rows('select current_date::text as day'))[0].day;
const joined = () => ask(annaId, { kind: 'query', table: 'scheduled_workouts', action: 'select', select: 'workout_name, scheduled_date, user_programs!inner(status)', filters: [{ foreign: 'user_programs', column: 'status', op: 'eq', value: 'active' }], order: [{ column: 'sequence_number', ascending: true }] });
assert.deepEqual((await joined()).data, [], 'nothing is planned before the program starts');
assert.equal((await ask(annaId, { kind: 'rpc', name: 'start_program', args: { p_program_id: programId, p_start_date: today } })).error, null);
assert.deepEqual((await joined()).data.map((row) => [row.workout_name, row.scheduled_date, row.user_programs.status]), [['A', today, 'active'], ['A', (await backend.rows("select (current_date + 2)::text as day"))[0].day, 'active']], 'two cycles, a day of rest between');
for (const theme of ['dark', 'light']) await ask(annaId, { kind: 'query', table: 'user_app_settings', action: 'upsert', values: { user_id: annaId, theme }, onConflict: 'user_id', select: '*', single: 'single' });
assert.deepEqual(await backend.rows('select theme from user_app_settings where user_id = $1', [annaId]), [{ theme: 'light' }], 'an upsert keeps one row');
const none = await ask(annaId, { kind: 'query', table: 'nutrition_targets', action: 'select', select: '*', single: 'single' });
assert.deepEqual([none.status, none.error.code], [406, 'PGRST116']);
assert.equal((await ask(annaId, { kind: 'query', table: 'nutrition_targets', action: 'select', select: '*', single: 'maybe' })).data, null);
assert.equal((await ask(annaId, { kind: 'rpc', name: 'no_such_function', args: {} })).error.code, 'PGRST202');
assert.equal((await ask(annaId, { kind: 'query', table: 'no_such_table', action: 'select', select: '*' })).error.code, 'PGRST205');
// A refusal of a server function comes with its own words, the way the app shows them.
const future = await ask(annaId, { kind: 'rpc', name: 'start_program', args: { p_program_id: programId, p_start_date: today } });
assert.ok(future.error?.message, 'a second start of the same program is refused');

// ---- Files: a folder of one's own, the size and the kind of a file.
const upload = (userId, path, contentType = 'image/webp') => ask(userId, { kind: 'storage', action: 'upload', bucket: 'program-covers', path, base64: Buffer.from('picture').toString('base64'), contentType });
assert.equal((await upload(annaId, `${annaId}/cover.webp`)).error, null);
assert.equal((await upload(borisId, `${annaId}/other.webp`)).error.statusCode, '403', 'not into the folder of another person');
assert.equal((await upload(annaId, `${annaId}/notes.txt`, 'text/plain')).error.statusCode, '415');
assert.match((await ask(annaId, { kind: 'storage', action: 'sign', bucket: 'program-covers', path: `${annaId}/cover.webp` })).data.signedUrl, /^\/__backend\/file\/program-covers\//);
assert.equal((await ask(borisId, { kind: 'storage', action: 'sign', bucket: 'program-covers', path: `${annaId}/cover.webp` })).error.statusCode, '404', 'another person gets no link to the file');

// ---- Every refusal is kept for the journey that caused it.
const refusals = backend.takeRefusals();
assert.ok(refusals.some((line) => /^auth signUp → .*User already registered/.test(line)), refusals.join('\n'));
assert.ok(refusals.some((line) => /^rpc no_such_function → PGRST202/.test(line)));
assert.deepEqual(backend.takeRefusals(), [], 'taken once');

await backend.close();
console.log(`The tester's server is the twin of the real one: ${copy.tables.length} tables, ${copy.functions.length} functions, ${copy.policies.length + copy.storage_policies.length} access rules, ${base.total} exercises.`);
