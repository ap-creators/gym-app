// Issue #178: what an exercise is done with is a setting, «Снаряд», not a part of its name. The cards of
// one movement stay in the base, each with its clips, technique, machines and results; they carry one
// name, are one row of a list, and «Снаряд» in «Настройки выполнения» moves the exercise to the card
// of the chosen implement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const {
  IMPLEMENT_FAMILIES, IMPLEMENT_FIELD, IMPLEMENT_TITLE, implementFamilyOf, implementChoices, implementOf,
  movementExerciseIds, movementKeyOf, withImplementSetting, shownImplementSettings, chosenImplement, implementStartSettings,
  programExerciseWithImplement, implementSearchText, collapseImplementFamilies,
} = await import('../src/lib/exerciseImplements.js');
const { describeSettings, variationField } = await import('../src/lib/exerciseConfiguration.js');

// --- The list against the base ----------------------------------------------------------------------
const catalogue = new Map();
for (const part of ['legs', 'chest', 'arms', 'shoulders', 'back']) {
  for (const exercise of JSON.parse(read(`data/exercise-catalog/rebuilt-${part}-from-sheet.json`)).exercises) {
    catalogue.set(exercise.canonical_key, exercise);
  }
}
const pairs = read('supabase/migrations/20261225110000_exercises_by_arm_and_leg.sql');
const members = IMPLEMENT_FAMILIES.flatMap((family) => family.members.map((member) => ({ family, member })));

assert.equal(IMPLEMENT_FAMILIES.length, 50, 'the movements done with several implements');
assert.equal(members.length, 155, 'their cards');
assert.equal(new Set(members.map(({ member }) => member.key)).size, members.length, 'a card belongs to one movement');
assert.equal(new Set(members.map(({ member }) => member.id)).size, members.length);
assert.equal(new Set(IMPLEMENT_FAMILIES.map((family) => family.name)).size, IMPLEMENT_FAMILIES.length);

for (const { family, member } of members) {
  assert.ok(family.members.length >= 2 || member.options?.length >= 2, `${family.name}: there is a choice`);
  assert.ok(Boolean(member.label) !== Boolean(member.axis), `${member.key}: an implement of its own or an axis of them`);
  const card = catalogue.get(member.key);
  if (!card) {
    // The cards of one arm were made of the cards of two (#239): they are not rows of the sheet. Nor is
    // the press in the cable machine, which the live base holds and the files of the sheet do not.
    assert.match(member.key, /_one_(arm|leg)$|^rebuild_chest_70$/, `${member.key} is a card of the base`);
    assert.ok(pairs.includes(`'${member.key}'`), `${member.key} is known to the migration of the pairs`);
    continue;
  }
  assert.equal(card.name, family.name, `${member.key} carries the name of the movement in the catalogue file`);
  if (member.axis) {
    const axis = card.variation_axes.find((item) => item.label === member.axis);
    assert.ok(axis, `${member.key} has the axis «${member.axis}»`);
    assert.deepEqual(axis.options.map((option) => option.label), member.options, `${member.key}: the options of «${member.axis}»`);
  }
}
// What a person chooses from never repeats inside a movement.
for (const family of IMPLEMENT_FAMILIES) {
  const labels = implementChoices(family).map((choice) => choice.label);
  assert.equal(new Set(labels).size, labels.length, `${family.name}: every implement once`);
  assert.ok(labels.every((label) => label === label.toLocaleLowerCase('ru') || /Смита|Скотта|EZ|Z/.test(label)), `${family.name}: implements read as words of a sentence`);
}
// Two cards of the base carry one name only when «Снаряд» tells them apart.
const byName = new Map();
for (const card of catalogue.values()) byName.set(card.name, [...(byName.get(card.name) ?? []), card.canonical_key]);
// (The hyperextension stood in two sheets, legs and back, long before: one of the two is retired.)
for (const [name, keys] of byName) {
  if (keys.length < 2 || name === 'Гиперэкстензия в горизонтальном тренажёре') continue;
  const family = IMPLEMENT_FAMILIES.find((item) => item.name === name);
  assert.ok(family, `«${name}» is the name of ${keys.length} cards, so it is a movement with «Снаряд»`);
  assert.ok(keys.every((key) => family.members.some((member) => member.key === key)), `every «${name}» is a card of that movement`);
}
// The upsert files hold the same names, so running one again does not bring the old names back.
for (const part of ['legs', 'chest', 'arms', 'shoulders', 'back']) {
  const sql = read(`data/exercise-catalog/rebuild-${part}-upsert.sql`);
  for (const { family, member } of members.filter(({ member: item }) => item.key.startsWith(`rebuild_${part}_`) && catalogue.has(item.key))) {
    assert.ok(sql.includes(`"name":${JSON.stringify(family.name)},"canonical_key":"${member.key}"`), `${member.key} in rebuild-${part}-upsert.sql`);
  }
}

// --- The migration of the names -----------------------------------------------------------------------
const rename = read('supabase/migrations/20261225140000_exercise_names_without_implement.sql');
const [renames, formerNames] = rename.split('create temporary table implement_former_names');
const pair = (key, name) => `('${key}', '${name.replaceAll("'", "''")}')`;
for (const { family, member } of members) {
  if (member.was === family.name) assert.ok(!renames.includes(`('${member.key}',`), `${member.key} keeps its name`);
  else assert.ok(renames.includes(pair(member.key, family.name)), `${member.key} is renamed to «${family.name}»`);
}
// A program of the catalogue names its exercises and joining it finds the card by that name, never
// guessing among several. So a card is still found by the name it had, and one card of a movement by
// the name of the movement: each such name means one card only.
const former = [...formerNames.split('insert into public.exercise_aliases')[0].matchAll(/\('([a-z0-9_]+)', '((?:[^']|'')*)'\)/g)]
  .map((match) => ({ key: match[1], name: match[2].replaceAll("''", "'") }));
const plainName = (text) => text.trim().toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ');
const meant = new Map();
for (const row of former) {
  assert.ok(!meant.has(plainName(row.name)), `«${row.name}» means one card only`);
  meant.set(plainName(row.name), row.key);
}
for (const { family, member } of members) {
  if (member.was !== family.name) assert.equal(meant.get(plainName(member.was)), member.key, `${member.key} is still found by «${member.was}»`);
}
for (const family of IMPLEMENT_FAMILIES) {
  const keeper = family.members.find((member) => member.was === family.name) ?? family.members[0];
  assert.equal(meant.get(plainName(family.name)), keeper.key, `«${family.name}» alone means its first card`);
}
assert.equal(former.length, members.filter(({ family, member }) => member.was !== family.name).length + IMPLEMENT_FAMILIES.length);
assert.match(rename, /insert into public\.exercise_aliases \(exercise_id, alias, language, alias_type\)\s*select exercise\.id, former\.former_name, 'ru', 'legacy'[\s\S]*?where not exists/, 'the names a card had are kept as hidden names, once');
assert.match(rename, /when \(select count\(\*\) from preferred\)=1 then \(select id from preferred\)\s*when \(select count\(\*\) from former\)=1 then \(select id from former\)\s*else null end/, 'a name that does not tell is looked up among the names cards had; never a guess among several');
assert.match(rename, /update public\.program_workout_exercises[\s\S]*?item\.exercise_name_snapshot = exercise\.name/, 'a program shows the copy of the name first: the copy follows');
assert.match(rename, /update public\.scheduled_workout_exercises[\s\S]*?item\.exercise_name_snapshot = exercise\.name/);
assert.doesNotMatch(rename, /update public\.workout_session_exercises/, 'a workout already done says what was written then');
assert.doesNotMatch(rename, /delete from|retired|exercise_id =\s*renamed/i, 'no card is removed and no link is moved');
assert.match(read('tests/smoke/database.mjs'), /20261225140000_exercise_names_without_implement\.sql/, 'the tester gives its base the same names');

// --- «Снаряд» in the settings -------------------------------------------------------------------------
const barbell = { canonicalKey: 'rebuild_legs_60' };
const found = implementFamilyOf(barbell);
assert.equal(found.family.name, 'Румынская тяга');
assert.equal(implementFamilyOf({ id: found.member.id }).member.key, 'rebuild_legs_60', 'a card is known by its id too');
assert.equal(implementFamilyOf({ canonical_key: 'rebuild_legs_60', owner_id: 'someone' }), null, 'an own exercise is never a card of the base');
assert.equal(implementFamilyOf({ canonical_key: 'rebuild_legs_115' }), null);

const stance = { field: variationField('Пятки'), label: 'Пятки', options: ['на полу', 'на подставке'] };
const fields = withImplementSetting(barbell, { machine: [], exercise: [stance.field], definitions: [stance] });
assert.equal(fields.definitions[0].field, IMPLEMENT_FIELD);
assert.equal(fields.definitions[0].label, IMPLEMENT_TITLE);
assert.equal(fields.definitions[0].required, true, 'an exercise is always done with something: no «Не выбрано»');
assert.deepEqual(fields.definitions[0].options, implementChoices(found.family).map((choice) => choice.label));
assert.deepEqual(fields.exercise, [IMPLEMENT_FIELD, stance.field]);
const plain = { machine: [], exercise: [stance.field], definitions: [stance] };
assert.equal(withImplementSetting({ canonicalKey: 'rebuild_legs_115' }, plain), plain, 'other exercises are asked what they were');

const shown = shownImplementSettings(barbell, { [stance.field]: 'на полу' });
assert.equal(shown[IMPLEMENT_FIELD], found.member.label);
assert.deepEqual(chosenImplement(barbell, shown), { settings: { [stance.field]: 'на полу' }, choice: null }, 'the same implement: only the settings of the card are kept');
const other = implementChoices(found.family).find((choice) => choice.key !== 'rebuild_legs_60');
const moved = chosenImplement(barbell, { ...shown, [IMPLEMENT_FIELD]: other.label });
assert.equal(moved.choice.key, other.key, 'another implement is another card');
assert.ok(!(IMPLEMENT_FIELD in moved.settings), '«Снаряд» itself is never stored with the sets');

// A card that asked the implement by its own axis shows it as «Снаряд», once.
const lunge = { canonicalKey: 'rebuild_legs_21' };
const lungeAxis = variationField('Отягощение');
const lungeFields = withImplementSetting(lunge, { machine: [], exercise: [lungeAxis], definitions: [{ field: lungeAxis, label: 'Отягощение', options: ['штанга', 'гантели', 'без отягощения'] }] });
assert.deepEqual(lungeFields.exercise, [IMPLEMENT_FIELD]);
assert.deepEqual(lungeFields.definitions[0].options, ['штанга', 'гантели', 'без отягощения', 'тренажёр Смита']);
assert.equal(implementOf(lunge, { [lungeAxis]: 'гантели' }), 'гантели');
assert.equal(shownImplementSettings(lunge, { [lungeAxis]: 'гантели' })[IMPLEMENT_FIELD], 'гантели');
assert.deepEqual(chosenImplement(lunge, { [IMPLEMENT_FIELD]: 'штанга' }), { settings: { [lungeAxis]: 'штанга' }, choice: null }, 'the card keeps the choice under its own axis');
const smith = chosenImplement(lunge, { [IMPLEMENT_FIELD]: 'тренажёр Смита' });
assert.equal(smith.choice.key, 'rebuild_legs_22');
assert.deepEqual(implementStartSettings(smith.choice), {});
const back = chosenImplement({ canonicalKey: 'rebuild_legs_22' }, { [IMPLEMENT_FIELD]: 'гантели' });
assert.equal(back.choice.key, 'rebuild_legs_21');
assert.deepEqual(implementStartSettings(back.choice), { [lungeAxis]: 'гантели' }, 'the card starts with the implement that was chosen');

// The line under the name: the implement first, as it is, then the rest.
assert.deepEqual(describeSettings({ [IMPLEMENT_FIELD]: 'гантели', [stance.field]: 'на полу' }, [stance.field, IMPLEMENT_FIELD]).slice(0, 1), ['Гантели']);

// A program: the exercise becomes the other card, its place, sets and plan stay.
const item = { id: 'a', linkedExerciseId: 'a', sourceWorkoutExerciseId: 'row-1', uid: 'u1', name: 'Румынская тяга', prescription: '3×8', sets: [{ reps: '8' }], supersetGroup: 'g', configuration: { [stance.field]: 'на полу' } };
const next = programExerciseWithImplement(item, { id: other.id, name: 'Румынская тяга', canonical_key: other.key, variation_axes: [], equipment: 'Гантели', muscle_group: 'Ноги' }, other);
assert.equal(next.linkedExerciseId, other.id);
assert.equal(next.canonical_key, other.key);
assert.deepEqual([next.uid, next.sourceWorkoutExerciseId, next.prescription, next.sets, next.supersetGroup], [item.uid, item.sourceWorkoutExerciseId, item.prescription, item.sets, item.supersetGroup]);
assert.deepEqual(next.configuration, {}, 'the settings of another card start again');

// --- One row of a list ---------------------------------------------------------------------------------
const cards = [
  { id: 'x', name: 'Разгибания ног', canonical_key: 'rebuild_legs_115' },
  ...found.family.members.map((member) => ({ id: member.id, name: found.family.name, canonical_key: member.key })),
  { id: 'mine', name: 'Румынская тяга', owner_id: 'me' },
];
const rows = collapseImplementFamilies(cards);
assert.deepEqual(rows.map((row) => row.id), ['x', found.family.members[0].id, 'mine'], 'one row for the movement; an own exercise is its own row');
assert.equal(rows[1].implementLabels.length, implementChoices(found.family).length, 'the row names every implement behind it');
assert.ok(rows[1].implementLabels.every((label) => label[0] === label[0].toLocaleUpperCase('ru')));
const preferred = collapseImplementFamilies(cards, { prefer: (card) => card.id === found.family.members[1].id });
assert.equal(preferred[1].id, found.family.members[1].id, 'the classic card stands for the movement');
const chosen = collapseImplementFamilies(cards, { selectedIds: [found.family.members[2].id], prefer: (card) => card.id === found.family.members[1].id });
assert.equal(chosen[1].id, found.family.members[2].id, 'a card already chosen keeps the row');
assert.equal(collapseImplementFamilies(cards.slice(2, 3))[0].id, cards[2].id, 'a filter that leaves one card shows that card');
assert.match(implementSearchText(cards[1]), /со штангой/i, 'the card is found by the name it had');
assert.equal(implementSearchText(cards[0]), '');
// The statistics and the records count a movement as one exercise, whatever it was done with.
const memberIds = found.family.members.map((member) => member.id);
assert.deepEqual(movementExerciseIds(memberIds[1]), [memberIds[1], memberIds[0], ...memberIds.slice(2)], 'every card of the movement, its own first');
assert.deepEqual(movementExerciseIds(cards[0].id), [cards[0].id], 'a card outside the list stands alone');
assert.deepEqual(movementExerciseIds(null), []);
for (const id of memberIds) assert.equal(movementKeyOf(id), memberIds[0], 'one key for the movement');
assert.equal(movementKeyOf(cards[0].id), cards[0].id);
assert.equal(movementKeyOf(null), null);

// --- Where it is wired ---------------------------------------------------------------------------------
const active = read('src/components/workout-session/ActiveWorkout.jsx');
assert.match(active, /settingFieldsOf = \(exercise\) => withImplementSetting\(exercise, settingFieldsFor\(/);
assert.match(active, /onChange=\{\(configuration\) => changeShownSettings\(settingsExercise, configuration\)\}/);
assert.equal(active.match(/shownImplementSettings\(/g).length, 3, 'the card, the superset member and the sheet show the implement');
// Another implement is another card: the choice is applied the moment it is made and the sheet closes.
assert.match(active, /appliesAtOnce=\{\(configuration\) => Boolean\(chosenImplement\(settingsExercise, configuration\)\.choice\)\}/);
assert.match(read('src/components/ExerciseConfigurationEditor.jsx'), /const choose=next=>\{if\(appliesAtOnce\?\.\(next\)\)\{onChange\(next\);onClose\(\);\}else setDraft\(next\);\};/);
const opened = read('src/components/workout-session/OpenedWorkout.jsx');
assert.match(opened, /async function changeImplement\(exercise, choice\) \{\s*await flushPendingSetEdits\(\);\s*await changeSessionExerciseImplement\(exercise\.id, choice\.id, implementStartSettings\(choice\)\);\s*setVersion/, 'typed sets are saved before the row changes its card');
assert.match(read('src/components/workout-session/LoadedWorkout.jsx'), /onImplementChange=\{onImplementChange\}/);
assert.match(read('src/lib/workoutSessions.js'), /rpc\('change_session_exercise_implement', \{\s*p_session_exercise_id: sessionExerciseId, p_exercise_id: exerciseId, p_configuration:/);
assert.match(read('src/components/ExecutionSettingFields.jsx'), /\(!required\|\|current===''\)&&<option value="">Не выбрано<\/option>/);
const program = read('src/components/ProgramSupersetEditor.jsx');
assert.match(program, /onReplace\(programExerciseWithImplement\(exercise,card,choice\)\)/);
assert.match(read('src/components/CreateProgramCycleScreen.jsx'), /onReplace=\{\(next\) => updateExercise\(key, \(\) => next\)\}/);
const browser = read('src/components/TrainingExerciseBrowser.jsx');
assert.match(browser, /listedExercises\(filterExerciseList\(/, 'the list is filtered by every card, then shown by movement');
assert.match(browser, /Показано \{visible\.length\} из \{sourceCount\} упражнений/);
const picker = read('src/components/ExerciseLibraryPicker.jsx');
assert.match(picker, /listedExercises\(filterExerciseList\(items, filterConfig\)\.filter\(offered\), \{ selectedIds \}\)/);
assert.match(picker, /const exercise = library\.all\.find\(\(item\) => item\.id === row\.id\) \?\? row;/);
// A replacement never offers another implement of the same movement: that is «Снаряд».
assert.match(picker, /return !family \|\| implementFamilyOf\(exercise\)\?\.family !== family;/);
assert.match(picker, /replacementSuggestions\(replacing\.exercise, library\.all, \{ performedIds: replacing\.performedIds \}\)\.filter\(offered\)/);
const details = read('src/components/ExerciseDetailsContent.jsx');
assert.match(details, /implementChoices\(family\.family\)\.map\(choice => <button/);
assert.match(details, /axisIndex === ownImplementAxis \? null :/, 'the card\'s own axis of the implement is not shown twice');
const statisticsSource = read('src/lib/statistics.js');
assert.match(statisticsSource, /return movementKeyOf\(successors\.find\(done\) \?\? own\);/, 'one exercise of the statistics for a movement');
assert.doesNotMatch(statisticsSource, / · /, 'and one name: the implement is not added to it');
const completedSource = read('src/components/workout-session/CompletedWorkout.jsx');
assert.match(completedSource, /getExerciseHistorySummary\(row\.exercise\.exerciseId, entry\.session\.id, row\.exercise, movementExerciseIds\(row\.exercise\.exerciseId\)\.slice\(1\)\)/, 'a record is that of the movement');
assert.match(read('src/lib/workoutSessions.js'), /\[exerciseKey, \.\.\.withKeys\]\.flatMap\(\(key\) => historyExerciseKeys\(key\)\)/);
assert.match(read('src/components/workout-session/ActiveWorkout.jsx'), /getExerciseHistorySummary\(exercise\.exerciseId, [^,()]+, exercise\)/, '«История» of a card stays that of the implement in hand');

// --- The server ------------------------------------------------------------------------------------------
const rpc = read('supabase/migrations/20261225130000_exercise_implement_choice.sql');
assert.match(rpc, /create or replace function public\.change_session_exercise_implement\(/);
assert.match(rpc, /security invoker/);
assert.match(rpc, /set search_path = ''/);
assert.match(rpc, /revoke all on function public\.change_session_exercise_implement\(uuid, uuid, jsonb\) from public, anon;/);
assert.match(rpc, /grant execute on function public\.change_session_exercise_implement\(uuid, uuid, jsonb\) to authenticated;/);
assert.doesNotMatch(rpc, /delete from|workout_sets/i, 'the sets already done stay with the row');

console.log('exercise implements: ok');
