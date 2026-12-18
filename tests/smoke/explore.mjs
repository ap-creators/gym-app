// A look at a stand without writing a scenario: does some actions and prints what is on the screen
// (every control with its class, label and text). It is how the next scenario or journey gets written.
//   node tests/smoke/explore.mjs <stand> <address> [action ...]
//   node tests/smoke/explore.mjs journeys /tests/ui/app.html "click:text=Регистрация" dump
// Actions: click:<target>[@n]   fill:<target>[@n]=<text>   choose:<select>[@n]=<option>   pick:<field>=<value>
//          attach:<file field>=<file of the project>   wait:<ms>   reload   dump   text   shot:<name>
//          eval:<script of the page>   sql:<query to the tester's own database>   seen (what its server refused)
//          @<file> — the actions written in a file, one per line
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { stands } from './scenarios.mjs';
const root = fileURLToPath(new URL('../..', import.meta.url));
process.env.VITE_EXERCISE_CATALOG_V2 ??= 'true';
process.env.VITE_EXERCISE_RESULTS_V2 ??= 'true';
import { readFileSync } from 'node:fs';
const [stand, address, ...given] = process.argv.slice(2);
// «@file» stands for the actions written in a file, one per line.
const actions = given.flatMap((item) => (item.startsWith('@') ? readFileSync(item.slice(1), 'utf8').split(/\r?\n/).filter(Boolean) : [item]));
const server = await createServer({ root, configFile: path.join(root, stands[stand]), logLevel: 'error', cacheDir: path.join(root, '.vite-smoke', stand), server: { host: '127.0.0.1', port: 43310, strictPort: false, hmr: false, watch: null, fs: { strict: false } } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await launchBrowser();
const page = await browser.newPage();
const dump = async (label) => {
  const data = await page.evaluate(`(() => { const norm = (v) => String(v ?? '').replace(/\\s+/g, ' ').trim(); const vis = (el) => window.__smoke.find('*').includes(el); const all = window.__smoke.find('button, a, [role="button"], [role="tab"], input, select, textarea, h1, h2, h3, [role="dialog"], [role="alert"], [role="status"]'); return all.map((el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + (el.disabled ? ' [disabled]' : '') + (el.getAttribute('aria-label') ? ' aria=«' + el.getAttribute('aria-label') + '»' : '') + (el.getAttribute('placeholder') ? ' ph=«' + el.getAttribute('placeholder') + '»' : '') + (el.type && el.tagName === 'INPUT' ? ' type=' + el.type : '') + ' :: ' + norm(el.innerText || el.value).slice(0, 70)); })()`);
  console.log(`\n=== ${label} ===\n` + data.join('\n'));
};
try {
  await page.goto(origin + address);
  await new Promise((r) => setTimeout(r, 800));
  for (const action of actions) {
    const [kind, ...rest] = action.split(':');
    const arg = rest.join(':');
    const at = /@(\d+)$/.exec(arg); const target = at ? arg.slice(0, at.index) : arg; const nth = at ? Number(at[1]) : 0;
    if (kind === 'click') await page.click(target, { nth });
    else if (kind === 'choose') { const cut = arg.lastIndexOf('='); const t = /^(.*?)(?:@(\d+))?$/.exec(arg.slice(0, cut)); await page.choose(t[1], arg.slice(cut + 1), { nth: Number(t[2] ?? 0) }); }
    else if (kind === 'sql') console.log('\nSQL ' + arg + '\n' + JSON.stringify(await server.journeysBackend.rows(arg), null, 1).slice(0, 3000));
    else if (kind === 'seen') console.log('\nREFUSED\n' + server.journeysBackend.takeRefusals().join('\n').slice(0, 4000));
    else if (kind === 'reload') { await page.reload(); await new Promise((r) => setTimeout(r, 1500)); }
    else if (kind === 'pick') { const cut = arg.lastIndexOf('='); await page.pick(arg.slice(0, cut), arg.slice(cut + 1)); }
    else if (kind === 'attach') { const cut = arg.lastIndexOf('='); await page.attach(arg.slice(0, cut), path.join(root, arg.slice(cut + 1))); }
    else if (kind === 'eval') console.log('\nEVAL ' + JSON.stringify(await page.evaluate(arg)));
    else if (kind === 'fill') { const cut = arg.lastIndexOf('='); const t = /^(.*?)(?:@(\d+))?$/.exec(arg.slice(0, cut)); await page.fill(t[1], arg.slice(cut + 1), { nth: Number(t[2] ?? 0) }); }
    else if (kind === 'wait') await new Promise((r) => setTimeout(r, Number(arg)));
    else if (kind === 'dump') await dump(`after ${actions.slice(0, actions.indexOf(action)).join(' → ') || 'open'}`);
    else if (kind === 'text') console.log('\nTEXT: ' + await page.text());
    else if (kind === 'shot') await page.screenshot(path.join(root, '.smoke-artifacts', arg + '.png'));
  }
  if (!actions.includes('dump')) await dump('end');
} catch (error) {
  console.log('STOPPED: ' + error.message + '\nproblems: ' + page.problems.join('\n'));
  if (server.journeysBackend) console.log('REFUSED\n' + server.journeysBackend.takeRefusals().join('\n').slice(0, 4000));
  try { await dump('at failure'); console.log('\nTEXT: ' + await page.text()); } catch {}
} finally {
  await browser.close(); await server.close();
}
process.exit(0);
