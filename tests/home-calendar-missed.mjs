import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calendarWorkoutDates } from '../src/lib/homeCalendar.js';

// #237: missed and cancelled workouts kept their dot in the home calendar, so a past month
// looked as if every planned workout had been done.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const home = read('src/components/HomeScreen.jsx');

const today = '2026-12-16';
const row = (scheduled_date, status) => ({ scheduled_date, status });

// --- Which dates carry a dot. ---
assert.deepEqual(calendarWorkoutDates([row('2026-12-10', 'completed')], today), ['2026-12-10'], 'A finished workout stays.');
assert.deepEqual(calendarWorkoutDates([row(today, 'scheduled'), row('2026-12-18', 'scheduled')], today), [today, '2026-12-18'],
  'Today and the days ahead keep the plan.');
assert.deepEqual(calendarWorkoutDates([row('2026-12-15', 'scheduled')], today), [], 'A day that passed without training has no dot.');
assert.deepEqual(calendarWorkoutDates([row('2026-12-15', 'skipped'), row(today, 'skipped'), row('2026-12-18', 'skipped')], today), [],
  'A workout skipped on purpose has no dot on any date.');
assert.deepEqual(calendarWorkoutDates([row('2026-12-15', 'cancelled'), row('2026-12-18', 'cancelled')], today), [], 'Nor has a cancelled one.');
assert.deepEqual(calendarWorkoutDates([row('2026-12-10', 'skipped'), row('2026-12-10', 'completed')], today), ['2026-12-10'],
  'A missed workout does not take the dot from a finished one of the same day.');
assert.deepEqual(calendarWorkoutDates([row('2026-12-18', 'scheduled'), row('2026-12-18', 'scheduled')], today), ['2026-12-18']);
assert.deepEqual(calendarWorkoutDates([row('2026-12-31', 'scheduled')], '2027-01-01'), [], 'The comparison holds across a year.');
assert.deepEqual(calendarWorkoutDates([null, row(null, 'completed')], today), []);
assert.deepEqual(calendarWorkoutDates(null, today), []);

// --- The calendar is fed by that rule, and by the current day of the phone. ---
assert.match(home, /\.\.\.calendarWorkoutDates\(calendarRows, todayKey\), \.\.\.standaloneWorkoutDates\]\)\], \[workoutDates, calendarRows, todayKey, standaloneWorkoutDates\]\);/);
// #299: the programs are not narrowed to the going ones in the request: a done workout keeps its dot after its program has ended.
assert.match(home, /select\('scheduled_date, status, user_programs!inner\(status\)'\)\.in\('status', \['scheduled', 'completed'\]\)/);
assert.match(home, /setCalendarRows\(\(programResponse\.data \?\? \[\]\)\.filter\(programWorkoutOnHome\)\);/);
assert.match(home, /<CalendarCard [^>]*workoutDates=\{effectiveWorkoutDates\}/);

// --- The missed workout itself is not lost: its date still opens it, with the pencil. ---
const dayLoader = home.slice(home.indexOf('async function loadDayWorkoutCards('), home.indexOf('export function HomeScreen('));
assert.match(dayLoader, /\.eq\('scheduled_date', dateKey\)\.neq\('status', 'cancelled'\)/);
assert.match(dayLoader, /let programRows = \(response\.data \?\? \[\]\)\.filter\(programWorkoutOnHome\);/, 'A missed workout of a program that is not going is not offered.');
assert.match(home, /const editable = !active && \(skipped \|\| scheduled\);/);

console.log('Home calendar missed workout contracts passed.');
