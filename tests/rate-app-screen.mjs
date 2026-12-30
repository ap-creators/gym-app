import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

// Issue #264: «Оценить приложение» of the side menu. The app is a site, no shop keeps a page of it, so
// the item opens a screen of the app: five stars and a comment, kept with the requests to the support.
const app = read('src/App.jsx');
const screens = read('src/components/MenuScreens.jsx');
const home = read('src/components/HomeScreen.jsx');
const homeCss = read('src/styles/home.css');
const menuCss = read('src/styles/menu.css');

// ---- The item is in the menu, is shown and leads to the screen; «Назад» returns to the menu.
assert.match(home, /<button className="drawer-link" type="button">Оценить приложение<\/button>/);
assert.doesNotMatch(homeCss, /\.drawer-link[^{]*\{[^}]*display:\s*none/, 'no item of the menu is hidden');
assert.match(app, /'Оценить приложение': 'rate',/);
assert.match(app, /const UTILITY_SCREENS = \[[^\]]*'rate'\];/);
assert.match(app, /if \(activeScreen === 'rate'\) return <RateAppScreen user=\{user\} onBack=\{closeUtilityScreen\} \/>;/);

// ---- The screen: five stars as one choice, a comment that may stay empty, nothing is sent without a star.
const screen = screens.slice(screens.indexOf('export function RateAppScreen('), screens.indexOf('const FAQS=['));
assert.ok(screen.length > 0, 'the screen is there');
assert.match(screens, /const STARS=\[1,2,3,4,5\];/);
assert.match(screen, /<ScreenShell title="Оценить приложение" onBack=\{onBack\}>/);
assert.match(screen, /role="radiogroup" aria-labelledby="rate-app-stars-caption"/);
assert.match(screen, /className=\{`rate-app-star\$\{star<=stars\?' on':''\}`\} type="button" role="radio" aria-checked=\{star===stars\} aria-label=\{`\$\{star\} из 5`\}/);
assert.match(screen, /if\(!stars\|\|sending\)return;/);
assert.match(screen, /<button className="menu-primary" type="submit" disabled=\{!stars\|\|sending\}>/);
// The owner wants no explaining lines under buttons and choices.
assert.doesNotMatch(screen, /<p>|<small>|support-intro/, 'no explaining text on the screen');

// ---- It is kept with the requests to the support, every sending a record of its own, and the last
// one is read back for the stars.
assert.match(screens, /const RATING_TOPIC='Оценка приложения';/);
assert.match(screen, /supabase\.from\('support_requests'\)\.insert\(\{user_id:user\.id,topic:RATING_TOPIC,reply_email:user\.email\|\|'нет почты',message:ratingMessage\(stars,comment\)\}\)/);
assert.match(screen, /\.eq\('user_id',user\.id\)\.eq\('topic',RATING_TOPIC\)\.order\('created_at',\{ascending:false\}\)\.limit\(1\)/);
assert.match(screen, /setStatus\('Не удалось отправить оценку\. Попробуйте ещё раз\.'\)/);
assert.match(screen, /setStatus\('Спасибо! Оценка сохранена\.'\)/);

// The words of the record, as the support reads them, and the stars read back from them.
const helper = (name) => screens.match(new RegExp(`\\nconst ${name}=(.*);\\n`))[1];
const ratingMessage = new Function(`return ${helper('ratingMessage')}`)();
const ratingOfMessage = new Function('STARS', `return ${helper('ratingOfMessage')}`)([1, 2, 3, 4, 5]);
assert.equal(ratingMessage(4, '  Удобно записывать подходы \n'), 'Оценка: 4 из 5\nУдобно записывать подходы');
assert.equal(ratingMessage(5, ''), 'Оценка: 5 из 5');
assert.equal(ratingMessage(1, null), 'Оценка: 1 из 5');
for (const stars of [1, 2, 3, 4, 5]) assert.equal(ratingOfMessage(ratingMessage(stars, 'и слово о нём')), stars);
for (const other of ['Не сохраняется вес', 'Оценка: 6 из 5', 'Оценка: 0 из 5', '', null, undefined]) assert.equal(ratingOfMessage(other), 0, String(other));
// The table takes it: a topic up to 120 signs, a text from 3 to 5000, and the comment is at most 2000.
const table = read('supabase/schema/support-requests.sql');
assert.match(table, /topic text not null check \(char_length\(btrim\(topic\)\) between 1 and 120\)/);
assert.match(table, /message text not null check \(char_length\(btrim\(message\)\) between 3 and 5000\)/);
assert.match(screen, /<textarea rows="5" maxLength="2000"/);
assert.ok(ratingMessage(5, 'я'.repeat(2000)).length <= 5000);

// ---- The look: a star is an icon of 32 with 44 for the finger, 12 between the stars.
assert.match(menuCss, /\.rate-app-stars\{display:flex;gap:12px\}/);
assert.match(menuCss, /\.rate-app-star\{[^}]*width:var\(--control-small\);height:var\(--control-small\);[^}]*border-radius:10px;background:transparent;color:var\(--muted\)/);
assert.match(menuCss, /\.rate-app-star::after\{content:'';position:absolute;inset:-6px\}/);
assert.match(menuCss, /\.rate-app-star\.on\{color:var\(--ink\)\}/);
assert.match(menuCss, /\.rate-app-star\.on svg\{fill:currentColor\}/);
assert.match(menuCss, /\.rate-app-field>span\{font-size:var\(--text-caption\);/);

console.log('«Оценить приложение» opens the rating screen and keeps the rating with the support requests.');
