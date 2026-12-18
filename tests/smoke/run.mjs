// The tester (issue #213): walks the main scenarios of the app in a real browser before a deploy.
// A scenario fails when a person would see something broken: a white screen, «Что-то пошло не
// так», a button that is missing, disabled or covered, an error in the console.
//
//   node tests/smoke/run.mjs                  every scenario
//   node tests/smoke/run.mjs --only тренировка   the scenarios whose name has the word
//   node tests/smoke/run.mjs --list           names only
//
// The scenarios run on the stands of tests/ui (real screens, test data, no login, no network).
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { scenarios, stands } from './scenarios.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const only = args.flatMap((arg, index) => (arg === '--only' ? [args[index + 1]?.toLowerCase()] : [])).filter(Boolean);
const chosen = only.length ? scenarios.filter((scenario) => only.some((word) => scenario.name.toLowerCase().includes(word))) : scenarios;

if (args.includes('--list')) {
  for (const scenario of scenarios) console.log(`${scenario.stand.padEnd(9)} ${scenario.name}`);
  process.exit(0);
}
if (!chosen.length) { console.error('No scenario matches.'); process.exit(1); }

// The flags of the production build (.github/workflows/pages.yml).
process.env.VITE_EXERCISE_CATALOG_V2 ??= 'true';
process.env.VITE_EXERCISE_RESULTS_V2 ??= 'true';

const ARTIFACTS = path.join(root, '.smoke-artifacts');
const SCENARIO_LIMIT = 120000;
const servers = new Map();

async function standOrigin(name) {
  if (servers.has(name)) return servers.get(name).origin;
  const server = await createServer({
    root,
    configFile: path.join(root, stands[name]),
    logLevel: 'error',
    clearScreen: false,
    // Each stand has its own aliases, so its own cache of dependencies.
    cacheDir: path.join(root, '.vite-smoke', name),
    server: { host: '127.0.0.1', port: 43210 + servers.size, strictPort: false, hmr: false, watch: null, forwardConsole: false, fs: { strict: false } },
  });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  servers.set(name, { server, origin });
  return origin;
}

function withLimit(promise, ms, what) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000}s`)), ms); })]).finally(() => clearTimeout(timer));
}

async function attempt(browser, scenario, origin, shot) {
  const page = await browser.newPage();
  const steps = [];
  // Each step is named, so a failure says where the walk stopped.
  const step = async (name, action) => { steps.push(name); await action(); };
  try {
    await withLimit(scenario.run({ page, step, open: (address) => page.goto(origin + address) }), SCENARIO_LIMIT, 'the scenario');
    await page.check();
    return null;
  } catch (error) {
    let screen = '';
    try { screen = await page.text(); await page.screenshot(shot); } catch {}
    return { message: error.message, step: steps.at(-1) ?? 'opening the stand', screen, shot, problems: [...page.problems] };
  } finally {
    await page.close();
  }
}

const started = Date.now();
let browser;
const failures = [];
try {
  browser = await launchBrowser();
  // The first opening of a stand makes Vite prepare its dependencies and may reload the page.
  for (const name of new Set(chosen.map((scenario) => scenario.stand))) {
    const origin = await standOrigin(name);
    const page = await browser.newPage();
    try { await page.goto(origin + scenarios.find((scenario) => scenario.stand === name).warmup).catch(() => {}); await new Promise((resolve) => setTimeout(resolve, 1500)); } finally { await page.close(); }
  }
  for (const [index, scenario] of chosen.entries()) {
    const origin = await standOrigin(scenario.stand);
    const shot = path.join(ARTIFACTS, `${String(index + 1).padStart(2, '0')}.png`);
    const begun = Date.now();
    let failure = await attempt(browser, scenario, origin, shot);
    // One more try: a deploy must not be held by a hiccup of the test machine. A second failure is a failure.
    const retried = Boolean(failure);
    if (failure) failure = await attempt(browser, scenario, origin, shot);
    const seconds = ((Date.now() - begun) / 1000).toFixed(1);
    if (!failure) console.log(`ok    ${scenario.name} (${seconds}s${retried ? ', second try' : ''})`);
    else {
      failures.push({ scenario, failure });
      console.log(`FAIL  ${scenario.name} (${seconds}s)`);
      console.log(`      step:   ${failure.step}`);
      console.log(`      reason: ${failure.message}`);
      for (const problem of failure.problems.slice(0, 5)) console.log(`      seen:   ${problem}`);
      console.log(`      screen: ${failure.screen.slice(0, 300)}`);
      console.log(`      shot:   ${path.relative(root, failure.shot)}`);
    }
  }
} finally {
  await browser?.close().catch(() => {});
  for (const { server } of servers.values()) await server.close().catch(() => {});
}

const total = ((Date.now() - started) / 1000).toFixed(0);
if (failures.length) {
  console.log(`\nThe tester found ${failures.length} broken of ${chosen.length} scenarios in ${total}s.`);
  process.exit(1);
}
console.log(`\nThe tester walked ${chosen.length} scenarios in ${total}s: nothing is broken.`);
process.exit(0);
