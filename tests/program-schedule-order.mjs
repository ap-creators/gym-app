import assert from 'node:assert/strict';
import fs from 'node:fs';
import { displacedDate, moveInQueue, plannedIdsByName, plannedNames, singleSkipEffect, todayChoices, todayNotice, workoutQueue } from '../src/lib/workoutOrder.js';

// #223: the order of the workouts of a running program was hard to change: a skipped workout kept
// its day, and dragging only traded two workouts after a separate mode was switched on. Now another
// workout is chosen for today on the home card, a skip moves the rest up, and the rows of the
// «График» tab are always dragged. The rules of the database: tests/flexible-workout-order-db.mjs.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const home = read('src/components/HomeScreen.jsx');
const screen = read('src/components/ProgramDetailScreen.jsx');
const list = read('src/components/ProgramScheduleList.jsx');
const order = read('src/components/WorkoutOrder.jsx');
const controls = read('src/lib/scheduledWorkoutControls.js');
// The rules of one feature inside a sheet that now holds a whole screen (#210): every block whose
// selector matches, as written; a block inside @media is looked at by its own selector.
function rulesOf(css, pattern) {
  const found = [];
  const walk = (text) => {
    let from = 0;
    while (from < text.length) {
      const open = text.indexOf('{', from);
      if (open < 0) break;
      let depth = 1;
      let end = open + 1;
      while (end < text.length && depth) { if (text[end] === '{') depth += 1; else if (text[end] === '}') depth -= 1; end += 1; }
      const selector = text.slice(from, open).trim();
      if (selector.startsWith('@media') || selector.startsWith('@supports')) walk(text.slice(open + 1, end - 1));
      else if (pattern.test(selector)) found.push(text.slice(from, end).trim());
      from = end;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  return found;
}
const listRules = rulesOf(read('src/styles/program.css'), /\.owned-schedule-/);
const orderRules = ['home', 'workout'].flatMap((sheet) => rulesOf(read(`src/styles/${sheet}.css`), /\.workout-order-|\.summary-col\.workout\.(?:has-order|ahead)\b/));
assert.equal(listRules.length, 49, 'The list of the schedule has its rules.');
assert.equal(orderRules.length, 27, 'The sheet of the order has its rules.');
const listCss = listRules.join('\n');
const orderCss = orderRules.join('\n');
const migration = read('supabase/migrations/20261216180000_flexible_workout_order.sql');
const pkg = read('package.json');

// --- What is offered and what is said. ---
const today = '2026-12-16';
const row = (id, workoutName, scheduledDate, status = 'scheduled') => ({ id, workoutName, scheduledDate, status, sequenceNumber: Number(id) });
const plan = [row('1', 'Зал 2', '2026-12-12', 'completed'), row('2', 'Дом 2', '2026-12-14'), row('3', 'Дом 1', today), row('4', 'Зал 1', '2026-12-18'),
  row('5', 'Дом 2', '2026-12-20'), row('6', 'Зал 2', '2026-12-22'), row('7', 'Дом 1', '2026-12-24'), row('8', 'Зал 1', '2026-12-26')];
const ids = (rows) => rows.map((item) => item.id);
assert.deepEqual(ids(workoutQueue(plan, today)), ['3', '4', '5', '6', '7', '8'], 'Done and overdue workouts are not in the queue.');
assert.deepEqual(ids(workoutQueue([row('2', 'Б', today), row('1', 'А', '2026-12-18'), row('3', 'В', today)], today)), ['2', '3', '1'], 'By date, then by the order of the plan.');
assert.deepEqual(moveInQueue(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
assert.deepEqual(moveInQueue(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'], 'Inserted, not traded.');
assert.deepEqual(ids(todayChoices(plan, plan[2], today)), ['4', '5', '6'], 'The nearest workout of every other name.');
assert.deepEqual(ids(todayChoices(plan, plan[1], today)), ['4', '6', '7'], 'Beside an overdue workout the later ones are offered.');
const alike = ['16', '18', '20', '22', '24'].map((day, index) => row(String(index + 1), 'Тренировка', `2026-12-${day}`));
assert.deepEqual(ids(todayChoices(alike, alike[0], today)), ['2', '3', '4'], 'Workouts of one name: the next three.');
assert.deepEqual(todayChoices([plan[2]], plan[2], today), [], 'The last workout has nothing beside it.');
assert.equal(displacedDate(plan, plan[2], today), '2026-12-18');
assert.equal(displacedDate(plan, plan[1], today), null, 'An overdue workout is not displaced.');
assert.deepEqual(plannedNames(plan), ['Дом 2', 'Дом 1', 'Зал 1', 'Зал 2'], 'Only the names still to do.');
assert.deepEqual(plannedIdsByName(plan, ['Дом 1', 'Дом 2']), ['2', '3', '5', '7'], 'An overdue one goes with the others, a done one does not.');
assert.equal(singleSkipEffect(plan, plan[2], today), 'следующие сдвинутся на её место');
assert.equal(singleSkipEffect(plan, plan[1], today), 'остальные останутся на своих датах', 'A passed day frees nothing.');
assert.equal(singleSkipEffect(plan, plan[7], today), 'остальные останутся на своих датах');
assert.equal(singleSkipEffect([plan[2]], plan[2], today), 'это последняя тренировка, программа завершится');
assert.equal(todayNotice(plan, plan[3], today), 'Сегодня «Зал 1». «Дом 1» теперь 18 декабря');
assert.equal(todayNotice(plan, plan[1], today), 'Сегодня «Дом 2». Остальные остались на своих датах');

// --- The home card. ---
const card = home.slice(home.indexOf('function WorkoutSummary('), home.indexOf('function NutritionSummary('));
assert.match(card, /const choice = planned && isToday && todayChoices\(workout\.plan, workout\.planned, todayKey\)\.length > 0;/, '⇄ only today and only with something to choose.');
assert.match(card, /\{choice && <button className="workout-order-open" type="button" aria-label="Сделать другую тренировку"/);
assert.match(card, /if \(ahead\) return [\s\S]*?onClick=\{\(\) => onDoToday\?\.\(workout\)\}>Сделать сегодня<\/button>/, 'A later workout is taken for today at once.');
assert.match(home, /if \(programRows\.some\(\(row\) => row\.status !== 'skipped'\)\) programRows = programRows\.filter\(\(row\) => row\.status !== 'skipped'\);/,
  'The day of a skipped workout belongs to the one that moved up to it.');
assert.match(home, /<WorkoutOrderLayer order=\{order\} noticeAtTop \/>/, 'The message does not cover «Начать».');
assert.match(orderCss, /\.workout-order-open\{[^}]*z-index:1;width:44px;height:44px/, 'A 44px target above the label of the card, whose layer took the taps.');
assert.match(orderCss, /\.workout-order-open::before\{[^}]*inset:8px/, 'The plate that is seen is 28px.');

// --- The sheets and the message with undo. ---
assert.match(order, /title="Что делаем сегодня\?"/);
for (const label of ['Только один раз, ', 'До конца программы', 'Вернуть']) assert.ok(order.includes(label), `«${label}» is said.`);
// #291: the two choices are one line each, as high as a button; nothing is written under them and nothing is ticked.
const skipSheet = order.slice(order.indexOf('function SkipSheet('), order.indexOf('function RunningSheet('));
assert.doesNotMatch(skipSheet, /<span>|workout-order-names|Оставьте хотя бы одну тренировку|отметьте все/);
assert.equal(skipSheet.split('className="workout-order-option plain"').length - 1, 2);
assert.match(skipSheet, /if \(forever\) order\.skip\(plannedIdsByName\(workouts, \[workout\.workoutName\]\), `Убрали до конца программы: \$\{workout\.workoutName\}`\);/,
  '«До конца программы» drops every workout of the skipped name that is still to do.');
assert.match(skipSheet, /const otherNamesStay = plannedNames\(workouts\)\.length > 1;[\s\S]*\{otherNamesStay && <button className="workout-order-option plain"/, 'At least one workout stays in the program.');
assert.match(skipSheet, /<button className="workout-order-submit" type="button" disabled=\{order\.busy\} onClick=\{submit\}>/);
assert.match(orderCss, /\.workout-order-option\.plain\{\s*min-height:var\(--control-button\);[^}]*border-radius:var\(--radius-sm\);/);
assert.doesNotMatch(orderCss, /workout-order-names/);
assert.match(read('src/lib/useWorkoutOrder.js'), /undoWorkoutOrder\(arrangement\)/);
assert.match(order, /aria-modal="true"/);
assert.match(order, /event\.key === 'Escape'/);

// --- The «График» tab: every row still to do is dragged, without a mode. ---
assert.doesNotMatch(screen + list, /reordering|Поменять тренировки местами/, 'No separate mode.');
assert.match(screen, /Тяните за точки справа, чтобы поменять порядок\./);
assert.match(screen, /onMove=\{\(item, target\) => order\.move\(item, target\)\}/);
assert.match(screen, /onSkip=\{\(item\) => order\.openSkip\(item, program\.scheduledWorkouts\)\}/);
for (const handler of ['onPointerDown={(event) => startDrag(event, item)}', 'onPointerMove={moveDrag}', 'onPointerUp={(event) => endDrag(event, true)}',
  'onPointerCancel={(event) => endDrag(event, false)}', 'onLostPointerCapture={(event) => endDrag(event, false)}', 'onKeyDown={(event) => moveWithArrow(event, item)}']) {
  assert.ok(list.includes(handler), `The grip handles ${handler.split('=')[0]}.`);
}
assert.match(list, /event\.currentTarget\.setPointerCapture\(event\.pointerId\)/);
assert.match(list, /queue\[arranged\.indexOf\(item\)\]\.scheduledDate/, 'While dragging every row shows the date it will get.');
assert.match(listCss, /\.owned-schedule-row-grip\{[^}]*width:48px;height:64px[^}]*touch-action:none/, 'The grip drags instead of scrolling the page.');
// #102: on a phone turned on its side the app is drawn turned back, so no raw page coordinates.
assert.doesNotMatch(list, /clientY|getBoundingClientRect|innerHeight/);

// --- The requests reach functions that exist. ---
for (const name of ['move_scheduled_workout', 'do_scheduled_workout_today', 'skip_scheduled_workouts', 'arrange_scheduled_workouts']) {
  assert.ok(controls.includes(`changeOrder('${name}'`), `${name} is called.`);
  assert.ok(migration.includes(`create or replace function public.${name}(`), `${name} is created.`);
  assert.match(migration, new RegExp(`revoke all on function public\\.${name}\\([^;]*from public, anon;`));
}
assert.match(controls, /message\.includes\('active workout'\)/, 'A change during a workout gets its own answer.');
assert.match(controls, /message\.includes\('overdue workout'\)/);

for (const css of [orderCss, listCss]) assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /font-size:\d/, 'Type sizes come from the tokens.');
assert.match(pkg, /node tests\/program-schedule-order\.mjs/);
assert.match(pkg, /node tests\/flexible-workout-order-db\.mjs/);
console.log('Order of program workouts: choices, notices, home card, sheets and dragging verified.');
