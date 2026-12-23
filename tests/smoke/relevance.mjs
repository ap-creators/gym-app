// Which scenarios does a change concern? (Issue #213: after a change the tester walks what the
// change touches, not everything.)
//
// The map (relevance.json, written by `node tests/smoke/run.mjs --map`) says of every scenario:
//   files   the files of the app in which something ran while it was walked;
//   classes the classes that were on its screens;
//   server  the tables and the server functions its requests reached, with what those call;
//   mark    a mark of its own text.
// A change concerns a scenario when it changes one of its files, a style rule for a class that was
// on its screens, a rule of the database it reached, or the scenario itself. A file nobody ran
// (pure data) concerns those who import it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const posix = (file) => file.split(path.sep).join('/');
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const short = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

export const MAP_FILE = 'tests/smoke/relevance.json';
const JOURNEYS = 'tests/smoke/journeys';

/** Every file under a folder of the project, as paths from the root. */
export function filesUnder(root, folder, extensions) {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(path.join(root, dir))) {
      const file = `${dir}/${name}`;
      if (statSync(path.join(root, file)).isDirectory()) walk(file);
      else if (extensions.some((extension) => name.endsWith(extension))) found.push(file);
    }
  };
  if (existsSync(path.join(root, folder))) walk(folder);
  return found.sort();
}

/** The class names a style sheet speaks about. */
export function classesOf(css) {
  return new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((match) => match[1]));
}

/** The rules of a style sheet: the line each begins and ends at, and its selector (or «@media …»). */
export function rulesOf(css) {
  const rules = [];
  const stack = [];
  let line = 1, headerFrom = 0, headerLine = 1, comment = false;
  for (let at = 0; at < css.length; at += 1) {
    const char = css[at];
    if (char === '\n') line += 1;
    if (comment) { if (char === '*' && css[at + 1] === '/') { comment = false; at += 1; headerFrom = Math.max(headerFrom, at + 1); } continue; }
    if (char === '/' && css[at + 1] === '*') { comment = true; at += 1; continue; }
    if (char === '{') { stack.push({ header: css.slice(headerFrom, at).trim(), from: headerLine, inside: stack.map((outer) => outer.header) }); headerFrom = at + 1; headerLine = line; }
    else if (char === '}') { const rule = stack.pop(); if (rule) rules.push({ ...rule, to: line }); headerFrom = at + 1; headerLine = line; }
    else if (char === ';') { headerFrom = at + 1; headerLine = line; }
    else if (/\S/.test(char) && !css.slice(headerFrom, at).trim()) headerLine = line;
  }
  return rules;
}

// A rule is for a screen when one of its selectors could match there: every class the selector
// names was on that screen. «:not(.x)» asks for nothing; a selector without a class (a tag, the
// variables of the whole app) is for every screen.
const partsOf = (header) => header.replace(/:not\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '').split(',').map((part) => classesOf(part));
const styleRules = (css) => rulesOf(css).filter((rule) => !rule.header.startsWith('@') && !rule.inside.some((outer) => /^@(?:-\w+-)?(keyframes|font-face)/.test(outer)));

/** The selectors of a whole style sheet, each as the set of classes it asks for. */
export function selectorsOf(css) {
  return styleRules(css).flatMap((rule) => partsOf(rule.header));
}

/**
 * The selectors a change of a style sheet is about: those of the rules its changed lines are in.
 * `null` when a changed line is outside every rule (an import, a line between rules) or in an
 * animation: then the whole sheet counts.
 */
export function changedSelectors(css, lines) {
  const rules = styleRules(css);
  const text = css.split('\n');
  const parts = [];
  for (const [from, to] of lines) {
    for (let line = from; line <= to; line += 1) {
      if (!(text[line - 1] ?? '').trim()) continue;
      const around = rules.filter((rule) => rule.from <= line && rule.to >= line);
      if (!around.length) return null;
      parts.push(...partsOf(around.sort((a, b) => (a.to - a.from) - (b.to - b.from))[0].header));
    }
  }
  return parts;
}
export const concerns = (selectors, classes) => { const shown = new Set(classes); return selectors.find((part) => [...part].every((name) => shown.has(name))) ?? null; };

/** The changed lines of a file as git sees them: [[from, to], …] of the new text; null for a new file. */
export function changedLines(root, base, file) {
  let diff = '';
  try { diff = execFileSync('git', ['diff', '-U0', base, '--', file], { cwd: root, encoding: 'utf8' }); } catch { return null; }
  const ranges = [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map((match) => { const start = Number(match[1]); const count = match[2] === undefined ? 1 : Number(match[2]); return [Math.max(1, start), Math.max(1, start) + Math.max(count, 1) - 1]; });
  return ranges.length && !/^new file mode/m.test(diff) ? ranges : null;
}

/** Who imports whom inside src: file → the files that import it. */
export function importers(root) {
  const graph = new Map();
  for (const file of filesUnder(root, 'src', ['.js', '.jsx'])) {
    const text = read(path.join(root, file));
    const wanted = [...text.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g)].map((match) => match[1]);
    for (const specifier of wanted) {
      const base = posix(path.posix.normalize(`${path.posix.dirname(file)}/${specifier.split('?')[0]}`));
      const target = [base, `${base}.js`, `${base}.jsx`, `${base}/index.js`, `${base}/index.jsx`].find((candidate) => existsSync(path.join(root, candidate)) && statSync(path.join(root, candidate)).isFile());
      if (!target) continue;
      if (!graph.has(target)) graph.set(target, new Set());
      graph.get(target).add(file);
    }
  }
  return graph;
}

/** The mark of a scenario: its own steps and the helpers written above the list in its file; for a journey also the helpers all journeys share. */
export function markOf(scenario, sources) {
  // The same mark on every machine: the line ends of a Windows copy do not count.
  const helpers = scenario.stand === 'journeys' ? `${sources.journeys}${sources.files[scenario.file] ?? ''}` : sources.scenarios;
  return short(`${scenario.name}\n${scenario.run.toString().replace(/\r\n/g, '\n')}\n${helpers}`);
}
export function helperSources(root) {
  const plain = (text) => text.replace(/^\s*\/\/.*$/gm, '');
  const head = (file, list) => { const text = read(path.join(root, file)); return plain(text.slice(0, text.indexOf(`export const ${list} = [`))); };
  // The journeys stand one file a section (tests/smoke/journeys/): what they all share is common.mjs.
  const files = Object.fromEntries(filesUnder(root, JOURNEYS, ['.mjs']).filter((file) => !file.endsWith('/common.mjs')).map((file) => [path.posix.basename(file), head(file, 'journeys')]));
  return { scenarios: head('tests/smoke/scenarios.mjs', 'scenarios'), journeys: plain(read(path.join(root, `${JOURNEYS}/common.mjs`))), files };
}

/** The files a change touches: everything that differs from `base`, the uncommitted included. */
export function changedSince(root, base) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').map((line) => line.trim()).filter(Boolean);
  return [...new Set([...git('diff', '--name-only', base), ...git('ls-files', '--others', '--exclude-standard')])].sort();
}

// A change of the tester's own engine or of how the app is built concerns every scenario.
const EVERYTHING = [/^tests\/smoke\/(browser|run|relevance)\.mjs$/, /^tests\/ui\/(?!journeys)/, /^pnpm-lock\.yaml$/, /^vite\.config\.[cm]?js$/, /^index\.html$/, /^public\/(sw\.js|manifest\.webmanifest)$/];
// The tester's own server concerns every journey.
const EVERY_JOURNEY = [/^tests\/smoke\/(backend|database)\.mjs$/, /^tests\/ui\/journeys/, /^tests\/fixtures\/catalog-live-schema-.*\.json$/];
const DATABASE = /^supabase\/(migrations|schema)\/.*\.sql$/;

/**
 * package.json: what the app is built from concerns every scenario; a line of «scripts» (a new
 * check added to a list) concerns none. `lines` are the changed lines; without them all counts.
 */
export function onlyScripts(text, lines) {
  if (!lines?.length) return false;
  const rows = text.split('\n');
  const from = rows.findIndex((row) => /^\s*"scripts":\s*\{\s*$/.test(row));
  const to = from < 0 ? -1 : rows.findIndex((row, index) => index > from && /^\s*\},?\s*$/.test(row));
  // The lines between the braces of «scripts», numbered from one.
  return from >= 0 && to > from && lines.every(([first, last]) => first > from + 1 && last < to + 1);
}
const EXERCISE_BASE = /^data\/exercise-catalog\//;

/**
 * The scenarios a change concerns: Map(name → why). `map` is relevance.json, `changed` the paths
 * of the changed files.
 */
export function relevant({ root, scenarios, map, changed, linesOf = () => null }) {
  const chosen = new Map();
  const choose = (scenario, why) => { if (!chosen.has(scenario.name)) chosen.set(scenario.name, why); };
  const sources = helperSources(root);
  for (const scenario of scenarios) {
    const known = map[scenario.name];
    if (!known) choose(scenario, 'new: not in the map yet');
    else if (known.mark !== markOf(scenario, sources)) choose(scenario, 'the scenario itself has changed');
  }
  const graph = importers(root);
  const walkedBy = (file) => scenarios.filter((scenario) => map[scenario.name]?.files.includes(file));
  for (const file of changed) {
    if (file === 'package.json' && existsSync(path.join(root, file)) && onlyScripts(read(path.join(root, file)), linesOf(file))) continue;
    if (file === 'package.json' || EVERYTHING.some((pattern) => pattern.test(file))) { for (const scenario of scenarios) choose(scenario, file); continue; }
    if (EVERY_JOURNEY.some((pattern) => pattern.test(file))) { for (const scenario of scenarios) if (scenario.stand === 'journeys') choose(scenario, file); continue; }
    if (DATABASE.test(file) || EXERCISE_BASE.test(file)) {
      const text = EXERCISE_BASE.test(file) ? 'exercises' : existsSync(path.join(root, file)) ? read(path.join(root, file)) : '';
      const words = new Set(text.match(/[a-z_][a-z0-9_]*/g) ?? []);
      for (const scenario of scenarios) {
        const reached = (map[scenario.name]?.server ?? []).find((name) => words.has(name));
        if (reached) choose(scenario, `${file} (${reached})`);
      }
      continue;
    }
    if (!file.startsWith('src/')) continue;
    if (file.endsWith('.css')) {
      if (!existsSync(path.join(root, file))) continue;
      const css = read(path.join(root, file));
      const lines = linesOf(file);
      const selectors = (lines && changedSelectors(css, lines)) ?? selectorsOf(css);
      for (const scenario of scenarios) {
        const match = concerns(selectors, map[scenario.name]?.classes ?? []);
        if (match) choose(scenario, `${file} (${[...match].map((name) => `.${name}`).join(' ') || 'every screen'})`);
      }
      continue;
    }
    // Nothing ran in a file of pure data or of types: it concerns those who import it.
    let layer = [file];
    const visited = new Set(layer);
    while (layer.length) {
      const next = [];
      for (const current of layer) {
        const walkers = walkedBy(current);
        for (const scenario of walkers) choose(scenario, current === file ? file : `${file} (through ${current})`);
        if (!walkers.length) for (const importer of graph.get(current) ?? []) if (!visited.has(importer)) { visited.add(importer); next.push(importer); }
      }
      layer = next;
    }
  }
  return chosen;
}

/** What the requests of a journey reached in the database, with everything those functions call and the triggers of those tables. */
export async function reachedOnServer(rows, seen) {
  const bodies = new Map((await rows("select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace")).map((row) => [row.proname, row.prosrc]));
  const tables = new Set((await rows("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'")).map((row) => row.relname));
  const triggers = await rows('select c.relname as table_name, p.proname as function_name from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal');
  const reached = new Set();
  const queue = [...seen.tables, ...seen.functions];
  while (queue.length) {
    const name = queue.pop();
    if (reached.has(name)) continue;
    reached.add(name);
    if (tables.has(name)) for (const trigger of triggers) if (trigger.table_name === name) queue.push(trigger.function_name);
    for (const word of new Set((bodies.get(name) ?? '').match(/[a-z_][a-z0-9_]*/g) ?? [])) if (word !== name && (bodies.has(word) || tables.has(word))) queue.push(word);
  }
  return [...reached].sort();
}

export function readMap(root) {
  const file = path.join(root, MAP_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}
