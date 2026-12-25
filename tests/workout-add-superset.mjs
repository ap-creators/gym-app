// Issue #248: «Добавить суперсет» stands under «Добавить упражнение» in every active workout. Its
// exercises are ticked in the library, one sheet asks the rounds and the rest (and, in a program
// workout, where the superset goes), and add_session_superset saves it at the end of the workout.
// The database side: session-superset-add-db.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Windows checkouts get CRLF; comments are dropped so they cannot hide or fake a rule.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const code = (path) => read(path).replace(/\/\*[\s\S]*?\*\//g, '');
const adder = read('src/components/WorkoutExerciseAdder.jsx');
const editor = read('src/components/ProgramSupersetEditor.jsx');
const sessions = read('src/lib/workoutSessions.js');
const css = ['exercises', 'workout'].map((sheet) => code(`src/styles/${sheet}.css`)).join('\n');
const sizes = code('src/styles/control-sizes.css');
const modalCss = code('src/styles/workout.css');
const migration = read('supabase/migrations/20261218120000_add_session_superset.sql').replace(/--.*$/gm, '');
const stand = read('tests/ui/workout-mock-services.js');
const standLibrary = read('tests/ui/mock-services.js');
const rule = (source, selector) => {
  const start = source.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing rule ${selector}`);
  return source.slice(start, source.indexOf('}', start));
};

// 1. Two buttons of one look, the exercise first.
const exerciseButton = '<button className="workout-add-exercise" type="button" disabled={disabled || Boolean(busy)} onClick={() => openPicker(\'exercise\')}><PlusIcon />Добавить упражнение</button>';
const supersetButton = '<button className="workout-add-exercise workout-add-superset" type="button" disabled={disabled || Boolean(busy)} onClick={() => openPicker(\'superset\')}><PlusIcon />Добавить суперсет</button>';
assert.ok(adder.includes(`${exerciseButton}\n    ${supersetButton}`), '«Добавить суперсет» follows «Добавить упражнение» and shares its class');
assert.equal(adder.match(/<PlusIcon \/>Добавить суперсет</g)?.length, 1, 'one superset button');

// 2. The library of «Добавить упражнение» with ticks: two or more exercises, in the order they are done.
assert.match(adder, /function openPicker\(kind\) \{ setError\(''\); setSelectedIds\(\[\]\); setCatalog\(\[\]\); setSupersetPlan\(null\); setPicker\(kind\); \}/, 'every opening starts without ticks');
assert.match(adder, /<p className="superset-picker-hint">Выберите два или больше упражнений в том порядке, в каком их делать\.<\/p>/);
assert.match(adder, /<ExerciseLibraryPicker hideTitle multi selectedIds=\{selectedIds\} onChange=\{\(ids, all\) => \{ setSelectedIds\(ids\); setCatalog\(all\); \}\} \/>/);
assert.match(adder, /const enough = selectedIds\.length >= 2;/);
assert.match(adder, /<button className="workout-add-superset-next" type="button" disabled=\{!enough \|\| Boolean\(busy\)\} onClick=\{openSuperset\}>\{enough \? `Дальше · \$\{selectedIds\.length\}` : 'Выберите 2 упражнения'\}<\/button>/);
const open = adder.slice(adder.indexOf('function openSuperset()'), adder.indexOf('// `save` adds on the server'));
assert.match(open, /const members = selectedIds\.map\(\(id\) => known\.get\(id\)\)\.filter\(Boolean\);\n    if \(members\.length < 2\) return;/, 'the members keep the order of the ticks');
assert.match(open, /rounds: supersetPlan\?\.rounds \?\? DEFAULT_SUPERSET_ROUNDS, restSeconds: supersetPlan\?\.restSeconds \?\? DEFAULT_SUPERSET_REST_SECONDS, members/, 'three rounds and 1 min 30 s to start with, as in a program');

// 3. «Новый суперсет»: the exercises, the rounds, the rest, then where it goes.
const sheet = adder.slice(adder.indexOf('{superset && <div className="reorder-scope-shell workout-add-scope"'), adder.lastIndexOf('</section>;'));
assert.ok(sheet.length > 0, 'the sheet is the scope sheet the workout screen already uses');
assert.match(sheet, /<span>\{onDraftAdd \? 'Завершённая тренировка' : 'Текущая тренировка'\}<\/span>\n        <h3>Новый суперсет<\/h3>\n        <ol className="workout-add-superset-members">\{superset\.members\.map\(\(member\) => <li key=\{member\.id\}>\{member\.name\}<\/li>\)\}<\/ol>/);
assert.match(sheet, /aria-label="Меньше кругов" disabled=\{superset\.rounds <= 1 \|\| Boolean\(busy\)\}/);
assert.match(sheet, /aria-label="Больше кругов" disabled=\{superset\.rounds >= MAX_SUPERSET_ROUNDS \|\| Boolean\(busy\)\}/);
assert.match(sheet, /<span>Отдых после круга<\/span><SupersetRestField seconds=\{superset\.restSeconds\} onChange=\{\(restSeconds\) => setSuperset\(\(current\) => \(\{ \.\.\.current, restSeconds \}\)\)\} \/>/);
assert.match(editor, /export function SupersetRestField\(\{ seconds, onChange \}\) \{/, 'the rest field of the program\'s superset screen');
assert.doesNotMatch(editor, /<RestField\b|function RestField\b/);
const answers = [...sheet.matchAll(/<button className="(\w+)" type="button" disabled=\{Boolean\(busy\)\} onClick=\{([^}]+)\}>([^<]+)<\/button>|<button type="button" disabled=\{Boolean\(busy\)\} onClick=\{([^}]+)\}>([^<]+)<\/button>/g)]
  .map((match) => [match[1] ?? '', match[2] ?? match[4], match[3] ?? match[5]]);
assert.deepEqual(answers, [
  ['primary', "() => addSuperset('session')", "{busy === 'session' ? 'Добавляем…' : 'Только в эту тренировку'}"],
  ['', "() => addSuperset('program')", "{busy === 'program' ? 'Добавляем…' : 'Во всю программу'}"],
  ['primary', 'confirmSuperset', "{busy ? 'Добавляем…' : 'Добавить суперсет'}"],
  ['cancel', 'closeSuperset', 'Назад'],
], 'a program workout asks where the superset goes, any other adds at once; «Назад» returns to the ticks');
assert.match(sheet, /\{canAddToProgram\n          \? <>/, 'the two answers only in a workout made from a program workout');
// The owner asked for no explanation under the answers of this sheet.
assert.doesNotMatch(sheet, /<p>|появится и в следующих/, 'no explanatory paragraph in «Новый суперсет»');
assert.match(adder, /function closeSuperset\(\) \{\n    if \(pending\.current\) return;\n    setSupersetPlan\(superset && \{ rounds: superset\.rounds, restSeconds: superset\.restSeconds \}\);\n    setSuperset\(null\);\n  \}/,
  'back to the library with its ticks; the rounds and the rest are kept for the next «Дальше»');
// The sheet opens over the library, as «Куда добавить упражнение?» does.
const pickerLayer = Number(rule(modalCss, '.workout-modal-shell').match(/z-index: (\d+)/)[1]);
assert.ok(Number(rule(css, '.reorder-scope-shell.workout-add-scope').match(/z-index: (\d+)/)[1]) > pickerLayer);

// 4. Saving: the same steps as one exercise, then the whole superset card is brought into view.
assert.match(adder, /const addSuperset = \(scope\) => run\(scope, async \(\) => \{\n    const ids = await addSessionSuperset\(sessionId, superset\.members\.map\(\(member\) => member\.id\), \{ rounds: superset\.rounds, restSeconds: superset\.restSeconds, scope \}\);\n    return ids\[0\];\n  \}\);/);
assert.match(adder, /const card = added\.closest\('\.workout-superset-card'\) \?\? added;/, 'a member is a part of the superset\'s card');
const save = sessions.slice(sessions.indexOf('export async function addSessionSuperset('), sessions.indexOf('const performedSetWriteQueues'));
assert.match(save, /export async function addSessionSuperset\(sessionId, exerciseIds, \{ rounds, restSeconds, scope = 'session' \} = \{\}\) \{/);
assert.match(save, /supabase\.rpc\('add_session_superset', \{\n    p_session_id: sessionId, p_exercise_ids: exerciseIds, p_rounds: rounds, p_rest_seconds: restSeconds, p_scope: scope,/);
assert.match(save, /if \(error \|\| !Array\.isArray\(data\) \|\| !data\.length\) throw new Error\(describeRequestError\(error, 'Не удалось добавить суперсет\.'\)\);/);

// 5. Look: «Дальше» stays at the bottom of the scrolling sheet and has the app's button height;
// theme tokens only, and the ticked row is readable on the dark theme.
const footer = rule(css, '.workout-add-superset-footer');
for (const declaration of ['position: sticky', 'bottom: calc(-18px - env(safe-area-inset-bottom))', 'background: var(--bg)']) assert.ok(footer.includes(declaration), `.workout-add-superset-footer: ${declaration}`);
const next = rule(css, '.workout-add-superset-next');
for (const declaration of ['width: 100%', 'background: var(--ink)', 'color: var(--surface)']) assert.ok(next.includes(declaration), `.workout-add-superset-next: ${declaration}`);
assert.match(sizes, /\.workout-add-exercise, \.workout-add-superset-next, \.workout-add-scope \.reorder-scope-card > button,/,
  '«Дальше» and the answers of both adding sheets are in the list of 38px buttons: the owner found the 48px ones too big');
const members = rule(css, '.workout-add-superset-members li');
for (const declaration of ['font-size: var(--gym-type-s)', 'overflow-wrap: anywhere', 'grid-template-columns: 24px minmax(0, 1fr)']) assert.ok(members.includes(declaration), `member row: ${declaration}`);
const own = css.slice(css.indexOf('.workout-add-superset-footer {'), css.indexOf('.workout-exercise-adder-empty {'));
assert.doesNotMatch(own, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no literal colours in the superset rules');
assert.doesNotMatch(own, /font-size:\s*\d/, 'type sizes come from the tokens');
assert.match(css, /html\[data-theme='dark'\] \.workout-modal-card \.exercise-library-row-wrap\.selected \{ background: var\(--surface-2\); \}/);
assert.match(css, /html\[data-theme='dark'\] \.workout-modal-card \.exercise-library-row-wrap\.selected \.exercise-library-check \{ color: var\(--surface\); \}/);

// 6. The database function: the caller's own active, not paused workout; two to twenty different
// exercises; a set per round; 'program' writes the template and the not-started workouts too.
assert.match(migration, /create or replace function public\.add_session_superset\(\n  p_session_id uuid, p_exercise_ids uuid\[\], p_rounds integer default 3, p_rest_seconds integer default 90, p_scope text default 'session'\)\nreturns uuid\[\]/);
assert.match(migration, /security invoker/);
assert.match(migration, /set search_path = ''/);
assert.match(migration, /ws\.user_id = v_user_id and ws\.status = 'active' and ws\.paused_at is null\n  for update of ws;/);
assert.match(migration, /if v_count < 2 or v_count > 20 then/);
assert.match(migration, /count\(distinct e\.id\) from unnest\(p_exercise_ids\) as e\(id\)\) <> v_count/);
assert.match(migration, /if p_rounds is null or p_rounds < 1 or p_rounds > 20 then/);
assert.match(migration, /if p_rest_seconds is null or p_rest_seconds < 0 or p_rest_seconds > 3600 then/);
assert.match(migration, /e\.id = v_exercise_id and e\.status is distinct from 'retired'/);
const intoProgram = migration.slice(migration.indexOf("if p_scope = 'program' then"), migration.indexOf('end loop;\n    end if;'));
for (const table of ['program_workout_exercises', 'program_exercise_sets', 'scheduled_workout_exercises', 'scheduled_sets']) {
  assert.ok(intoProgram.includes(`insert into public.${table} (`), `only the program scope writes ${table}`);
  assert.equal(migration.split(`insert into public.${table} (`).length, 2, `${table} is written in one place`);
}
assert.match(migration, /sw\.id = v_scheduled_workout_id\n            or \(up\.status in \('active', 'paused'\) and sw\.status = 'scheduled'\n                and not exists \(select 1 from public\.workout_sessions s where s\.scheduled_workout_id = sw\.id\)\)/,
  'this workout and the not-started ones only, as for one exercise');
assert.match(migration, /insert into public\.workout_session_exercises \(workout_session_id, source_scheduled_workout_exercise_id, exercise_id, exercise_name_snapshot, position, superset_group, superset_rest_seconds\)/);
assert.match(migration, /from generate_series\(1, p_rounds\) as round_number\n      left join public\.scheduled_sets ss on ss\.scheduled_workout_exercise_id = v_source_exercise_id and ss\.set_number = round_number;/);
assert.match(migration, /revoke all on function public\.add_session_superset\(uuid, uuid\[\], integer, integer, text\) from public, anon;/);
assert.match(migration, /grant execute on function public\.add_session_superset\(uuid, uuid\[\], integer, integer, text\) to authenticated;/);

// 7. The workout stand can show it: several exercises to tick, the mock of the save, and the
// export the library needs to load at all.
assert.match(stand, /export async function listExerciseLibrary\(\) \{ return \{ all: LIBRARY, recent: \[\], mine: \[\] \}; \}/);
assert.ok((stand.match(/\{ id: 'fixture-[a-z]+', name: /g) ?? []).length >= 3, 'the stand\'s library has exercises to make a superset of');
assert.match(stand, /export async function addSessionSuperset\(_, exerciseIds, \{ rounds, restSeconds, scope = 'session' \} = \{\}\) \{/);
assert.match(standLibrary, /export const linkedExerciseFilters = /);

console.log('Adding a superset to an active workout: button, ticks, rounds and rest sheet, save, look, database function and stand passed.');
