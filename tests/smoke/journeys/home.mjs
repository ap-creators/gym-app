// The paths of the section «Главная» (Г) of docs/user-journeys.md.
import { tab, journey, expect, same, iso, register, createProgram, chooseDay } from './common.mjs';

export const journeys = [
  // #293: the server keeps the order of a program while one of its workouts goes on. «Сделать
  // сегодня» then offers to finish that workout and starts the chosen one, instead of a refusal.
  // A workout with no set recorded is not saved: it goes back to the plan.
  journey('Г5', 'сделать будущую тренировку сегодня, пока идёт другая: завершить её и начать новую', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания со штангой на плечах';
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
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
    const squat = 'Приседания со штангой на плечах';
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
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
];
