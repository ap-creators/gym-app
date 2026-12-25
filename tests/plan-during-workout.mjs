import assert from 'node:assert/strict';
import fs from 'node:fs';

// #293: an error report from a phone: «Сделать сегодня» on a later day was refused by the server
// («Cannot change the schedule during an active workout») while another workout of the program
// went on, and so was every other change of the plan. The owner's rules:
//   * «Сделать сегодня» during a workout offers to finish it and start the new one at once; a
//     workout with no recorded set is not saved at all and goes back to the plan;
//   * the future workouts are edited calmly anywhere during the current one (the pencil on the
//     home card, «Перенести», «Пропустить» and dragging in «График»); only the workout going on
//     keeps its day;
//   * the sheet of the pencil: «Сегодня» / «Завтра» / «Другое» in 14px, no helper text.
// The rules of the database: tests/edit-plan-during-workout-db.mjs. The paths of a person: Г5, Г7.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const order = read('src/components/WorkoutOrder.jsx');
const controls = read('src/lib/scheduledWorkoutControls.js');
const sessions = read('src/lib/workoutSessions.js');
const home = read('src/components/HomeScreen.jsx');
const sheetCss = read('src/styles/home.css');
const orderCss = ['home', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const sizes = read('src/styles/control-sizes.css');
const migration = read('supabase/migrations/20261221120000_edit_plan_during_workout.sql');
const journeys = read('tests/smoke/journeys/home.mjs');
const list = read('docs/user-journeys.md');
const pkg = read('package.json');

// --- 1. «Сделать сегодня» during a workout: finish it, then start the chosen one. ---
// The state of the sheets is a hook of its own (#296); the sheets stay in WorkoutOrder.jsx.
const orderState = read('src/lib/useWorkoutOrder.js');
assert.match(orderState, /const going = next \? await findRunningWorkout\(\) : null;/, 'Only a workout for today asks to finish the one going on.');
assert.match(orderState, /requestError\?\.code === 'workout-running' \? await findRunningWorkout\(\) : null/, 'A refusal of an older server leads to the same choice.');
assert.match(orderState, /discarded = await finishOrReturnToPlan\(going\.id\);/);
assert.match(sessions, /export async function finishOrReturnToPlan\(scheduledWorkoutId\) \{\s*const returned = await discardUnrecordedWorkout\(scheduledWorkoutId\);\s*if \(!returned\) await finishActiveWorkout\(scheduledWorkoutId\);\s*return returned;/, 'An empty workout is taken back, one with sets is finished.');
assert.match(orderState, /await doScheduledWorkoutToday\(next\.id, localToday\(\)\);[\s\S]{0,120}await startWorkout\(next\.id\)[\s\S]{0,60}onOpenWorkout\?\.\(next\.id\)/, 'The chosen workout is put on today, started and opened.');
const runningSheet = order.slice(order.indexOf('function RunningSheet('), order.indexOf('export function WorkoutOrderLayer('));
assert.match(runningSheet, /going\.paused \? `\$\{name\} на паузе` : `Сейчас идёт \$\{name\}`/);
assert.match(runningSheet, /`Завершить и начать «\$\{next\.workoutName\}»`/);
assert.match(runningSheet, /Вернуться к \{name\}/);
assert.doesNotMatch(runningSheet, /<p\b/, 'The sheet has no explanatory paragraph (the owner).');
assert.match(order, /\{sheet\?\.kind === 'running' && <RunningSheet order=\{order\} \/>\}/);
assert.match(orderCss, /\.workout-order-back\s*\{/);
const discard = sessions.slice(sessions.indexOf('export async function discardUnrecordedWorkout'), sessions.indexOf('export async function abandonWorkout'));
const counted = sessions.slice(sessions.indexOf('async function countRecordedSets'), sessions.indexOf('export async function findActiveSession'));
assert.match(counted, /await Promise\.allSettled\(\[\.\.\.performedSetWriteQueues\.values\(\)\]\);/, 'Sets still being saved are waited for.');
assert.match(discard, /if \(!session \|\| session\.scheduled_workouts\?\.standalone_owner_id\) return false;/, 'A one-off workout is never taken back.');
assert.match(counted, /\.eq\('completed', true\)\);/, 'A set counts when it is marked.');
assert.match(discard, /const recorded = await countRecordedSets\(session\.id\);[\s\S]*if \(Number\(recorded\.count\) > 0\) return false;/, 'A workout with a recorded set is kept.');
assert.match(discard, /\.delete\(\)\.eq\('id', session\.id\)\.eq\('status', 'active'\)/, 'Only the active session goes; its exercises and sets follow it.');

// --- 2. The rest of the plan changes during a workout. ---
assert.equal((migration.match(/create or replace function/gi) ?? []).length, 3, 'arrange, reschedule and reschedule_scoped');
assert.doesNotMatch(migration, /raise exception 'Cannot (change the schedule|reschedule) during an active workout'/, 'The whole plan is not closed any more.');
assert.equal((migration.match(/raise exception 'Cannot move the workout that is going on'/g) ?? []).length, 6, 'Only the workout going on keeps its day.');
assert.match(controls, /message\.includes\('workout that is going on'\)\) return new Error\('Тренировку, которая сейчас идёт, перенести нельзя\.'\)/);
assert.match(home, /onEditWorkout=\{openScheduleEditor\}/, 'The pencil opens the editor at once.');
assert.doesNotMatch(home + order, /whenFree/);

// --- 3. The sheet of the pencil. ---
const modal = home.slice(home.indexOf('function ScheduleEditModal('), home.indexOf('function Drawer('));
assert.match(modal, /onClick=\{\(\) => onDateChange\(todayKey\)\}>Сегодня<\/button>/);
assert.match(modal, /onClick=\{\(\) => onDateChange\(tomorrowKey\)\}>Завтра<\/button>/);
assert.match(modal, /\{otherDay \? formatDayMonth\(dateFromKey\(newDate\)\) : 'Другое'\}/, '«Другое» shows the chosen day.');
assert.match(modal, /<input type="date" aria-label="Другая дата"/);
assert.match(modal, /disabled=\{!moved\} onClick=\{onNext\}>Продолжить</, '«Продолжить» waits for a new date.');
assert.match(modal, /currentDateKey <= todayKey && <button className="home-schedule-complete-action"/, 'A future workout is not offered to be marked done.');
assert.match(modal, /\{step === 'scope' && ` → \$\{formatFullDate\(dateFromKey\(newDate\)\)\}`\}/, 'The second step names the new date in the card.');
assert.doesNotMatch(modal, /Удобно, если пропущен|Расписание дальше перестроится|Выберите, как изменить программу|Вы пропустили запланированный день|Тренировка была отмечена как пропущенная|уже есть выполненная тренировка|home-schedule-missed|home-schedule-quick/, 'No helper text in either step.');
assert.doesNotMatch(modal, /'Другая дата'/);
assert.match(sheetCss, /\.home-schedule-dates \{ display:grid; grid-template-columns:repeat\(3, minmax\(0, 1fr\)\);/);
assert.match(sheetCss, /\.home-schedule-other \{\n[^}]*font-size: var\(--gym-type-s, 14px\);/, 'The choices are 14px.');
assert.match(sheetCss, /@media \(max-width: 340px\) \{\s*(?:\/\*[^*]*\*\/\s*)?\.home-schedule-dates > button, \.home-schedule-other \{ font-size: var\(--gym-type-xs, 12px\); \}\s*\}/);
assert.doesNotMatch(sheetCss, /\.home-schedule-option span/, 'The options have no descriptions.');
assert.doesNotMatch(sizes, /\.home-schedule-back/, '«← Изменить дату» is a text button, not a square icon: it wrapped into three lines.');

// --- 4. Walked by the tester, run by the deploy. ---
assert.match(journeys, /journey\('Г5', /);
assert.match(journeys, /journey\('Г7', /);
assert.match(list, /- \[x\] \*\*Г5\./);
assert.match(list, /- \[x\] \*\*Г7\./);
assert.match(pkg, /node tests\/plan-during-workout\.mjs/);
assert.match(pkg, /node tests\/edit-plan-during-workout-db\.mjs/);

console.log('Plan during a workout: «Сделать сегодня» finishes the running one, the future workouts move freely, the pencil sheet without helper text passed.');
