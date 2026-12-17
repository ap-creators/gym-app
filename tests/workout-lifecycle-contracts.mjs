import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');
const home = read('src/components/HomeScreen.jsx');
const detail = read('src/components/ProgramDetailScreen.jsx');
const sessions = read('src/lib/workoutSessions.js');
const lifecycle = read('supabase/schema/workout-session-lifecycle.sql');
const statuses = read('supabase/schema/program-status-lifecycle.sql');
assert.match(home, /recoveryResponse[\s\S]*\.lt\('scheduled_date', dateKey\)/);
assert.match(home, /Перенести на сегодня/);
// #117: a workout skipped in the program schedule must not come back to today's card as a missed one.
const recoveryQuery = home.match(/const recoveryResponse = await supabase[\s\S]*?\.limit\(1\);/)?.[0] ?? '';
assert.match(recoveryQuery, /\.eq\('status', 'scheduled'\)/, 'Only a not-done scheduled workout is offered for recovery');
assert.doesNotMatch(recoveryQuery, /skipped/, 'A workout skipped on purpose is not offered for recovery');
// #142: the schedule editor gets the workout on the page of the card in view.
assert.match(home, /const originalDate = workout\.scheduledDate \|\| selectedDateKey;/);
assert.doesNotMatch(home, /Выполнено<\/span>/);
assert.match(detail, /participation\.status === 'cancelled'/);
assert.doesNotMatch(detail, /participation\.status === 'abandoned'/);
assert.match(statuses, /active','paused','completed','cancelled/);
assert.match(lifecycle, /paused_at/);
assert.match(lifecycle, /active_duration_seconds/);
assert.match(lifecycle, /future/i);
// The best set is of the working sets only: readWorkingLoad leaves the warm-up out (tests/completed-workout-tonnage.mjs).
assert.match(sessions, /const load = readWorkingLoad\(set\);\s+if \(!load\) continue;/);
assert.match(sessions, /\.eq\('status', 'completed'\)/);
console.log('Workout lifecycle contract tests passed.');
