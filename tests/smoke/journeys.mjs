// The paths of a real person (issue #213). A scenario of scenarios.mjs asks «does this screen
// answer?»; a journey asks «can a person get the thing done?». It starts from a new account,
// does the whole task with taps and typing only, and is over when the result is where the
// person will look for it: on the other screens, after the app is opened again, and in the
// database behind them.
//
// The journeys run on the stand «journeys»: the whole app on the tester's own copy of the server
// (tests/smoke/database.mjs, backend.mjs), so sign-up, saving and the server rules are real.
//   person          somebody new for this walk: { name, email, password }
//   look()          with --shots: the picture of this step is taken here, not at its end
//   server.rows()   what really is in the database, past every access rule
//   server.expectRefusal(/…/)   a refusal of the server that the walk causes on purpose
// A refusal of the server that nobody expected fails the journey, whatever the screen shows.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const APP = '/tests/ui/app.html';
const tab = (name) => `.app-nav-item[aria-label="${name}"]`;
// `path` is the number of the path in docs/user-journeys.md: the list of everything a person can
// set out to do. A journey that is walked here is ticked there. A journey that walks several
// paths in one go names them all, in the order it walks them.
const journey = (path, name, run) => { const paths = [path].flat(); return { path: paths[0], paths, name: `Путь ${paths.join(', ')}: ${name}`, stand: 'journeys', warmup: APP, run }; };

const expect = (ok, what) => { if (!ok) throw new Error(what); };
const same = (actual, wanted, what) => expect(JSON.stringify(actual) === JSON.stringify(wanted), `${what}: wanted ${JSON.stringify(wanted)}, got ${JSON.stringify(actual)}`);
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const daysFromToday = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date; };
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const dayLabel = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

/** A new person opens the app for the first time and makes an account. */
async function register(page, open, person) {
  await open(APP);
  await page.click('text=Регистрация');
  await page.fill('input[type=text]', person.name);
  await page.fill('input[type=email]', person.email);
  await page.fill('input[type=password]', person.password);
  await page.click('.auth-submit');
  await page.see('.app-bottom-nav');
}

/** In the library of exercises: find one by its name and tick it. */
async function tickExercise(page, name) {
  await page.fill('input[type=search]', name);
  const index = await page.until(async () => {
    const found = await page.evaluate(`window.__smoke.find('.exercise-library-row').findIndex((row) => row.innerText.replace(/\\s+/g, ' ').trim().replace(/^✓ /, '').startsWith(${JSON.stringify(name)}))`);
    return found >= 0 ? found + 1 : 0;
  }, `the exercise «${name}» in the library`);
  await page.click('.exercise-library-row', { nth: index - 1 });
}

/** Тренировки → Создать: a program of the given workouts, one exercise each, that starts today. */
async function createProgram(page, name, workouts) {
  await page.click(tab('Тренировки'));
  await page.click('.training-create-compact');
  await page.fill('.program-auto-textarea', name);
  await page.click('.create-program-next');
  for (const workout of workouts) {
    await page.click('.cycle-add-workout');
    await page.fill('.cycle-workout-name-input', workout.name);
    await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
    await tickExercise(page, workout.exercise);
    await page.click('.create-program-next');
    await page.seeText('1 упражнение');
    // `reps`: one number a set.
    for (const [index, reps] of [workout.reps].flat().entries()) {
      if (index) await page.click('.program-workout-add-set');
      await page.fill('input[type=number]', String(reps), { nth: index });
    }
    await page.click('.create-program-next');
    await page.see(`.program-workout-open[aria-label="Открыть ${workout.name}"]`);
  }
  await page.click('.create-program-next');
  await page.seeText('Ритм и повторение цикла');
  await page.pick('input[type=date]', iso(new Date()));
  await page.click('.create-program-next');
  await page.see('.program-list-card-open');
}

/** Главная: the calendar turns to the month of the day and the day is chosen. */
async function chooseDay(page, date) {
  const today = new Date();
  const months = (date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth();
  for (let turn = 0; turn < months; turn += 1) await page.click('button[aria-label="Следующий месяц"]');
  await page.click(`.day.workout[aria-label^="${dayLabel(date)},"]`);
}

export const journeys = [
  journey('П12', 'новый человек создаёт свою программу целиком и начинает по ней заниматься', async ({ page, step, look, open, server, person }) => {
    const program = { name: 'Сила на три дня', description: 'Базовые упражнения со штангой, два разных дня.' };
    const squat = 'Приседания со штангой на плечах';
    const deadlift = 'Румынская тяга со штангой';
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
    const incline = 'Жим штанги лёжа на наклонной скамье';
    // Two workouts in a cycle, two days of rest after the first and one after the second, two cycles.
    const days = [0, 3, 5, 8].map(daysFromToday);
    let me;

    await step('a new account', async () => {
      await register(page, open, person);
      await page.seeText('Нет тренировки');
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      expect(me, 'the account is not in the database');
      const [profile] = await server.rows('select display_name from profiles where id = $1', [me]);
      same(profile?.display_name, person.name, 'the name in the profile');
    });

    await step('Тренировки → Создать', async () => {
      await page.click(tab('Тренировки'));
      await page.click('.training-create-compact');
      await page.see('.program-auto-textarea');
      // A program without a name cannot go further.
      await page.see('.create-program-next[disabled]');
    });

    await step('step 1: name, description, photo, tags and the five lists', async () => {
      await page.fill('.program-auto-textarea', program.name);
      await page.fill('.program-description-textarea', program.description);
      await page.attach('.program-cover-picker-input', path.join(root, 'public/assets/program-fullbody-example.webp'));
      // The photo opens in the framing sheet first.
      await page.seeText('Обложка программы');
      await page.click('text=Применить кадр');
      await page.see('.program-cover.has-image img');
      await page.click('text=Силовой');
      for (const [index, option] of ['Тренажерный зал', 'Полный зал', 'Новичок', '4 недели', '3 тренировки в неделю'].entries()) await page.choose('select', option, { nth: index });
      await look();
      await page.click('.create-program-next');
      await page.see('.cycle-add-workout');
    });

    await step('step 2: the first workout, two exercises with their sets', async () => {
      // An empty cycle cannot go further either.
      await page.see('.create-program-next[disabled]');
      await page.click('.cycle-add-workout');
      await page.fill('.cycle-workout-name-input', 'Ноги');
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await tickExercise(page, squat);
      await page.click('.create-program-next');
      await page.seeText('1 упражнение');
      await page.click('.program-exercise-how');
      await page.choose('select[aria-label="Постановка ног"]', 'Шире плеч');
      await page.click('.workout-modal-shell .primary');
      await page.gone('.workout-modal-shell');
      await page.fill('input[type=number]', '8');
      await page.click('.program-workout-add-set');
      await page.fill('input[type=number]', '6', { nth: 1 });
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await tickExercise(page, deadlift);
      await page.click('.create-program-next');
      await page.seeText('2 упражнения');
      await page.fill('input[type=number]', '12', { nth: 2 });
      await look();
      await page.click('.create-program-next');
      await page.see('.program-workout-open[aria-label="Открыть Ноги"]');
    });

    await step('step 2: the second workout, a superset of two presses', async () => {
      await page.click('.cycle-add-workout');
      await page.fill('.cycle-workout-name-input', 'Грудь');
      await page.click('.program-workout-add-superset');
      await tickExercise(page, bench);
      await tickExercise(page, incline);
      await page.click('.create-program-next');
      await page.see('select[aria-label="Отдых после круга"]');
      await page.choose('select[aria-label="Отдых после круга"]', '1 мин');
      for (const name of [bench, incline]) for (const round of [1, 2, 3]) await page.fill(`input[aria-label="${name}: повторения, круг ${round}"]`, '10');
      await look();
      await page.click('.create-program-next');
      await page.seeText('2 упражнения');
      await page.click('.create-program-next');
      await page.see('.program-workout-open[aria-label="Открыть Грудь"]');
      await page.seeText('2 тренировки');
      await page.click('.create-program-next');
      await page.seeText('Ритм и повторение цикла');
    });

    await step('step 3: rest days, two cycles, the start today', async () => {
      // Joining needs a date.
      await page.see('.create-program-next[disabled]');
      await page.click('.program-schedule-stepper button', { nth: 1 });
      await page.click('.cycle-repeat-stepper button', { nth: 1 });
      await page.seeText('4 тренировки');
      await page.pick('input[type=date]', iso(days[0]));
      await look();
      await page.click('.create-program-next');
    });

    await step('the program is in «Мои программы» as an active one', async () => {
      await page.see('.program-list-card-open');
      await page.seeText(program.name);
      await page.see('.catalog-program-cover-image img');
      // The picture really loads from the storage, it is not a broken frame.
      await page.until(() => page.evaluate(`(() => { const img = document.querySelector('.catalog-program-cover-image img'); return Boolean(img && img.complete && img.naturalWidth > 0); })()`), 'the cover picture to load');
    });

    await step('a finger that slides the tags sideways stays on the list', async () => {
      // The tag strip scrolls on its own (#272): sliding it must not open the program.
      const { x, y } = await page.locate('.program-list-tag-scroll', 0);
      const mouse = (type, at, extra) => page.send('Input.dispatchMouseEvent', { type, x: at, y, button: 'left', buttons: 1, clickCount: 1, ...extra });
      await mouse('mouseMoved', x, { button: 'none', buttons: 0, clickCount: 0 });
      await mouse('mousePressed', x);
      for (const at of [x - 15, x - 30, x - 45]) await mouse('mouseMoved', at, { clickCount: 0 });
      await mouse('mouseReleased', x - 45, { buttons: 0 });
      await page.smoke('settle()');
      expect(await page.count('.program-detail-phone') === 0, 'sliding the tags opened the program');
      await page.see('.program-list-card-open');
    });

    await step('its own screen shows everything that was entered', async () => {
      // The middle of the card, where a finger lands most often, is the tag strip (#272).
      await page.click('.program-list-tag-scroll .program-list-tag-key');
      for (const text of [program.name, program.description, 'Тренажерный зал', 'Полный зал', 'Новичок', '4 недели', '3 тренировки в неделю']) await page.seeText(text);
      await page.click('text=Тренировки');
      await page.click('.catalog-workout-head', { nth: 0 });
      for (const text of ['Ноги', squat, deadlift]) await page.seeText(text);
      await page.click('.catalog-workout-head', { nth: 1 });
      for (const text of ['Грудь', 'Суперсет', bench, incline]) await page.seeText(text);
      await look();
      await page.click('text=График');
      await page.seeText('Осталось 4');
      await page.click('text=Назад');
      await page.see('.app-bottom-nav');
    });

    await step('the database holds exactly what was built', async () => {
      const [saved] = await server.rows(`select p.name, p.description, p.status, p.categories, p.training_place, p.equipment, p.level, p.details, p.cycle_repeat_count,
        (p.cover_path is not null) as has_cover, up.status as participation, up.start_date::text as start_date
        from programs p join user_programs up on up.program_id = p.id where p.owner_id = $1`, [me]);
      same(saved, { name: program.name, description: program.description, status: 'active', categories: ['Силовой'], training_place: 'Тренажерный зал', equipment: 'Полный зал', level: 'Новичок',
        details: { duration: '4 недели', frequency: '3 тренировки в неделю' }, cycle_repeat_count: 2, has_cover: true, participation: 'active', start_date: iso(days[0]) }, 'the saved program');
      const plan = await server.rows(`select w.name as workout, w.rest_days_after as rest, e.exercise_name_snapshot as exercise, (e.superset_group is not null) as superset, e.superset_rest_seconds as superset_rest,
        e.configuration, (select array_agg(s.reps order by s.set_number) from program_exercise_sets s where s.workout_exercise_id = e.id) as reps
        from program_workouts w join program_workout_exercises e on e.workout_id = w.id join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id
        where p.owner_id = $1 order by w.position, e.position`, [me]);
      same(plan.map((row) => [row.workout, row.rest, row.exercise, row.superset, row.reps]), [
        ['Ноги', 2, squat, false, [8, 6]],
        ['Ноги', 2, deadlift, false, [12]],
        ['Грудь', 1, bench, true, [10, 10, 10]],
        ['Грудь', 1, incline, true, [10, 10, 10]],
      ], 'the workouts, exercises and sets');
      same(plan.filter((row) => row.superset).map((row) => row.superset_rest), [60, 60], 'the rest after a round of the superset');
      expect(JSON.stringify(plan[0].configuration ?? {}).toLowerCase().includes('шире плеч'), `the way to perform the squat is not saved: ${JSON.stringify(plan[0].configuration)}`);
      const calendar = await server.rows(`select sw.workout_name, sw.scheduled_date::text as day, sw.status from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
        where up.user_id = $1 order by sw.sequence_number`, [me]);
      same(calendar.map((row) => [row.workout_name, row.day, row.status]), [['Ноги', iso(days[0]), 'scheduled'], ['Грудь', iso(days[1]), 'scheduled'], ['Ноги', iso(days[2]), 'scheduled'], ['Грудь', iso(days[3]), 'scheduled']], 'the calendar of workouts');
    });

    await step('Главная: the calendar and today’s workout', async () => {
      await page.click(tab('Главная'));
      await page.see(`.day.workout[aria-label^="${dayLabel(days[0])}"]`);
      // The days of this month that have a workout are marked.
      for (const day of days.filter((date) => date.getMonth() === days[0].getMonth())) await page.see(`.day.workout[aria-label^="${dayLabel(day)},"]`);
      await page.seeText('Ноги');
      await page.see('.workout-btn');
    });

    await step('the app is closed and opened again: everything is still there', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.seeText('Ноги');
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.seeText(program.name);
    });

    await step('«Начать»: the workout opens with the planned exercises and sets', async () => {
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      // First the plan of the day, as it was built: the exercises and the repetitions of every set.
      for (const text of [squat, '1 · 8 повт.', '2 · 6 повт.', deadlift, '1 · 12 повт.']) await page.seeText(text);
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.seeText(squat);
      const [session] = await server.rows(`select ws.status, (select count(*)::int from workout_session_exercises e where e.workout_session_id = ws.id) as exercises,
        (select array_agg(ps.planned_reps order by e.position, ps.set_number) from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id where e.workout_session_id = ws.id) as planned
        from workout_sessions ws where ws.user_id = $1`, [me]);
      same(session, { status: 'active', exercises: 2, planned: [8, 6, 12] }, 'the started workout');
    });
  }),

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

  // #292: «Перенести на другую дату» of the «График» tab. The date moves only the chosen workout;
  // after it the app asks whether the rest of the program moves too. The message that follows
  // takes the move back with «Вернуть».
  journey('П11', 'перенести тренировку на другую дату в «Графике»: только её, «Вернуть», потом её и все оставшиеся', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания со штангой на плечах';
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
    const deadlift = 'Румынская тяга со штангой';
    const plus = (day, days) => { const date = new Date(`${day}T12:00:00`); date.setDate(date.getDate() + days); return iso(date); };
    let me;
    let before;
    let later;
    // The workouts still to do, in the order of the plan.
    const plan = async () => (await server.rows(`select sw.workout_name, sw.scheduled_date::text as day from scheduled_workouts sw
      join user_programs up on up.id = sw.user_program_id where up.user_id = $1 and sw.status = 'scheduled' order by sw.sequence_number`, [me])).map((row) => `${row.workout_name} ${row.day}`);
    const shown = () => page.evaluate(`window.__smoke.find('.owned-schedule-row-copy > strong').map((node) => node.innerText.trim())`);
    const names = (rows) => rows.map((row) => row.split(' ')[0]);
    const day = (row) => row.split(' ')[1];
    const openMove = async (date) => {
      await page.click('.owned-schedule-row-head', { nth: 1 });
      await page.click('text=Перенести на другую дату');
      await page.pick('.owned-schedule-confirm input', date);
    };

    await step('a program of three workouts that starts today, its «График»', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      await createProgram(page, 'Три тренировки', [{ name: 'Ноги', exercise: squat, reps: 8 }, { name: 'Грудь', exercise: bench, reps: 10 }, { name: 'Спина', exercise: deadlift, reps: 10 }]);
      before = await plan();
      same(names(before).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the plan starts with the three workouts');
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-heading strong');
      await page.click('text=График');
      same((await shown()).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the rows of «График»');
    });

    await step('«Грудь» → a day after «Спина»: the date field fits, then the question', async () => {
      later = plus(day(before[2]), 1);
      await openMove(later);
      const fits = await page.evaluate(`(() => { const field = document.querySelector('.owned-schedule-confirm input').getBoundingClientRect(); const box = document.querySelector('.owned-schedule-confirm').getBoundingClientRect(); return field.left >= box.left && field.right <= box.right && Math.round(field.height); })()`);
      same(fits, 32, 'the date field stays inside its panel and is 32px high');
      same(await plan(), before, 'the date alone moves nothing');
      await look();
      await page.click('text=Продолжить');
      await page.seeText('Что подвинуть на');
      same(await plan(), before, 'nor does the question');
      await look();
    });

    await step('«Только эту тренировку»: «Грудь» steps over «Спина», the others keep their dates', async () => {
      await page.click('text=Только эту тренировку');
      await page.seeText('Перенесли на');
      const wanted = before.map((row, index) => (index === 1 ? `Грудь ${later}` : row))
        .map((row, index) => ({ row, index })).sort((a, b) => day(a.row).localeCompare(day(b.row)) || a.index - b.index).map((item) => item.row);
      same(await plan(), wanted, 'the plan');
      same(names(wanted).slice(0, 3), ['Ноги', 'Спина', 'Грудь'], '«Грудь» is after «Спина» now');
      same((await shown()).slice(0, 3), ['Ноги', 'Спина', 'Грудь'], 'the rows of «График»');
      await look();
    });

    await step('«Вернуть» takes the move back', async () => {
      await page.click('text=Вернуть');
      await page.seeText('Вернули как было');
      same(await plan(), before, 'the plan');
      same((await shown()).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the rows of «График»');
    });

    await step('«Эту и все оставшиеся»: «Грудь» and everything after it move, «Ноги» stays', async () => {
      const target = plus(day(before[1]), 2);
      await openMove(target);
      await page.click('text=Продолжить');
      await page.click('text=Эту и все оставшиеся');
      await page.seeText('Перенесли с');
      const after = await plan();
      same(names(after), names(before), 'the order of the workouts');
      same(after[0], before[0], '«Ноги»');
      same(after[1], `Грудь ${target}`, '«Грудь»');
      expect(after.slice(2).every((row, index) => day(row) > day(before[index + 2])), `every workout after «Грудь» is later than it was: ${JSON.stringify(after)}`);
      expect(after.every((row, index) => !index || day(row) >= day(after[index - 1])), `the dates go in the order of the plan: ${JSON.stringify(after)}`);
      later = target;
      await look();
    });

    await step('after a reload the home calendar has «Грудь» on its new day', async () => {
      const kept = await plan();
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.click(tab('Главная'));
      await chooseDay(page, new Date(`${later}T12:00:00`));
      await page.seeText('Грудь');
      same(await plan(), kept, 'the plan after the reload');
      await look();
    });
  }),

  // #214: the main path of the app in one walk, the way a person goes through it on a training
  // day: into the account, the workout of the day, its sets, «Завершить», the result. Every
  // step is checked where the person will look next and in the database behind the screen.
  journey(['А6', 'А2', 'Т1', 'Т5', 'Т2', 'Т23', 'Т24', 'Г3', 'Т28', 'Т25'], 'главный путь: войти, провести тренировку дня с подходами, завершить её и найти итог', async ({ page, step, look, open, server, person }) => {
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
      await page.see('.workout-finish-confirm'); await page.seeText('Завершить?');
      await page.click('.workout-finish-confirm .primary');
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
      await page.seeText('625 кг');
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
      await page.seeText('625 кг');
      expect((await snapshot()).duration >= 2832, 'the time of the workout after the second finish is not less than before the resume');
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });
  }),

  // #275: the well-known basics carry a star, and «Классика» leaves only them, together with the
  // other filters: in Training → Exercises and in the picker of a program.
  journey('У8', 'оставить только классические упражнения: в «Упражнениях» и при выборе в программу', async ({ page, step, look, open, person }) => {
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
    const incline = 'Жим штанги лёжа на наклонной скамье';
    const rows = () => page.evaluate(`(() => { const rows = [...document.querySelectorAll('.exercise-library-row')]; return { all: rows.length, starred: rows.filter((row) => row.querySelector('.classic-exercise-mark')).length }; })()`);
    const list = (all, starred, what) => page.until(async () => { const now = await rows(); return now.all === all && now.starred === starred; }, what);
    const pressed = () => page.evaluate(`document.querySelector('.classic-exercise-toggle')?.getAttribute('aria-pressed')`);

    await step('Тренировки → Упражнения: the whole base, the basics with a star', async () => {
      await register(page, open, person);
      await page.click(tab('Тренировки'));
      await page.click('button=Упражнения');
      await list(344, 64, 'the base of 344 exercises with 64 stars');
      await page.seeText('Показано 344 из 344 упражнений');
      same(await pressed(), 'false', '«Классика» before the tap');
    });

    await step('«Классика» leaves only the exercises with a star', async () => {
      await page.click('.classic-exercise-toggle');
      await list(64, 64, '64 classic exercises, each with a star');
      await page.seeText('Показано 64 из 344 упражнений');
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
      await page.seeText('Показано 2 из 344 упражнений');
      await look();
      await page.click('button[aria-label="Фильтры"]');
    });

    await step('«Сбросить фильтры» brings the whole base back and turns «Классика» off', async () => {
      await page.click('.training-exercise-count button');
      await list(344, 64, 'the whole base again');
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
      await list(64, 64, 'only classic exercises in the picker');
      await look();
      await tickExercise(page, bench);
      await page.click('.create-program-next');
      await page.seeText('1 упражнение');
      await page.seeText(bench);
    });
  }),
];
