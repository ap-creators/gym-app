// Issue #213: the tester (tests/smoke) walks the main scenarios in a browser before every deploy.
// This check keeps it wired: the list of scenarios is whole and the deploy waits for it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { scenarios, stands } from './smoke/scenarios.mjs';

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

for (const [name, config] of Object.entries(stands)) assert.ok(existsSync(config), `the stand «${name}» has its Vite config`);
assert.ok(scenarios.length >= 15, 'the walk covers the app, an active workout and the programs');
assert.equal(new Set(scenarios.map((scenario) => scenario.name)).size, scenarios.length, 'every scenario has its own name');
for (const scenario of scenarios) {
  assert.ok(stands[scenario.stand], `${scenario.name}: a known stand`);
  assert.match(scenario.warmup, /^\/tests\/ui\/\w[\w-]*\.html/, `${scenario.name}: an address of the stand`);
  assert.equal(typeof scenario.run, 'function', scenario.name);
}
for (const stand of Object.keys(stands)) assert.ok(scenarios.some((scenario) => scenario.stand === stand), `the stand «${stand}» is walked`);
// The paths a failure would hurt most are there by name.
for (const word of ['пять вкладок', 'от старта до результата', 'боковое меню', 'конструктор программы']) assert.ok(scenarios.some((scenario) => scenario.name.includes(word)), word);

// The whole app opens on the stand through its real entry point, so its error boundary is there too.
assert.match(read('tests/ui/app-main.jsx'), /import '\.\.\/\.\.\/src\/main\.jsx';/);
assert.match(read('tests/ui/app.vite.config.mjs'), /supabase\\\.js\$\/, replacement: file\('\.\/app-supabase-stub\.js'\)/);

// What counts as broken.
const browser = read('tests/smoke/browser.mjs');
assert.match(browser, /the screen «Что-то пошло не так» is shown/);
assert.match(browser, /the screen is blank/);
assert.match(browser, /is covered by \$\{last\.cover\}: a finger would miss it/);
assert.match(browser, /Runtime\.exceptionThrown/);
assert.match(browser, /params\.type === 'error'/);
// No window, no sound, and it yields to other work on the machine.
assert.match(browser, /'--headless=new'/);
assert.match(browser, /'--mute-audio'/);
assert.match(browser, /PRIORITY_BELOW_NORMAL/);
// No dependency was added for it: the protocol goes over Node's own WebSocket.
const manifest = JSON.parse(read('package.json'));
assert.equal(manifest.scripts['test:smoke'], 'node tests/smoke/run.mjs');
assert.deepEqual(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).sort(), ['@electric-sql/pglite', '@supabase/supabase-js', '@vitejs/plugin-react', 'react', 'react-dom', 'vite']);

// A deploy waits for the tester: its step stands before the build, and a failure keeps the screenshots.
const workflow = read('.github/workflows/pages.yml');
const stepAt = workflow.indexOf('run: pnpm run test:smoke');
assert.ok(stepAt > 0, 'the workflow runs the tester');
assert.ok(stepAt < workflow.indexOf('run: pnpm run build'), 'before the build that is deployed');
assert.match(workflow, /if: failure\(\)\s*\n\s*uses: actions\/upload-artifact@v\d+\s*\n\s*with:\s*\n\s*name: tester-screenshots\s*\n\s*path: \.smoke-artifacts/);
const ignored = read('.gitignore');
assert.match(ignored, /^\.vite-smoke\/$/m);
assert.match(ignored, /^\.smoke-artifacts\/$/m);

console.log(`The tester is wired into the deploy: ${scenarios.length} scenarios on ${Object.keys(stands).length} stands.`);
