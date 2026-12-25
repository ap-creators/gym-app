// Issue #168: the screens of supersets keep what was agreed with the owner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const editor = read('src/components/CreateProgramCycleScreen.jsx');
const superset = read('src/components/ProgramSupersetEditor.jsx');
const editorCss = read('src/styles/create-program.css');
const workout = workoutPart('PlannedWorkoutAfterMove.jsx', 'ActiveWorkout.jsx', 'CompletedWorkout.jsx');
const workoutCss = read('src/styles/workout.css');
const programs = read('src/lib/programs.js');
const sessions = read('src/lib/workoutSessions.js');
const block = read('src/components/ProgramWorkoutBlock.jsx');

// The workout editor: «Добавить суперсет» stands after «Добавить упражнение», a superset is one folded card.
assert.ok(editor.indexOf('program-workout-add-superset') > editor.indexOf('program-workout-add-exercise'), 'The superset button follows the exercise button');
assert.match(editor, /Добавить суперсет/);
assert.match(editor, /groupWorkoutExercises\(/);
assert.match(editor, /<SupersetFoldedCard /);
assert.match(editor, /dissolveSmallSupersets\(/, 'Saving a workout turns a superset of one into an exercise');
assert.match(editor, /<ExerciseHowRow /, 'Every exercise of a program can plan how it is done');

// The superset screen: rounds, the rest as a list with an own time, members with reorder and removal.
assert.match(superset, /disabled=\{!enough\}/, 'A superset needs two exercises');
assert.match(superset, /aria-label="Удалить суперсет"/);
assert.match(superset, /<option value="own">Своё время/);
assert.match(superset, /SUPERSET_REST_PRESETS\.map/);
assert.match(superset, /aria-label="Выше"[^>]*disabled=\{index === 0\}/);
assert.match(superset, /aria-label="Ниже"[^>]*disabled=\{index === members\.length - 1\}/);
assert.match(superset, /kind="settings"/, '«Как выполнять» opens the execution settings sheet of the workout');
assert.doesNotMatch(superset, /Разделить|toast/i, 'No «Разделить» and no toast: the owner removed both');
assert.doesNotMatch(superset, /weight|Вес/, 'A program never sets a weight');
// Compact as the exercise card of a workout: 32px controls, the type scale of the design system.
assert.match(editorCss, /\.superset-tile\s*\{[^}]*width:\s*32px;[^}]*height:\s*32px;/);
// The rules of supersets are one run inside the sheet of their screen (#210): from the first rule to the last.
const supersetRules = (sheet, first, last, blocks) => {
  const from = sheet.indexOf(first);
  const to = sheet.indexOf('}', sheet.indexOf(last, from)) + 1;
  assert.ok(from >= 0 && sheet.indexOf(last, from) > from, `${first} … ${last} are in the sheet`);
  const run = sheet.slice(from, to);
  assert.equal(run.replace(/\/\*[\s\S]*?\*\//g, '').split('{').length - 1, blocks, `${first}: every rule of the supersets is in the run`);
  return run;
};
const editorSupersetCss = supersetRules(editorCss, '.superset-editor-content{', '.program-workout-exercise-card>.program-exercise-how-error{', 40);
const workoutSupersetCss = supersetRules(workoutCss, '.workout-superset-card {', '.completed-result-superset {', 14);
for (const [name, source] of [['the superset rules of create-program.css', editorSupersetCss], ['the superset rules of workout.css', workoutSupersetCss]]) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const sizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((match) => match[1].trim());
  assert.ok(sizes.length > 0, `${name} sets its type`);
  for (const size of sizes) assert.match(size, /^(var\(--[a-z0-9-]+\)|1[0246]px|2[04]px|inherit)(?:\s*!important)?$/, `${name}: ${size} is on the type scale`);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(/i, `${name} has no literal colours`);
}

// Saving and loading carry the group, its rest and the execution settings.
for (const key of ['superset_group', 'superset_rest_seconds', 'configuration']) {
  assert.match(programs, new RegExp(`${key}:`), `The program payload sends ${key}`);
  assert.ok(sessions.split(key).length > 2, `Both workout selects read ${key}`);
}
assert.match(programs, /normalizeSupersetsForSave\(/);

// The workout: one card for a superset, sets by rounds, the rest only after a round.
assert.match(workout, /workout-superset-card/);
assert.match(workout, /Круг \{/);
assert.match(workout, /closesSupersetRound\(/);
assert.match(workout, /\+ Круг/);
assert.match(workout, /supersetLabels\(/, 'The plan and the report mark superset members');
// Issue #255: one clear line between the members and their rounds, not the last memo's line plus the round's.
assert.match(workout, /className="superset-member"[\s\S]*?className="superset-round"/, 'The rounds follow the members as siblings');
assert.match(workoutCss, /\.superset-member:has\(\+ \.superset-round\) \.exercise-execution-settings \{ padding-bottom: 0; border-bottom: 0; \}/, 'The last member has no memo line of its own');
assert.match(workoutCss, /\.superset-member \+ \.superset-round \{ border-top: 2px solid color-mix\(in srgb, var\(--ink\) 30%, transparent\); \}/, 'The first round has the one stronger line');
assert.match(workoutCss, /\.superset-round \{[^}]*border-top: 1px solid var\(--line\);/, 'The lines between rounds stay thin');
assert.match(block, /catalog-workout-superset/, 'The program screen shows a superset as one row');

console.log('Superset UI passed: editor, superset screen, workout card and data carry.');
