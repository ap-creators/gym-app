// Issue #272: a tap anywhere on a program card opens the program, the tag strip included;
// sliding the strip sideways only scrolls it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSwipe, pressStart, TAP_SLOP_PX } from '../src/lib/tapOrSwipe.js';

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const card = read('src/components/ProgramListCard.jsx');
const css = ['app', 'exercises', 'training', 'program', 'workout', 'nutrition', 'sportpit'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');

// What counts as a tap and what as a swipe. The page is upright here (no portrait lock turn).
globalThis.document = { documentElement: { dataset: {} } };
const press = (x, y, scrollLeft = 0) => pressStart({ clientX: x, clientY: y, currentTarget: { scrollLeft } });
const start = press(100, 40);
assert.deepEqual(start, { x: 100, y: 40, scrollLeft: 0 });
assert.equal(isSwipe(start, press(100, 40)), false, 'a press in place is a tap');
assert.equal(isSwipe(start, press(100 + TAP_SLOP_PX, 40 - TAP_SLOP_PX)), false, 'a finger may drift a little');
assert.equal(isSwipe(start, press(100 - 45, 40)), true, 'a finger that slid sideways swiped');
assert.equal(isSwipe(start, press(100, 40 + 30)), true, 'a finger that slid up or down did not tap either');
assert.equal(isSwipe(start, press(100, 40, 60)), true, 'a strip that scrolled under the finger was swiped');
assert.equal(isSwipe(null, press(100, 40)), false, 'a click with no press before it (a mouse, a reader) is a tap');
assert.ok(TAP_SLOP_PX >= 6 && TAP_SLOP_PX <= 16, 'the slop is a finger’s, not a gesture’s');
assert.match(read('src/lib/tapOrSwipe.js'), /\.\.\.appPoint\(event\)/, 'the finger is read as the user sees the app, also on a turned iPhone');

// The tag strip still scrolls by itself and opens the program on a tap.
const strip = card.slice(card.indexOf('program-list-tag-scroll'), card.indexOf('</span>}', card.indexOf('program-list-tag-scroll')));
assert.match(strip, /role="region" tabIndex=\{0\}/, 'the strip stays a scrollable region');
assert.match(strip, /onPointerDown=\{\(event\) => \{ tagPress\.current = pressStart\(event\); \}\}/, 'the strip remembers where a press began');
assert.match(strip, /onClick=\{openFromTags\}/, 'a tap on the strip opens the program');
assert.match(card, /const openFromTags = \(event\) => \{[\s\S]*?tagPress\.current = null;[\s\S]*?if \(!isSwipe\(start, pressStart\(event\)\)\) onOpen\(program\.id\);/, 'a swipe does not open it');
assert.match(card, /<button className="program-list-card-open" type="button" onClick=\{\(\) => onOpen\(program\.id\)\}/, 'the card button still opens the program for a reader and a keyboard');

// The strip lies over the card button and keeps its own presses.
const rail = css.match(/\.program-list-unified-card \.program-list-tag-scroll \{[^}]*\}/)?.[0] ?? '';
assert.match(rail, /pointer-events: auto;/);
assert.match(rail, /cursor: pointer;/);
assert.match(rail, /touch-action: pan-x;/);
assert.match(rail, /overflow-x: scroll !important;/);

console.log('Program card tag tap contracts passed.');
