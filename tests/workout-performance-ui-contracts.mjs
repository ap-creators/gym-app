import assert from 'node:assert/strict';
import fs from 'node:fs';
import { workoutPart } from './workout-screen-source.mjs';

const read=(p)=>fs.readFileSync(p,'utf8');
const home=read('src/components/HomeScreen.jsx');
const styles=['design-system', 'base', 'app', 'home', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const workout=workoutPart('ExerciseActionsPopup.jsx', 'useSecondTick.js', 'SetRow.jsx', 'ActiveWorkout.jsx', 'CompletedWorkout.jsx');
const lib=read('src/lib/workoutSessions.js');
const editor=read('src/components/ExerciseConfigurationEditor.jsx');
const picker=read('src/components/EquipmentInstancePicker.jsx');
const activeCss=read('src/styles/workout.css');
// The rules of the completed workout stand together in the sheet of the workout (#210): from the first of
// them to the heading of «Заменить упражнение». The checks of the result are about these rules only.
const completedCss=(()=>{
  const sheet=read('src/styles/workout.css').replace(/\r\n/g,'\n');
  const from=sheet.indexOf('.workout-session-phone.completed-reference-mode {\n  background: var(--bg);');
  const to=sheet.indexOf('/* «Заменить упражнение» (#202, #279, #281)',from);
  assert.ok(from>=0&&to>from,'the rules of the completed workout are found');
  return sheet.slice(from,to);
})();
const standalone=read('src/components/WorkoutExerciseAdder.jsx');

assert.match(home,/workout_sessions/);
assert.match(home,/standalone_owner_id/);
assert.match(home,/toDateKey\(new Date\(row\.ended_at\)\)/);
assert.match(styles,/\.food-grid[\s\S]*grid-template-columns:\s*1fr/);
assert.match(styles,/\.food-stat span[\s\S]*white-space:\s*nowrap/);
// #92: the home banner changes by swipe; the carousel arrows are removed for good.
assert.doesNotMatch(home,/CarouselArrowIcon|carousel-arrow/);
assert.doesNotMatch(styles,/\.carousel-arrow/);

assert.match(workout,/function SetRow/);
assert.match(workout,/setTimeout\(\(\)=>\{timerRef\.current=null;onPersist/);
assert.match(workout,/const tempId=.*crypto\.randomUUID\(\)/);
assert.match(workout,/sets:\[\.\.\.item\.sets,optimistic\]/);
assert.match(workout,/deletePerformedSet\(set\.id\)/);
assert.match(workout,/completed:next\.completed/);
assert.match(lib,/const performedSetWriteQueues = new Map\(\)/);
assert.match(lib,/previous\.catch\(\(\) => \{\}\)\.then/);
assert.match(lib,/void markRecentExerciseForSet/);
assert.match(workout,/setTimeout\(tick, msUntilNextSecond\(current, anchorMs\)\)/);

// #149: the settings of an exercise are edited in a sheet and taken when it closes, so typing there
// never re-renders the list of exercises.
assert.doesNotMatch(editor,/setTimeout/);
// Issue #178: only another «Снаряд», which is another card, is applied the moment it is chosen.
assert.match(editor,/onChange=\{choose\}/);
assert.match(editor,/else setDraft\(next\);/);
// #149: the machines of every exercise come in one load for the workout, so no card asks for its own.
assert.match(workout,/loadExerciseEquipment\(JSON\.parse\(equipmentKeys\)\)/);
assert.doesNotMatch(editor,/loadExerciseEquipment|supabase/);
assert.doesNotMatch(picker,/loadExerciseEquipment|useEffect|supabase/);
assert.match(['exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'),/\.execution-settings-row \{/);

assert.match(workout,/Удалить упражнение/);
assert.match(workout,/deleteSessionExercise/);
assert.doesNotMatch(standalone,/Убрать упражнение|standalone-remove-exercise/);

assert.match(workout,/M12 15V3/);
assert.match(completedCss,/Completion layout hardening/);
assert.match(completedCss,/@media \(max-width: 360px\)[\s\S]*completed-result-meta[\s\S]*grid-template-columns:\s*1fr/);
assert.doesNotMatch(completedCss,/overflow-x:\s*(hidden|clip)/);

console.log('Workout performance and UI contracts passed.');
