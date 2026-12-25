// The tester's hands (issue #213): a headless Chrome or Edge driven through the DevTools
// protocol over Node's own WebSocket. No dependency, no window, no sound.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function findBrowser() {
  const candidates = [
    process.env.SMOKE_BROWSER,
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('No Chrome or Edge found. Set SMOKE_BROWSER to the browser executable.');
  return found;
}

// What the page-side helpers know: how a person finds a thing on the screen.
//   'text=Начать'   a button, link, tab or field with exactly this text or accessible name,
//                   otherwise any element whose own text is exactly this;
//   'button=Мои'    the same, but only a <button> (also a=, label=, h1=, h2=, h3=);
//   anything else   a CSS selector.
// Only what is actually displayed counts.
const PAGE_HELPERS = `(() => {
  if (window.__smoke) return;
  const norm = (value) => String(value ?? '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return false;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.02) return false;
    }
    return true;
  };
  const CONTROLS = 'button, a, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="radio"], [role="checkbox"], label, summary, input, select, textarea';
  const describe = (el) => {
    if (!el) return 'nothing';
    const name = norm(el.getAttribute?.('aria-label') || el.innerText).slice(0, 40);
    return '<' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + '>' + (name ? ' «' + name + '»' : '');
  };
  const find = (target) => {
    let list;
    const tagged = /^(button|a|label|h1|h2|h3)=(.+)$/s.exec(target);
    if (tagged) {
      const want = norm(tagged[2]);
      list = [...document.querySelectorAll(tagged[1])].filter((el) => norm(el.getAttribute('aria-label')) === want || norm(el.innerText) === want);
    } else if (target.startsWith('text=')) {
      const want = norm(target.slice(5));
      list = [...document.querySelectorAll(CONTROLS)].filter((el) => norm(el.getAttribute('aria-label')) === want || norm(el.innerText) === want || norm(el.getAttribute('placeholder')) === want);
      // The innermost one: a label around a button would otherwise win over the button.
      list = list.filter((el) => !list.some((other) => other !== el && el.contains(other)));
      if (!list.length) list = [...document.querySelectorAll('body *')].filter((el) => norm(el.innerText) === want && ![...el.children].some((child) => norm(child.innerText) === want));
    } else list = [...document.querySelectorAll(target)];
    return list.filter(visible);
  };
  const frames = (count) => new Promise((resolve) => {
    const timer = setTimeout(resolve, 400);
    const step = (left) => (left ? requestAnimationFrame(() => step(left - 1)) : (clearTimeout(timer), resolve()));
    step(count);
  });
  // A sheet that is still sliding in would be clicked where its button no longer is.
  const settle = async () => {
    const running = document.getAnimations().filter((animation) => animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime));
    await Promise.race([Promise.all(running.map((animation) => animation.finished.catch(() => {}))), new Promise((resolve) => setTimeout(resolve, 1500))]);
    await frames(2);
  };
  window.__smoke = {
    find, describe, settle,
    count: (target) => find(target).length,
    async locate(target, nth) {
      await settle();
      const el = find(target)[nth];
      if (!el) return { found: false };
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { found: true, disabled: true, what: describe(el) };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      await frames(2);
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      // A label hands its click to its field; anything else on top means a finger would miss.
      // So does a title or a picture that lets the tap through to the card under it.
      const reachable = Boolean(hit) && (el.contains(hit) || hit.closest('label')?.contains(el) || (el.tagName === 'LABEL' && el.contains(hit)) || getComputedStyle(el).pointerEvents === 'none');
      return { found: true, x, y, reachable, what: describe(el), cover: describe(hit) };
    },
    focus(target, nth) {
      const el = find(target)[nth];
      if (!el) return false;
      el.focus();
      if (typeof el.select === 'function') el.select();
      return document.activeElement === el;
    },
    choose(target, nth, option) {
      const el = find(target)[nth];
      if (!el || el.tagName !== 'SELECT') return false;
      const match = typeof option === 'number' ? el.options[option] : [...el.options].find((item) => item.value === option || norm(item.textContent) === norm(option));
      if (!match) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, match.value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    // A date, a time, a slider: a person sets them through a picker of the phone, not by typing.
    pick(target, nth, value) {
      const el = find(target)[nth];
      if (!el || el.tagName !== 'INPUT') return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value === value;
    },
    state() {
      const root = document.getElementById('root');
      // A page that is being loaded again has no body yet: that is «blank for a moment», not a failure.
      const text = norm(document.body?.innerText);
      return {
        errorScreen: Boolean(document.querySelector('.app-error-screen')),
        blank: !root || root.childElementCount === 0 || text === '',
        text: text.slice(0, 600),
      };
    },
  };
})()`;

class Connection {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiting = this.pending.get(message.id);
        if (!waiting) return;
        this.pending.delete(message.id);
        if (message.error) waiting.reject(new Error(`${waiting.method}: ${message.error.message}`));
        else waiting.resolve(message.result);
      } else for (const listener of this.listeners.get(message.sessionId || '') ?? []) listener(message.method, message.params);
    });
    socket.addEventListener('close', () => { for (const waiting of this.pending.values()) waiting.reject(new Error(`${waiting.method}: the browser closed`)); this.pending.clear(); });
  }
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(sessionId, listener) {
    const list = this.listeners.get(sessionId || '') ?? [];
    list.push(listener);
    this.listeners.set(sessionId || '', list);
  }
  off(sessionId) { this.listeners.delete(sessionId || ''); }
}

export class StepError extends Error {}

// What counts as noise in the console of a stand: nothing that a user's phone would show as broken.
const QUIET_CONSOLE = [
  /Download the React DevTools/i,
  /\[vite\]/i,
];

/** One phone-sized tab with its own storage. Every failure a person would notice lands in `problems`. */
export class Page {
  constructor(connection, sessionId, { targetId, contextId, origin, timeout }) {
    Object.assign(this, { connection, sessionId, targetId, contextId, origin, timeout });
    this.problems = [];
    this.expected = [];
    this.loads = [];
    connection.on(sessionId, (method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        const details = params.exceptionDetails;
        this.problems.push(`uncaught: ${details.exception?.description?.split('\n').slice(0, 3).join(' | ') || details.text}`);
      } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        const text = params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ').replace(/\s+/g, ' ').slice(0, 400);
        if (![...QUIET_CONSOLE, ...this.expected].some((pattern) => pattern.test(text))) this.problems.push(`console.error: ${text}`);
      } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
        // A file of the app that did not load. Fonts and pictures of other hosts are not the app's.
        const { url = '', text } = params.entry;
        // The browser asks for /favicon.ico by itself; the stands have none.
        if (url.endsWith('/favicon.ico')) return;
        if ((!url || url.startsWith(this.origin)) && !this.expected.some((pattern) => pattern.test(`${text} ${url}`))) this.problems.push(`page error: ${text} ${url}`.trim());
      } else if (method === 'Page.loadEventFired') this.loads.splice(0).forEach((resolve) => resolve());
    });
  }
  send(method, params) { return this.connection.send(method, params, this.sessionId); }

  /** A scenario that makes something fail on purpose names the console error, or the file that does not load, it expects. */
  expectError(pattern) { this.expected.push(pattern); }

  async evaluate(expression) {
    let result;
    // A stand that reloads itself drops the page under the question: ask the new page.
    for (let attempt = 0; ; attempt += 1) {
      try { result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); break; }
      catch (error) { if (attempt >= 20 || !/context|navigat|Cannot find/i.test(error.message)) throw error; await sleep(250); }
    }
    if (result.exceptionDetails && /context was destroyed|navigat/i.test(result.exceptionDetails.exception?.description || result.exceptionDetails.text || '')) return this.evaluate(expression);
    if (result.exceptionDetails) throw new StepError(`page script failed: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`);
    return result.result.value;
  }
  async smoke(call) {
    await this.evaluate(PAGE_HELPERS);
    return this.evaluate(`window.__smoke.${call}`);
  }

  async goto(url) {
    await this.collect();
    this.origin = new URL(url).origin;
    const loaded = new Promise((resolve) => this.loads.push(resolve));
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(60000)]);
    await this.until(() => this.evaluate('document.getElementById("root")?.childElementCount > 0'), 'the app to render', 60000);
    await this.check();
  }

  async until(probe, what, timeout = this.timeout) {
    const deadline = Date.now() + timeout;
    let last;
    for (;;) {
      last = await probe();
      if (last) return last;
      if (Date.now() > deadline) throw new StepError(`waited ${Math.round(timeout / 1000)}s for ${what}`);
      await sleep(100);
    }
  }

  /** The white screen and «Что-то пошло не так» are failures wherever they appear. */
  async check() {
    let state = await this.smoke('state()');
    // A page that is loading is blank for a moment; a white screen stays.
    for (let attempt = 0; state.blank && attempt < 30; attempt += 1) { await sleep(200); state = await this.smoke('state()'); }
    // For the map of what a scenario touches: the classes that are on the screen now.
    if (this.classes) for (const name of await this.evaluate(`[...new Set([...document.querySelectorAll('[class]')].flatMap((el) => [...el.classList]))]`)) this.classes.add(name);
    if (state.errorScreen) throw new StepError('the screen «Что-то пошло не так» is shown');
    if (state.blank) throw new StepError('the screen is blank');
    if (this.problems.length) throw new StepError(this.problems[0]);
  }

  /** With --styles the look of the screen is kept while it stands still (style-probe.mjs). */
  async keepLook() {
    if (!this.styles) return false;
    const began = Date.now();
    await this.styles.probe(this, this.where?.() ?? '');
    return Date.now() - began > 150;
  }

  async see(target, { timeout } = {}) {
    await this.until(() => this.smoke(`count(${JSON.stringify(target)})`), `«${target}» to appear`, timeout);
    await this.keepLook();
    await this.check();
  }
  async gone(target, { timeout } = {}) {
    await this.until(async () => (await this.smoke(`count(${JSON.stringify(target)})`)) === 0, `«${target}» to go away`, timeout);
    await this.check();
  }
  async seeText(text, { timeout } = {}) {
    await this.until(async () => (await this.evaluate('document.body?.innerText ?? ""')).replace(/\s+/g, ' ').includes(text), `the text «${text}»`, timeout);
    await this.keepLook();
    await this.check();
  }
  count(target) { return this.smoke(`count(${JSON.stringify(target)})`); }

  async locate(target, nth, timeout = this.timeout) {
    let last = { found: false };
    try {
      return await this.until(async () => {
        last = await this.smoke(`locate(${JSON.stringify(target)}, ${nth})`);
        return last.found && !last.disabled && last.reachable ? last : null;
      }, `«${target}»`, timeout);
    } catch (error) {
      if (!(error instanceof StepError)) throw error;
      if (!last.found) throw new StepError(`«${target}» is not on the screen`);
      if (last.disabled) throw new StepError(`${last.what} is disabled`);
      throw new StepError(`${last.what} is covered by ${last.cover}: a finger would miss it`);
    }
  }

  /** A real press at the middle of the element, the way a finger lands. */
  async click(target, { nth = 0, timeout } = {}) {
    let { x, y } = await this.locate(target, nth, timeout);
    // Reading a new screen takes a moment: the place of the button is found again after it.
    if (await this.keepLook()) ({ x, y } = await this.locate(target, nth, timeout));
    const mouse = (type, extra = {}) => this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
    await mouse('mouseMoved', { button: 'none', clickCount: 0 });
    await mouse('mousePressed');
    await mouse('mouseReleased');
    await sleep(60);
    await this.check();
  }

  /** Typed the way a keyboard does it: the field gets its input events. */
  async fill(target, value, { nth = 0 } = {}) {
    await this.click(target, { nth });
    if (!(await this.smoke(`focus(${JSON.stringify(target)}, ${nth})`))) throw new StepError(`«${target}» did not take the focus`);
    await this.send('Input.insertText', { text: String(value) });
    await sleep(60);
    await this.check();
  }

  async choose(target, option, { nth = 0 } = {}) {
    await this.locate(target, nth);
    await this.keepLook();
    if (!(await this.smoke(`choose(${JSON.stringify(target)}, ${nth}, ${JSON.stringify(option)})`))) throw new StepError(`«${target}» has no option «${option}»`);
    await sleep(60);
    await this.check();
  }

  /** From now on the page notes which files of the app run and which classes come on the screen (run.mjs --map). */
  async record() {
    this.classes = new Set();
    this.ran = new Set();
    await this.send('Profiler.enable');
    await this.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
  }
  // A page that is left takes its notes with it: they are collected before every leaving.
  async collect() {
    if (!this.ran) return;
    const { result } = await this.send('Profiler.takePreciseCoverage').catch(() => ({ result: [] }));
    const files = this.ran;
    for (const script of result) {
      let pathname = '';
      try { pathname = decodeURIComponent(new URL(script.url).pathname); } catch { continue; }
      if (!/^\/src\/.*\.jsx?$/.test(pathname)) continue;
      // The first entry is the file being loaded, and every file of the app loads. A file is
      // touched when something inside it ran.
      if (script.functions.slice(1).some((fn) => fn.ranges[0]?.count > 0)) files.add(pathname.slice(1));
    }
  }
  async touched() {
    await this.collect();
    return { files: [...this.ran].sort(), classes: [...this.classes] };
  }

  /** The value of a date, time or slider field, set the way the phone's picker sets it. */
  async pick(target, value, { nth = 0 } = {}) {
    await this.locate(target, nth);
    await this.keepLook();
    if (!(await this.smoke(`pick(${JSON.stringify(target)}, ${nth}, ${JSON.stringify(String(value))})`))) throw new StepError(`«${target}» did not take the value «${value}»`);
    await sleep(60);
    await this.check();
  }

  /** A photo or a video chosen from the phone: the file goes to the (usually hidden) file field. */
  async attach(selector, file) {
    await this.until(() => this.evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`), `the file field «${selector}»`);
    const { result } = await this.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` });
    await this.send('DOM.setFileInputFiles', { files: [file], objectId: result.objectId });
    await sleep(120);
    await this.check();
  }

  /** The person closes the app and opens it again: the same address, the same storage. */
  async reload() {
    await this.collect();
    const loaded = new Promise((resolve) => this.loads.push(resolve));
    await this.send('Page.reload', {});
    await Promise.race([loaded, sleep(60000)]);
    await this.until(() => this.evaluate('document.getElementById("root")?.childElementCount > 0'), 'the app to render', 60000);
    await this.check();
  }

  async text() { return (await this.smoke('state()')).text; }

  async screenshot(file) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, 'base64'));
  }

  async close() {
    this.connection.off(this.sessionId);
    await this.connection.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
    await this.connection.send('Target.disposeBrowserContext', { browserContextId: this.contextId }).catch(() => {});
  }
}

export async function launchBrowser({ timeout = 8000 } = {}) {
  const executable = findBrowser();
  const profile = mkdtempSync(path.join(os.tmpdir(), 'gym-smoke-'));
  const child = spawn(executable, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-gpu', '--hide-scrollbars',
    '--disable-background-networking', '--disable-sync', '--disable-extensions',
    // GitHub's Linux runners do not let Chrome build its sandbox.
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    'about:blank',
  ], { stdio: 'ignore' });
  // Runs beside other work on a laptop: it yields to everything else there.
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}

  const portFile = path.join(profile, 'DevToolsActivePort');
  // Edge 157 on Windows hands the browser over to another process: the one started here leaves
  // with code 0 before the port file is written, and the browser goes on. Only a failure ends the wait.
  for (let attempt = 0; !existsSync(portFile); attempt += 1) {
    if (attempt > 300 || (child.exitCode !== null && child.exitCode !== 0)) { child.kill(); throw new Error(`The browser did not start: ${executable}`); }
    await sleep(100);
  }
  await sleep(100);
  const [port, wsPath] = readFileSync(portFile, 'utf8').trim().split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', () => reject(new Error('No connection to the browser')), { once: true }); });
  const connection = new Connection(socket);

  return {
    executable,
    /** A new phone: 375 × 667, its own storage, nothing left of the previous scenario. */
    async newPage() {
      const { browserContextId } = await connection.send('Target.createBrowserContext', { disposeOnDetach: true });
      const { targetId } = await connection.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await connection.send('Target.attachToTarget', { targetId, flatten: true });
      const page = new Page(connection, sessionId, { targetId, contextId: browserContextId, origin: '', timeout });
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Log.enable');
      await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
      await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_HELPERS });
      return page;
    },
    async close() {
      await connection.send('Browser.close').catch(() => {});
      // A process that has already left sends no «exit»: the profile is removed with retries below.
      if (child.exitCode === null) await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(5000)]);
      if (child.exitCode === null) child.kill();
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); }
      }
    },
  };
}
