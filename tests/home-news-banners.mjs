import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BANNER_LAYOUTS, BANNER_LIMITS, HOME_BANNERS, bannerPictureFile, bannerProblems } from '../src/lib/homeBanners.js';

// #364: while the advertising places of «Главная» are free, they tell about the biggest new things
// of the app. A banner of news is a card of the theme with the athlete of the exercise animations;
// the owner agrees every banner beforehand, and the list changes once a week at most.
const read = (path) => fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const home = read('src/components/HomeScreen.jsx');
const css = read('src/styles/home.css').replace(/\/\*[\s\S]*?\*\//g, '');

// The list that is in the app can go to the app.
assert.deepEqual(bannerProblems(), [], 'The banners of the app keep the rules of a banner.');
assert.equal(HOME_BANNERS.length, 3, 'All three places are taken.');
assert.ok(HOME_BANNERS.every((banner) => !/реклам/i.test(`${banner.title} ${banner.text ?? banner.alt}`)), 'No «Здесь могла быть ваша реклама» stub is left.');
for (const n of [1, 2, 3]) assert.ok(!fs.existsSync(`public/assets/home-slider-hq-${n}.svg`), `The stub picture ${n} is removed.`);

// The picture of every banner exists for both themes: a still unless the banner moves.
for (const banner of HOME_BANNERS.filter((item) => !item.image)) {
  for (const clip of banner.picture.clips) for (const tone of ['dark', 'light']) {
    const file = `public/${bannerPictureFile(banner.picture, clip, tone)}`;
    assert.ok(fs.existsSync(file), `${banner.id}: ${file} exists.`);
    if (!banner.picture.moving) assert.ok(fs.statSync(file).size < 40_000, `${file} is a still, not an animation.`);
  }
}
for (const banner of HOME_BANNERS.filter((item) => item.image)) assert.ok(fs.existsSync(`public/${banner.image}`), `${banner.id}: its picture exists.`);

// What the rules refuse.
const good = { id: 'a', tag: 'Новое', title: 'Заголовок', text: 'Строка текста', picture: { layout: 'one', clips: ['2-0-0'] } };
const three = (banner) => [banner, { ...good, id: 'b' }, { ...good, id: 'c' }];
const refused = (banner, word) => assert.ok(bannerProblems(three(banner)).some((problem) => problem.includes(word)), `Refused: ${word}.`);
assert.deepEqual(bannerProblems(three(good)), []);
assert.equal(bannerProblems([good, { ...good, id: 'b' }]).length, 1, 'Two banners leave a place empty.');
refused({ ...good, id: 'b' }, 'repeated');
refused({ ...good, tag: 'Акция' }, 'tag');
refused({ ...good, title: 'Я'.repeat(BANNER_LIMITS.title + 1) }, 'title has');
refused({ ...good, text: 'Я'.repeat(BANNER_LIMITS.text + 1) }, 'text has');
refused({ ...good, text: 'Строка с точкой.' }, 'full stop');
refused({ ...good, title: 'Новое — лучшее' }, 'dash');
refused({ ...good, title: 'ВСЁ НОВОЕ' }, 'capitals');
refused({ ...good, picture: { layout: 'pair', clips: ['2-0-0'] } }, 'picture needs');
refused({ ...good, picture: undefined }, 'picture needs');
refused({ ...good, picture: { layout: 'pair', clips: ['a', 'b'], moving: true } }, 'moves');
refused({ id: 'ad', image: 'assets/ad.webp' }, 'alt');
assert.deepEqual(bannerProblems(three({ id: 'ad', image: 'assets/ad.webp', alt: 'Клуб «Сила»' })), [], 'An advertising picture can take a place.');
assert.deepEqual(Object.keys(BANNER_LAYOUTS), ['one', 'pair', 'swap']);

// The carousel shows the list: a picture as before, a banner of news as a card with words.
assert.match(home, /import \{ HOME_BANNERS, bannerPictureFile \} from '\.\.\/lib\/homeBanners\.js';/);
assert.match(home, /const HOME_SLIDES = HOME_BANNERS;/);
assert.match(home, /if \(slide\.image\) return <img className="banner banner-slide"/, 'An advertising picture is still an image that fills the card.');
assert.match(home, /<article className="banner-slide banner-news" data-banner=\{number\}/);
for (const part of ['banner-news-tag', 'banner-news-title', 'banner-news-text']) assert.match(home, new RegExp(`className="${part}"`));
assert.match(home, /const tone = useAppTheme\(\) === 'dark' \? 'light' : 'dark';/, 'The circle is the colour of the text, so it takes the render of the other theme.');
assert.match(home, /\{picture\.layout === 'pair' && <b>\{'A' \+ \(index \+ 1\)\}<\/b>\}/, 'The members of a superset carry the marks of the workout.');
assert.match(home, /number=\{\(index - 1 \+ BANNER_SLIDE_COUNT\) % BANNER_SLIDE_COUNT \+ 1\}/, 'A clone at an end of the track carries the number of its banner.');
assert.match(home, /aria-label=\{'Баннер ' \+ \(index \+ 1\)\}/);
assert.doesNotMatch(home, /Здесь могла быть|Рекламный баннер/);

// The card: colours of the theme, sizes of the scale, words clear of the dots.
const rule = (selector) => {
  const found = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, name]) => name.trim() === selector).map(([, , body]) => body).join('\n');
  assert.ok(found, `home.css has a rule for ${selector}.`);
  return found;
};
const card = rule('.banner-wrap .banner-news');
assert.match(card, /background: var\(--surface\);/);
assert.match(card, /color: var\(--ink\);/);
assert.match(rule('.banner-wrap.has-news .banner-slides'), /min-height: 163px;/, 'A narrow phone keeps the height that four lines need.');
assert.match(rule('.banner-news-title'), /font-size: var\(--text-h1\);/);
assert.match(rule('.banner-news-text'), /font-size: var\(--text-caption\);/);
assert.match(rule('.banner-news-tag'), /font-size: var\(--text-caption\);/);
assert.match(css, /\.banner-news-title,\s*\.banner-news-text \{[^}]*-webkit-line-clamp: 2;/);
assert.match(rule('.banner-news-ring'), /border-radius: 50%;[\s\S]*background: var\(--ink\);/);
assert.match(rule('.banner-wrap.is-news::after'), /opacity: 0;/, 'The shade of a picture does not lie on a card of the theme.');
assert.match(rule('.banner-wrap.is-news .dots'), /background: var\(--surface-2\);/);
const news = css.slice(css.indexOf('.banner-wrap.has-news .banner-slides'));
assert.doesNotMatch(news, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'No literal colours: the card follows the theme.');

// The round with the owner is written down, and the rules of the project point to it.
const round = read('docs/home-banners.md');
for (const word of ['понедельник', 'Можно выкладывать', 'humanizer', 'still.py', 'bannerProblems']) assert.ok(round.includes(word), `docs/home-banners.md tells about ${word}.`);
assert.match(read('AGENTS.md'), /docs\/home-banners\.md/);
assert.match(read('docs/design-system.md'), /## Home banners: news of the app on the advertising places[^\n]*#364/);

console.log('home-news-banners: ok');
