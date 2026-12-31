import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildHistoryRows, formatHistoryDay, formatHistoryShortDate, historyCaption, historyCell, historyPage, setGrew } from '../src/lib/exerciseHistoryTable.js';
import { readSet } from '../src/lib/setResult.js';
import { workoutPart } from './workout-screen-source.mjs';
// Windows checkouts get CRLF: the matches below are written with \n.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// Issue #160: «История» of an exercise showed the best set and the previous workout only. It is now
// one table of past workouts that fits the sheet without scrolling: a row is a workout, a column is
// a working set, and a value that grew since the workout before is marked.

// --- Loading. A stand-in for supabase-js that answers from these tables.
const session = (id, status, day) => ({ id, status, started_at: `${day}T10:00:00+00:00`, ended_at: status === 'active' ? null : `${day}T11:00:00+00:00` });
const card = (id, sessionId, exerciseId, name) => ({ id, workout_session_id: sessionId, exercise_id: exerciseId, exercise_name_snapshot: name });
let setId = 0;
const set = (cardId, number, type, weight, reps, completed = true) => ({
  id: `set-${++setId}`, workout_session_exercise_id: cardId, set_number: number, set_type: type, planned_reps: null,
  weight, reps, completed, completed_at: null, source_scheduled_set_id: null,
});
const tables = {
  workout_sessions: [
    session('current', 'active', '2026-12-02'),
    session('oct', 'completed', '2026-10-05'),
    session('nov-22', 'completed', '2026-11-22'),
    session('nov-08', 'completed', '2026-11-08'),
    session('nov-15', 'completed', '2026-11-15'),
    session('gave-up', 'abandoned', '2026-11-25'),
    session('nov-29', 'completed', '2026-11-29'),
  ],
  workout_session_exercises: [
    card('bridge-current', 'current', 'bridge', 'Ягодичный мост в тренажёре'),
    card('bridge-oct', 'oct', 'bridge', 'Ягодичный мост в тренажёре'),
    { ...card('bridge-nov-22', 'nov-22', 'bridge', 'Ягодичный мост в тренажёре'), note: '  Валик 2, пауза вверху ' },
    card('bridge-nov-08', 'nov-08', 'bridge', 'Ягодичный мост в тренажёре'),
    // The exercise was in this workout, but only its warm-up was done.
    card('bridge-nov-15', 'nov-15', 'bridge', 'Ягодичный мост в тренажёре'),
    card('bridge-gave-up', 'gave-up', 'bridge', 'Ягодичный мост в тренажёре'),
    card('own-oct', 'oct', null, 'Моё упражнение'),
    card('squat-nov-29', 'nov-29', 'squat', 'Присед'),
  ],
  performed_sets: [
    set('bridge-current', 1, 'working', 70, 10),
    set('bridge-oct', 1, 'warmup', 20, 15), set('bridge-oct', 2, 'working', 80, 5), set('bridge-oct', 3, 'working', 50, 12),
    set('bridge-nov-22', 2, 'working', 60, 10), set('bridge-nov-22', 1, 'warmup', 30, 15), set('bridge-nov-22', 3, 'working', 60, 8),
    set('bridge-nov-08', 1, 'warmup', 25, 15), set('bridge-nov-08', 2, 'working', 55, 10), set('bridge-nov-08', 3, 'working', 55, 9, false),
    set('bridge-nov-15', 1, 'warmup', 30, 15), set('bridge-nov-15', 2, 'working', null, null, false),
    set('bridge-gave-up', 1, 'working', 200, 10),
    set('own-oct', 1, 'working', 10, 20),
    set('squat-nov-29', 1, 'working', 90, 5),
  ],
};
const requests = [];
function query(table) {
  const filters = [];
  let sort = null;
  const builder = {
    select() { return builder; },
    eq(key, wanted) { filters.push((row) => row[key] === wanted); return builder; },
    neq(key, wanted) { filters.push((row) => row[key] !== wanted); return builder; },
    is(key, wanted) { filters.push((row) => row[key] === wanted); return builder; },
    in(key, wanted) { filters.push((row) => wanted.includes(row[key])); return builder; },
    order(key, { ascending }) { sort = (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (ascending ? 1 : -1); return builder; },
    then(resolve, reject) {
      requests.push(table);
      const rows = tables[table].filter((row) => filters.every((test) => test(row)));
      return Promise.resolve({ data: sort ? rows.sort(sort) : rows, error: null }).then(resolve, reject);
    },
  };
  return builder;
}
globalThis.__exerciseHistoryTest = { client: { from: query }, resilience: await import('../src/lib/requestResilience.js') };
const sessionsSource = read('src/lib/workoutSessions.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase=globalThis.__exerciseHistoryTest.client;')
  .replace(/import \{([^}]*)\} from '\.\/requestResilience\.js';/, 'const {$1}=globalThis.__exerciseHistoryTest.resilience;')
  .replace("from './setResult.js'", `from '${new URL('../src/lib/setResult.js', import.meta.url)}'`)
  .replace("from './exercisePredecessors.js'", `from '${new URL('../src/lib/exercisePredecessors.js', import.meta.url)}'`);
const { getExerciseHistorySummary } = await import(`data:text/javascript;base64,${Buffer.from(sessionsSource).toString('base64')}`);

const shape = (workout) => [workout.id, workout.date, workout.sets.map((item) => `${item.setType} ${item.weight}x${item.reps}`)];
const bridge = await getExerciseHistorySummary('bridge', 'current');
assert.deepEqual(requests, ['workout_session_exercises', 'workout_sessions', 'performed_sets'], 'the past workouts cost no extra request');
assert.deepEqual(bridge.workouts.map((workout) => [workout.id, workout.note]), [['nov-22', 'Валик 2, пауза вверху'], ['nov-15', ''], ['nov-08', ''], ['oct', '']], 'the note comes with its workout');
// Every completed workout with the exercise, newest first, with its completed sets in their order.
// The open workout and an abandoned one are left out; a set that was not completed is not there.
assert.deepEqual(bridge.workouts.map(shape), [
  ['nov-22', '2026-11-22T11:00:00+00:00', ['warmup 30x15', 'working 60x10', 'working 60x8']],
  ['nov-15', '2026-11-15T11:00:00+00:00', ['warmup 30x15']],
  ['nov-08', '2026-11-08T11:00:00+00:00', ['warmup 25x15', 'working 55x10']],
  ['oct', '2026-10-05T11:00:00+00:00', ['warmup 20x15', 'working 80x5', 'working 50x12']],
]);
// The best set is still looked for in every completed workout.
assert.equal(`${bridge.best.set.weight}x${bridge.best.set.reps} ${bridge.best.date}`, '80x5 2026-10-05T11:00:00+00:00');
// Issue #206: the kind of the open card tells which best set is «Лучший подход», and an old card without a
// kind of its own is read as the open one. Of 80 × 5, 60 × 10, 55 × 10 and 50 × 12 of help, 50 is the least.
const assisted = await getExerciseHistorySummary('bridge', 'current', { equipment: 'Гравитрон' });
assert.deepEqual([assisted.best.kind, assisted.best.result.weight, assisted.bests.length], ['assistance:reps', 50, 1]);
// A card that says its kind keeps it: the table and the best set do not mix it with the others.
const octCard = tables.workout_session_exercises.find((item) => item.id === 'bridge-oct');
octCard.exercises = { equipment: 'Штанга' };
const mixedKinds = await getExerciseHistorySummary('bridge', 'current', { equipment: 'Гравитрон' });
assert.deepEqual(mixedKinds.bests.map((item) => [item.kind, item.result.weight]).sort(), [['assistance:reps', 55], ['lifted:reps', 80]]);
assert.deepEqual([mixedKinds.best.kind, mixedKinds.best.date.slice(0, 10)], ['assistance:reps', '2026-11-08']);
delete octCard.exercises;
// An exercise without a catalog id is found by its name.
assert.deepEqual((await getExerciseHistorySummary('snapshot:Моё упражнение', 'current')).workouts.map(shape), [['oct', '2026-10-05T11:00:00+00:00', ['working 10x20']]]);
// Nothing to show: always the same shape, so the sheet needs no special case.
const nothing = { workouts: [], best: null, bests: [] };
assert.deepEqual(await getExerciseHistorySummary('never-done', 'current'), nothing);
assert.deepEqual(await getExerciseHistorySummary(null, 'current'), nothing);
tables.workout_sessions.find((item) => item.id === 'nov-29').status = 'abandoned';
assert.deepEqual(await getExerciseHistorySummary('squat', 'current'), nothing, 'done only in an abandoned workout');

// --- The table. A row is a workout with a completed working set; warm-ups are not listed.
const rows = buildHistoryRows(bridge.workouts);
const cells = (row) => row.cells.map((cell) => `${cell.value} ${cell.detail}${cell.grew ? ' ↑' : ''}`);
assert.deepEqual(rows.map((row) => [row.id, row.unit, cells(row)]), [
  // 60 after 55: grew. The second set has nothing to be compared with: the workout before had one set.
  ['nov-22', 'kg', ['60 × 10 ↑', '60 × 8']],
  // 55 after 80 is not growth. The workout of 15 November, a warm-up only, has no row.
  ['nov-08', 'kg', ['55 × 10']],
  // The oldest workout has nothing before it.
  ['oct', 'kg', ['80 × 5', '50 × 12']],
]);
assert.deepEqual(buildHistoryRows(null), []);
assert.deepEqual(buildHistoryRows([{ id: 'only-warmup', date: null, sets: [{ id: 'a', setType: 'warmup', weight: '20', reps: '15' }] }]), []);

// «Grew»: more weight, or the same weight and more reps. The same result or a lower one is not marked.
const plain = (weight, reps) => ({ setType: 'working', weight: String(weight), reps: String(reps) });
// A set of a card with a measurement contract, read by it as the loader does (#206).
const of = (measurement_type, load_mode, weight, reps) => { const set = plain(weight, reps); return { ...set, result: readSet(set, { metricContract: { measurement_type, load_mode } }) }; };
assert.equal(setGrew(plain(62.5, 8), plain(60, 10)), true, 'more weight, even with fewer reps');
assert.equal(setGrew(plain(60, 11), plain(60, 10)), true, 'the same weight, more reps');
assert.equal(setGrew(plain(60, 10), plain(60, 10)), false);
assert.equal(setGrew(plain(57.5, 15), plain(60, 10)), false);
assert.equal(setGrew(plain(60, 10), undefined), false, 'nothing to compare with');
// Only sets measured the same way are compared.
assert.equal(setGrew(of('weight_reps', 'stack', 45, 10), of('weight_reps', 'stack', 40, 10)), true);
assert.equal(setGrew(of('weight_reps', 'stack', 45, 10), plain(40, 10)), true, 'the old card and the new one ask for the same number');
assert.equal(setGrew(of('weight_reps', 'barbell_total', 60, 8), of('weight_reps', 'dumbbell_each', 20, 8)), false, 'a whole load is not held against one dumbbell');
assert.equal(setGrew(of('bodyweight_reps', 'bodyweight', '', 12), of('bodyweight_reps', 'bodyweight', '', 10)), true);
assert.equal(setGrew(of('bodyweight_reps', 'bodyweight', 5, 6), of('bodyweight_reps', 'bodyweight', '', 12)), true, 'added weight');
assert.equal(setGrew(of('assisted_reps', 'assistance', 15, 8), of('assisted_reps', 'assistance', 20, 8)), true, 'less help is more work');
assert.equal(setGrew(of('assisted_reps', 'assistance', 25, 8), of('assisted_reps', 'assistance', 20, 8)), false);
assert.equal(setGrew(of('duration', 'bodyweight', '', 60), of('duration', 'bodyweight', '', 45)), true);

// A cell: the weight over the reps, without a unit. Kilograms are stored; pounds are shown when kept for the workout.
assert.deepEqual(historyCell(plain(40, 10), 'kg'), { kind: 'weight', value: '40', detail: '× 10' });
assert.deepEqual(historyCell(plain(40, 10), 'lb'), { kind: 'weight', value: '88.18', detail: '× 10' });
assert.deepEqual(historyCell({ setType: 'working', weight: '', reps: '12' }), { kind: 'weight', value: '—', detail: '× 12' });
assert.deepEqual(historyCell(of('weight_reps', 'dumbbell_each', 22.5, 9)), { kind: 'each', value: '22.5', detail: '× 9' });
assert.deepEqual(historyCell(of('weight_reps', 'stack', 10.21, 9), 'lb'), { kind: 'weight', value: '22.51', detail: '× 9' });
assert.deepEqual(historyCell(of('bodyweight_reps', 'bodyweight', '', 12)), { kind: 'other', value: '12', detail: 'повт.' });
assert.deepEqual(historyCell(of('bodyweight_reps', 'bodyweight', 5, 4)), { kind: 'added:reps', value: '+5', detail: '× 4' });
assert.deepEqual(historyCell(of('assisted_reps', 'assistance', 20, 8)), { kind: 'assistance:reps', value: '−20', detail: '× 8' });
assert.deepEqual(historyCell(of('duration', 'bodyweight', '', 45)), { kind: 'other', value: '45', detail: 'сек' });

// Issue #123: the unit of a row is the one kept for its workout (asked by the time of its first working set).
const asked = [];
const mixed = buildHistoryRows([
  { id: 'new', date: '2026-11-22T11:00:00+00:00', sets: [{ ...plain(45, 8), id: 'n1', completedAt: '2026-11-22T10:30:00+00:00' }] },
  { id: 'old', date: '2026-11-08T11:00:00+00:00', sets: [{ ...plain(40, 10), id: 'o1', completedAt: null }] },
], (doneAt) => { asked.push(doneAt); return doneAt < '2026-11-15' ? 'kg' : 'lb'; });
assert.deepEqual(asked, ['2026-11-22T10:30:00+00:00', '2026-11-08T11:00:00+00:00']);
assert.deepEqual(mixed.map((row) => [row.unit, cells(row)]), [['lb', ['99.21 × 8 ↑']], ['kg', ['40 × 10']]], 'growth is judged in kilograms, whatever unit is shown');

// The caption names what the numbers are, once.
assert.equal(historyCaption(rows, 'kg'), 'Рабочие подходы · вес, кг × повторы');
assert.equal(historyCaption(rows, 'lb'), 'Рабочие подходы · вес, lbs × повторы');
assert.equal(historyCaption(buildHistoryRows([{ id: 'd', date: null, sets: [{ id: 'd1', ...of('weight_reps', 'dumbbell_each', 20, 10) }] }])), 'Рабочие подходы · вес одного снаряда, кг × повторы');
assert.equal(historyCaption(buildHistoryRows([{ id: 'b', date: null, sets: [{ id: 'b1', ...of('bodyweight_reps', 'bodyweight', '', 10) }] }])), 'Рабочие подходы');

// Turning the list over: `size` rows from `offset`; the oldest page is a full one, so the sheet keeps its height.
const many = Array.from({ length: 13 }, (_, index) => ({ id: `w${index}`, cells: Array.from({ length: index === 8 ? 5 : 3 }, () => ({})) }));
const ids = (page) => page.rows.map((row) => row.id).join(' ');
const first = historyPage(many, 0, 6);
assert.deepEqual([ids(first), first.offset, first.columns, first.hasOlder, first.hasNewer], ['w0 w1 w2 w3 w4 w5', 0, 3, true, false]);
const second = historyPage(many, 6, 6);
assert.deepEqual([ids(second), second.offset, second.columns, second.hasOlder, second.hasNewer], ['w6 w7 w8 w9 w10 w11', 6, 5, true, true], 'the columns follow the longest workout on the page');
const last = historyPage(many, 12, 6);
assert.deepEqual([ids(last), last.offset, last.hasOlder, last.hasNewer], ['w7 w8 w9 w10 w11 w12', 7, false, true]);
const all = historyPage(many.slice(0, 4), 0, 6);
assert.deepEqual([ids(all), all.hasOlder, all.hasNewer], ['w0 w1 w2 w3', false, false]);
assert.deepEqual(historyPage([], 0, 6), { rows: [], offset: 0, columns: 1, hasOlder: false, hasNewer: false });

// Dates: short in the table, a full month beside the best set; another year is written with digits.
const now = new Date('2026-12-02T12:00:00+00:00');
assert.equal(formatHistoryShortDate('2026-11-22T11:00:00+00:00', now), '22 нояб');
assert.equal(formatHistoryShortDate('2026-05-05T11:00:00+00:00', now), '5 мая');
assert.equal(formatHistoryShortDate('2025-10-28T11:00:00+00:00', now), '28.10.25');
assert.equal(formatHistoryShortDate(null, now), '');
assert.equal(formatHistoryDay('2026-11-22T11:00:00+00:00', now), '22 ноября');
assert.equal(formatHistoryDay('2025-10-28T11:00:00+00:00', now), '28.10.2025');

// --- The sheet.
const screen = workoutPart('HistoryModal.jsx', 'WeightUnitQuestion.jsx', 'ActiveWorkout.jsx');
// The screen imports no sheet of its own (#210): the rules of the sheet are checked below, where they live now.
assert.doesNotMatch(screen, /import '[^']+\.css';/);
assert.match(screen, /import \{ buildHistoryRows, formatHistoryDay, formatHistoryShortDate, historyCaption, historyPage \} from '\.\.\/\.\.\/lib\/exerciseHistoryTable\.js';/);
const modal = screen.slice(screen.indexOf('function HistoryModal('), screen.indexOf('function WeightUnitQuestion('));
assert.match(modal, /const rows = buildHistoryRows\(data\?\.workouts, unitAt\);\n {2}const page = historyPage\(rows, offset, size\);/);
// It never scrolls: it starts with eight workouts and gives up a row while its content is higher than the sheet.
assert.match(screen, /const HISTORY_ROWS_MAX = 8;\nconst HISTORY_ROWS_MIN = 3;/);
assert.match(modal, /const \[size, setSize\] = useState\(HISTORY_ROWS_MAX\);/);
assert.match(modal, /useLayoutEffect\(\(\) => \{\n {4}const card = cardRef\.current;\n {4}if \(card && !editingId && size > HISTORY_ROWS_MIN && card\.scrollHeight > card\.clientHeight \+ 1\) setSize\(size - 1\);\n {2}\}, \[size, viewport, offset, openNoteId, editingId\]\);/);
// The sheet is as high as the screen allows; when the screen changes, the fitting starts over.
assert.match(modal, /const observer = new ResizeObserver\(\(\[entry\]\) => \{ setSize\(HISTORY_ROWS_MAX\); setViewport\(entry\.contentRect\.height\); \}\);\n {4}observer\.observe\(shellRef\.current\);\n {4}return \(\) => observer\.disconnect\(\);/);
assert.match(modal, /<div ref=\{shellRef\} className="workout-modal-shell" role="dialog" aria-modal="true">/);
assert.match(modal, /<section ref=\{cardRef\} className=\{`workout-modal-card history-modal\$\{editing \? ' editing' : ''\}`\}>/);
// «Лучший подход» is one line with its date; the old blocks are gone.
assert.match(modal, /<div className="history-best-card"><span>Лучший подход<\/span><strong>\{unbroken\(resultText\(\{ \.\.\.data\.best\.result, perImplement: false \}, unitAt\(data\.best\.set\.completedAt \?\? data\.best\.date\)\)\)\} · \{unbroken\(formatHistoryDay\(data\.best\.date\)\)\}<\/strong><\/div>/);
assert.doesNotMatch(modal, /Предыдущий результат|Показать ещё|history-table|history-row|warmup/);
assert.match(modal, /\{rows\.length === 0 \? <p className="history-empty">Это упражнение ещё не выполнялось в завершённой тренировке\.<\/p> : <>/);
// One table: the head numbers the working sets, a row is a workout, a cell is the weight over the reps.
assert.match(modal, /<div className="history-caption">\{historyCaption\(page\.rows, unit\)\}<\/div>/);
assert.match(modal, /<div className=\{`history-log\$\{editable \? ' editable' : ''\}`\} data-density=\{historyDensity\(page\.columns\)\} style=\{\{ '--history-sets': page\.columns \}\}>/);
assert.match(modal, /<div className="history-log-row head"><span>Дата<\/span>\{Array\.from\(\{ length: page\.columns \}, \(_, index\) => <span key=\{index\}>\{index \+ 1\}<\/span>\)\}\{editable && <span \/>\}<\/div>/);
assert.match(modal, /<div className=\{`history-log-workout\$\{row\.note \? ' noted' : ''\}`\} key=\{row\.id\}><Row className=\{`history-log-row\$\{row\.id === rows\[0\]\.id \? ' latest' : ''\}`\}/);
// The note of a workout stands under its results, two lines of it; a tap opens it whole and the table is fitted anew.
assert.match(modal, /\{row\.note && <button className=\{`history-log-note\$\{openNoteId === row\.id \? ' open' : ''\}`\} type="button" aria-label=\{`Заметка: \$\{row\.note\}`\} aria-expanded=\{openNoteId === row\.id\}/);
assert.match(modal, /setSize\(HISTORY_ROWS_MAX\); setOpenNoteId\(openNoteId === row\.id \? null : row\.id\);/);
assert.match(modal, /\{row\.cells\.map\(\(cell\) => <span className=\{cell\.grew \? 'grew' : undefined\} key=\{cell\.id\}><strong>\{cell\.value\}\{cell\.grew && <i aria-label="больше, чем в прошлый раз">↑<\/i>\}<\/strong><small>\{cell\.detail\}<\/small><\/span>\)\}/);
// Older workouts are a tap away, without scrolling; the pager is there only when not everything fits.
assert.match(modal, /\{rows\.length > size && <div className="history-pager">\n\s*<button type="button" disabled=\{!page\.hasOlder\} onClick=\{\(\) => setOffset\(page\.offset \+ size\)\}>‹ Раньше<\/button>\n\s*<span>\{formatHistoryShortDate\(page\.rows\.at\(-1\)\.date\)\} – \{formatHistoryShortDate\(page\.rows\[0\]\.date\)\}<\/span>\n\s*<button type="button" disabled=\{!page\.hasNewer\} onClick=\{\(\) => setOffset\(Math\.max\(0, page\.offset - size\)\)\}>Позже ›<\/button>/);
assert.match(screen, /const historyDensity = \(columns\) => \(columns <= 4 \? undefined : columns === 5 \? 'dense' : columns <= 7 \? 'tight' : 'packed'\);/);
// The sheet is mounted anew on every opening, so it always starts with the newest workouts.
assert.match(screen, /\{history && <HistoryModal data=\{history\.data\} /);

// --- Styles: the type scale and theme tokens; one fixed row height, which the fitting relies on.
// The rules of the sheet after #210: the token is with the other tokens, the head of the table is in the
// sheet of «Создать программу», the rest stand together in the sheet of the workout, between the rules of
// the past notes and those of a set that was not saved. The checks are about these rules only.
const sheetNames = [...read('src/styles/index.js').matchAll(/^import '\.\/([\w-]+\.css)';$/gm)].map((match) => match[1]);
assert.ok(sheetNames.indexOf('design-system.css') === 0 && sheetNames.includes('create-program.css') && sheetNames.includes('workout.css'));
const taken = (source, pattern, name) => {
  const found = source.match(pattern)?.[0];
  assert.ok(found, `missing ${name}`);
  return found;
};
const part = (source, start, end) => {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = source.indexOf(end, from);
  assert.ok(to > from, `missing ${end}`);
  return source.slice(from, to);
};
const css = [
  taken(read('src/styles/design-system.css'), /:root \{\s*--workout-progress:[^}]*\}/, 'the token of growth'),
  part(read('src/styles/workout.css'), '/* A long name takes two lines at most, or it would push the table out of the sheet. */', '/* Issue #179: a set that did not reach the server'),
  taken(read('src/styles/create-program.css'), /\.history-log-row\.head \{[^}]*\}/, 'the head of the table'),
].join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(css, /\.history-log-row\.head \{\s*min-height: 28px;\s*color: var\(--muted\);/);
assert.match(css, /:root \{\s*--workout-progress: color-mix\(in srgb, #2e9e57 75%, var\(--ink\)\);\s*\}/, 'green mixed into --ink reads on both themes');
assert.doesNotMatch(css.replace(/:root \{[^}]*\}/, ''), /#[0-9a-f]{3,8}\b|rgba?\(/i, 'only theme tokens elsewhere, so the dark theme needs no rule of its own');
assert.match(css, /\.history-log-row \{\s*min-height: 42px;[^}]*grid-template-columns: 70px repeat\(var\(--history-sets, 3\), minmax\(0, 1fr\)\);/);
assert.match(css, /\.history-log-row \.grew strong \{ color: var\(--workout-progress\); \}/);
assert.match(css, /\.history-log-row\.latest \.history-log-date \{\s*color: var\(--ink\);\s*font-weight: var\(--weight-bold\);/);
assert.match(css, /\.history-modal \.workout-modal-head h3 \{[^}]*-webkit-line-clamp: 2;/, 'a long name cannot push the table out of the sheet');
assert.match(css, /\.history-modal \.history-best-card \{\s*min-height: 40px;[^}]*display: flex;/);
assert.match(css, /\.history-log\[data-density='tight'\] \.history-log-row strong i,\n\.history-log\[data-density='packed'\] \.history-log-row strong i \{ display: none; \}/);
assert.match(css, /\.history-pager button \{[^}]*height: 32px;[^}]*background: var\(--surface-2\);\s*color: var\(--ink\);/);
// The table never scrolls. The form of one workout (#349, tests/history-edits.mjs) is a column as high as the
// sheet, where only a list of more sets than there is room for scrolls inside itself.
assert.doesNotMatch(css.replace(/\.history-edit > \.history-edit-sets \{[^}]*\}/, ''), /overflow(-y)?: (auto|scroll)/);
assert.match(css, /\.history-edit > \.history-edit-sets \{[^}]*flex: 1 1 auto;[^}]*overflow: auto;/);
const darkTheme = read('tests/workout-dark-theme.mjs');
assert.match(darkTheme, /src\/styles\/workout\.css|'workout'/, 'the dark theme check reads the new rules');
assert.match(darkTheme, /\|history-\|/, 'and takes the rules of the history sheet');
assert.match(darkTheme, /'--workout-progress'/);
// The rules of the old «Предыдущий результат» block went with it.
for (const file of sheetNames.map((name) => `src/styles/${name}`)) {
  assert.doesNotMatch(read(file), /\.history-(table|row|date|section-title|warmup-label)\b/, file);
}

assert.match(css, /\.history-log-note i \{[^}]*-webkit-line-clamp: 2;[^}]*white-space: pre-line;/);
assert.match(css, /\.history-log-note\.open i \{ display: block; \}/);

// --- The stand and the docs.
const mock = read('tests/ui/workout-mock-services.js');
assert.match(mock, /return \{ best, bests: best \? \[best\] : \[\], workouts \};/);
assert.match(mock, /note: notes\[index\]/, 'the stand shows notes in the table');
assert.match(read('tests/ui/README.md'), /#160/);
assert.match(read('docs/design-system.md'), /one table of past workouts — December 2026 \(#160\)/);
assert.match(read('package.json'), /node tests\/workout-exercise-history\.mjs/);

console.log('workout exercise history: ok');
