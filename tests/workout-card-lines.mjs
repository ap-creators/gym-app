// Issue #255: «Настройки тренировки». The gear in the header of a running workout opens a sheet with two
// switches, «Тренажёр» and «Как выполняю», that hide these memo lines in every exercise card. Hiding is
// only hiding: the machine and the grip of the last workout are still carried in and recorded with the
// sets. Both lines are on until the user turns one off; the choice is kept on the device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { workoutPart } from './workout-screen-source.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const between = (text, start, end) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `${start} is in the file`);
  const to = text.indexOf(end, from + start.length);
  return text.slice(from, to < 0 ? undefined : to);
};

// --- The stored choice ---------------------------------------------------------------------------------
const store = new Map();
let storageBroken = false;
globalThis.localStorage = {
  getItem: (key) => { if (storageBroken) throw new Error('blocked'); return store.has(key) ? store.get(key) : null; },
  setItem: (key, value) => { if (storageBroken) throw new Error('blocked'); store.set(key, String(value)); },
  removeItem: (key) => store.delete(key),
};
const lines = await import(pathToFileURL('src/lib/workoutCardLines.js').href);
const KEY = 'gym-workout-card-lines-v1';

assert.deepEqual(lines.readWorkoutCardLines(), { machine: true, execution: true }, 'both lines are shown until turned off');
assert.deepEqual(lines.writeWorkoutCardLines({ machine: false, execution: true }), { machine: false, execution: true });
assert.deepEqual(JSON.parse(store.get(KEY)), { machine: false, execution: true }, 'the choice is kept on the device');
assert.deepEqual(lines.readWorkoutCardLines(), { machine: false, execution: true }, 'and read back after a reload');
lines.writeWorkoutCardLines({ machine: false, execution: false });
assert.deepEqual(lines.readWorkoutCardLines(), { machine: false, execution: false });
store.set(KEY, '{broken');
assert.deepEqual(lines.readWorkoutCardLines(), { machine: true, execution: true }, 'a damaged record shows both lines');
store.set(KEY, JSON.stringify({ machine: 'no' }));
assert.deepEqual(lines.readWorkoutCardLines(), { machine: true, execution: true }, 'only an explicit false hides a line');
storageBroken = true;
assert.deepEqual(lines.readWorkoutCardLines(), { machine: true, execution: true }, 'blocked storage shows both lines');
assert.doesNotThrow(() => lines.writeWorkoutCardLines({ machine: false, execution: true }), 'blocked storage does not break the switch');
storageBroken = false;
assert.ok(Object.isFrozen(lines.WORKOUT_CARD_LINES));

// --- The gear and the sheet in the running workout ------------------------------------------------------
const workout = workoutPart('ActiveWorkout.jsx', 'CompletedWorkout.jsx', 'LoadedWorkout.jsx');
const screen = between(workout, 'export function LoadedWorkout(', '\n}\n');
assert.match(screen, /const \[cardLines, setCardLines\] = useState\(readWorkoutCardLines\); const \[settingsOpen, setSettingsOpen\] = useState\(false\);/);
// The gear takes the empty right place of the header, only while the workout runs.
assert.match(screen, /<strong>Тренировка<\/strong>\{!loading && entry\?\.mode === 'active' \? <button type="button" className="workout-session-settings" aria-label="Настройки тренировки" aria-haspopup="dialog" onClick=\{\(\) => setSettingsOpen\(true\)\}><GearIcon \/><\/button> : <span \/>\}<\/header>/);
assert.match(screen, /<ActiveWorkout [^>]*cardLines=\{cardLines\} \/>/, 'the cards get the switches');
assert.match(screen, /\{!loading && entry\?\.mode === 'active' && settingsOpen && <WorkoutSettingsSheet lines=\{cardLines\} onChange=\{\(next\) => setCardLines\(writeWorkoutCardLines\(next\)\)\} onClose=\{\(\) => setSettingsOpen\(false\)\} \/>\}/, 'a switch is kept at once');

// Both cards, an exercise alone and a member of a superset, hide each line by its own switch.
const active = between(workout, 'function ActiveWorkout(', 'function CompletedWorkout(');
assert.match(active, /^function ActiveWorkout\(\{[^}]*cardLines = WORKOUT_CARD_LINES \}\)/);
assert.equal((active.match(/\{cardLines\.machine && hasMachineRow\((?:member\.)?exercise\) && <MachineRow /g) || []).length, 2, 'the machine line in both cards');
assert.equal((active.match(/\{cardLines\.execution && <ExecutionSettingsRow /g) || []).length, 2, 'the «как выполняю» line in both cards');
assert.equal((active.match(/<MachineRow /g) || []).length, 2, 'no machine line without its switch');
assert.equal((active.match(/<ExecutionSettingsRow /g) || []).length, 2, 'no «как выполняю» line without its switch');
// With both lines hidden the memo box takes no room: it is empty, and empty it is not displayed.
assert.match(['exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /\.exercise-execution-settings:empty \{\s*display: none;/);
// Hiding is only hiding: what a set records does not depend on the switches.
const recorded = between(active, 'const effectiveExecution = useMemo(', 'function getExecutionSettings(');
assert.doesNotMatch(recorded, /cardLines/, 'the machine and the grip are carried in whatever the card shows');
assert.equal((active.match(/cardLines/g) || []).length, 5, 'the switches are read only by the two memos');

// --- The sheet ------------------------------------------------------------------------------------------
const sheet = read('src/components/WorkoutSettingsSheet.jsx');
assert.doesNotMatch(sheet, /\.css['"]/);
assert.match(read('src/styles/index.js'), /import '\.\/workout\.css';/);
assert.match(sheet, /<div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Настройки тренировки">/);
assert.match(sheet, /<button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick=\{onClose\} \/>/);
assert.match(sheet, /<section className="workout-modal-card workout-settings-sheet">/, 'the shared bottom sheet of the workout');
assert.match(sheet, /<div className="workout-modal-head"><div><span>Для всех упражнений<\/span><h3>Настройки тренировки<\/h3><\/div><button type="button" aria-label="Закрыть" onClick=\{onClose\}>×<\/button><\/div>/);
assert.match(sheet, />Показывать в карточке упражнения<\/p>/);
assert.match(sheet, /\{ key: 'machine', title: 'Тренажёр', hint: 'Название и настройки: сиденье, спинка' \}/);
assert.match(sheet, /\{ key: 'execution', title: 'Как выполняю', hint: 'Хват, постановка ног, угол скамьи' \}/);
// The whole row is the switch, so a phone user does not have to hit the small track.
assert.match(sheet, /<button key=\{key\} type="button" role="switch" aria-checked=\{lines\[key\]\} className=\{`workout-settings-row\$\{lines\[key\] \? ' on' : ''\}`\} onClick=\{\(\) => onChange\(\{ \.\.\.lines, \[key\]: !lines\[key\] \}\)\}>/);

// --- Its look -------------------------------------------------------------------------------------------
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
// The rules of the sheet inside the sheet of the workout (#210), the one for reduced motion with its query.
const workoutCss = read('src/styles/workout.css');
const settingsRules = rulesOf(workoutCss, /\.workout-settings-/);
assert.equal(settingsRules.length, 13, 'the sheet of the settings has its rules');
const css = settingsRules.join('\n') + '\n' + (workoutCss.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.workout-settings-[^{]*\{[^}]*\}\s*\}/)?.[0] ?? '');
assert.doesNotMatch(css, /font-size:\s*\d/, 'type sizes come from the approved scale tokens');
assert.match(css, /\.workout-settings-caption \{[^}]*font-size: var\(--gym-type-xs\);/, 'the caption is 12px');
assert.match(css, /\.workout-settings-text strong \{[^}]*font-size: var\(--gym-type-s\);/, 'a row title is 14px');
assert.match(css, /\.workout-settings-text small \{[^}]*font-size: var\(--gym-type-xs\);/, 'a hint is 12px');
assert.match(css, /\.workout-settings-text \{[^}]*min-width: 0;/, 'a long hint wraps beside the switch');
assert.match(css, /\.workout-settings-switch \{[^}]*flex: 0 0 auto;/, 'the switch keeps its size');
assert.match(css, /\.workout-settings-row\.on \.workout-settings-switch \{\s*background: var\(--ink\);/, 'theme tokens, so the dark theme follows');
assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);

// --- Registered and described ---------------------------------------------------------------------------
assert.match(read('package.json'), /"test:ui-audit": "[^"]*node tests\/workout-card-lines\.mjs/);
assert.match(read('docs/design-system.md'), /Настройки тренировки/);

console.log('workout card lines: ok');
