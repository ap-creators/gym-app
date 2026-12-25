import assert from 'node:assert/strict';
import fs from 'node:fs';

// On the dark theme the bottom action bar of the program detail was a white strip, and
// «Редактировать программу» / «Начать программу» / «Присоединиться к программе» were unreadable:
// the bar is a hard-coded white, the filled buttons write #fff on --ink, and the secondary
// button sits on --accent-soft, which the dark theme does not redefine.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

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
const sheets = [...read('src/styles/index.js').matchAll(/^import '\.\/([a-z-]+)\.css';$/gm)].map((match) => match[1]);
const program = read('src/styles/program.css');
// What the dark theme says about the bar and its buttons, in every sheet of the app.
const barClasses = /\.program-detail-(?:footer|start-button|edit-button)\b/;
const darkBar = (sheet) => rulesOf(read(`src/styles/${sheet}.css`), /data-theme='dark'/).filter((rule) => barClasses.test(rule.split('{')[0]));
const css = darkBar('program').join('\n\n');
const base = ['base', 'training', 'program'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const main = read('src/main.jsx');
const owned = read('src/components/ProgramDetailScreen.jsx');
const catalog = read('src/components/CatalogProgramsPanel.jsx');
const settings = ['base', 'home', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const pkg = read('package.json');

// --- Why the override is needed: the base rules are literal, and the dark theme keeps --accent-soft. ---
assert.match(base, /\.program-detail-footer \{[^}]*background: rgba\(255, 255, 255, 0\.96\);/);
assert.match(base, /\.program-detail-start-button \{\s*background: var\(--ink\);\s*color: #fff;/);
assert.match(base, /\.program-detail-edit-button \{\s*background: var\(--accent-soft\);/);
const darkTokens = settings.match(/html\[data-theme='dark'\],html\[data-theme='dark'\] body\{[^}]*\}/)?.[0] ?? '';
assert.match(darkTokens, /--surface:/);
assert.doesNotMatch(darkTokens, /--accent-soft:/, 'If the dark theme starts defining --accent-soft, revisit the secondary button.');

// --- Only the dark theme is touched: the light theme cannot change. ---
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
assert.equal(darkBar('program').length, 3, 'The dark bar has its three rules.');
for (const sheet of sheets.filter((name) => name !== 'program')) {
  assert.deepEqual(darkBar(sheet), [], `${sheet}: the dark bar is styled in program.css only`);
}
const selectors = rules.split('}').map((rule) => rule.split('{')[0].trim()).filter(Boolean)
  .flatMap((group) => group.split(',').map((selector) => selector.trim()));
assert.ok(selectors.length >= 4);
for (const selector of selectors) {
  assert.ok(selector.startsWith("html[data-theme='dark'] "), `Dark-only selector expected: ${selector}`);
}
assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'Colours come from theme tokens.');
assert.doesNotMatch(rules, /!important/);

// --- The bar and its buttons on the dark theme. ---
assert.match(rules, /html\[data-theme='dark'\] \.program-detail-footer \{\s*background: color-mix\(in srgb, var\(--surface\) 96%, transparent\);/,
  'The bar takes the dark surface and keeps its 96% see-through blur.');
assert.match(rules, /html\[data-theme='dark'\] \.program-detail-start-button,\s*html\[data-theme='dark'\] \.program-detail-footer:not\(\.two-actions\) \.program-detail-edit-button \{\s*color: var\(--surface\);/,
  'A filled button writes the dark surface colour on the light --ink plate.');
assert.match(rules, /html\[data-theme='dark'\] \.program-detail-footer\.two-actions \.program-detail-edit-button \{\s*background: color-mix\(in srgb, var\(--ink\) 14%, var\(--surface\)\);\s*color: var\(--ink\);/,
  'The secondary button is a dimmed --ink plate with light text.');

// --- The stylesheet is loaded after the global layers, and both screens still use the bar. ---
assert.ok(main.includes("import './styles/index.js';") && sheets.includes('program'));
const lastLightBarRule = Math.max(...rulesOf(program, barClasses).filter((rule) => !rule.includes("data-theme='dark'")).map((rule) => program.lastIndexOf(rule)));
assert.ok(lastLightBarRule > 0);
for (const rule of darkBar('program')) {
  assert.ok(program.indexOf(rule) > lastLightBarRule, 'The dark rules come after every rule of the bar they override.');
}
assert.match(owned, /<footer className=\{`program-detail-footer\$\{canStart && canEditProgram \? ' two-actions' : ''\}`\}>/);
assert.match(owned, /<button className="program-detail-start-button"/);
assert.match(owned, /<button className="program-detail-edit-button"/);
assert.match(catalog, /<footer className="program-detail-footer catalog-unified-footer"><button className="program-detail-start-button"/);

assert.match(pkg, /node tests\/program-footer-dark\.mjs/, 'The check is registered in package.json.');
console.log('Program detail bottom bar on the dark theme verified.');
