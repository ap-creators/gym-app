// The paths of the section «Упражнения» (У) of docs/user-journeys.md.
import { root, tab, journey, expect, same, iso, daysFromToday, register, tickExercise, createProgram, chooseDay, finishWorkout } from './common.mjs';

const SQUAT = 'Приседания';
// The base of the tester's server: 344 cards of the five sheets and the 42 exercises of one arm or one
// leg made of them (#239; two more pairs belong to cards that exist only in the live base): 386 cards.
// A movement done with several implements is one row of a list and one exercise of its count (#178):
// 153 of the cards are 50 such movements, so a person sees 386 − 153 + 50 exercises.
const CARDS = 386;
const BASE = 283;
// The cards with a star: 64. A movement shows the star once, whatever the number of its classic cards
// (the squat has four): 56 rows with a star.
const CLASSIC = 56;
const GROUP = 0, EQUIPMENT = 1, MOVEMENT = 2;
const FILTER = '.training-exercise-filter-field select';

const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
/** The names in the list on the screen, without the star of the classic ones. */
const names = (page, within = '') => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${within} .exercise-library-row`)})].map((row) => row.querySelector('strong').textContent.replace(/\\u00a0/g, ' ').trim())`);
/** The line «Показано X из Y» and the list say the same number, and it is this one (or any above zero). */
async function listed(page, all, wanted = null) {
  let last;
  await page.until(async () => {
    const text = await page.evaluate(`document.querySelector('.training-exercise-count span')?.innerText ?? ''`);
    last = { text, rows: (await names(page)).length };
    return last.text === `Показано ${last.rows} из ${all} упражнений` && (wanted === null ? last.rows > 0 : last.rows === wanted);
  }, `the list and its line to show ${wanted ?? 'some'} of ${all}`).catch((error) => { throw new Error(`${error.message}: «${last?.text}», ${last?.rows} rows`); });
  return last.rows;
}
const options = (page, nth) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(FILTER)})][${nth}].innerText.split('\\n').map((name) => name.trim()).filter(Boolean)`);
const chosen = (page) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(FILTER)})].map((list) => list.value)`);
const openExercises = async (page) => { await page.click(tab('Тренировки')); await page.click('button=Упражнения'); };
/** The picture on the screen really came, it is not a broken frame. */
const pictureLoads = (page, selector, what) => page.until(() => page.evaluate(`(() => { const img = document.querySelector(${JSON.stringify(selector)}); return Boolean(img && img.complete && img.naturalWidth > 0); })()`), what);
/** The section of the picker is folded or open; its number is what it holds. */
const section = (page, title) => page.evaluate(`(() => { const box = document.querySelector('.exercise-library-section[aria-label="${title}"]'); return box && [Number(box.querySelector('small').innerText), box.querySelector('.exercise-library-section-head').getAttribute('aria-expanded') === 'true']; })()`);
const sectionIs = (page, title, count, open) => page.until(async () => JSON.stringify(await section(page, title)) === JSON.stringify([count, open]), `«${title}» with ${count}, ${open ? 'open' : 'folded'}`);
const openSection = (title) => `.exercise-library-section[aria-label="${title}"] .exercise-library-section-head`;

/** Тренировки → Упражнения → «Мои упражнения». */
const openMine = async (page) => { await openExercises(page); await page.click('button=Мои упражнения'); };
/** The own exercises as they are saved, and what hangs on the first of them: sets, programs, photos. */
const savedOwn = (server, me) => server.rows(`select name, muscle_group, muscle_tags, equipment, description, status, cardinality(photo_paths) as photos from exercises where owner_id = $1 order by created_at`, [me]);
const setsOf = (server, me) => server.rows(`select ps.weight::float8 as weight, ps.reps, ps.completed, (e.exercise_id = (select id from exercises where owner_id = $1 order by created_at limit 1)) as own from performed_sets ps
  join workout_session_exercises e on e.id = ps.workout_session_exercise_id join workout_sessions ws on ws.id = e.workout_session_id where ws.user_id = $1`, [me]);
const programsWith = async (server, me) => (await server.rows(`select w.name as workout from programs p join program_weeks pw on pw.program_id = p.id join program_workouts w on w.week_id = pw.id
  join program_workout_exercises e on e.workout_id = w.id join exercises x on x.id = e.exercise_id where p.owner_id = $1 and x.owner_id = $1 order by w.position`, [me])).map((row) => row.workout);
const PHOTO = `${root}public/assets/program-fullbody-example.webp`;
/** The workout of today with this exercise: one set of 20 kg, then «Завершить» and «Готово». */
async function trainToday(page, name) {
  await page.click(tab('Главная'));
  await page.click('.workout-btn');
  await page.seeText(name);
  await page.click('text=К тренировке');
  await page.click('text=Начать');
  await page.see('.workout-pause-button');
  await page.fill('.exercise-set-row input', '20');
  await page.click('.exercise-set-check');
  await page.see('.rest-countdown-stop');
  await page.click('.rest-countdown-stop');
  await finishWorkout(page);
  await page.seeText('Вы сделали это!');
  await page.click('.completed-reference-done');
  await page.see('.workout-done');
}

export const journeys = [
  // #275: the well-known basics carry a star, and «Классика» leaves only them, together with the
  // other filters: in Training → Exercises and in the picker of a program.
  journey('У8', 'оставить только классические упражнения: в «Упражнениях» и при выборе в программу', async ({ page, step, look, open, person }) => {
    const bench = 'Жим лёжа на горизонтальной скамье';
    const incline = 'Жим лёжа на наклонной скамье';
    const rows = () => page.evaluate(`(() => { const rows = [...document.querySelectorAll('.exercise-library-row')]; return { all: rows.length, starred: rows.filter((row) => row.querySelector('.classic-exercise-mark')).length }; })()`);
    const list = (all, starred, what) => page.until(async () => { const now = await rows(); return now.all === all && now.starred === starred; }, what);
    const pressed = () => page.evaluate(`document.querySelector('.classic-exercise-toggle')?.getAttribute('aria-pressed')`);

    await step('Тренировки → Упражнения: the whole base, the basics with a star', async () => {
      await register(page, open, person);
      await page.click(tab('Тренировки'));
      await page.click('button=Упражнения');
      await list(BASE, CLASSIC, `the base of ${BASE} exercises with ${CLASSIC} stars`);
      await page.seeText(`Показано ${BASE} из ${BASE} упражнений`);
      same(await pressed(), 'false', '«Классика» before the tap');
    });

    await step('«Классика» leaves only the exercises with a star', async () => {
      await page.click('.classic-exercise-toggle');
      await list(CLASSIC, CLASSIC, `${CLASSIC} classic exercises, each with a star`);
      await page.seeText(`Показано ${CLASSIC} из ${BASE} упражнений`);
      same(await pressed(), 'true', '«Классика» after the tap');
      await look();
    });

    await step('with «Грудные» and «Штанга» two bench presses are left', async () => {
      await page.click('button[aria-label="Фильтры"]');
      await page.choose('.training-exercise-filter-field select', 'Грудные');
      await page.choose('.training-exercise-filter-field select', 'Штанга', { nth: 1 });
      await list(2, 2, 'the two classic barbell presses');
      await page.seeText(bench);
      await page.seeText(incline);
      await page.seeText(`Показано 2 из ${BASE} упражнений`);
      await look();
      await page.click('button[aria-label="Фильтры"]');
    });

    await step('«Сбросить фильтры» brings the whole base back and turns «Классика» off', async () => {
      await page.click('.training-exercise-count button');
      await list(BASE, CLASSIC, 'the whole base again');
      same(await pressed(), 'false', '«Классика» after the reset');
    });

    await step('«Мои упражнения» has no such button: an own exercise is not classic', async () => {
      await page.click('button=Мои упражнения');
      await page.gone('.classic-exercise-toggle');
      await page.seeText('Пока нет своих упражнений');
    });

    await step('the picker of a program: «Классика», and the chosen exercise goes into the workout', async () => {
      await page.click('button=Мои программы');
      await page.click('.training-create-compact');
      await page.fill('.program-auto-textarea', 'Классика');
      await page.click('.create-program-next');
      await page.click('.cycle-add-workout');
      await page.fill('.cycle-workout-name-input', 'Грудь');
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await page.see('.exercise-library-row');
      await page.click('.classic-exercise-toggle');
      await list(CLASSIC, CLASSIC, 'only classic exercises in the picker');
      await look();
      await tickExercise(page, bench);
      await page.click('.create-program-next');
      await page.seeText('1 упражнение');
      await page.seeText(bench);
    });
  }),

  // #254: the filters are linked: whatever is chosen, the filters alone never end in an empty list.
  journey(['У1', 'У2', 'У9'], 'найти упражнение в базе поиском и фильтрами, сбросить их; движение с разными снарядами — одна строка', async ({ page, step, look, open, server, person }) => {
    // What the list shows for a muscle group: the cards of one movement carry one name and are one row (#178).
    const inBase = async (group) => (await server.rows(`select count(distinct name)::int as n from exercises where owner_id is null and canonical_key like 'rebuild_%' and status <> 'retired' and muscle_tags ? $1`, [group]))[0].n;
    /** What every row of the list says its exercise is done with. */
    const implementsOf = () => page.evaluate(`Object.fromEntries([...document.querySelectorAll('.exercise-library-row')].map((row) => [row.querySelector('strong').textContent.replace(/\\u00a0/g, ' ').trim(), [...row.querySelectorAll('.is-equipment, .is-equipment-extra')].map((tag) => tag.innerText.trim())]))`);

    await step('Тренировки → Упражнения: the whole base with its number', async () => {
      await register(page, open, person);
      await openExercises(page);
      await listed(page, BASE, BASE);
    });

    // #178: what an exercise is done with is not a part of its name. The base keeps a card for every
    // implement; a person sees the movement once, and its row names the implements.
    await step('У9: a movement done with several implements is one row that names them all; the name its card had still finds it', async () => {
      const pull = 'Румынская тяга';
      same((await server.rows(`select count(*)::int as cards, count(*) filter (where name = $1)::int as pulls from exercises where owner_id is null and canonical_key like 'rebuild_%' and status <> 'retired'`, [pull]))[0], { cards: CARDS, pulls: 6 }, 'the cards of the base, and those of the pull among them');
      await page.fill('input[type=search]', 'румынская тяга');
      await listed(page, BASE, 3);
      same((await names(page)).sort(), [pull, `${pull} на BOSU`, `${pull} на одной ноге`], 'the pulls of the list: one row a movement');
      same((await implementsOf())[pull], ['Штанга', 'Гантели', 'Гиря', 'Резинка', 'Тренажёр Смита', 'Рычажный тренажёр'], 'the implements of the row');
      await look();
      // The name the card with dumbbells had: the same row, now of that card alone, and it opens with dumbbells.
      await page.fill('input[type=search]', 'Румынская тяга с гантелями');
      await page.until(async () => JSON.stringify((await implementsOf())[pull]) === JSON.stringify(['Гантели']), 'the row of the pull with dumbbells');
      await page.click(`button[aria-label="Информация об упражнении ${pull}"]`);
      await page.see(`h1=${pull}`);
      same(await page.evaluate(`document.querySelector('.training-exercise-variation-options[aria-label="Снаряд"] button[aria-pressed="true"]')?.innerText`), 'гантели', '«Снаряд» of the opened exercise');
      await look();
      await page.click('text=Назад к упражнениям');
      await page.gone('.training-exercise-page');
      await page.click('text=Очистить поиск');
      await listed(page, BASE, BASE);
    });

    await step('У1: a part of a name in small letters finds the exercise, × brings the list back', async () => {
      await page.fill('input[type=search]', 'алмазн');
      await listed(page, BASE, 1);
      same(await names(page), ['Алмазные отжимания'], 'what is found');
      await look();
      await page.click('text=Очистить поиск');
      await listed(page, BASE, BASE);
    });

    await step('two words in any order find only what has both; what is not there says so', async () => {
      await page.fill('input[type=search]', 'лёжа жим');
      const found = await listed(page, BASE);
      expect(found < BASE, 'the search narrows nothing');
      expect((await names(page)).includes('Жим лёжа на горизонтальной скамье'), 'the bench press is not found');
      await page.fill('input[type=search]', 'бег на луне');
      await page.seeText('Упражнения не найдены');
      await listed(page, BASE, 0);
      await page.click('.training-exercise-count button');
      await listed(page, BASE, BASE);
      same(await page.evaluate(`document.querySelector('input[type=search]').value`), '', 'the search after «Сбросить фильтры»');
    });

    await step('У2: «Трицепс» leaves what the base has for it, and the lists below offer only what is left', async () => {
      const all = await page.click('button[aria-label="Фильтры"]').then(() => options(page, EQUIPMENT));
      await page.choose(FILTER, 'Трицепс', { nth: GROUP });
      await listed(page, BASE, await inBase('Трицепс'));
      expect(await page.evaluate(`[...document.querySelectorAll('.exercise-library-row-tags')].every((tags) => tags.innerText.includes('Трицепс'))`), 'an exercise without «Трицепс» in its tags is listed');
      const left = await options(page, EQUIPMENT);
      expect(left.length < all.length && left.every((name) => all.includes(name)), `the equipment under «Трицепс»: ${left}`);
      await look();
    });

    await step('all three filters and the search work together', async () => {
      const byGroup = await listed(page, BASE);
      await page.choose(FILTER, 'Тренажёр для трицепса', { nth: EQUIPMENT });
      const byEquipment = await listed(page, BASE);
      expect(byEquipment < byGroup, 'the equipment narrows nothing');
      const movement = (await options(page, MOVEMENT))[1];
      await page.choose(FILTER, movement, { nth: MOVEMENT });
      expect(await listed(page, BASE) <= byEquipment, 'the movement widens the list');
      same(await chosen(page), ['Трицепс', 'Тренажёр для трицепса', movement], 'the three filters');
      const [first] = await names(page);
      await page.fill('input[type=search]', first);
      expect((await names(page)).includes(first), `«${first}» is not found among the filtered`);
    });

    await step('another muscle group: a choice below that it has nothing for turns to «Все»', async () => {
      await page.click('text=Очистить поиск');
      await page.choose(FILTER, 'Икроножные', { nth: GROUP });
      same(await chosen(page), ['Икроножные', 'Все', 'Все'], 'the filters after another group');
      await listed(page, BASE);
    });

    await step('one group after another, one machine after another: the filters never end in an empty list', async () => {
      for (const group of (await options(page, GROUP)).slice(1).filter((_, index) => index % 4 === 0)) {
        await page.choose(FILTER, group, { nth: GROUP });
        await listed(page, BASE);
      }
      await page.choose(FILTER, 'Грудные', { nth: GROUP });
      for (const equipment of (await options(page, EQUIPMENT)).slice(-3)) {
        await page.choose(FILTER, equipment, { nth: EQUIPMENT });
        await listed(page, BASE);
        await page.choose(FILTER, (await options(page, MOVEMENT)).at(-1), { nth: MOVEMENT });
        await listed(page, BASE);
      }
    });

    await step('«Сбросить фильтры» of the panel brings the whole base back', async () => {
      await page.click('.catalog-filters-reset');
      same(await chosen(page), ['Все', 'Все', 'Все'], 'the filters after the reset');
      await listed(page, BASE, BASE);
      await page.gone('.training-exercise-count button');
    });
  }),

  journey(['У3', 'У10'], 'узнать, как делать упражнение: вариации и снаряд меняют технику и видео', async ({ page, step, look, open, server, person }) => {
    // The technique of every option of a card. The card is named by its key: a movement done with several
    // implements has a card for each of them under one name (#178).
    const techniques = async (key) => Object.fromEntries((await server.rows(`select axis->>'label' as axis, option->>'label' as option, option->>'technique_full' as text
      from exercises, jsonb_array_elements(variation_axes) axis, jsonb_array_elements(axis->'options') option where canonical_key = $1 and owner_id is null`, [key]))
      .map((row) => [`${row.axis}: ${row.option}`, row.text.replace(/\s+/g, ' ').trim()]));
    const BARBELL = 'rebuild_legs_2', KETTLEBELL = 'rebuild_legs_5';
    const text = async () => (await page.evaluate(`document.querySelector('.training-exercise-description-text').innerText`)).replace(/\s+/g, ' ').trim();
    const clip = () => page.evaluate(`document.querySelector('.training-exercise-detail-video img')?.getAttribute('src') ?? null`);
    const showsClip = async () => { await page.evaluate(`document.querySelector('.training-exercise-detail-video').scrollIntoView({ block: 'center' })`); await pictureLoads(page, '.training-exercise-detail-video img', 'the clip to load'); return clip(); };
    const active = () => page.evaluate(`[...document.querySelectorAll('.training-exercise-variation-options button[aria-pressed="true"]')].map((button) => button.innerText)`);
    // The row with exactly this name: «Приседания» also finds «Гакк-приседания…», which stand above it.
    const find = async (name) => { await page.fill('input[type=search]', name); return { nth: await page.until(async () => (await names(page)).indexOf(name) + 1, `«${name}» in the list`) - 1 }; };
    const hack = 'Выпады вперёд в гакк-тренажёре (обратные)';

    await step('the exercise is found and opens on its own screen', async () => {
      await register(page, open, person);
      // The clips are bound to the permanent numbers the live base gave its exercises; the sheets the
      // tester's base is built from do not hold them. The numbers of the three exercises of this walk.
      for (const [key, number] of [['rebuild_legs_2', 1], ['rebuild_legs_26', 25], ['rebuild_back_31', 313]]) await server.rows('update exercises set catalog_number = $2 where canonical_key = $1', [key, number]);
      // Both real choices now have clips (#366). Simulate a later option before its animation ships.
      await server.rows(`update exercises set variation_axes = jsonb_insert(variation_axes,
        '{0,options,2}', '{"label":"Новый вариант"}'::jsonb) where canonical_key = 'rebuild_legs_26' and owner_id is null`);
      await openExercises(page);
      await listed(page, BASE, BASE);
      await page.click('.exercise-library-row', await find(SQUAT));
      await page.see('.training-exercise-page');
      await page.see(`h1=${SQUAT}`);
      for (const word of ['Информация', 'ППБ', 'Ягодицы', 'Приводящие', 'Штанга', 'Вариации', 'Техника выполнения']) await page.seeText(word);
      // The row of the squat is its classic card, the one with the barbell on the shoulders.
      same(await active(), ['штанга на плечах', 'шире плеч', 'на полу'], 'the implement and the variation at first');
      await look();
    });

    await step('another variation: its own clip and its own technique', async () => {
      const authored = await techniques(BARBELL);
      const first = { clip: await showsClip(), text: await text() };
      same(first.text, authored['Постановка ног: шире плеч'], 'the technique at first');
      await page.click('button=на ширине плеч');
      same(await active(), ['штанга на плечах', 'на ширине плеч', 'на полу'], 'the variation after the tap');
      const second = await showsClip();
      expect(second && second !== first.clip, `the clip did not change: ${second}`);
      same(await text(), authored['Постановка ног: на ширине плеч'], 'the technique of the variation');
      await look();
      await page.click('button=на возвышении');
      const third = await showsClip();
      expect(![first.clip, second].includes(third), `the clip did not change with the heels: ${third}`);
      same(await text(), authored['Пятки: на возвышении'], 'the technique with the heels raised');
    });

    await step('«Подробнее» opens the whole technique, «Скрыть» folds it', async () => {
      const height = () => page.evaluate(`(() => { const box = document.querySelector('.training-exercise-description-text'); return [box.clientHeight, box.scrollHeight]; })()`);
      const [folded, whole] = await height();
      expect(folded < whole, 'the technique is not folded at first');
      await page.click('text=Подробнее');
      const [opened, all] = await height();
      expect(opened > folded && opened >= all - 1, `the technique is still cut: ${opened} of ${all}`);
      await look();
      await page.click('text=Скрыть');
      same((await height())[0], folded, 'the height after «Скрыть»');
    });

    // #178: «Снаряд» stands first under «Вариации». Another implement is another card of the base: it is
    // shown under the same name with its own tags, switches, clip and technique.
    await step('У10: «Снаряд»: the kettlebell has its own tag, switches, clip and technique under the same name; the barbell comes back', async () => {
      const implement = '.training-exercise-variation-options[aria-label="Снаряд"] button';
      const tags = () => page.evaluate(`[...document.querySelectorAll('.training-exercise-detail-tags .is-equipment, .training-exercise-detail-tags .is-equipment-extra')].map((tag) => tag.innerText.trim())`);
      same(await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(implement)})].map((button) => button.innerText)`), ['штанга на плечах', 'штанга на груди', 'штанга за спиной', 'гиря', 'без отягощения', 'тренажёр Смита'], 'the implements of the squat');
      same(await page.evaluate(`document.querySelector('.training-exercise-variation-axis strong').innerText`), 'Снаряд', 'the first switch under «Вариации»');
      const barbell = { clip: await showsClip(), tags: await tags() };
      await page.click('button=гиря');
      await page.until(async () => JSON.stringify(await active()) === JSON.stringify(['гиря', 'шире плеч']), 'the kettlebell with the switches of its own card');
      await page.see(`h1=${SQUAT}`);
      same(await tags(), ['Гиря'], 'the tag of the implement');
      same(await text(), (await techniques(KETTLEBELL))['Постановка ног: шире плеч'], 'the technique of the card with the kettlebell');
      const kettlebell = await showsClip();
      expect(kettlebell && kettlebell !== barbell.clip, `the clip did not change with the implement: ${kettlebell}`);
      await look();
      await page.click('button=штанга на плечах');
      await page.until(async () => JSON.stringify(await active()) === JSON.stringify(['штанга на плечах', 'шире плеч', 'на полу']), 'the barbell again, with its own switches');
      same(await tags(), barbell.tags, 'the tags of the barbell');
      same(await text(), (await techniques(BARBELL))['Постановка ног: шире плеч'], 'the technique of the card with the barbell');
      // A look at another implement changes nothing: the base holds both cards as they were.
      same((await server.rows(`select canonical_key as key, name from exercises where canonical_key in ($1, $2) order by canonical_key`, [BARBELL, KETTLEBELL])), [{ key: BARBELL, name: SQUAT }, { key: KETTLEBELL, name: SQUAT }], 'the two cards of the squat');
    });

    await step('both reverse lunges show the exact clip for the position of the second leg', async () => {
      await page.click('text=Назад к упражнениям');
      await page.gone('.training-exercise-page');
      await find(hack);
      await page.click(`button[aria-label="Информация об упражнении ${hack}"]`);
      await page.see(`h1=${hack}`);
      const supported = await showsClip();
      expect(supported.includes('/26-0-'), `wrong clip with support: ${supported}`);
      await page.click('button=без опоры');
      const unsupported = await showsClip();
      expect(unsupported.includes('/26-1-'), `wrong clip without support: ${unsupported}`);
      await page.click('button=с опорой');
      same(await showsClip(), supported, 'the clip with support after going back');
      await look();
    });

    await step('a variation without a clip says so instead of showing another one', async () => {
      await page.click('button=Новый вариант');
      await page.seeText('Видео выбранной вариации пока не добавлено');
      same(await clip(), null, 'the clip of the variation without one');
      await page.click('button=без опоры');
      expect(await showsClip(), 'the variation with a clip shows none');
      await page.click('button=Новый вариант');
      await page.seeText('Видео выбранной вариации пока не добавлено');
      same(await clip(), null, 'the clip after going back');
      await look();
    });

    // #239: how many arms work is not a switch. The row with both arms and the row with one arm are two
    // exercises, each with the clip and the technique of its own.
    await step('an exercise of one arm is a card of its own: its clip, its technique, no «Количество рук»', async () => {
      const row = 'Горизонтальная тяга к поясу в рычажном тренажёре';
      const oneArm = `${row} в одну руку`;
      const seen = {};
      for (const name of [row, oneArm]) {
        await page.click('text=Назад к упражнениям');
        await page.gone('.training-exercise-page');
        await find(name);
        await page.click(`button[aria-label="Информация об упражнении ${name}"]`);
        await page.see(`h1=${name}`);
        same(await active(), ['прямой'], `the switches of «${name}»: the grip alone`);
        const shown = await page.evaluate(`document.querySelector('.training-exercise-page').innerText`);
        expect(!shown.includes('Количество рук'), `«${name}» still asks how many arms work`);
        seen[name] = { clip: await showsClip(), text: await text() };
        await look();
      }
      expect(seen[row].clip !== seen[oneArm].clip, `one clip for both exercises: ${seen[row].clip}`);
      expect(seen[row].text !== seen[oneArm].text, 'one technique for both exercises');
    });
  }),

  journey(['У4', 'У5'], 'создать своё упражнение с фото, провести с ним тренировку и изменить его', async ({ page, step, look, open, server, person }) => {
    const own = 'Тяга резинки к поясу';
    const renamed = 'Тяга резинки к животу';
    let me;

    await step('У4: «Создать»: the name, the muscles, the equipment, the technique and a photo', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await openMine(page);
      await page.seeText('Пока нет своих упражнений');
      await page.click('button=Создать своё упражнение');
      await page.see('.training-exercise-editor-page');
      // Without a name there is nothing to save.
      expect(await page.evaluate(`document.querySelector('.exercise-library-create-actions .primary').disabled`), '«Создать» works without a name');
      await page.fill('.exercise-library-create-form input[required]', own);
      await page.choose('.exercise-library-create-form-grid select', 'Широчайшие');
      await page.choose('.exercise-library-create-form-grid select', 'Свой вес', { nth: 1 });
      await page.choose('.exercise-library-secondary-muscles select', 'Бицепс');
      await page.fill('.exercise-library-create-form textarea', 'Спина прямая, локти вдоль тела.');
      await page.attach('.exercise-library-photo-upload input[type=file]', PHOTO);
      await pictureLoads(page, '.exercise-library-photo-thumb img', 'the chosen photo in the form');
      await look();
      await page.click('.exercise-library-create-actions .primary');
      await page.gone('.training-exercise-editor-page');
    });

    await step('it is in «Мои упражнения» with its photo, also after the app is opened again, and not in «База»', async () => {
      const there = async () => { await listed(page, 1, 1); same(await names(page), [own], 'the own exercises'); await pictureLoads(page, '.exercise-library-row-photo img', 'the photo in the list'); };
      await there();
      same(await savedOwn(server, me), [{ name: own, muscle_group: 'Широчайшие', muscle_tags: ['Широчайшие', 'Бицепс'], equipment: 'Свой вес', description: 'Спина прямая, локти вдоль тела.', status: 'legacy', photos: 1 }], 'the saved exercise');
      await page.reload();
      await openMine(page);
      await there();
      await page.click('.exercise-library-row');
      await page.see(`h1=${own}`);
      for (const word of ['Широчайшие', 'Бицепс', 'Свой вес', 'Спина прямая, локти вдоль тела.', 'Видео пока нет']) await page.seeText(word);
      await pictureLoads(page, '.exercise-photo-gallery img', 'the photo of the exercise');
      await look();
      await page.click('text=Назад к упражнениям');
      await page.click('button=База');
      await page.fill('input[type=search]', own);
      await listed(page, BASE, 0);
    });

    await step('a program with it, and its workout is done', async () => {
      await page.click('button=Мои программы');
      await createProgram(page, 'С резинкой', [{ name: 'Спина', exercise: own, reps: 12 }]);
      await trainToday(page, own);
      same(await setsOf(server, me), [{ weight: 20, reps: 12, completed: true, own: true }], 'the recorded set');
    });

    await step('У5: «Редактировать упражнение»: another name, equipment and technique, the photo stays', async () => {
      await openMine(page);
      await page.click('.exercise-library-row');
      await page.click('text=Редактировать упражнение');
      await page.see('.training-exercise-editor-page');
      same(await page.evaluate(`[...document.querySelectorAll('.exercise-library-create-form select')].map((list) => list.value)`), ['Широчайшие', 'Свой вес', 'Бицепс', ''], 'what the form opens with');
      await page.fill('.exercise-library-create-form input[required]', renamed);
      await page.choose('.exercise-library-create-form-grid select', 'Тренажёр', { nth: 1 });
      await page.fill('.exercise-library-create-form textarea', 'Не откидывайтесь назад.');
      await page.click('button=Сохранить');
      await page.gone('.training-exercise-editor-page');
      await page.see(`h1=${renamed}`);
      for (const word of ['Тренажёр', 'Не откидывайтесь назад.']) await page.seeText(word);
      await pictureLoads(page, '.exercise-photo-gallery img', 'the photo after the edit');
      await look();
      await page.reload();
      await openMine(page);
      await listed(page, 1, 1);
      same(await names(page), [renamed], 'the own exercises after the app is opened again');
      same(await savedOwn(server, me), [{ name: renamed, muscle_group: 'Широчайшие', muscle_tags: ['Широчайшие', 'Бицепс'], equipment: 'Тренажёр', description: 'Не откидывайтесь назад.', status: 'legacy', photos: 1 }], 'the saved changes');
      same(await setsOf(server, me), [{ weight: 20, reps: 12, completed: true, own: true }], 'the recorded set after the edit');
      same(await programsWith(server, me), ['Спина'], 'the program after the edit');
    });

    await step('the past result has the same set under the new name', async () => {
      await page.click(tab('Главная'));
      await page.click('.workout-done .workout-btn');
      for (const word of ['Вы сделали это!', renamed, '20 кг × 12']) await page.seeText(word);
      await look();
    });
  }),

  journey('У6', 'удалить своё упражнение: из выбора оно пропадает, программа и результат остаются', async ({ page, step, look, open, server, person }) => {
    const own = 'Тяга резинки к поясу';
    let me;
    const files = async () => (await server.rows(`select count(*)::int as n from storage.objects where bucket_id = 'exercise-photos' and owner = $1`, [me]))[0].n;

    await step('an own exercise with a photo in a program of two workouts; the first is done', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await openMine(page);
      await page.click('button=Создать своё упражнение');
      await page.fill('.exercise-library-create-form input[required]', own);
      await page.attach('.exercise-library-photo-upload input[type=file]', PHOTO);
      await page.click('.exercise-library-create-actions .primary');
      await listed(page, 1, 1);
      await page.click('button=Мои программы');
      await createProgram(page, 'С резинкой', [{ name: 'Спина', exercise: own, reps: 12 }, { name: 'Спина ещё раз', exercise: own, reps: 15 }]);
      await trainToday(page, own);
      same(await setsOf(server, me), [{ weight: 20, reps: 12, completed: true, own: true }], 'the recorded set');
      same(await programsWith(server, me), ['Спина', 'Спина ещё раз'], 'the workouts of the program with it');
    });

    await step('У6: «Удалить упражнение» tells where it is used; «Отмена» keeps it, «Удалить» takes it away', async () => {
      await openMine(page);
      await page.click('.exercise-library-row');
      await page.click('text=Удалить упражнение');
      await page.see('h2=Удалить упражнение?');
      for (const word of ['Сохранённые программы и результаты не изменятся', 'В программах: 2 тренировки', 'В расписании: 2 тренировки', 'В истории: 1 тренировка']) await page.seeText(word);
      await look();
      await page.click('.program-detail-delete-buttons button:not(.danger)');
      await page.gone('.program-detail-delete-dialog');
      same((await savedOwn(server, me))[0].status, 'legacy', 'the exercise after «Отмена»');
      await page.click('text=Удалить упражнение');
      await page.click('.program-detail-delete-buttons .danger');
      await page.gone('.training-exercise-page');
      await page.seeText('Пока нет своих упражнений');
      same((await savedOwn(server, me))[0].status, 'retired', 'the deleted exercise that is used');
      expect(await files() === 1, 'the photo of a used exercise is gone');
    });

    await step('it cannot be chosen any more', async () => {
      await page.click('button=Мои программы');
      await page.click('.training-create-compact');
      await page.fill('.program-auto-textarea', 'Без резинки');
      await page.click('.create-program-next');
      await page.click('.cycle-add-workout');
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await sectionIs(page, 'Все упражнения', BASE, true);
      await sectionIs(page, 'Мои упражнения', 0, false);
      await sectionIs(page, 'Недавние упражнения', 0, false);
      await page.reload();
    });

    await step('the past result and the next workout of the program still have it', async () => {
      await page.see('.app-bottom-nav');
      await page.click(tab('Главная'));
      await page.click('.workout-done .workout-btn');
      for (const word of ['Вы сделали это!', own, '20 кг × 12', '240 кг']) await page.seeText(word);
      await look();
      await page.click('.completed-reference-done');
      same(await setsOf(server, me), [{ weight: 20, reps: 12, completed: true, own: true }], 'the recorded set after the deletion');
      same(await programsWith(server, me), ['Спина', 'Спина ещё раз'], 'the program after the deletion');
      await chooseDay(page, daysFromToday(2));
      await page.click('.summary-col.workout.ahead .workout-btn');
      await page.click('text=Тренировка 2 из 2');
      await page.click('.workout-carousel-slide:not([aria-hidden]) .summary-col.workout:not(.workout-done) .workout-btn', { timeout: 15000 });
      await page.seeText(own);
      await page.seeText('1 · 15 повт.');
    });

    await step('an exercise that is used nowhere is deleted for good, with its photo', async () => {
      await page.reload();
      await openMine(page);
      await page.click('button=Создать своё упражнение');
      await page.fill('.exercise-library-create-form input[required]', 'Проба');
      await page.attach('.exercise-library-photo-upload input[type=file]', PHOTO);
      await page.click('.exercise-library-create-actions .primary');
      await listed(page, 1, 1);
      same(await files(), 2, 'the photos kept');
      await page.click('.exercise-library-row');
      await page.click('text=Удалить упражнение');
      await page.seeText('«Проба» удалится вместе с фото и видео. Отменить это нельзя.');
      await page.click('.program-detail-delete-buttons .danger');
      await page.seeText('Пока нет своих упражнений');
      same((await savedOwn(server, me)).map((row) => row.name), [own], 'the exercises kept');
      await page.until(async () => (await files()) === 1, 'the photo of the deleted exercise to be removed');
    });
  }),

  // #284: «Недавние» and «Мои» start folded, so the whole base is on the screen at once.
  journey('У7', 'выбрать упражнение в программу и в идущую тренировку: из базы, из недавних, из своих и только что созданное', async ({ page, step, look, open, server, person }) => {
    const own = 'Шаги с резинкой';
    const incline = 'Жим лёжа на наклонной скамье';
    const diamond = 'Алмазные отжимания';
    const PICK = '.exercise-library-filter select';
    let me;
    const inWorkout = async () => (await server.rows(`select coalesce(x.name, e.exercise_name_snapshot) as name from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id
      left join exercises x on x.id = e.exercise_id where ws.user_id = $1 order by e.position`, [me])).map((row) => row.name);
    const cards = () => page.evaluate(`[...document.querySelectorAll('[data-session-exercise-id]')].map((card) => [${JSON.stringify([SQUAT, own, incline, diamond])}].flat().find((name) => card.innerText.includes(name)))`);
    const fillForm = async (name) => {
      await page.click('.exercise-library-create');
      await page.fill('.exercise-library-create-form input[required]', name);
      await page.choose('.exercise-library-create-form-grid select', 'Ягодицы');
      await page.click('.exercise-library-create-actions .primary');
      await page.gone('.exercise-library-create-form');
    };
    const added = (list, what) => page.until(async () => JSON.stringify(await cards()) === JSON.stringify(list), what);

    await step('the picker of a new program: the whole base, «Недавние» and «Мои» folded and empty', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await page.click(tab('Тренировки'));
      await page.click('.training-create-compact');
      await page.fill('.program-auto-textarea', 'Ноги');
      await page.click('.create-program-next');
      await page.click('.cycle-add-workout');
      await page.fill('.cycle-workout-name-input', 'Ноги');
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await sectionIs(page, 'Все упражнения', BASE, true);
      await sectionIs(page, 'Недавние упражнения', 0, false);
      await sectionIs(page, 'Мои упражнения', 0, false);
      await look();
    });

    await step('the filters and the search leave the squat, a tap ticks it', async () => {
      await page.choose(PICK, 'ППБ');
      await page.choose(PICK, 'Штанга', { nth: 1 });
      const [filtered] = await section(page, 'Все упражнения');
      expect(filtered > 0 && filtered < BASE, `the filters leave ${filtered}`);
      await tickExercise(page, SQUAT);
      await page.see('.exercise-library-row[aria-pressed="true"]');
      await page.seeText('Готово · 1');
    });

    await step('an own exercise made right there is chosen at once', async () => {
      await page.click('text=Очистить поиск');
      await page.choose(PICK, 'Все');
      await page.choose(PICK, 'Все', { nth: 1 });
      await fillForm(own);
      await page.seeText('Готово · 2');
      await sectionIs(page, 'Мои упражнения', 1, false);
      await page.click(openSection('Мои упражнения'));
      same(await names(page, '.exercise-library-section[aria-label="Мои упражнения"]'), [own], '«Мои упражнения»');
      await look();
    });

    await step('both are in the workout, in the order they were chosen, and in the saved program', async () => {
      await page.click('.create-program-next');
      await page.seeText('2 упражнения');
      same(await page.evaluate(`[...document.querySelectorAll('.program-workout-exercise-head strong')].map((name) => name.innerText)`), [SQUAT, own], 'the exercises of the workout');
      await page.fill('input[type=number]', '8');
      await page.fill('input[type=number]', '12', { nth: 1 });
      await page.click('.create-program-next');
      await page.click('.create-program-next');
      await page.seeText('Ритм и повторение цикла');
      await page.pick('input[type=date]', iso(new Date()));
      await page.click('.create-program-next');
      await page.see('.program-list-card-open');
      // The row of the squat is its classic card, with the barbell on the shoulders (#178).
      same((await server.rows(`select x.name, case when x.owner_id is null then x.canonical_key end as card from programs p join program_weeks pw on pw.program_id = p.id join program_workouts w on w.week_id = pw.id join program_workout_exercises e on e.workout_id = w.id
        join exercises x on x.id = e.exercise_id where p.owner_id = $1 order by e.position`, [me])).map((row) => [row.name, row.card]), [[SQUAT, 'rebuild_legs_2'], [own, null]], 'the saved program');
    });

    await step('the workout goes on, a set is done: the squat is in «Недавние упражнения» of its picker', async () => {
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.fill('input[aria-label="Вес, кг"]', '40');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.click('.rest-countdown-stop');
      await page.until(async () => (await server.rows('select 1 from user_recent_exercises where user_id = $1', [me])).length === 1, 'the squat to be noted as recent');
      await page.click('.workout-add-exercise:not(.workout-add-superset)');
      await sectionIs(page, 'Все упражнения', BASE + 1, true);
      await sectionIs(page, 'Недавние упражнения', 1, false);
      await sectionIs(page, 'Мои упражнения', 1, false);
      await page.click(openSection('Недавние упражнения'));
      same(await names(page, '.exercise-library-section[aria-label="Недавние упражнения"]'), [SQUAT], '«Недавние упражнения»');
      await look();
    });

    await step('an exercise of the base is found and added at the end of this workout', async () => {
      await page.fill('.exercise-library-search input', 'алмазн');
      await sectionIs(page, 'Все упражнения', 1, true);
      await page.click('.exercise-library-section[aria-label="Все упражнения"] .exercise-library-row');
      await page.seeText('Куда добавить упражнение?');
      await page.click('text=Только в эту тренировку');
      await page.gone('.replace-modal');
      await added([SQUAT, own, diamond], 'the card of the added exercise');
      same(await inWorkout(), [SQUAT, own, diamond], 'the exercises of the workout');
      await look();
    });

    await step('an own one from «Мои упражнения», and one made in the picker of the workout', async () => {
      await page.click('.workout-add-exercise:not(.workout-add-superset)');
      await page.click(openSection('Мои упражнения'));
      await page.click('.exercise-library-section[aria-label="Мои упражнения"] .exercise-library-row');
      await page.click('text=Только в эту тренировку');
      await page.gone('.replace-modal');
      await added([SQUAT, own, diamond, own], 'the card of the own exercise');
      await page.click('.workout-add-exercise:not(.workout-add-superset)');
      await page.see('.exercise-library-create');
      await fillForm('Мостик с резинкой');
      await page.seeText('Куда добавить упражнение?');
      await page.click('text=Только в эту тренировку');
      await page.gone('.replace-modal');
      await page.until(async () => (await inWorkout()).at(-1) === 'Мостик с резинкой', 'the new exercise at the end of the workout');
      await page.seeText('Мостик с резинкой');
    });

    await step('the app is opened again: the workout goes on with everything that was chosen', async () => {
      await page.reload();
      await page.click('text=Продолжить');
      await page.see('.workout-pause-button');
      await page.seeText('Мостик с резинкой');
      same(await inWorkout(), [SQUAT, own, diamond, own, 'Мостик с резинкой'], 'the exercises of the workout');
      same((await cards()).slice(0, 4), [SQUAT, own, diamond, own], 'the cards of the workout');
    });
  }),
];
