// Issue #213, the owner's rule: after a change the tester walks only what the change concerns,
// not every scenario. This check keeps the choice honest: the map knows every scenario as it is
// written now, and known changes pick the scenarios a person would expect.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenarios as screens } from './smoke/scenarios.mjs';
import { journeys } from './smoke/journeys.mjs';
import { changedSelectors, concerns, helperSources, importers, markOf, onlyScripts, readMap, relevant, rulesOf, selectorsOf } from './smoke/relevance.mjs';

const root = process.cwd();
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const scenarios = [...screens, ...journeys];
const map = readMap(root);
const names = (chosen) => [...chosen.keys()];
const pick = (changed, linesOf) => relevant({ root, scenarios, map, changed, linesOf });

// ---- The map is of the scenarios as they are written now: `node tests/smoke/run.mjs --map` after a change of them.
const sources = helperSources(root);
assert.deepEqual(Object.keys(map).sort(), scenarios.map((scenario) => scenario.name).sort(), 'the map has every scenario and no other: run «node tests/smoke/run.mjs --map»');
for (const scenario of scenarios) {
  const entry = map[scenario.name];
  assert.equal(entry.mark, markOf(scenario, sources), `${scenario.name}: changed since the map was written — run «node tests/smoke/run.mjs --map»`);
  assert.ok(entry.files.length >= 5 && entry.files.every((file) => /^src\/.+\.jsx?$/.test(file)), `${scenario.name}: the files of the app it ran`);
  assert.ok(entry.classes.length >= 20, `${scenario.name}: the classes of its screens`);
}
for (const journey of journeys) assert.ok(map[journey.name].server.includes('profiles'), `${journey.name}: what it reached on the server`);

// ---- What does not concern a screen picks nothing.
assert.deepEqual(names(pick(['docs/user-journeys.md', 'README.md', 'AGENTS.md', 'tests/error-reports.mjs', 'supabase/functions/error-reports-digest/index.ts', 'public/assets/app-icon.svg'])), []);

// ---- A screen picks who walks it.
const constructor = names(pick(['src/components/CreateProgramCycleScheduleScreen.jsx']));
assert.ok(constructor.some((name) => name.startsWith('Путь П12')), 'the last step of the constructor is on the path of creating a program');
// Journeys of many sections build a program there (a statistics path needs a workout too); no
// scenario of a stand with a stub does, and a path that never builds a program is not picked.
assert.ok(constructor.length < journeys.length && constructor.every((name) => name.startsWith('Путь ')) && !constructor.some((name) => /^Путь (Ш|Н8|А1:|М1,)/.test(name)), constructor.join(' | '));
// «Спортпит»: its two scenarios of the stand and the journeys that open the section, nobody else.
const sportpit = names(pick(['src/components/SportPitScreen.jsx']));
assert.deepEqual(sportpit.filter((name) => !name.startsWith('Путь ')), ['Приложение: пять вкладок нижнего меню', 'Приложение: спортпит: поиск']);
assert.ok(sportpit.some((name) => name.startsWith('Путь Ш1')) && sportpit.length <= 6 && !sportpit.some((name) => /^Путь (Т|П|А)\d/.test(name)), sportpit.join(' | '));
// A file in which nothing runs on a stand concerns those who import it: the sounds of the rest timer → the workouts.
const sounds = names(pick(['src/lib/restTimerSounds.js']));
assert.ok(sounds.includes('Тренировка: от старта до результата') && !sounds.some((name) => name.startsWith('Приложение:')), sounds.join(' | '));
assert.ok(importers(root).get('src/lib/restTimerSounds.js')?.size >= 1);

// ---- A rule of the database picks the journeys that reach it.
const order = names(pick(['supabase/migrations/20261109161041_reorder_performed_sets.sql']));
assert.ok(order.length >= 1 && order.every((name) => name.startsWith('Путь ')), 'a stand with a stub of the server has no database to break');
assert.deepEqual(names(pick(['supabase/migrations/20261218150000_client_error_reports.sql'])), [], 'nobody walks the table of error reports');

// ---- The tester itself: its engine concerns everything, its server every journey.
assert.equal(pick(['tests/smoke/browser.mjs']).size, scenarios.length);
assert.equal(pick(['package.json']).size, scenarios.length);
// package.json: a dependency concerns everything, a check added to a list of «scripts» concerns nothing.
const manifest = read('package.json').split('\n');
const lineOf = (start) => manifest.findIndex((row) => row.trimStart().startsWith(start)) + 1;
assert.ok(lineOf('"test:ui-audit"') > 0 && lineOf('"dependencies"') > 0);
assert.equal(pick(['package.json'], () => [[lineOf('"test:ui-audit"'), lineOf('"test:ui-audit"')]]).size, 0, 'a new check in «scripts»');
assert.equal(pick(['package.json'], () => [[lineOf('"dependencies"') + 1, lineOf('"dependencies"') + 1]]).size, scenarios.length, 'a dependency');
assert.equal(pick(['package.json'], () => [[lineOf('"test:ui-audit"'), lineOf('"dependencies"') + 1]]).size, scenarios.length, 'both at once');
assert.equal(onlyScripts(manifest.join('\n'), [[lineOf('"scripts"'), lineOf('"scripts"')]]), false, 'the line that opens «scripts» is not inside it');
assert.equal(onlyScripts('{ "scripts": { "a": "b" } }', [[1, 1]]), false, 'a manifest on one line: everything');
// A journey is marked by its own file and by what all journeys share; another section does not touch it.
const other = { ...sources, files: { ...sources.files, 'programs.mjs': `${sources.files['programs.mjs']}\nconst added = 1;` } };
for (const journey of journeys) assert.equal(markOf(journey, other) !== markOf(journey, sources), journey.file === 'programs.mjs', `${journey.name}: a helper of «Программы»`);
for (const journey of journeys) assert.notEqual(markOf(journey, { ...sources, journeys: `${sources.journeys}\nconst added = 1;` }), markOf(journey, sources), `${journey.name}: a shared helper`);
assert.ok(journeys.every((journey) => sources.files[journey.file] !== undefined), 'every journey knows its file');
assert.deepEqual(names(pick(['tests/smoke/backend.mjs'])), journeys.map((journey) => journey.name));
// A new or a rewritten scenario is walked, whatever else changed.
const added = { name: 'Приложение: новый экран', stand: 'app', warmup: '/tests/ui/app.html', run: async () => {} };
assert.deepEqual([...relevant({ root, scenarios: [...scenarios, added], map, changed: [] })], [[added.name, 'new: not in the map yet']]);
const rewritten = { ...scenarios[0], run: async () => { /* other steps */ } };
assert.deepEqual([...relevant({ root, scenarios: [rewritten, ...scenarios.slice(1)], map, changed: [] }).values()], ['the scenario itself has changed']);

// ---- Styles: a changed rule concerns the screens where its selector could match.
const sample = [
  '@import "./other.css";',                                  // 1
  ':root { --ink: #111; }',                                  // 2
  '.card .title,',                                           // 3
  '.sheet:not(.closed) .title {',                            // 4
  '  color: red;',                                           // 5
  '}',                                                       // 6
  '@media (max-width: 380px) {',                             // 7
  '  .card { padding: 8px; }',                               // 8
  '}',                                                       // 9
  '@keyframes spin { from { opacity: 0; } to { opacity: 1; } }', // 10
  'button { border: 0; }',                                   // 11
].join('\n');
assert.deepEqual(rulesOf(sample).map((rule) => [rule.header.replace(/\s+/g, ' '), rule.from, rule.to]).slice(0, 2), [[':root', 2, 2], ['.card .title, .sheet:not(.closed) .title', 3, 6]]);
const sets = (parts) => parts.map((part) => [...part].sort().join('+'));
assert.deepEqual(sets(changedSelectors(sample, [[5, 5]])), ['card+title', 'sheet+title'], '«:not(.closed)» asks for nothing');
assert.deepEqual(sets(changedSelectors(sample, [[8, 8]])), ['card'], 'the rule inside «@media»');
assert.deepEqual(sets(changedSelectors(sample, [[2, 2]])), [''], 'a variable of the whole app is for every screen');
assert.equal(changedSelectors(sample, [[1, 1]]), null, 'an import: the whole sheet counts');
assert.equal(changedSelectors(sample, [[10, 10]]), null, 'an animation: the whole sheet counts');
assert.deepEqual(sets(selectorsOf(sample)), ['', 'card+title', 'sheet+title', 'card', ''], 'no selector of an animation among them');
assert.ok(concerns(changedSelectors(sample, [[5, 5]]), ['sheet', 'title', 'phone']));
assert.equal(concerns(changedSelectors(sample, [[5, 5]]), ['card', 'phone']), null, 'a card without a title is not this rule');
assert.ok(concerns(changedSelectors(sample, [[2, 2]]), ['anything']));
// On the real sheets: the rule for the tags of a program card concerns the lists of programs, not the whole app.
const sheet = 'src/november-card-navigation-refinements.css';
const tagRule = read(sheet).split('\n').findIndex((line) => line.includes('.exercise-catalog-content .program-list-tag-key {')) + 2;
const tags = names(pick([sheet], () => [[tagRule, tagRule]]));
// The journeys that open a list of programs are concerned too; the stands of a workout and the
// sections that never show a program card are not.
assert.ok(tags.includes('Программы: списки программ') && tags.length < scenarios.length / 2 && !tags.some((name) => /^(Тренировка:|Путь (Ш|Н|С)\d)/.test(name)), `${tags.length}: ${tags.join(' | ')}`);
assert.equal(pick(['src/design-system.css'], () => [[5, 5]]).size, scenarios.length, 'the design tokens are on every screen');

// ---- The deploy walks what the change concerns.
const workflow = read('.github/workflows/pages.yml');
assert.match(workflow, /CHANGE_BASE: \$\{\{ github\.event_name == 'pull_request' && 'HEAD\^1' \|\| github\.event\.before \}\}/);
assert.match(workflow, /run: node tests\/smoke\/run\.mjs --changed "\$CHANGE_BASE"/);
assert.match(workflow, /uses: actions\/checkout@v\d+\s*\n\s*with:\s*\n(?:\s*#.*\n)*\s*fetch-depth: 2/);
const runner = read('tests/smoke/run.mjs');
assert.match(runner, /if \(!chosen\.length\) \{ console\.log\('Nothing to walk\.'\); process\.exit\(0\); \}/);
assert.match(runner, /No change to compare with: everything is walked\./, 'without a base nothing is skipped silently');

console.log(`The tester picks by the change: ${scenarios.length} scenarios in the map, ${new Set(Object.values(map).flatMap((entry) => entry.files)).size} files of the app walked.`);
