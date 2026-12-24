// «Статистика», three defects the tester found on the paths С2, С4, С6 and С10 (#325, #326, #327):
// the arrows of «Месяц» at the end of a month, the tonnage chart, the limit of photos and the
// workouts that did not load.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { periodBounds, shiftPeriod } from '../src/lib/statisticsPeriods.js';
import { barHasDate, DATES_SIDE_BY_SIDE, volumeScale } from '../src/lib/statisticsVolumeChart.js';
import { oldestPhoto, PHOTO_LIMIT } from '../src/lib/statisticsOptions.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// --- #325: one press, one period, on any day --------------------------------------------------

const month = (key) => key.slice(0, 7);
/** The months the arrows open from this day: `presses` times ‹ or ›. */
const walk = (from, delta, presses) => {
  const seen = [];
  let anchor = from;
  for (let press = 0; press < presses; press += 1) { anchor = shiftPeriod(anchor, 'month', delta); seen.push(month(anchor)); }
  return seen;
};

// The case of the issue: on the 31st of December ‹ stayed in December, and › from November jumped over February.
assert.equal(shiftPeriod('2026-12-31', 'month', -1), '2026-11-30', '‹ on the 31st of December opens November');
assert.deepEqual(walk('2026-12-31', -1, 3), ['2026-11', '2026-10', '2026-09']);
assert.deepEqual(walk('2026-11-30', 1, 4), ['2026-12', '2027-01', '2027-02', '2027-03'], '› does not jump over February');
assert.equal(shiftPeriod('2027-01-31', 'month', 1), '2027-02-28', 'the 31st of January plus a month is the last day of February');
assert.equal(shiftPeriod('2028-01-31', 'month', 1), '2028-02-29', 'a leap February has its 29th');
assert.equal(shiftPeriod('2026-03-31', 'month', -1), '2026-02-28');
assert.equal(shiftPeriod('2026-12-15', 'month', 1), '2027-01-15', 'a day every month has stays the same');

// Every day of four years, a leap one among them: a press moves the period by exactly one month.
const monthNumber = (key) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
for (let day = new Date(2026, 0, 1, 12); day.getFullYear() < 2030; day.setDate(day.getDate() + 1)) {
  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  for (const delta of [-1, 1]) {
    const next = shiftPeriod(key, 'month', delta);
    assert.equal(monthNumber(next) - monthNumber(key), delta, `${key} ${delta > 0 ? '›' : '‹'} gave ${next}`);
    assert.notEqual(periodBounds('month', next).label, periodBounds('month', key).label, `${key}: the name of the period changes`);
    const year = shiftPeriod(key, 'year', delta);
    assert.equal(Number(year.slice(0, 4)) - Number(key.slice(0, 4)), delta, `${key}: a year ${delta > 0 ? 'later' : 'earlier'} gave ${year}`);
    assert.equal(month(year).slice(5), month(key).slice(5), `${key}: the year keeps the month, got ${year}`);
  }
}
assert.equal(shiftPeriod('2028-02-29', 'year', 1), '2029-02-28', 'the 29th of February a year later');
// The week is counted in days and was right: it stays so.
assert.equal(shiftPeriod('2026-12-31', 'week', 1), '2027-01-07');
assert.equal(shiftPeriod('2026-12-31', 'week', -1), '2026-12-24');

// --- #326: the scale starts at zero, a bar stands over its own date ---------------------------

// The case of the issue: 500 kg next to 1 065 kg is about half as tall, not an empty bar.
const issue = volumeScale([500, 1065]);
assert.deepEqual(issue, { max: 1500, ticks: [1500, 1000, 500, 0] });
assert.ok(Math.abs((500 / issue.max) / (1065 / issue.max) - 500 / 1065) < 1e-9, 'the heights are in the ratio of the tonnage');

for (const values of [[1], [3], [9], [42.5], [100], [810], [870, 1065], [999], [1000], [1001], [2400, 5300], [12345], [250000], [0, 700], [1_800_000]]) {
  const { max, ticks } = volumeScale(values);
  const heaviest = Math.max(...values);
  assert.equal(ticks.at(-1), 0, `${values}: the scale starts at zero`);
  assert.equal(ticks[0], max, `${values}: the top mark is the top of the chart`);
  assert.ok(max >= heaviest, `${values}: the heaviest workout fits`);
  assert.ok(max < heaviest * 2.01 || max <= 4, `${values}: the heaviest bar takes at least half of the height, top ${max}`);
  assert.ok(ticks.length >= 2 && ticks.length <= 5, `${values}: ${ticks.length} marks`);
  assert.ok(ticks.every(Number.isInteger), `${values}: whole kilograms, got ${ticks}`);
  const steps = ticks.slice(1).map((tick, index) => ticks[index] - tick);
  assert.ok(steps.every((step) => step === steps[0] && step > 0), `${values}: the marks are evenly spaced, got ${ticks}`);
}
// Workouts without weights (push-ups) have no tonnage: the chart is still drawn, from zero.
assert.deepEqual(volumeScale([0, 0]), { max: 100, ticks: [100, 50, 0] });
assert.deepEqual(volumeScale([]), { max: 100, ticks: [100, 50, 0] });

// Dates: each one under its bar while they fit; with more bars every second one, the last always.
for (let count = 1; count <= 8; count += 1) {
  const dated = Array.from({ length: count }, (_, index) => barHasDate(index, count));
  assert.equal(dated.at(-1), true, `${count} bars: the last workout has its date`);
  if (count <= DATES_SIDE_BY_SIDE) assert.ok(dated.every(Boolean), `${count} bars: every bar has its date`);
  else assert.ok(dated.every((has, index) => index === 0 || has !== dated[index - 1]), `${count} bars: every second date, got ${dated}`);
}

const chart = read('src/components/StatisticsInsights.jsx');
const volumeChart = chart.slice(chart.indexOf('export function WorkoutVolumeChart'));
assert.match(volumeChart, /const scale = volumeScale\(values\);/);
assert.match(volumeChart, /Number\(item\.volume \|\| 0\) \/ scale\.max/, 'a bar is measured from zero');
// The marks are numbers that fit their narrow column in one line; the unit stands once, in «Тоннаж, кг».
assert.match(volumeChart, /scale\.ticks\.map\(\(tick, index\) => <span key=\{index\}>\{formatCompact\(tick\)\}<\/span>\)/);
assert.match(volumeChart, /<div className="statistics-chart-y-title">Тоннаж, кг<\/div>/);
assert.doesNotMatch(chart, /numericScale|dateTicks|scale\.min/, 'no scale that starts above zero, no dates spread apart from the bars');
// One date a bar, in the order of the bars, in a grid of as many columns as there are workouts.
assert.match(volumeChart, /const columns = \{ '--statistics-volume-columns': chartData\.length \};/);
assert.match(volumeChart, /className="statistics-volume-chart enhanced" style=\{columns\}/);
assert.match(volumeChart, /className="statistics-chart-x-axis" style=\{columns\}[^\n]*chartData\.map\(\(item, index\) => <span key=\{item\.id\}>\{barHasDate\(index, chartData\.length\) \? formatShortDate\(item\.date\) : ''\}<\/span>\)/);
// The dates stand inside the grid of the chart, under the plot, so both have the same width.
assert.match(volumeChart, /<div className="statistics-chart-x-axis"[^\n]*\n\s*<\/div>\n\s*<div className="statistics-chart-x-title">/);

const chartCss = read('src/statistics-interactive-chart.css');
const rule = (selector) => {
  const at = chartCss.indexOf(`${selector}{`);
  assert.notEqual(at, -1, `no rule ${selector}`);
  return chartCss.slice(at + selector.length + 1, chartCss.indexOf('}', at));
};
const columnsRule = 'grid-template-columns:repeat(var(--statistics-volume-columns,8),minmax(0,1fr));gap:6px';
assert.ok(rule('.statistics-volume-scaled-shell .statistics-volume-chart.enhanced').includes(columnsRule), 'the bars take the columns of the workouts');
assert.ok(rule('.statistics-chart-x-axis').includes(columnsRule), 'the dates take the same columns and the same gap');
assert.match(rule('.statistics-chart-x-axis'), /grid-column:2/, 'the dates start where the plot starts');
assert.doesNotMatch(rule('.statistics-chart-x-axis'), /margin/, 'no offset of its own');
assert.match(rule('.statistics-chart-x-axis span'), /justify-self:center/, 'a date is centred under its bar');
// One workout is not a slab across the whole card: a bar and its grey track keep the width of a column of eight.
// The column is a vertical flex box: the narrower track is put in its middle by its own margins.
assert.match(rule('.statistics-volume-scaled-shell .statistics-volume-bar-shell'), /max-width:44px;margin:0 auto/);
assert.doesNotMatch(chartCss, /\.statistics-chart-x-axis span:(first|last)-child/, 'the first and the last date are not pushed to the edges');
assert.doesNotMatch(read('src/statistics.css') + read('src/statistics-insights.css') + read('src/statistics-hub.css') + read('src/statistics-hub-v2.css'), /statistics-chart-x-axis/, 'the dates are styled in one place');

// --- #327: at the limit of photos the person is offered to replace the oldest one -------------

assert.equal(PHOTO_LIMIT, 30);
const day = (date, ...angles) => angles.map((angle) => ({ id: `${date}-${angle}`, date, angle }));
const kept = [...day('2026-12-24', 'front', 'back', 'side'), ...day('2026-09-03', 'back', 'side'), ...day('2026-08-27', 'front', 'back', 'side')];
// The earliest day, and on it the angle that is being added.
assert.equal(oldestPhoto(kept, '2026-12-25', 'side').id, '2026-08-27-side');
assert.equal(oldestPhoto(kept, '2025-01-01', 'back').id, '2026-08-27-back', 'a day earlier than every kept one still replaces a kept photo');
// The earliest day has no such angle: its first one in the order of the screen.
assert.equal(oldestPhoto(kept.filter((item) => item.id !== '2026-08-27-front'), '2026-12-25', 'front').id, '2026-08-27-back');
// The day being filled is never robbed for its own new angle.
assert.equal(oldestPhoto(kept.filter((item) => item.id !== '2026-08-27-side'), '2026-08-27', 'side').id, '2026-09-03-side');
// A photo saved before the angles were told apart is «Анфас».
assert.equal(oldestPhoto([{ id: 'old', date: '2026-01-01' }, ...kept], '2026-12-25', 'front').id, 'old');
assert.equal(oldestPhoto(day('2026-12-24', 'front'), '2026-12-24', 'back'), null);

const photos = read('src/components/statistics/PhotosView.jsx');
assert.doesNotMatch(photos, /\.slice\(0, ?(30|PHOTO_LIMIT)\)/, 'no photo is cut off without a word');
// A replacement of the photo of the same day and angle takes no new place and is allowed at the limit.
assert.match(photos, /let withoutPrevious = photos\.filter\(\(item\) => !\(item\.date === photoDate && \(item\.angle \|\| 'front'\) === angle\)\);\n\s*if \(withoutPrevious\.length >= PHOTO_LIMIT\) \{/);
// Over the limit a photo is saved only after «Заменить старое» for this angle, in the place of the oldest one;
// a file that came without it only brings the offer.
assert.match(photos, /const replaced = offer === angle \? oldestPhoto\(photos, photoDate, angle\) : null;\n\s*if \(!replaced\) \{ setError\(''\); setOffer\(angle\); return; \}\n\s*withoutPrevious = withoutPrevious\.filter\(\(item\) => item\.id !== replaced\.id\);/);
assert.ok(photos.indexOf('if (!replaced)') < photos.indexOf('await resizePhoto(file)'), 'the limit is checked before the photo is prepared');
assert.match(photos, /const next = \[nextPhoto, \.\.\.withoutPrevious\]\.sort\(\(a, b\) => b\.date\.localeCompare\(a\.date\)\); onSave\(next\); setOffer\(''\);/, 'every other photo is saved again');
// At the limit «Добавить» of an empty place asks at once, before a file is chosen.
assert.match(photos, /const full = photos\.length >= PHOTO_LIMIT;/);
assert.match(photos, /onClick=\{\(event\) => \{ if \(full && !photo\) askBeforeFile\(event, angle\.key\); \}\}/);
assert.match(photos, /function askBeforeFile\(event, angle\) \{\n\s*if \(agreed\.current\) \{ agreed\.current = false; return; \}\n\s*event\.preventDefault\(\); setError\(''\); setOffer\(angle\);\n\s*\}/);
// «Заменить старое» opens the choice of the file for that angle; only this one tap is let through.
assert.match(photos, /function replaceOldest\(\) \{ agreed\.current = true; fileInputs\.current\[offer\]\?\.click\(\); agreed\.current = false; \}/);
// The offer names the photo that will go, and has both answers.
assert.match(photos, /\{offer && oldest && <div className="statistics-photo-offer" role="alert"><p>Можно хранить не больше \{PHOTO_LIMIT\} фото\. Заменить самое старое — «\{PHOTO_ANGLES\.find\(\(angle\) => angle\.key === \(oldest\.angle \|\| 'front'\)\)\?\.label\}» от \{formatDate\(oldest\.date, true\)\}\?<\/p><div><button type="button" disabled=\{Boolean\(busyAngle\)\} onClick=\{replaceOldest\}>Заменить старое<\/button><button type="button" onClick=\{\(\) => setOffer\(''\)\}>Отмена<\/button><\/div><\/div>\}/);
assert.match(photos, /<p className="statistics-photo-error" role="alert">\{error\}<\/p>/);
// The offer goes away once a photo is deleted or another day is chosen.
assert.match(photos, /function removePhoto\(photo\) \{ setError\(''\); setOffer\(''\); onSave\(photos\.filter\(\(item\) => item\.id !== photo\.id\)\); \}/);
assert.match(photos, /onChange=\{\(e\) => \{ setPhotoDate\(e\.target\.value\); setError\(''\); setOffer\(''\); \}\}/);

// The card «Три одинаковых ракурса» is readable in both themes: its quiet tones are shades of
// `--surface`, not white, because in the dark theme the card is light.
const uploader = read('src/statistics-photo-uploader.css');
assert.match(read('src/components/StatisticsScreen.jsx'), /import '\.\.\/statistics-cloud-sync\.css';\nimport '\.\.\/statistics-photo-uploader\.css';/, 'loaded after the other sheets of the screen');
assert.doesNotMatch(uploader.replace(/\/\*[\s\S]*?\*\//g, ''), /rgba\(255|#fff\b|white/, 'no white of its own');
for (const [selector, tone] of [['.statistics-photo-uploader p', 62], ['.statistics-photo-uploader > small', 42], ['.statistics-photo-angle-preview > span', 70]]) {
  const at = uploader.indexOf(`.statistics-phone ${selector} {`);
  assert.notEqual(at, -1, `no rule for ${selector}`);
  assert.ok(uploader.slice(at, uploader.indexOf('}', at)).includes(`color: color-mix(in srgb, var(--surface) ${tone}%, transparent);`), `${selector}: the strength the white tone had`);
}
assert.match(uploader, /\.statistics-phone \.statistics-photo-uploader \{[^}]*--photo-warning: #ffb6b6;/);
assert.match(uploader, /html\[data-theme='dark'\] \.statistics-phone \.statistics-photo-uploader \{\s*--photo-warning: #b42318;/, 'the red is dark on the light card of the dark theme');
assert.match(uploader, /html\[data-theme='dark'\] \.statistics-phone \.statistics-photo-uploader \.statistics-field input \{\s*color-scheme: light;/);
assert.match(uploader, /\.statistics-photo-offer button \{[^}]*min-height: var\(--control-button\);[^}]*border-radius: 12px;[^}]*font-size: var\(--text-caption\);/, 'the buttons of the offer are buttons of the app');

// --- #327: workouts that did not load are not zeros -------------------------------------------

const cards = read('src/components/statistics/StatisticsCards.jsx');
assert.match(cards, /export function LoadErrorCard\(\{ onRetry \}\)[\s\S]*?<strong>Не удалось загрузить статистику<\/strong><span>Проверьте соединение и попробуйте ещё раз\.<\/span><button type="button" onClick=\{onRetry\}>Повторить<\/button>/);
const screen = read('src/components/StatisticsScreen.jsx');
assert.match(screen, /<FavoritesView [^>]*status=\{status\} onRetry=\{\(\) => setReloadKey\(\(value\) => value \+ 1\)\} \/>/, '«Избранное» knows whether the workouts have arrived');
assert.match(screen, /tab === 'workouts' && status === 'error' && <LoadErrorCard onRetry=/, 'both tabs say it with the same card');
const favorites = read('src/components/statistics/FavoritesView.jsx');
assert.match(favorites, /const workoutsMissing = status !== 'ready' && favorites\.some\(\(id\) => id\.startsWith\('workouts\.'\)\);/);
assert.match(favorites, /const shown = workoutsMissing \? favorites\.filter\(\(id\) => !id\.startsWith\('workouts\.'\)\) : favorites;/, 'the measurements of the phone stay on the screen');
assert.match(favorites, /workoutsMissing \? \(status === 'error' \? <LoadErrorCard onRetry=\{onRetry\} \/> : <LoadingCard \/>\) : <section className="statistics-favorite-metric-grid">\{shown\./);
assert.doesNotMatch(favorites, /\{favorites\.filter\(\(id\) => (!)?metricIds\.includes\(id\)\)\.map\(renderFavorite\)\}/, 'no card is drawn from workouts that are not there');

console.log('Statistics: month arrows, tonnage chart from zero with dates under the bars, photo limit and unloaded workouts passed.');
