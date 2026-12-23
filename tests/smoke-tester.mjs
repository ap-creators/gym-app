// Issue #213: the tester (tests/smoke) walks the main scenarios in a browser before every deploy.
// This check keeps it wired: the list of scenarios is whole and the deploy waits for it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { scenarios as screens, stands } from './smoke/scenarios.mjs';
import { journeys } from './smoke/journeys.mjs';

const scenarios = [...screens, ...journeys];

const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

for (const [name, config] of Object.entries(stands)) assert.ok(existsSync(config), `the stand «${name}» has its Vite config`);
assert.ok(screens.length >= 15, 'the walk covers the app, an active workout and the programs');
assert.equal(new Set(scenarios.map((scenario) => scenario.name)).size, scenarios.length, 'every scenario has its own name');
for (const scenario of scenarios) {
  assert.ok(stands[scenario.stand], `${scenario.name}: a known stand`);
  assert.match(scenario.warmup, /^\/tests\/ui\/\w[\w-]*\.html/, `${scenario.name}: an address of the stand`);
  assert.equal(typeof scenario.run, 'function', scenario.name);
}
for (const stand of Object.keys(stands)) assert.ok(scenarios.some((scenario) => scenario.stand === stand), `the stand «${stand}» is walked`);
// The paths a failure would hurt most are there by name.
for (const word of ['пять вкладок', 'от старта до результата', 'боковое меню', 'конструктор программы', 'главный путь']) assert.ok(scenarios.some((scenario) => scenario.name.includes(word)), word);

// ---- The paths of a real person (docs/user-journeys.md): the list is the tester's knowledge of
// everything a person can set out to do; a tick there means a journey walks the path here.
const list = read('docs/user-journeys.md');
const paths = [...list.matchAll(/^- \[( |x)\] \*\*([А-Я]\d+)\. /gm)].map((match) => ({ id: match[2], walked: match[1] === 'x' }));
assert.ok(paths.length >= 120, 'the list of paths is whole');
assert.equal(new Set(paths.map((item) => item.id)).size, paths.length, 'every path has its own number');
assert.equal(Number(/Всего путей: (\d+)\./.exec(list)?.[1]), paths.length, 'the total in the heading of the list');
assert.equal(Number(/Тестировщик проходит: (\d+)\./.exec(list)?.[1]), paths.filter((item) => item.walked).length, 'the count of walked paths in the heading');
assert.ok(journeys.length >= 1);
for (const journey of journeys) {
  assert.equal(journey.stand, 'journeys', journey.name);
  // A journey may walk several paths in one go (#214): it names them all.
  assert.ok(journey.paths.length >= 1 && journey.paths[0] === journey.path, `${journey.name}: the paths it walks`);
  assert.equal(new Set(journey.paths).size, journey.paths.length, `${journey.name}: a path is named once`);
  for (const id of journey.paths) assert.ok(paths.some((item) => item.id === id), `${journey.name}: its path ${id} is in the list`);
}
assert.deepEqual(paths.filter((item) => item.walked).map((item) => item.id).sort(), [...new Set(journeys.flatMap((journey) => journey.paths))].sort(), 'ticked in the list = walked by a journey');

// ---- The main path (#214): sign-in → the workout of the day → a set → the result, in a real
// browser at the width of a phone, on the tester's own server instead of the real database.
const mainPath = journeys.find((journey) => journey.name.includes('главный путь'));
assert.ok(mainPath, 'the main path is walked');
for (const id of ['А2', 'Т1', 'Т5', 'Т23', 'Т24']) assert.ok(mainPath.paths.includes(id), `the main path walks ${id}`);
const mainWalk = mainPath.run.toString();
const order = ["person.password);\n      await page.click('.auth-submit')", "await page.click('text=Начать')", "await page.click('.exercise-set-check')", "await page.click('text=Завершить')", "await page.seeText('Вы сделали это!')", "await page.click('.completed-reference-done')"]
  .map((action) => mainWalk.replace(/\r\n/g, '\n').indexOf(action));
assert.ok(order.every((at, index) => at > (index ? order[index - 1] : -1)), `the main path goes sign-in → start → set → finish → result → home: ${order}`);
// What the person entered is checked in the database, on the result and after the app is opened again.
assert.match(mainWalk, /recorded\('Ноги'\)/);
assert.match(mainWalk, /'565 кг'/);
assert.match(mainWalk, /await page\.reload\(\);\s*await page\.see\('\.workout-done'\)/);
// #299: the walk also finishes the last workout of the program, which ends the program, and still finds the day on «Главная».
assert.match(mainWalk, /\{ program: 'completed', workouts: 2, done: 2 \}/);
assert.match(mainWalk, /\['Выполнена: Всё тело', 'Выполнена: Ноги'\]/);
assert.match(mainWalk, /await page\.reload\(\);\s*await page\.see\('\.app-bottom-nav'\);\s*await kept\(\);/, 'also after the app is opened again');
// A wrong password is a refusal the walk causes on purpose; any other refusal of the server fails it.
assert.match(mainWalk, /server\.expectRefusal\(\/Invalid login credentials\/\)/);
assert.match(read('tests/smoke/browser.mjs'), /Emulation\.setDeviceMetricsOverride', \{ width: 375, height: 667, deviceScaleFactor: 2, mobile: true \}/, 'the width of a phone');
// A journey runs on the whole app over the tester's own server, not over a stub that answers nothing.
const journeysStand = read(stands.journeys);
assert.match(journeysStand, /plugins: \[react\(\), backendPlugin\(\)\]/);
assert.match(journeysStand, /supabase\\\.js\$\/, replacement: file\('\.\/journeys-supabase\.js'\)/);
const runner = read('tests/smoke/run.mjs');
assert.match(runner, /const scenarios = \[\.\.\.screens, \.\.\.journeys\];/);
// Somebody new for every walk, and a refusal of the server nobody expected is a failure.
assert.match(runner, /person: newPerson\(\)/);
assert.match(runner, /if \(refused\.length\) throw new Error\(`the server refused: /);
assert.match(read('tests/smoke/backend.mjs'), /set role \$\{userId \? 'authenticated' : 'anon'\}/, 'every request goes under the access rules of who asks');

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
// The linter (#215) is the only other dev dependency; it has nothing to do with the browser.
const linter = ['@eslint/js', 'eslint', 'eslint-plugin-react-hooks', 'eslint-plugin-react-refresh', 'globals'];
assert.deepEqual(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).filter((name) => !linter.includes(name)).sort(), ['@electric-sql/pglite', '@supabase/supabase-js', '@vitejs/plugin-react', 'react', 'react-dom', 'vite']);

// A deploy waits for the tester: its step stands before the build, and a failure keeps the screenshots.
const workflow = read('.github/workflows/pages.yml');
const stepAt = workflow.indexOf('run: node tests/smoke/run.mjs --changed "$CHANGE_BASE"');
assert.ok(stepAt > 0, 'the workflow runs the tester');
assert.ok(stepAt < workflow.indexOf('run: pnpm run build'), 'before the build that is deployed');
// Side by side: a part is the same file started anew with its own browser, stands and server.
assert.match(workflow, /--changed "\$CHANGE_BASE" --jobs auto/, 'the workflow walks the scenarios in parts side by side');
assert.match(runner, /valueOf\('--jobs'\)/);
assert.match(runner, /'--part', String\(number\), '--names', names, '--result', result/);
assert.match(workflow, /if: failure\(\)\s*\n\s*uses: actions\/upload-artifact@v\d+\s*\n\s*with:\s*\n\s*name: tester-screenshots\s*\n\s*path: \.smoke-artifacts/);
const ignored = read('.gitignore');
assert.match(ignored, /^\.vite-smoke\/$/m);
assert.match(ignored, /^\.smoke-artifacts\/$/m);

console.log(`The tester is wired into the deploy: ${screens.length} scenarios and ${journeys.length} journeys over ${paths.filter((item) => item.walked).length} of ${paths.length} user paths on ${Object.keys(stands).length} stands.`);
