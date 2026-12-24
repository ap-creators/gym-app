import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertResultsSaved, markResultDraft, onUnsavedSetsMessageChange, unsavedSetsMessage } from '../src/lib/resultDraftGuard.js';
import { workoutPart } from './workout-screen-source.mjs';
// Windows checkouts get CRLF: the multi-line matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// Issue #147: «Есть несохранённые подходы…» did not say which sets it meant and nothing on the screen
// showed them. The message now names the exercise and the sets, and their rows are marked.

// --- The message names the rows by what the screen shows.
const press = 'Жим гантелей сидя';
assert.equal(unsavedSetsMessage([{ exerciseName: press, setLabel: '2' }]),
  'Не записан подход 2 в упражнении «Жим гантелей сидя». Нажмите галочку в его строке или «Отменить» под ней, затем повторите.');
assert.equal(unsavedSetsMessage([{ exerciseName: press, setLabel: 'Р1' }, { exerciseName: press, setLabel: '1' }, { exerciseName: press, setLabel: '2' }]),
  'Не записаны подходы Р1, 1 и 2 в упражнении «Жим гантелей сидя». Нажмите галочку в строке каждого или «Отменить» под ней, затем повторите.');
assert.equal(unsavedSetsMessage([{ exerciseName: press, setLabel: '1' }, { exerciseName: press, setLabel: '3' }, { exerciseName: 'Подтягивания', setLabel: 'Р1' }]),
  'Не записаны подходы: «Жим гантелей сидя» — 1, 3; «Подтягивания» — Р1. Нажмите галочку в строке каждого или «Отменить» под ней, затем повторите.');
// A row that cannot name itself still blocks, with the general wording.
const general = 'Есть несохранённые подходы. Подтвердите их галочкой или нажмите «Отменить», а затем повторите.';
assert.equal(unsavedSetsMessage([{ exerciseName: press, setLabel: '1' }, {}]), general);

// --- The guard: rows are named top to bottom, every one is marked, the first is scrolled into view.
const messageOf = () => { try { assertResultsSaved(); } catch (error) { return error.message; } return null; };
const flags = [];
const editor = (exerciseName, setLabel, order) => ({ describe: () => ({ exerciseName, setLabel, order }), flag: (reveal) => flags.push([setLabel, reveal]) });
assert.equal(messageOf(), null, 'nothing is unsaved');
markResultDraft('late', true, editor(press, '2', 1002));
markResultDraft('early', true, editor(press, 'Р1', 1000));
const changes = [];
const stop = onUnsavedSetsMessageChange((shown, next) => changes.push([shown, next]));
const both = messageOf();
assert.match(both, /^Не записаны подходы Р1 и 2 в упражнении «Жим гантелей сидя»\./, 'screen order, not the order of typing');
assert.deepEqual(flags, [['Р1', true], ['2', false]], 'both rows are marked, only the first is revealed');

// A row typed in again keeps its place among the unsaved ones.
markResultDraft('late', true, editor(press, '2', 1002));
// The message on the screen follows its rows: one confirmed leaves the other, the last one clears it.
markResultDraft('early', false);
assert.equal(changes.length, 1);
assert.equal(changes[0][0], both);
assert.match(changes[0][1], /^Не записан подход 2 в упражнении «Жим гантелей сидя»\./);
markResultDraft('late', false);
assert.deepEqual(changes[1], [changes[0][1], '']);
assert.equal(messageOf(), null);
// Without a message on the screen there is nothing to update.
markResultDraft('quiet', true, editor(press, '1', 1001));
markResultDraft('quiet', false);
assert.equal(changes.length, 2);
stop();
// An editor that registers without details (as before #147) blocks with the general wording.
markResultDraft('plain', true);
assert.equal(messageOf(), general);
markResultDraft('plain', false);

// --- The row. It describes itself to the guard and shows the mark.
const row = read('src/components/ResultSetV2.jsx');
assert.match(row, /rowInfo\.current=\{exerciseName,setLabel:label,order\};/, 'the row names itself by the label it shows');
assert.match(row, /markResultDraft\(set\.id,value,editor\)/);
assert.match(row, /if\(reveal\)rowRef\.current\?\.scrollIntoView\(\{block:'start'\}\);/, 'the first unsaved row is scrolled into view');
assert.match(row, /if\(!value\)setFlagged\(false\);/, 'the mark leaves with the unsaved input');
assert.match(row, /\$\{flagged\?' unconfirmed':''\}/);
// #288: nothing under a row that is only being typed in; the note and «Отменить» come with the mark.
assert.match(row, /\{dirty&&flagged&&<div className="result-set-v2-pending">\n\s*<span className="result-set-v2-unconfirmed-note" role="status">Не записан: нажмите <CheckIcon \/> или<\/span>\n\s*<button className="result-set-v2-discard"/,
  'the note under the row reads into «Отменить»');
assert.equal(row.split('result-set-v2-discard').length - 1, 1, '«Отменить» has no other place in the row');

// --- The screen passes the exercise name and the position, and its footer message follows the rows.
const screen = workoutPart('ActiveWorkout.jsx', 'LoadedWorkout.jsx');
assert.match(screen, /<ResultSetV2 key=\{set\.id\}[^>]*exerciseName=\{exercise\.name\} order=\{exerciseIndex \* 1000 \+ setIndex\}/);
assert.match(screen, /useEffect\(\(\) => onUnsavedSetsMessageChange\(\(shown, next\) => setError\(\(current\) => current === shown \? next : current\)\), \[\]\);/);
assert.match(screen, /import '\.\.\/\.\.\/workout-unsaved-set\.css';/);

// --- Styles: the red of the pause button, which keeps its contrast on both themes; no literal colours.
const css = read('src/workout-unsaved-set.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector) => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, name]) => name.trim().replace(/\s+/g, ' ') === selector);
  assert.ok(found, `missing rule ${selector}`);
  return found[2];
};
assert.match(rule('.result-set-v2.compact.unconfirmed'), /background: color-mix\(in srgb, var\(--workout-danger\) 10%, var\(--surface\)\);/);
assert.match(rule('.result-set-v2.compact.unconfirmed'), /box-shadow: inset 0 0 0 1px color-mix\(in srgb, var\(--workout-danger\) 55%, var\(--surface\)\);/);
assert.match(rule('.result-set-v2.compact.unconfirmed .result-set-v2-complete'), /border-color: var\(--workout-danger\);\s*color: var\(--workout-danger\);/);
assert.match(rule('.result-set-v2-unconfirmed-note'), /color: var\(--workout-danger\);\s*font-size: var\(--text-caption\);/);
// The revealed row stops below the sticky header, with its field captions in view, and clear of the footer.
assert.match(rule('.result-set-v2.compact'), /scroll-margin-top: calc\(env\(safe-area-inset-top, 0px\) \+ 168px\);/);
assert.match(rule('.result-set-v2-pending'), /grid-column: 2 \/ -1;/, 'the note and «Отменить» sit under the fields, as «Отменить» did');
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(/i, 'theme tokens only');
for (const [, token] of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
  assert.ok(['--workout-danger', '--surface', '--space-1', '--text-caption', '--lh-caption', '--weight-semibold'].includes(token), `${token} is a known token`);
}
assert.match(read('src/workout-session.css'), /--workout-danger: color-mix\(in srgb, #bc3f3f 75%, var\(--ink\)\);/);

console.log('Unsaved set message and row mark passed.');
