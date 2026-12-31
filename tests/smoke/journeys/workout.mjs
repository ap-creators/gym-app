// The paths of the section «Тренировка» (Т) of docs/user-journeys.md, the main path of the app among them.
import { tab, journey, expect, same, iso, MONTHS, dayLabel, register, createProgram, chooseDay } from './common.mjs';

export const journeys = [
  // #214: the main path of the app in one walk, the way a person goes through it on a training
  // day: into the account, the workout of the day, its sets, «Завершить», the result. Every
  // step is checked where the person will look next and in the database behind the screen.
  journey(['А6', 'А2', 'Т1', 'Т5', 'Т2', 'Т23', 'Т24', 'Г3', 'Т28', 'Т25'], 'главный путь: войти, провести тренировку дня с подходами, завершить её и найти итог', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания';
    // The result says what the exercise was done with (#178): the squat of the library is its classic
    // card, the one with the barbell on the shoulders.
    const squatDone = squat;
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
      // The fields are empty (#362): the repetitions of the plan stand in them in grey, the weight is the person's to enter.
      same(await fields(), ['', '', '', ''], 'the fields of the two planned sets');
      same(await page.evaluate(`window.__smoke.find('input[aria-label="Повторы"]').map((field) => field.placeholder)`), ['8', '6'], 'the planned repetitions in grey');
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
      await page.see('.workout-finish-confirm'); await page.seeText('Завершить?');
      await page.click('.workout-finish-confirm .workout-interrupt-confirm-actions button:not(.primary)');
      await page.see('.workout-pause-button');
      same((await one('select status from workout_sessions where user_id = $1')).status, 'active', 'cancelling leaves the session active');
      await page.click('text=Завершить');
      await page.click('.workout-finish-confirm .primary');
      await page.seeText('Вы сделали это!');
      same(await one(`select ws.status, sw.status as day, up.status as program, (ws.ended_at is not null) as ended from workout_sessions ws
        join scheduled_workouts sw on sw.id = ws.scheduled_workout_id join user_programs up on up.id = sw.user_program_id where ws.user_id = $1`),
      { status: 'completed', day: 'completed', program: 'active', ended: true }, 'the finished workout');
      same(await recorded('Ноги'), [[1, 42.5, 8, true], [2, 45, 5, true]], 'the sets of the finished workout');
    });

    await step('Т24: the result: the day, the time, the tonnage, the best set with a cup; «Поделиться» hands the same over', async () => {
      // 42,5 × 8 + 45 × 5.
      for (const text of ['Ноги', `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`, '565 кг', squatDone, '42.5 кг × 8']) await page.seeText(text);
      // The first result of an exercise is its record.
      await page.see('.completed-result-trophy');
      const time = await page.evaluate(`document.querySelector('.completed-result-meta span')?.innerText.trim()`);
      expect(/^\d\d:\d\d$/.test(time ?? ''), `the time of the workout on the result: ${time}`);
      await look();
      // A phone opens its own «Поделиться» window; here its place is taken to read what it is given.
      await page.evaluate(`navigator.share = async (data) => { window.__shared = data; }`);
      await page.click('.completed-share-button');
      const shared = await page.until(() => page.evaluate('window.__shared?.text'), 'the result to be handed to «Поделиться»');
      for (const text of ['Вы сделали это! Ноги', `Время: ${time}`, 'Тоннаж: 565 кг', `🏆 ${squatDone}: 42.5 кг × 8`]) expect(shared.includes(text), `the shared text has no «${text}»: ${shared}`);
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
      // Т28 (#289): ✓ with nothing typed records the grey weight and repetitions of the last time: 8, not the 10 of the plan (#362).
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      same(await fields(), ['42.5', '8'], 'the fields of the set ticked without typing');
      await page.until(async () => JSON.stringify(await recorded('Всё тело')) === JSON.stringify([[1, 42.5, 8, true]]), 'the set to be recorded with the weight and the repetitions of the last time');
      await page.click('.rest-countdown-stop');
      await page.click('text=Завершить');
      await page.see('.workout-finish-confirm'); await page.seeText('Завершить?');
      await page.click('.workout-finish-confirm .primary');
      // 42,5 × 8.
      for (const text of ['Вы сделали это!', 'Всё тело', '340 кг']) await page.seeText(text);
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
      for (const text of ['Вы сделали это!', 'Всё тело', '340 кг', '42.5 кг × 8']) await page.seeText(text);
      await look();
    });

    await step('Т25: add an exercise and a superset to the saved workout', async () => {
      const snapshot = () => one(`select ws.id, ws.status, ws.active_duration_seconds as duration, up.status as program, sw.status as day,
        (select count(*)::int from workout_session_exercises e where e.workout_session_id = ws.id) as exercises
        from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id
        join user_programs up on up.id = sw.user_program_id where ws.user_id = $1 and sw.workout_name = 'Всё тело'`);
      const before = await snapshot();
      await page.click('text=Изменить дату и веса');
      await page.click('text=Добавить упражнение'); await page.click('.exercise-library-row');
      await page.see('.completed-editor-exercise:nth-of-type(2)');
      await page.fill('.completed-editor-exercise:nth-of-type(2) input[type="number"]', '20', { nth: 0 });
      await page.fill('.completed-editor-exercise:nth-of-type(2) input[type="number"]', '10', { nth: 1 });
      await page.click('.completed-editor-exercise:nth-of-type(2) input[type="checkbox"]');
      await page.click('text=Добавить суперсет');
      await page.click('.exercise-library-row', { nth: 0 }); await page.click('.exercise-library-row', { nth: 1 });
      await page.click('.workout-add-superset-next'); await page.click('.workout-add-superset-card .primary');
      same((await snapshot()).exercises, before.exercises, 'the draft is not yet in the database');
      // The superset is shown round by round. Left empty, it is not saved silently.
      await page.see('.completed-editor-superset');
      same(await page.evaluate(`[...document.querySelectorAll('.completed-editor-superset .completed-editor-round-title')].map((node) => node.textContent)`), ['Круг 1', 'Круг 2', 'Круг 3'], 'the rounds of the added superset');
      await page.click('text=Сохранить изменения');
      await page.seeText('нет ни одного подхода с повторами');
      same((await snapshot()).exercises, before.exercises, 'nothing is saved while an added exercise is empty');
      // Round 1: the repetitions of both members, not ticked, so the tonnage stays.
      await page.fill('.completed-editor-superset input[type="number"]', '12', { nth: 1 });
      await page.fill('.completed-editor-superset input[type="number"]', '15', { nth: 3 });
      await page.click('text=Сохранить изменения');
      await page.seeText('540 кг');
      const saved = await snapshot();
      same(saved.exercises, before.exercises + 3, 'one exercise and two superset members appended');
      const groups = await server.rows(`select count(*)::int as members from workout_session_exercises where workout_session_id=$1 and superset_group is not null group by superset_group`, [saved.id]);
      same(groups, [{ members: 2 }], 'one superset in the completed session');
      // Forty-seven minutes of work: after the resume the clock goes on from them, not from zero.
      await server.rows('update workout_sessions set active_duration_seconds = 2832 where id = $1', [saved.id]);
      await page.click('text=Возобновить тренировку');
      await page.see('.workout-pause-button');
      const shown = await page.evaluate(`document.querySelector('.workout-timer').textContent`);
      expect(/^00:47:\d\d$/.test(shown), `the clock after the resume goes on from 47 minutes: it shows ${shown}`);
      await look();
      const reopened = await snapshot();
      same(reopened, { ...saved, duration: 2832, status: 'active', program: 'active', day: 'scheduled' }, 'the same session and program reopened, elapsed time retained');
      await page.click('text=Завершить'); await page.click('.workout-finish-confirm .primary');
      await page.seeText('540 кг');
      expect((await snapshot()).duration >= 2832, 'the time of the workout after the second finish is not less than before the resume');
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });
  }),
];
