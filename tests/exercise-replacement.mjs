// Replacing an exercise during a workout (#202, #279, #281).
// The stand-ins train the same main muscle; the same movement stands first (a leg press for a leg press,
// not a chest press), then what the person has already done, then the classic exercises. The sheet opens
// on them, keeps the whole base on its own tab, and offers the way back to the exercise that was replaced.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCatalogSearch } from '../src/lib/exerciseCatalogV2.js';
import * as predecessors from '../src/lib/exercisePredecessors.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const load = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const library = await load(read('src/lib/exerciseLibrary.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase = null;')
  .replace("import { normalizeCatalogSearch } from './exerciseCatalogV2.js';", 'const normalizeCatalogSearch = globalThis.__replacementTest.normalizeCatalogSearch;')
  .replace("import { signVariationMedia } from './exerciseVariationSelection.js';", 'const signVariationMedia = async axes => axes;')
  // The real module of «Снаряд» (#178), by its full address: a data: module cannot follow a relative one.
  .replace("from './exerciseImplements.js';", `from ${JSON.stringify(new URL('../src/lib/exerciseImplements.js', import.meta.url).href)};`)
  .replace("import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true'", 'true')
  .replace(/^/, 'globalThis.__replacementTest ??= {};\n'));
globalThis.__replacementTest = { normalizeCatalogSearch, library, predecessors };
const librarySource = read('src/lib/exerciseReplacement.js');
assert.match(librarySource, /from '\.\/exerciseLibrary\.js';/);
assert.match(librarySource, /from '\.\/exercisePredecessors\.js';/);
const { replacementSuggestions, replacementProfile } = await load(librarySource
  .replace(/import \{([^}]+)\} from '\.\/exerciseLibrary\.js';/, 'const {$1} = globalThis.__replacementTest.library;')
  .replace(/import \{([^}]+)\} from '\.\/exercisePredecessors\.js';/, 'const {$1} = globalThis.__replacementTest.predecessors;'));

// The five sheets of the rebuilt base, as the app lists them.
const base = [['legs', 'Ноги'], ['chest', 'Грудь'], ['arms', 'Руки'], ['shoulders', 'Плечи'], ['back', 'Спина']]
  .flatMap(([file, group]) => {
    const snapshot = JSON.parse(read(`data/exercise-catalog/rebuilt-${file}-from-sheet.json`));
    return snapshot.exercises.map(row => ({ ...row, id: row.canonical_key, owner_id: null, muscle_group: group, source_sheet: snapshot.source_sheet }));
  }).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
// Issue #178: the cards of one movement carry its name alone and «Снаряд» tells them apart. The order
// of the stand-ins was agreed by the names the cards had, so a card is named here by that name (`was`).
const { implementFamilyOf } = await import('../src/lib/exerciseImplements.js');
const agreedName = row => implementFamilyOf(row)?.member.was ?? row.name;
const byName = name => base.find(row => agreedName(row) === name) ?? assert.fail(`No exercise «${name}» in the base`);
const names = list => list.map(agreedName);
const primary = row => library.exerciseMuscleTags(row)[0];
const { isClassicExercise } = library;

// ---- #281: a leg press is replaced by a leg press, not by a chest press.
const legPress = byName('Жим ногами в наклонном тренажёре (в две ноги)');
const forLegPress = replacementSuggestions(legPress, base);
assert.deepEqual(names(forLegPress.slice(0, 4)), [
  'Вертикальный жим ногами в тренажёре Смита («Свечка»)',
  'Жим ногами в горизонтальном тренажёре (в две ноги)',
  'Жим ногами в горизонтальном тренажёре (в одну ногу)',
  'Жим ногами в наклонном тренажёре (в одну ногу)',
], 'The other leg presses stand first');
assert(forLegPress.every(row => primary(row) === 'ППБ'), 'Every stand-in trains the same main muscle');
assert(!forLegPress.some(row => row.id === legPress.id), 'The exercise is not offered for itself');
assert(!names(forLegPress).some(name => /от груди|лёжа/.test(name)), 'No chest press among the stand-ins of a leg press');
// After the same movement: the classic exercises of the muscle, then the rest.
const others = forLegPress.slice(4);
const firstPlain = others.findIndex(row => !isClassicExercise(row));
assert(firstPlain >= 5, 'The classic squats and lunges follow the leg presses');
assert(others.slice(0, firstPlain).every(isClassicExercise) && !others.slice(firstPlain).some(isClassicExercise), 'Classic before the rest');
assert(names(others.slice(0, firstPlain)).includes('Приседания со штангой на плечах'));

// A press of the chest: the classic presses of the chest on top, nothing for the legs.
const bench = byName('Жим штанги лёжа на горизонтальной скамье');
const forBench = replacementSuggestions(bench, base);
assert(forBench.slice(0, 6).every(row => isClassicExercise(row) && row.movement_filter_type === 'Жим'), 'Classic presses first');
assert(forBench.every(row => primary(row) === 'Грудные'));
assert.equal(agreedName(forBench[0]), 'Жим гантелей лёжа на горизонтальной скамье');

// ---- #202: what the person has already done stands higher, inside the same movement first.
const extension = byName('Разгибания ног в тренажёре');
const oneLegPress = byName('Жим ногами в наклонном тренажёре (в одну ногу)');
const withHistory = replacementSuggestions(legPress, base, { performedIds: [extension.id, oneLegPress.id, bench.id] });
assert.equal(withHistory[0].id, oneLegPress.id, 'A leg press done before is the first of the leg presses');
assert.equal(withHistory[4].id, extension.id, 'Another movement done before follows the leg presses, above the classic ones');
assert.equal(withHistory.length, forLegPress.length, 'Nothing is hidden or added because of the history');
// A card of the base before the rebuild counts for the card that took its place.
const [[rebuiltId, [retiredId]]] = Object.entries(predecessors.EXERCISE_PREDECESSORS);
const rebuiltSquat = { ...byName('Приседания со штангой на плечах'), id: rebuiltId };
const oldHistory = replacementSuggestions(legPress, [...base.filter(row => row.canonical_key !== rebuiltSquat.canonical_key), rebuiltSquat], { performedIds: [retiredId] });
assert.equal(oldHistory[4].id, rebuiltId, 'A past workout on the old card raises the new one');

// ---- An exercise the base does not list: the record of the session, an own or an old one.
// The session knows only the body part and the name.
const sessionRow = { id: 'session-row', linkedExerciseId: 'retired-id', exerciseId: 'retired-id', name: 'Тяга верхнего блока широким хватом', muscleGroup: 'Спина' };
assert.equal(replacementProfile(sessionRow, base).muscle_group, 'Спина');
const forBack = replacementSuggestions(sessionRow, base);
assert(forBack.length > 40 && forBack.every(row => row.muscle_group === 'Спина'), 'A body part offers the exercises of that body part');
assert(forBack.slice(0, 20).every(row => row.movement_filter_type === 'Тяга'), 'The movement is read from the name');
assert(isClassicExercise(forBack[0]));
// The base row of the same exercise says more than the session record.
assert.equal(replacementProfile({ linkedExerciseId: legPress.id, muscleGroup: 'Ноги' }, base), legPress);
// An own exercise says «Грудь» where the base says «Грудные», and stands among the stand-ins itself.
const own = { id: 'own-press', name: 'Мой жим', owner_id: 'me', muscle_group: 'Грудь', muscle_tags: ['Грудь'], equipment: 'Штанга' };
const forOwn = replacementSuggestions(own, [...base, own]);
assert(forOwn.length >= 50 && forOwn.every(row => primary(row) === 'Грудные'), 'An own chest exercise is replaced by the chest exercises of the base');
assert(replacementSuggestions(bench, [...base, own]).some(row => row.id === own.id), 'An own exercise of the muscle is offered too');
assert.equal(replacementSuggestions({ id: 'x', name: 'Планка', muscle_group: 'Пресс' }, base).length, 0, 'No exercise of the muscle: nothing is offered');
assert.deepEqual(replacementSuggestions(null, base), []);

// ---- The sheet (source contracts).
const picker = read('src/components/ExerciseLibraryPicker.jsx');
assert.match(picker, /replacementSuggestions\(replacing\.exercise, library\.all, \{ performedIds: replacing\.performedIds \}\)/);
assert.match(picker, /role="tablist"[\s\S]*>Подходящие<\/button>[\s\S]*>Все упражнения<\/button>/, 'Two tabs');
assert.match(picker, /useState\('suggested'\)/, 'The sheet opens on the stand-ins');
assert.match(picker, /const onlySuggested = replacing && loading \? true : hasSuggestions && listTab === 'suggested';/, 'Without stand-ins the picker is the ordinary one, and the search does not flash while the base loads');
// #361: the search stands on both tabs, the filters only on «Все упражнения».
assert.match(picker, /\{!\(replacing && loading\) && <section className="exercise-library-top">/, 'The search is on «Подходящие» too, and does not flash while the base loads');
assert.match(picker, /\{!onlySuggested && <>\s*<div className="exercise-library-filter-row">[\s\S]*?<\/div>\s*\{hasClassics && <ClassicExerciseToggle[^\n]*\n\s*<\/>\}\s*<\/section>/, 'The filters and «Классика» belong to «Все упражнения»');
assert.equal(picker.match(/<input type="search"/g).length, 1, 'One search field for both tabs: the typed name stays when the tab changes');
assert.match(picker, /filterExerciseList\(\[\.\.\.standIns, \.\.\.library\.all\.filter\(\(exercise\) => !suitable\.has\(exercise\.id\) && offered\(exercise\)\)\], \{ query \}\)/, 'A name typed on «Подходящие» is looked for in the whole base, the stand-ins first, whatever the filters of the other tab say');
assert.match(picker, /onlySuggested && !found && <div className="exercise-library-sections">\s*<LibrarySection title="Подходящие замены" hideHeading items=\{suggested\}/, 'Without a typed name the stand-ins are offered whole, as before');
assert.match(picker, /found\.suitable\.length > 0 && <LibrarySection title="Подходящие замены" hideHeading items=\{found\.suitable\}[\s\S]*found\.other\.length > 0 && <LibrarySection title="Другие упражнения" items=\{found\.other\}[\s\S]*<span>Ничего не найдено<\/span>/, 'What is found: the stand-ins, then «Другие упражнения», or a plain «Ничего не найдено»');
assert.match(read('src/styles/workout.css'), /\.replace-modal:has\(\.exercise-library-search input:focus, \.exercise-library-search input:not\(:placeholder-shown\)\) \{ min-height: 78dvh; \}/, 'The sheet keeps its height while a name is typed, so the field does not slide under the keyboard');
assert.match(read('src/styles/exercises.css'), /html\[data-theme='dark'\] \.workout-modal-card :is\([^)]*\.exercise-library-search button\) \{\s*background: color-mix\(in srgb, var\(--ink\) 14%, var\(--surface\)\);/, 'On the dark theme «×» of the search is not a near-white plate');
assert.match(read('src/styles/workout.css'), /\.workout-modal-card \{[^}]*max-height: 78dvh;/, 'That height is the full height of the sheet: a tap on the field does not make it jump');
assert.match(picker, /\{!onlySuggested && <button className=\{`exercise-library-create/, 'So does «Создать своё упражнение»');
assert.match(picker, /replacing = null/, 'Every other picker is as before');

const dialog = read('src/components/workout-session/ReplaceExerciseDialog.jsx');
assert.match(dialog, /<span>\{exercise\.name\}<\/span><h3>Заменить упражнение<\/h3>/, 'The sheet names the exercise it replaces');
assert.match(dialog, /\{previous && <div className="replace-previous">[\s\S]*<span>Предыдущее упражнение<\/span><strong>\{previous\.name\}<\/strong>[\s\S]*onClick=\{onRestore\} disabled=\{loading\}>Вернуть<\/button>/, 'After a replacement the sheet offers one step back');
assert.match(dialog, /listPerformedExerciseIds\(\)\.catch\(\(\) => \[\]\)/, 'A failed answer about past workouts does not stop the replacement');
assert.match(dialog, /replacing=\{replacing\}/);
const opened = read('src/components/workout-session/OpenedWorkout.jsx');
assert.match(opened, /changeReplacedExercise\(restoreSessionExercise, 'Не удалось вернуть упражнение\.'\)/);
assert.match(opened, /onRestore=\{restoreReplaced\}/);

const sessions = read('src/lib/workoutSessions.js');
assert.match(sessions, /superset_rest_seconds, configuration, replaced_from'\)\s*\.eq\('workout_session_id', sessionId\)/, 'The workout is read with what was replaced');
// «Вернуть» goes one step back (the owner's choice): the kept record carries the record before it.
assert.match(sessions, /const previous = keptSteps\(\{[\s\S]*?replaced_from: row\.replaced_from \?\? null,\s*\}\);/, 'A replacement keeps the exercise that leaves together with what it had replaced');
assert.match(sessions, /replaced_from: earlier\.replaced_from \?\? null,/, 'A return brings the earlier step back, and the step before it stays for the next «Вернуть»');
assert.match(sessions, /for \(let earlier = row\.replaced_from; earlier && typeof earlier === 'object'; earlier = earlier\.replaced_from\) \{\s*if \(earlier\.exercise_id && earlier\.exercise_id === exerciseId\) return writeEarlierExercise\(/, 'Picking an exercise the card already had goes back to it');
assert.match(sessions, /const REPLACEMENT_STEPS_KEPT = 10;/, 'The steps kept are bounded');
assert.match(sessions, /replaced_from: previous \}\)/);
assert.match(sessions, /if \(!row\.replaced_from\) return;\s*await writeEarlierExercise\(sessionExerciseId, row\.replaced_from, message\);/, '«Вернуть» writes the kept step back');
assert.match(sessions, /export async function restoreSessionExercise\(sessionExerciseId\)/);
assert.match(sessions, /settled\(supabase\.rpc\('performed_exercise_ids'\), PERFORMED_HINT_DEADLINE_MS\)/, 'The hint for the order is not waited for as long as a write');
assert.match(sessions, /const PERFORMED_HINT_DEADLINE_MS = 4_000;/);

const migration = read('supabase/migrations/20261224160000_exercise_replacement.sql');
assert.match(migration, /add column if not exists replaced_from jsonb;/);
assert.match(migration, /create or replace function public\.performed_exercise_ids\(\)[\s\S]*security invoker[\s\S]*ws\.user_id = \(select auth\.uid\(\)\)[\s\S]*ps\.completed/);
assert.match(migration, /grant execute on function public\.performed_exercise_ids\(\) to authenticated;/);

const css = ['exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
assert.match(css, /\.replace-previous > button \{[^}]*height: var\(--control-button\);[^}]*font-size: var\(--text-body\);/, 'A 38px button with a word');
assert.match(css, /\.replace-previous-copy span \{[^}]*font-size: var\(--text-caption\);/);
assert.match(css, /\.exercise-library-tabs button \{[^}]*min-height: var\(--control-small\);[^}]*padding: 0 4px 4px;[^}]*font-size: var\(--text-body\);/, 'The switch of «База / Мои упражнения»');
// The rules of the sheet are in the sheet of the workout (issue #210); the dialog imports no sheet of its own.
const workoutCss = read('src/styles/workout.css');
assert.match(workoutCss, /\n\.replace-previous \{/);
assert.match(workoutCss, /\n\.replace-modal \.workout-modal-head > div \{ min-width: 0; \}/);
assert.doesNotMatch(dialog, /import '[^']*\.css';/);
assert.match(read('src/styles/index.js'), /import '\.\/workout\.css';/);

// The stand of the workout plays the replacement and the way back.
const stand = read('tests/ui/workout-mock-services.js');
for (const name of ['replaceSessionExercise', 'restoreSessionExercise', 'listPerformedExerciseIds']) assert.match(stand, new RegExp(`export async function ${name}\\(`));

console.log('exercise replacement: ok');
