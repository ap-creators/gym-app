import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=(path)=>fs.readFileSync(path,'utf8');

const home=read('src/components/HomeScreen.jsx');
const sportpit=read('src/components/SportPitScreen.jsx');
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
const sheetList=read('src/styles/index.js');
const sheets=[...sheetList.matchAll(/^import '\.\/([a-z-]+)\.css';\r?$/gm)].map((match) => read(`src/styles/${match[1]}.css`).replace(/\r\n/g,'\n'));
assert.equal(sheets.length,16);
// The rules of the bottom navigation and of the layout audit now stand in the sheets of the screens (#210):
// the navigation is one run of app.css plus the space each root section keeps for the panel, the audit every
// rule that names only the audit's classes.
const appCss=sheets[2];
const navStart=appCss.indexOf('body .bottom-nav:not(.app-bottom-nav) {');
const navLast='.app-nav-label { font-size: 10px; }\n}';
const navEnd=appCss.indexOf(navLast,navStart)+navLast.length;
assert.ok(navStart >= 0 && navEnd > navStart+navLast.length,'The rules of the bottom navigation are in app.css.');
const navReserve=sheets.flatMap((css) => rulesOf(css,/^#root:has\(> \.app-bottom-nav\) \.[a-z-]+-content$/));
assert.equal(navReserve.length,4,'Four root sections keep the space for the panel.');
const navCss=appCss.slice(navStart,navEnd)+'\n'+navReserve.join('\n');
assert.equal(navCss.split('{').length-1,17,'The bottom navigation has all its blocks.');
const auditClasses=new Set([
  'account-card', 'account-content', 'account-data-row', 'account-screen', 'calendar-card', 'completed-result-card',
  'completed-result-card-top', 'completed-result-date', 'completed-result-meta', 'content', 'create-program-content', 'create-program-phone',
  'date-card', 'date-row', 'date-title', 'day', 'days', 'exercise-actions-heading',
  'exercise-card-head', 'exercise-card-name', 'exercise-card-title', 'exercise-catalog-content', 'exercise-info-copy', 'exercise-phone',
  'food', 'food-grid', 'home-data-alert', 'home-edit-day', 'home-schedule-date-field', 'home-schedule-scope-intro',
  'home-schedule-workout', 'meal-plan-card', 'meal-plan-card-copy', 'menu-card', 'menu-screen', 'menu-screen-content',
  'month-row', 'my-program-card', 'my-program-copy', 'nutrition-content', 'nutrition-screen', 'payment-row',
  'phone', 'policy-date', 'program-detail-content', 'program-detail-day', 'program-detail-meta-card', 'program-detail-phone',
  'program-detail-rest', 'program-detail-schedule', 'program-detail-week-workout', 'program-detail-weeks', 'program-detail-workout-copy', 'program-schedule-day',
  'program-schedule-item', 'program-schedule-rest', 'program-schedule-workout', 'program-selected-rhythm', 'program-start-card', 'program-start-date-field',
  'program-start-preview', 'recipe-card', 'recipe-card-copy', 'settings-card', 'settings-content', 'settings-link',
  'settings-screen', 'sportpit-card', 'sportpit-card-copy', 'sportpit-content', 'sportpit-detail-card', 'sportpit-screen',
  'statistics-content', 'statistics-period-label', 'statistics-period-shell', 'statistics-phone', 'statistics-photo-date-head', 'statistics-section',
  'statistics-state-card', 'summary', 'summary-col', 'toggle-row', 'weekdays', 'workout',
  'workout-active-head', 'workout-date-move-options', 'workout-exercise-card', 'workout-plan-card', 'workout-session-content', 'workout-session-phone',
]);
const namesOnlyAuditClasses=(selector) => { const names=selector.match(/\.[a-z][a-z0-9-]*/g) ?? []; return names.length ? names.every((name) => auditClasses.has(name.slice(1))) : /^img,\s*video,\s*iframe,\s*svg$/.test(selector); };
// …and sets nothing but the properties the audit sets: a legacy rule of the same classes paints or types as well.
const auditProperties=new Set(['align-items', 'box-sizing', 'flex', 'flex-wrap', 'gap', 'grid-column', 'grid-template-columns', 'height', 'justify-self', 'line-height', 'max-width', 'min-height', 'min-width', 'overflow', 'overflow-wrap', 'padding', 'padding-block', 'padding-bottom', 'padding-inline', 'text-align', 'text-overflow', 'white-space', 'width', 'word-break']);
const setsOnlyAuditProperties=(rule) => [...rule.slice(rule.indexOf('{')+1).matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:/g)].every((match) => auditProperties.has(match[1]));
const auditRules=sheets.flatMap((css) => rulesOf(css,/./).filter((rule) => namesOnlyAuditClasses(rule.slice(0,rule.indexOf('{')).trim()) && setsOnlyAuditProperties(rule)));
assert.ok(auditRules.length >= 45,'The rules of the audit are found.');
const audit=sheets.map((css) => css.match(/@media \(max-width: 370px\) \{\n {2}\.(?:date-card|summary) \{[\s\S]*?\n\}/)?.[0] ?? '').join('\n')+'\n'+auditRules.join('\n');
const main=read('src/main.jsx');

const calendarIndex=home.indexOf('<CalendarCard');
const standaloneIndex=home.indexOf('<StandaloneWorkoutLauncher');
const summaryIndex=home.indexOf('<DailySummary');
assert.ok(calendarIndex >= 0 && standaloneIndex > calendarIndex && summaryIndex > standaloneIndex,
  'Standalone workout action must sit directly after the calendar and before daily summary.');

assert.doesNotMatch(sportpit,/SportPitBottomNav/);
assert.match(sportpit,/sportpit-state error/);
assert.match(sportpit,/setError\('Не удалось загрузить каталог\.'\)/);

assert.match(navCss,/\.app-nav-item\.active \.app-nav-icon/);
assert.doesNotMatch(navCss,/\.app-nav-item\.home|margin-top:\s*-22px/);

assert.match(main,/import '\.\/styles\/index\.js';/);
// The shared geometry of the day badges: one rule a screen since the sheets were re-laid, the same declarations.
const dayBadge=(selector) => auditRules.filter((rule) => rule.startsWith(selector+' {') && rule.includes('width: max-content;'));
assert.equal(dayBadge('.program-detail-day').length,1);
assert.equal(dayBadge('.program-schedule-day').length,1);
assert.equal(dayBadge('.program-detail-day')[0].slice('.program-detail-day'.length),dayBadge('.program-schedule-day')[0].slice('.program-schedule-day'.length));
assert.match(audit,/white-space:\s*normal/);
assert.match(audit,/overflow-wrap:\s*anywhere/);
assert.match(audit,/\.statistics-photo-date-head[\s\S]*flex-wrap:\s*wrap/);
assert.match(audit,/\.summary-col\.workout[\s\S]*padding-bottom:\s*68px/);
assert.match(audit,/@media \(max-width: 370px\)[\s\S]*\.summary[\s\S]*grid-template-columns:\s*1fr/);
assert.doesNotMatch(audit,/overflow:\s*hidden/);

console.log('Full UI audit contracts passed.');
