// Issue #149: in an active workout the user has one thing, «Тренажёр», with its characteristics set in
// its own form. Creating, changing and removing a machine must work, say so on the screen and show a
// refusal at its field. In the exercise card it is one line; the list and the form are in a bottom sheet.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { workoutPart, workoutScreen } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// --- The service on an in-memory stand-in for Supabase -------------------------------------------------
const ALICE = 'alice';
const LEG_EXTENSION = 'exercise-leg-extension';
const LEG_CURL = 'exercise-leg-curl';
const BENCH_PRESS = 'exercise-bench-press';

function createWorld() {
  const world = {
    tables: {
      machine_profiles: [{ id: 'profile-stack', name_ru: 'Блочный тренажёр со стеком' }, { id: 'profile-lever', name_ru: 'Рычажный тренажёр с дисками' }],
      exercise_machine_profiles: [
        { exercise_id: LEG_EXTENSION, machine_profile_id: 'profile-stack' },
        { exercise_id: LEG_EXTENSION, machine_profile_id: 'profile-lever' },
        { exercise_id: LEG_CURL, machine_profile_id: 'profile-stack' },
      ],
      equipment_instances: [],
      exercise_configurations: [],
    },
    failing: {},
    requests: [],
    clock: 0,
  };
  function run(op) {
    world.requests.push(`${op.action} ${op.table}`);
    if (world.failing[op.table]?.includes(op.action)) return { data: null, error: { code: 'XX000', message: 'failure' } };
    const rows = world.tables[op.table];
    const matches = (row) => op.filters.every((test) => test(row));
    if (op.action === 'insert') {
      const row = { id: `${op.table}-${rows.length + 1}`, archived_at: null, updated_at: ++world.clock, ...op.payload };
      rows.push(row);
      return { data: op.single ? { ...row } : [{ ...row }], error: null };
    }
    if (op.action === 'update') {
      const targets = rows.filter(matches);
      targets.forEach((row) => Object.assign(row, op.payload, { updated_at: ++world.clock }));
      const data = targets.map((row) => ({ ...row }));
      return op.single ? { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } } : { data, error: null };
    }
    let data = rows.filter(matches).map((row) => ({ ...row }));
    if (op.order) data.sort((a, b) => (a[op.order.column] > b[op.order.column] ? 1 : -1) * (op.order.ascending ? 1 : -1));
    if (op.limit != null) data = data.slice(0, op.limit);
    return op.single ? { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } } : { data, error: null };
  }
  world.client = {
    auth: { getUser: async () => ({ data: { user: { id: ALICE } }, error: null }) },
    from(table) {
      const op = { table, action: 'select', filters: [], payload: null, single: false, order: null, limit: null };
      const builder = {
        select() { return builder; },
        insert(payload) { op.action = 'insert'; op.payload = payload; return builder; },
        update(payload) { op.action = 'update'; op.payload = payload; return builder; },
        eq(column, value) { op.filters.push((row) => String(row[column]) === String(value)); return builder; },
        in(column, values) { op.filters.push((row) => values.map(String).includes(String(row[column]))); return builder; },
        is(column, value) { op.filters.push((row) => (row[column] ?? null) === value); return builder; },
        not(column, operator, value) { assert.equal(operator, 'is'); op.filters.push((row) => (row[column] ?? null) !== value); return builder; },
        order(column, options = {}) { op.order = { column, ascending: options.ascending !== false }; return builder; },
        limit(count) { op.limit = count; return builder; },
        single() { op.single = true; return builder; },
        then(resolve, reject) { return Promise.resolve().then(() => run(op)).then(resolve, reject); },
      };
      return builder;
    },
  };
  return world;
}

const configurationUrl = pathToFileURL('src/lib/exerciseConfiguration.js').href;
const source = read('src/lib/exerciseEquipment.js')
  .replace("import {supabase} from './supabase.js';", 'const supabase = new Proxy({}, { get: (_target, key) => globalThis.__machineBlockTest.client[key] });')
  .replace("from './exerciseConfiguration.js';", `from '${configurationUrl}';`);
assert.doesNotMatch(source, /from '\.\//, 'the service is loaded with every import replaced');
const { loadExerciseEquipment, saveEquipmentInstance, archiveEquipmentInstance, emptyMachineSettings } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const useWorld = () => (globalThis.__machineBlockTest = createWorld());

{
  // Creating a machine stores it and its characteristics, and the next load shows both.
  const world = useWorld();
  const created = await saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: '  Hammer в Меркурии ', settings: { seat_setting: ' 4 ', back_setting: '2', handle_setting: '', grip_width_setting: 'широкий', stance_width_setting: 'узкая' } });
  assert.equal(world.tables.equipment_instances.length, 1);
  assert.deepEqual({ ...world.tables.equipment_instances[0], id: null, archived_at: null, updated_at: null },
    { id: null, archived_at: null, updated_at: null, custom_name: 'Hammer в Меркурии', owner_user_id: ALICE, machine_profile_id: 'profile-stack', exercise_id: LEG_EXTENSION });
  assert.equal(created.custom_name, 'Hammer в Меркурии');
  assert.deepEqual(created.settings, { ...emptyMachineSettings(), seat_setting: '4', back_setting: '2' });
  const [stored] = world.tables.exercise_configurations;
  assert.equal(world.tables.exercise_configurations.length, 1);
  assert.equal(stored.equipment_instance_id, created.id, 'the characteristics belong to the machine');
  assert.equal(stored.exercise_id, LEG_EXTENSION);
  assert.equal(stored.owner_user_id, ALICE);
  assert.equal(stored.name, 'Hammer в Меркурии');
  assert.equal(stored.seat_setting, '4');
  assert.equal(stored.back_setting, '2');
  assert.equal(stored.handle_setting, null);
  // Grip and stance are the exercise's, not the machine's: they are neither stored with it nor returned.
  assert.ok(!('grip_width_setting' in stored) && !('stance_width_setting' in stored));
  // Issue #184: the characteristics the person added come with the listed ones.
  assert.deepEqual(Object.keys(created.settings), ['seat_setting', 'back_setting', 'foot_support_setting', 'handle_setting', 'handle_position_setting', 'custom']);
  assert.deepEqual(created.settings.custom, []);
  assert.deepEqual(stored.custom_settings, []);

  // One load for the whole workout, however many exercises it has.
  world.requests.length = 0;
  const loaded = await loadExerciseEquipment([LEG_EXTENSION, LEG_CURL, BENCH_PRESS, LEG_EXTENSION]);
  assert.equal(world.requests.length, 4);
  assert.deepEqual(Object.keys(loaded).sort(), [LEG_CURL, LEG_EXTENSION].sort(), 'an exercise without machine types has no entry');
  assert.deepEqual(loaded[LEG_EXTENSION].profiles.map((profile) => profile.id).sort(), ['profile-lever', 'profile-stack']);
  assert.deepEqual(loaded[LEG_EXTENSION].instances.map((machine) => [machine.custom_name, machine.settings.seat_setting]), [['Hammer в Меркурии', '4']]);
  // Issue #183: the machine stays in the exercise it was created in. The leg curl is loaded the same
  // way (the same machine profile) and still does not list it.
  assert.deepEqual(loaded[LEG_CURL].profiles.map((profile) => profile.id), ['profile-stack']);
  assert.deepEqual(loaded[LEG_CURL].instances, []);

  // Changing the machine updates it and its characteristics in place.
  const changed = await saveEquipmentInstance({ id: created.id, exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer у окна', settings: { ...created.settings, seat_setting: '5' } });
  assert.equal(changed.id, created.id);
  assert.equal(world.tables.equipment_instances.length, 1);
  assert.equal(world.tables.equipment_instances[0].custom_name, 'Hammer у окна');
  assert.equal(world.tables.equipment_instances[0].machine_profile_id, 'profile-stack', 'the way of loading is never rewritten');
  assert.equal(world.tables.exercise_configurations.length, 1);
  assert.equal(world.tables.exercise_configurations[0].seat_setting, '5');
  assert.equal(world.tables.exercise_configurations[0].name, 'Hammer у окна');
  assert.equal((await loadExerciseEquipment([LEG_EXTENSION]))[LEG_EXTENSION].instances[0].settings.seat_setting, '5');

  // Changing a machine never moves it to another exercise.
  assert.equal(world.tables.equipment_instances[0].exercise_id, LEG_EXTENSION);

  // Issue #183: a machine created in the leg curl is listed there only, even under the same name.
  const curl = await saveEquipmentInstance({ exerciseId: LEG_CURL, profileId: 'profile-stack', name: 'Hammer у окна', settings: { seat_setting: '7' } });
  assert.notEqual(curl.id, created.id);
  assert.equal(world.tables.equipment_instances.find((row) => row.id === curl.id).exercise_id, LEG_CURL);
  assert.equal(world.tables.exercise_configurations.length, 2);
  const both = await loadExerciseEquipment([LEG_EXTENSION, LEG_CURL]);
  assert.deepEqual(both[LEG_EXTENSION].instances.map((machine) => [machine.id, machine.settings.seat_setting]), [[created.id, '5']]);
  assert.deepEqual(both[LEG_CURL].instances.map((machine) => [machine.id, machine.settings.seat_setting]), [[curl.id, '7']]);

  // Left from before #183: characteristics the extension's machine once got in the leg curl do not
  // bring it back there, and a machine without an exercise is listed nowhere.
  world.tables.exercise_configurations.push({ id: 'left-over', exercise_id: LEG_CURL, equipment_instance_id: created.id, owner_user_id: ALICE, name: 'Hammer у окна', seat_setting: '9', archived_at: null, updated_at: ++world.clock });
  world.tables.equipment_instances.push({ id: 'no-exercise', custom_name: 'Без упражнения', machine_profile_id: 'profile-stack', exercise_id: null, owner_user_id: ALICE, archived_at: null, updated_at: ++world.clock });
  const after = await loadExerciseEquipment([LEG_EXTENSION, LEG_CURL]);
  assert.deepEqual(after[LEG_EXTENSION].instances.map((machine) => machine.id), [created.id]);
  assert.deepEqual(after[LEG_CURL].instances.map((machine) => machine.id), [curl.id]);
}

{
  // A machine without characteristics is still a machine; nothing empty is stored beside it.
  const world = useWorld();
  const created = await saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-lever', name: 'Рычажный', settings: emptyMachineSettings() });
  assert.equal(world.tables.equipment_instances.length, 1);
  assert.equal(world.tables.exercise_configurations.length, 0);
  assert.deepEqual(created.settings, emptyMachineSettings());
}

{
  // A refusal writes nothing and says what is missing.
  const world = useWorld();
  await assert.rejects(saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: '   ', settings: {} }), /Укажите название тренажёра/);
  await assert.rejects(saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: '', name: 'Hammer', settings: {} }), /Выберите способ нагрузки/);
  await assert.rejects(saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer', settings: { handle_setting: 'a'.repeat(501) } }), /Рукоять: не более 500 символов/);
  assert.equal(world.requests.length, 0);
  world.failing.equipment_instances = ['insert'];
  await assert.rejects(saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer', settings: {} }), /Не удалось сохранить тренажёр/);
  assert.equal(world.tables.equipment_instances.length, 0);
}

{
  // The machine is saved but its characteristics are not: the error hands the machine over, so a
  // second «Сохранить» changes it instead of creating it again.
  const world = useWorld();
  world.failing.exercise_configurations = ['insert'];
  const failure = await saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer', settings: { seat_setting: '4' } }).catch((error) => error);
  assert.match(failure.message, /характеристики записать не удалось/);
  assert.equal(failure.instance.custom_name, 'Hammer');
  world.failing = {};
  await saveEquipmentInstance({ id: failure.instance.id, exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer', settings: { seat_setting: '4' } });
  assert.equal(world.tables.equipment_instances.length, 1);
  assert.equal(world.tables.exercise_configurations.length, 1);
}

{
  // «Удалить тренажёр» archives it: it leaves the lists, its characteristics and its row stay for the history.
  const world = useWorld();
  const kept = await saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-stack', name: 'Hammer', settings: { seat_setting: '4' } });
  const removed = await saveEquipmentInstance({ exerciseId: LEG_EXTENSION, profileId: 'profile-lever', name: 'Рычажный', settings: { seat_setting: '2' } });
  await archiveEquipmentInstance(removed.id);
  assert.equal(world.tables.equipment_instances.length, 2, 'the row stays');
  assert.ok(world.tables.equipment_instances.find((row) => row.id === removed.id).archived_at);
  assert.equal(world.tables.equipment_instances.find((row) => row.id === kept.id).archived_at, null);
  assert.equal(world.tables.exercise_configurations.length, 2);
  assert.deepEqual((await loadExerciseEquipment([LEG_EXTENSION]))[LEG_EXTENSION].instances.map((machine) => machine.custom_name), ['Hammer']);
  world.failing.equipment_instances = ['update'];
  await assert.rejects(archiveEquipmentInstance(kept.id), /Не удалось удалить тренажёр/);
  assert.equal(world.tables.equipment_instances.find((row) => row.id === kept.id).archived_at, null);
}

{
  const world = useWorld();
  world.failing.exercise_machine_profiles = ['select'];
  await assert.rejects(loadExerciseEquipment([LEG_EXTENSION]), /Не удалось загрузить тренажёры/);
  assert.deepEqual(await loadExerciseEquipment([]), {});
}

// --- The line in the card and the sheet --------------------------------------------------------------
const service = read('src/lib/exerciseEquipment.js');
const editor = read('src/components/ExerciseConfigurationEditor.jsx');
const picker = read('src/components/EquipmentInstancePicker.jsx');
const fields = read('src/components/ExecutionSettingFields.jsx');
const workout = workoutPart('ActiveWorkout.jsx');
// The rules of the block after #210: the line of the card and the head of the sheet stand together in the
// sheet of the workout, the rows, the machines and the fields in the sheet of the exercises (the same
// fields are used in «Мои упражнения»). The checks below are about these rules only.
const part = (source, start, end) => {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = source.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return source.slice(from, to);
};
const workoutSheet = read('src/styles/workout.css');
const css = [
  part(workoutSheet, '/* «Тренажёр» and «Настройки выполнения» of an exercise in an active workout (issue #149).', '/* #223: changing the order of the workouts of a running program.'),
  part(read('src/styles/exercises.css'), '\n.execution-settings-row {', '\n.my-exercises {'),
].join('\n');
// The rules of the active workout itself: from its list to the rules of the exercise card.
const activeCss = part(workoutSheet, '.workout-session-content.active.v3 {\n  padding-top: 12px;', '/* Exercise card in an active workout (issues #56, #57).');
const mock = read('tests/ui/workout-mock-services.js');

// One entity: no separately saved settings anywhere in the block.
for (const text of [service, editor, picker, fields]) {
  assert.doesNotMatch(text, /набор|Сохранённые настройки|listExerciseConfigurations|saveExerciseConfiguration|createEquipmentInstance/i);
}
// A machine is its name: no manufacturer or model is asked for.
assert.doesNotMatch(picker, /Производитель|Модель|manufacturer|model/);
assert.doesNotMatch(service, /manufacturer|model/);
// The stand keeps up with the service.
for (const name of ['loadExerciseEquipment', 'saveEquipmentInstance', 'archiveEquipmentInstance', 'emptyMachineSettings']) {
  assert.match(service, new RegExp(`export (async function|const) ${name}\\b`));
  assert.match(mock, new RegExp(`export (async function|const) ${name}\\b`));
}

// Issue #183: a machine is listed by its exercise, never by the way of loading it shares with other
// exercises, and is created with its exercise. On the screen a saved machine joins the list of its
// exercise only. The database side is checked in tests/machine-per-exercise-db.mjs.
assert.match(service, /const INSTANCE_COLUMNS='id,custom_name,machine_profile_id,exercise_id';/);
assert.match(service, /from\('equipment_instances'\)\.select\(INSTANCE_COLUMNS\)\.in\('exercise_id',linkedIds\)\.is\('archived_at',null\)/);
assert.doesNotMatch(service, /from\('equipment_instances'\)[^\n]*\.in\('machine_profile_id'/);
assert.match(service, /filter\(instance=>String\(instance\.exercise_id\)===exerciseId&&own\.has\(instance\.machine_profile_id\)\)/);
assert.match(service, /insert\(\{\.\.\.fields,owner_user_id:user\.id,machine_profile_id:profileId,exercise_id:exerciseId\}\)/);
assert.match(service, /const fields=\{custom_name:customName\};/, 'a change rewrites the name only, never the exercise');
assert.match(workout, /const machines = current\.byExercise\[savedFor\];\s*if \(!machines\) return current;/);
assert.match(workout, /byExercise: \{ \.\.\.current\.byExercise, \[savedFor\]: \{ \.\.\.machines, instances: /);
assert.doesNotMatch(workoutScreen(), /machines\.profiles\.some\(\(profile\) => profile\.id === machine\.machine_profile_id\)/, 'a saved machine is not handed to other exercises');
assert.match(mock, /machineStore\.filter\(\(machine\) => machine\.exercise_id === id\)/);
assert.match(mock, /machine_profile_id: profileId, exercise_id: exerciseId,/);

// In the card: one line that opens the sheet, and nothing that unfolds. On a machine exercise it is the
// chosen machine's name without its characteristics; elsewhere the values of the exercise's own fields.
// A memo read before the first set: the machine's name with its own settings in grey under it, then
// how the exercise is done, in the words it is said in. No captions, no fills, everything at the left.
assert.match(editor, /export function MachineRow\(/);
assert.match(editor, /export function ExecutionSettingsRow\(/);
// Issue #184: the characteristics the person added follow the listed ones in the same grey line.
assert.match(editor, /return <Line main=\{selected\?selected\.custom_name:''\} sub=\{selected\?\[\.\.\.describeSettings\(selected\.settings,machineFields\),\.\.\.describeCustomCharacteristics\(selected\.settings\?\.custom\)\]\.join\(' · '\):''\} empty="Тренажёр не выбран" onOpen=\{onOpen\}\/>;/);
assert.match(workout, /<MachineRow equipmentStatus=\{equipment\.status\} machines=\{machinesOf\(exercise\)\} machineFields=\{settingFieldsOf\(exercise\)\.machine\}/);
assert.match(editor, /if\(equipmentStatus!=='ready'\|\|!machines\)return null;/, 'only a machine exercise has the machine line');
assert.match(editor, /if\(equipmentStatus==='loading'\|\|!fields\.length\)return null;/, 'no line for an exercise without settings of its own');
assert.match(editor, /return <Line main=\{describeSettings\(value,fields\)\.join\(' · '\)\} empty=\{definitions \? definitions\.map\(d=>d\.label\)\.join\(' · '\) : settingsHint\(fields\)\} onOpen=\{onOpen\}\/>;/);
// An empty place says in grey what goes there, by the fields the exercise has.
assert.match(editor, /const settingsHint=fields=>\[fields\.some\(field=>GRIP\.includes\(field\)\)&&'Хват',fields\.some\(field=>STANCE\.includes\(field\)\)&&'Постановка ног',fields\.includes\('bench_angle_setting'\)&&'Угол скамьи'\]\.filter\(Boolean\)\.join\(' · '\);/);
assert.match(editor, /<button type="button" className="execution-settings-row" onClick=\{onOpen\}>\s*<span className="execution-settings-text">\s*<span className=\{`execution-settings-main\$\{main\?'':' empty'\}`\}>\{main\|\|empty\}<\/span>\s*\{sub&&<span className="execution-settings-sub">\{sub\}<\/span>\}\s*<\/span><ChevronIcon \/>\s*<\/button>/);
assert.doesNotMatch(editor + picker, /<details|<summary/);
// One size of type, no fill, a thin line under the memo; a long line wraps instead of being cut.
assert.match(css, /\.exercise-execution-settings \{[^}]*border-bottom: 1px solid var\(--line\);[^}]*display: grid;/);
assert.match(css, /\.execution-settings-row \{[^}]*background: transparent;[^}]*align-items: flex-start;[^}]*font-size: var\(--text-caption\);[^}]*text-align: left;/);
assert.match(css, /\.execution-settings-text \{[^}]*overflow-wrap: anywhere;/);
assert.doesNotMatch(css.slice(css.indexOf('.exercise-execution-settings {'), css.indexOf('/* The sheet.')), /nowrap|ellipsis|background: var/);
assert.match(css, /\.execution-settings-sub \{[^}]*color: var\(--muted\);/);
assert.match(css, /\.execution-settings-main\.empty \{[^}]*color: var\(--muted\);/);
assert.match(css, /\.exercise-execution-settings:empty \{\s*display: none;/);
// Issue #233: the machine's line follows the catalog's link to machines, not the measurement contract.
// Issue #255: each line also follows its switch in «Настройки тренировки».
assert.match(workout, /<div className="exercise-execution-settings">\{cardLines\.machine && hasMachineRow\(exercise\) && <MachineRow [\s\S]*?onOpen=\{\(\) => setSettingsSheet\(\{ id: exercise\.id, kind: 'machine' \}\)\} \/>\}\{cardLines\.execution && <ExecutionSettingsRow equipmentStatus=\{settingsStatusOf\(exercise\)\} fields=\{settingFieldsOf\(exercise\)\.exercise\} definitions=\{settingFieldsOf\(exercise\)\.definitions\} value=\{shownImplementSettings\(exercise, execution\.own\)\} onOpen=\{\(\) => setSettingsSheet\(\{ id: exercise\.id, kind: 'settings' \}\)\} \/>\}<\/div>/);

// The sheet is the shared bottom sheet of this screen, opened at the root of the screen like «История».
assert.match(editor, /<div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label=\{ofMachine\?'Тренажёр':'Настройки выполнения'\}>\s*<button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick=\{close\} \/>\s*<section className="workout-modal-card execution-settings-sheet">/);
// Its head names the exercise and what the sheet shows: the list, a form, or the plain fields.
assert.match(editor, /const head=title=><div className="workout-modal-head"><div><span>\{exerciseName\}<\/span><h3>\{title\}<\/h3><\/div><button type="button" aria-label="Закрыть" onClick=\{close\}>×<\/button><\/div>;/);
assert.match(editor, /\{ofMachine&&!list&&head\('Тренажёр'\)\}/);
assert.match(picker, /return <>\{renderHead\('Тренажёр'\)\}<div className="machine-picker">/);
assert.match(picker, /if\(form\)return <>\{renderHead\(form\.id\?'Изменить тренажёр':'Новый тренажёр'\)\}<div className="machine-form">/);
assert.match(workout, /\{settingsExercise && !unitQuestion && <ExerciseConfigurationEditor key=[\s\S]*?kind=\{settingsSheet\.kind\}[\s\S]*?machineFields=\{settingFieldsOf\(settingsExercise\)\.machine\} settingFields=\{settingFieldsOf\(settingsExercise\)\.exercise\}[\s\S]*?onClose=\{\(\) => setSettingsSheet\(null\)\} \/>\}\{history && <HistoryModal /);
assert.match(workout, /const settingsExercise = settingsSheet \? workout\.exercises\.find\(\(exercise\) => exercise\.id === settingsSheet\.id && \(hasMachineRow\(exercise\) \|\| settingsSheet\.kind === 'settings'\)\) \|\| null : null;/);
assert.match(editor, /Не удалось загрузить тренажёры\.<\/span><button type="button" onClick=\{onEquipmentRetry\}>Повторить<\/button>/);
// A listed condition is chosen, so the same grip is always written the same way; «Другое…» opens a line
// for a value of the user's own. A seat position is typed, as numbered on the machine.
assert.match(fields, /const options=catalogOptions \?\? settingOptions\[field\];/);
// Issue #178: a choice that must be made («Снаряд») has no «Не выбрано» once it is made.
assert.match(fields, /\{\(!required\|\|current===''\)&&<option value="">Не выбрано<\/option>\}\s*\{options\.map\(option=><option key=\{option\} value=\{option\}>\{capital\(titles\?\.\[option\]\?\?option\)\}<\/option>\)\}\s*\{!catalogOptions&&<option value=\{OTHER\}>Другое…<\/option>\}/);
assert.match(fields, /\{other&&!catalogOptions&&<input aria-label=\{`\$\{label\}: своё значение`\} value=\{current\}/);
assert.match(fields, /setOther\(next===OTHER\);onChange\(next===OTHER\?'':next\);/);
// An exercise without a machine: its fields, kept however the sheet is closed.
assert.match(editor, /\{!ofMachine&&<>\{head\('Настройки выполнения'\)\}<div className="machine-form">\s*<ExecutionSettingFields fields=\{settingFields\} definitions=\{settingDefinitions\} value=\{draft\} onChange=\{choose\}\/>\s*<button type="button" className="primary" onClick=\{close\}>Готово<\/button>/);
assert.match(editor, /if\(!ofMachine&&JSON\.stringify\(draft\)!==JSON\.stringify\(value\)\)onChange\(draft\);\s*onClose\(\);/);

// The list of machines: a tap chooses one and closes the sheet, the pencil opens its form.
assert.match(picker, /function choose\(id\)\{onChange\(id\);onClose\(\);\}/);
assert.match(picker, /<button type="button" className="machine-option" aria-pressed=\{instance\.id===selected\?\.id\} onClick=\{\(\)=>choose\(instance\.id\)\}>/);
// Under the name, the machine's filled characteristics: one per line, caption and value in two
// columns, in the smallest type and not bold. Only the characteristics this exercise has.
assert.match(picker, /const traits=filledSettings\(instance\.settings,settingFields\);/);
assert.match(picker, /<b>\{instance\.custom_name\}<\/b>\{traits\.length>0&&<span className="machine-option-traits">\{traits\.map\(\(\[label,text\]\)=><span key=\{label\}><span>\{label\}<\/span><span>\{text\}<\/span><\/span>\)\}<\/span>\}/);
assert.match(css, /\.machine-option-traits \{[^}]*grid-template-columns: max-content minmax\(0, 1fr\);[^}]*font-size: var\(--text-micro\);[^}]*line-height: var\(--lh-micro\);[^}]*font-weight: var\(--weight-regular\);/);
assert.match(css, /\.machine-option-traits > span \{\s*display: contents;/);
assert.doesNotMatch(picker, /join\(' · '\)|Характеристики не заданы/);
assert.match(picker, /<button type="button" className="machine-option-edit" aria-label=\{`Изменить «\$\{instance\.custom_name\}»`\} onClick=\{\(\)=>openForm\(instance\)\}><PencilIcon \/><\/button>/);
assert.match(picker, /aria-pressed=\{!selected\} onClick=\{\(\)=>choose\(null\)\}>[\s\S]*?<b>Без тренажёра<\/b>/);
assert.match(picker, /<button type="button" className="machine-add" onClick=\{\(\)=>openForm\(null\)\}>\+ Добавить тренажёр<\/button>/);

// The form: the machine and its characteristics together, one «Сохранить» beside «Отмена».
assert.match(picker, /\{\(settingFields\.length>0\|\|custom\.length>0\)&&<p className="machine-form-subtitle">Характеристики<\/p>\}\s*\{settingFields\.length>0&&<ExecutionSettingFields fields=\{settingFields\} value=\{form\.settings\}/);
// The form has the machine's own characteristics only; grip and stance are not asked for here.
assert.match(editor, /<EquipmentInstancePicker [^>]*settingFields=\{machineFields\}/);
assert.match(service, /const normalized=\{\.\.\.Object\.fromEntries\(machineCharacteristics\.map\(key=>\[key,checked\[key\]\]\)\),custom:normalizeCustomCharacteristics\(settings\.custom\)\};/);
assert.match(picker, /<div className="execution-settings-actions">\s*<button type="button" disabled=\{saving\} onClick=\{\(\)=>\{setForm\(null\);setErrors\(\{\}\);\}\}>Отмена<\/button>\s*<button type="button" className="primary" disabled=\{saving\} onClick=\{save\}>\{saving\?'Сохраняем…':'Сохранить'\}<\/button>/);
// A refusal stands at its field; a save is confirmed in words; the new machine is chosen at once.
assert.match(picker, /aria-invalid=\{Boolean\(errors\.name\)\}[\s\S]*?\{errors\.name&&<em role="alert">\{errors\.name\}<\/em>\}/);
assert.match(picker, /aria-invalid=\{Boolean\(errors\.profileId\)\}[\s\S]*?\{errors\.profileId&&<em role="alert">\{errors\.profileId\}<\/em>\}/);
assert.match(picker, /if\(Object\.keys\(found\)\.length\)\{setErrors\(found\);return;\}/);
assert.match(picker, /onSaved\(await saveEquipmentInstance\(\{\.\.\.form,exerciseId\}\)\);\s*setNotice\(form\.id\?'Тренажёр сохранён':'Тренажёр сохранён и выбран'\);/);
assert.match(picker, /\{notice&&<p className="execution-settings-notice" role="status">\{notice\}<\/p>\}/);
assert.match(picker, /setForm\(current=>current&&\{\.\.\.current,id:e\.instance\.id\}\)/);
assert.match(picker, /profileId:profiles\.length===1\?profiles\[0\]\.id:''/);
assert.match(picker, /disabled=\{saving\|\|Boolean\(form\.id\)\}/, 'a created machine keeps its way of loading');
// Removing: only an existing machine, asked first, said in words, and the lists forget it.
assert.match(picker, /\{form\.id&&<button type="button" className="danger" disabled=\{saving\} onClick=\{remove\}>Удалить тренажёр<\/button>\}/);
assert.match(picker, /if\(!window\.confirm\(`Удалить тренажёр «\$\{name\}»\? Он пропадёт из списка\. Подходы, записанные с ним, останутся в истории\.`\)\)return;/);
assert.match(picker, /await archiveEquipmentInstance\(form\.id\);\s*onRemoved\(form\.id\);\s*setNotice\('Тренажёр удалён'\);\s*setForm\(null\);/);
assert.match(workout, /instances: machines\.instances\.filter\(\(instance\) => instance\.id !== machineId\)/);
assert.match(workout, /onEquipmentRemoved=\{applyRemovedMachine\}/);
assert.match(css, /\.execution-settings-sheet button\.danger \{[^}]*background: transparent;[^}]*color: var\(--workout-danger\);/);
// Only the characteristics this exercise has are asked for and shown.
assert.match(fields, /configurationFields\.filter\(\(\[field\]\)=>fields\.includes\(field\)\)/);
// Issue #178: «Снаряд» stands in front of what the card itself asks.
assert.match(workout, /const settingFieldsOf = \(exercise\) => withImplementSetting\(exercise, settingFieldsFor\(\{ canonicalKey: exercise\.canonicalKey, muscleGroup: exercise\.muscleGroup, onMachine: Boolean\(machinesOf\(exercise\)\), variationAxes: catalogVariationAxesOf\(exercise\), equipment: exercise\.equipment, name: exercise\.name, exerciseId: exercise\.linkedExerciseId \}\)\);/);
assert.equal(read('src/lib/workoutSessions.js').split('canonicalKey: exercise?.canonical_key ?? null,').length, 3, 'both ways a workout is loaded carry the catalog key');

// The screen: one load, the machine's own characteristics on new sets, last workout's machine by default.
assert.match(workout, /loadExerciseEquipment\(JSON\.parse\(equipmentKeys\)\)/);
assert.match(workout, /chosenExecution\(exercise\) \|\| startingExecution\(exercise\)/);
// Issue #168: a workout of a program starts with its planned settings. Issue #290: over them stand
// the ones chosen in the earlier workouts of the program. The machine is last workout's in any workout.
assert.match(workout, /const inherited = inheritedExecution\.get\(exercise\.id\);\s*const card = exercise\.plannedConfiguration;/);
assert.match(workout, /const machineId = card && MACHINE_CHOICE_KEY in card \? card\[MACHINE_CHOICE_KEY\] : inherited\?\.equipmentInstanceId \?\? null;/);
// The card shows the machine's own characteristics together with the exercise's own settings.
assert.match(workout, /return \[exercise\.id, \{ configuration: machine \? \{ \.\.\.pick\(machine\.settings, fields\.machine\), \.\.\.own \} : own, equipmentInstanceId: machine \? machine\.id : null, own \}\];/);
assert.match(workout, /const own = catalogSettingValues\(pick\(chosen\.configuration, fields\.exercise\), fields\.definitions\);/);
// An exercise without machine types never records a machine, and only its own fields are recorded.
assert.match(workout, /if \(!machines\) return \[exercise\.id, \{ configuration: own, equipmentInstanceId: null, own \}\];/);
assert.match(workout, /const pick = \(settings, keys\) => Object\.fromEntries\(Object\.entries\(settings \?\? \{\}\)\.filter\(\(\[key\]\) => keys\.includes\(key\)\)\);/);
// Choosing, creating or changing a machine leaves the exercise's own settings alone.
assert.match(workout, /chooseMachine\(exercise, machine\.id\);/);
assert.match(workout, /onEquipmentChange=\{\(equipmentInstanceId\) => chooseMachine\(settingsExercise, equipmentInstanceId\)\}/);
// The screen imports no sheet of its own (#210): the rules of the block are in the sheets read above.
assert.doesNotMatch(workout, /import '[^']+\.css';/);
assert.match(css, /\.exercise-execution-settings \{/);
assert.match(css, /\.execution-settings-row \{/);
assert.match(css, /\.execution-settings-load-error > button \{\s*flex: 0 0 auto;/);

// One stylesheet and one type scale, from the tokens only. No field has a hint inside it.
assert.doesNotMatch(activeCss, /exercise-execution-settings|exercise-configuration|execution-settings/);
const fontSizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((match) => match[1]);
assert.deepEqual([...new Set(fontSizes)].sort(), ['var(--text-body)', 'var(--text-body) !important', 'var(--text-caption)', 'var(--text-h2)', 'var(--text-micro)']);
assert.doesNotMatch(picker + fields + editor, /placeholder/);
assert.doesNotMatch(css, /placeholder/);
// Field values are 14px. That overrides the 16px guard for phones, which stays for every other field of
// the app, and relies on the viewport not scaling, or iOS would zoom in on focus.
assert.match(css, /\.execution-settings-sheet input,\n\.execution-settings-sheet select \{[^}]*height: 36px;[^}]*font-size: var\(--text-body\) !important;[^}]*line-height: var\(--lh-body\);/);
assert.match(read('src/styles/base.css').replace(/\/\*[\s\S]*?\*\//g, ''), /@media \(max-width: 599px\) \{\s*input,\s*select,\s*textarea \{\s*font-size: 16px !important;/);
assert.match(read('index.html'), /<meta name="viewport" content="[^"]*maximum-scale=1[^"]*"/);
// Nothing touches: rows 12px apart, paired fields and buttons 8px. Characteristics stand two in a row,
// a single field takes the row, and a caption that wraps does not push its field out of line.
assert.match(css, /\.machine-picker,\n\.machine-form \{[^}]*gap: var\(--space-3\);/);
assert.match(css, /\.execution-settings-list \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*gap: var\(--space-3\) var\(--space-2\);/);
assert.match(css, /\.execution-settings-list > :only-child \{\s*grid-column: 1 \/ -1;/);
assert.match(css, /\.execution-settings-list \.execution-settings-field \{\s*align-content: end;/);
assert.match(css, /\.execution-settings-actions \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*gap: var\(--space-2\);/);
// The close button of the sheet's head keeps the shared look: the block styles only its own buttons.
assert.doesNotMatch(css, /\.execution-settings-sheet button \{/);
// Theme tokens only, apart from the green of a recorded set.
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
assert.deepEqual([...rules.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0]), ['#2e9e57']);

console.log('Workout machine block contracts passed.');
