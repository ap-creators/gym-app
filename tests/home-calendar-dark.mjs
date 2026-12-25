import assert from 'node:assert/strict';
import fs from 'node:fs';

// The home calendar was drawn with light-theme literals: on the dark theme the month arrows
// vanished on light plates, the shown month was dimmer than the other months, and the workout
// dots, the today ring and the selected circle were black on the black card.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const css = read('src/styles/home.css');
const main = read('src/main.jsx');

// The dark calendar is a part of the home sheet (issue #210): its rules are those that name the dark calendar card.
const DARK_CALENDAR = "html[data-theme='dark'] .calendar-card ";
const plainCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...plainCss.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .map(([, selectors, body]) => ({ selectors: selectors.split(',').map((s) => s.trim()), body }))
  .filter(({ selectors }) => selectors.some((selector) => selector.startsWith(DARK_CALENDAR)));
assert.ok(rules.length >= 7, 'home.css holds the dark calendar rules.');

// Only the dark theme is touched, so the light calendar stays as it was.
for (const { selectors } of rules) {
  for (const selector of selectors) {
    assert.match(selector, /^html\[data-theme='dark'\] \.calendar-card /, `${selector}: dark-theme calendar rules only.`);
  }
}

// Colours come only from the tokens the dark theme redefines.
const darkTokens = new Set(['--bg', '--surface', '--surface-2', '--ink', '--muted', '--line']);
for (const { selectors, body } of rules) {
  assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, `${selectors[0]}: no literal colours.`);
  for (const [, token] of body.matchAll(/var\((--[\w-]+)/g)) {
    assert.ok(darkTokens.has(token), `${selectors[0]} uses ${token}, which the dark theme does not redefine.`);
  }
}

const bodyOf = (selector) => {
  const rule = rules.find(({ selectors }) => selectors.includes(`html[data-theme='dark'] .calendar-card ${selector}`));
  assert.ok(rule, `A dark rule covers ${selector}.`);
  return rule.body;
};
assert.match(bodyOf('.month-row button'), /background: var\(--surface-2\);[\s\S]*color: var\(--ink\);/, 'Month arrows: --ink on --surface-2.');
assert.match(bodyOf('.day'), /color: color-mix\(in srgb, var\(--ink\) 84%, var\(--surface\)\);/, 'Days of the shown month: #3d3d3a-like contrast.');
assert.match(bodyOf('.day.out'), /color: color-mix\(in srgb, var\(--ink\) 30%, var\(--surface\)\);/, 'Other months stay dimmer than the shown one.');
assert.match(bodyOf('.day.workout::after'), /background: var\(--ink\);/, 'Workout dots are visible.');
assert.match(bodyOf('.day.selected::after'), /background: var\(--ink\);/);
assert.match(bodyOf('.day.today:not(.selected) span'), /border-color: var\(--ink\);[\s\S]*color: var\(--ink\);/, 'The today ring is visible.');
assert.match(bodyOf('.day.selected span'), /background: var\(--ink\);[\s\S]*color: var\(--surface\);/, 'The selected day inverts.');
assert.match(bodyOf('button.day:focus-visible span'), /outline-color: var\(--ink\);/);

// The light literals it overrides are still where the light theme reads them.
const styles = ['design-system', 'base', 'app', 'home', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
assert.match(styles, /\.day \{[^}]*color: #3d3d3a;/);
assert.match(styles, /\.day\.out \{\s*color: #b9b9b4;/);
assert.match(styles, /\.month-row button \{[^}]*background: var\(--accent-soft\);/);
// The workout dot is visible BELOW the selected-day circle, not overlapping its fill.
// In a 39px date cell the centered 31px circle ends at 35px; a 4px dot at
// bottom:-2px starts at 37px, leaving a 2px clear gap.
assert.match(styles, /\.day \{[^}]*height: 39px;/);
assert.match(styles, /\.day\.selected span \{[^}]*height: 31px;/);
assert.match(styles, /\.day\.workout::after \{[^}]*bottom: -2px;/);
assert.match(styles, /\.day\.selected::after \{[^}]*bottom: -2px;/);

// Imported after every global layer that styles the calendar.
assert.match(main, /import '\.\/styles\/index\.js';/, 'main.jsx imports the list of the sheets.');
const imports = [...read('src/styles/index.js').matchAll(/^import '\.\/([^']+\.css)';$/gm)].map((match) => match[1]);
assert.ok(imports.includes('home.css'), 'The list of the sheets has home.css.');
for (const layer of ['design-system.css', 'base.css']) {
  assert.ok(imports.indexOf(layer) < imports.indexOf('home.css'), `home.css comes after ${layer}.`);
}
// Inside the sheet every rule of the calendar stands above its dark rule.
const firstDark = plainCss.indexOf(DARK_CALENDAR);
for (const light of ['.month-row button {', '.day {', '.day.out {', '.day.workout::after {', '.day.selected::after {', '.day.selected span {']) {
  const last = plainCss.lastIndexOf(`\n${light}`);
  assert.ok(last >= 0 && last < firstDark, `The dark calendar rules come after «${light}».`);
}

console.log('Home calendar dark theme contracts passed.');
