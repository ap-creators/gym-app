// The program builder on the dark theme: no white bar, no white sets table, no light plates with light text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/create-program-dark.css').replace(/\/\*[\s\S]*?\*\//g, '');
const main = read('src/main.jsx');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(',').map((selector) => selector.trim()), body }));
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
assert.match(read('src/create-program.css'), /\.create-program-footer \{[^}]*background: rgba\(243, 243, 240, 0\.96\)/);
assert.match(read('src/create-program-step2-fixes.css'), /\.program-workout-sets \{[^}]*background: #fafaf8/);

assert.ok(main.includes("import './create-program-dark.css';"));
assert.ok(main.indexOf("import './create-program-dark.css';") > main.indexOf("import './training-program-polish.css';"), 'After the global layers');
assert.match(read('package.json'), /node tests\/create-program-dark\.mjs/, 'The check is registered in package.json.');

console.log('Program builder dark theme passed: bar, buttons, sets table and plates.');
