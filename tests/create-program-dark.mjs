// The program builder on the dark theme: no white bar, no white sets table, no light plates with light text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sheets = Object.fromEntries(['exercises', 'create-program'].map((sheet) => [sheet, read(`src/styles/${sheet}.css`).replace(/\/\*[\s\S]*?\*\//g, '')]));
const DARK_BUILDER = "html[data-theme='dark'] .create-program-phone ";
// The dark theme of the builder is a part of two sheets (issue #210): its rules are those that name the dark builder.
const darkRules = Object.values(sheets).flatMap((sheet) => [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]).filter(([, selectors]) => selectors.includes(DARK_BUILDER));
const css = darkRules.map(([rule]) => rule).join('\n');
const rules = darkRules.map(([, selectors, body]) => ({ selectors: selectors.split(',').map((selector) => selector.trim()), body }));
const bodyOf = (selector) => rules.find((rule) => rule.selectors.includes(`html[data-theme='dark'] .create-program-phone ${selector}`))?.body ?? '';

assert.ok(rules.length >= 5);
for (const rule of rules) for (const selector of rule.selectors) {
  assert.ok(selector.startsWith("html[data-theme='dark'] .create-program-phone "), `Only the dark theme of the builder is overridden: ${selector}`);
}
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'No literal colours');

// The bar is --surface and its button is readable, enabled and disabled.
assert.match(bodyOf('.create-program-footer'), /background:\s*color-mix\(in srgb, var\(--surface\) 96%, transparent\)/);
assert.match(bodyOf('.create-program-next'), /color:\s*var\(--surface\)/);
assert.match(bodyOf('.create-program-next:disabled'), /background:\s*color-mix\(in srgb, var\(--ink\) 14%, var\(--surface\)\);\s*color:\s*var\(--muted\)/);
// The sets table is no white block; the plates that sat on --accent-soft are dimmed --ink.
assert.match(bodyOf('.program-workout-sets'), /background:\s*color-mix\(in srgb, var\(--ink\) 5%, var\(--surface\)\)/);
for (const plate of ['.program-workout-exercise-number', '.program-workout-number', '.program-workout-open', '.program-cover-icon', '.program-step2-summary-meta span', '.exercise-library-row-info', '.exercise-library-section-title small']) {
  assert.match(bodyOf(plate), /background:\s*color-mix\(in srgb, var\(--ink\) 14%, var\(--surface\)\)/, `${plate} is a dimmed plate`);
}
for (const filled of ['.program-workout-add-exercise > span', '.exercise-library-create-icon']) assert.match(bodyOf(filled), /color:\s*var\(--surface\)/, `${filled} writes --surface on --ink`);
// What it overrides is still there in the light theme.
assert.match(['base', 'create-program'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /\.create-program-footer \{[^}]*background: rgba\(243, 243, 240, 0\.96\)/);
assert.match(read('src/styles/create-program.css'), /\.program-workout-sets \{[^}]*background: #fafaf8/);

// After the layers it overrides: each dark rule stands below the light rule of the same element in its sheet.
for (const [sheet, light, dark] of [
  ['create-program', '\n.create-program-footer {', `${DARK_BUILDER}.create-program-footer {`],
  ['create-program', '\n.program-workout-sets {', `${DARK_BUILDER}.program-workout-sets {`],
  ['create-program', '.program-workout-add-exercise > span', `${DARK_BUILDER}.program-workout-add-exercise > span {`],
  ['exercises', '.exercise-library-row-info', `${DARK_BUILDER}.exercise-library-row-info`],
  ['exercises', '.exercise-library-create-icon', `${DARK_BUILDER}.exercise-library-create-icon {`],
]) {
  assert.ok(sheets[sheet].includes(light) && sheets[sheet].includes(dark), `${dark} is in ${sheet}.css`);
  assert.ok(sheets[sheet].lastIndexOf(dark) > sheets[sheet].indexOf(light), `After the global layers: ${dark}`);
}
assert.match(read('package.json'), /node tests\/create-program-dark\.mjs/, 'The check is registered in package.json.');

console.log('Program builder dark theme passed: bar, buttons, sets table and plates.');
