// Issue #210: the styles are one sheet per screen, in one list. Before it there were 100 sheets, many of
// them patches over patches (`*-fixes`, `*-polish`, `*-v2`, `*-dark`), imported from 50 scripts and by
// 28 lines of main.jsx, and their order in the built file decided which rule won.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const under = (dir, found = []) => {
  for (const name of readdirSync(path.join(root, dir))) {
    const file = `${dir}/${name}`;
    if (statSync(path.join(root, file)).isDirectory()) under(file, found); else found.push(file);
  }
  return found;
};

// ---- The sheets and their order: the tokens, what the screens share, a sheet per screen, and the two
// standards that have the last word.
const SHEETS = ['design-system', 'base', 'app', 'auth', 'exercises', 'home', 'training', 'program', 'create-program', 'workout', 'statistics', 'nutrition', 'sportpit', 'menu', 'type-scale', 'control-sizes'];
const listed = [...read('src/styles/index.js').matchAll(/^import '\.\/([^']+)\.css';$/gm)].map((match) => match[1]);
assert.deepEqual(listed, SHEETS, 'src/styles/index.js lists the sheets in the order of the cascade');
assert.deepEqual(readdirSync(path.join(root, 'src/styles')).filter((name) => name.endsWith('.css')).map((name) => name.slice(0, -4)).sort(), [...SHEETS].sort(), 'Every sheet of src/styles is in the list, and nothing else lies there');

// ---- One list, imported once by the app and by each stand. No script brings a sheet of its own: such a
// sheet would take its place in the built file by the order of the scripts, not by this list.
const scripts = [...under('src'), ...under('tests/ui')].filter((file) => /\.(jsx?|mjs)$/.test(file));
for (const file of scripts) {
  const css = [...read(file).matchAll(/import\s+(?:[^'"]*?from\s+)?['"]([^'"]+\.css)['"]/g)].map((match) => match[1]);
  if (file === 'src/styles/index.js') continue;
  assert.deepEqual(css, [], `${file} imports ${css.join(', ')}: add the rules to the sheet of their screen in src/styles`);
}
assert.deepEqual(under('src').filter((file) => file.endsWith('.css') && !file.startsWith('src/styles/')), [], 'Every sheet lies in src/styles');
assert.equal(read('src/main.jsx').match(/import '\.\/styles\/index\.js';/g)?.length, 1, 'main.jsx imports the list once');
for (const stand of ['tests/ui/main.jsx', 'tests/ui/workout-main.jsx']) assert.match(read(stand), /import '\.\.\/\.\.\/src\/styles\/index\.js';/, `${stand} draws with the sheets of the app, in their order`);

// ---- No patch sheets, and no sheet of the dark theme: a dark rule stands beside the light one it changes.
for (const name of SHEETS) assert.doesNotMatch(name, /fix|polish|dark|refine|adjust|audit|refresh|-v\d/, `${name}.css is named after a patch, not after a screen`);

// ---- The colours of the two themes are tokens of design-system.css and of nothing else.
const sheets = Object.fromEntries(SHEETS.map((name) => [name, read(`src/styles/${name}.css`).replace(/\/\*[\s\S]*?\*\//g, '')]));
for (const name of SHEETS.filter((sheet) => sheet !== 'design-system')) {
  for (const [, selector, body] of sheets[name].matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!/^\s*(:root|html(\[data-theme=['"]?(dark|light)['"]?\])?)\s*$/.test(selector)) continue;
    assert.doesNotMatch(body, /(^|;)\s*--(bg|surface|ink|muted|line|accent|danger|success)[\w-]*\s*:/, `${name}.css sets a colour token: the tokens of both themes are in design-system.css`);
  }
}

// ---- `!important` stays only where it decides something. The number may go down, never up: a new rule
// is written in the sheet of its screen, after the rules it changes, and wins by its place.
const IMPORTANT_BUDGET = 723; // 1376 before #210
const important = SHEETS.reduce((sum, name) => sum + (sheets[name].match(/!\s*important/g)?.length ?? 0), 0);
assert.ok(important <= IMPORTANT_BUDGET, `${important} declarations carry !important, ${IMPORTANT_BUDGET} are allowed: do not add one, place the rule after the one it changes`);
assert.ok(important >= IMPORTANT_BUDGET - 40, `${important} declarations carry !important: lower IMPORTANT_BUDGET in this test to keep what was won`);

console.log(`style sheets: ok (${SHEETS.length} sheets in one list, ${important} declarations with !important)`);
