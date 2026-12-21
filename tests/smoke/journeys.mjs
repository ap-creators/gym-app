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
// set out to do. A journey that is walked here is ticked there.
const journey = (path, name, run) => ({ path, name: `Путь ${path}: ${name}`, stand: 'journeys', warmup: APP, run });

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
];
