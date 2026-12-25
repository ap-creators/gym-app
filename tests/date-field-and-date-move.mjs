// Issue #292.
//   1. A date field was the phone's own pill: on an iPhone it was wider than its panel (the «Новая
//      дата» of «График» stuck out to the right). Every date field of the app is now an ordinary
//      field: the size of the other fields, no wider than what holds it.
//   2. «Перенести на другую дату» of «График» moved the workout and recounted every workout after
//      it, saying so in a line of text. Now the date moves only the chosen workout, and after the
//      date the app asks: «Только эту тренировку» or «Эту и все оставшиеся». The message that
//      follows takes the move back with «Вернуть».
// The moves themselves are checked on the database in tests/single-workout-date-move-db.mjs and
// walked by the tester (path П11).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const sizes = read('src/styles/control-sizes.css');
const list = read('src/components/ProgramScheduleList.jsx');
const listCss = read('src/styles/program.css');
const screen = read('src/components/ProgramDetailScreen.jsx');
const home = read('src/components/HomeScreen.jsx');
const controls = read('src/lib/scheduledWorkoutControls.js');
const order = read('src/lib/useWorkoutOrder.js');
const pkg = read('package.json');

// --- 1. The date field. ---
const field = sizes.match(/:is\(#root#root#root, body\) input\[type='date'\]:not\(\.home-schedule-other input\) \{([^}]*)\}/);
assert.ok(field, 'One rule covers every date field of the app.');
for (const declaration of ['display: block;', 'box-sizing: border-box;', 'width: 100%;', 'min-width: 0;', 'max-width: 100%;', 'overflow: hidden;', '-webkit-appearance: none;', 'appearance: none;']) {
  assert.ok(field[1].includes(declaration), `A date field has «${declaration}»: it obeys the box of its panel.`);
}
assert.match(sizes, /input\[type='date'\]::-webkit-date-and-time-value \{ min-width: 0; margin: 0; text-align: left; \}/, 'The date is written from the left, like any other value.');
assert.match(sizes, /input:not\(\[type='checkbox'\], \[type='radio'\], \[type='range'\], \[type='file'\], \[type='color'\], \[type='hidden'\]\)/, 'A date field takes the height, corner and font of every field.');
assert.ok(sizes.indexOf("input[type='date']:not(") > sizes.indexOf("input:not([type='checkbox']"), 'The date rule comes after the rule of every field.');
const sheetOrder = [...read('src/styles/index.js').matchAll(/^import '\.\/([\w-]+\.css)';$/gm)].map((line) => line[1]);
assert.equal(sheetOrder.at(-1), 'control-sizes.css', 'control-sizes.css is the last stylesheet, so no screen undoes it.');
assert.match(read('src/main.jsx'), /import '\.\/styles\/index\.js';/, 'The app loads the list of the sheets.');
assert.doesNotMatch(read('src/main.jsx'), /\.css'/, 'No sheet is imported past the list, after control-sizes.css.');
assert.match(listCss, /\.owned-schedule-confirm input\{\s*width:100%;min-height:var\(--control-small\);box-sizing:border-box;/, 'The «Новая дата» of «График» is a field of the common height.');

// Every date field is a native date input, so the phone opens its own calendar; none is left out
// of the rule but the invisible one under «Другое» of the home sheet.
// The parts of a screen live in a folder of their own (src/components/statistics/…): they are read too.
const components = fs.readdirSync('src/components', { recursive: true }).filter((name) => name.endsWith('.jsx'));
const dateFields = components.flatMap((name) => (read(path.join('src/components', name)).match(/<input type="date"/g) ?? []).map(() => name));
assert.ok(dateFields.length >= 13, `The app has its date fields (${dateFields.length}).`);
assert.match(home, /<label className=\{`home-schedule-other\$\{otherDay \? ' chosen' : ''\}`\}>/, '«Другое» keeps its own invisible date field.');

// --- 2. «График»: the date, then the question. ---
assert.doesNotMatch(list, /будут пересчитаны по ритму программы/, 'No line of text says what will move: the question does.');
assert.doesNotMatch(list, /\{hint && <small>/, 'No helper line under the date.');
const datePanel = list.slice(list.indexOf("panel === 'reschedule' && !laterHistory"), list.indexOf("panel === 'scope' && !laterHistory"));
assert.match(datePanel, /<label><span>Новая дата<\/span><input type="date" min=\{today\} value=\{rescheduleDate\}/);
assert.match(datePanel, /onClick=\{\(\) => \{ setError\(''\); setPanel\('scope'\); \}\}>Продолжить<\/button>/, 'The date alone moves nothing: «Продолжить» opens the question.');
assert.match(datePanel, /\{!hasRest\s*\? <button[^>]*onClick=\{\(\) => submitReschedule\(item, 'single'\)\}>\{busy \? 'Переносим…' : 'Сохранить'\}<\/button>/, 'The last workout of the plan has nothing after it: its date is saved at once.');
assert.equal(datePanel.split('rescheduleDate === item.scheduledDate').length - 1, 2, 'The same date is not a move.');
assert.match(list, /const hasRest = actionable && workouts\.some\(\(other\) => other\.status === 'scheduled' && other\.sequenceNumber > item\.sequenceNumber\);/);

const scopePanel = list.slice(list.indexOf("panel === 'scope' && !laterHistory"), list.indexOf('{error && <div className="owned-schedule-error"'));
assert.match(scopePanel, /<strong>Что подвинуть на \{planDate\(rescheduleDate\)\}\?<\/strong>/);
assert.match(scopePanel, /onClick=\{\(\) => submitReschedule\(item, 'single'\)\}>Только эту тренировку<\/button>/);
assert.match(scopePanel, /onClick=\{\(\) => submitReschedule\(item, 'tail'\)\}>Эту и все оставшиеся<\/button>/);
assert.match(scopePanel, /className="owned-schedule-action quiet"[^>]*onClick=\{\(\) => \{ setError\(''\); setPanel\('reschedule'\); \}\}>\{busy \? 'Переносим…' : '← Изменить дату'\}<\/button>/);
assert.doesNotMatch(scopePanel, /<(?:p|small|span)[ >]/, 'The two choices have no captions (the owner\'s rule).');
assert.match(listCss, /\.owned-schedule-action\.quiet\{border-color:transparent;background:none;color:var\(--muted\)\}/);

// The rhythm of the program binds the rest of the plan, not one workout moved by hand.
assert.match(list, /if \(scope === 'tail' && !isAllowedStartDate\(rescheduleDate, scheduleMode\)\) \{ setError\(hint\); return; \}/);
assert.match(list, /if \(rescheduleDate < today\) \{ setError\('Новая дата не может быть в прошлом\.'\); return; \}/);
assert.match(list, /if \(await onReschedule\(item, rescheduleDate, scope\) !== false\) \{ setPanel\(null\); setOpenId\(null\); \}/, 'A refusal leaves the row open.');

// --- 3. The move and «Вернуть». ---
assert.match(screen, /onReschedule=\{\(item, date, scope\) => order\.reschedule\(item, date, scope\)\}/);
assert.match(order, /reschedule: \(workout, date, scope\) => change\(\(\) => moveWorkoutToDate\(workout\.id, date, scope, localToday\(\)\),/);
assert.match(order, /\(undo\) => \(\{ text: scope === 'tail' \? `Перенесли с \$\{planDate\(date\)\}: «\$\{workout\.workoutName\}» и все оставшиеся` : `Перенесли на \$\{planDate\(date\)\}: «\$\{workout\.workoutName\}»`, undo \}\)\)/,
  'The message names the move and carries what «Вернуть» takes back.');
const move = controls.slice(controls.indexOf('export async function moveWorkoutToDate'), controls.indexOf('// #293: the workout going on now'));
assert.match(move, /if \(today && newDate < today\) throw new Error\('Новая дата не может быть в прошлом\.'\);/);
assert.match(move, /row\.status === 'completed' && row\.sequence_number > moved\.sequence_number\)\) throw new Error\('Нельзя перестроить расписание после уже сохранённой более поздней тренировки\.'\);/, 'A workout done after this one still closes the move.');
assert.match(move, /if \(workout\.status !== 'scheduled'\) \{ await rescheduleScheduledWorkoutScoped\(workoutId, newDate, scope\); return null; \}/, 'A skipped workout comes back by the rules of the server.');
assert.match(move, /await rescheduleScheduledWorkoutScoped\(workoutId, newDate, 'tail'\);\s*return before\.workouts\.length \? before : null;/, '«Все оставшиеся» is the server\'s move; the plan as it was is kept for «Вернуть».');
assert.match(move, /return changeOrder\('arrange_scheduled_workouts', \{ p_arrangement: \{ user_program_id: workout\.user_program_id, start_date: first\?\.scheduled_date \?\? null, workouts \} \}, fallback\);/,
  '«Только эту» is written as an arrangement, which answers with the plan as it was.');
// The home sheet moves one workout by the same rule.
assert.match(home, /await moveWorkoutToDate\(scheduleEditor\.workout\.id, scheduleDate, scope, todayKey\);/);

// --- The checks run. ---
assert.match(pkg, /"test:ui-audit": "[^"]*node tests\/date-field-and-date-move\.mjs/);
assert.match(pkg, /"test:lifecycle": "[^"]*node tests\/single-workout-date-move-db\.mjs/);
assert.match(read('tests/smoke/journeys/programs-schedule.mjs'), /journey\('П11', 'перенести тренировку на другую дату в «Графике»/);

console.log('The date field and the move to another date passed.');
