// The paths of the section «Статистика» (С) of docs/user-journeys.md.
// The numbers a journey waits for are counted here from what the person entered, never read from the screen.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root, APP, tab, journey, expect, same, iso, daysFromToday, dayLabel, register, tickExercise, createProgram, finishWorkout } from './common.mjs';

const squat = 'Приседания со штангой на плечах';
const bench = 'Жим штанги лёжа на горизонтальной скамье';
// Three different pictures: an angle must not get the photo of another one.
const PHOTOS = [1, 2, 3].map((number) => path.join(root, `public/assets/home-slider-ad-${number}.webp`));
const ANGLES = ['Анфас', 'Сзади', 'Сбоку'];
const MEASURES = ['Вес', 'Талия', 'Грудь', 'Ягодицы', 'Бёдра', 'Рука', 'Плечи', 'Шея', 'Икра', 'Предплечье'];

const plain = (value) => String(value).replace(/\s+/g, ' ').trim();
const format = (options) => { const formatter = new Intl.DateTimeFormat('ru-RU', options); return (date) => plain(formatter.format(date)); };
/** «23 дек. 2026 г.» */
const shortDay = format({ day: 'numeric', month: 'short', year: 'numeric' });
/** «23 декабря 2026 г.» */
const fullDay = (date) => `${dayLabel(date)} г.`;

const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
const texts = (page, selector) => page.evaluate(`window.__smoke.find(${JSON.stringify(selector)}).map((el) => el.innerText.replace(/\\s+/g, ' ').trim())`);
const until = (page, probe, wanted, what, timeout) => page.until(async () => JSON.stringify(await probe()) === JSON.stringify(wanted), `${what}: ${JSON.stringify(wanted)}`, timeout)
  // The failure says what was there instead.
  .catch(async (error) => { throw new Error(`${error.message}, got ${JSON.stringify(await probe())}`); });

async function openStatistics(page, section) {
  await page.click(tab('Статистика'));
  await page.see('.statistics-tabs');
  if (section) await openSection(page, section);
}
async function openSection(page, section) {
  await page.click(`text=${section}`);
  await until(page, () => texts(page, '.statistics-tabs button.active'), [section], 'the chosen tab');
}
async function signIn(page, open, person) {
  await open(APP, page);
  await page.fill('input[type=email]', person.email);
  await page.fill('input[type=password]', person.password);
  await page.click('.auth-submit');
  await page.see('.app-bottom-nav');
}

/** The cards of a section as a person reads them: { Тоннаж: ['480 кг', 'только рабочие'], … }. */
const cards = (page) => page.evaluate(`Object.fromEntries(window.__smoke.find('.statistics-favoritable-card').map((card) => [card.querySelector('.statistics-card-label span').innerText.trim(), [card.querySelector(':scope > strong').innerText.trim(), card.querySelector('small').innerText.trim()]]))`);
const averages = (page) => page.evaluate(`Object.fromEntries(window.__smoke.find('.statistics-average-grid article').map((card) => [card.querySelector('.statistics-card-label span').innerText.trim(), card.querySelector(':scope > strong').innerText.trim()]))`);
const history = (page) => texts(page, '.statistics-recent-list article');

const kilograms = (value) => (value >= 1000 ? `${Math.round(value / 100) / 10} тыс. кг` : `${value} кг`);
const minutes = (value) => (value >= 60 ? `${Math.floor(value / 60)} ч ${Math.round(value % 60)} мин` : `${Math.round(value)} мин`);
/** What «Тренировки» must show for these workouts: { date, name, minutes, volume, sets }. */
function summary(workouts) {
  const sum = (field) => workouts.reduce((total, workout) => total + workout[field], 0);
  const count = workouts.length;
  return {
    cards: {
      Тренировок: [String(count), 'завершено'],
      Время: [`${Math.round(sum('minutes') / 6) / 10} ч`, minutes(sum('minutes'))],
      Тоннаж: [kilograms(sum('volume')), 'только рабочие'],
      Подходов: [String(sum('sets')), 'рабочих'],
    },
    averages: { Время: minutes(sum('minutes') / count), Тоннаж: kilograms(Math.round(sum('volume') / count)), Подходов: String(Math.round((sum('sets') / count) * 10) / 10) },
    history: [...workouts].sort((a, b) => b.date - a.date).map((workout) => `${workout.name} ${shortDay(workout.date)} · ${minutes(workout.minutes)} ${kilograms(workout.volume)}`),
  };
}
async function seeSummary(page, workouts, what) {
  const wanted = summary(workouts);
  await until(page, () => cards(page), wanted.cards, `the numbers of ${what}`);
  await until(page, () => averages(page), wanted.averages, `the averages of ${what}`);
  await until(page, () => history(page), wanted.history, `the history of ${what}`);
}

/** The workout of today from «Начать» to «Готово»; `more` is what else is done in it before the end. */
async function train(page, server, me, sets, more = async () => {}) {
  await page.click(tab('Главная'));
  await page.click('.workout-btn');
  await page.click('text=К тренировке');
  await page.click('text=Начать');
  await page.see('.workout-pause-button');
  for (const [index, weight] of sets.entries()) {
    await page.fill('input[aria-label="Вес, кг"]', weight, { nth: index });
    await page.click('.exercise-set-check:not([aria-label="Снять отметку"])');
    await page.click('.rest-countdown-stop');
  }
  await more();
  // Nobody trains for 47 minutes here: the start is moved back, the end is the person's.
  await server.rows(`update workout_sessions set started_at = now() - interval '47 minutes' where user_id = $1 and status = 'active'`, [me]);
  await finishWorkout(page);
  await page.seeText('Вы сделали это!');
  await page.click('.completed-reference-done');
  await page.see('.app-bottom-nav');
}

/** «Замеры»: the date, the values by the name of the field, «Сохранить замеры». */
async function saveMeasurement(page, date, values) {
  await page.pick('.statistics-measurement-form input[type=date]', iso(date));
  for (const [name, value] of Object.entries(values)) await page.fill('.statistics-measurement-form input:not([type=date])', value, { nth: MEASURES.indexOf(name) });
  await page.click('text=Сохранить замеры');
}
const measured = async (server, me) => (await server.rows(`select measured_on::text as day, weight::float8, waist::float8, chest::float8, glutes::float8, thighs::float8, arm::float8, shoulders::float8, neck::float8, calf::float8, forearm::float8
  from user_statistics_measurements where user_id = $1 order by measured_on`, [me])).map((row) => Object.values(row));

/** «Фото»: a picture of the phone for one angle of the chosen date. */
const addPhoto = async (page, date, angle, file) => {
  await page.attach(`.statistics-photo-angle-entry article:nth-child(${ANGLES.indexOf(angle) + 1}) input[type=file]`, file);
  await page.see(`.statistics-photo-angle-preview img[alt="${angle} ${shortDay(date)}"]`);
};
/** «Сравнение» as it is on the screen: a line a date, with the angles whose picture is really drawn. */
const comparison = (page) => page.evaluate(`window.__smoke.find('.statistics-photo-date-list article').map((group) => [
  group.querySelector('.statistics-photo-date-head').innerText.replace(/\\s+/g, ' ').trim(),
  ...[...group.querySelectorAll('.statistics-photo-triptych > div')].map((place) => { const img = place.querySelector('img'); return place.querySelector('small').innerText.trim() + ': ' + (img ? (img.complete && img.naturalWidth > 0 ? 'фото' : 'не нарисовано') : place.querySelector('span').innerText.trim()); }),
])`);
const group = (date, angles) => [`${shortDay(date)} ${angles.length}/3 фото`, ...ANGLES.map((angle) => `${angle}: ${angles.includes(angle) ? 'фото' : 'Нет фото'}`)];
/** The files of the person in the storage of the server (#204). */
const storedFiles = async (server, me) => (await server.rows(`select name from storage.objects where bucket_id = 'progress-photos' and name like $1 || '/%'`, [me])).length;
/** The photos of the person whose picture still lies in the row as text, as before #204. */
const notMoved = async (server, me) => (await server.rows('select count(*)::int as rows from user_statistics_photos where user_id = $1 and (image_data is not null or image_path is null)', [me]))[0].rows;
/** What a drawn photo looks like: the same picture gives the same mark wherever it came from. */
const drawn = (page, selector) => page.evaluate(`(() => { const img = document.querySelector(${JSON.stringify(selector)}); const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 30; canvas.getContext('2d').drawImage(img, 0, 0, 24, 30); return canvas.toDataURL(); })()`);
/** The browser cleared the pictures the phone kept, as it does when the memory runs out. */
const clearPicturesOfPhone = (page) => page.evaluate(`new Promise((resolve, reject) => {
  const open = indexedDB.open('gym-app-progress-photos');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => { const work = open.result.transaction('files', 'readwrite'); work.objectStore('files').clear(); work.oncomplete = () => { open.result.close(); resolve(true); }; work.onerror = () => reject(work.error); };
})`);
const keptPhotos = async (server, me) => (await server.rows('select taken_on::text as day, angle from user_statistics_photos where user_id = $1 order by taken_on, angle', [me])).map((row) => `${row.day} ${row.angle}`);

/**
 * The person comes back to the app on this phone; that is when it reads what other devices saved
 * (#205: nothing is asked on a timer). A return a moment after the last read asks nothing, so the
 * return is repeated until the wanted thing has arrived.
 */
const backToApp = (somePhone, arrived, what) => somePhone.until(async () => {
  await somePhone.evaluate(`window.dispatchEvent(new Event('focus'))`);
  return arrived();
}, what, 20000);

/** A finger that goes down the screen by `distance` and lets go. */
async function pull(page, from, distance) {
  const touch = (type, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 190, y }] });
  const top = await page.evaluate(`(() => { window.scrollTo(0, 0); const box = document.querySelector(${JSON.stringify(from)}).getBoundingClientRect(); return box.bottom + 4; })()`);
  await touch('touchStart', top);
  for (let step = 1; step <= 10; step += 1) await touch('touchMove', top + (distance * step) / 10);
  await touch('touchEnd');
}

export const journeys = [
  journey(['С1', 'С3', 'С6'], 'открыть статистику, провести тренировку, найти её в цифрах и собрать «Избранное»', async ({ page, step, look, open, server, person }) => {
    const today = new Date();
    // 60 × 10 + 70 × 3; the warm-up is not counted.
    const workout = { date: today, name: 'Ноги', minutes: 47, volume: 810, sets: 2 };
    let me;
    const favorites = async () => (await server.rows('select favorites from user_statistics_preferences where user_id = $1', [me]))[0]?.favorites;
    const chosen = () => texts(page, '.statistics-favorites-toolbar strong');

    await step('С1: a new person opens «Статистика»: each of the four tabs opens its own section', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, 'Ноги дома', [{ name: 'Ноги', exercise: squat, reps: [10, 3] }]);
      await openStatistics(page);
      await page.seeText('Здесь пока нет показателей');
      for (const [section, own] of [['Тренировки', 'В этом периоде пока нет тренировок'], ['Замеры', 'Добавить замеры'], ['Фото', 'Три одинаковых ракурса'], ['Избранное', 'Здесь пока нет показателей']]) {
        await openSection(page, section);
        await page.seeText(own);
        // The period stands over the two sections that count by it.
        same(await page.count('.statistics-period-shell'), ['Избранное', 'Тренировки'].includes(section) ? 1 : 0, `the choice of the period in «${section}»`);
      }
    });

    await step('a workout with a warm-up and two working sets is done to the end', async () => {
      await train(page, server, me, ['60', '70'], async () => {
        await page.click('text=+ Разминка');
        await until(page, () => page.count('input[aria-label="Вес, кг"]'), 3, 'the row of the warm-up');
        // The warm-up stands before the working sets.
        await page.fill('input[aria-label="Вес, кг"]', '20');
        await page.fill('input[aria-label="Повторы"]', '15');
        await page.click('.exercise-set-check:not([aria-label="Снять отметку"])');
        await page.click('.rest-countdown-stop');
      });
      same((await server.rows(`select ps.set_type, ps.weight::float8 as weight, ps.reps, ps.completed from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id
        join workout_sessions ws on ws.id = e.workout_session_id where ws.user_id = $1 order by ps.weight`, [me])).map((row) => Object.values(row)),
      [['warmup', 20, 15, true], ['working', 60, 10, true], ['working', 70, 3, true]], 'the recorded sets');
    });

    await step('С3: «Тренировки» counts it: one workout, its time, tonnage and sets, the line in «История»', async () => {
      await openStatistics(page, 'Тренировки');
      await seeSummary(page, [workout], 'this month');
      await look();
    });

    await step('С6: «+ Добавить»: three numbers of the list become cards of «Избранное»', async () => {
      await openSection(page, 'Избранное');
      same(await chosen(), ['Пока пусто'], 'the counter before');
      await page.click('text=+ Добавить');
      for (const name of ['Количество тренировок', 'Тоннаж', 'Силовые показатели']) await page.click(`.statistics-favorite-picker-list button:nth-child(${1 + (await texts(page, '.statistics-favorite-picker-list button strong')).indexOf(name)})`);
      await look();
      await page.click('text=Готово');
      await page.gone('.statistics-favorite-picker');
      await until(page, chosen, ['3 в избранном'], 'the counter');
      const { Тренировок, Тоннаж } = summary([workout]).cards;
      await until(page, () => cards(page), { Тренировок, Тоннаж }, 'the cards');
      // The best set is the one with the higher estimate, not the heavier one: 60 × (1 + 10 / 30) = 80, 70 × (1 + 3 / 30) = 77.
      await page.seeText(`${squat} 60 кг × 10 · e1RM 80 кг`);
    });

    await step('С6: ♡ on a card of «Тренировки» adds it too, ♥ in «Избранное» takes one away', async () => {
      await openSection(page, 'Тренировки');
      // «Подходов» of the period is the first of the two hearts with this name, the other is of one workout.
      await page.click('.statistics-metric-grid button[aria-label="Добавить Подходов в избранное"]');
      await page.see('.statistics-metric-grid button[aria-label="Убрать Подходов из избранного"]');
      await openSection(page, 'Избранное');
      await until(page, chosen, ['4 в избранном'], 'the counter');
      await page.click('button[aria-label="Убрать Тоннаж из избранного"]');
      await until(page, chosen, ['3 в избранном'], 'the counter after one is taken away');
      await until(page, favorites, ['workouts.count', 'workouts.sets', 'workouts.strength'], 'the favourites in the database');
      await look();
    });

    await step('the app is opened again: «Избранное» and the numbers are as they were', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page);
      await until(page, chosen, ['3 в избранном'], 'the counter');
      const { Тренировок, Подходов } = summary([workout]).cards;
      await until(page, () => cards(page), { Тренировок, Подходов }, 'the cards');
      await page.seeText(`${squat} 60 кг × 10 · e1RM 80 кг`);
      await openSection(page, 'Тренировки');
      await seeSummary(page, [workout], 'this month');
    });

    await step('С6: without the internet «Избранное» says that the workouts did not load, never «Тренировок 0»; «Повторить» brings the cards back', async () => {
      await openSection(page, 'Замеры');
      await saveMeasurement(page, today, { Вес: '61,5' });
      await page.click('button[aria-label="Добавить Вес в избранное"]');
      await until(page, favorites, ['measurements.weight', 'workouts.count', 'workouts.sets', 'workouts.strength'], 'the favourites in the database');
      await page.evaluate(`localStorage.setItem('journeys-network', 'off')`);
      // The app writes the refused requests to the console.
      page.expectError(/Failed to fetch|^Object$|Unable to .*/);
      // «Статистика» is opened anew: its workouts are asked for again and do not come.
      await page.click(tab('Главная'));
      await openStatistics(page);
      await page.seeText('Не удалось загрузить статистику');
      await until(page, () => cards(page), {}, 'cards drawn from workouts that did not come');
      expect(!(await page.evaluate('document.body.innerText')).includes('Силовые показатели'), 'the strength of workouts that did not come is drawn');
      // The measurement is kept on the phone: its card stays.
      await page.seeText('61,5 кг');
      await until(page, chosen, ['4 в избранном'], 'the counter');
      await look();
      await page.evaluate(`localStorage.removeItem('journeys-network')`);
      // The phone says that the network is back.
      await page.evaluate(`window.dispatchEvent(new Event('online'))`);
      await page.click('text=Повторить');
      const { Тренировок, Подходов } = summary([workout]).cards;
      await until(page, () => cards(page), { Тренировок, Подходов }, 'the cards after «Повторить»');
      await page.seeText(`${squat} 60 кг × 10 · e1RM 80 кг`);
      await page.gone('text=Не удалось загрузить статистику');
    });
  }),

  journey(['С5', 'С4', 'С2'], 'посмотреть силовые показатели, тоннаж тренировки на графике и прошлые периоды', async ({ page, step, look, open, server, person }) => {
    const today = new Date();
    const oldPress = 'Жим в старом тренажёре';
    const pushUps = 'Отжимания от пола, старая карточка';
    // The previous week, the previous month and the previous year have a workout on any day the journey is walked.
    const workouts = [
      { date: today, name: 'Ноги', minutes: 47, volume: 60 * 10 + 70 * 3 + 42.5 * 6, sets: 3, squat: 60 },
      { date: daysFromToday(-7), name: 'Неделю назад', minutes: 44, volume: 55 * 10 + 40 * 8, sets: 3, squat: 55 },
      { date: new Date(today.getFullYear(), today.getMonth() - 1, 15, 12), name: 'Месяц назад', minutes: 35, volume: 50 * 10, sets: 1, squat: 50 },
      { date: new Date(today.getFullYear() - 1, 6, 1, 12), name: 'Год назад', minutes: 30, volume: 45 * 10, sets: 1, squat: 45 },
    ];
    const [now, weekAgo] = workouts;
    let me;
    const label = async () => (await texts(page, '.statistics-period-label strong'))[0];
    const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    const monday = (date) => { const day = new Date(date); day.setDate(day.getDate() - ((day.getDay() + 6) % 7)); return day; };
    /** The period of the date: its name on the screen and the workouts that are in it. */
    const period = (type, date) => {
      const inside = {
        Год: (other) => other.getFullYear() === date.getFullYear(),
        Месяц: (other) => other.getFullYear() === date.getFullYear() && other.getMonth() === date.getMonth(),
        Неделя: (other) => iso(monday(other)) === iso(monday(date)),
      }[type];
      const sunday = monday(date); sunday.setDate(sunday.getDate() + 6);
      const dayAndMonth = format({ day: 'numeric', month: 'short' });
      const name = { Год: String(date.getFullYear()), Месяц: capital(format({ month: 'long', year: 'numeric' })(date)), Неделя: capital(`${dayAndMonth(monday(date))} — ${dayAndMonth(sunday)} ${sunday.getFullYear()}`) }[type];
      return { name, workouts: workouts.filter((workout) => inside(workout.date)) };
    };
    const seePeriod = async (type, date) => {
      const { name, workouts: own } = period(type, date);
      await until(page, label, name, 'the name of the period');
      expect(own.length, `the journey has no workout in «${name}»`);
      await seeSummary(page, own, `«${name}»`);
    };
    const strength = () => page.evaluate(`Object.fromEntries(window.__smoke.find('.statistics-exercise-list .statistics-exercise-row').map((row) => [row.querySelector('strong').innerText.trim(), [row.querySelector('span').innerText.replace(/\\s+/g, ' ').trim(), row.querySelector('polyline').getAttribute('points').split(' ').length]]))`);

    await step('a workout of today with two exercises, the second one added on the way', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, 'Ноги и жим', [{ name: 'Ноги', exercise: squat, reps: [10, 3] }]);
      await train(page, server, me, ['60', '70'], async () => {
        await page.click('text=Добавить упражнение');
        await tickExercise(page, bench);
        await page.click('text=Только в эту тренировку');
        await page.gone('.workout-modal-shell');
        await until(page, () => page.count('.exercise-card-title'), 2, 'the card of the second exercise');
        const last = (await page.count('input[aria-label="Вес, кг"]')) - 1;
        await page.fill('input[aria-label="Вес, кг"]', '42,5', { nth: last });
        await page.fill('input[aria-label="Повторы"]', '6', { nth: last });
        await page.click('.exercise-set-check:not([aria-label="Снять отметку"])');
        await page.click('.rest-countdown-stop');
      });
    });

    await step('the workouts of the past weeks are put behind it', async () => {
      // Time that has passed: a person cannot train a week, a month and a year ago. Three workouts
      // are put into the database the way the app leaves them there. One of them is recorded on the
      // cards of the exercise base of the autumn, told by their measurement contract.
      const cardOf = async (name, type, load) => (await server.rows(`insert into exercises (name, muscle_group, equipment, exercise_type, movement_type, status, source_sheet, measurement_type, load_mode, laterality)
        values ($1, 'Грудь', 'Тренажёр', 'Силовое', 'Силовое', 'retired', 'Старая база', $2, $3, 'bilateral') returning id`, [name, type, load]))[0].id;
      const old = [[oldPress, 'weight_reps', 'machine_indicated', [40, 8]], [pushUps, 'bodyweight_reps', 'bodyweight', [null, 12]]];
      const [{ program, exercise }] = await server.rows(`select sw.user_program_id as program, e.exercise_id as exercise from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id
        join workout_session_exercises e on e.workout_session_id = ws.id where ws.user_id = $1 and e.exercise_name_snapshot = $2`, [me, squat]);
      for (const [index, workout] of workouts.entries()) {
        if (workout === now) continue;
        const [{ id: scheduled }] = await server.rows(`insert into scheduled_workouts (user_program_id, sequence_number, week_number, workout_name, scheduled_date, status) values ($1, $2, 1, $3, $4, 'completed') returning id`, [program, 100 + index, workout.name, iso(workout.date)]);
        const [{ id: session }] = await server.rows(`insert into workout_sessions (user_id, scheduled_workout_id, status, started_at, ended_at, active_duration_seconds) values ($1, $2, 'completed', $3, $3, $4) returning id`, [me, scheduled, `${iso(workout.date)}T12:00:00Z`, workout.minutes * 60]);
        const performed = async (position, id, name) => (await server.rows('insert into workout_session_exercises (workout_session_id, exercise_id, exercise_name_snapshot, position) values ($1, $2, $3, $4) returning id', [session, id, name, position]))[0].id;
        await server.rows(`insert into performed_sets (workout_session_exercise_id, set_number, weight, reps, completed) values ($1, 1, $2, 10, true)`, [await performed(1, exercise, squat), workout.squat]);
        if (workout === weekAgo) for (const [at, [name, type, load, result]] of old.entries()) {
          const id = await cardOf(name, type, load);
          await server.rows('insert into performed_sets (workout_session_exercise_id, set_number, completed, weight, reps) values ($1, 1, true, $2, $3)', [await performed(2 + at, id, name), ...result]);
        }
      }
    });

    await step('С5: «Силовые показатели» of the year: the best set, the estimate and the line of every exercise', async () => {
      await openStatistics(page, 'Тренировки');
      await page.click('text=Год');
      const year = period('Год', today).workouts;
      // weight × (1 + reps / 30); a point of the line is a day.
      await until(page, strength, {
        [squat]: ['60 кг × 10 · e1RM 80 кг', year.length],
        ...(year.includes(weekAgo) ? { [bench]: ['42.5 кг × 6 · e1RM 51 кг', 1], [oldPress]: ['40 кг × 8 · e1RM 51 кг', 1] } : { [bench]: ['42.5 кг × 6 · e1RM 51 кг', 1] }),
      }, 'the strength of the year');
      await page.evaluate(`document.querySelector('.statistics-exercise-list').scrollIntoView({ block: 'center' })`);
      await look();
    });

    await step('С4: a tap on a bar of the tonnage shows its day and kilograms, one more tap hides them', async () => {
      const bar = (workout) => `button=${fullDay(workout.date)}: ${plain(workout.volume.toLocaleString('ru-RU'))} кг`;
      const shown = () => texts(page, '.statistics-chart-selected');
      const year = period('Год', today).workouts;
      same(await page.count('.statistics-volume-column'), year.length, 'the bars of the year');
      // #326: the scale starts at zero, and every bar stands over its own date.
      const drawn = await page.evaluate(`(() => {
        const middle = (el) => { const box = el.getBoundingClientRect(); return box.left + box.width / 2; };
        const dates = window.__smoke.find('.statistics-chart-x-axis span');
        const plot = document.querySelector('.statistics-volume-plot').getBoundingClientRect();
        return { marks: window.__smoke.find('.statistics-volume-scale span').map((el) => el.innerText.trim()), bars: window.__smoke.find('.statistics-volume-column').map((column, index) => {
          const bar = column.querySelector('i').getBoundingClientRect();
          return { date: dates[index]?.innerText.trim(), aside: Math.round(Math.abs(middle(column.querySelector('i')) - middle(dates[index]))), onTheFloor: Math.round(plot.bottom - bar.bottom), height: bar.height / plot.height };
        }) };
      })()`);
      const inOrder = [...year].sort((a, b) => a.date - b.date);
      // The marks are numbers: «кг» stands once, in «Тоннаж, кг» over them.
      same(drawn.marks.at(-1), '0', 'the bottom of the scale');
      const top = Number(drawn.marks[0].replace(' тыс.', '')) * (drawn.marks[0].includes('тыс.') ? 1000 : 1);
      expect(top >= now.volume && top < now.volume * 2, `the top of the scale ${drawn.marks[0]} does not suit ${now.volume} kg`);
      same(drawn.bars.map((one) => one.date), inOrder.map((workout) => format({ day: '2-digit', month: '2-digit' })(workout.date)), 'the dates under the bars');
      same(drawn.bars.map((one) => [one.aside <= 1, one.onTheFloor]), inOrder.map(() => [true, 0]), 'every bar stands on the zero line over its own date');
      // A bar is as tall as its tonnage is of the top of the scale.
      for (const [index, workout] of inOrder.entries()) expect(Math.abs(drawn.bars[index].height - workout.volume / top) < 0.02, `the bar of «${workout.name}» is ${drawn.bars[index].height} of the chart, its tonnage is ${workout.volume / top} of ${top} kg`);
      await page.click(bar(now));
      await until(page, shown, [`${fullDay(today)} 1 065 кг`], 'what the bar says');
      await look();
      // In the first days of January the year has one workout.
      if (year.includes(weekAgo)) {
        await page.click(bar(weekAgo));
        await until(page, shown, [`${fullDay(weekAgo.date)} 870 кг`], 'what the next bar says');
        await page.click(bar(weekAgo));
      } else await page.click(bar(now));
      await page.gone('.statistics-chart-selected');
    });

    await step('С2: «Год», «Месяц», «Неделя»: the name of the period and its numbers', async () => {
      for (const type of ['Год', 'Месяц', 'Неделя']) {
        await page.click(`text=${type}`);
        await seePeriod(type, today);
      }
    });

    await step('С2: ‹ opens the previous week, month and year with their own numbers; the name of the period returns to the current one', async () => {
      const previous = { Неделя: weekAgo.date, Месяц: workouts[2].date, Год: workouts[3].date };
      for (const [type, date] of Object.entries(previous)) {
        await page.click(`text=${type}`);
        // One press, one period, on the 31st too (#325).
        await page.click('button[aria-label="Предыдущий период"]');
        await seePeriod(type, date);
        if (type === 'Неделя') {
          // What is not weight × repetitions stands by itself and only in its own period.
          await page.seeText('Результаты по типам нагрузки');
          same((await texts(page, '.statistics-section:last-child .statistics-exercise-row')).map((row) => row.replace(/ Нет сопоставимого.*/, '')), [`${pushUps} ${iso(date)} · 12 повт.`], 'the results outside the tonnage');
        }
        await look();
        await page.click('.statistics-period-label');
        await seePeriod(type, today);
      }
    });

    await step('С2: › goes on from a past week back to this one, and further to a week without workouts', async () => {
      await page.click('text=Неделя');
      await page.click('button[aria-label="Предыдущий период"]');
      await seePeriod('Неделя', weekAgo.date);
      await page.click('button[aria-label="Следующий период"]');
      await seePeriod('Неделя', today);
      await page.click('button[aria-label="Следующий период"]');
      await page.seeText('В этом периоде пока нет тренировок');
      same(await label(), period('Неделя', daysFromToday(7)).name, 'the next week');
    });
  }),

  journey(['С7', 'С8', 'С9'], 'записать замеры тела, посмотреть, как они менялись, и удалить ошибочный', async ({ page, step, look, open, server, person }) => {
    const today = new Date();
    const before = daysFromToday(-20);
    const between = daysFromToday(-9);
    const first = { Вес: '64,5', Талия: '72', Грудь: '91', Ягодицы: '98', Бёдра: '56', Рука: '28', Плечи: '104', Шея: '32', Икра: '36', Предплечье: '24' };
    const last = { Вес: '62.8', Талия: '69,5', Грудь: '90', Ягодицы: '97', Бёдра: '55', Рука: '28,5', Плечи: '105', Шея: '31,5', Икра: '35,5', Предплечье: '24,5' };
    const number = (value) => Number(value.replace(',', '.'));
    const shown = (value) => value.replace('.', ',');
    const row = (date, values) => [iso(date), ...MEASURES.map((name) => (values[name] ? number(values[name]) : null))];
    let me;
    const rows = () => texts(page, '.statistics-measurement-history article');
    const line = (date, values) => `${shortDay(date)} ${values.Вес ? `${number(values.Вес)} кг` : 'Вес —'} ${MEASURES.slice(1).map((name) => `${name} ${values[name] ? number(values[name]) : '—'}`).join(' ')} Удалить`;
    const chart = () => texts(page, '.statistics-trend-value');

    await step('С7: a measurement of three weeks ago with all ten values', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await openStatistics(page, 'Замеры');
      await page.seeText('Замеров пока нет.');
      await saveMeasurement(page, before, first);
      await until(page, rows, [line(before, first)], 'the line in «История / Замеры»');
      await until(page, chart, [`Вес 64,5 кг ${fullDay(before)}`], 'the last value on the graph');
      await until(page, () => measured(server, me), [row(before, first)], 'the measurement in the database');
    });

    await step('С7: a measurement of today: a new line above, the graph shows the last value', async () => {
      await saveMeasurement(page, today, last);
      await until(page, rows, [line(today, last), line(before, first)], 'the lines, new above');
      await until(page, chart, [`Вес 62,8 кг ${fullDay(today)}`], 'the last value on the graph');
      await look();
    });

    await step('С8: every button of the graph shows its own values, a tap on a point its date and value', async () => {
      for (const name of MEASURES) {
        const unit = name === 'Вес' ? 'кг' : 'см';
        await page.click(`.statistics-measurement-selector button:nth-child(${MEASURES.indexOf(name) + 1})`);
        await until(page, chart, [`${name} ${shown(last[name])} ${unit} ${fullDay(today)}`], `the graph «${name}»`);
        same(await page.evaluate(`window.__smoke.find('.statistics-scaled-dot').map((dot) => dot.getAttribute('aria-label').replace(/\\s+/g, ' '))`), [`${fullDay(before)}: ${shown(first[name])} ${unit}`, `${fullDay(today)}: ${shown(last[name])} ${unit}`], `the points of «${name}»`);
      }
      await page.click('text=Талия');
      await page.click('.statistics-scaled-dot');
      await until(page, () => texts(page, '.statistics-point-popover'), [`${fullDay(before)} 72 см`], 'what the point says');
      await look();
      await page.click('.statistics-scaled-dot');
      await page.gone('.statistics-point-popover');
    });

    await step('С9: a wrong value is saved, «Удалить» in its line takes it away from the history and the graph', async () => {
      await saveMeasurement(page, between, { Вес: '640' });
      await until(page, rows, [line(today, last), line(between, { Вес: '640' }), line(before, first)], 'the wrong line between the two');
      await until(page, async () => (await measured(server, me)).length, 3, 'the measurements in the database');
      await page.click('.statistics-measurement-history article:nth-child(2) button');
      await until(page, rows, [line(today, last), line(before, first)], 'the lines without the wrong one');
      await page.click('.statistics-measurement-selector button');
      same(await page.count('.statistics-scaled-dot'), 2, 'the points of the graph');
      await until(page, () => measured(server, me), [row(before, first), row(today, last)], 'the measurements in the database');
    });

    await step('the app is opened again: both measurements are there, the wrong one is not', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Замеры');
      await until(page, rows, [line(today, last), line(before, first)], 'the lines');
      await until(page, chart, [`Вес 62,8 кг ${fullDay(today)}`], 'the graph');
      await look();
    });
  }),

  journey(['С10', 'С11', 'С12'], 'добавить фото прогресса за два дня, сравнить их и удалить неудачное', async ({ page, step, look, open, server, person }) => {
    const today = new Date();
    const before = daysFromToday(-30);
    let me;

    await step('С10: three angles of today, each stands in «Сравнение» under its date', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await openStatistics(page, 'Фото');
      await page.seeText('Пока нет фотографий');
      for (const [index, angle] of ANGLES.entries()) {
        await addPhoto(page, today, angle, PHOTOS[index]);
        await until(page, () => comparison(page), [group(today, ANGLES.slice(0, index + 1))], `«Сравнение» after «${angle}»`);
      }
    });

    await step('С10: «Дата фото» a month back: the places are empty again and take three more', async () => {
      await page.pick('.statistics-photo-uploader input[type=date]', iso(before));
      await page.gone('.statistics-photo-angle-preview img');
      for (const [index, angle] of ANGLES.entries()) await addPhoto(page, before, angle, PHOTOS[(index + 1) % 3]);
      await look();
      // A photo is a file in the storage of the server, in the folder of the person, and a row that
      // says where the file lies (#204); the row and the localStorage of the phone keep no picture.
      await until(page, () => keptPhotos(server, me), [before, today].flatMap((date) => ['back', 'front', 'side'].map((angle) => `${iso(date)} ${angle}`)), 'the photos in the database');
      const pictures = await server.rows(`select photo.image_data, photo.image_path, file.metadata->>'mimetype' as kind, (file.metadata->>'size')::int as size
        from user_statistics_photos photo left join storage.objects file on file.bucket_id = 'progress-photos' and file.name = photo.image_path where photo.user_id = $1`, [me]);
      same([...new Set(pictures.map((row) => row.kind))], ['image/jpeg'], 'what is kept');
      expect(pictures.every((row) => row.image_data === null && row.image_path.startsWith(`${me}/`)), 'a photo is not a file in the folder of its person');
      same(new Set(pictures.map((row) => row.size)).size, 3, 'different pictures among the six');
      same(await storedFiles(server, me), 6, 'the files in the storage');
      same(await page.evaluate(`JSON.parse(localStorage.getItem('gym-statistics-photos-v1')).length`), 6, 'the photos on the phone');
      expect(!(await page.evaluate(`Object.values({ ...localStorage }).join('').includes('data:image')`)), 'a picture is kept in localStorage');
    });

    await step('С11: the app is opened again: «Сравнение» has both dates, the new one above, three angles in each', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Фото');
      await until(page, () => comparison(page), [group(today, ANGLES), group(before, ANGLES)], '«Сравнение»');
      // A person scrolls down to the older ones: nothing lies over them.
      for (const date of [today, before]) await page.locate(`.statistics-photo-triptych img[alt="Сбоку ${shortDay(date)}"]`, 0);
      await look();
      const picture = (date, angle) => drawn(page, `.statistics-photo-triptych img[alt="${angle} ${shortDay(date)}"]`);
      // «Сзади» of today and «Анфас» of the last month were made from one file, «Анфас» of today from another.
      expect(await picture(today, 'Сзади') === await picture(before, 'Анфас') && await picture(today, 'Анфас') !== await picture(before, 'Анфас'), 'the photos stand under other angles than they were added to');
      const seen = await Promise.all([today, before].flatMap((date) => ANGLES.map((angle) => picture(date, angle))));

      // The browser cleared what the phone kept (or it is another phone): the photos come from the
      // storage of the server, the same pictures under the same dates and angles.
      await clearPicturesOfPhone(page);
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Фото');
      await until(page, () => comparison(page), [group(today, ANGLES), group(before, ANGLES)], '«Сравнение» from the storage');
      same(await Promise.all([today, before].flatMap((date) => ANGLES.map((angle) => picture(date, angle)))), seen, 'the pictures from the storage');
    });

    await step('С12: «Дата фото» on the day of the photo → «Удалить» under «Сзади»: only this one goes away', async () => {
      await page.pick('.statistics-photo-uploader input[type=date]', iso(before));
      await page.see(`.statistics-photo-angle-preview img[alt="Сзади ${shortDay(before)}"]`);
      await page.click('.statistics-photo-angle-entry article:nth-child(2) button');
      await until(page, () => comparison(page), [group(today, ANGLES), group(before, ['Анфас', 'Сбоку'])], '«Сравнение» without the photo');
      const left = [`${iso(before)} front`, `${iso(before)} side`, ...['back', 'front', 'side'].map((angle) => `${iso(today)} ${angle}`)];
      await until(page, () => keptPhotos(server, me), left, 'the photos in the database');
      await until(page, () => storedFiles(server, me), 5, 'the files in the storage: the file of the deleted photo is removed');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Фото');
      await until(page, () => comparison(page), [group(today, ANGLES), group(before, ['Анфас', 'Сбоку'])], '«Сравнение» after the app is opened again');
      same(await keptPhotos(server, me), left, 'the photos in the database');
    });

    await step('С10: thirty photos are kept: «Добавить» for one more day offers to replace the oldest one; «Отмена» keeps everything, «Заменить старое» puts the new photo in its place', async () => {
      const onPhone = () => page.evaluate(`JSON.parse(localStorage.getItem('gym-statistics-photos-v1')).length`);
      const kept = async () => (await keptPhotos(server, me)).length;
      const first = '.statistics-photo-angle-entry article:nth-child(1)';
      // Photos of the past months: a person cannot take them today. They are put into the database the
      // way the app left them there before #204, the picture as text in the row, and the phone reads
      // them when the app is opened. 5 + 25 = 30.
      const older = Array.from({ length: 25 }, (_, index) => [daysFromToday(-60 - 7 * Math.floor(index / 3)), ['front', 'back', 'side'][index % 3]]);
      const asText = PHOTOS.map((file) => `data:image/webp;base64,${readFileSync(file).toString('base64')}`);
      for (const [index, [day, angle]] of older.entries()) await server.rows('insert into user_statistics_photos (user_id, taken_on, angle, image_data) values ($1, $2::date, $3, $4)', [me, iso(day), angle, asText[index % 3]]);
      same([await kept(), await notMoved(server, me)], [30, 25], 'the photos in the database and those saved before #204 among them');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Фото');
      await until(page, onPhone, 30, 'the photos on the phone');
      await until(page, () => texts(page, '.statistics-section-head small'), ['11 дат'], 'the dates of «Сравнение»');
      // #204: the photos saved before open as they did, and the app moves them to the storage by
      // itself: each becomes a file, its row lets the text go.
      const earlierDay = async () => (await comparison(page)).find(([head]) => head.startsWith(shortDay(older[0][0])));
      await until(page, earlierDay, group(older[0][0], ANGLES), 'a day of photos saved before #204');
      await until(page, () => notMoved(server, me), 0, 'the photos saved before #204 that are not moved yet');
      same([await kept(), await storedFiles(server, me)], [30, 30], 'the photos in the database and their files in the storage');
      expect(!(await page.evaluate(`Object.values({ ...localStorage }).join('').includes('data:image')`)), 'a picture is kept in localStorage');
      // Opened again after the move, on a phone that kept nothing: the same photos, from the storage.
      await clearPicturesOfPhone(page);
      await page.reload();
      await page.see('.app-bottom-nav');
      await openStatistics(page, 'Фото');
      await until(page, earlierDay, group(older[0][0], ANGLES), 'a day of photos saved before #204, from the storage');

      // A day earlier than every kept one: this is the photo that used to vanish without a word.
      const earliest = daysFromToday(-200);
      // The oldest kept day has one photo, «Анфас».
      const oldest = older.at(-1)[0];
      const question = `Можно хранить не больше 30 фото. Заменить самое старое — «Анфас» от ${shortDay(oldest)}?`;
      const asked = () => texts(page, '.statistics-photo-offer p');
      await page.pick('.statistics-photo-uploader input[type=date]', iso(earliest));
      await page.gone('.statistics-photo-angle-preview img');
      await page.click(`${first} label span`);
      await until(page, asked, [question], 'the offer');
      await page.locate('button=Заменить старое', 0);
      await look();

      // «Отмена»: nothing is added and nothing is lost.
      await page.click('.statistics-photo-offer button:last-child');
      await page.gone('.statistics-photo-offer');
      same([await kept(), await onPhone(), await page.count('.statistics-photo-angle-preview img')], [30, 30, 0], 'the photos in the database, on the phone and of the new day after «Отмена»');

      // A file that reaches the app without the person's «Заменить старое» only brings the offer back.
      await page.attach(`${first} input[type=file]`, PHOTOS[2]);
      await until(page, asked, [question], 'the offer for a file that came by itself');
      same([await kept(), await onPhone(), await page.count('.statistics-photo-angle-preview img')], [30, 30, 0], 'the photos after a file that came by itself');
      expect((await keptPhotos(server, me)).includes(`${iso(oldest)} front`), 'the oldest photo was dropped without a word');

      // «Заменить старое» opens the choice of a file; the chosen photo takes the place of the oldest one.
      await page.click('button=Заменить старое');
      await addPhoto(page, earliest, 'Анфас', PHOTOS[2]);
      await page.gone('.statistics-photo-offer');
      await page.until(async () => { const now = await keptPhotos(server, me); return now.includes(`${iso(earliest)} front`) && !now.includes(`${iso(oldest)} front`); }, 'the new photo in the database in the place of the oldest one');
      same([await kept(), await onPhone()], [30, 30], 'the photos in the database and on the phone');
      await until(page, () => texts(page, '.statistics-section-head small'), ['11 дат'], 'the dates of «Сравнение»');
      expect(!(await comparison(page)).some(([head]) => head.startsWith(shortDay(oldest))), 'the replaced day is still in «Сравнение»');

      // «Заменить» on a day that has its photo takes no new place and asks nothing.
      await page.pick('.statistics-photo-uploader input[type=date]', iso(today));
      const picture = () => page.evaluate(`document.querySelector('${first} img').src`);
      const was = await picture();
      await page.attach(`${first} input[type=file]`, PHOTOS[2]);
      await page.until(async () => (await picture()) !== was, 'the replaced photo');
      same([await page.count('.statistics-photo-offer'), await kept()], [0, 30], 'an offer and the photos in the database after «Заменить»');

      // One photo is deleted: the place is free, and the next photo is added without a question.
      await page.pick('.statistics-photo-uploader input[type=date]', iso(before));
      await page.click(`${first} button`);
      await page.until(async () => (await kept()) === 29, 'the deleted photo to leave the database');
      await page.pick('.statistics-photo-uploader input[type=date]', iso(earliest));
      await addPhoto(page, earliest, 'Сзади', PHOTOS[0]);
      same(await page.count('.statistics-photo-offer'), 0, 'an offer after a place was freed');
      await page.until(async () => (await keptPhotos(server, me)).includes(`${iso(earliest)} back`), 'the photo in the database');
      same([await kept(), await onPhone()], [30, 30], 'the photos in the database and on the phone');
      // A replaced and a deleted photo left no file behind.
      await until(page, () => storedFiles(server, me), 30, 'the files in the storage');
    });
  }),

  journey('С13', 'потянуть статистику вниз и увидеть подход, исправленный с другого телефона', async ({ page, step, look, open, server, person, phone }) => {
    const today = new Date();
    const workout = { date: today, name: 'Ноги', minutes: 47, volume: 60 * 10, sets: 1 };
    const corrected = { ...workout, volume: 65 * 10 };

    await step('a finished workout is in «Тренировки»', async () => {
      await register(page, open, person);
      const me = await idOf(server, person);
      await createProgram(page, 'Ноги дома', [{ name: 'Ноги', exercise: squat, reps: 10 }]);
      await train(page, server, me, ['60']);
      await openStatistics(page, 'Тренировки');
      await seeSummary(page, [workout], 'this month');
    });

    await step('on the other phone of the same person the weight of the set is corrected', async () => {
      const other = await phone();
      await signIn(other, open, person);
      await other.click('.workout-done .workout-btn');
      await other.click('text=Изменить дату и веса');
      await other.fill('.completed-editor-set input[type=number]', '65');
      await other.click('text=Сохранить изменения');
      await other.seeText('Изменения сохранены.');
      await other.seeText('650 кг');
    });

    await step('С13: a long pull says «Обновление», goes back up and leaves the person where they were', async () => {
      await pull(page, '.statistics-tabs', 220);
      await page.see('.pull-refresh-indicator.refreshing');
      await look();
      await page.gone('.pull-refresh-indicator.refreshing');
      await page.gone('.pull-refresh-indicator');
      same(await texts(page, '.statistics-tabs button.active'), ['Тренировки'], 'the tab after the pull');
      // The pull reads the workouts again (#323): the corrected numbers are here without leaving the section.
      await seeSummary(page, [corrected], 'this month');
    });

    await step('another section and back: «Статистика» has the corrected numbers', async () => {
      await page.click(tab('Главная'));
      await page.see('.workout-done');
      await openStatistics(page, 'Тренировки');
      await seeSummary(page, [corrected], 'this month');
    });
  }),

  journey(['С14', 'С9'], 'пользоваться статистикой на двух телефонах: замеры, фото, избранное и удаление доходят, когда человек возвращается в приложение', async ({ page, step, look, open, server, person, phone }) => {
    const today = new Date();
    let me;
    let other;
    const seenOn = (somePhone) => texts(somePhone, '.statistics-measurement-history article strong');
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const bothDays = [shortDay(today), shortDay(yesterday)];

    await step('the same person is signed in on two phones, «Статистика» is open on both', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      other = await phone();
      await signIn(other, open, person);
      await openStatistics(other);
      await other.seeText('Здесь пока нет показателей');
      await openStatistics(page, 'Замеры');
    });

    await step('С14: a measurement and a heart on the first phone are on the second one when its person comes back to the app', async () => {
      await saveMeasurement(page, today, { Вес: '61,3', Талия: '70' });
      await page.click('button[aria-label="Добавить Вес в избранное"]');
      await backToApp(other, async () => (await texts(other, '.statistics-favorites-toolbar strong')).join() === '1 в избранном', 'the counter of the second phone: 1 в избранном');
      await until(other, () => texts(other, '.statistics-trend-value'), [`Вес 61,3 кг ${fullDay(today)}`], 'the weight on the second phone');
      await openSection(other, 'Замеры');
      await until(other, () => seenOn(other), [shortDay(today)], 'the measurement on the second phone');
    });

    await step('С14: a photo goes from the second phone to the first one', async () => {
      await openSection(other, 'Фото');
      await addPhoto(other, today, 'Анфас', PHOTOS[0]);
      await until(page, () => keptPhotos(server, me), [`${iso(today)} front`], 'the photo in the database');
      await backToApp(page, () => page.evaluate(`JSON.parse(localStorage.getItem('gym-statistics-photos-v1') || '[]').length === 1`), 'the photo to reach the first phone');
      await openSection(page, 'Фото');
      await until(page, () => comparison(page), [group(today, ['Анфас'])], '«Сравнение» on the first phone');
      await look();
    });

    await step('С9: the measurement deleted on the first phone goes away from the second one', async () => {
      await openSection(page, 'Замеры');
      await page.click('.statistics-measurement-history button');
      await page.seeText('Замеров пока нет.');
      await until(page, () => measured(server, me), [], 'the measurements in the database');
      await backToApp(other, () => other.evaluate(`localStorage.getItem('gym-statistics-measurements-v1') === '[]'`), 'the second phone to forget the measurement');
      await openSection(other, 'Замеры');
      await other.seeText('Замеров пока нет.');
    });

    await step('С14: each phone saves a measurement without having read the other one: both stay (#324)', async () => {
      await saveMeasurement(page, yesterday, { Вес: '71' });
      await saveMeasurement(other, today, { Вес: '72' });
      await until(page, async () => (await measured(server, me)).map(([day, weight]) => `${day} ${weight}`), [`${iso(yesterday)} 71`, `${iso(today)} 72`], 'both measurements in the database');
      for (const somePhone of [page, other]) await backToApp(somePhone, async () => (await seenOn(somePhone)).join() === bothDays.join(), 'both measurements on the phone');
      await look();
    });

    await step('both apps are opened again: the same on both', async () => {
      for (const somePhone of [page, other]) {
        await somePhone.reload();
        await somePhone.see('.app-bottom-nav');
        await openStatistics(somePhone);
        await until(somePhone, () => texts(somePhone, '.statistics-favorites-toolbar strong'), ['1 в избранном'], 'the counter');
        await openSection(somePhone, 'Замеры');
        await until(somePhone, () => seenOn(somePhone), bothDays, 'the measurements');
        await openSection(somePhone, 'Фото');
        await until(somePhone, () => comparison(somePhone), [group(today, ['Анфас'])], '«Сравнение»');
      }
      same([(await measured(server, me)).map(([day, weight]) => `${day} ${weight}`), await keptPhotos(server, me)], [[`${iso(yesterday)} 71`, `${iso(today)} 72`], [`${iso(today)} front`]], 'the statistics in the database');
    });
  }),

  journey('С14', 'увидеть на втором телефоне КБЖУ и избранное питания с первого после обновления экрана', async ({ page, step, look, open, server, person, phone }) => {
    let other;
    let recipe;
    let calories;
    const favorites = () => other.evaluate(`window.__smoke.find('.catalog-card-favorite.active').length`);

    await step('the same person on two phones, the second one is on «Рецепты»', async () => {
      await register(page, open, person);
      other = await phone();
      await signIn(other, open, person);
      await other.seeText('План не выбран');
      await other.click(tab('Питание'));
      await other.click('text=Рецепты');
      await other.see('.recipe-card');
    });

    await step('on the first phone the numbers of the day are saved and a recipe gets its heart', async () => {
      await page.click(tab('Питание'));
      await page.click('text=Женский');
      for (const [index, value] of ['168', '61', '29'].entries()) await page.fill('.nutrition-calculator input[type=number]', value, { nth: index });
      await page.choose('.nutrition-calculator select', 1);
      await page.click('text=Поддержание');
      await page.click('text=Рассчитать');
      await page.click('text=Сохранить КБЖУ');
      await page.seeText('КБЖУ сохранены.');
      await page.click('text=Рецепты');
      await page.see('.recipe-card');
      recipe = (await page.evaluate(`window.__smoke.find('.catalog-card-favorite')[1].getAttribute('aria-label')`)).replace('Добавить в избранное: ', '');
      await page.click('.catalog-card-favorite', { nth: 1 });
      await page.see(`button[aria-label="Убрать из избранного: ${recipe}"]`);
      const me = await idOf(server, person);
      same((await server.rows('select r.title from nutrition_favorites f join recipes r on r.id::text = f.entity_id::text where f.user_id = $1', [me])).map((row) => row.title), [recipe], 'the favourite in the database');
      [{ calories }] = await server.rows('select calories from nutrition_targets where user_id = $1', [me]);
    });

    await step('the second phone is pulled down: the heart is there', async () => {
      same(await favorites(), 0, 'hearts before the pull');
      await pull(other, '.catalog-toolbar', 220);
      await other.see(`button[aria-label="Убрать из избранного: ${recipe}"]`);
      await other.click('button[aria-label="Только избранное"]');
      await until(other, () => other.count('.recipe-card'), 1, 'the recipes under «Только избранное»');
    });

    await step('the app is opened again on the second phone: «Главная» has the numbers of the day', async () => {
      // Defect (reported): a pull on «Главная» is not enough, the numbers are read only when the app opens.
      await other.reload();
      await other.see('.app-bottom-nav');
      await other.see(`h3=${calories}`);
      await other.gone('text=План не выбран');
      await look();
    });
  }),
];
