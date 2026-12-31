// The paths of the section «Главная» (Г) of docs/user-journeys.md.
import { tab, journey, expect, same, iso, daysFromToday, MONTHS, dayLabel, register, createProgram, chooseDay, finishWorkout } from './common.mjs';

const SQUAT = 'Приседания';
const BENCH = 'Жим лёжа на горизонтальной скамье';
const ROW = 'Австралийские подтягивания';
const CALENDAR_MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
/** What the database holds of the person's plan: «name day status» of every workout. */
const planOf = async (server, me) => (await server.rows(`select sw.workout_name, sw.scheduled_date::text as day, sw.status from scheduled_workouts sw
  join user_programs up on up.id = sw.user_program_id where up.user_id = $1`, [me])).map((row) => `${row.workout_name} ${row.day} ${row.status}`).sort();
/** The only workout on the card of the day is this one. */
const cardShows = (page, name) => page.until(async () => (await page.evaluate(`document.querySelector('.date-card .summary-col.workout h3')?.innerText`)) === name, `«${name}» on the card of the day`);
const monthShown = (page) => page.evaluate(`document.querySelector('.calendar-card .month').innerText`);

/** Any day near today, with a workout or without: the calendar on the screen is turned to its month. */
async function tapDay(page, date) {
  const wanted = `${CALENDAR_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  const shown = await monthShown(page);
  const place = (text) => { const [month, year] = text.split(' '); return Number(year) * 12 + CALENDAR_MONTHS.indexOf(month); };
  const turns = place(wanted) - place(shown);
  for (let turn = 0; turn < Math.abs(turns); turn += 1) await page.click(`button[aria-label="${turns > 0 ? 'Следующий' : 'Предыдущий'} месяц"]`);
  await page.click(`.day[aria-label^="${dayLabel(date)}"]`);
  await page.until(async () => (await page.evaluate(`document.querySelector('.date-title').innerText`)) === dayLabel(date), `the card of ${dayLabel(date)}`);
}

/** The dots of the month on the screen are the days of the database: a workout done, or one still ahead. */
async function dotsMatch(page, server, me) {
  const days = (await server.rows(`select distinct sw.scheduled_date::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
    where up.user_id = $1 and (sw.status = 'completed' or (sw.status = 'scheduled' and sw.scheduled_date >= $2::date))`, [me, iso(new Date())]))
    .map((row) => dayLabel(new Date(`${row.day}T12:00:00`)));
  let last;
  await page.until(async () => {
    const cells = await page.evaluate(`[...document.querySelectorAll('.calendar-card .day')].map((day) => [day.getAttribute('aria-label').split(',')[0], day.classList.contains('workout')])`);
    last = { dots: cells.filter(([, dot]) => dot).map(([day]) => day), wanted: cells.map(([day]) => day).filter((day) => days.includes(day)) };
    return JSON.stringify(last.dots) === JSON.stringify(last.wanted);
  }, 'the dots of the calendar to be the days of the plan').catch((error) => { throw new Error(`${error.message}: dots ${last?.dots}, plan ${last?.wanted}`); });
}

/** A finger slides over a card: the carousels of «Главная» listen to touches, not to the mouse. */
async function swipe(page, target, dx, dy = 0) {
  const { x, y } = await page.locate(target, 0);
  const touch = (type, part) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - dx / 2 + dx * part, y: y - dy / 2 + dy * part }] });
  await touch('touchStart', 0);
  for (const part of [0.3, 0.6, 1]) await touch('touchMove', part);
  await touch('touchEnd', 1);
  await page.smoke('settle()');
  await page.check();
}

export const journeys = [
  // #293: the server keeps the order of a program while one of its workouts goes on. «Сделать
  // сегодня» then offers to finish that workout and starts the chosen one, instead of a refusal.
  // A workout with no set recorded is not saved: it goes back to the plan.
  journey('Г5', 'сделать будущую тренировку сегодня, пока идёт другая: завершить её и начать новую', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания';
    const bench = 'Жим лёжа на горизонтальной скамье';
    const today = iso(new Date());
    let me;
    let later;
    const plan = async () => Object.fromEntries((await server.rows(`select sw.workout_name, sw.scheduled_date::text as day, sw.status from scheduled_workouts sw
      join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.workout_name`, [me])).map((row) => [row.workout_name, `${row.day} ${row.status}`]));
    const sessions = async () => (await server.rows(`select sw.workout_name, ws.status, (select count(*)::int from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id
      where e.workout_session_id = ws.id and ps.completed) as recorded from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 order by ws.started_at`, [me]))
      .map((row) => [row.workout_name, row.status, row.recorded]);
    const leaveWorkout = async (how) => {
      await page.click('.workout-session-header button[aria-label="Назад"]');
      await page.click(`text=${how}`);
    };

    await step('a program of two workouts that starts today', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      await createProgram(page, 'Ноги и грудь', [{ name: 'Ноги', exercise: squat, reps: 8 }, { name: 'Грудь', exercise: bench, reps: 10 }]);
      const days = await plan();
      expect(days['Ноги'] === `${today} scheduled`, `«Ноги» is not today: ${days['Ноги']}`);
      later = days['Грудь'].split(' ')[0];
      expect(later > today, `«Грудь» is not on a later day: ${later}`);
    });

    await step('«Ноги» begins, and the person leaves it running without a set', async () => {
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await leaveWorkout('Выйти без паузы');
      await page.see('.app-bottom-nav');
      await page.seeText('Активная тренировка');
    });

    await step('the day of «Грудь» → «Сделать сегодня»: a sheet instead of a refusal', async () => {
      await chooseDay(page, new Date(`${later}T12:00:00`));
      await page.seeText('Грудь');
      await page.click('.summary-col.workout.ahead .workout-btn');
      await page.seeText('Сейчас идёт «Ноги»');
      await page.see('.workout-order-back');
      expect(!(await page.text()).includes('Записанные подходы'), 'the sheet still explains itself in a paragraph');
      await look();
      // Nothing has changed yet.
      same(await sessions(), [['Ноги', 'active', 0]], 'the workout going on');
    });

    await step('«Завершить и начать «Грудь»»: the empty «Ноги» is not saved and goes to the day of «Грудь»', async () => {
      await page.click('text=Завершить и начать «Грудь»');
      await page.see('.workout-pause-button');
      await page.seeText(bench);
      same(await sessions(), [['Грудь', 'active', 0]], 'the sessions: «Ноги» left no trace');
      same(await plan(), { 'Грудь': `${today} scheduled`, 'Ноги': `${later} scheduled` }, 'the plan');
    });

    await step('a set of «Грудь» is recorded, then the workout is paused', async () => {
      await page.fill('input[aria-label="Вес, кг"]', '40');
      await page.click('.exercise-set-check');
      await page.until(async () => (await sessions())[0]?.[2] === 1, 'the set to be recorded');
      await leaveWorkout('Поставить на паузу');
      await page.see('.app-bottom-nav');
      await page.seeText('На паузе');
    });

    await step('the day of «Ноги» → «Сделать сегодня» → «Завершить и начать «Ноги»»', async () => {
      await chooseDay(page, new Date(`${later}T12:00:00`));
      await page.click('.summary-col.workout.ahead .workout-btn');
      await page.seeText('«Грудь» на паузе');
      await look();
      await page.click('text=Завершить и начать «Ноги»');
      await page.see('.workout-pause-button');
      await page.seeText(squat);
      same(await sessions(), [['Грудь', 'completed', 1], ['Ноги', 'active', 0]], 'the sessions: «Грудь» is finished with its set');
      same(await plan(), { 'Грудь': `${today} completed`, 'Ноги': `${today} scheduled` }, 'the plan');
    });

    await step('Главная: «Грудь» is done and «Ноги» goes on', async () => {
      await leaveWorkout('Выйти без паузы');
      await page.see('.app-bottom-nav');
      await page.seeText('Активная тренировка');
      await page.seeText('Ноги');
    });
  }),

  journey('Г7', 'перенести будущую тренировку на другой день, пока идёт текущая: карандашом на главной и в «Графике»', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания';
    const bench = 'Жим лёжа на горизонтальной скамье';
    const today = iso(new Date());
    const tomorrow = iso(new Date(Date.now() + 86400000));
    let me;
    const plan = async () => Object.fromEntries((await server.rows(`select sw.workout_name, sw.scheduled_date::text as day, sw.status from scheduled_workouts sw
      join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.workout_name`, [me])).map((row) => [row.workout_name, `${row.day} ${row.status}`]));
    const sessions = async () => (await server.rows(`select sw.workout_name, ws.status from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id
      where ws.user_id = $1 order by ws.started_at`, [me])).map((row) => [row.workout_name, row.status]);

    await step('a program of two workouts that starts today, «Ноги» goes on', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      await createProgram(page, 'Ноги и грудь', [{ name: 'Ноги', exercise: squat, reps: 8 }, { name: 'Грудь', exercise: bench, reps: 10 }]);
      expect((await plan())['Грудь'].split(' ')[0] > tomorrow, '«Грудь» is not later than tomorrow');
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.click('.workout-session-header button[aria-label="Назад"]');
      await page.click('text=Выйти без паузы');
      await page.seeText('Активная тренировка');
    });

    await step('the pencil of «Грудь» → «Завтра»: it moves, «Ноги» goes on', async () => {
      const days = await plan();
      await chooseDay(page, new Date(`${days['Грудь'].split(' ')[0]}T12:00:00`));
      await page.seeText('Грудь');
      await page.click('.home-edit-day');
      // The editor opens at once: no sheet about the workout going on.
      await page.seeText('Редактирование тренировки');
      await page.gone('.workout-order-shell');
      await page.click('text=Завтра');
      await page.click('.home-schedule-primary');
      await page.seeText('Что именно подвинуть?');
      await page.click('.home-schedule-option:not(.primary)');
      await page.gone('.home-schedule-card');
      await page.seeText('Грудь');
      await look();
      same(await plan(), { 'Грудь': `${tomorrow} scheduled`, 'Ноги': `${today} scheduled` }, 'the plan');
      same(await sessions(), [['Ноги', 'active']], 'the workout going on');
    });

    await step('«График»: «Грудь» is skipped and brought back with «Вернуть»', async () => {
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-heading strong');
      await page.click('text=График');
      await page.click('.owned-schedule-row-head', { nth: 1 });
      await page.click('.owned-schedule-action.danger');
      await page.seeText('Пропустить «Грудь»?');
      await page.click('.workout-order-submit');
      await page.seeText('«Грудь» пропущена');
      same(await plan(), { 'Грудь': `${today} skipped`, 'Ноги': `${today} scheduled` }, 'the plan after the skip');
      await page.click('text=Вернуть');
      await page.seeText('Вернули как было');
      same(await plan(), { 'Грудь': `${tomorrow} scheduled`, 'Ноги': `${today} scheduled` }, 'the plan after «Вернуть»');
      same(await sessions(), [['Ноги', 'active']], 'the workout going on');
    });

    await step('«Ноги» is still today and goes on from the home screen', async () => {
      await page.click('text=Назад');
      await page.click(tab('Главная'));
      await page.seeText('Активная тренировка');
      await page.click('text=Продолжить');
      await page.see('.workout-pause-button');
      await page.seeText(squat);
    });
  }),

  // #223, #291: the order of the plan is the person's: another workout for today, then a skip, once
  // and for good. Every change is read from the database, from the card and from the dots.
  journey(['Г4', 'Г6'], 'сделать сегодня другую тренировку, вернуть как было, пропустить тренировку один раз и до конца программы', async ({ page, step, look, open, server, person }) => {
    const [d0, d2, d4, d6] = [0, 2, 4, 6].map(daysFromToday);
    const [t0, t2, t4, t6] = [d0, d2, d4, d6].map(iso);
    const short = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;
    let me;
    const plan = () => planOf(server, me);
    const built = [`Ноги ${t0} scheduled`, `Грудь ${t2} scheduled`, `Спина ${t4} scheduled`, `Ноги ${t6} scheduled`].sort();
    const swapped = [`Спина ${t0} scheduled`, `Ноги ${t2} scheduled`, `Грудь ${t4} scheduled`, `Ноги ${t6} scheduled`].sort();
    const skippedOnce = [`Спина ${t0} skipped`, `Ноги ${t0} scheduled`, `Грудь ${t2} scheduled`, `Ноги ${t4} scheduled`].sort();
    const notice = (text) => page.until(async () => (await page.count('.workout-order-notice')) > 0 && (await page.evaluate(`document.querySelector('.workout-order-notice span').innerText`)) === text, `the message «${text}»`);

    await step('a program of four workouts, «Ноги» twice, that starts today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, 'Неделя', [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }, { name: 'Спина', exercise: ROW, reps: 10 }, { name: 'Ноги', exercise: SQUAT, reps: 6 }]);
      same(await plan(), built, 'the plan');
      await page.click(tab('Главная'));
      await cardShows(page, 'Ноги');
    });

    await step('Г4: «Сделать другую тренировку» → «Что делаем сегодня?» offers the other workouts, each name once', async () => {
      await page.click('.workout-order-open');
      await page.see('h2=Что делаем сегодня?');
      await page.seeText(`«Ноги» перейдёт на ${short(d2)}`);
      same(await page.evaluate(`[...document.querySelectorAll('.workout-order-option')].map((option) => option.innerText.replace(/\\s+/g, ' ').trim())`),
        [`Грудь по плану ${short(d2)}`, `Спина по плану ${short(d4)}`], 'the workouts offered');
      await look();
    });

    await step('«Спина»: it is today, the rest of the plan is moved along the same days', async () => {
      await page.click('.workout-order-option', { nth: 1 });
      await notice(`Сегодня «Спина». «Ноги» теперь ${short(d2)}`);
      await cardShows(page, 'Спина');
      same(await plan(), swapped, 'the plan after the choice');
      await dotsMatch(page, server, me);
      await look();
    });

    await step('«Вернуть»: the plan is as it was built', async () => {
      await page.click('button=Вернуть');
      await notice('Вернули как было');
      await cardShows(page, 'Ноги');
      same(await plan(), built, 'the plan after «Вернуть»');
      await page.click('.workout-order-notice button');
      await page.gone('.workout-order-notice');
    });

    await step('«Спина» is chosen again and stays after the app is opened again; «Ноги» is on its day', async () => {
      await page.click('.workout-order-open');
      await page.click('.workout-order-option', { nth: 1 });
      await notice(`Сегодня «Спина». «Ноги» теперь ${short(d2)}`);
      await page.reload();
      await cardShows(page, 'Спина');
      same(await plan(), swapped, 'the plan after the app is opened again');
      await chooseDay(page, d2);
      await cardShows(page, 'Ноги');
      await page.reload();
      await cardShows(page, 'Спина');
    });

    await step('Г6: «Пропустить «Спина»» → «Только один раз»: the next workouts move up, «Вернуть» takes it back', async () => {
      await page.click('.workout-order-open');
      await page.click('text=Пропустить «Спина»');
      await page.see('h2=Пропустить «Спина»?');
      same(await page.evaluate(`[...document.querySelectorAll('.workout-order-option')].map((option) => [option.innerText.trim(), option.getAttribute('aria-pressed')])`),
        [['Только один раз, сегодня', 'true'], ['До конца программы', 'false']], 'the two choices');
      await look();
      await page.click('.workout-order-submit');
      await notice('«Спина» пропущена, следующие сдвинулись на её место');
      await cardShows(page, 'Ноги');
      same(await plan(), skippedOnce, 'the plan after the skip');
      await dotsMatch(page, server, me);
      await page.click('button=Вернуть');
      await notice('Вернули как было');
      await cardShows(page, 'Спина');
      same(await plan(), swapped, 'the plan after «Вернуть»');
    });

    await step('«Спина» is skipped once more; the last day of the plan is free now', async () => {
      await page.click('.workout-order-open');
      await page.click('text=Пропустить «Спина»');
      await page.click('.workout-order-submit');
      await cardShows(page, 'Ноги');
      same(await plan(), skippedOnce, 'the plan after the second skip');
      await tapDay(page, d6);
      await page.seeText('Нет тренировки');
      await page.reload();
      await cardShows(page, 'Ноги');
    });

    await step('«До конца программы»: no «Ноги» is left in the plan, «Грудь» is today, also after the app is opened again', async () => {
      await page.click('.workout-order-open');
      await page.click('text=Пропустить «Ноги»');
      await page.click('text=До конца программы');
      await page.click('.workout-order-submit');
      await notice('Убрали до конца программы: Ноги');
      await cardShows(page, 'Грудь');
      const left = await plan();
      same(left.filter((row) => row.endsWith('scheduled')), [`Грудь ${t0} scheduled`], 'what is left to do');
      expect(left.length === 4 && left.filter((row) => row.startsWith('Ноги') && row.endsWith('skipped')).length === 2, `the skipped workouts: ${left}`);
      await page.reload();
      await cardShows(page, 'Грудь');
      await dotsMatch(page, server, me);
      await look();
    });
  }),

  journey(['Г8', 'Г1'], 'наверстать пропущенную тренировку и посмотреть в календаре, что запланировано и что сделано', async ({ page, step, look, open, server, person }) => {
    const [yesterday, d0, d1, d2, d4] = [-1, 0, 1, 2, 4].map(daysFromToday);
    let me;
    const plan = () => planOf(server, me);

    await step('a program of three workouts whose first day was yesterday, and nobody trained', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, 'Три дня', [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }, { name: 'Спина', exercise: ROW, reps: 10 }]);
      // A day cannot pass in a minute: the whole plan is moved one day back, as if it began yesterday.
      await server.rows(`update scheduled_workouts set scheduled_date = scheduled_date - 1 where user_program_id in (select id from user_programs where user_id = $1)`, [me]);
      await server.rows(`update user_programs set start_date = start_date - 1 where user_id = $1`, [me]);
      await page.reload();
      await page.see('.app-bottom-nav');
    });

    await step('Г8: today says «Пропущенная тренировка» with its date, and the missed day has no dot', async () => {
      await page.see('.summary-col.recovery');
      for (const text of ['Пропущенная тренировка', 'Ноги', `Плановая дата: ${dayLabel(yesterday)}`]) await page.seeText(text);
      await dotsMatch(page, server, me);
      expect(await page.count(`.day.workout[aria-label^="${dayLabel(yesterday)},"]`) === 0, 'the missed day has a dot');
      await look();
    });

    await step('«Перенести на сегодня» → «Продолжить» → «Эту и все оставшиеся»: the plan goes on from today', async () => {
      await page.click('text=Перенести на сегодня');
      await page.seeText('Редактирование тренировки');
      same(await page.evaluate(`[...document.querySelectorAll('.home-schedule-dates button')].map((button) => button.getAttribute('aria-pressed'))`), ['true', 'false'], '«Сегодня» is chosen already');
      await page.click('.home-schedule-primary');
      await page.seeText('Что именно подвинуть?');
      await page.seeText(`${dayLabel(yesterday)} → ${dayLabel(d0)}`);
      await page.click('.home-schedule-option.primary');
      await page.gone('.home-schedule-card');
      await cardShows(page, 'Ноги');
      await page.gone('.summary-col.recovery');
      same(await plan(), [`Ноги ${iso(d0)} scheduled`, `Грудь ${iso(d2)} scheduled`, `Спина ${iso(d4)} scheduled`].sort(), 'the plan');
      await page.reload();
      await cardShows(page, 'Ноги');
      await page.gone('.summary-col.recovery');
    });

    await step('the made-up workout is done today', async () => {
      await page.click('.summary-col.workout .workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.fill('input[aria-label="Вес, кг"]', '50');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.click('.rest-countdown-stop');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });

    await step('Г1: today is «Выполнена», an empty day «Нет тренировки», a day ahead its workout', async () => {
      await dotsMatch(page, server, me);
      for (const text of ['Выполнена', 'Ноги', '400 кг']) await page.seeText(text);
      await tapDay(page, d1);
      await page.seeText('Нет тренировки');
      await page.seeText('На эту дату ничего не запланировано');
      expect(await page.count('.workout-btn') === 0, 'an empty day has a button of a workout');
      await tapDay(page, d2);
      await cardShows(page, 'Грудь');
      await page.see('.date-card .workout-btn');
      await page.seeText('Сделать сегодня');
      await tapDay(page, d4);
      await cardShows(page, 'Спина');
      await look();
      await tapDay(page, d0);
      await page.see('.workout-done');
    });

    await step('the arrows turn the months: every month has the dots of the plan and no other', async () => {
      const month = (shift) => { const date = new Date(d0.getFullYear(), d0.getMonth() + shift, 1); return `${CALENDAR_MONTHS[date.getMonth()]} ${date.getFullYear()}`; };
      same(await monthShown(page), month(0), 'the month at first');
      for (const shift of [1, 2]) {
        await page.click('button[aria-label="Следующий месяц"]');
        same(await monthShown(page), month(shift), 'the month after →');
        await dotsMatch(page, server, me);
      }
      for (const shift of [1, 0, -1]) {
        await page.click('button[aria-label="Предыдущий месяц"]');
        same(await monthShown(page), month(shift), 'the month after ←');
        await dotsMatch(page, server, me);
      }
      // Turning the months does not choose a day; a tap in another month does.
      await page.see('.workout-done');
      const before = new Date(d0.getFullYear(), d0.getMonth() - 1, 15, 12);
      await page.click(`.day[aria-label^="${dayLabel(before)}"]`);
      await page.seeText('Нет тренировки');
      same(await page.evaluate(`document.querySelector('.date-title').innerText`), dayLabel(before), 'the day of the card');
      await look();
    });
  }),

  journey(['Г9', 'Г2'], 'посмотреть баннеры и выбрать одну из двух тренировок дня: точками, свайпом, карандашом', async ({ page, step, look, open, server, person }) => {
    const today = iso(new Date());
    const tomorrow = iso(daysFromToday(1));
    let me;
    // The banner a person sees: the one that fills the card, with its words and its picture, and the dot that is on.
    const banner = () => page.evaluate(`(() => { const box = document.querySelector('.banner-slides').getBoundingClientRect();
      const seen = [...document.querySelectorAll('.banner-slide')].filter((img) => Math.abs(img.getBoundingClientRect().left - box.left) < 2);
      const art = [...(seen[0]?.querySelectorAll('img') ?? [])];
      return { picture: Number(seen[0]?.dataset.banner ?? 0), loaded: Boolean(seen[0]?.querySelector('.banner-news-title')?.innerText.trim() && art.length && art.every((img) => img.complete && img.naturalWidth)), dot: [...document.querySelectorAll('.banner-wrap .dot')].findIndex((dot) => dot.getAttribute('aria-current') === 'true') + 1 }; })()`);
    const bannerIs = (number, what, timeout) => page.until(async () => { const now = await banner(); return now.picture === number && now.dot === number && now.loaded; }, what, timeout);
    // The page of the card in view and its dot.
    const shown = () => page.evaluate(`(() => { const box = document.querySelector('.workout-carousel-viewport')?.getBoundingClientRect(); if (!box) return null;
      const slide = [...document.querySelectorAll('.workout-carousel-slide')].find((item) => Math.abs(item.getBoundingClientRect().left - box.left) < 2);
      return (slide?.querySelector('h3')?.innerText ?? '') + ' ' + document.querySelector('.workout-carousel-dot[aria-current="true"]')?.getAttribute('aria-label'); })()`);
    const pageIs = (wanted, what, timeout) => page.until(async () => (await shown()) === wanted, what, timeout);

    await step('Г9: «Главная» of a new person has three banners, the first is shown and moves on by itself', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      same(await page.evaluate(`[...document.querySelectorAll('.banner-wrap .dot')].map((dot) => dot.getAttribute('aria-label'))`), ['Баннер 1', 'Баннер 2', 'Баннер 3'], 'the dots');
      await bannerIs(1, 'the first banner with its words and its picture');
      same(await page.evaluate(`[...document.querySelectorAll('.banner-news:not([aria-hidden]) .banner-news-tag')].map((tag) => tag.innerText)`), ['Новое'], 'the tag of the banner in view');
      await look();
      await bannerIs(2, 'the second banner to come by itself', 12000);
    });

    // The cards also turn by themselves every six seconds: what a finger does must be seen sooner.
    await step('a swipe to the left brings the next banner, to the right the one before; a finger that scrolls changes nothing', async () => {
      await page.click('text=Баннер 1');
      await bannerIs(1, 'the first banner by its dot');
      await swipe(page, '.banner-slides', -120);
      await bannerIs(2, 'the second banner after the swipe', 4000);
      await swipe(page, '.banner-slides', 120);
      await bannerIs(1, 'the first banner after the swipe back', 4000);
      // The banners go round: before the first stands the third.
      await swipe(page, '.banner-slides', 120);
      await bannerIs(3, 'the third banner after one more swipe back', 4000);
      await swipe(page, '.banner-slides', -50, 90);
      same((await banner()).dot, 3, 'the banner after a finger that scrolls the page');
    });

    await step('two workouts on one day: «Грудь» is moved to today', async () => {
      await createProgram(page, 'Ноги и грудь', [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }]);
      await page.click(tab('Главная'));
      await chooseDay(page, daysFromToday(2));
      await cardShows(page, 'Грудь');
      await page.click('.home-edit-day');
      await page.click('button=Сегодня');
      await page.click('.home-schedule-primary');
      await page.click('.home-schedule-option:not(.primary)');
      await page.gone('.home-schedule-card');
      same(await planOf(server, me), [`Ноги ${today} scheduled`, `Грудь ${today} scheduled`].sort(), 'the plan');
      await page.see('.workout-carousel');
      same(await page.count('.workout-carousel-dot'), 2, 'the dots of the two workouts');
    });

    await step('Г2: the dots and the swipe turn the pages «Ноги» and «Грудь»', async () => {
      await page.click('text=Тренировка 2 из 2');
      await pageIs('Грудь Тренировка 2 из 2', '«Грудь» by its dot');
      await look();
      await swipe(page, '.workout-carousel-viewport', 100);
      await pageIs('Ноги Тренировка 1 из 2', '«Ноги» after a swipe to the right', 4000);
      await swipe(page, '.workout-carousel-viewport', -100);
      await pageIs('Грудь Тренировка 2 из 2', '«Грудь» after a swipe to the left', 4000);
    });

    await step('the pencil edits the workout in view: «Грудь» goes to tomorrow, «Ноги» stays', async () => {
      const edited = () => page.evaluate(`document.querySelector('.home-schedule-workout strong')?.innerText`);
      await page.click('text=Тренировка 1 из 2');
      await pageIs('Ноги Тренировка 1 из 2', '«Ноги» by its dot');
      await page.click('.home-edit-day');
      same(await edited(), 'Ноги', 'the workout of the pencil on the first page');
      await page.click('.home-schedule-close');
      await page.gone('.home-schedule-card');
      await page.click('text=Тренировка 2 из 2');
      await pageIs('Грудь Тренировка 2 из 2', '«Грудь» by its dot');
      await page.click('.home-edit-day');
      same(await edited(), 'Грудь', 'the workout of the pencil on the second page');
      await look();
      await page.click('button=Завтра');
      await page.click('.home-schedule-primary');
      await page.click('.home-schedule-option:not(.primary)');
      await page.gone('.home-schedule-card');
      same(await planOf(server, me), [`Ноги ${today} scheduled`, `Грудь ${tomorrow} scheduled`].sort(), 'the plan');
      await page.reload();
      await cardShows(page, 'Ноги');
      await page.gone('.workout-carousel');
    });
  }),
];
