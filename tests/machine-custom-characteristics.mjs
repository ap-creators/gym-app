// Issue #184: a machine can have a characteristic the app does not list. The person names it and
// gives its value in the machine's form; it is kept with the machine, shown beside its name and
// never becomes a condition of a set. This checks the rules of such rows, the form and the column
// they are stored in (on a disposable PostgreSQL, PGlite, no network).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  CUSTOM_CHARACTERISTICS_LIMIT, configurationFields, configurationKey, describeCustomCharacteristics, machineCharacteristics,
  normalizeCustomCharacteristics, readCustomCharacteristics,
} from '../src/lib/exerciseConfiguration.js';
import { settingFieldsFor } from '../src/lib/executionSettingFields.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// --- The rows as they are stored.
assert.deepEqual(normalizeCustomCharacteristics([{ label: ' Положение упоров для ног ', value: ' 3 ' }, { label: '', value: '' }, { label: 'Валик', value: '' }]),
  [{ label: 'Положение упоров для ног', value: '3' }, { label: 'Валик', value: '' }], 'trimmed, an empty row is dropped, a name without a value is kept');
assert.deepEqual(normalizeCustomCharacteristics(undefined), []);
assert.throws(() => normalizeCustomCharacteristics([{ label: '', value: '5' }]), /Укажите название характеристики/);
assert.throws(() => normalizeCustomCharacteristics([{ label: 'Валик', value: '1' }, { label: 'валик', value: '2' }]), /уже есть/, 'one name once');
assert.throws(() => normalizeCustomCharacteristics([{ label: 'Положение сиденья', value: '2' }]), /уже есть/, 'not a second seat');
assert.throws(() => normalizeCustomCharacteristics([{ label: 'х'.repeat(41), value: '' }]), /не более 40/);
assert.throws(() => normalizeCustomCharacteristics([{ label: 'Валик', value: 'х'.repeat(61) }]), /не более 60/);
assert.throws(() => normalizeCustomCharacteristics(Array.from({ length: CUSTOM_CHARACTERISTICS_LIMIT + 1 }, (_, n) => ({ label: `Х${n}`, value: '1' }))), /не больше 10/);
// What comes from the database never throws.
assert.deepEqual(readCustomCharacteristics(null), []);
assert.deepEqual(readCustomCharacteristics('{}'), []);
assert.deepEqual(readCustomCharacteristics([{ label: 'Валик', value: 3 }, { value: '1' }, null]), [{ label: 'Валик', value: '3' }]);
assert.deepEqual(describeCustomCharacteristics([{ label: 'Валик', value: '3' }, { label: 'Упоры', value: '' }]), ['Валик 3'], 'only the filled ones stand in the line');

// --- A characteristic of the person's own is a note about the machine, not a condition of a set.
assert.ok(!machineCharacteristics.includes('custom') && !configurationFields.some(([key]) => key === 'custom'));
assert.equal(configurationKey({ seat_setting: '4' }), configurationKey({ seat_setting: '4', custom: [{ label: 'Валик', value: '3' }] }), 'the key of a set does not know it');

// --- The seated hip machines have their foot supports in the list (the first half of the issue).
for (const exercise of [{ canonicalKey: 'seated_hip_abduction', muscleGroup: 'Ягодицы' }, { canonicalKey: 'rebuild_legs_90', muscleGroup: 'Ноги' }, { canonicalKey: 'rebuild_legs_89', muscleGroup: 'Ноги' }]) {
  assert.ok(settingFieldsFor({ ...exercise, onMachine: true }).machine.includes('foot_support_setting'), exercise.canonicalKey);
}

// --- The form: rows of a name and a value with a cross, one button to add, no caption under it.
const picker = read('../src/components/EquipmentInstancePicker.jsx');
assert.match(picker, /className="machine-custom-row"/);
assert.match(picker, /<label className="execution-settings-field"><span>Название<\/span>\s*<input aria-label=\{`Новая характеристика \$\{index\+1\}: название`\} maxLength=\{40\} value=\{row\.label\}/);
assert.match(picker, /<label className="execution-settings-field"><span>Значение<\/span>\s*<input aria-label=\{`Новая характеристика \$\{index\+1\}: значение`\} maxLength=\{60\} value=\{row\.value\}/);
// No field of the sheet has a hint inside it: the captions stand above.
assert.doesNotMatch(picker, /placeholder/);
assert.match(picker, /className="machine-custom-remove" aria-label=\{`Убрать характеристику /);
assert.match(picker, /custom\.length<CUSTOM_CHARACTERISTICS_LIMIT&&<button type="button" className="machine-custom-add"[^\n]*>\+ Новая характеристика<\/button>/);
assert.match(picker, /normalizeConfiguration\(form\.settings\);normalizeCustomCharacteristics\(form\.settings\.custom\);/, 'checked before saving');
assert.match(picker, /readCustomCharacteristics\(settings\?\.custom\)\.filter\(row=>row\.value\)\.map\(row=>\[row\.label,row\.value\]\)/, 'listed under the machine');
const editor = read('../src/components/ExerciseConfigurationEditor.jsx');
assert.match(editor, /\.\.\.describeSettings\(selected\.settings,machineFields\),\.\.\.describeCustomCharacteristics\(selected\.settings\?\.custom\)/, 'shown in the card after the listed ones');
const equipment = read('../src/lib/exerciseEquipment.js');
assert.match(equipment, /custom:readCustomCharacteristics\(row\?\.custom_settings\)/);
assert.match(equipment, /const values=\{\.\.\.listed,custom_settings:custom,name:instance\.custom_name\};/);
assert.match(equipment, /custom:normalizeCustomCharacteristics\(settings\.custom\)/);
const css = ['exercises', 'workout'].map((sheet) => read(`../src/styles/${sheet}.css`)).join('\n');
assert.match(css, /\.machine-custom-row \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) var\(--control-small\);\s*gap: var\(--space-2\);\s*align-items: end;/);
assert.match(css, /\.machine-custom-remove \{[^}]*width: var\(--control-small\);\s*height: var\(--control-small\);/);
assert.match(css, /\.machine-custom-remove::after \{\s*content: '';\s*position: absolute;\s*inset: -6px;/);
assert.match(css, /\.machine-form > \.machine-custom-add \{\s*height: var\(--control-button\);\s*border-radius: 12px;/);

// --- The column.
const db = new PGlite();
const uuid = (group, n) => `${group}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const alice = uuid(1, 1), STACK = uuid(2, 1), ABDUCTION = uuid(3, 1), MACHINE = uuid(6, 1);
const rows = async (sql, values) => (await db.query(sql, values)).rows;
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon;
    insert into auth.users values('${alice}');`);
  await db.exec(read('../supabase/schema/exercises.sql'));
  for (const name of ['20261015084238_exercise_catalog_v2_foundation.sql', '20261015090011_exercise_machine_profiles.sql', '20261129160000_machine_characteristics.sql']) await db.exec(read(`../supabase/migrations/${name}`));
  await db.exec(`insert into machine_profiles(id,code,name_ru,machine_category,loading_mechanism) values ('${STACK}','test_stack','Блочный со стеком','selectorized','stack');
    insert into exercises(id,name,muscle_group,exercise_type,movement_type,measurement_type,load_mode,laterality) values
      ('${ABDUCTION}','Отведение ног сидя в тренажёре','Ягодицы','Силовое','Отведение','weight_reps','stack','bilateral');
    insert into exercise_machine_profiles values ('${ABDUCTION}','${STACK}');
    insert into equipment_instances(id,owner_user_id,machine_profile_id,custom_name) values ('${MACHINE}','${alice}','${STACK}','Hammer');
    insert into exercise_configurations(owner_user_id,exercise_id,equipment_instance_id,name,seat_setting) values ('${alice}','${ABDUCTION}','${MACHINE}','Hammer','4');`);

  const migration = read('../supabase/migrations/20261225100000_machine_custom_characteristics.sql');
  await db.exec(migration);
  await db.exec(migration); // can be run again
  assert.deepEqual(await rows('select seat_setting, custom_settings from exercise_configurations'), [{ seat_setting: '4', custom_settings: [] }], 'the rows that exist keep what they had');

  // The person writes their own rows through the same policy as the rest of the characteristics.
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${alice}',false)`);
  await db.query('update exercise_configurations set custom_settings=$1', [JSON.stringify([{ label: 'Положение упоров для ног', value: '3' }])]);
  assert.deepEqual((await rows('select custom_settings from exercise_configurations'))[0].custom_settings, [{ label: 'Положение упоров для ног', value: '3' }]);
  const refused = (value) => assert.rejects(db.query('update exercise_configurations set custom_settings=$1', [JSON.stringify(value)]), (error) => error.code === '23514');
  await refused({ label: 'Валик' });
  await refused(Array.from({ length: 11 }, (_, n) => ({ label: `Х${n}`, value: '1' })));
  await refused([{ label: 'Валик', value: 'х'.repeat(5000) }]);
} finally {
  await db.close();
}

console.log('A machine keeps the characteristics its owner added.');
