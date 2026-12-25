import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workoutPart, workoutScreen } from './workout-screen-source.mjs';
// Windows checkouts get CRLF: the multi-line selectors below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const screen = workoutPart('SetRow.jsx', 'ActiveWorkout.jsx');
const sheet = read('src/styles/workout.css');
// The card's rules stand together in the sheet of the workout (#210): from the card's own heading to the
// heading of what came after it. The checks below are about these rules, as they were about the card's file.
const part = (source, start, end) => {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = source.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return source.slice(from, to);
};
const css = part(sheet, '/* Exercise card in an active workout (issues #56, #57).', '/* Issue #60: moving sets inside an exercise card');
const sheetNames = [...read('src/styles/index.js').matchAll(/^import '\.\/([\w-]+\.css)';$/gm)].map((match) => match[1]);
const between = (text, start, end) => text.slice(text.indexOf(start), text.indexOf(end, text.indexOf(start)));
const card = between(screen, '<article className="workout-exercise-card v3"', '</article>');
const setRow = between(screen, 'function SetRow(', 'function ActiveWorkout(');
const rule = (source, selector) => {
  const start = source.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing rule ${selector}`);
  return source.slice(start, source.indexOf('}', start));
};

// Issues #56 and #57: the exercise card of an active workout is recomposed, smaller and with less text.
// The screen imports no sheet of its own (#210): the card's rules are in the sheet of the workout.
assert.doesNotMatch(workoutScreen(), /import '[^']+\.css';/);
assert.ok(sheetNames.includes('workout.css'), 'the sheet of the workout is in the list of sheets');
assert.match(css, /\.workout-exercise-card\.v3 \{/);
assert.ok(card.length > 0, 'the card markup is found');
assert.doesNotMatch(card, /workout-exercise-prescription/, 'Active exercise cards should not show the planned prescription.');

// The note field shows only an ellipsis under a short caption; the old hint and long caption are gone.
// The last note of the exercise is laid over the empty field in grey (#124, tests/workout-past-notes.mjs).
assert.match(card, /<label className="exercise-card-note-field"><span>Заметка<\/span><textarea className="exercise-card-note" rows="1" value=\{exercise\.note \?\? ''\} placeholder="…"/);
assert.doesNotMatch(workoutScreen(), /Техника, ощущения/);
assert.doesNotMatch(card, /Заметка к упражнению/);

// The info icon stands for information about the exercise: it sits on the name that opens it.
assert.match(card, /<button className="exercise-card-title" type="button" onClick=\{\(\) => openInfo\(exercise\)\}>[\s\S]*?<span className="exercise-card-name">\{exercise\.name\}<InfoIcon \/><\/span><\/button>/);
// Past results open from a history button with a clock-back icon, never with the info icon.
const history = card.match(/<button className="exercise-card-history"[\s\S]*?<\/button>/)?.[0] ?? '';
assert.match(history, /onClick=\{\(\) => openHistory\(exercise\)\}/);
assert.match(history, /<HistoryIcon \/>/);
assert.doesNotMatch(history, /InfoIcon/);
assert.equal(card.match(/<InfoIcon \/>/g).length, 1, 'only the exercise name carries the info icon');
assert.doesNotMatch(workoutScreen(), /'Предыдущий результат'/);

// Shorter labels, all actions in one row.
assert.match(card, />\+ Подход</);
assert.match(card, />\+ Разминка</);
assert.match(card, /'История'/);
assert.doesNotMatch(card, /Рабочий подход|Разминочный/);
assert.match(rule(css, '.exercise-card-actions'), /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
// #57: the add buttons have no dashed outline.
assert.doesNotMatch(css, /dashed/);
assert.match(rule(css, '.exercise-card-actions button'), /border: 0;/);

// One shared column head per exercise, one row for every exercise (#206). No repeated labels in set rows.
assert.match(card, /displaySets\.length > 0 && setHead\(exercise, unit\)/);
assert.match(screen, /const setHead = \(exercise, unit\) => <div className="exercise-set-head" aria-hidden="true"><span \/><span>\{weightCaption\(exercise, unit\)\}<\/span><span>\{amountCaption\(exercise\)\}<\/span><\/div>;/);
// Always two fields, so the head and the rows share one grid (December 2026).
assert.match(rule(css, '.exercise-set-head,\n.exercise-set-row'), /grid-template-columns: 28px minmax\(0, 1fr\) minmax\(0, 1fr\) 32px 28px;/);
assert.equal(setRow.match(/<input /g).length, 2);
assert.doesNotMatch(setRow, /<label|Сторона|<select/, 'no caption in a row; one side is done, then the other: a set names no side');
assert.match(setRow, /aria-label=\{weightFieldName\(exercise,unit\)\} inputMode="decimal" enterKeyHint="next" placeholder=\{weightHint\}/);
// An empty weight shows a dash, or last time's weight in grey when there is one (#100),
// in the unit kept for that workout (#123, tests/weight-unit-question.mjs).
assert.match(setRow, /const weightHint=hints\.weight!==''\?withUnitIfOther\(toDisplayWeight\(hints\.weight,previousUnit\),previousUnit,unit\):'—';/);
assert.match(setRow, /aria-label=\{amountFieldName\(exercise\)\} data-reps-set-id=\{set\.id\}/);
assert.match(setRow, /aria-label="Удалить подход"/);

// Smaller controls: every field and button of a set row is 32px high.
assert.match(rule(css, '.exercise-set-row input'), /height: 32px;[\s\S]*border-radius: 10px(?: !important)?;/);
assert.match(rule(css, '.exercise-set-check,\n.exercise-set-delete'), /height: 32px;/);
assert.match(rule(css, '.exercise-card-actions button'), /height: 32px;/);
assert.match(rule(css, '.exercise-card-more'), /width: 32px;\s*height: 32px;/);
assert.match(rule(css, '.exercise-card-note'), /min-height: 36px;/);
assert.match(setRow, /<CheckIcon \/>/);
assert.match(setRow, /<TrashIcon \/>/);
assert.doesNotMatch(setRow, /'✓'|>×</);
for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
  assert.doesNotMatch(selector.replace(/\/\*[\s\S]*?\*\//g, ''), /:has\([^)]*:has\(/, `${selector.trim()}: a :has() inside :has() is dropped by the browser`);
}

// One type scale: card text uses design-system tokens; 16px stays only where iOS would zoom on focus.
const sizes = [...css.matchAll(/font-size: ([^;]+);/g)].map((match) => match[1]);
assert.ok(sizes.length > 0);
for (const size of sizes) assert.match(size, /^var\(--text-(micro|caption|body|h3)\)$|^16px$/, `font-size ${size} is outside the scale`);
for (const weight of [...css.matchAll(/font-weight: ([^;]+);/g)].map((match) => match[1])) assert.match(weight, /^var\(--weight-/);
for (const [, selector] of css.matchAll(/([^{}]+)\{[^}]*font-size: 16px;/g)) assert.match(selector, /input|note/, `${selector.trim()} must use the scale`);

// Theme tokens only, so the card follows the dark theme; the one literal colour is mixed into the surface.
const colours = css.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
assert.deepEqual([...new Set(colours)], ['#2e9e57']);
assert.match(rule(css, '.exercise-set-row.done'), /color-mix\(in srgb, #2e9e57 13%, var\(--surface\)\)/);

// Warm-up sets still come before working sets: since #60 the markup is ordered
// (tests/workout-set-order.mjs), and the warm-up class only mutes the number.
assert.match(setRow, /\$\{set\.warmup\?' warmup':''\}/);
assert.match(rule(css, '.exercise-set-row.warmup .exercise-set-number'), /color: var\(--muted\);/);

// The old card markup and its styles are gone from every stylesheet.
assert.ok(sheetNames.length > 1);
for (const file of sheetNames.map((name) => `src/styles/${name}`)) {
  assert.doesNotMatch(read(file), /\.(previous-result-button|previous-result-icon|performed-set-row|performed-set-head|add-set-button|exercise-note-field|workout-exercise-name-link)\b/, `${file} still styles the old card`);
}

console.log('workout exercise card ok');
