import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// One type scale and two heights of controls for the whole app, chosen by the owner (December 2026).
// Before it the styles held over twenty font sizes, from 6.5 to 32, and icons of eight sizes.
const tokens = ['design-system', 'base', 'app', 'auth', 'exercises', 'home', 'training', 'program', 'create-program', 'workout', 'statistics', 'nutrition', 'sportpit', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const value = (name) => tokens.match(new RegExp(`${name}:(\\d+)px`))?.[1];
assert.deepEqual(['--text-h1', '--text-h3', '--text-body', '--text-caption', '--text-micro'].map(value), ['20', '16', '14', '12', '12']);
assert.deepEqual(['--control-button', '--control-small'].map(value), ['38', '32']);

// --- Every stylesheet: only 20, 16, 14 and 12; 10 for the five labels of the bottom navigation.
for (const file of readdirSync('src/styles').filter((name) => name.endsWith('.css'))) {
  const css = read(`src/styles/${file}`).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const where = `${file}: ${selector.trim().slice(0, 90)}`;
    for (const [, size] of body.matchAll(/font-size:\s*([\d.]+)px/g)) {
      if (size === '10') assert.match(selector, /bottom-nav|nav-label|nav-item/, `${where}: 10px belongs to the bottom navigation`);
      else assert.ok(['12', '14', '16', '20'].includes(size), `${where}: ${size}px is outside the scale`);
    }
    for (const [, weight] of body.matchAll(/font-weight:\s*(\d+)/g)) assert.ok(Number(weight) <= 700, `${where}: weight ${weight}`);
    assert.doesNotMatch(body, /text-transform:\s*uppercase/, `${where}: no forced capitals`);
    assert.doesNotMatch(body, /text-align:\s*justify/, `${where}: no justified text`);
  }
}

// --- The last word belongs to the two layers: they close the one list of the sheets, which the app
// and the stands import.
const order = [...read('src/styles/index.js').matchAll(/import '([^']+\.css)';/g)].map((match) => match[1].split('/').pop());
assert.deepEqual(order.slice(-2), ['type-scale.css', 'control-sizes.css']);
assert.match(read('src/main.jsx'), /import '\.\/styles\/index\.js';/);
for (const path of ['tests/ui/main.jsx', 'tests/ui/workout-main.jsx']) assert.match(read(path), /import '\.\.\/\.\.\/src\/styles\/index\.js';/, path);

const controls = read('src/styles/control-sizes.css').replace(/\/\*[\s\S]*?\*\//g, '');
for (const [, size] of controls.matchAll(/(?:^|[\s;])(?:min-|max-)?height:\s*([^;!]+)/g)) {
  assert.match(size.trim(), /^(var\(--control-(button|small)\)|auto|0|30px|18px)$/, `height ${size} in control-sizes.css`);
}
const block = (name) => [...controls.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => new RegExp(`\\${name}(?![\\w-])`).test(selector)).map(([, , body]) => body).join('\n');
for (const button of ['.create-program-next', '.nutrition-calc-button', '.workout-add-exercise', '.training-create-compact', '.rest-timer-start']) assert.match(block(button), /var\(--control-button\)/, button);
for (const icon of ['.icon-btn', '.profile-btn', '.catalog-tool-button', '.exercise-card-more', '.catalog-card-favorite', '.home-edit-day']) assert.match(block(icon), /width: var\(--control-small\)/, icon);
for (const field of ['.exercise-card-note', '.sportpit-search', '.exercise-library-search']) assert.match(block(field), /height: var\(--control-small\)/, field);
assert.match(controls, /input:not\(\[type='checkbox'\][^{]*\{[^}]*height: var\(--control-small\) !important;/, 'every field, those of new forms too');
// A lone 32px icon still gets a 44px area for the finger.
assert.match(controls, /\.workout-modal-head > button\)::after \{\s*content: '';\s*position: absolute;\s*inset: -6px;/);

console.log('One type scale and two control heights across the app.');
