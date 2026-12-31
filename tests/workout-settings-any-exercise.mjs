// Issue #173: «как выполняю» (grip, stance, bench: what the owner calls the variation of an exercise)
// can be chosen for any exercise of a workout, a one-off workout included, and the next workout opens
// the exercise with what was chosen. Before, the line stood only
// in cards of exercises with a measurement contract, and no exercise of the shared base has one: in a
// program the settings are planned in the editor, in a one-off workout there was nowhere to choose them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AXES_NOT_ASKED, settingFieldsFor, catalogVariationAxesOf, catalogSettingValues } from '../src/lib/executionSettingFields.js';
import { configurationKey, MACHINE_CHOICE_KEY, parseConfigurationKey, describeSettings } from '../src/lib/exerciseConfiguration.js';
import { workoutPart } from './workout-screen-source.mjs';

// Windows checkouts get CRLF: the matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const between = (source, from, to) => {
  const start = source.indexOf(from);
  assert.notEqual(start, -1, `${from} not found`);
  const end = source.indexOf(to, start + from.length);
  assert.notEqual(end, -1, `${to} not found`);
  return source.slice(start, end);
};

// --- Saving. A stand-in for supabase-js that keeps the workout's exercise rows.
const rows = [
  { id: 'row-bench', workout_session_id: 'session', configuration: null },
  { id: 'row-squat', workout_session_id: 'session', configuration: { stance_width_setting: 'узкая' } },
];
const world = { fail: null, updates: [] };
function query(table) {
  assert.equal(table, 'workout_session_exercises');
  const filters = [];
  let payload = null;
  const builder = {
    update(values) { payload = values; return builder; },
    eq(key, wanted) { filters.push((row) => row[key] === wanted); return builder; },
    then(resolve, reject) {
      return Promise.resolve().then(() => {
        if (world.fail) return { data: null, error: world.fail };
        const targets = rows.filter((row) => filters.every((test) => test(row)));
        world.updates.push({ ids: targets.map((row) => row.id), payload });
        targets.forEach((row) => Object.assign(row, payload));
        return { data: null, error: null };
      }).then(resolve, reject);
    },
  };
  return builder;
}
globalThis.__settingsAnyExerciseTest = { client: { from: query }, resilience: await import('../src/lib/requestResilience.js') };
const sessionsSource = read('src/lib/workoutSessions.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__settingsAnyExerciseTest.client;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__settingsAnyExerciseTest.resilience;')
  .replace("from './setResult.js'", `from '${new URL('../src/lib/setResult.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`);
assert.doesNotMatch(sessionsSource, /from '\.\//, 'the service is loaded with every import replaced');
const { updateExerciseConfiguration } = await import(`data:text/javascript;base64,${Buffer.from(sessionsSource).toString('base64')}`);

// What the sheet hands over: every field of the exercise, the ones left alone as null or ''.
await updateExerciseConfiguration('row-bench', { grip_width_setting: 'узкий', grip_type_setting: ' обратный ', bench_angle_setting: null, heels_setting: '  ' });
assert.deepEqual(rows[0].configuration, { grip_width_setting: 'узкий', grip_type_setting: 'обратный', bench_angle_setting: null, heels_setting: null },
  'every field the sheet reports is kept, the ones not chosen as null');
assert.deepEqual(world.updates.at(-1).ids, ['row-bench'], 'only this exercise of this workout');
assert.deepEqual(rows[1].configuration, { stance_width_setting: 'узкая' }, 'another card keeps its own');
// Everything set back to «Не выбрано» is a choice too: the fields stay in the row as null, so neither
// the value planned by the program nor last time's comes back into them.
await updateExerciseConfiguration('row-squat', { stance_width_setting: '', toes_direction_setting: null });
assert.deepEqual(rows[1].configuration, { stance_width_setting: null, toes_direction_setting: null });
await updateExerciseConfiguration('row-bench', null);
assert.equal(rows[0].configuration, null, 'nothing reported, nothing kept');
// A refusal and a dead connection both say what was not saved.
const silenced = console.error;
console.error = () => {};
try {
  world.fail = { code: '42501', message: 'permission denied' };
  await assert.rejects(updateExerciseConfiguration('row-bench', { grip_width_setting: 'узкий' }), (error) => error.message === 'Не удалось сохранить настройки выполнения.');
  world.fail = new TypeError('Failed to fetch');
  await assert.rejects(updateExerciseConfiguration('row-bench', { grip_width_setting: 'узкий' }), (error) => error.message.startsWith('Не удалось сохранить настройки выполнения. '));
} finally { console.error = silenced; world.fail = null; }

// The stored row comes back as the settings the card opens with, on this phone or another one.
assert.match(sessionsSource, /plannedConfiguration: row\.configuration && Object\.keys\(row\.configuration\)\.length \? row\.configuration : null,/);
const reader = between(sessionsSource, 'async function readWorkoutSession(', 'export async function startWorkout(');
assert.match(reader, /\.from\('workout_session_exercises'\)\s*\.select\('[^']*\bconfiguration\b[^']*'\)/);
assert.match(reader, /\.\.\.plannedExecution\(row\),/);

// --- The card. An exercise of the shared base has no contract, yet it has settings to choose.
for (const [muscleGroup, field] of [['Грудь', 'grip_width_setting'], ['Грудь', 'bench_angle_setting'], ['Ноги', 'stance_width_setting'], ['Спина', 'grip_type_setting'], ['Плечи', 'bench_angle_setting'], ['Руки', 'grip_type_setting']]) {
  const fields = settingFieldsFor({ canonicalKey: 'rebuild_any_1', muscleGroup, onMachine: false });
  assert.ok(fields.exercise.includes(field), `${muscleGroup}: ${field}`);
  assert.deepEqual(fields.machine, [], 'no machine without a contract');
}

const workout = workoutPart('ActiveWorkout.jsx', 'CompletedWorkout.jsx');
const active = between(workout, 'function ActiveWorkout(', 'function CompletedWorkout(');
// Both cards (an exercise alone and a member of a superset): the memo no longer asks for a contract,
// and since #233 neither does the machine's line.
// Issue #255: each of the two lines also follows its switch in «Настройки тренировки».
const memos = active.match(/<div className="exercise-execution-settings">\{cardLines\.machine && hasMachineRow\((?:member\.)?exercise\) && <MachineRow [\s\S]{0,400}?kind: 'machine' \}\)\} \/>\}\{cardLines\.execution && <ExecutionSettingsRow equipmentStatus=\{settingsStatusOf\((?:member\.)?exercise\)\} [\s\S]{0,300}?kind: 'settings' \}\)\} \/>\}<\/div>/g) || [];
assert.equal(memos.length, 2, 'the single card and the superset member');
assert.doesNotMatch(active, /metricContract && <div className="exercise-execution-settings">/, 'the memo itself does not depend on the contract');
// Issue #233: no exercise of the shared base has a contract, so a machine that waited for one was never
// shown. The catalog's link decides; the machines are loaded and kept by the exercise itself.
assert.doesNotMatch(active, /metricContract && <MachineRow|metricContract\?\.exercise_id/, 'a machine does not need a contract');
// Issue #285: an exercise done at a block or a crossover has no machine to choose, whatever is linked.
assert.match(active, /const machinesOf = useCallback\(\(exercise\) => \(doneWithoutMachine\(exercise\) \? null : equipment\.byExercise\[String\(exercise\.linkedExerciseId\)\] \|\| null\), \[equipment\]\);/);
assert.match(active, /workout\.exercises\.map\(\(exercise\) => exercise\.linkedExerciseId\)\.filter\(Boolean\)/);
assert.match(active, /const hasMachineRow = \(exercise\) => !doneWithoutMachine\(exercise\) && Boolean\(machinesOf\(exercise\) \|\| exercise\.metricContract \|\| rebuiltExerciseMachines\[exercise\.canonicalKey\]\);/);
// Without a contract there are no machines to wait for: the line is there at once.
assert.match(active, /const settingsStatusOf = \(exercise\) => \(exercise\.metricContract \? equipment\.status : 'ready'\);/);
// The sheet opens for any exercise; «Тренажёр» for one with the machine's line.
assert.match(active, /const settingsExercise = settingsSheet \? workout\.exercises\.find\(\(exercise\) => exercise\.id === settingsSheet\.id && \(hasMachineRow\(exercise\) \|\| settingsSheet\.kind === 'settings'\)\) \|\| null : null;/);
assert.match(active, /exerciseId=\{settingsExercise\.linkedExerciseId \?\? null\}/);
assert.doesNotMatch(active, /settingsExercise\.metricContract\.exercise_id/, 'no crash on an exercise without a contract');
// What is chosen shows in the card at once and is written to the workout's exercise row; a failed
// write is reported in the footer like every other failure of this screen.
assert.match(active, /function changeExecutionConfiguration\(exercise, configuration\) \{\s*patchExecutionSettings\(exercise, \{ configuration \}\);/);
assert.match(active, /updateExerciseConfiguration\(exercise\.id, row\)\.catch\(\(e\) => setLocalError\(e\.message\)\);/);
// Issue #233: the row also keeps the machine. Either change adds to the row and leaves the other's part.
assert.equal(MACHINE_CHOICE_KEY, 'equipment_instance_id');
assert.match(active, /MACHINE_CHOICE_KEY in kept \? \{ \.\.\.configuration, \[MACHINE_CHOICE_KEY\]: kept\[MACHINE_CHOICE_KEY\] \} : configuration/);
assert.match(active, /saveExerciseRow\(exercise, \{ \.\.\.exercise\.plannedConfiguration, \[MACHINE_CHOICE_KEY\]: equipmentInstanceId \}\);/);
assert.match(active, /\{ \.\.\.item, plannedConfiguration: row \}/, 'the next change starts from this row');
assert.match(active, /onEquipmentChange=\{\(equipmentInstanceId\) => chooseMachine\(settingsExercise, equipmentInstanceId\)\}/);
// A machine is not a setting: it never gets into the key of the settings.
assert.equal(configurationKey({ [MACHINE_CHOICE_KEY]: 'machine' }), 'standard');
// A replaced exercise keeps its row but not the machine and the grip of the one that left.
// The exercise that left is kept aside with them for «Вернуть» (#279).
assert.match(sessionsSource, /note: null, configuration: null, replaced_from: previous \}\)/);
assert.match(active, /!chosen\.exerciseId \|\| chosen\.exerciseId === exercise\.exerciseId/);
assert.match(active, /\.\.\.patch, exerciseId: exercise\.exerciseId \}/);
// Issue #178: the sheet's choice goes through «Снаряд» first; the same card keeps it as a setting.
assert.match(active, /onChange=\{\(configuration\) => changeShownSettings\(settingsExercise, configuration\)\}/);
assert.match(active, /if \(!choice\) \{ changeExecutionConfiguration\(exercise, settings\); return; \}/);
assert.match(workout, /\n  updateExerciseConfiguration,\n/);
// The row's settings are what a card starts with when this phone holds no choice of its own.
assert.match(active, /const card = exercise\.plannedConfiguration;[\s\S]{0,700}?return \{ configuration: \{ \.\.\.STANDARD_EXECUTION\.configuration, \.\.\.startingSettings\(\{ card, plan, remembered: inherited\?\.settings \}\) \}, equipmentInstanceId: machineId \};/);

// --- Last time's settings and machine. No set carries them (#206): every exercise takes them
// from the cards of its past workouts, loaded together with the grey hints of the sets.
// Issue #290: which of them a workout takes is decided in executionMemory.js (tests/execution-memory.mjs).
assert.match(workout, /getPreviousWorkout\(JSON\.parse\(previousKeys\), session\.id, programScheduledWorkoutId\)\.then\(\(found\) => \{ if \(active\) \{ setPreviousSets\(found\.sets\); setPreviousCards\(\{ cards: found\.cards, plans: found\.plans \}\); \} \}\)/);
assert.match(workout, /const kept = rememberedExecution\(previousCards\.cards\.get\(String\(exercise\.exerciseId\)\), \{ standalone: workout\.standalone \}\);/);
assert.match(workout, /\[workout\.exercises, workout\.standalone, previousCards\]\);/, 'the cards follow the settings once they load');
assert.match(sessionsSource, /\.select\(`id, exercise_id, exercise_name_snapshot, workout_session_id, position, configuration\$\{inProgram \? ', scheduled_workout_exercises\(configuration\)' : ''\}`\)/);

// --- The program editor offers the same fields as the workout: by the main group («Ноги»), not by
// the muscle shown in the card («ППБ»), which no list knows and which a saved program does not keep.
const editor = read('src/components/ProgramSupersetEditor.jsx');
assert.match(editor, /settingFieldsFor\(\{ canonicalKey, muscleGroup: exercise\.muscle_group \|\| muscleOf\(exercise\) \|\| null, /);
assert.notDeepEqual(settingFieldsFor({ muscleGroup: 'Ноги' }).exercise, settingFieldsFor({ muscleGroup: 'ППБ' }).exercise, 'the shown muscle would offer a grip for a squat');

// --- Every catalog exercise uses its exact variation axes, including arbitrary labels. Issue #283: but
// for the axes the owner took out of the settings of six cards (tests/catalog-axes-not-asked.mjs).
for (const name of ['legs','chest','arms','shoulders','back']) {
  const snapshot=JSON.parse(read('data/exercise-catalog/rebuilt-'+name+'-from-sheet.json'));
  for(const exercise of snapshot.exercises){
    const axes=catalogVariationAxesOf(exercise);
    const resolved=settingFieldsFor({canonicalKey:exercise.canonical_key,variationAxes:axes});
    assert.deepEqual(resolved.definitions.map(d=>[d.label,d.options]),
      (exercise.variation_axes??[]).filter(a=>a.options.length&&!(AXES_NOT_ASKED[exercise.canonical_key]??[]).includes(a.label)).map(a=>[a.label,a.options.map(o=>typeof o==='string'?o:o.label)]), exercise.name);
    const chosen=Object.fromEntries(resolved.definitions.map(d=>[d.field,d.options.at(-1)]));
    const recorded=parseConfigurationKey(configurationKey(chosen));
    const expected={...chosen};
    // #366: the sheet snapshot predates the mixed-grip restriction. The old key still decodes
    // exactly, but the settings editor cannot offer that grip with a kettlebell.
    if(exercise.canonical_key==='rebuild_legs_53'){
      assert.equal(recorded['variation:Отягощение'],'гиря');
      assert.equal(recorded.grip_type_setting,'Разнохват');
      expected.grip_type_setting=null;
    }
    assert.deepEqual(catalogSettingValues(recorded,resolved.definitions),expected,exercise.name);
  }
}
const hammerAxes=[{label:'Хват',options:['прямой','параллельный']},{label:'Количество рук',options:['две','одна']}];
// Issue #239: how many arms work is not a setting. The card is the exercise of both arms and its pair
// «… в одну руку» an exercise of its own; both ask the grip alone. A card the rule does not name keeps
// the axis, and what was recorded with it before is still read in the history.
for (const canonicalKey of ['rebuild_back_31','rebuild_back_31_one_arm']) {
  const split=settingFieldsFor({canonicalKey,muscleGroup:'Спина',variationAxes:catalogVariationAxesOf({canonical_key:canonicalKey,variation_axes:hammerAxes})});
  assert.deepEqual(split.exercise,['grip_type_setting'],canonicalKey);
  assert.deepEqual(split.definitions.map(d=>d.options),[['прямой','параллельный']],canonicalKey);
  assert.deepEqual(catalogSettingValues({grip_type_setting:'прямой','variation:Количество рук':'одна'},split.definitions),{grip_type_setting:'прямой'},canonicalKey);
}
const hammer=settingFieldsFor({canonicalKey:'rebuild_back_9999',muscleGroup:'Спина',variationAxes:hammerAxes});
assert.deepEqual(hammer.exercise,['grip_type_setting','variation:Количество рук']);
assert.deepEqual(hammer.definitions.map(d=>d.options),[['прямой','параллельный'],['две','одна']]);
const hammerValue=catalogSettingValues({grip_width_setting:'широкий',grip_type_setting:'прямой','variation:Количество рук':'одна'},hammer.definitions);
assert.deepEqual(hammerValue,{grip_type_setting:'прямой','variation:Количество рук':'одна'});
assert.deepEqual(describeSettings(parseConfigurationKey(configurationKey(hammerValue))),['Прямой хват','В одну руку']);
const hammerBoth={...hammerValue,'variation:Количество рук':'две'};
assert.deepEqual(describeSettings(parseConfigurationKey(configurationKey(hammerBoth))),['Прямой хват','В две руки']);
assert.deepEqual(describeSettings({'variation:Количество рук':'В одну руку'}),['В одну руку']);
assert.deepEqual(describeSettings({'variation:Количество рук':'попеременно'}),['Количество рук: попеременно']);
await updateExerciseConfiguration('row-bench',hammerValue);
assert.deepEqual(rows[0].configuration,hammerValue);
assert.deepEqual(settingFieldsFor({canonicalKey:'rebuild_back_1',muscleGroup:'Спина',variationAxes:[]}).exercise,[]);
assert.match(active,/variationAxes: catalogVariationAxesOf\(exercise\)/);
assert.match(reader,/variationAxes: exercise\?\.variation_axes/);
assert.match(editor,/variationAxes: catalogVariationAxesOf\(exercise\)/);

// --- The stand and the documents.
const mock = read('tests/ui/workout-mock-services.js');
assert.match(mock, /export async function updateExerciseConfiguration\(sessionExerciseId, configuration\) \{/);
assert.match(mock, /window\.__configurationSaves \?\?= \[\]\)\.push\(\{ sessionExerciseId, configuration \}\)/);
assert.match(mock, /params\.get\('settings'\) === 'fail'/);
assert.match(mock, /export async function getPreviousWorkout\(exerciseKeys\) \{/);
assert.match(mock, /params\.get\('lastsettings'\) === '1'/);
assert.match(read('tests/ui/README.md'), /#173[\s\S]*?&settings=fail[\s\S]*?&lastsettings=1/);
const design = read('docs/design-system.md');
assert.match(design, /## «Как выполняю» in every exercise card — December 2026 \(#173\)/);
assert.match(read('package.json'), /"test:ui-audit": "[^"]*node tests\/workout-settings-any-exercise\.mjs/);

console.log('Execution settings for any exercise passed: chosen in a one-off workout, kept on the workout\'s exercise row, taken by the next workout, same fields in the program editor.');
