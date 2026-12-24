import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readSet, resultText } from '../src/lib/setResult.js';
import { KG_PER_LB, fromDisplayWeight, toDisplayWeight, weightUnitLabel } from '../src/lib/weightUnits.js';
import { workoutPart } from './workout-screen-source.mjs';

// Issue #101: the caption of a weight field follows the unit chosen for the exercise,
// and pounds are written «lbs» everywhere in the app.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const screen = workoutPart('HistoryModal.jsx', 'ExerciseActionsPopup.jsx', 'SetRow.jsx', 'ActiveWorkout.jsx');
const settings = read('src/components/SettingsScreen.jsx');

assert.equal(weightUnitLabel('lb'), 'lbs');
assert.equal(weightUnitLabel('kg'), 'кг');
assert.equal(weightUnitLabel(undefined), 'кг', 'an exercise without a chosen unit is in kilograms');

// --- «lb» is never shown: every label comes from weightUnitLabel, and no source spells the old one.
// 'lb' stays the stored value of the unit (localStorage, user_app_settings.weight_unit), so it may
// appear only as a value that is compared, passed or stored, never as text between tags or in a label.
const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'data' ? [] : sources(path);
  return /\.(jsx?|css)$/.test(entry.name) ? [path] : [];
});
for (const path of sources('src')) {
  const text = read(path);
  assert.ok(!/>\s*lb\s*</.test(text), `${path}: «lb» as element text`);
  assert.ok(!/\(lb\)|[\d}] lb\b|, lb\b/.test(text), `${path}: «lb» inside a label`);
  assert.ok(!/\? *'lb' *: *'кг'/.test(text), `${path}: a label picked by hand instead of weightUnitLabel`);
}
assert.match(screen, /import \{ fromDisplayWeight, toDisplayWeight, withUnitIfOther \} from '\.\.\/\.\.\/lib\/weightUnits\.js';/);
// The switch «Единица измерения веса» of the exercise menu: «кг» and «lbs».
assert.match(screen, /<span>Единица измерения веса<\/span><div className="exercise-unit-toggle"><button className=\{unit === 'kg' \? 'active' : ''\} type="button" onClick=\{\(\) => onUnitChange\('kg'\)\}>\{weightUnitLabel\('kg'\)\}<\/button><button className=\{unit === 'lb' \? 'active' : ''\} type="button" onClick=\{\(\) => onUnitChange\('lb'\)\}>\{weightUnitLabel\('lb'\)\}<\/button>/);
// The column head and the field of a weight × reps row, and the weights of «История».
assert.match(screen, /<span>\{weightCaption\(exercise, unit\)\}<\/span><span>\{amountCaption\(exercise\)\}<\/span>/);
assert.match(screen, /aria-label=\{weightFieldName\(exercise,unit\)\}/);
assert.match(screen, /resultText\(\{ \.\.\.data\.best\.result, perImplement: false \}, unitAt\(/, '«Лучший подход» is told in the unit of its workout');
assert.match(settings, /<option value="lb">Фунты \(lbs\)<\/option>/);

// --- The caption cannot lie: with «lbs» the row shows and accepts pounds, and still stores kilograms.
assert.match(screen, /const setHead = \(exercise, unit\) =>/);
assert.match(screen, /schedule\(\{weight:fromDisplayWeight\(value,unit\),reps:draftRef\.current\.reps\}\);/);
assert.match(screen, /useEffect\(\(\)=>\{setWeight\(toDisplayWeight\(draftRef\.current\.weight,unit\)\);\},\[unit\]\);/, 'switching the unit shows the stored value again, converted');
// Last time's value is in the unit kept for that workout (#123), which is the column's unless the user chose otherwise.
assert.match(screen, /previousUnit = unit,/);
assert.match(screen, /withUnitIfOther\(toDisplayWeight\(hints\.weight,previousUnit\),previousUnit,unit\)/);

assert.equal(fromDisplayWeight('100', 'lb'), '45.36');
assert.equal(fromDisplayWeight('', 'lb'), '', 'an empty field stays empty');
// A pound value comes back as typed to a hundredth: the column keeps kilograms with two decimals.
for (let hundredths = 0; hundredths <= 60000; hundredths += 25) {
  const pounds = hundredths / 100;
  assert.ok(Math.abs(Number(toDisplayWeight(fromDisplayWeight(String(pounds), 'lb'), 'lb')) - pounds) <= 0.015, `${pounds} lbs`);
}
// Kilograms are untouched by the pound path.
assert.equal(toDisplayWeight(20, 'kg'), '20');
assert.equal(toDisplayWeight(20, 'lb'), '44.09');
assert.equal(toDisplayWeight('', 'lb'), '');
assert.equal(fromDisplayWeight('44,09', 'lb'), '20');
assert.equal(fromDisplayWeight('20', 'kg'), '20');
assert.ok(Math.abs(KG_PER_LB - 0.45359237) < 1e-12);

// --- The words of a set in the chosen unit; other screens keep kilograms.
const said = (weight, reps, exercise, unit) => resultText(readSet({ weight, reps }, exercise), unit);
const dumbbells = { metricContract: { measurement_type: 'weight_reps', load_mode: 'dumbbell_each' } };
assert.equal(said('10.21', '12', dumbbells), '10.21 кг / снаряд × 12');
assert.equal(said('10.21', '12', dumbbells, 'lb'), '22.51 lbs / снаряд × 12');
assert.equal(said('20', '8', { equipment: 'Гравитрон' }, 'lb'), 'помощь 44.09 lbs × 8');
assert.equal(said('20', '8', { equipment: 'Гравитрон' }, 'kg'), 'помощь 20 кг × 8');
// «История» is a table of bare numbers (#160): a weight is shown there in the unit of its workout too.
assert.match(readFileSync('src/lib/exerciseHistoryTable.js', 'utf8'), /const shown = \(value\) => \(unit === 'lb' \? toDisplayWeight\(value, unit\) : String\(value\)\);/);
assert.match(screen, /const rows = buildHistoryRows\(data\?\.workouts, unitAt\);/);

console.log('weight unit labels: ok');
