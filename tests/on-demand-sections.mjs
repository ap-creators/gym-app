// Issue #212: the sections a person opens less often are files of their own, loaded when first
// needed. What must hold: nothing in the start file pulls them back in, their stylesheets stay in
// the start file in the order they always had, and a file that does not arrive is told to the
// person with a way to repeat the request.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const rel = (file) => path.relative(root, file).replace(/\\/g, '/');

const SCREENS = ['AccountScreen', 'CreateProgramScreen', 'MenuScreens', 'NutritionScreen', 'SettingsScreen', 'SportPitScreen', 'StatisticsScreen'];
const screenFile = (name) => path.join(root, 'src/components', `${name}.jsx`);
const stylesFile = (name) => path.join(root, 'src/components', `${name}.styles.js`);

// ---- The files a file brings with it. A static import only: `import('…')` is the request on demand.
const IMPORT = /^\s*import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/gm;
function importsOf(file) {
  return [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((match) => match[1]).filter((spec) => spec.startsWith('.'))
    .map((spec) => path.resolve(path.dirname(file), spec));
}
function walk(entry, seen = new Set(), styles = []) {
  if (seen.has(entry)) return { seen, styles };
  seen.add(entry);
  if (entry.endsWith('.css')) { styles.push(entry); return { seen, styles }; }
  if (!/\.jsx?$/.test(entry) || !existsSync(entry)) return { seen, styles };
  for (const next of importsOf(entry)) walk(next, seen, styles);
  return { seen, styles };
}

// ---- The start file does not hold the sections.
const start = walk(path.join(root, 'src/main.jsx')).seen;
for (const name of SCREENS) {
  assert.ok(!start.has(screenFile(name)), `${name}.jsx is loaded on demand: nothing the app starts with may import it (found in the start file)`);
}
// What stays in the start file on purpose: the first screen, the trainings and the running workout.
for (const name of ['HomeScreen', 'ExercisesScreen', 'WorkoutSessionScreen', 'AuthScreen']) {
  assert.ok(start.has(screenFile(name)), `${name}.jsx opens without a wait`);
}

// ---- Their stylesheets stay in the start file, where they always stood.
const app = read('src/App.jsx');
for (const name of SCREENS) {
  const expected = walk(screenFile(name)).styles.map((file) => `import '${path.relative(path.dirname(stylesFile(name)), file).replace(/\\/g, '/').replace(/^(?!\.)/, './')}';`);
  const written = read(rel(stylesFile(name))).split('\n').filter((line) => line.startsWith('import '));
  assert.deepEqual(written, expected, `${name}.styles.js lists the stylesheets of ${name}.jsx in their order. Write:\n${expected.join('\n')}\n`);
  assert.ok(app.includes(`import './components/${name}.styles.js';`), `App.jsx imports ${name}.styles.js`);
  for (const file of walk(screenFile(name)).styles) assert.ok(start.has(file), `${rel(file)} is in the start file`);
}
// The styles files stand where the screens stood, between the screens that are still imported.
const order = [...app.matchAll(/^import (?:\{[^}]+\} from )?'\.\/components\/([A-Za-z]+)(?:\.styles)?\.jsx?';/gm)].map((match) => match[1]);
assert.deepEqual(order.slice(0, 12), ['AccountScreen', 'AuthScreen', 'CreateProgramScreen', 'ExercisesScreen', 'HomeScreen', 'MenuScreens', 'NutritionScreen', 'SettingsScreen', 'SportPitScreen', 'StatisticsScreen', 'WorkoutSessionScreen', 'BottomNavigation'],
  'The order of the imports of App.jsx is the order of the stylesheets in the bundle');
// type-scale.css and control-sizes.css still close the start file.
const main = read('src/main.jsx');
assert.match(main, /import '\.\/type-scale\.css';\nimport '\.\/control-sizes\.css';\n\n/);

// ---- Each section is asked for by its own request.
for (const [component, file] of [['AccountScreen', 'AccountScreen'], ['CreateProgramScreen', 'CreateProgramScreen'], ['NutritionScreen', 'NutritionScreen'], ['SettingsScreen', 'SettingsScreen'], ['SportPitScreen', 'SportPitScreen'], ['StatisticsScreen', 'StatisticsScreen']]) {
  assert.ok(app.includes(`const ${component} = onDemand(() => import('./components/${file}.jsx').then((file) => file.${component}));`), `${component} is loaded on demand`);
}
assert.ok(app.includes("const menuScreens = () => import('./components/MenuScreens.jsx');"));
for (const component of ['FaqScreen', 'PlanScreen', 'PrivacyPolicyScreen', 'SupportScreen']) {
  assert.ok(app.includes(`const ${component} = onDemand(() => menuScreens().then((file) => file.${component}));`), `${component} is loaded on demand`);
}
// After the first screen the rest is fetched in the background, for a signed-in person only.
assert.match(app, /const ON_DEMAND_SECTIONS = \[StatisticsScreen, NutritionScreen, SportPitScreen, CreateProgramScreen, AccountScreen, SettingsScreen, FaqScreen, PlanScreen, PrivacyPolicyScreen, SupportScreen\];/);
assert.match(app, /useEffect\(\(\) => \(signedIn \? preloadWhenIdle\(ON_DEMAND_SECTIONS\) : undefined\), \[signedIn\]\);/);

// ---- The loader: what the person sees, and that a failed request is asked again.
const loader = read('src/lib/onDemandSection.jsx');
const states = read('src/components/SectionLoadState.jsx');
assert.match(states, /<main className="section-loading" role="status" aria-live="polite">[\s\S]*<span>Загружаем раздел…<\/span>/);
assert.match(states, /<main className="section-load-failed" role="alert">[\s\S]*<h1>Раздел не загрузился<\/h1>\s*<p>Проверьте интернет и повторите\.<\/p>\s*<button type="button" className="section-load-retry" disabled=\{retrying\} onClick=\{onRetry\}>\{retrying \? 'Загружаем…' : 'Повторить'\}<\/button>/);
assert.doesNotMatch(states, /app-error-screen/, '«Раздел не загрузился» is not the error screen: the tester stops a deploy on that one');
assert.doesNotMatch(loader, /\blazy\(/, 'React.lazy remembers a failed request for good');
assert.match(loader, /\(error\) => \{ section\.request = null; throw error; \}/, 'A failed request is forgotten');
assert.match(loader, /useState\(\(\) => \(section\.Screen \? 'ready' : 'loading'\)\)/, 'A section that is already here opens without the loading state');
assert.match(loader, /if \(attempt > 0\) void reloadIfServerAnswers\(\);/, 'Only the second failure in a row asks the site');
assert.match(loader, /if \(!CURRENT_BUILD \|\| CURRENT_BUILD === 'dev'\) return;[\s\S]*version\.json\?t=\$\{Date\.now\(\)\}`, \{ cache: 'no-store' \}\);\s*if \(result\.ok\) window\.location\.reload\(\);/, 'The site in reach and the file still missing: a fresh page');
assert.match(loader, /Section\.preload = \(\) => request\(\)\.catch\(\(\) => \{\}\);/, 'Fetching ahead never fails aloud');
assert.match(loader, /if \(page\.navigator\?\.connection\?\.saveData\) return \(\) => \{\};/, 'Nothing is fetched ahead for a person who saves data');

// ---- The loader in work: one request for many askers, a failure forgotten, the answer kept.
// The component itself is walked by the tester (journey М23); here the request alone.
const requestSource = /function request\(\) \{[\s\S]*?\n  \}/.exec(loader)?.[0];
assert.ok(requestSource, 'the request of a section');
const makeRequest = new Function('load', `const section = { Screen: null, request: null }; ${requestSource}; return { request, section };`);
let calls = 0;
let answer = () => Promise.reject(new Error('no network'));
const { request, section } = makeRequest(() => { calls += 1; return answer(); });
await assert.rejects(Promise.all([request(), request()]), /no network/);
assert.equal(calls, 1, 'Two askers share one request');
assert.equal(section.request, null, 'A failed request is forgotten');
const Screen = () => null;
answer = () => Promise.resolve(Screen);
assert.equal(await request(), Screen);
assert.equal(await request(), Screen);
assert.equal(calls, 2, 'The file that arrived is not asked for again');
assert.equal(section.Screen, Screen);

// ---- The look: tokens only, a 38px button with a word.
const css = read('src/section-on-demand.css');
const block = (selector) => new RegExp(`(?:^|\\n|})${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
assert.match(block('.section-loading'), /font-size:var\(--text-body\)/);
assert.match(block('.section-load-failed h1'), /font-size:var\(--text-h3\)/);
assert.match(block('.section-load-failed p'), /font-size:var\(--text-body\)/);
assert.match(block('.section-load-retry'), /min-height:var\(--control-button\)[\s\S]*border-radius:var\(--radius-sm\)[\s\S]*font-size:var\(--text-body\)/);
assert.match(css, /padding:calc\(env\(safe-area-inset-top\) \+ var\(--space-8\)\) var\(--space-8\) calc\(env\(safe-area-inset-bottom\) \+ 96px\)/, 'The message keeps clear of the bottom navigation');
assert.match(css, /@media \(prefers-reduced-motion:reduce\)/);
assert.match(states, /import '\.\.\/section-on-demand\.css';/);

console.log(`sections on demand: ok (${SCREENS.length} files, their ${new Set(SCREENS.flatMap((name) => walk(screenFile(name)).styles)).size} stylesheets stay in the start file)`);
