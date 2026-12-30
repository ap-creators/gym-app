// The path А13 of docs/user-journeys.md once more, with two people: the one who deletes the account is
// the author of an exercise another person got with a program (#339). In a file of its own, because
// it takes the building of a program, its link, two workouts and the statistics together.
import path from 'node:path';
import { root, APP, tab, journey, expect, same, iso, daysFromToday, register, createProgram, chooseDay, finishWorkout } from './common.mjs';

const PHOTO = path.join(root, 'public/assets/home-slider-ad-1.webp');
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const idOf = async (server, email) => (await server.rows('select id from auth.users where email = $1', [email]))[0]?.id;

/** The questions about the workouts of one person. */
const asked = (server, me) => ({
  day: async (workout) => (await server.rows(`select sw.scheduled_date::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
    where up.user_id = $1 and sw.workout_name = $2`, [me, workout]))[0]?.day,
  sets: async (workout) => (await server.rows(`select ps.weight::float8 as weight, ps.reps, ps.completed from performed_sets ps
    join workout_session_exercises e on e.id = ps.workout_session_exercise_id join workout_sessions ws on ws.id = e.workout_session_id
    join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 and sw.workout_name = $2 order by ps.set_number`, [me, workout]))
    .map((row) => [row.weight, row.reps, row.completed]),
});
const eventually = (page, probe, wanted, what) => page.until(async () => JSON.stringify(await probe()) === JSON.stringify(wanted), what);
async function begin(page) {
  await page.click('text=К тренировке');
  await page.click('text=Начать');
  await page.see('.workout-pause-button');
}
/** The second workout of the program is taken for today and started. */
async function startSecond(page, ask, workout) {
  await chooseDay(page, new Date(`${await ask.day(workout)}T12:00:00`));
  await page.seeText(workout);
  await page.click('.summary-col.workout.ahead .workout-btn');
  await page.until(async () => (await ask.day(workout)) === iso(new Date()), `«${workout}» to move to today`);
  await page.click('text=Тренировка 2 из 2');
  await page.click('.workout-carousel-slide:not([aria-hidden]) .summary-col.workout:not(.workout-done) .workout-btn', { timeout: 15000 });
  await page.seeText(workout);
  await begin(page);
}
// The field is «Доп. вес, кг» while the card of the author tells the equipment, and «Вес, кг» once it is gone.
async function recordSet(page, nth, weight, reps) {
  await page.fill('input[aria-label$="ес, кг"]', weight, { nth });
  if (reps) await page.fill('input[aria-label="Повторы"]', reps, { nth });
  await page.click('.exercise-set-check', { nth });
  await page.click('.rest-countdown-stop');
}
/** «Подключение программы»: today and two days later. A day is added before others are taken away. */
async function chooseTodayAndLater(page) {
  const wanted = [0, 2].map((plus) => WEEKDAYS[daysFromToday(plus).getDay()]);
  const button = (day) => `.ready-program-weekdays button[aria-label="${day}"]`;
  // The screen opens with no day chosen and sets its own days a moment later: a tap on one of them before
  // that reads «not chosen» and takes the day away. Seen on a Wednesday, one of those days.
  await page.see('.ready-program-weekdays button[aria-pressed="true"]');
  for (const on of [true, false]) for (const day of WEEKDAYS) {
    if (wanted.includes(day) === on && Boolean(await page.count(`${button(day)}[aria-pressed="true"]`)) !== on) await page.click(button(day));
  }
  await page.pick('input[type=date]', iso(new Date()));
}

export const journeys = [
  // Issue #339: the author of an exercise that another person got with a program could not leave.
  journey('А13', 'автор упражнения удаляет аккаунт: у получателя программы оно остаётся по названию', async ({ page, step, look, open, server, person, newPerson, phone }) => {
    const friend = { ...newPerson(), name: 'Борис' };
    const OWN = 'Тяга резины по-моему';
    const HOW = 'Локти вдоль корпуса, лопатки вниз.';
    const PROGRAM = 'Программа для друга';
    let author; let him; let his; let ask; let link;
    const cards = () => server.rows(`select sw.workout_name as workout, x.exercise_id is null as by_name, x.exercise_name_snapshot as name from workout_session_exercises x join workout_sessions ws on ws.id = x.workout_session_id
      join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 order by ws.started_at`, [him]);
    const hints = () => his.evaluate(`window.__smoke.find('input[aria-label$="ес, кг"]').map((field) => field.placeholder)`);
    const finish = async () => { await finishWorkout(his); await his.seeText('Вы сделали это!'); };

    await step('the author: an own exercise with a description and a photo, a program of it, a link', async () => {
      await register(page, open, person);
      author = await idOf(server, person.email);
      await page.click(tab('Тренировки'));
      await page.click('button=Упражнения');
      await page.click('button=Мои упражнения');
      await page.click('button=Создать своё упражнение');
      await page.fill('.exercise-library-create-form input[required]', OWN);
      await page.choose('.exercise-library-create-form-grid select', 'Широчайшие');
      await page.choose('.exercise-library-create-form-grid select', 'Свой вес', { nth: 1 });
      await page.fill('.exercise-library-create-form textarea', HOW);
      await page.attach('.exercise-library-photo-upload input[type=file]', PHOTO);
      await page.see('.exercise-library-photo-thumb img');
      await page.click('.exercise-library-create-actions .primary');
      await page.gone('.training-exercise-editor-page');
      await page.click('text=Мои программы');
      await createProgram(page, PROGRAM, ['Первая', 'Вторая'].map((name) => ({ name, exercise: OWN, reps: 10 })));
      await page.click('.program-list-card-heading strong');
      await page.evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } })`);
      await page.click('.program-share-trigger');
      await page.click('text=+ Создать ссылку');
      link = await page.until(() => page.evaluate('window.__copied'), 'the link to be copied');
      await page.click('.program-share-sheet button[aria-label="Закрыть"]');
      await page.click('text=Назад');
    });

    await step('the friend accepts the program, and is in the middle of the first workout', async () => {
      his = await phone();
      await register(his, () => open(APP + new URL(link).search, his), friend);
      him = await idOf(server, friend.email);
      ask = asked(server, him);
      await his.click('text=Принять программу');
      await his.click('button=Начать программу');
      await chooseTodayAndLater(his);
      await his.click('text=Подключить программу');
      await his.until(async () => (await ask.day('Первая')) === iso(new Date()), 'the first workout to be planned for today');
      await his.click(tab('Главная'));
      await his.click('.workout-btn');
      await begin(his);
      await his.click('.exercise-card-title');
      await his.seeText(HOW);
      await his.see('.training-exercise-page-content img');
      await his.click('.exercise-info-screen button[aria-label="Назад"]');
      await recordSet(his, 0, '20');
      await his.click('text=+ Подход');
      await his.until(async () => (await his.count('.exercise-set-check')) === 2, 'the second set');
    });

    await step('the author deletes the account: the sign-in screen, nothing of the author is left', async () => {
      await page.click(tab('Главная'));
      await page.click('text=Профиль');
      await page.click('.account-delete-button');
      await page.click('text=Всё равно удалить');
      await page.click('text=Удалить аккаунт навсегда');
      await page.see('.auth-tab.active');
      same(await idOf(server, person.email) ?? null, null, 'the deleted account');
      same((await server.rows("select (select count(*) from exercises where owner_id = $1)::int as exercises, (select count(*) from storage.objects where split_part(name, '/', 1) = $1::text)::int as files", [author]))[0], { exercises: 0, files: 0 }, 'what is left of the author');
      same(await cards(), [{ workout: 'Первая', by_name: true, name: OWN }], 'the workout of the friend');
    });

    await step('the friend goes on without closing the app: the next set is saved', async () => {
      await recordSet(his, 1, '25', '9');
      await eventually(his, () => ask.sets('Первая'), [[20, 10, true], [25, 9, true]], 'both sets');
    });

    await step('…and after it is opened again: the card has its name and sets, «Информация» opens without the author’s words', async () => {
      await his.reload();
      await his.click('.workout-btn');
      await his.see('.workout-pause-button');
      await his.seeText(OWN);
      same(await his.evaluate(`window.__smoke.find('input[aria-label$="ес, кг"]').map((field) => field.value)`), ['20', '25'], 'the weights');
      await his.click('.exercise-card-title');
      await his.gone('.exercise-info-loading');
      await his.see(`h1=${OWN}`);
      expect(!(await his.text()).includes(HOW), 'the description of the author is still there');
      expect(await his.count('.training-exercise-page-content img') === 0, 'the photo of the author is still there');
      await look(his);
      await his.click('.exercise-info-screen button[aria-label="Назад"]');
    });

    await step('the workout is finished, the result names the exercise', async () => {
      await finish();
      await his.seeText(OWN);
      await look(his);
      await his.click('.completed-reference-done');
    });

    await step('the program opens with the exercise by its name, the next workout starts with last time’s weights and «История»', async () => {
      await his.click(tab('Тренировки'));
      await his.click('text=Мои программы');
      await his.click('.program-list-card-heading strong');
      await his.click('#owned-workouts-tab');
      await his.click('.catalog-workout-head');
      await his.seeText(OWN);
      await look(his);
      await his.click('text=Назад');
      await his.click(tab('Главная'));
      await startSecond(his, ask, 'Вторая');
      await his.seeText(OWN);
      await his.until(async () => (await hints())[0] === '20', 'the weight of the last workout as a hint');
      await his.click('.exercise-card-history');
      await his.seeText('История упражнения');
      await his.seeText('25 кг × 9');
      await his.click('.history-modal .workout-modal-head button');
      await recordSet(his, 0, '30');
      await finish();
      await his.click('.completed-reference-done');
      await eventually(his, () => ask.sets('Вторая'), [[30, 10, true]], 'the set of the next workout');
    });

    await step('«Статистика» counts both workouts as one exercise with that name', async () => {
      await his.click(tab('Статистика'));
      await his.see('.statistics-tabs');
      await his.click('text=Тренировки');
      await his.see('.statistics-exercise-list');
      const list = await his.evaluate(`document.querySelector('.statistics-exercise-list').innerText`);
      same(list.split(OWN).length - 1, 1, 'the lines of the exercise');
      expect(list.includes('30 кг × 10'), `the best set of both workouts is not there: ${list}`);
      await his.evaluate(`document.querySelector('.statistics-exercise-list').scrollIntoView({ block: 'center' })`);
      await look(his);
    });
  }),
];
