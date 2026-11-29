import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canSwapWorkout } from '../src/lib/programSchedule.js';

// The «График» tab of a running program could only move a workout, and a move
// re-lays every workout after it. Now two workouts can trade places: the tab
// has a mode in which a workout is dragged onto another one, the two exchange
// dates and the rest of the plan stays.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

const screen = read('src/components/ProgramDetailScreen.jsx');
const list = read('src/components/ProgramScheduleList.jsx');
const controls = read('src/lib/scheduledWorkoutControls.js');
const css = read('src/program-schedule-list.css');
const refresh = read('src/program-ui-refresh.css');
const pkg = read('package.json');

// --- Which workouts can trade places. ---
const today = '2026-11-30';
assert.equal(canSwapWorkout({ status: 'scheduled', scheduledDate: today }, today), true, 'A workout planned for today can be swapped.');
assert.equal(canSwapWorkout({ status: 'scheduled', scheduledDate: '2026-12-04' }, today), true);
assert.equal(canSwapWorkout({ status: 'scheduled', scheduledDate: '2026-11-28' }, today), false, 'An overdue workout would hand its past date to the other one.');
assert.equal(canSwapWorkout({ status: 'completed', scheduledDate: '2026-12-04' }, today), false);
assert.equal(canSwapWorkout({ status: 'skipped', scheduledDate: '2026-12-04' }, today), false);
assert.equal(canSwapWorkout({ status: 'scheduled', scheduledDate: null }, today), false);

// --- The mode is switched in the summary card; the rows get no extra button. ---
const panel = screen.slice(screen.indexOf('id="owned-schedule-panel"'), screen.indexOf('</main>'));
assert.match(screen, /const canReorderSchedule = Boolean\(isActive && program\.scheduledWorkouts\.filter\(\(item\) => canSwapWorkout\(item, localToday\(\)\)\)\.length > 1\);/,
  'The switch needs two workouts that can trade places.');
assert.match(panel, /\{canReorderSchedule && <button type="button" className=\{`program-schedule-reorder-toggle\$\{reorderingSchedule \? ' active' : ''\}`\} aria-pressed=\{reorderingSchedule\}/);
assert.match(panel, /aria-label=\{reorderingSchedule \? 'Закончить менять тренировки местами' : 'Поменять тренировки местами'\}/, 'The icon button is named for screen readers.');
assert.match(panel, /\{reorderingSchedule \? 'Готово' : <SwapIcon \/>\}/);
assert.match(panel, /className="program-schedule-reorder-hint" role="status">\{swapNotice \|\| 'Перетащите тренировку на другую — они поменяются датами\.'\}/,
  'In the mode the card says what to do, then what the last swap did.');
assert.match(panel, /reordering=\{reorderingSchedule\}/);
assert.match(screen, /if \(detailTab !== 'schedule'\) \{ setScheduleReorder\(false\); setSwapNotice\(''\); \}\n\s*\}, \[detailTab\]\);/, 'Leaving the tab leaves the mode.');
assert.doesNotMatch(list, /Поменять местами<\/button>|<select/, 'No button in the row and no drop-down list.');
assert.match(refresh, /\.program-schedule-reorder-toggle\{[^}]*width:44px;height:44px/, 'The switch keeps a 44px touch target.');

// --- In the mode a workout is dragged by its grip onto another one. ---
assert.match(list, /const swappable = reordering \? workouts\.filter\(\(item\) => canSwapWorkout\(item, today\)\) : \[\];/);
assert.match(list, /const open = !reordering && expandable && openId === item\.id;/, 'The rows are closed while workouts are dragged.');
assert.match(list, /const movable = swappable\.length > 1 && swappable\.includes\(item\);/);
assert.match(list, /\{movable && <button type="button" className="owned-schedule-row-grip" disabled=\{busy\}/, 'Only a workout that can trade places has a grip.');
assert.match(list, /reordering && !movable && 'locked'/, 'The other rows are dimmed.');
for (const handler of ['onPointerDown={(event) => startDrag(event, item)}', 'onPointerMove={moveDrag}', 'onPointerUp={(event) => endDrag(event, true)}',
  'onPointerCancel={(event) => endDrag(event, false)}', 'onLostPointerCapture={(event) => endDrag(event, false)}', 'onKeyDown={(event) => swapWithArrow(event, item)}']) {
  assert.ok(list.includes(handler), `The grip handles ${handler.split('=')[0]}.`);
}
assert.match(list, /event\.currentTarget\.setPointerCapture\(event\.pointerId\)/, 'The grip keeps the pointer once the finger leaves it.');
assert.match(css, /\.owned-schedule-row-grip\{[^}]*width:44px;height:44px[^}]*touch-action:none/, 'A 44px grip that drags instead of scrolling the page.');
assert.match(list, /if \(step\) \{ state\.scroller\.scrollTop \+= step; trackDrag\(\); \}/, 'Near the edge the list scrolls under the dragged row.');
// #102: on a phone turned on its side the app is drawn turned back, so the finger and the rows are read as the user sees them.
assert.match(list, /const finger = appPoint\(event\)\.y;/);
assert.match(list, /state\.pointerY = appPoint\(event\)\.y;/);
assert.match(list, /const box = appBox\(rowNodes\.current\.get\(candidate\.id\)\);/);
assert.doesNotMatch(list, /clientY|getBoundingClientRect|innerHeight/, 'No raw page coordinates in the drag.');
// The keyboard way: the arrows swap with the neighbour.
assert.match(list, /submitSwap\(item, swappable\[index \+ \(event\.key === 'ArrowUp' \? -1 : 1\)\]\);/);
assert.match(list, /aria-label=\{`Перетащить «\$\{item\.workoutName\}» на другую тренировку, чтобы поменять их местами\. Стрелки вверх и вниз меняют с соседней\.`\}/);

// --- While dragging the list already reads as it will after the drop. ---
assert.match(list, /const nearest = state\.candidates\.reduce\(\(best, candidate\) => \(distance\(candidate\) < distance\(best\) \? candidate : best\)\);/);
assert.match(list, /const target = nearest\.id !== state\.item\.id && distance\(nearest\) <= TARGET_REACH \? nearest : null;/, 'The gap between two rows belongs to the nearer one.');
assert.match(list, /targetOffset: target \? state\.places\.get\(state\.item\.id\)\.top - state\.places\.get\(target\.id\)\.top : 0,/, 'The workout under the finger moves to the place the dragged one left.');
assert.match(list, /const scheduledDate = previewTarget && dragging \? previewTarget\.scheduledDate : swapTarget \? previewSource\.scheduledDate : item\.scheduledDate;/,
  'Each of the two rows shows the date it will get.');
assert.match(list, /if \(!drop \|\| !state\.target\) \{ setDrag\(null\); return; \}/, 'A drop on no workout changes nothing.');
assert.match(list, /settled: true, order: swapOrder \}\);\n\s*submitSwap\(state\.item, state\.target\);/, 'After the drop both rows keep their new places while the swap is saved.');
assert.match(list, /const preview = drag && \(!drag\.settled \|\| drag\.order === swapOrder\) \? drag : null;/, 'The swapped plan replaces the preview at once.');
assert.match(css, /\.owned-schedule-list\.dragging \.owned-schedule-row\{transition:transform \.18s ease\}/);
assert.match(list, /\{reordering && error && <li className="owned-schedule-error" role="alert">\{error\}<\/li>\}/, 'A refused swap is explained above the rows.');
assert.match(list, /Не удалось поменять тренировки местами\./);
// The move keeps its own button and its warning about the rest of the plan.
assert.match(list, />Перенести<\/button>/);
assert.match(list, /Эта и все следующие невыполненные тренировки будут пересчитаны по ритму программы\./);

// --- The request. ---
assert.match(panel, /await swapScheduledWorkouts\(item\.id, other\.id\);\n\s*setSwapNotice\(`«\$\{item\.workoutName\}» теперь \$\{swapDate\(other\)\}, «\$\{other\.workoutName\}» — \$\{swapDate\(item\)\}\.`\);\n\s*await reloadProgram\(\);/);
assert.match(controls, /export async function swapScheduledWorkouts\(firstWorkoutId, secondWorkoutId\)/);
assert.match(controls, /supabase\.rpc\('swap_scheduled_workouts', \{\n\s*p_first_workout_id: firstWorkoutId,\n\s*p_second_workout_id: secondWorkoutId,\n\s*\}\)/);
// Refusals of the server are named. The wording of the server is checked by tests/swap-scheduled-workouts-db.mjs.
assert.match(controls, /message\.includes\('overdue workout'\)[^\n]*Просроченную тренировку нельзя поменять местами/);
assert.match(controls, /message\.includes\('active workout'\)/, 'A swap during a workout gets the same answer as a move.');
assert.match(read('supabase/migrations/20261129170000_swap_scheduled_workouts.sql'), /raise exception 'Cannot swap an overdue workout'/);
// The schedule is read in the order a swap changes.
assert.match(read('src/lib/programs.js'), /\.from\('scheduled_workouts'\)[\s\S]{0,200}?\.order\('sequence_number', \{ ascending: true \}\)/);

assert.match(pkg, /node tests\/program-schedule-swap\.mjs/, 'The check is registered in package.json.');
assert.match(pkg, /node tests\/swap-scheduled-workouts-db\.mjs/, 'The database check is registered in package.json.');
console.log('Program schedule swap: reorder mode, drag by the grip, live preview and request verified.');
