// The tester (issue #213): walks the main scenarios of the app in a real browser before a deploy.
// A scenario fails when a person would see something broken: a white screen, «Что-то пошло не
// так», a button that is missing, disabled or covered, an error in the console.
//
//   node tests/smoke/run.mjs                  every scenario
//   node tests/smoke/run.mjs --only тренировка   the scenarios whose name has the word
//   node tests/smoke/run.mjs --changed [base] only what the change concerns: the files that differ
//                                             from `base` (origin/main by default) against the map
//   node tests/smoke/run.mjs --map            walks the new and the rewritten scenarios and notes in
//                                             the map (relevance.json) what they touch; --all: every one
//   node tests/smoke/run.mjs --list           names only
//   node tests/smoke/run.mjs --jobs 3         three parts walked side by side, each with its own browser,
//                                             stands and server («--jobs auto»: by the processors of the machine)
//   node tests/smoke/run.mjs --shots          a picture of the screen after every step (.smoke-artifacts/steps)
//   node tests/smoke/run.mjs --styles <folder> the style of every element of every screen, in both themes,
//                                             for style-compare.mjs: a change of the sheets that changes no look
//
// The scenarios run on the stands of tests/ui (real screens, test data, no login, no network).
// The journeys (journeys.mjs) are the paths of a real person from docs/user-journeys.md: a new
// account, the whole task, the result checked on the screens and in the tester's own database.
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { randomBytes } from 'node:crypto';
import { scenarios as screens, stands } from './scenarios.mjs';
import { journeys } from './journeys.mjs';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';
import { StyleRecorder } from './style-probe.mjs';
import { MAP_FILE, changedLines, changedSince, helperSources, markOf, reachedOnServer, readMap, relevant } from './relevance.mjs';

const scenarios = [...screens, ...journeys];

const root = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const only = args.flatMap((arg, index) => (arg === '--only' ? [args[index + 1]?.toLowerCase()] : [])).filter(Boolean);
let chosen = only.length ? scenarios.filter((scenario) => only.some((word) => scenario.name.toLowerCase().includes(word))) : scenarios;
const mapping = args.includes('--map');
if (mapping) {
  const known = readMap(root);
  const sources = helperSources(root);
  chosen = args.includes('--all') ? scenarios : scenarios.filter((scenario) => known[scenario.name]?.mark !== markOf(scenario, sources));
  if (!chosen.length) { console.log('The map is up to date: no scenario is new or rewritten. «--map --all» walks every one again.'); process.exit(0); }
}

// After a change the tester walks what the change concerns, not everything (relevance.mjs).
const changedAt = args.indexOf('--changed');
if (changedAt >= 0 && !mapping) {
  const given = args[changedAt + 1];
  const base = given === undefined || given.startsWith('--') ? 'origin/main' : given;
  let changed = null;
  // No base (a run started by hand) or a base git does not have: everything is walked.
  if (base && !/^0+$/.test(base)) { try { changed = changedSince(root, base); } catch { console.log(`git has no «${base}» to compare with.`); } }
  if (changed) {
    const reasons = relevant({ root, scenarios, map: readMap(root), changed, linesOf: (file) => changedLines(root, base, file) });
    chosen = scenarios.filter((scenario) => reasons.has(scenario.name));
    console.log(`The change (${changed.length} files against ${base}) concerns ${chosen.length} of ${scenarios.length} scenarios.`);
    for (const scenario of chosen) console.log(`  ${scenario.name}\n      because of ${reasons.get(scenario.name)}`);
    if (!chosen.length) { console.log('Nothing to walk.'); process.exit(0); }
    console.log('');
  } else console.log('No change to compare with: everything is walked.\n');
}

// A part of a run that is walked side by side with the others (--jobs): the run names its scenarios.
const valueOf = (flag) => { const at = args.indexOf(flag); return at >= 0 ? args[at + 1] : undefined; };
const part = valueOf('--part') === undefined ? null : Number(valueOf('--part'));
if (part !== null) {
  const names = new Set(JSON.parse(readFileSync(valueOf('--names'), 'utf8')));
  chosen = scenarios.filter((scenario) => names.has(scenario.name));
}
const recording = mapping || args.includes('--record');
const stylesTo = valueOf('--styles') ? path.resolve(valueOf('--styles')) : null;
const styles = stylesTo ? new StyleRecorder(stylesTo, part) : null;

if (args.includes('--list')) {
  for (const scenario of scenarios) console.log(`${scenario.stand.padEnd(9)} ${scenario.name}`);
  process.exit(0);
}
if (!chosen.length) { console.error('No scenario matches.'); process.exit(1); }

// The flag of the production build (.github/workflows/pages.yml).
process.env.VITE_EXERCISE_CATALOG_V2 ??= 'true';

/** What every scenario touches, for «--changed». Written only from a walk where nothing is broken. */
function writeMap(touched) {
  const sources = helperSources(root);
  const known = readMap(root);
  const map = {};
  for (const scenario of scenarios) {
    const walked = touched.get(scenario.name);
    map[scenario.name] = walked ? { mark: markOf(scenario, sources), files: walked.files, classes: [...walked.classes].sort(), server: walked.server } : known[scenario.name];
  }
  // One line a scenario: the file is read by the tester, and a change of it stays easy to see.
  writeFileSync(path.join(root, MAP_FILE), `{\n${Object.entries(map).map(([name, entry]) => ` ${JSON.stringify(name)}: ${JSON.stringify(entry)}`).join(',\n')}\n}\n`);
  console.log(`\nThe map of what ${scenarios.length} scenarios touch is written (${touched.size} walked now): ${MAP_FILE}`);
}

// Side by side (--jobs): the scenarios are dealt out into parts, and every part is this same file
// started anew with its own browser, stands and server, so the parts do not meet anywhere.
const asked = valueOf('--jobs');
const jobs = part !== null || !asked ? 1 : Math.min(asked === 'auto' ? Math.max(1, Math.min(4, availableParallelism() - 1)) : Number(asked) || 1, Math.ceil(chosen.length / 3));
if (jobs > 1) {
  const began = Date.now();
  const dir = mkdtempSync(path.join(tmpdir(), 'gym-smoke-parts-'));
  console.log(`${chosen.length} scenarios are walked ${jobs} at a time.\n`);
  const results = await Promise.all(Array.from({ length: jobs }, (_, number) => new Promise((resolve) => {
    const names = path.join(dir, `names-${number}.json`);
    const result = path.join(dir, `result-${number}.json`);
    writeFileSync(names, JSON.stringify(chosen.filter((_, index) => index % jobs === number).map((scenario) => scenario.name)));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--part', String(number), '--names', names, '--result', result, ...(mapping ? ['--record'] : []), ...(args.includes('--shots') ? ['--shots'] : []), ...(stylesTo ? ['--styles', stylesTo] : [])], { stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('exit', (code) => { let data = null; try { data = JSON.parse(readFileSync(result, 'utf8')); } catch {} resolve({ code, data }); });
  })));
  rmSync(dir, { recursive: true, force: true });
  const seconds = ((Date.now() - began) / 1000).toFixed(0);
  if (results.some((item) => item.code !== 0 || !item.data)) {
    const broken = results.reduce((sum, item) => sum + (item.data?.failed ?? 0), 0);
    console.log(broken ? `\nThe tester found ${broken} broken of ${chosen.length} scenarios in ${seconds}s.` : `\nA part of the tester's run did not finish (${seconds}s).`);
    process.exit(1);
  }
  if (mapping) writeMap(new Map(results.flatMap((item) => Object.entries(item.data.touched))));
  console.log(`\nThe tester walked ${chosen.length} scenarios in ${seconds}s, ${jobs} at a time: nothing is broken.`);
  process.exit(0);
}

const ARTIFACTS = path.join(root, '.smoke-artifacts');
// Reading the look of a new screen stops the walk for a moment, many times a scenario.
const SCENARIO_LIMIT = stylesTo ? 1500000 : 120000;
const servers = new Map();

async function standOrigin(name) {
  if (servers.has(name)) return servers.get(name).origin;
  const server = await createServer({
    root,
    configFile: path.join(root, stands[name]),
    logLevel: 'error',
    clearScreen: false,
    // Each stand has its own aliases, so its own cache of dependencies.
    cacheDir: path.join(root, '.vite-smoke', part === null ? name : `${name}-${part}`),
    server: { host: '127.0.0.1', port: 43210 + (part ?? 0) * 10 + servers.size, strictPort: false, hmr: false, watch: null, forwardConsole: false, fs: { strict: false } },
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

// Somebody new for every walk of a journey: the walks do not meet in the database.
let people = 0;
const newPerson = () => ({ name: 'Анна', email: `anna${people += 1}@journeys.test`, password: randomBytes(9).toString('base64url') });

/** The tester's own server behind the stand «journeys», as a journey sees it. */
function serverOf(stand) {
  const backend = servers.get(stand)?.server.journeysBackend;
  if (!backend) return null;
  const expected = [];
  backend.takeRefusals();
  backend.takeSeen();
  backend.takeDoors();
  backend.answerDoor();
  return {
    rows: (sql, params) => backend.rows(sql, params),
    // The door of another service (a letter, a payment, a push): what went there, and what it answers.
    doors: () => backend.takeDoors(),
    answer: (door, answer) => backend.answerDoor(door, answer),
    expectRefusal: (pattern) => expected.push(pattern),
    unexpected: () => backend.takeRefusals().filter((line) => !expected.some((pattern) => pattern.test(line))),
    reached: () => reachedOnServer((sql) => backend.rows(sql), backend.takeSeen()),
  };
}

async function attempt(browser, scenario, origin, shot, shotsOf = null, record = null) {
  const page = await browser.newPage();
  if (record) await page.record();
  const server = serverOf(scenario.stand);
  const steps = [];
  const watched = (on) => Object.assign(on, { styles, stand: scenario.stand, where: () => `${scenario.name} / ${steps.at(-1) ?? 'opening'}` });
  watched(page);
  // One more phone of the journey: its own storage, the same server.
  const phones = [];
  const phone = async () => { const other = watched(await browser.newPage()); phones.push(other); return other; };
  // Each step is named, so a failure says where the walk stopped.
  // With --shots every step leaves a picture: where the scenario says «look», or at its end.
  let pictured = false;
  const look = async (on = page) => {
    if (!shotsOf || pictured) return;
    pictured = true;
    await on.screenshot(path.join(shotsOf, `${String(steps.length).padStart(2, '0')}.png`)).catch(() => {});
  };
  const step = async (name, action) => {
    steps.push(name);
    pictured = false;
    await action();
    await look();
  };
  try {
    await withLimit(scenario.run({ page, step, look, open: (address, on = page) => on.goto(origin + address), server, person: newPerson(), newPerson, phone }), SCENARIO_LIMIT, 'the scenario');
    await page.check();
    for (const other of phones) await other.check();
    const refused = server?.unexpected() ?? [];
    if (refused.length) throw new Error(`the server refused: ${refused.slice(0, 3).join(' ; ')}`);
    if (record) Object.assign(record, await page.touched(), { server: await server?.reached() ?? [] });
    return null;
  } catch (error) {
    let screen = '';
    try { screen = await page.text(); await page.screenshot(shot); } catch {}
    return { message: error.message, step: steps.at(-1) ?? 'opening the stand', screen, shot, problems: [...page.problems, ...phones.flatMap((other) => other.problems), ...(server?.unexpected() ?? []).map((line) => `server refused: ${line}`)] };
  } finally {
    for (const other of phones) await other.close().catch(() => {});
    await page.close();
  }
}

const started = Date.now();
let browser;
const failures = [];
const touched = new Map();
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
    const number = `${part === null ? '' : `${part + 1}-`}${String(index + 1).padStart(2, '0')}`;
    const shot = path.join(ARTIFACTS, `${number}.png`);
    const begun = Date.now();
    const record = recording ? {} : null;
    let failure = await attempt(browser, scenario, origin, shot, args.includes('--shots') ? path.join(ARTIFACTS, 'steps', number) : null, record);
    // One more try: a deploy must not be held by a hiccup of the test machine. A second failure is a failure.
    const retried = Boolean(failure);
    const first = failure;
    if (failure) failure = await attempt(browser, scenario, origin, shot, null, record);
    if (record && !failure) touched.set(scenario.name, record);
    const seconds = ((Date.now() - begun) / 1000).toFixed(1);
    if (!failure) console.log(`ok    ${scenario.name} (${seconds}s${retried ? ', second try' : ''})`);
    else {
      failures.push({ scenario, failure });
      // One piece: the lines of two parts walked side by side do not mix.
      console.log([
        `FAIL  ${scenario.name} (${seconds}s)`,
        `      step:   ${failure.step}`,
        `      reason: ${failure.message}`,
        ...(first.step !== failure.step || first.message !== failure.message ? [`      first try: ${first.step}: ${first.message}`] : []),
        ...failure.problems.slice(0, 5).map((problem) => `      seen:   ${problem}`),
        `      screen: ${failure.screen.slice(0, 300)}`,
        `      shot:   ${path.relative(root, failure.shot)}`,
      ].join('\n'));
    }
  }
} finally {
  await browser?.close().catch(() => {});
  for (const { server } of servers.values()) await server.close().catch(() => {});
}

if (styles) console.log(`The look of ${styles.states.size} screens is kept in ${path.relative(root, styles.write())} (${styles.spent / 1000 | 0}s of reading${styles.failed ? `, ${styles.failed} not read: ${styles.lastError}` : ''}).`);
if (part !== null) {
  // The run that started this part counts and reports.
  writeFileSync(valueOf('--result'), JSON.stringify({ failed: failures.length, touched: Object.fromEntries([...touched].map(([name, walked]) => [name, { ...walked, classes: [...walked.classes] }])) }));
  process.exit(failures.length ? 1 : 0);
}
const total = ((Date.now() - started) / 1000).toFixed(0);
if (failures.length) {
  console.log(`\nThe tester found ${failures.length} broken of ${chosen.length} scenarios in ${total}s.`);
  process.exit(1);
}
if (mapping) writeMap(touched);
console.log(`\nThe tester walked ${chosen.length} scenarios in ${total}s: nothing is broken.`);
process.exit(0);
