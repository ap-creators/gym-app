import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Issue #102: the app stays upright when the phone is turned on its side. An iPhone gives a web
// app no way to stop the page from turning, so the turned page is turned back by the app itself.
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const {
  landscapeTurn, isPhone, portraitLockTurn, turnViewportUnits, turnMediaQuery, turnPoint,
} = await import('../src/lib/portraitLock.js');

// Which way the phone lies.
const phone = (extra = {}) => ({ screen: { width: 390, height: 844 }, navigator: { maxTouchPoints: 5 }, innerWidth: 844, innerHeight: 390, ...extra });
assert.equal(landscapeTurn({ orientation: 90 }), 90, 'Turned counter-clockwise: the top of the phone points left.');
assert.equal(landscapeTurn({ orientation: -90 }), 270, 'Turned clockwise: the top of the phone points right.');
assert.equal(landscapeTurn({ orientation: 0 }), 0);
assert.equal(landscapeTurn({ orientation: 180 }), 0, 'Upside down is not on its side.');
assert.equal(landscapeTurn({ screen: { orientation: { angle: 270 } } }), 270, 'Without window.orientation the angle of the screen decides.');
assert.equal(landscapeTurn({ orientation: 90, screen: { orientation: { angle: 270 } } }), 90, 'window.orientation means the same on iOS and Android and wins.');

assert.equal(isPhone(phone()), true);
assert.equal(isPhone(phone({ screen: { width: 844, height: 390 } })), true, 'Android swaps the sides of the screen with the turn.');
assert.equal(isPhone(phone({ screen: { width: 820, height: 1180 } })), false, 'A tablet may be used on its side.');
assert.equal(isPhone(phone({ navigator: { maxTouchPoints: 0 } })), false, 'A narrow window on a computer is not a phone.');

assert.equal(portraitLockTurn(phone({ orientation: 90 })), 90);
assert.equal(portraitLockTurn(phone({ orientation: -90 })), 270);
assert.equal(portraitLockTurn(phone({ orientation: 0 })), 0);
assert.equal(portraitLockTurn(phone({ orientation: 90, innerWidth: 390, innerHeight: 844 })), 0, 'A page the system kept upright is left alone.');
assert.equal(portraitLockTurn(phone({ orientation: 90, screen: { width: 820, height: 1180 } })), 0);

// The stylesheets speak about the screen; while the lock is on they must speak about the app.
assert.equal(turnViewportUnits('width: min(100vw, 430px); height: 100dvh;'),
  'width: min(calc(100 * var(--portrait-lock-vw)), 430px); height: calc(100 * var(--portrait-lock-vh));');
assert.equal(turnViewportUnits('max-height:calc(100dvh - 36px)'), 'max-height:calc(calc(100 * var(--portrait-lock-vh)) - 36px)');
assert.equal(turnViewportUnits('right:max(var(--r), calc((100vw - 430px) / 2 + var(--r)))'),
  'right:max(var(--r), calc((calc(100 * var(--portrait-lock-vw)) - 430px) / 2 + var(--r)))');
assert.equal(turnViewportUnits('font-size: clamp(27px, 7vw, 31px)'), 'font-size: clamp(27px, calc(7 * var(--portrait-lock-vw)), 31px)');
assert.equal(turnViewportUnits('margin-left: -50vw; min-height: 52.5svh'),
  'margin-left: calc(-50 * var(--portrait-lock-vw)); min-height: calc(52.5 * var(--portrait-lock-vh))');
assert.equal(turnViewportUnits('color: #171717; padding: 0 18px'), 'color: #171717; padding: 0 18px', 'Nothing else changes.');

assert.equal(turnMediaQuery('(max-width: 370px)'), '(max-height: 370px)');
assert.equal(turnMediaQuery('(min-width: 371px) and (max-width: 400px)'), '(min-height: 371px) and (max-height: 400px)');
assert.equal(turnMediaQuery('(max-height: 760px)'), '(max-width: 760px)');
assert.equal(turnMediaQuery('(width <= 360px)'), '(height <= 360px)', 'The build may write a query as a range.');
assert.equal(turnMediaQuery('(prefers-reduced-motion: reduce)'), '(prefers-reduced-motion: reduce)');
assert.equal(turnMediaQuery('(pointer: coarse)'), '(pointer: coarse)');

// A finger on the turned page, the way the user sees the app. The page is 844 × 390.
const frame = { left: 0, top: 0, right: 844, bottom: 390 };
assert.deepEqual(turnPoint(90, frame, 0, 390), { x: 0, y: 0 }, 'Top on the left: the app starts at the bottom left of the page.');
assert.deepEqual(turnPoint(90, frame, 844, 0), { x: 390, y: 844 });
assert.deepEqual(turnPoint(270, frame, 844, 0), { x: 0, y: 0 }, 'Top on the right: the app starts at the top right of the page.');
assert.deepEqual(turnPoint(270, frame, 0, 390), { x: 390, y: 844 });
assert.deepEqual(turnPoint(0, frame, 12, 34), { x: 12, y: 34 });
{
  // A swipe to the right, as the user sees it, runs up the turned page.
  const from = turnPoint(90, frame, 300, 380);
  const to = turnPoint(90, frame, 300, 240);
  assert.deepEqual([to.x - from.x, to.y - from.y], [140, 0]);
}
{
  // The camera cutout keeps the app off the edge it lies at: <body> starts 47px in.
  const inset = { left: 47, top: 0, right: 844, bottom: 390 };
  assert.deepEqual(turnPoint(90, inset, 47, 390), { x: 0, y: 0 });
}

// Behaviour: a fake phone that turns while the app is open.
function styleRule(selectorText, cssText) { return { type: 1, selectorText, style: { cssText } }; }
function mediaRule(mediaText, cssRules) { return { type: 4, media: { mediaText }, cssRules }; }
const page = styleRule('.phone', 'width: min(100vw, 430px); height: 100dvh;');
const plain = styleRule('.card', 'padding: 12px;');
const own = styleRule('html[data-portrait-lock="90"] body', 'transform: translate(var(--portrait-lock-top), 100dvh) rotate(-90deg);');
const sheetInside = styleRule('.sheet', 'max-height: 88dvh;');
const narrow = mediaRule('(max-width: 370px)', [sheetInside]);
const motion = mediaRule('(prefers-reduced-motion: reduce)', [styleRule('.spin', 'animation: none;')]);
const foreignSheet = { get cssRules() { throw new Error('SecurityError'); } };
const listeners = {};
const lockRequests = [];
const rootStyle = {};
const safetyChecks = [];
globalThis.document = {
  documentElement: {
    dataset: {},
    style: { setProperty: (name, value) => { rootStyle[name] = value; }, removeProperty: (name) => { delete rootStyle[name]; } },
  },
  styleSheets: [foreignSheet, { cssRules: [page, plain, own, narrow, motion] }],
  visibilityState: 'visible',
  addEventListener: (type, listener) => { listeners[`document:${type}`] = listener; },
};
globalThis.window = {
  ...phone({ orientation: 0, innerWidth: 390, innerHeight: 844 }),
  addEventListener: (type, listener) => { listeners[type] = listener; },
  setInterval: (callback, ms) => { safetyChecks.push({ callback, ms }); },
};
window.screen.orientation = {
  lock: (mode) => { lockRequests.push(mode); return Promise.reject(new Error('NotSupportedError')); },
  addEventListener: (type, listener) => { listeners[`screen:${type}`] = listener; },
};
const turnPhone = (orientation) => {
  Object.assign(window, orientation ? { orientation, innerWidth: 844, innerHeight: 390 } : { orientation: 0, innerWidth: 390, innerHeight: 844 });
  listeners.orientationchange();
  listeners.resize();
};
const lock = () => document.documentElement.dataset.portraitLock;

const { installPortraitLock } = await import('../src/lib/portraitLock.js');
installPortraitLock();
installPortraitLock();
assert.deepEqual(lockRequests, ['portrait'], 'The system is asked once to hold the app upright; a refusal is not an error.');
assert.ok(listeners.orientationchange && listeners.resize && listeners['screen:change']);
assert.ok(listeners.pageshow && listeners['document:visibilitychange'], 'The phone may be turned while the app is in the background.');
assert.equal(safetyChecks.length, 1);
assert.equal(safetyChecks[0].ms, 1000, 'The lock also looks once a second, in case the phone sends no event after the turn.');
assert.equal(lock(), undefined, 'Nothing is turned while the phone is upright.');
assert.deepEqual(rootStyle, {});
assert.equal(page.style.cssText, 'width: min(100vw, 430px); height: 100dvh;');

turnPhone(90);
assert.equal(lock(), '90');
assert.deepEqual(rootStyle, { '--portrait-lock-width': '844px', '--portrait-lock-height': '390px' },
  'The turned page is sized by the size measured now: on an iPhone 100vw and 100dvh lag behind the turn (#181).');
assert.equal(page.style.cssText, 'width: min(calc(100 * var(--portrait-lock-vw)), 430px); height: calc(100 * var(--portrait-lock-vh));');
assert.equal(narrow.media.mediaText, '(max-height: 370px)');
assert.equal(sheetInside.style.cssText, 'max-height: calc(88 * var(--portrait-lock-vh));', 'Rules inside a media query are turned too.');
assert.equal(motion.media.mediaText, '(prefers-reduced-motion: reduce)');
assert.equal(plain.style.cssText, 'padding: 12px;');
assert.match(own.style.cssText, /100dvh/, 'The rules of the lock itself describe the turned screen and keep their units.');

turnPhone(-90);
assert.equal(lock(), '270', 'Turned over to the other side without passing upright.');
assert.equal(page.style.cssText, 'width: min(calc(100 * var(--portrait-lock-vw)), 430px); height: calc(100 * var(--portrait-lock-vh));', 'Nothing is turned twice.');
assert.equal(narrow.media.mediaText, '(max-height: 370px)');

turnPhone(0);
assert.equal(lock(), undefined);
assert.deepEqual(rootStyle, {}, 'Upright again, the measured size is gone.');
assert.equal(page.style.cssText, 'width: min(100vw, 430px); height: 100dvh;', 'Upright again, the stylesheets are as written.');
assert.equal(narrow.media.mediaText, '(max-width: 370px)');
assert.equal(sheetInside.style.cssText, 'max-height: 88dvh;');

turnPhone(90);
assert.equal(lock(), '90');
assert.equal(narrow.media.mediaText, '(max-height: 370px)', 'And it works on the next turn.');
turnPhone(0);

// #181: an iPhone reports the turn late. In a Home Screen app the events of the turn arrive while
// the page still has its upright size, and the size changes afterwards with no event of its own.
{
  const frames = [];
  window.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  const realNow = Date.now;
  let clock = realNow() + 60_000;
  Date.now = () => clock;
  const runFrame = () => { const due = frames.splice(0); due.forEach((callback) => callback()); return due.length; };
  const upright = { innerWidth: 390, innerHeight: 844 };
  const onItsSide = { innerWidth: 844, innerHeight: 390 };

  Object.assign(window, { orientation: 90 }, upright);
  listeners.orientationchange();
  listeners.resize();
  assert.equal(lock(), undefined, 'The events of the turn come while the page is still upright.');
  clock += 300;
  Object.assign(window, onItsSide);
  assert.equal(runFrame(), 1, 'After an event of the turn the lock looks on every frame.');
  assert.equal(lock(), '90', 'The first frame after the late size turns the app back.');
  assert.deepEqual(rootStyle, { '--portrait-lock-width': '844px', '--portrait-lock-height': '390px' });
  clock += 1300;
  runFrame();
  assert.equal(frames.length, 0, 'It stops looking on every frame once the size has had time to settle.');

  // No event at all: the check once a second notices.
  Object.assign(window, { orientation: 0 }, upright);
  safetyChecks[0].callback();
  assert.equal(lock(), undefined, 'Turned upright without an event, the app is left as it is.');
  assert.deepEqual(rootStyle, {});
  Object.assign(window, { orientation: -90 }, onItsSide);
  safetyChecks[0].callback();
  assert.equal(lock(), '270', 'Turned on its side without an event, the app is turned back within a second.');
  assert.equal(frames.length, 0, 'The check once a second does not start the frame-by-frame look.');

  // Back from the background on the other side, or upright.
  clock += 5000;
  Object.assign(window, { orientation: 90 }, onItsSide);
  listeners['document:visibilitychange']();
  assert.equal(lock(), '90', 'Back from the background the lock looks again.');
  Object.assign(window, { orientation: 0 }, upright);
  listeners.pageshow();
  assert.equal(lock(), undefined);
  assert.equal(page.style.cssText, 'width: min(100vw, 430px); height: 100dvh;');

  Date.now = realNow;
  delete window.requestAnimationFrame;
}

// Source contracts.
const lockSource = read('src/lib/portraitLock.js');
// The rules of one feature inside a sheet that now holds a whole screen (#210): every block whose
// selector matches, as written; a block inside @media is looked at by its own selector.
function rulesOf(css, pattern) {
  const found = [];
  const walk = (text) => {
    let from = 0;
    while (from < text.length) {
      const open = text.indexOf('{', from);
      if (open < 0) break;
      let depth = 1;
      let end = open + 1;
      while (end < text.length && depth) { if (text[end] === '{') depth += 1; else if (text[end] === '}') depth -= 1; end += 1; }
      const selector = text.slice(from, open).trim();
      if (selector.startsWith('@media') || selector.startsWith('@supports')) walk(text.slice(open + 1, end - 1));
      else if (pattern.test(selector)) found.push(text.slice(from, end).trim());
      from = end;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  return found;
}
const styleSheets = [...read('src/styles/index.js').matchAll(/^import '\.\/([a-z-]+\.css)';$/gm)].map((match) => match[1]);
const lockRules = rulesOf(read('src/styles/app.css'), /data-portrait-lock/);
const lockCss = lockRules.join('\n\n');
const main = read('src/main.jsx');
const manifest = JSON.parse(read('public/manifest.webmanifest'));

assert.equal(manifest.orientation, 'portrait', 'An installed Android app is held upright by the system.');
assert.doesNotMatch(lockSource.replace(/^\s*\/\/.*$/gm, ''), /\(\?<[=!]/, 'A lookbehind stops Safari before 16.4 from loading the whole app.');
assert.match(main, /import '\.\/styles\/index\.js';/);
assert.ok(styleSheets.includes('app.css'), 'The sheet with the rules of the lock is loaded.');
assert.equal(lockRules.length, 8, 'The lock has its eight rules.');
for (const sheet of styleSheets.filter((name) => name !== 'app.css')) {
  assert.deepEqual(rulesOf(read(`src/styles/${sheet}`), /data-portrait-lock/), [], `${sheet}: the rules of the lock live in app.css`);
}
assert.ok(main.indexOf('installPortraitLock();') > 0 && main.indexOf('installPortraitLock();') < main.indexOf('createRoot('),
  'The lock is on before the first render, so a phone already on its side opens the app upright.');

const cssRule = (selector) => {
  const start = lockCss.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} is styled`);
  return lockCss.slice(start, lockCss.indexOf('}', start));
};
assert.match(cssRule('html[data-portrait-lock] body'), /position:\s*fixed;[\s\S]*width:\s*calc\(100 \* var\(--portrait-lock-vw\)\);[\s\S]*height:\s*calc\(100 \* var\(--portrait-lock-vh\)\);[\s\S]*transform-origin:\s*0 0;/);
// The turned page is placed and sized by the size the script measured (#181), the units only stand in before it.
assert.match(cssRule('html[data-portrait-lock]'), /--portrait-lock-vw:\s*calc\(var\(--portrait-lock-height, 100dvh\) \/ 100\);[\s\S]*--portrait-lock-vh:\s*calc\(\(var\(--portrait-lock-width, 100vw\) - var\(--portrait-lock-top\)\) \/ 100\);/);
assert.match(cssRule('html[data-portrait-lock="90"] body'), /transform:\s*translate\(var\(--portrait-lock-top\), var\(--portrait-lock-height, 100dvh\)\) rotate\(-90deg\);/);
assert.match(cssRule('html[data-portrait-lock="270"] body'), /transform:\s*translate\(calc\(var\(--portrait-lock-width, 100vw\) - var\(--portrait-lock-top\)\), 0\) rotate\(90deg\);/);
assert.match(cssRule('html[data-portrait-lock="90"]'), /--portrait-lock-top:\s*env\(safe-area-inset-left, 0px\);/, 'The camera cutout is on the left of the turned page.');
assert.match(cssRule('html[data-portrait-lock="270"]'), /--portrait-lock-top:\s*env\(safe-area-inset-right, 0px\);/);
assert.match(cssRule('html[data-portrait-lock] #root'), /height:\s*100%;[\s\S]*align-items:\s*flex-start;[\s\S]*overflow-y:\s*auto;/,
  'The page cannot scroll under a turned <body>: #root scrolls, and fixed layers stay on <body>.');
for (const selector of lockCss.match(/^[^\s/@}][^{]*(?=\s*\{)/gm)) {
  assert.match(selector, /^html\[data-portrait-lock/, `${selector}: every rule of the lock applies only while the page is turned`);
}

// Every screen length and every screen query of the app is one the lock can re-point.
const cssFiles = fs.readdirSync('src/styles').filter((file) => file.endsWith('.css'));
assert.deepEqual([...cssFiles].sort(), [...styleSheets].sort(), 'Every sheet of src/styles is in the list of the app.');
assert.deepEqual(fs.readdirSync('src').filter((file) => file.endsWith('.css')), [], 'No sheet lives outside src/styles.');
const rawViewportUnit = /\d[dsl]?v[hw]\b/;
for (const file of cssFiles) {
  // The rules of the lock itself describe the turned screen and keep their units.
  const css = lockRules.reduce((text, rule) => text.replace(rule, ''), read(path.join('src/styles', file)).replace(/\/\*[\s\S]*?\*\//g, ''));
  assert.doesNotMatch(turnViewportUnits(css), rawViewportUnit, `${file}: a vh/vw length the portrait lock cannot turn`);
  for (const query of css.match(/@media[^{]*/g) ?? []) {
    assert.doesNotMatch(query, /orientation|aspect-ratio/, `${file}: ${query.trim()} would read the turned screen`);
  }
}
const sourceFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
  entry.isDirectory() ? sourceFiles(path.join(dir, entry.name)) : /\.jsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []
));
for (const file of sourceFiles('src')) {
  const source = read(file);
  if (file.endsWith('portraitLock.js')) continue;
  assert.doesNotMatch(source, /['"`][^'"`\n]*\d[dsl]?v[hw]\b[^'"`\n]*['"`]/, `${file}: a vh/vw length in a script is out of the lock's reach, keep it in a stylesheet`);
  // Directions and edges of a gesture are read as the user sees the app.
  // `elementFromPoint` and a distance are the same on a turned page and keep the page's own point.
  const rawPoints = source.split('\n').filter((line) => /\.client[XY]\b|\bclient[XY]\b/.test(line)
    && !/elementFromPoint\(event\.clientX, event\.clientY\)|Math\.hypot\(|const \{ pointerId, clientX, clientY \} = event;/.test(line));
  assert.deepEqual(rawPoints, [], `${file}: read the finger through appPoint() of lib/portraitLock.js`);
  assert.doesNotMatch(source, /window\.innerHeight|window\.innerWidth/, `${file}: use appHeight() of lib/portraitLock.js`);
}
for (const file of ['src/lib/swipeBackNavigation.js', 'src/components/PullToRefresh.jsx', 'src/components/HomeScreen.jsx',
  'src/components/NutritionScreen.jsx', 'src/components/ExercisePhotoGallery.jsx', 'src/components/TrainingExerciseBrowser.jsx',
  'src/components/ProgramCoverCropEditor.jsx']) {
  assert.match(read(file), /appPoint\(/, `${file} reads the finger as the user sees the app`);
}
assert.match(read('src/lib/swipeBackNavigation.js'), /const box = page \? appBox\(page\) : null;/, 'The left edge of a swipe back is the left edge the user sees.');
assert.match(read('src/components/WorkoutExerciseAdder.jsx'), /appBox\(header\)\.bottom[\s\S]*appBox\(footer\)\.top : appHeight\(\)[\s\S]*appBox\(card\)/);

assert.match(read('docs/design-system.md'), /## Portrait only: the app stays upright — November 2026 \(#102\)/);

console.log('Portrait lock contracts passed.');
