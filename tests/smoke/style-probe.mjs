// The look of every screen the tester walks, as numbers (issue #210): the style every element ends up
// with in the light and in the dark theme, the declaration that wins for every property, and the
// sizes of text that are really on the screen. Two walks, before and after a change of the style
// sheets, are compared by `tests/smoke/style-compare.mjs`: a screen looks the same when every element
// of it has the same style.
//
//   node tests/smoke/run.mjs --styles <folder>     the walk leaves <folder>/styles[-part].json
//
// A screen is recognised by its structure (tags, classes, the attributes and states the style sheets
// ask about), not by its text, so the walks need not show the same numbers and dates.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Runs in the page. Everything between the two themes happens in one task: the app sees no change. */
export const PROBE_SOURCE = `(() => {
  if (window.__styleProbe) return;
  try { performance.setResourceTimingBufferSize(20000); } catch {}
  const hash = (text) => {
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < text.length; i += 1) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) + a | 0; }
    return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
  };
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'HEAD', 'NOSCRIPT', 'BASE']);
  // The attributes the style sheets ask about, and the ones that give an element its size.
  const VALUED = ['type', 'role', 'aria-selected', 'aria-pressed', 'aria-invalid', 'aria-hidden', 'aria-expanded', 'aria-disabled', 'aria-current', 'aria-checked', 'disabled', 'hidden', 'open', 'readonly', 'multiple', 'width', 'height', 'size', 'rows', 'cols', 'dir', 'style'];
  const STATES = [':hover', ':focus', ':focus-visible', ':active', ':checked', ':disabled', ':placeholder-shown', ':invalid'];
  const DYNAMIC = /:(hover|active|focus-visible|focus-within|focus|checked|disabled|enabled|placeholder-shown|invalid|valid)(?![\\w-])/g;
  const PSEUDO_ELEMENT = /(::[a-z-]+(\\([^)]*\\))?|:(before|after|first-line|first-letter))((:[a-z-]+(\\([^)]*\\))?)*)$/i;
  const USED_VALUES = new Set(['width', 'height', 'inline-size', 'block-size', 'top', 'left', 'right', 'bottom', 'inset-block-start', 'inset-block-end', 'inset-inline-start', 'inset-inline-end', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'margin-block-start', 'margin-block-end', 'margin-inline-start', 'margin-inline-end', 'transform-origin', 'perspective-origin']);
  const kebab = (name) => name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());

  const split = (text) => {
    const parts = []; let depth = 0, quote = '', from = 0;
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i];
      if (quote) { if (c === '\\\\') i += 1; else if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') depth += 1;
      else if (c === ')' || c === ']') depth -= 1;
      else if (c === ',' && depth === 0) { parts.push(text.slice(from, i).trim()); from = i + 1; }
    }
    parts.push(text.slice(from).trim());
    return parts.filter(Boolean);
  };
  // [ids, classes, types] of one complex selector.
  const specificity = (selector) => {
    const total = [0, 0, 0];
    const add = (other) => { total[0] += other[0]; total[1] += other[1]; total[2] += other[2]; };
    const most = (list) => split(list).map(specificity).reduce((best, next) => (next[0] - best[0] || next[1] - best[1] || next[2] - best[2]) > 0 ? next : best, [0, 0, 0]);
    const ident = /^-?[_a-zA-Z\\u00a0-\\uffff\\\\][-\\w\\u00a0-\\uffff\\\\]*/;
    let i = 0, start = true;
    while (i < selector.length) {
      const c = selector[i];
      const rest = selector.slice(i);
      if (c === '#') { total[0] += 1; i += 1 + (rest.slice(1).match(ident)?.[0].length ?? 0); start = false; }
      else if (c === '.') { total[1] += 1; i += 1 + (rest.slice(1).match(ident)?.[0].length ?? 0); start = false; }
      else if (c === '[') { let depth = 0, j = i, quote = ''; for (; j < selector.length; j += 1) { const d = selector[j]; if (quote) { if (d === quote) quote = ''; } else if (d === '"' || d === "'") quote = d; else if (d === '[') depth += 1; else if (d === ']') { depth -= 1; if (!depth) break; } } total[1] += 1; i = j + 1; start = false; }
      else if (c === ':') {
        const double = selector[i + 1] === ':';
        const name = selector.slice(i + (double ? 2 : 1)).match(/^[-\\w]+/)?.[0] ?? '';
        let j = i + (double ? 2 : 1) + name.length;
        let inner = null;
        if (selector[j] === '(') { let depth = 0, k = j; for (; k < selector.length; k += 1) { if (selector[k] === '(') depth += 1; else if (selector[k] === ')') { depth -= 1; if (!depth) break; } } inner = selector.slice(j + 1, k); j = k + 1; }
        const lower = name.toLowerCase();
        if (double || ['before', 'after', 'first-line', 'first-letter'].includes(lower)) total[2] += 1;
        else if (lower === 'where') { /* nothing */ }
        else if (['is', 'not', 'has', 'matches'].includes(lower)) add(most(inner ?? ''));
        else if (lower === 'nth-child' || lower === 'nth-last-child') { total[1] += 1; const of = (inner ?? '').split(/\\sof\\s/)[1]; if (of) add(most(of)); }
        else total[1] += 1;
        i = j; start = false;
      }
      else if (c === '*') { i += 1; start = false; }
      else if (/[\\s>+~]/.test(c)) { i += 1; start = true; }
      else { const word = rest.match(ident)?.[0]; if (word) { if (start) total[2] += 1; i += word.length; start = false; } else i += 1; }
    }
    return total;
  };

  // Every rule of every sheet in the order of the cascade, read once per set of sheets.
  let table = null, tableKey = '';
  const fileOf = (sheet) => {
    const id = sheet.ownerNode?.getAttribute?.('data-vite-dev-id') || sheet.href || '';
    return id ? id.split(/[\\\\/]/).pop().split('?')[0] : 'inline-sheet';
  };
  const readRules = () => {
    const sheets = [...document.styleSheets].filter((sheet) => !sheet.ownerNode?.hasAttribute?.('data-style-probe'));
    const key = sheets.map((sheet) => { try { return fileOf(sheet) + ':' + sheet.cssRules.length; } catch { return 'closed'; } }).join('|');
    if (key === tableKey) return table;
    const rules = [];
    const counts = new Map();
    const walk = (list, file, media) => {
      for (const rule of list) {
        if (rule instanceof CSSStyleRule) {
          const ordinal = counts.get(file) ?? 0; counts.set(file, ordinal + 1);
          const style = rule.style;
          const block = style.cssText.replace(/\\s*!important/g, '');
          const declarations = [];
          for (let i = 0; i < style.length; i += 1) { const prop = style[i]; declarations.push([prop, style.getPropertyValue(prop) || '@' + block, style.getPropertyPriority(prop) === 'important']); }
          const selectors = split(rule.selectorText).map((text) => {
            const tail = text.match(PSEUDO_ELEMENT);
            const pseudo = tail ? tail[1].toLowerCase().replace(/^:(?!:)/, '::') : '';
            const base = (tail ? text.slice(0, tail.index) + (tail[4] ?? '') : text).trim() || '*';
            const dynamic = [...new Set(base.match(DYNAMIC) ?? [])];
            return { base: /[>+~]$/.test(base) ? base + ' *' : base, pseudo, spec: specificity(text), dynamic };
          });
          rules.push({ id: file + '#' + ordinal, order: rules.length, media, selectors, declarations, text: rule.selectorText });
        } else if (rule instanceof CSSMediaRule) walk(rule.cssRules, file, [...media, rule.conditionText]);
        else if (rule.cssRules && !(rule instanceof CSSKeyframesRule)) walk(rule.cssRules, file, media);
      }
    };
    for (const sheet of sheets) { let list; try { list = sheet.cssRules; } catch { continue; } if (sheet.media.length && !matchMedia(sheet.media.mediaText).matches) continue; walk(list, fileOf(sheet), []); }
    const props = new Set();
    for (const rule of rules) for (const [prop] of rule.declarations) if (!prop.startsWith('--')) props.add(prop);
    table = { rules, props: [...props].sort(), files: [...counts.keys()] };
    tableKey = key;
    return table;
  };

  const sentCompany = new Set();
  const sentStyles = new Set(), sentGroups = new Set(), sentPaths = new Set(), sentRules = new Set(), sentUsed = new Set();
  const variantsOf = (selector, dynamic) => {
    // Each state the selector asks about, taken as true and as false.
    if (!dynamic.length || dynamic.length > 3) return [selector.replace(DYNAMIC, ':is(*)')];
    const list = [];
    for (let mask = 0; mask < 1 << dynamic.length; mask += 1) list.push(selector.replace(DYNAMIC, (name) => (mask >> dynamic.indexOf(name) & 1 ? ':is(*)' : ':not(*)')));
    return list;
  };

  /** One theme: the computed style and the winning declarations of every element and its ::before, ::after, ::placeholder. */
  const measure = (elements, index, masked, fresh) => {
    const { rules, props } = readRules();
    // The sheets themselves, once: every rule with its selector and its declarations as the browser reads them.
    for (const rule of rules) if (!sentRules.has(rule.id)) { sentRules.add(rule.id); fresh.rules[rule.id] = [rule.text, rule.media.join(' and '), rule.declarations]; }
    // The rules of every element (and pseudo-element): [rule, specificity, could apply only in another state, which of its selectors].
    const matched = new Map();
    const note = (el, pseudo, rule, spec, dynamic, which) => {
      const at = index.get(el);
      if (at === undefined) return;
      const key = at + pseudo;
      let list = matched.get(key);
      if (!list) matched.set(key, list = []);
      const last = list[list.length - 1];
      if (last && last[0] === rule) {
        // A selector that applies now outweighs one that only could.
        if (!dynamic && last[2]) { last[1] = spec; last[2] = false; last[3] = [which]; }
        else if (dynamic === last[2]) { if (cmp(spec, last[1]) > 0) last[1] = spec; last[3].push(which); }
      } else list.push([rule, spec, dynamic, [which]]);
    };
    const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    for (const rule of rules) {
      const live = rule.media.every((condition) => matchMedia(condition).matches);
      for (let which = 0; which < rule.selectors.length; which += 1) {
        const selector = rule.selectors[which];
        let now = [];
        if (live) { try { now = document.querySelectorAll(selector.base); } catch { continue; } for (const el of now) note(el, selector.pseudo, rule, selector.spec, false, which); }
        if (!live || selector.dynamic.length) {
          const seen = new Set(now);
          for (const variant of variantsOf(selector.base, selector.dynamic)) { let could = []; try { could = document.querySelectorAll(variant); } catch { continue; } for (const el of could) if (!seen.has(el)) { seen.add(el); note(el, selector.pseudo, rule, selector.spec, true, which); } }
        }
      }
    }
    const computed = [], winners = [], paths = [];
    const groups = [];
    const emit = (el, at, pseudo, path) => {
      const mask = masked.get(at + pseudo);
      let text = '';
      if (!pseudo) { const map = el.computedStyleMap(); for (const prop of props) text += prop + ':' + (mask?.has(prop) ? '~' : String(map.get(prop))) + ';'; }
      else { const style = getComputedStyle(el, pseudo); for (const prop of props) if (!USED_VALUES.has(prop)) text += prop + ':' + (mask?.has(prop) ? '~' : style.getPropertyValue(prop)) + ';'; }
      const list = (matched.get(at + pseudo) ?? []).slice().sort((x, y) => cmp(x[1], y[1]) || x[0].order - y[0].order);
      const best = new Map(), contenders = new Map();
      for (const [rule, spec, dynamic, which] of list) {
        if (!dynamic && !sentUsed.has(rule.id)) { sentUsed.add(rule.id); fresh.used.push(rule.id); }
        for (const [prop, value, important] of rule.declarations) {
        let all = contenders.get(prop); if (!all) contenders.set(prop, all = []);
        all.push(rule.id + (important ? ':i' : ':n') + (dynamic ? ':d:' : ':s:') + spec.join('.') + ':' + which.join('+'));
        if (dynamic) continue;
        const current = best.get(prop);
        if (!current || important || !current[1]) best.set(prop, [value, important]);
      } }
      if (!pseudo && el.style.length) for (let i = 0; i < el.style.length; i += 1) {
        const prop = el.style[i], important = el.style.getPropertyPriority(prop) === 'important';
        let all = contenders.get(prop); if (!all) contenders.set(prop, all = []);
        all.push('inline' + (important ? ':i' : ':n') + ':s:9.9.9:0');
        const current = best.get(prop);
        if (!current || important || !current[1]) best.set(prop, [el.style.getPropertyValue(prop), important]);
      }
      let won = '';
      for (const prop of [...best.keys()].sort()) won += prop + ':' + best.get(prop)[0] + ';';
      for (const [prop, all] of contenders) if (all.length > 1) { const group = prop + '|' + all.join(','); if (!sentGroups.has(group)) { sentGroups.add(group); groups.push(group); } }
      const push = (bucket, value) => { const id = hash(value); if (!sentStyles.has(id)) { sentStyles.add(id); fresh.styles[id] = value; } bucket.push(id); };
      push(computed, text); push(winners, won);
      const pathId = hash(path + pseudo); if (!sentPaths.has(pathId)) { sentPaths.add(pathId); fresh.paths[pathId] = path + pseudo; } paths.push(pathId);
    };
    elements.forEach((el, at) => {
      // The classes one element carries together.
      if (el.classList.length > 1) { const together = [...el.classList].sort().join(' '); if (!sentCompany.has(together)) { sentCompany.add(together); fresh.company.push(together); } }
      const name = (node) => node.tagName.toLowerCase() + (typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\\s+/).join('.') : '');
      let path = name(el);
      for (let up = el.parentElement, left = 2; up && left; up = up.parentElement, left -= 1) path = name(up) + ' > ' + path;
      emit(el, at, '', path);
      for (const pseudo of ['::before', '::after']) { const content = getComputedStyle(el, pseudo).content; if (content && content !== 'none' && content !== 'normal') emit(el, at, pseudo, path); }
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') emit(el, at, '::placeholder', path);
    });
    return { computed, winners, paths, groups };
  };

  const elementsOf = () => [document.documentElement, ...document.querySelectorAll('body, body *')].filter((el) => !SKIP.has(el.tagName));

  window.__styleProbe = {
    /** Which screen this is: its structure, the states the sheets ask about, the parts of the app that are loaded. */
    key() {
      const elements = elementsOf();
      const states = STATES.map((state) => { try { return new Set(document.querySelectorAll(state)); } catch { return new Set(); } });
      let text = innerWidth + 'x' + innerHeight + '|' + (document.documentElement.getAttribute('data-theme') || '') + '|';
      for (const el of elements) {
        let depth = 0; for (let up = el.parentElement; up; up = up.parentElement) depth += 1;
        let bits = 0; states.forEach((set, at) => { if (set.has(el)) bits |= 1 << at; });
        let own = false; for (const node of el.childNodes) if (node.nodeType === 3 && node.nodeValue.trim()) { own = true; break; }
        let attrs = '';
        for (const attr of el.attributes) { const name = attr.name; if (name === 'class') continue; attrs += VALUED.includes(name) || name.startsWith('data-') && attr.value.length < 24 && !/\\d{3}/.test(attr.value) ? name + '=' + attr.value + ';' : name + ';'; }
        text += depth + el.tagName + '.' + (typeof el.className === 'string' ? el.className.trim().split(/\\s+/).sort().join('.') : el.getAttribute('class') || '') + '[' + attrs + ']' + bits + (own ? 't' : '') + '\\n';
      }
      const loaded = [...new Set(performance.getEntriesByType('resource').map((entry) => { try { return new URL(entry.name).pathname; } catch { return ''; } }).filter((name) => /^\\/src\\/.*\\.jsx?$/.test(name)))].sort();
      return hash(text) + '-' + hash(loaded.join('|'));
    },
    /** The whole look of the screen in both themes, and the sizes of the text on it. */
    run() {
      const fresh = { styles: {}, paths: {}, rules: {}, used: [], company: [] };
      const elements = elementsOf();
      const index = new Map(elements.map((el, at) => [el, at]));
      // A property that is moving right now has no value to compare.
      const masked = new Map();
      let transitions = 0;
      for (const animation of document.getAnimations()) {
        const target = animation.effect?.target; if (!target || !index.has(target)) continue;
        if (animation instanceof CSSTransition && animation.playState === 'running') transitions += 1;
        const key = index.get(target) + (animation.effect.pseudoElement || '');
        let set = masked.get(key); if (!set) masked.set(key, set = new Set());
        try { for (const frame of animation.effect.getKeyframes()) for (const name of Object.keys(frame)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(name)) set.add(kebab(name)); } catch {}
      }
      const root = document.documentElement;
      const theme = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const result = { theme, count: elements.length, [theme]: measure(elements, index, masked, fresh) };
      // The other theme, with nothing gliding from one colour to another; skipped while something glides by itself.
      if (!transitions) {
        const still = document.createElement('style');
        still.setAttribute('data-style-probe', '');
        still.textContent = '*,*::before,*::after{transition:none!important}';
        document.head.appendChild(still);
        const other = theme === 'dark' ? 'light' : 'dark';
        const frozen = new Map(masked);
        for (const [key, set] of frozen) frozen.set(key, new Set(set));
        const had = root.getAttribute('data-theme');
        root.setAttribute('data-theme', other);
        try {
          const quiet = { get: (key) => ({ has: (prop) => prop.startsWith('transition') || Boolean(frozen.get(key)?.has(prop)) }) };
          result[other] = measure(elements, index, quiet, fresh);
        } finally {
          if (had === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', had);
          void getComputedStyle(root).color;
          still.remove();
        }
      }
      // Text a person reads: its size, weight, capitals and alignment.
      const fonts = {};
      for (const el of elements) {
        let own = '';
        for (const node of el.childNodes) if (node.nodeType === 3 && node.nodeValue.trim()) own += node.nodeValue.trim() + ' ';
        if (!own && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) own = el.value || el.placeholder || '';
        if (!own.trim()) continue;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.opacity === '0') continue;
        const facts = [style.fontSize, Number(style.fontWeight) > 700 ? 'weight ' + style.fontWeight : '', style.textTransform === 'uppercase' ? 'capitals' : '', style.textAlign === 'justify' ? 'justified' : ''].filter(Boolean).join(' ');
        const where = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + (el.parentElement ? ' in ' + el.parentElement.tagName.toLowerCase() + (typeof el.parentElement.className === 'string' && el.parentElement.className.trim() ? '.' + el.parentElement.className.trim().split(/\\s+/).join('.') : '') : '');
        const entry = fonts[facts] ??= { count: 0, where: {} };
        entry.count += 1;
        if (Object.keys(entry.where).length < 40) entry.where[where] ??= own.trim().slice(0, 40);
      }
      return { ...result, fresh, fonts, files: readRules().files };
    },
  };
})()`;

/** Keeps what the walk saw, one entry per screen, and writes it when the walk ends. */
export class StyleRecorder {
  constructor(folder, part) {
    this.file = path.join(folder, part === null ? 'styles.json' : `styles-${part}.json`);
    this.states = new Map();
    this.styles = {};
    this.paths = {};
    this.groups = new Set();
    this.rules = {};
    this.used = new Set();
    this.company = new Set();
    this.fonts = {};
    this.files = new Set();
    this.failed = 0;
    this.spent = 0;
  }

  /** Called while the page stands still: before a tap and after a thing has appeared. */
  async probe(page, where) {
    const began = Date.now();
    try {
      await page.evaluate(PROBE_SOURCE);
      // Nothing is read while a sheet is still sliding in.
      await page.smoke('settle()');
      const key = `${page.stand ?? ''}:${await page.evaluate('window.__styleProbe.key()')}`;
      if (this.states.has(key)) return;
      const seen = await page.evaluate('window.__styleProbe.run()');
      Object.assign(this.styles, seen.fresh.styles);
      Object.assign(this.paths, seen.fresh.paths);
      for (const [id, rule] of Object.entries(seen.fresh.rules)) this.rules[id] ??= rule;
      for (const id of seen.fresh.used) this.used.add(id);
      for (const together of seen.fresh.company) this.company.add(together);
      const state = { where, count: seen.count, theme: seen.theme };
      for (const theme of ['light', 'dark']) {
        if (!seen[theme]) continue;
        for (const group of seen[theme].groups) this.groups.add(group);
        state[theme] = { computed: seen[theme].computed, winners: seen[theme].winners, paths: seen[theme].paths };
      }
      for (const name of seen.files) this.files.add(name);
      for (const [facts, entry] of Object.entries(seen.fonts)) {
        const kept = this.fonts[facts] ??= { count: 0, where: {} };
        kept.count += entry.count;
        for (const [place, text] of Object.entries(entry.where)) if (Object.keys(kept.where).length < 60) kept.where[place] ??= `${text} — ${where}`;
      }
      this.states.set(key, state);
    } catch (error) {
      // A page that is leaving cannot be read: the screen is simply not kept.
      this.failed += 1;
      this.lastError = error.message;
    } finally { this.spent += Date.now() - began; }
  }

  write() {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify({ states: Object.fromEntries(this.states), styles: this.styles, paths: this.paths, groups: [...this.groups], rules: this.rules, used: [...this.used], company: [...this.company], fonts: this.fonts, files: [...this.files], failed: this.failed, lastError: this.lastError ?? null, seconds: Math.round(this.spent / 1000) }));
    return this.file;
  }
}
