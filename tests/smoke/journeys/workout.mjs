// The paths of the section «Тренировка» (Т) of docs/user-journeys.md, the main path of the app among them.
import { tab, journey, expect, same, iso, MONTHS, dayLabel, register, createProgram, chooseDay } from './common.mjs';

export const journeys = [
  // #214: the main path of the app in one walk, the way a person goes through it on a training
  // day: into the account, the workout of the day, its sets, «Завершить», the result. Every
  // step is checked where the person will look next and in the database behind the screen.
  journey(['А6', 'А2', 'Т1', 'Т5', 'Т2', 'Т23', 'Т24', 'Г3', 'Т28'], 'главный путь: войти, провести тренировку дня с подходами, завершить её и найти итог', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания со штангой на плечах';
    const today = new Date();
    let me;
    let later;
    const one = async (sql) => (await server.rows(sql, [me]))[0];
    const recorded = async (workout) => (await server.rows(`select ps.set_number, ps.weight::float8 as weight, ps.reps, ps.completed from performed_sets ps
      join workout_session_exercises e on e.id = ps.workout_session_exercise_id join workout_sessions ws on ws.id = e.workout_session_id
      join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 and sw.workout_name = $2 order by ps.set_number`, [me, workout]))
      .map((row) => [row.set_number, row.weight, row.reps, row.completed]);
    const fields = () => page.evaluate(`window.__smoke.find('input[aria-label="Вес, кг"], input[aria-label="Повторы"]').map((field) => field.value.replace(',', '.'))`);
    const clock = async () => /\b\d\d:\d\d:\d\d\b/.exec(await page.text())?.[0];

    await step('somebody with a program whose workout «Ноги» is today', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      // The same exercise in the next workout: what is recorded today must be there next time.
      await createProgram(page, 'Ноги и всё тело', [{ name: 'Ноги', exercise: squat, reps: [8, 6] }, { name: 'Всё тело', exercise: squat, reps: 10 }]);
      const days = await server.rows(`select sw.workout_name, sw.scheduled_date::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
        where up.user_id = $1 order by sw.sequence_number`, [me]);
      same(days[0], { workout_name: 'Ноги', day: iso(today) }, 'the workout of today');
      later = days[1].day;
      expect(later > iso(today), `«Всё тело» is not on a later day: ${later}`);
    });

    await step('А6: «Профиль» → «Выйти из аккаунта» → «Выйти»: the sign-in screen, also after the app is opened again', async () => {
      await page.click(tab('Главная'));
      await page.click('text=Профиль');
      await page.seeText(person.email);
      await page.click('.account-logout-button');
      await page.seeText('Точно хотите выйти?');
      await page.click('.account-confirm-primary');
      await page.see('.auth-submit');
      await page.gone('.app-bottom-nav');
      await page.reload();
      await page.see('.auth-submit');
      expect(await page.count('.app-bottom-nav') === 0, 'the app is open without an account');
    });

    await step('А2: a wrong password is refused in words, the right one opens «Главная» and keeps the person in', async () => {
      await page.see('.auth-tab.active');
      await page.fill('input[type=email]', person.email);
      await page.fill('input[type=password]', `${person.password}?`);
      server.expectRefusal(/Invalid login credentials/);
      await page.click('.auth-submit');
      await page.seeText('Неверный email или пароль.');
      await look();
      await page.fill('input[type=password]', person.password);
      await page.click('.auth-submit');
      await page.see('.app-bottom-nav');
      await page.seeText('Ноги');
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.seeText('Ноги');
    });

    await step('Т1: «Начать» → «К тренировке» → «Начать»: the workout goes and its time runs', async () => {
      await page.click('.workout-btn');
      for (const text of [squat, '1 · 8 повт.', '2 · 6 повт.']) await page.seeText(text);
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.seeText('Тренировка идёт');
      const before = await clock();
      expect(before, 'the workout shows no time');
      await page.until(async () => (await clock()) !== before, 'the time of the workout to run');
      same(await one(`select ws.status from workout_sessions ws where ws.user_id = $1`), { status: 'active' }, 'the started workout');
      // The repetitions of the plan are in the fields already, the weight is the person's to enter.
      same(await fields(), ['', '8', '', '6'], 'the fields of the two planned sets');
    });

    await step('Т5: the weight and the repetitions of both sets, each ticked; the rest starts', async () => {
      await page.fill('input[aria-label="Вес, кг"]', '42,5');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.seeText(`Отдых · ${squat}`);
      await page.click('.rest-countdown-stop');
      await page.fill('input[aria-label="Вес, кг"]', '45', { nth: 1 });
      await page.fill('input[aria-label="Повторы"]', '5', { nth: 1 });
      await page.click('.exercise-set-check', { nth: 1 });
      await page.until(async () => JSON.stringify(await recorded('Ноги')) === JSON.stringify([[1, 42.5, 8, true], [2, 45, 5, true]]), 'both sets to be recorded as entered');
      await look();
    });

    await step('Т2: the app is opened again: «Активная тренировка» → «Продолжить», the sets are as they were entered', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.seeText('Активная тренировка');
      await page.click('text=Продолжить');
      await page.see('.workout-pause-button');
      // A comma typed as the decimal sign may come back as a point: the same number.
      await page.until(async () => JSON.stringify(await fields()) === JSON.stringify(['42.5', '8', '45', '5']), 'the entered weight and repetitions to come back');
      await page.until(async () => (await page.count('.exercise-set-check[aria-label="Снять отметку"]')) === 2, 'both sets to stay ticked');
      const before = await clock();
      await page.until(async () => (await clock()) !== before, 'the time of the workout to go on');
    });

    await step('Т23: «Завершить»: the result opens, the workout and its day are done', async () => {
      await page.click('text=Завершить');
      await page.seeText('Вы сделали это!');
      same(await one(`select ws.status, sw.status as day, up.status as program, (ws.ended_at is not null) as ended from workout_sessions ws
        join scheduled_workouts sw on sw.id = ws.scheduled_workout_id join user_programs up on up.id = sw.user_program_id where ws.user_id = $1`),
      { status: 'completed', day: 'completed', program: 'active', ended: true }, 'the finished workout');
      same(await recorded('Ноги'), [[1, 42.5, 8, true], [2, 45, 5, true]], 'the sets of the finished workout');
    });

    await step('Т24: the result: the day, the time, the tonnage, the best set with a cup; «Поделиться» hands the same over', async () => {
      // 42,5 × 8 + 45 × 5.
      for (const text of ['Ноги', `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`, '565 кг', squat, '42.5 кг × 8']) await page.seeText(text);
      // The first result of an exercise is its record.
      await page.see('.completed-result-trophy');
      const time = await page.evaluate(`document.querySelector('.completed-result-meta span')?.innerText.trim()`);
      expect(/^\d\d:\d\d$/.test(time ?? ''), `the time of the workout on the result: ${time}`);
      await look();
      // A phone opens its own «Поделиться» window; here its place is taken to read what it is given.
      await page.evaluate(`navigator.share = async (data) => { window.__shared = data; }`);
      await page.click('.completed-share-button');
      const shared = await page.until(() => page.evaluate('window.__shared?.text'), 'the result to be handed to «Поделиться»');
      for (const text of ['Вы сделали это! Ноги', `Время: ${time}`, 'Тоннаж: 565 кг', `🏆 ${squat}: 42.5 кг × 8`]) expect(shared.includes(text), `the shared text has no «${text}»: ${shared}`);
    });

    await step('«Готово» → «Главная»: the day is «Выполнена» with its tonnage, also after the app is opened again', async () => {
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
      await page.see('.workout-done');
      for (const text of ['Выполнена', 'Ноги', '565']) await page.seeText(text);
      await page.see(`.day.workout[aria-label^="${dayLabel(today)},"]`);
      // The card of the day stands under the calendar: the person scrolls down to it.
      await page.evaluate(`document.querySelector('.workout-done').scrollIntoView({ block: 'center' })`);
      await look();
      await page.reload();
      await page.see('.workout-done');
      await page.seeText('565');
    });

    await step('Г3: «Результат» on the card of the day opens the same result', async () => {
      await page.click('.workout-done .workout-btn');
      for (const text of ['Вы сделали это!', '565 кг', '42.5 кг × 8']) await page.seeText(text);
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });

    await step('next time: the history of the exercise and the hints in the fields hold today’s sets', async () => {
      await chooseDay(page, new Date(`${later}T12:00:00`));
      await page.seeText('Всё тело');
      await page.click('.summary-col.workout.ahead .workout-btn');
      await page.until(async () => (await one(`select sw.scheduled_date::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
        where up.user_id = $1 and sw.workout_name = 'Всё тело'`))?.day === iso(today), '«Всё тело» to move to today');
      // Today has two workouts now: the card turns its pages by itself, the dot brings the one to do.
      await page.click('text=Тренировка 2 из 2');
      await page.click('.workout-carousel-slide:not([aria-hidden]) .summary-col.workout:not(.workout-done) .workout-btn', { timeout: 15000 });
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.click('.exercise-card-history');
      for (const text of ['История упражнения', 'Лучший подход 42.5 кг × 8', '42.5 × 8', '45 × 5']) await page.seeText(text);
      await look();
      await page.click('text=×');
      await page.gone('.workout-modal-shell');
      // The grey hint of the empty weight field is the weight of the last time.
      same(await page.evaluate(`window.__smoke.find('input[aria-label="Вес, кг"]').map((field) => field.value + '/' + field.placeholder.replace(',', '.'))`), ['/42.5'], 'the weight field of the next workout and its hint');
    });

    // #299: «Всё тело» is the last workout of the program, so «Завершить» ends the program too.
    // The day read «Нет тренировки» then, without a dot, right after «Вы сделали это!».
    await step('the last workout of the program: «Завершить» → «Готово», «Главная» keeps both workouts of the day «Выполнена», also after the app is opened again', async () => {
      // Т28 (#289): ✓ with nothing typed records the grey weight of the last time with the planned repetitions.
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      same(await fields(), ['42.5', '10'], 'the fields of the set ticked without typing');
      await page.until(async () => JSON.stringify(await recorded('Всё тело')) === JSON.stringify([[1, 42.5, 10, true]]), 'the set to be recorded with the weight of the last time');
      await page.click('.rest-countdown-stop');
      await page.click('text=Завершить');
      // 42,5 × 10.
      for (const text of ['Вы сделали это!', 'Всё тело', '425 кг']) await page.seeText(text);
      same(await one(`select up.status as program, count(*)::int as workouts, (count(*) filter (where sw.status = 'completed'))::int as done
        from user_programs up join scheduled_workouts sw on sw.user_program_id = up.id where up.user_id = $1 group by up.status`),
      { program: 'completed', workouts: 2, done: 2 }, 'the program after its last workout');
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
      // Every page of the card of the day, the ones out of view too: the name of the workout and whether it is done.
      const pages = () => page.evaluate(`[...new Set([...document.querySelectorAll('.workout-carousel-slide .summary-col.workout')]
        .map((card) => (card.classList.contains('workout-done') ? 'Выполнена: ' : 'не выполнена: ') + ['Ноги', 'Всё тело'].find((name) => card.textContent.includes(name))))].sort()`);
      const kept = async () => {
        await page.until(async () => JSON.stringify(await pages()) === JSON.stringify(['Выполнена: Всё тело', 'Выполнена: Ноги']), 'both workouts of the day to stay «Выполнена» on «Главная»');
        expect(!(await page.text()).includes('Нет тренировки'), 'the day of the finished program reads «Нет тренировки»');
        await page.see(`.day.workout[aria-label^="${dayLabel(today)},"]`);
      };
      await kept();
      await page.evaluate(`document.querySelector('.workout-done').scrollIntoView({ block: 'center' })`);
      await look();
      await page.reload();
      await page.see('.app-bottom-nav');
      await kept();
    });

    await step('Г3: «Результат» of the last workout of the program opens its result', async () => {
      await page.click('text=Тренировка 2 из 2');
      await page.click('.workout-carousel-slide:not([aria-hidden]) .workout-done .workout-btn', { timeout: 15000 });
      for (const text of ['Вы сделали это!', 'Всё тело', '425 кг', '42.5 кг × 10']) await page.seeText(text);
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });
  }),
];
