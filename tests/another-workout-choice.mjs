// «Начать» while another workout runs asks what to do: go to it, or interrupt it and start this one. The owner's rule
// for both looks at a plan: the first one and the one after «Перенести на сегодня». The taps are walked by the tester
// («идёт другая тренировка», Т29), the time of the interrupted workout by tests/abandon-workout-time-db.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const screen = read('src/components/WorkoutSessionScreen.jsx');
const opened = workoutPart('OpenedWorkout.jsx');
const loaded = workoutPart('LoadedWorkout.jsx');
const sheet = workoutPart('AnotherWorkoutChoice.jsx');
const start = workoutPart('useWorkoutStart.js');

// --- The sheet: the look of «Поставить тренировку на паузу?», the agreed words, nothing under the buttons.
assert.match(sheet, /<div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Уже идёт другая тренировка">/);
assert.match(sheet, /<section className="workout-modal-card workout-interrupt-confirm">/);
assert.match(sheet, /<h3>Уже идёт другая тренировка<\/h3>/);
assert.match(sheet, /<p>Если её прервать, она будет отмечена как пропущенная\. Выполненные подходы сохранятся\.<\/p>/);
assert.equal(sheet.match(/<p\b/g).length, 1, 'one line of text, no captions');
assert.match(sheet, /<button className="primary" type="button" onClick=\{onOpenRunning\} disabled=\{interrupting\}>Перейти к текущей тренировке<\/button>/);
assert.match(sheet, /<button type="button" onClick=\{onInterrupt\} disabled=\{interrupting\}>\{interrupting \? 'Прерываем…' : 'Прервать её и начать эту'\}<\/button>/);
assert.match(sheet, /\{error && <div className="workout-lifecycle-error" role="alert">\{error\}<\/div>\}/);
assert.match(sheet, /aria-label="Закрыть" onClick=\{onClose\} disabled=\{interrupting\}>×</);
assert.doesNotMatch(sheet, /import .*\.css|style=/, 'no style of its own');

// --- Both looks at the plan start through the same hook and show the same sheet.
assert.match(screen, /const workoutStart = useWorkoutStart\(scheduledWorkoutId, \{/);
assert.match(screen, /<PlannedWorkout [^\n]*onStart=\{workoutStart\.start\}/);
assert.match(screen, /\{workoutStart\.choice && <AnotherWorkoutChoice choice=\{workoutStart\.choice\} onOpenRunning=\{openRunning\} \/>\}/);
assert.match(screen, /<PlannedWorkout [^\n]*onOpenActive=\{openRunning\}/, 'with the sheet closed the button under the refusal stays');
assert.match(loaded, /const workoutStart = useWorkoutStart\(scheduledWorkoutId, \{ onStarted: setEntry \}\);/);
assert.match(loaded, /<PlannedWorkoutAfterMove [^>]*onStart=\{workoutStart\.start\}/);
assert.match(loaded, /workoutStart\.choice && <AnotherWorkoutChoice choice=\{workoutStart\.choice\} onOpenRunning=\{\(\) => onOpenWorkout\?\.\(workoutStart\.runningWorkoutId\)\} \/>/);
for (const [name, source] of [['the first look', screen], ['after the move', loaded]]) assert.doesNotMatch(source, /startWorkout\(/, `${name}: no second copy of the start`);
// The way to the running workout reaches the plan after the move.
assert.match(screen, /<OpenedWorkout [^\n]*onOpenWorkout=\{onOpenWorkout\}/);
assert.match(opened, /<LoadedWorkout key=\{version\} [^\n]*onOpenWorkout=\{onOpenWorkout\}/);

// --- What the hook does with a refusal.
assert.match(start, /if \(refusal\?\.code !== 'another-active'\) throw refusal;\s*const found = await findActiveSession\(\)/, 'only another running workout asks');
assert.match(start, /if \(found === null\) return startWorkout\(scheduledWorkoutId\);/, 'it ended meanwhile: the start is tried once more');
const interrupt = start.slice(start.indexOf('async function interruptAndStart'), start.indexOf('function closeChoice'));
assert.match(interrupt, /if \(interrupting \|\| !running\) return;/, 'rapid taps send one request');
assert.ok(interrupt.indexOf('await abandonWorkout(running.sessionId)') < interrupt.indexOf('await startWorkout(scheduledWorkoutId)'), 'interrupted first, started after');
assert.match(interrupt, /setInterruptError\([^\n]*'Не удалось прервать тренировку\.'\);\s*setInterrupting\(false\);\s*return;/, 'a failure stays in the sheet and nothing is started');
assert.match(interrupt, /catch \(requestError\) \{\s*forget\(\);\s*showFailure\(requestError\);/, 'a failed start closes the sheet and is told in the usual place');

// --- The notes know about it.
assert.match(read('docs/design-system.md'), /## Starting a workout while another one runs/);
assert.match(read('AGENTS.md'), /«Уже идёт другая тренировка»/);
console.log('Another workout is running: the choice on both looks at the plan.');
