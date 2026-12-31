// What the banners of «Главная» say while the advertising places are free (#364): the biggest new
// things of the app, three at a time. The owner agrees every banner before it gets here, so this
// list changes only after her «да» (docs/home-banners.md describes the weekly round).
//
// A banner of the app: { id, tag, title, text, picture }. An advertising picture takes a place as
// { id, image, alt }, with an 800 × 385 file under public/.
//
// The picture shows what the banner tells about, with the athlete of the exercise animations
// (the owner turned drawn icons down). `clips` are names of public/assets/exercise-animations
// without the tone and the extension:
//   one  — one exercise in a large circle;
//   pair — two members of a superset, marked A1 and A2;
//   swap — an exercise and the one that takes its place.
// `moving` plays the animation itself; otherwise the circle holds a still made by
// scripts/home-banners/still.py, a few kilobytes instead of hundreds.
export const BANNER_LAYOUTS = { one: 1, pair: 2, swap: 2 };

export function bannerPictureFile(picture, clip, tone) {
  return (picture.moving ? 'assets/exercise-animations/' : 'assets/home-banners/') + clip + '-' + tone + '.webp';
}

export const BANNER_TAGS = ['Новое', 'Исправлено'];

// What fits the card of a 320px phone in two lines of the title and two of the text.
export const BANNER_LIMITS = { title: 26, text: 50 };

export const HOME_BANNERS = [
  { id: '2026-12-animations', tag: 'Новое', title: 'Анимации упражнений', text: 'Откройте упражнение и посмотрите, как его делать', picture: { layout: 'one', clips: ['2-0-0'], moving: true } },
  { id: '2026-12-supersets', tag: 'Новое', title: 'Суперсеты в тренировке', text: 'Два упражнения подряд, отдых после круга', picture: { layout: 'pair', clips: ['chest-2-0-0-0', 'back-32-0'] } },
  { id: '2026-12-replacement', tag: 'Новое', title: 'Замена упражнения', text: 'Подскажем похожие, а прежнее можно вернуть', picture: { layout: 'swap', clips: ['42-0-0-0', '2-0-0'] } },
];

// Why a list of banners cannot go to the app; empty when it can.
export function bannerProblems(banners = HOME_BANNERS) {
  const problems = [];
  if (banners.length !== 3) problems.push(`«Главная» has three places, the list has ${banners.length}.`);
  const ids = new Set();
  for (const banner of banners) {
    const name = banner.id || '(no id)';
    if (!banner.id || ids.has(banner.id)) problems.push(`${name}: the id is missing or repeated.`);
    ids.add(banner.id);
    if (banner.image) {
      if (!banner.alt) problems.push(`${name}: a picture needs its words in alt.`);
      continue;
    }
    if (!BANNER_TAGS.includes(banner.tag)) problems.push(`${name}: the tag is not one of ${BANNER_TAGS.join(', ')}.`);
    const clips = banner.picture?.clips ?? [];
    if (!BANNER_LAYOUTS[banner.picture?.layout] || clips.length !== BANNER_LAYOUTS[banner.picture.layout]) problems.push(`${name}: the picture needs a layout (${Object.keys(BANNER_LAYOUTS).join(', ')}) and its clips.`);
    if (banner.picture?.moving && banner.picture.layout !== 'one') problems.push(`${name}: only the picture of one exercise moves.`);
    for (const part of ['title', 'text']) {
      const words = banner[part] ?? '';
      if (!words.trim()) problems.push(`${name}: the ${part} is empty.`);
      if (words.length > BANNER_LIMITS[part]) problems.push(`${name}: the ${part} has ${words.length} characters, ${BANNER_LIMITS[part]} fit.`);
      if (words !== words.trim() || /[.—–]$/.test(words) || /[—–]/.test(words)) problems.push(`${name}: the ${part} ends in a full stop or holds a dash.`);
      if (words.length > 3 && words === words.toUpperCase()) problems.push(`${name}: the ${part} is in capitals.`);
    }
  }
  return problems;
}
