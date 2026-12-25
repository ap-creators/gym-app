// «Статистика», three defects the tester found on the paths С2, С4, С6 and С10 (#325, #326, #327):
// the arrows of «Месяц» at the end of a month, the tonnage chart, the limit of photos and the
// workouts that did not load.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { periodBounds, shiftPeriod } from '../src/lib/statisticsPeriods.js';
import { barHasDate, DATES_SIDE_BY_SIDE, volumeScale } from '../src/lib/statisticsVolumeChart.js';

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

const chartCss = read('src/styles/statistics.css');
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
// The rules of the chart are one line of the sheet of «Статистика» (#210); nothing else names the dates.
const chartLine = chartCss.split('\n').find((line) => line.includes('.statistics-chart-x-axis{'));
const everySheet = [...read('src/styles/index.js').matchAll(/^import '\.\/([a-z-]+\.css)';$/gm)].map((match) => read(`src/styles/${match[1]}`)).join('\n');
assert.ok(chartLine && everySheet.includes(chartLine));
assert.doesNotMatch(everySheet.replace(chartLine, ''), /statistics-chart-x-axis/, 'the dates are styled in one place');

// --- No limit of photos: they are files of the storage (#204, the owner's decision of December 2026)

const photos = read('src/components/statistics/PhotosView.jsx');
const photoSync = read('src/lib/statisticsCloudSync.js');
assert.doesNotMatch(read('src/lib/statisticsOptions.js') + photos + photoSync, /PHOTO_LIMIT|oldestPhoto/, 'no limit of photos is left');
assert.doesNotMatch(photos, /\.slice\(0, ?\d{2,}\)|photos\.slice\(/, 'no photo is cut off');
assert.doesNotMatch(photos + read('src/styles/statistics.css'), /statistics-photo-offer|Можно хранить не больше|Заменить старое/, 'nothing is offered to be replaced');
// A photo of the same day and angle is replaced, every other photo is kept.
assert.match(photos, /const withoutPrevious = photos\.filter\(\(item\) => !\(item\.date === photoDate && \(item\.angle \|\| 'front'\) === angle\)\);\n\s*setBusyAngle\(angle\); setError\(''\);/);
assert.match(photos, /const next = \[nextPhoto, \.\.\.withoutPrevious\]\.sort\(\(a, b\) => b\.date\.localeCompare\(a\.date\)\); onSave\(next\);/, 'every other photo is saved again');
assert.match(photos, /<p className="statistics-photo-error" role="alert">\{error\}<\/p>/);
assert.match(photos, /function removePhoto\(photo\) \{ setError\(''\); onSave\(photos\.filter\(\(item\) => item\.id !== photo\.id\)\); \}/);
// A long list of photos is read from the server whole, page by page, by the count the server names.
assert.match(photoSync, /everyRow\(\(from, to\) => client\.from\('user_statistics_photos'\)\s*\.select\('id, taken_on, angle, image_path', \{ count: 'exact' \}\)[\s\S]{0,200}?\.range\(from, to\)\)/);
assert.match(photoSync, /if \(typeof result\.count === 'number' \? rows\.length >= result\.count : part\.length < PHOTO_PAGE_ROWS\) return rows;\n\s*if \(!part\.length\) throw/);

// The card «Три одинаковых ракурса» is readable in both themes: its quiet tones are shades of
// `--surface`, not white, because in the dark theme the card is light.
// The rules of the card are one run of the sheet of «Статистика» (#210), from their comment to the last of them.
const statisticsCss = read('src/styles/statistics.css');
const uploaderStart = statisticsCss.indexOf('/* «Статистика» → «Фото»: the card «Три одинаковых ракурса» (#327).');
const uploaderLast = '.statistics-phone .statistics-photo-loading { animation: none; }\n}';
const uploaderEnd = statisticsCss.indexOf(uploaderLast, uploaderStart) + uploaderLast.length;
assert.ok(uploaderStart > 0 && uploaderEnd > uploaderStart + uploaderLast.length, 'the rules of the card are in the sheet');
const uploader = statisticsCss.slice(uploaderStart, uploaderEnd);
assert.equal(uploader.replace(/\/\*[\s\S]*?\*\//g, '').split('{').length - 1, 19, 'the card has all its blocks');
const photoCard = /statistics-photo-(?:uploader|angle-preview|angle-entry|triptych|loading|failed|error)/;
assert.match(statisticsCss.slice(0, uploaderStart), /\.statistics-photo-uploader > small::after \{/, 'the rules of the synchronisation stand before');
assert.doesNotMatch(statisticsCss.slice(uploaderEnd) + ['nutrition', 'sportpit', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), photoCard, 'loaded after the other sheets of the screen');
assert.doesNotMatch(read('src/components/StatisticsScreen.jsx'), /\.css['"]/);
assert.doesNotMatch(uploader.replace(/\/\*[\s\S]*?\*\//g, ''), /rgba\(255|#fff\b|white/, 'no white of its own');
for (const [selector, tone] of [['.statistics-photo-uploader p', 62], ['.statistics-photo-uploader > small', 42], ['.statistics-photo-angle-preview > span', 70]]) {
  const at = uploader.indexOf(`.statistics-phone ${selector} {`);
  assert.notEqual(at, -1, `no rule for ${selector}`);
  assert.ok(uploader.slice(at, uploader.indexOf('}', at)).includes(`color: color-mix(in srgb, var(--surface) ${tone}%, transparent);`), `${selector}: the strength the white tone had`);
}
assert.match(uploader, /\.statistics-phone \.statistics-photo-uploader \{[^}]*--photo-warning: #ffb6b6;/);
assert.match(uploader, /html\[data-theme='dark'\] \.statistics-phone \.statistics-photo-uploader \{\s*--photo-warning: #b42318;/, 'the red is dark on the light card of the dark theme');
assert.match(uploader, /html\[data-theme='dark'\] \.statistics-phone \.statistics-photo-uploader \.statistics-field input \{\s*color-scheme: light;/);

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

console.log('Statistics: month arrows, tonnage chart from zero with dates under the bars, photos without a limit and unloaded workouts passed.');
