// Generated technique animations of the legs catalogue (#116): every variation of every exercise
// has its own file in both themes, and the exercise screen shows the file of the chosen variation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXERCISE_ANIMATIONS, EXERCISE_ANIMATION_FORMAT } from '../src/lib/exerciseAnimationManifest.js';
import { EXERCISE_ANIMATION_DIR, exerciseAnimationFile, exerciseAnimationUrl } from '../src/lib/exerciseAnimations.js';

const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const catalog = JSON.parse(read('data/exercise-catalog/rebuilt-legs-from-sheet.json')).exercises;
const asRow = exercise => ({ canonical_key:'rebuild_legs_' + exercise.source_row, variation_axes:exercise.variation_axes });

// --- the manifest is the sheet: every exercise, every axis, every option, in the same order ---
assert.equal(Object.keys(EXERCISE_ANIMATIONS).length, catalog.length, 'every exercise of the legs sheet has animations');
for (const exercise of catalog) {
  const axes = (exercise.variation_axes || []).map(axis => [axis.label, axis.options.map(option => option.label)]);
  assert.deepEqual(EXERCISE_ANIMATIONS[exercise.source_row], axes, 'the manifest follows the sheet for row ' + exercise.source_row);
}

// --- one file for every combination of the options, in both themes ---
const dir = path.join('public', EXERCISE_ANIMATION_DIR);
const combinations = axes => axes.reduce((all, [, options]) => all.flatMap(head => options.map((_, index) => [...head, index])), [[]]);
const expected = new Set();
for (const [row, axes] of Object.entries(EXERCISE_ANIMATIONS)) {
  for (const indexes of combinations(axes)) {
    for (const theme of ['light', 'dark']) expected.add([row, ...indexes, theme].join('-') + '.' + EXERCISE_ANIMATION_FORMAT);
  }
}
assert.equal(expected.size, 812, '406 variations in two themes');
const header = EXERCISE_ANIMATION_FORMAT === 'gif' ? content => content.toString('ascii', 0, 6) === 'GIF89a'
  : content => content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP';
for (const name of expected) {
  const file = path.join(dir, name);
  assert.ok(fs.existsSync(file), 'Missing animation: ' + file);
  const content = fs.readFileSync(file);
  assert.ok(content.length > 5000, 'Animation suspiciously small: ' + file);            // a hold is one still of 8 KB
  assert.ok(header(content), 'Not a ' + EXERCISE_ANIMATION_FORMAT + ' file: ' + file);
}
const extra = fs.readdirSync(dir).filter(name => !expected.has(name));
assert.deepEqual(extra, [], 'no files of variations that no longer exist');

// --- the file of a chosen variation ---
const squat = asRow(catalog.find(exercise => exercise.source_row === 2));      // «Постановка ног» x «Пятки»
assert.equal(exerciseAnimationFile(squat, ['шире плеч', 'на полу'], 'light'), '2-0-0-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(exerciseAnimationFile(squat, ['на ширине плеч', 'на возвышении'], 'dark'), '2-1-1-dark.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(exerciseAnimationFile(squat, undefined, 'dark'), '2-0-0-dark.' + EXERCISE_ANIMATION_FORMAT, 'no choice yet: the first options');
assert.equal(exerciseAnimationFile(squat, ['на ширине плеч', 'на возвышении'], 'system'), '2-1-1-light.' + EXERCISE_ANIMATION_FORMAT,
  'only the resolved theme of <html data-theme> names a file');
const plain = asRow(catalog.find(exercise => !(exercise.variation_axes || []).length));
assert.equal(exerciseAnimationFile(plain, [], 'light'), plain.canonical_key.split('_').at(-1) + '-light.' + EXERCISE_ANIMATION_FORMAT);
// axes are matched by their labels: another order in the database row still finds the same file
const swapped = { ...squat, variation_axes:[...squat.variation_axes].reverse() };
assert.equal(exerciseAnimationFile(swapped, ['на возвышении', 'на ширине плеч'], 'light'), '2-1-1-light.' + EXERCISE_ANIMATION_FORMAT);
// an option the animations do not know shows no animation rather than a wrong one
const grown = { ...squat, variation_axes:[{ label:'Постановка ног', options:['очень широко', 'шире плеч'] }, squat.variation_axes[1]] };
assert.equal(exerciseAnimationFile(grown, ['очень широко', 'на полу'], 'light'), null);
assert.equal(exerciseAnimationFile({ canonical_key:'bench_press', variation_axes:[] }, [], 'light'), null, 'other exercises have none');
assert.equal(exerciseAnimationFile({ variation_axes:[] }, [], 'light'), null);
assert.equal(exerciseAnimationUrl(squat, ['шире плеч', 'на полу'], 'dark', '/gym-app/'),
  '/gym-app/assets/exercise-animations/2-0-0-dark.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(exerciseAnimationUrl({ canonical_key:'bench_press' }, [], 'dark', '/gym-app/'), null);

// --- the exercise screen: an uploaded video first, then the animation of the chosen variation and theme ---
const screen = read('src/components/ExerciseDetailsContent.jsx');
assert.match(screen, /const theme = useAppTheme\(\);/);
assert.match(screen, /const animation = variation\.video \? null : exerciseAnimationUrl\(exercise, variation\.selection, theme\);/);
assert.match(screen, /const video = variation\.video \|\| animation;/);
assert.match(screen, /<img key=\{video\} src=\{video\} className=\{animation \? 'is-generated' : undefined\}/);
const hook = read('src/lib/useAppTheme.js');
assert.match(hook, /document\.documentElement\.getAttribute\('data-theme'\) === 'dark' \? 'dark' : 'light'/);
assert.match(hook, /attributeFilter:\['data-theme'\]/, 'the picture follows a change of the theme while the screen is open');
const css = read('src/training-exercise-browser.css').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(css, /\.training-exercise-detail-video img\.is-generated \{ aspect-ratio: 4 \/ 3; \}/);
assert.match(css, /\.training-exercise-detail-video \{[^}]*background: var\(--surface\)/, 'the animation is drawn on the card colour');

// --- the colours of the generator are the card colours of the app ---
const generator = read('scripts/exercise-gifs/render3d.py');
assert.match(generator, /'dark': \{\s*'stage': \(27, 28, 25\)/, 'dark stage is --surface #1b1c19');
assert.match(generator, /'light': \{\s*'stage': \(255, 255, 255\)/, 'light stage is --surface #ffffff');
assert.match(read('scripts/exercise-gifs/blender/compose.py'), /STAGE = \{'light': \(255, 255, 255\), 'dark': \(27, 28, 25\)\}/,
  'the files of the app are composed on the same two colours');
assert.match(read('src/styles.css'), /--surface:\s*#ffffff/i);
assert.match(read('src/settings-screen.css'), /--surface:\s*#1b1c19/i);

assert.match(read('docs/design-system.md'), /## Technique animations of the legs exercises — December 2026 \(#116\)/);
console.log('All ' + expected.size + ' exercise animations exist, and the exercise screen shows the one of the chosen variation and theme.');
