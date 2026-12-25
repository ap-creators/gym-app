import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(path, 'utf8');
// The standards were the last of the legacy sheets. In the sheet of a screen (#210) each of their
// rules is the last rule with its selector, so it still has the last word over the legacy ones.
const standardSelectors = [
  '.exercise-catalog-content .training-tabs button',
  '.exercise-catalog-content .training-empty-programs > strong',
  '.exercise-catalog-content .training-empty-programs > span',
  '.exercise-catalog-content .program-list-card-heading > strong',
  '.exercise-catalog-content .program-list-unified-card .catalog-program-tag',
  '.exercise-catalog-content .catalog-filter-group > span',
  '.exercise-catalog-content .catalog-filter-pills button',
  '.exercise-catalog-content .catalog-filters-reset',
  '.exercise-catalog-content .catalog-empty > span',
];
const standards = standardSelectors.map((selector) => {
  const last = ['exercises', 'training'].map((sheet) => read(`src/styles/${sheet}.css`).replace(/\r\n/g, '\n')).flatMap((css) => {
    const start = css.lastIndexOf('\n' + selector + ' {');
    return start === -1 ? [] : [css.slice(start + 1, css.indexOf('}', start) + 1)];
  });
  assert.equal(last.length, 1, 'One sheet has the rules of ' + selector);
  return last[0];
}).join('\n');
const tokens = ['design-system', 'base', 'app', 'auth', 'exercises', 'home', 'training', 'program', 'create-program', 'workout', 'statistics', 'nutrition', 'sportpit', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const doc = read('docs/design-system.md');
const agentRules = read('AGENTS.md');
const entry = read('src/main.jsx');
const navStyles = ['app', 'exercises', 'training', 'program', 'workout', 'nutrition', 'sportpit'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const ui = read('src/components/ExercisesScreen.jsx');
const catalog = read('src/components/CatalogProgramsPanel.jsx');

// Since December 2026 the whole app uses four sizes; 10px is left to the bottom navigation
// (tests/app-type-and-control-sizes.mjs). The old tier names stay as aliases.
const sizes = { xl: 20, l: 20, m: 16, s: 14, xs: 12, xxs: 12 };
for (const [tier, size] of Object.entries(sizes)) {
  assert.match(tokens, new RegExp('--gym-type-' + tier + ':'), 'Missing canonical size token ' + tier);
  assert.match(agentRules, new RegExp('\\*\\*' + size + 'px\\*\\*'), 'AGENTS.md missing ' + size + 'px');
  assert.match(doc, new RegExp('\\*\\*' + size + 'px\\*\\*'), 'Design docs missing ' + size + 'px');
}
assert.match(tokens, /--gym-type-xl:20px/);
assert.match(tokens, /--gym-type-l:var\(--text-h2\)/);
assert.match(tokens, /--gym-type-m:var\(--text-h3\)/);
assert.match(tokens, /--gym-type-s:var\(--text-body\)/);
assert.match(tokens, /--gym-type-xs:var\(--text-caption\)/);
assert.match(tokens, /--gym-type-xxs:var\(--text-micro\)/);
assert.match(tokens, /--text-micro:12px/);
assert.match(agentRules, /Read this file before changing UI/);
assert.match(agentRules, /Training → Recommendations & Catalog/);
assert.match(agentRules, /Upper navigation labels[^\n]*\*\*12px\*\*/);
assert.match(doc, /Top navigation labels[^\n]*\*\*12px\*\*/);

const sheetList = read('src/styles/index.js');
assert.ok(entry.includes("import './styles/index.js';"), 'Training standards must be imported');
for (const sheet of ['exercises', 'training']) assert.ok(sheetList.includes("import './" + sheet + ".css';"), 'Training standards must be imported');
for (const selector of standardSelectors) {
  // «Typography rules must load after legacy catalog styles» and «must be last»: the last rule with the selector is the standard.
  assert.match(standards.slice(standards.indexOf(selector + ' {')), /^[^}]*font-size: var\(--gym-type-(?:m|s|xs|xxs)\)/, 'Typography rules must be last: ' + selector);
}

function rule(selector) {
  const start = standards.indexOf(selector + ' {');
  assert.notEqual(start, -1, 'Missing scoped rule: ' + selector);
  const end = standards.indexOf('}', start);
  assert.ok(end > start);
  return standards.slice(start, end + 1);
}
function font(selector, tier) {
  assert.match(rule(selector), new RegExp('font-size: var\\(--gym-type-' + tier + '\\)(?: !important)?;'));
}
font('.exercise-catalog-content .training-tabs button', 'xxs');
font('.exercise-catalog-content .training-empty-programs > strong', 'm');
font('.exercise-catalog-content .training-empty-programs > span', 'xs');
font('.exercise-catalog-content .program-list-card-heading > strong', 's');
font('.exercise-catalog-content .program-list-unified-card .catalog-program-tag', 'xxs');
font('.exercise-catalog-content .catalog-filter-group > span', 's');
font('.exercise-catalog-content .catalog-filter-pills button', 'xs');
font('.exercise-catalog-content .catalog-filters-reset', 'xs');
font('.exercise-catalog-content .catalog-empty > span', 'xxs');

for (const selector of [
  '.exercise-catalog-content .catalog-filter-group > span',
  '.exercise-catalog-content .catalog-filter-pills button',
  '.exercise-catalog-content .catalog-filters-reset'
]) {
  assert.match(rule(selector), /text-transform: none(?: !important)?;/, 'No caps in filters: ' + selector);
}
assert.match(rule('.exercise-catalog-content .catalog-filter-group > span'), /letter-spacing: normal(?: !important)?;/);

for (const match of standards.matchAll(/font-size:\s*([^;]+);/g)) {
  assert.match(match[1], /^var\(--gym-type-(?:xl|l|m|s|xs|xxs)\)(?: !important)?$/, 'New scoped rules may only use canonical type tokens');
}
assert.match(ui, /className="training-tabs"/);
assert.match(ui, /className="training-empty-programs"/);
assert.match(catalog, /className="catalog-filters"/);
assert.match(catalog, /className="catalog-empty"/);

const highlightStart = navStyles.indexOf('.app-bottom-nav .app-nav-item.active::before {');
assert.ok(highlightStart !== -1, 'Missing shared active navigation glow');
const highlight = navStyles.slice(highlightStart, navStyles.indexOf('}', highlightStart));
assert.match(highlight, /inset: 6px 4px;/, 'Navigation glow must be inset');
assert.match(highlight, /radial-gradient\(ellipse 62% 60% at center/);
assert.match(highlight, /color-mix\(in srgb, var\(--accent-soft\) 30%, transparent\) 76%/);
assert.match(highlight, /color-mix\(in srgb, var\(--accent-soft\) 8%, transparent\) 90%/);
assert.match(highlight, /transparent 100%/);
assert.doesNotMatch(highlight, /background:\s*var\(--accent-soft\)/);

console.log('Canonical GYM typography and Training/Catalog/Nav design contracts verified.');
