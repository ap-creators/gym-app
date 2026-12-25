import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  firstWorkoutSlide,
  programWorkoutOnHome,
  runningWorkoutOfDay,
  workoutCarouselAutoplays,
  workoutsOfDay,
} from '../src/lib/homeWorkoutCarousel.js';

// #142: on a day with several workouts the home «Тренировка» card showed one of them.
// Now it has a page for each: the pages change by swipe and by the dots, and by
// themselves, like the advertising banner, regardless of workout status.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const home = read('src/components/HomeScreen.jsx');
const homeCss = stripComments(read('src/styles/home.css'));
// The sheet of a screen holds many features (issue #210): the rules whose selector names this one,
// as they are written, a rule inside @media with its @media.
function rulesOf(sheet, feature) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open < 0) break;
    let depth = 1;
    let close = open + 1;
    for (; close < text.length && depth; close += 1) {
      if (text[close] === '{') depth += 1;
      else if (text[close] === '}') depth -= 1;
    }
    const prelude = text.slice(index, open).trim();
    const start = open - text.slice(index, open).trimStart().length;
    if (/^@(media|supports)/.test(prelude)) {
      const inner = rulesOf(text.slice(open + 1, close - 1), feature);
      if (inner) found.push(`${text.slice(start, open + 1)}\n${inner}\n}`);
    } else if (feature.test(prelude)) found.push(text.slice(start, close));
    index = close;
  }
  return found.join('\n');
}
const css = rulesOf(homeCss, /workout-carousel/);
const main = read('src/main.jsx');

const done = (id) => ({ id, status: 'completed', completed: true, active: false });
const todo = (id) => ({ id, status: 'scheduled', completed: false, active: false });
const skipped = (id) => ({ id, status: 'skipped', completed: false, active: false });
const running = (id) => ({ id, status: 'scheduled', completed: false, active: true });

// --- The pages of the day: program workouts first, then finished one-off workouts. ---
assert.deepEqual(workoutsOfDay([{ id: 'a' }, { id: 'b' }], [{ id: 's' }]).map((row) => row.id), ['a', 'b', 's']);
assert.deepEqual(workoutsOfDay([{ id: 'a' }], [{ id: 'a' }, { id: 's' }, { id: 's' }]).map((row) => row.id), ['a', 's'],
  'A workout takes one page, however many times it was read.');
assert.deepEqual(workoutsOfDay(null, undefined), []);
assert.deepEqual(workoutsOfDay([null, { id: 'a' }], [undefined]).map((row) => row.id), ['a']);

// --- The page the card opens on. ---
assert.equal(firstWorkoutSlide([done('a'), todo('b'), done('s')]), 1, 'The first workout still to do, as in #140.');
assert.equal(firstWorkoutSlide([done('a'), todo('b'), running('c')]), 2, 'A running workout comes before one still to do.');
assert.equal(firstWorkoutSlide([done('a'), done('b')]), 0, 'Nothing left to do: the first of the day.');
assert.equal(firstWorkoutSlide([skipped('a'), done('b'), todo('c')]), 2);
assert.equal(firstWorkoutSlide([done('a')]), 0);
assert.equal(firstWorkoutSlide([]), 0);
assert.equal(firstWorkoutSlide(null), 0);

// Scheduled and active workouts keep their priority without stopping the carousel.
assert.equal(workoutCarouselAutoplays([todo('a'), todo('b')]), true);
assert.equal(workoutCarouselAutoplays([todo('a'), done('b')]), true);
assert.equal(workoutCarouselAutoplays([todo('a')]), false);
assert.equal(workoutCarouselAutoplays([done('a'), done('b')]), true, 'More than one workout done and nothing to do: like the banner.');
assert.equal(workoutCarouselAutoplays([done('a'), done('b'), done('s')]), true);
assert.equal(workoutCarouselAutoplays([done('a'), skipped('b')]), true);
assert.equal(workoutCarouselAutoplays([done('a'), done('b'), todo('c')]), true);
assert.equal(workoutCarouselAutoplays([done('a'), running('b')]), true);
assert.equal(workoutCarouselAutoplays([done('a')]), false, 'One workout has nowhere to go.');
assert.equal(workoutCarouselAutoplays([]), false);
assert.equal(workoutCarouselAutoplays(null), false);

// --- The day is read whole: program workouts, a running one, finished one-off ones. ---
const dayLoader = home.slice(home.indexOf('async function loadDayWorkoutCards('), home.indexOf('export function HomeScreen('));
assert.ok(dayLoader.length > 0, 'loadDayWorkoutCards is defined before HomeScreen.');
assert.match(dayLoader, /const standaloneRequest = loadStandaloneWorkoutsDone\(dateKey\);/);
assert.match(dayLoader, /let programRows = \(response\.data \?\? \[\]\)\.filter\(programWorkoutOnHome\);/, 'Every workout of the date, not one picked from them.');
assert.doesNotMatch(dayLoader, /pickWorkoutOfDay/, 'The page to open on is chosen by the card, not by the loader.');
assert.match(dayLoader, /if \(activeRow && !activeStandalone && !programRows\.some\(\(row\) => row\.id === activeRow\.id\)\) programRows = \[activeRow, \.\.\.programRows\];/,
  'A running workout planned for another date still has a page today.');
assert.match(dayLoader, /if \(programRows\.length === 0 && dateKey === toDateKey\(new Date\(\)\)\) \{/, 'A missed workout is offered only on a day without program workouts.');
assert.match(dayLoader, /const rows = workoutsOfDay\(recoveryRow \? \[recoveryRow\] : programRows, \[activeStandalone, \.\.\.await standaloneRequest\]\);/);
assert.match(dayLoader, /return Promise\.all\(rows\.map\(\(row\) => loadWorkoutCard\(row, \{ active: row\.id === activeRow\?\.id, paused: row\.id === activeRow\?\.id && Boolean\(activeRows\[0\]\.paused_at\), recovery: row === recoveryRow \}\)\)\);/);

const standalone = home.slice(home.indexOf('async function loadStandaloneWorkoutsDone('), home.indexOf('async function loadDayWorkoutCards('));
assert.match(standalone, /from\('workout_sessions'\)/);
assert.match(standalone, /\.eq\('status', 'completed'\)\.not\('scheduled_workouts\.standalone_owner_id', 'is', null\)/, 'Only finished one-off workouts.');
assert.match(standalone, /\.gte\('ended_at', dayStart\.toISOString\(\)\)\.lt\('ended_at', dayEnd\.toISOString\(\)\)/, 'Their day is the day they ended, as in the calendar.');
assert.match(standalone, /\.order\('ended_at', \{ ascending: true \}\)/);
assert.match(standalone, /catch \(error\) \{[\s\S]*return \[\];/, 'A failed reading leaves the program workouts on the card.');

// --- #299: a done workout keeps its day and its dot when its program has ended. ---
// The last workout of a program completes the program; the day then read «Нет тренировки» right after «Вы сделали это!».
const ofProgram = (status, program) => ({ id: 'w', status, user_programs: { status: program } });
for (const program of ['active', 'completed', 'paused', 'cancelled']) {
  assert.equal(programWorkoutOnHome(ofProgram('completed', program)), true, 'A done workout of a program that is ' + program + ' stays in its day.');
}
for (const status of ['scheduled', 'skipped']) {
  assert.equal(programWorkoutOnHome(ofProgram(status, 'active')), true);
  for (const program of ['completed', 'paused', 'cancelled']) {
    assert.equal(programWorkoutOnHome(ofProgram(status, program)), false, 'A workout not done is shown only while its program is going.');
  }
}
assert.equal(programWorkoutOnHome({ id: 'w', status: 'scheduled', user_programs: null }), false);
assert.equal(programWorkoutOnHome(null), false);
const dayReading = dayLoader.slice(dayLoader.indexOf('// #140'), dayLoader.indexOf('let recoveryRow'));
assert.match(dayReading, /user_programs!inner\(status\)'\)\.eq\('scheduled_date', dateKey\)\.neq\('status', 'cancelled'\)\.order\('sequence_number', \{ ascending: true \}\);/);
assert.doesNotMatch(dayReading, /\.eq\('user_programs\.status', 'active'\)/, 'The request must not drop the workouts of an ended program: the rule is programWorkoutOnHome.');
const calendarReading = home.slice(home.indexOf("supabase.from('scheduled_workouts').select('scheduled_date, status, user_programs!inner(status)')"), home.indexOf('setCalendarStatus(\'success\')'));
assert.ok(calendarReading.length > 0, 'The calendar reads the planned and the done workouts of the programs.');
assert.doesNotMatch(calendarReading, /\.eq\('user_programs\.status', 'active'\)/, 'The dot of a done workout does not depend on its program.');
assert.match(calendarReading, /setCalendarRows\(\(programResponse\.data \?\? \[\]\)\.filter\(programWorkoutOnHome\)\);/);
// A missed workout is still offered only from a going program.
assert.match(dayLoader.slice(dayLoader.indexOf('let recoveryRow')), /\.eq\('status', 'scheduled'\)\s*\.eq\('user_programs\.status', 'active'\)/);

// --- #221: a one-off workout that is running or paused has a page, so there is a way back to it. ---
const oneOff = { id: 's', scheduled_date: '2026-12-16', standalone_owner_id: 'me', user_programs: null };
const fromProgram = { id: 'p', scheduled_date: '2026-12-16', standalone_owner_id: null, user_programs: { status: 'active' } };
for (const row of [oneOff, fromProgram]) {
  assert.equal(runningWorkoutOfDay(row, '2026-12-17', '2026-12-17'), row, 'Today always shows the running workout, whatever its date.');
  assert.equal(runningWorkoutOfDay(row, '2026-12-16', '2026-12-17'), row, 'So does its own date.');
  assert.equal(runningWorkoutOfDay(row, '2026-12-15', '2026-12-17'), null);
}
assert.equal(runningWorkoutOfDay({ ...fromProgram, user_programs: { status: 'cancelled' } }, '2026-12-16', '2026-12-16'), null);
assert.equal(runningWorkoutOfDay(null, '2026-12-16', '2026-12-16'), null);
assert.equal(firstWorkoutSlide([todo('a'), running('s'), done('d')]), 1, 'The card opens on it, not on the workout of the program.');
const activeReading = dayLoader.slice(0, dayLoader.indexOf('// #140'));
assert.match(activeReading, /standalone_owner_id, user_programs\(status\)/, 'The program is optional: !inner would drop the one-off workout.');
assert.doesNotMatch(activeReading, /user_programs!inner/);
assert.match(home, /workout\.active \? \(workout\.paused \? 'На паузе' : 'Активная тренировка'\)/);
const launcher = read('src/components/StandaloneWorkoutLauncher.jsx');
assert.match(launcher, /\{standaloneActive \? <button [^\n]*onClick=\{\(\) => onOpenWorkout\(active\.scheduled_workout_id\)\}>/,
  'The launcher opens the running one-off workout itself and never starts a new one in its place.');
assert.match(launcher, /<strong>Продолжить разовую тренировку<\/strong>/);

// --- The screen keeps a list for the date, and the card starts over with the list. ---
assert.match(home, /loadDayWorkoutCards\(selectedDateKey\)\.then\(\(cards\) => \{/);
assert.match(home, /setWorkoutCache\(\(cache\) => new Map\(cache\)\.set\(selectedDateKey, cards\)\); setLoadedWorkouts\(cards\);/);
assert.match(home, /const summaryKey = `\$\{selectedDateKey\}:\$\{effectiveWorkouts\.map\(\(item\) => item\.id\)\.join\(','\)\}`;/);
assert.match(home, /<DailySummary key=\{summaryKey\} date=\{selectedDate\} isToday=\{isTodaySelected\} workouts=\{effectiveWorkouts\}/);

const summary = home.slice(home.indexOf('function DailySummary('), home.indexOf('function ScheduleEditModal('));
assert.match(summary, /const \[slide, setSlide\] = useState\(\(\) => firstWorkoutSlide\(workouts\)\);/);
assert.match(summary, /const workout = workouts\[slide\] \?\? workouts\[0\] \?\? null;/);
assert.match(summary, /const editable = workoutStatus === 'success' && Boolean\(workout\?\.editable\);/, 'The pencil follows the page in view.');
assert.match(summary, /disabled=\{!editable\} onClick=\{\(\) => onEditWorkout\?\.\(workout\)\}/);
assert.match(summary, /\{workouts\.length > 1 \? <WorkoutCarousel workouts=\{workouts\} slide=\{slide\} onSlideChange=\{setSlide\} renderWorkout=\{renderWorkout\} \/> : renderWorkout\(workout\)\}/,
  'One workout, or none, keeps the plain card.');
assert.match(home, /function openScheduleEditor\(workout\) \{\n    if \(!workout\?\.editable\) return;/);

// --- The carousel: swipe, dots, the banner's autoplay, pages out of view cannot be used. ---
const carousel = home.slice(home.indexOf('function WorkoutCarousel('), home.indexOf('function DailySummary('));
assert.ok(carousel.length > 0, 'WorkoutCarousel is defined before DailySummary.');
assert.match(carousel, /const autoplay = workoutCarouselAutoplays\(workouts\);/);
assert.match(carousel, /if \(!autoplay \|\| held\) return undefined;/, 'Pause while a finger is on the card.');
assert.match(carousel, /const showNextSlide = useEffectEvent\(\(\) => changeSlide\(\(slide \+ 1\) % count, 1\)\);/);
assert.match(carousel, /window\.setTimeout\(\(\) => showNextSlide\(\), BANNER_AUTOPLAY_MS\);/, 'The six seconds of the banner.');
assert.match(carousel, /onTouchStart=\{beginTouch\} onTouchEnd=\{endTouch\} onTouchCancel=\{cancelTouch\}/);
// The finger is read through appPoint(): the page is turned while the phone is on its side (#102).
assert.match(carousel, /const touch = appPoint\(event\.changedTouches\[0\]\);/);
assert.match(carousel, /carouselSwipeIndex\(slide, count, dx, touch\.y - origin\.y\)/, 'The swipe rule of the banner.');
assert.match(carousel, /const track = \[workouts\[count - 1\], \.\.\.workouts, workouts\[0\]\];/, 'End clones make the loop continuous.');
assert.match(carousel, /setTrackIndex\(trackIndex === 0 \? count : 1\)/);
assert.match(carousel, /window\.matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)/);
assert.match(carousel, /const settleStuckSlide = useEffectEvent\(\(\) => settleSlide\(\)\);/);
assert.match(carousel, /window\.setTimeout\(\(\) => settleStuckSlide\(\), WORKOUT_CAROUSEL_SLIDE_MS \+ 150\)/, 'A lost «transitionend» does not lock the card.');
assert.match(home, /const WORKOUT_CAROUSEL_SLIDE_MS = 750;/);
assert.match(carousel, /aria-hidden=\{index !== trackIndex \? 'true' : undefined\} inert=\{index !== trackIndex\}/, 'The buttons of the other pages take no taps and no focus.');
assert.match(carousel, /className=\{'workout-carousel-dot' \+ \(index === slide \? ' active' : ''\)\}/);
assert.match(carousel, /aria-label=\{'Тренировка ' \+ \(index \+ 1\) \+ ' из ' \+ count\}/);
assert.match(carousel, /className="workout-carousel-dot-indicator"/);
assert.match(carousel, /slide \* 16/);
assert.match(carousel, /style=\{\{ '--workout-carousel-page': trackIndex \}\}/);

// --- Styles. ---
const rules = Object.fromEntries([...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]));
const bodyOf = (selector) => {
  assert.ok(rules[selector], `home-workout-carousel.css has a rule for ${selector}.`);
  return rules[selector];
};
assert.match(bodyOf('.workout-carousel'), /touch-action: pan-y;/, 'Vertical drags on the card still scroll the page.');
assert.match(bodyOf('.workout-carousel'), /min-width: 0;/, 'The pages do not widen the column.');
assert.match(bodyOf('.workout-carousel-viewport'), /overflow: hidden;/);
assert.match(bodyOf('.workout-carousel-viewport'), /border-radius: 20px;/, 'The window has the corners of the cards.');
const track = bodyOf('.workout-carousel-track');
assert.match(track, /gap: var\(--space-3\);/);
assert.match(track, /transform: translate3d\(calc\(var\(--workout-carousel-page, 1\) \* \(-100% - var\(--space-3\)\)\), 0, 0\);/);
assert.match(track, /transition: transform 750ms cubic-bezier\(\.4, 0, \.2, 1\);/, 'The motion of the banner.');
assert.match(bodyOf('.workout-carousel-track.is-snapping'), /transition: none;/);
assert.match(bodyOf('.workout-carousel-slide'), /flex: 0 0 100%;/);
assert.match(bodyOf('.workout-carousel-slide'), /display: flex;/, 'Every page is as tall as the tallest card of the day.');
assert.match(bodyOf('.workout-carousel-dot'), /width: 10px;[\s\S]*height: 6px;/, 'The dot slots of the banner.');
assert.match(bodyOf('.workout-carousel-dot::after'), /inset: -7px -3px;/, 'A wider area answers the finger.');
assert.match(bodyOf('.workout-carousel-dot-indicator'), /width: 18px;[\s\S]*height: 6px;[\s\S]*background: var\(--ink\);/);
assert.match(bodyOf('.workout-carousel-dot::before'), /background: var\(--muted\);/);
assert.match(css, /@media \(min-width: 371px\) \{\s*\.summary:has\(> \.workout-carousel\) > \.summary-col\.food \{\s*margin-bottom: calc\(var\(--space-2\) \+ 6px\);/,
  'Side by side, «Питание» ends level with the workout card, above the dots.');
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*transition: none;/);
assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'No literal colours: the dots follow the theme.');

// Loaded after the cards it wraps.
assert.match(main, /import '\.\/styles\/index\.js';/);
assert.match(homeCss, /\.summary-col\.workout-done \.workout-btn \{[^}]*\}\s*\.workout-carousel \{/, 'Right after the rules of the done card.');
assert.ok(homeCss.indexOf('\n.summary-col.workout.workout-done {') < homeCss.indexOf('\n.workout-carousel {'));

console.log('Home workout carousel contracts passed.');
