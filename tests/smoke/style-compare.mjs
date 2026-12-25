// Do two walks of the tester show the same look? (Issue #210: the style sheets are put in order, and
// no screen may change.) Each walk is a folder written by `run.mjs --styles`; a screen that both walks
// reached is the same when every element of it has the same computed style, in the light theme and in
// the dark one.
//
//   node tests/smoke/style-compare.mjs <before> <after> [--show 40] [--winners]
//
// --winners also lists where another declaration now wins with the same result: of interest only
// while rules are being moved, not rewritten.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** A walk put together from the parts that were walked side by side. */
export function loadWalk(folder) {
  const walk = { states: new Map(), styles: {}, paths: {}, groups: new Set(), rules: {}, used: new Set(), fonts: {}, failed: 0 };
  for (const name of readdirSync(folder).filter((file) => /^styles.*\.json$/.test(file)).sort()) {
    const part = JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
    // A screen is told by its structure. The second half of its name is the list of the loaded parts of the
    // app, sheets among them: a change that moves the sheets changes that list on every screen.
    for (const [name, state] of Object.entries(part.states)) { const key = name.slice(0, name.lastIndexOf('-')); if (!walk.states.has(key)) walk.states.set(key, state); }
    Object.assign(walk.styles, part.styles);
    Object.assign(walk.paths, part.paths);
    for (const group of part.groups) walk.groups.add(group);
    for (const [id, rule] of Object.entries(part.rules)) walk.rules[id] ??= rule;
    for (const id of part.used) walk.used.add(id);
    for (const [facts, entry] of Object.entries(part.fonts)) {
      const kept = walk.fonts[facts] ??= { count: 0, where: {} };
      kept.count += entry.count;
      for (const [place, text] of Object.entries(entry.where)) kept.where[place] ??= text;
    }
    walk.failed += part.failed;
  }
  return walk;
}

const parse = (text) => {
  const map = new Map();
  // «prop:value;prop:value;»: a «;» inside a value is never followed at once by the name of a property.
  for (const entry of text.split(/;(?=-{0,2}[A-Za-z][\w-]*:|$)/)) { const colon = entry.indexOf(':'); if (colon > 0) map.set(entry.slice(0, colon), entry.slice(colon + 1)); }
  return map;
};

export function compare(before, after) {
  const result = { both: 0, onlyBefore: 0, onlyAfter: 0, elements: 0, themes: { light: 0, dark: 0 }, computed: new Map(), winners: new Map(), shape: 0 };
  for (const key of after.states.keys()) if (!before.states.has(key)) result.onlyAfter += 1;
  for (const [key, was] of before.states) {
    const now = after.states.get(key);
    if (!now) { result.onlyBefore += 1; continue; }
    result.both += 1;
    for (const theme of ['light', 'dark']) {
      if (!was[theme] || !now[theme]) continue;
      if (was[theme].computed.length !== now[theme].computed.length) { result.shape += 1; continue; }
      result.themes[theme] += 1;
      for (const kind of ['computed', 'winners']) {
        const a = was[theme][kind], b = now[theme][kind];
        for (let at = 0; at < a.length; at += 1) {
          if (kind === 'computed') result.elements += 1;
          if (a[at] === b[at]) continue;
          const old = parse(before.styles[a[at]] ?? ''), fresh = parse(after.styles[b[at]] ?? '');
          const where = before.paths[was[theme].paths[at]] ?? '?';
          for (const prop of new Set([...old.keys(), ...fresh.keys()])) {
            if (old.get(prop) === fresh.get(prop)) continue;
            const name = `${where} | ${prop} | ${old.get(prop)} -> ${fresh.get(prop)} | ${theme}`;
            const entry = result[kind].get(name) ?? result[kind].set(name, { where, prop, was: old.get(prop), now: fresh.get(prop), theme, count: 0, screen: was.where }).get(name);
            entry.count += 1;
          }
        }
      }
    }
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [beforeAt, afterAt] = process.argv.slice(2);
  const show = Number(process.argv[process.argv.indexOf('--show') + 1]) || 40;
  const before = loadWalk(beforeAt), after = loadWalk(afterAt);
  const result = compare(before, after);
  console.log(`Screens: ${before.states.size} before, ${after.states.size} after, ${result.both} in both (${result.onlyBefore} only before, ${result.onlyAfter} only after${result.shape ? `, ${result.shape} of another shape` : ''}).`);
  console.log(`Compared: ${result.themes.light} screens in the light theme and ${result.themes.dark} in the dark one, ${result.elements} elements.`);
  const list = (map, title) => {
    const entries = [...map.values()].sort((a, b) => b.count - a.count);
    console.log(`\n${title}: ${entries.length}`);
    for (const entry of entries.slice(0, show)) console.log(`  ${entry.count}× ${entry.where}\n      ${entry.prop}: ${String(entry.was).slice(0, 90)} -> ${String(entry.now).slice(0, 90)}  [${entry.theme}; ${entry.screen}]`);
  };
  list(result.computed, 'Elements whose style differs');
  if (process.argv.includes('--winners')) list(result.winners, 'Another declaration wins');
  if (!result.computed.size) console.log('\nThe look is the same on every screen both walks reached.');
  process.exit(result.computed.size ? 1 : 0);
}
