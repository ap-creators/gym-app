// The paths of the section «Программы» (П) of docs/user-journeys.md. Sharing a program (П15, П16)
// is in programs-share.mjs.
import path from 'node:path';
import { root, tab, journey, expect, same, iso, daysFromToday, dayLabel, register, createProgram, chooseDay, tickExercise, finishWorkout } from './common.mjs';

const SQUAT = 'Приседания';
const BENCH = 'Жим лёжа на горизонтальной скамье';
const DEADLIFT = 'Румынская тяга';
const NO_ACTIVE = 'Нет программ, которые вы сейчас выполняете.';
const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const weekday = (date) => WEEKDAYS[(date.getDay() + 6) % 7];
const shortDay = (date) => `${date.getDate()} ${dayLabel(date).split(' ')[1]}`;
const card = (name) => `.program-list-card-open[aria-label="Открыть программу «${name}»"]`;
/** A finger opens a program by its name: the middle of a card may be its strip of tags. */
const openCard = async (page, name) => {
  await page.see(card(name));
  await page.click('.program-list-card-heading strong', { nth: (await cards(page)).indexOf(name) });
};
const cards = (page) => page.evaluate(`window.__smoke.find('.program-list-card-heading strong').map((el) => el.innerText.trim())`);

const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
/** The workouts of the person as the calendar of the server holds them: [name, day, status]. */
const planOf = async (server, me, program) => (await server.rows(`select sw.workout_name, sw.scheduled_date::text as day, sw.status from scheduled_workouts sw
  join user_programs up on up.id = sw.user_program_id join programs p on p.id = up.program_id where up.user_id = $1 and p.name = $2
  order by up.joined_at, sw.sequence_number`, [me, program])).map((row) => [row.workout_name, row.day, row.status]);
/** The person's programs and whether they go on: [name, status], in the order they were started. */
const statesOf = async (server, me) => (await server.rows('select p.name, up.status from user_programs up join programs p on p.id = up.program_id where up.user_id = $1 order by up.joined_at', [me])).map((row) => [row.name, row.status]);
const planned = (...items) => items.map(([name, date, status = 'scheduled']) => [name, iso(date), status]);

/** Тренировки → Мои программы, on «Активные» or on «Мои». */
async function myPrograms(page, view) {
  await page.click(tab('Тренировки'));
  await page.click('text=Мои программы');
  await page.click(`button=${view}`);
  await page.gone('.my-programs-state');
}
/** The card of a program says in what state it is: the mark is a picture with a name. */
const seeState = (page, name, label) => page.until(() => page.evaluate(`window.__smoke.find('.my-program-card').some((el) => el.querySelector('.program-list-card-heading strong')?.innerText.trim() === ${JSON.stringify(name)}
  && el.querySelector('.program-status-icon')?.getAttribute('aria-label') === ${JSON.stringify(label)})`), `«${name}» to be marked «${label}» in the list`);
const seeOwnState = (page, label) => page.see(`.program-detail-title-status[aria-label="${label}"]`);

/** Главная: exactly these days are marked in the calendar of this month and of the next one. */
async function seeDots(page, dates) {
  const wanted = dates.map(dayLabel);
  const month = async (which) => {
    let shown;
    try {
      await page.until(async () => {
        shown = await page.evaluate(`window.__smoke.find('.days .day').map((el) => [el.getAttribute('aria-label').split(',')[0], el.classList.contains('workout')])`);
        return shown.length > 27 && shown.every(([label, marked]) => marked === wanted.includes(label));
      }, `the marks of ${which}`);
    } catch (error) {
      throw new Error(`${error.message}: wanted ${wanted.join(', ') || 'none'}; marked ${shown.filter(([, marked]) => marked).map(([label]) => label).join(', ') || 'none'}`);
    }
  };
  await page.click(tab('Главная'));
  await month('this month');
  await page.click('button[aria-label="Следующий месяц"]');
  await month('the next month');
  await page.click('button[aria-label="Предыдущий месяц"]');
}

/** «Подключение программы»: the days of the week the person trains on, by tapping them. */
async function chooseWeekdays(page, wanted) {
  const pressed = (day) => page.count(`.ready-program-weekdays button[aria-label="${day}"][aria-pressed="true"]`);
  // The last chosen day cannot be taken away, so the new ones go first.
  for (const on of [true, false]) for (const day of WEEKDAYS) {
    if (wanted.includes(day) === on && Boolean(await pressed(day)) !== on) await page.click(`.ready-program-weekdays button[aria-label="${day}"]`);
  }
  for (const day of WEEKDAYS) same(Boolean(await pressed(day)), wanted.includes(day), `«${day}» on the screen`);
}
/** The first `count` days from `from` on that fall on every other day of three: from, +2, +4, +7, +9… */
const threeAWeek = (from, count) => Array.from({ length: count }, (_, index) => { const date = new Date(from); date.setDate(date.getDate() + Math.floor(index / 3) * 7 + (index % 3) * 2); return date; });

/** Step 2 of the constructor: one more workout with one exercise. */
async function addWorkout(page, { name, exercise, reps }) {
  await page.click('.cycle-add-workout');
  await page.fill('.cycle-workout-name-input', name);
  await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
  await tickExercise(page, exercise);
  await page.click('.create-program-next');
  await page.seeText('1 упражнение');
  await page.fill('input[type=number]', String(reps));
  await page.click('.create-program-next');
  await page.see(`.program-workout-open[aria-label="Открыть ${name}"]`);
}

/** Тренировки → Создать → «Сохранить и начать позже»: a program that is not in the calendar yet. */
async function saveForLater(page, { name, description, workouts }) {
  await page.click(tab('Тренировки'));
  await page.click('.training-create-compact');
  await page.fill('.program-auto-textarea', name);
  if (description) await page.fill('.program-description-textarea', description);
  await page.click('.create-program-next');
  for (const workout of workouts) await addWorkout(page, workout);
  await page.click('.create-program-next');
  await page.click('text=Сохранить и начать позже');
  await page.see('.my-programs-switcher');
}

const values = (page, selector) => page.evaluate(`window.__smoke.find(${JSON.stringify(selector)}).map((field) => field.value)`);

/** The finger takes the workout by its dots and carries it to the place of another one. */
async function dragRow(page, from, to) {
  // The rows must be still and both on the screen: a finger does not scroll while it aims.
  const target = await page.locate('.owned-schedule-row-grip', to);
  const start = await page.locate('.owned-schedule-row-grip', from);
  const at = await page.evaluate(`window.__smoke.find('.owned-schedule-row-grip').map((el) => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; })`);
  const touch = (type, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: start.x, y }] });
  expect(target.found && at[to] > 0 && at[to] < 667, 'the place to carry the workout to is off the screen');
  await touch('touchStart', at[from]);
  const steps = 8;
  // A little past the middle of the target row, as a finger does.
  const end = at[to] + Math.sign(at[to] - at[from]) * 6;
  for (let index = 1; index <= steps; index += 1) await touch('touchMove', at[from] + ((end - at[from]) * index) / steps);
  await touch('touchEnd');
}

// The catalogue of ready programs is written by the trainers straight into the server; the
// repository holds none of it. These two stand in for theirs, in the shape of the real rows.
const READY = [
  { key: 'journeys-fullbody', name: 'Полное тело · 3 тренировки в неделю', description: 'Базовая программа для зала: ноги и грудь.', categories: ['Силовой'], place: 'Тренажерный зал', equipment: 'Полный зал', level: 'Новичок', created: '2026-11-04',
    payload: { cover_image: 'program-fullbody-example.webp', cover_image_detail: 'program-fullbody-example-hq.webp', details: { duration: '2 недели', frequency: '3 тренировки в неделю', schedule: 'Понедельник, среда, пятница' },
      cycle: { workouts: [{ name: 'День ног', exercises: [{ name: SQUAT, prescription: '4 × 8, отдых 2 мин' }] }, { name: 'День груди', exercises: [{ name: BENCH, prescription: '3 × 10, отдых 90 сек' }] }] } } },
  { key: 'journeys-home', name: 'Гибкость дома', description: 'Спокойная растяжка без оборудования.', categories: ['Растяжка'], place: 'Дом', equipment: 'Без оборудования', level: 'Средний', created: '2026-12-01',
    payload: { details: { duration: '4 недели', frequency: '1 тренировка в неделю' }, cycle: { workouts: [{ name: 'Растяжка', exercises: [{ name: 'Наклон к ногам', prescription: '3 подхода по 30 сек' }] }] } } },
];
const publishReady = async (server) => { for (const item of READY) await server.rows(`insert into catalog_programs(source_key, name, description, categories, training_place, equipment, level, workout_count, source_payload, created_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10) on conflict (source_key) do update set published = true`,
[item.key, item.name, item.description, item.categories, item.place, item.equipment, item.level, item.payload.cycle.workouts.length, JSON.stringify(item.payload), item.created]); };

export const journeys = [
  journey(['П12', 'П18'], 'новый человек создаёт свою программу целиком, выбирает снаряд упражнения и начинает по ней заниматься', async ({ page, step, look, open, server, person }) => {
    const program = { name: 'Сила на три дня', description: 'Базовые упражнения со штангой, два разных дня.' };
    const squat = 'Приседания';
    const deadlift = 'Румынская тяга';
    const bench = 'Жим лёжа на горизонтальной скамье';
    const incline = 'Жим лёжа на наклонной скамье';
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
    });

    // #178: what an exercise is done with is «Снаряд», the first of «Как выполнять». Another implement is
    // another card of the base: the exercise of the program becomes that card and keeps its place and its sets.
    await step('П18: «Как выполнять» of the pull → «Снаряд»: «Гантели» closes the sheet, the exercise keeps its name, its place and its sets', async () => {
      const how = () => page.evaluate(`window.__smoke.find('.program-exercise-how').map((line) => line.innerText.replace(/\\s+/g, ' ').trim())`);
      const exercises = () => page.evaluate(`[...document.querySelectorAll('.program-workout-exercise-head strong')].map((name) => name.innerText)`);
      const reps = () => page.evaluate(`window.__smoke.find('input[type=number]').map((field) => field.value)`);
      // The row of the library is the classic card of the movement: the pull with a barbell.
      same((await how())[1], 'Штанга', 'the implement of the pull at first');
      await page.click('.program-exercise-how', { nth: 1 });
      await page.seeText('Настройки выполнения');
      same(await page.evaluate(`(() => { const [first] = window.__smoke.find('.execution-settings-sheet select'); return [first.getAttribute('aria-label'), first.value, [...first.options].map((option) => option.textContent.trim())]; })()`),
        ['Снаряд', 'штанга', ['Штанга', 'Гантели', 'Гиря', 'Резинка', 'Тренажёр Смита', 'Рычажный тренажёр']], 'the first setting: what the pull is done with, never «Не выбрано»');
      await look();
      await page.choose('select[aria-label="Снаряд"]', 'Гантели');
      await page.gone('.workout-modal-shell');
      await page.until(async () => (await how())[1] === 'Гантели', 'the new implement in the line of the pull');
      same(await exercises(), [squat, deadlift], 'the exercises of the workout');
      same(await reps(), ['8', '6', '12'], 'the sets of the workout');
      expect((await how())[0].startsWith('Штанга на плечах'), `the squat is not as it was: ${(await how())[0]}`);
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
        e.configuration, (select x.canonical_key from exercises x where x.id = e.exercise_id) as card, (select array_agg(s.reps order by s.set_number) from program_exercise_sets s where s.workout_exercise_id = e.id) as reps
        from program_workouts w join program_workout_exercises e on e.workout_id = w.id join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id
        where p.owner_id = $1 order by w.position, e.position`, [me]);
      same(plan.map((row) => [row.workout, row.rest, row.exercise, row.superset, row.reps]), [
        ['Ноги', 2, squat, false, [8, 6]],
        ['Ноги', 2, deadlift, false, [12]],
        ['Грудь', 1, bench, true, [10, 10, 10]],
        ['Грудь', 1, incline, true, [10, 10, 10]],
      ], 'the workouts, exercises and sets');
      same(plan.filter((row) => row.superset).map((row) => row.superset_rest), [60, 60], 'the rest after a round of the superset');
      // The cards behind the names (#178): the classic one of each movement, and the pull with the dumbbells chosen as «Снаряд».
      same(plan.map((row) => row.card), ['rebuild_legs_2', 'rebuild_legs_60', 'rebuild_chest_1', 'rebuild_chest_11'], 'the cards of the exercises');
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
      // П18: the pull opens with the implement chosen in the program.
      await page.until(async () => (await page.evaluate(`window.__smoke.find('.execution-settings-row').map((line) => line.innerText.replace(/\\s+/g, ' ').trim())`)).includes('Гантели'), 'the dumbbells in the memo of the pull');
      same((await server.rows(`select x.canonical_key as card from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id join exercises x on x.id = e.exercise_id where ws.user_id = $1 order by e.position`, [me])).map((row) => row.card), ['rebuild_legs_2', 'rebuild_legs_60'], 'the cards of the started workout');
      const [session] = await server.rows(`select ws.status, (select count(*)::int from workout_session_exercises e where e.workout_session_id = ws.id) as exercises,
        (select array_agg(ps.planned_reps order by e.position, ps.set_number) from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id where e.workout_session_id = ws.id) as planned
        from workout_sessions ws where ws.user_id = $1`, [me]);
      same(session, { status: 'active', exercises: 2, planned: [8, 6, 12] }, 'the started workout');
    });
  }),

  journey(['П1', 'П2', 'П3'], 'найти готовую программу в каталоге, изучить её и присоединиться', async ({ page, step, look, open, server, person }) => {
    const [ready, stretching] = READY;
    let me;
    const copies = () => server.rows('select p.id, p.cycle_repeat_count as cycles from programs p where p.owner_id = $1', [me]);
    // Three days a week from today on, three cycles of two workouts.
    const days = threeAWeek(new Date(), 6);
    const names = ['День ног', 'День груди', 'День ног', 'День груди', 'День ног', 'День груди'];

    await step('«Рекомендации»: «Пока пусто» with a reason, and «Создать» opens the constructor', async () => {
      // On a second walk the catalogue is not empty: it is emptied the way the trainers do it.
      await server.rows(`update catalog_programs set published = false where source_key like 'journeys-%'`);
      await register(page, open, person);
      me = await idOf(server, person);
      await page.click(tab('Тренировки'));
      await page.see('button[data-training-tab="recommendations"].active');
      await page.seeText('Пока пусто');
      await page.seeText('Здесь появятся программы, которые подойдут под ваши цели и уровень подготовки.');
      await look();
      await page.click('text=Создать');
      await page.see('.program-auto-textarea');
      await page.click('text=Назад к тренировкам');
      await page.seeText('Пока пусто');
    });

    await step('«Каталог» with nothing published says so in words', async () => {
      await page.click('text=Каталог');
      await page.seeText('Программы не найдены');
      await publishReady(server);
      await page.click('text=Рекомендации');
      await page.click('text=Каталог');
      await page.see(card(ready.name));
      same(await cards(page), [stretching.name, ready.name], 'the catalogue by name');
    });

    await step('the search finds a program by its name and by its exercise, and says when there is none', async () => {
      await page.fill('input[type=search]', 'гибкость');
      await page.gone(card(ready.name));
      same(await cards(page), [stretching.name], 'found by the name');
      await page.fill('input[type=search]', 'приседания');
      await page.see(card(ready.name));
      same(await cards(page), [ready.name], 'found by an exercise');
      await page.fill('input[type=search]', 'плавание');
      await page.seeText('Программы не найдены');
      await page.click('text=Очистить поиск');
      await page.see(card(ready.name));
      same((await cards(page)).length, 2, 'the programs without a search');
    });

    await step('«Фильтры»: the place, the direction and the level, then «Сбросить фильтры»', async () => {
      await page.click('text=Фильтры');
      for (const title of ['Место', 'Направление', 'Уровень']) await page.seeText(title);
      for (const [choice, found] of [['Дом', stretching.name], ['Силовой', ready.name], ['Средний', stretching.name]]) {
        await page.click(`.catalog-filter-pills button:not(.active)`, { nth: await page.evaluate(`window.__smoke.find('.catalog-filter-pills button:not(.active)').findIndex((el) => el.innerText.trim() === ${JSON.stringify(choice)})`) });
        await page.seeText('Фильтр включён');
        same(await cards(page), [found], `the programs of «${choice}»`);
        await look();
        await page.click('text=Сбросить фильтры');
        await page.gone('.catalog-results-filter-status');
        same((await cards(page)).length, 2, 'the programs without filters');
      }
      // Two filters that no program meets at once.
      await page.click('button=Дом');
      await page.click('button=Силовой');
      await page.seeText('Программы не найдены');
      await page.click('text=Сбросить фильтры');
    });

    await step('«Сортировка» turns the list over', async () => {
      for (const [choice, order] of [['Название Я–А', [ready.name, stretching.name]], ['Сначала новые', [stretching.name, ready.name]], ['По числу тренировок', [ready.name, stretching.name]]]) {
        await page.click('text=Сортировка');
        await page.click(`button=${choice}`);
        await page.gone('.training-sort-picker');
        same(await cards(page), order, `«${choice}»`);
      }
    });

    await step('the program: its description, its workouts with the sets', async () => {
      await openCard(page, ready.name);
      for (const text of [ready.name, ready.description, 'Тренажерный зал', 'Полный зал', 'Новичок', '2 недели', '3 тренировки в неделю']) await page.seeText(text);
      await page.until(() => page.evaluate(`(() => { const img = document.querySelector('.catalog-detail-phone .program-detail-cover img'); return Boolean(img?.complete && img.naturalWidth); })()`), 'the cover to load');
      await page.click('#catalog-workouts-tab');
      await page.click('.catalog-workout-head');
      for (const text of ['День ног', SQUAT, '4 подхода по 8 раз']) await page.seeText(text);
      await look();
    });

    await step('leaving «Подключение программы» joins nothing, and coming back makes no second copy', async () => {
      await page.click('text=Присоединиться к программе');
      await page.seeText('Подключение программы');
      await page.click('button[aria-label="Назад"]');
      // Observation (reported): the copy made by «Присоединиться» is in none of the lists now.
      await page.seeText(NO_ACTIVE);
      await page.click('button=Мои');
      await page.seeText('Пока нет созданных вами программ.');
      await page.click('text=Каталог');
      await openCard(page, ready.name);
      await page.click('text=Присоединиться к программе');
      await page.seeText('Подключение программы');
      same((await copies()).map((row) => row.cycles), [2], 'one copy with the cycles of two weeks');
      same(await planOf(server, me, ready.name), [], 'the calendar before joining');
    });

    await step('the days of the week, the cycles and the date; a date on another day is not taken', async () => {
      for (const text of [ready.name, '2 тренировки', '4 тренировки', '2 цикла']) await page.seeText(text);
      await page.see('.create-program-next[disabled]');
      await chooseWeekdays(page, [0, 2, 4].map((plus) => weekday(daysFromToday(plus))));
      await page.click('text=Увеличить количество циклов');
      await page.seeText('6 тренировок');
      await page.pick('input[type=date]', iso(daysFromToday(1)));
      await page.seeText('Первая тренировка должна приходиться на один из выбранных дней недели.');
      await page.see('.create-program-next[disabled]');
      await page.pick('input[type=date]', iso(days[0]));
      await page.seeText('Первая тренировка');
      await look();
      await page.click('text=Подключить программу');
    });

    await step('the program is in «Мои программы» → «Активные» and its workouts in the calendar', async () => {
      await page.see(card(ready.name));
      await seeState(page, ready.name, 'Активна');
      same(await planOf(server, me, ready.name), planned(...names.map((name, index) => [name, days[index]])), 'the calendar of workouts');
      same((await copies()).map((row) => row.cycles), [3], 'one program of three cycles');
      const plan = await server.rows(`select e.exercise_name_snapshot as exercise, (e.exercise_id is not null) as known, (select array_agg(s.reps order by s.set_number) from program_exercise_sets s where s.workout_exercise_id = e.id) as reps
        from program_workout_exercises e join program_workouts w on w.id = e.workout_id join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id where p.owner_id = $1 order by w.position`, [me]);
      same(plan, [{ exercise: SQUAT, known: true, reps: [8, 8, 8, 8] }, { exercise: BENCH, known: true, reps: [10, 10, 10] }], 'the exercises and sets of the copy');
      await seeDots(page, days);
    });

    await step('the app is opened again: the workout of today is there and opens', async () => {
      await page.reload();
      await seeDots(page, days);
      await page.seeText('День ног');
      await page.click('.workout-btn');
      for (const text of [SQUAT, '4 · 8 повт.']) await page.seeText(text);
    });
  }),

  journey(['П4', 'П5', 'П6', 'П7'], 'открыть свою ещё не начатую программу, начать её и перенести дату начала', async ({ page, step, look, open, server, person }) => {
    const name = 'Сила на потом';
    const description = 'Две тренировки: ноги и грудь.';
    let me;
    const start = () => server.rows('select up.start_date::text as day, up.status from user_programs up where up.user_id = $1', [me]);
    // Trained on three days a week from today on; two workouts of one cycle, then three days later.
    const days = threeAWeek(new Date(), 2);
    // The chosen days of the week are kept: the first workout goes to the new date, the next one to the nearest chosen day after it.
    const moved = [daysFromToday(3), daysFromToday(4)];

    await step('a program saved to be started later', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await saveForLater(page, { name, description, workouts: [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }] });
      same(await start(), [], 'the program is not started');
    });

    await step('П4: it is not among «Активные», in «Мои» it is «Не начата», also after the app is opened again', async () => {
      await page.seeText(NO_ACTIVE);
      await page.reload();
      await myPrograms(page, 'Активные');
      await page.seeText(NO_ACTIVE);
      await page.click('button=Мои');
      await seeState(page, name, 'Не начата');
      await look();
      await seeDots(page, []);
      await page.seeText('Нет тренировки');
    });

    await step('П5: «Описание» and «Тренировки», no «График» yet, both buttons below', async () => {
      await myPrograms(page, 'Мои');
      await openCard(page, name);
      await seeOwnState(page, 'Не начата');
      await page.seeText(description);
      expect(await page.count('#owned-schedule-tab') === 0, '«График» is shown before the program is started');
      for (const button of ['Начать программу', 'Редактировать программу']) await page.see(`button=${button}`);
      await page.click('#owned-workouts-tab');
      await page.click('.catalog-workout-head', { nth: 0 });
      for (const text of ['Ноги', SQUAT, '1 подход по 8 раз']) await page.seeText(text);
      await page.click('.catalog-workout-head', { nth: 1 });
      for (const text of ['Грудь', BENCH, '1 подход по 10 раз']) await page.seeText(text);
      await look();
    });

    await step('П6: «Начать программу»: the days, the date, «Подключить программу»', async () => {
      await page.click('text=Начать программу');
      await page.seeText('Подключение программы');
      await chooseWeekdays(page, [0, 2, 4].map((plus) => weekday(daysFromToday(plus))));
      await page.pick('input[type=date]', iso(days[0]));
      await look();
      await page.click('text=Подключить программу');
      await page.see(card(name));
      await seeState(page, name, 'Активна');
      same(await planOf(server, me, name), planned(['Ноги', days[0]], ['Грудь', days[1]]), 'the calendar of workouts');
      await seeDots(page, days);
      await page.seeText('Ноги');
    });

    await step('П7: «Изменить дату начала» → three days later: the workouts follow, today is free', async () => {
      await myPrograms(page, 'Активные');
      await openCard(page, name);
      await seeOwnState(page, 'Активна');
      await page.click('text=Изменить дату начала');
      await page.see('.program-detail-date-editor button[disabled]');
      await page.pick('.program-detail-date-editor input[type=date]', iso(moved[0]));
      await page.click('.program-detail-date-editor button', { nth: 1 });
      await page.gone('.program-detail-date-editor');
      await seeOwnState(page, 'Запланирована');
      same(await planOf(server, me, name), planned(['Ноги', moved[0]], ['Грудь', moved[1]]), 'the calendar after the move');
      same(await start(), [{ day: iso(moved[0]), status: 'active' }], 'the start of the program');
      await page.click('#owned-schedule-tab');
      await page.seeText(`Осталось 2, последняя ${shortDay(moved[1])}.`);
      await look();
      await page.click('text=Назад');
    });

    await step('«Главная» shows the new dates, also after the app is opened again', async () => {
      await page.reload();
      await seeDots(page, moved);
      await page.seeText('Нет тренировки');
      await myPrograms(page, 'Активные');
      await seeState(page, name, 'Запланирована');
    });
  }),

  journey('П8', 'поставить программу на паузу и вернуться к ней', async ({ page, step, look, open, server, person }) => {
    const name = 'Ноги и грудь';
    const today = new Date();
    let me;

    await step('a program whose first workout is today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, name, [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }]);
      await seeDots(page, [today, daysFromToday(2)]);
      await page.seeText('Ноги');
    });

    await step('П8: the pause: «На паузе», no «График», «Главная» is free of its workouts', async () => {
      await myPrograms(page, 'Активные');
      await openCard(page, name);
      await page.click('text=Поставить программу на паузу');
      await seeOwnState(page, 'На паузе');
      expect(await page.count('#owned-schedule-tab') === 0, '«График» is shown on a pause');
      await look();
      await page.reload();
      await seeDots(page, []);
      await page.seeText('Нет тренировки');
      await myPrograms(page, 'Активные');
      await seeState(page, name, 'На паузе');
      same(await statesOf(server, me), [[name, 'paused']], 'the program in the database');
    });

    await step('П8: «Продолжить программу» from tomorrow: the workouts are back, a day later', async () => {
      await openCard(page, name);
      await page.click('text=Продолжить программу');
      await page.pick('.program-resume-editor input[type=date]', iso(daysFromToday(1)));
      await look();
      await page.click('text=Возобновить');
      await seeOwnState(page, 'Запланирована');
      await page.gone('.program-resume-editor');
      same(await planOf(server, me, name), planned(['Ноги', daysFromToday(1)], ['Грудь', daysFromToday(3)]), 'the calendar after the pause');
      await page.click('text=Назад');
      await page.reload();
      await seeDots(page, [daysFromToday(1), daysFromToday(3)]);
      same(await statesOf(server, me), [[name, 'active']], 'the program in the database');
    });
  }),

  journey(['П9', 'П17', 'П6'], 'завершить программу досрочно, найти её в пройденных и начать заново', async ({ page, step, look, open, server, person }) => {
    const name = 'Ноги и грудь';
    const second = 'Одна тяга';
    const today = new Date();
    let me;
    const finish = async () => {
      await page.click('text=Завершить программу');
      await page.seeText('Завершить программу?');
      await page.click('text=Да, завершить');
      await seeOwnState(page, 'Завершена');
    };

    await step('a program whose first workout is today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, name, [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }]);
      await seeDots(page, [today, daysFromToday(2)]);
    });

    await step('П9: «Завершить программу»: «Отмена» changes nothing, «Да, завершить» ends it', async () => {
      await myPrograms(page, 'Активные');
      await openCard(page, name);
      await page.click('text=Завершить программу');
      await page.click('.program-complete-actions button', { nth: 0 });
      await page.gone('.program-complete-confirm');
      same(await statesOf(server, me), [[name, 'active']], 'the program after «Отмена»');
      await finish();
      await look();
      same(await planOf(server, me, name), planned(['Ноги', today, 'cancelled'], ['Грудь', daysFromToday(2), 'cancelled']), 'the calendar of the ended program');
      await page.click('text=Назад');
      // Defect (reported): the list behind the program is not read again, so the ended program is
      // still an «Активна» one in «Активные» until another tab is opened.
      await page.click('text=Каталог');
      await myPrograms(page, 'Активные');
      await page.seeText(NO_ACTIVE);
      await page.click('button=Мои');
      await seeState(page, name, 'Завершена');
      await seeDots(page, []);
      await page.seeText('Нет тренировки');
    });

    await step('one more program is ended after it', async () => {
      await createProgram(page, second, [{ name: 'Тяга', exercise: DEADLIFT, reps: 12 }]);
      await openCard(page, second);
      await finish();
      await page.click('text=Назад');
    });

    await step('П17: «Пройденные»: the last one first, the search, the details; the same after the app is opened again', async () => {
      await page.reload();
      await page.click(tab('Тренировки'));
      await page.click('text=Пройденные');
      await page.see(card(name));
      same(await cards(page), [second, name], 'the ended programs');
      await seeState(page, name, 'Завершена');
      await look();
      await page.fill('input[type=search]', 'грудь');
      await page.gone(card(second));
      same(await cards(page), [name], 'found by the name');
      await openCard(page, name);
      await seeOwnState(page, 'Завершена');
      await page.click('#owned-workouts-tab');
      for (const text of ['Ноги', 'Грудь']) await page.seeText(text);
    });

    await step('П6: «Начать программу заново»: it goes again from today, the first time stays in «Пройденные»', async () => {
      await page.click('text=Начать программу заново');
      await page.seeText('Подключение программы');
      await chooseWeekdays(page, [weekday(today)]);
      await page.pick('input[type=date]', iso(today));
      await page.click('text=Подключить программу');
      await seeState(page, name, 'Активна');
      same(await statesOf(server, me), [[name, 'completed'], [second, 'completed'], [name, 'active']], 'the programs in the database');
      await page.click('text=Пройденные');
      await page.see(card(second));
      same(await cards(page), [second, name], 'the ended programs');
      // One day a week was chosen: today and in a week.
      await seeDots(page, [today, daysFromToday(7)]);
      await page.seeText('Ноги');
      await page.see('.workout-btn');
    });
  }),

  journey(['П10', 'П4'], 'удалить свою программу: она уходит из «Мои», а сделанная тренировка остаётся', async ({ page, step, look, open, server, person }) => {
    const name = 'Ноги на неделю';
    const kept = 'Останется';
    const today = new Date();
    let me;
    const done = () => server.rows(`select sw.workout_name as workout, ws.status, ps.weight::float8 as weight, ps.reps from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id
      join workout_session_exercises e on e.workout_session_id = ws.id join performed_sets ps on ps.workout_session_exercise_id = e.id where ws.user_id = $1`, [me]);
    const history = [{ workout: 'Ноги', status: 'completed', weight: 50, reps: 8 }];

    await step('two programs, the workout of one of them is done today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, name, [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }]);
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.fill('input[aria-label="Вес, кг"]', '50');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.click('.rest-countdown-stop');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
      same(await done(), history, 'the finished workout');
      await saveForLater(page, { name: kept, workouts: [{ name: 'Тяга', exercise: DEADLIFT, reps: 12 }] });
    });

    await step('П4: the one that goes on is in «Активные», both are in «Мои» with their states', async () => {
      for (const [view, ...wanted] of [['Активные', [name, 'Активна']], ['Мои', [name, 'Активна'], [kept, 'Не начата']]]) {
        await myPrograms(page, view);
        for (const [program, label] of wanted) await seeState(page, program, label);
        same(await cards(page), wanted.map(([program]) => program), `the programs in «${view}»`);
      }
    });

    await step('a program that goes on is not deleted: it must be ended first', async () => {
      await openCard(page, name);
      await page.click('text=Удалить программу');
      await page.seeText('Сначала завершите активную или приостановленную программу.');
      await page.see('.program-detail-delete-buttons .danger[disabled]');
      await look();
      await page.click('.program-detail-delete-buttons button', { nth: 0 });
      await page.gone('.program-detail-delete-dialog');
      await page.click('text=Завершить программу');
      await page.click('text=Да, завершить');
      await seeOwnState(page, 'Завершена');
    });

    await step('«Удалить программу» → «Удалить»: it is gone from «Мои», also after the app is opened again', async () => {
      await page.click('text=Удалить программу');
      await page.seeText(`«${name}» исчезнет из «Моих программ». История выполненных тренировок сохранится.`);
      await page.click('.program-detail-delete-buttons .danger');
      await page.see('.my-programs-switcher');
      for (const again of [false, true]) {
        if (again) await page.reload();
        await myPrograms(page, 'Мои');
        await page.see(card(kept));
        await page.gone(card(name));
        same(await cards(page), [kept], 'the programs in «Мои»');
      }
      await look();
      same((await server.rows('select name, status from programs where owner_id = $1 order by name', [me])).map((row) => [row.name, row.status]), [[name, 'archived'], [kept, 'active']], 'the programs in the database');
    });

    await step('the workout that was done is still in its day with its result', async () => {
      await seeDots(page, [today]);
      await page.see('.workout-done');
      for (const text of ['Выполнена', 'Ноги']) await page.seeText(text);
      same(await done(), history, 'the finished workout');
      await page.click('text=Посмотреть результат');
      await page.seeText('Вы сделали это!');
      for (const text of ['Ноги', '400 кг', SQUAT, '50 кг × 8']) await page.seeText(text);
      await look();
    });
  }),

  // Г7 (home.mjs) skips a workout in «График» and takes it back, while another one goes on.
  journey('П11', 'менять расписание на вкладке «График»: сделать сегодня, перетащить, перенести, пропустить, отметить выполненной', async ({ page, step, look, open, server, person }) => {
    const name = 'Три дня';
    const day = daysFromToday;
    let me;
    const check = async (what, ...items) => {
      // The list on the screen first: the date and the name of every row to be done.
      const wanted = items.filter(([, , status = 'scheduled']) => status === 'scheduled').sort((a, b) => a[1] - b[1]).map(([workout, date]) => `${date.getDate()} ${workout}`);
      let shown;
      try {
        await page.until(async () => {
          shown = await page.evaluate(`window.__smoke.find('.owned-schedule-row.status-scheduled').map((el) => el.querySelector('.owned-schedule-row-date strong').innerText.trim() + ' ' + el.querySelector('.owned-schedule-row-copy > strong').innerText.trim())`);
          return JSON.stringify(shown) === JSON.stringify(wanted);
        }, 'the list');
      } catch { throw new Error(`the list ${what}: wanted ${wanted.join(', ')}; got ${shown?.join(', ')}`); }
      same((await planOf(server, me, name)).sort(), planned(...items).sort(), `the calendar ${what}`);
    };
    const openRow = async (workout) => { await page.click('.owned-schedule-row-head', { nth: await page.evaluate(`window.__smoke.find('.owned-schedule-row-head').findIndex((el) => el.innerText.includes(${JSON.stringify(workout)}))`) }); await page.see('.owned-schedule-row-body'); };
    const schedule = async () => { await myPrograms(page, 'Активные'); await openCard(page, name); await page.click('#owned-schedule-tab'); };

    await step('a program of three workouts, every other day from today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, name, [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }, { name: 'Спина', exercise: DEADLIFT, reps: 12 }]);
      await schedule();
      await page.seeText(`Осталось 3, последняя ${shortDay(day(4))}.`);
      await check('at the start', ['Ноги', day(0)], ['Грудь', day(2)], ['Спина', day(4)]);
    });

    await step('«Сделать сегодня»: the last one comes to today, the others shift; «Вернуть» takes it back', async () => {
      await openRow('Спина');
      await page.click('button=Сделать сегодня');
      await page.seeText(`Сегодня «Спина». «Ноги» теперь ${shortDay(day(2))}`);
      await check('after «Сделать сегодня»', ['Спина', day(0)], ['Ноги', day(2)], ['Грудь', day(4)]);
      await look();
      await page.click('text=Вернуть');
      await page.seeText('Вернули как было');
      await check('after «Вернуть»', ['Ноги', day(0)], ['Грудь', day(2)], ['Спина', day(4)]);
    });

    await step('a finger carries «Спина» by the dots to the top: the dates stay, the workouts move', async () => {
      await dragRow(page, 2, 0);
      await page.seeText('«Спина» теперь сегодня');
      await check('after the drag', ['Спина', day(0)], ['Ноги', day(2)], ['Грудь', day(4)]);
      await look();
    });

    await step('«Главная» offers «Спина» today, also after the app is opened again', async () => {
      await page.reload();
      await seeDots(page, [day(0), day(2), day(4)]);
      await page.seeText('Спина');
      await page.see('.workout-btn');
    });

    await step('«Перенести на другую дату»: «Ноги» a day later, «Грудь» after it by the rhythm', async () => {
      await schedule();
      await openRow('Ноги');
      await page.click('text=Перенести на другую дату');
      await page.pick('.owned-schedule-confirm input[type=date]', iso(day(3)));
      await look();
      // #292: the date alone moves nothing, the app asks what goes with it.
      await page.click('text=Продолжить');
      await page.seeText('Что подвинуть на');
      await page.click('text=Эту и все оставшиеся');
      await page.seeText('Перенесли с');
      await check('after the move', ['Спина', day(0)], ['Ноги', day(3)], ['Грудь', day(5)]);
    });

    await step('«Пропустить»: «Ноги» go to the folded ones, «Грудь» takes their day', async () => {
      // The server puts a skipped workout on the nearest day of the plan, not on its own (reported).
      if (!await page.count('.owned-schedule-row-body')) await openRow('Ноги');
      await page.click('.owned-schedule-action.danger');
      await page.seeText('Пропустить «Ноги»?');
      await page.click('.workout-order-submit');
      await page.seeText('«Ноги» пропущена');
      await check('after the skip', ['Спина', day(0)], ['Ноги', day(0), 'skipped'], ['Грудь', day(3)]);
      await page.click('text=Выполненные и пропущенные: 1');
      await page.see('.owned-schedule-row.status-skipped');
      await page.seeText('Пропущена');
      await look();
    });

    await step('«Отметить выполненной»: the workout of today opens as a finished one', async () => {
      await openRow('Спина');
      await page.click('button=Отметить выполненной');
      await page.seeText('Отметить выполненной?');
      await page.click('.program-detail-delete-buttons button', { nth: 1 });
      await page.seeText('Вы сделали это!');
      await look();
      await page.click('.completed-reference-done');
      same((await planOf(server, me, name)).sort(), planned(['Спина', day(0), 'completed'], ['Ноги', day(0), 'skipped'], ['Грудь', day(3)]).sort(), 'the calendar with a workout done');
    });

    await step('«Главная» and «График» agree, also after the app is opened again', async () => {
      await page.reload();
      await seeDots(page, [day(0), day(3)]);
      await page.see('.workout-done');
      await page.seeText('Спина');
      await schedule();
      await page.seeText(`Осталось 1, последняя ${shortDay(day(3))}.`);
      await page.click('text=Выполненные и пропущенные: 2');
      await openRow('Спина');
      await page.click('text=Посмотреть / изменить веса');
      await page.seeText('Вы сделали это!');
    });
  }),

  journey('П13', 'уйти из конструктора на середине и вернуться к недоделанной программе', async ({ page, step, look, open, server, person }) => {
    const program = { name: 'Недоделанная сила', description: 'Допишу вечером.' };
    let me;
    const cover = () => page.until(() => page.evaluate(`(() => { const img = document.querySelector('.program-cover.has-image img'); return img?.complete && img.naturalWidth ? img.naturalWidth + 'x' + img.naturalHeight : ''; })()`), 'the cover to be shown');
    let picture;

    await step('step 1 with a photo, a tag and a place, then the first workout is begun', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await page.click(tab('Тренировки'));
      await page.click('.training-create-compact');
      await page.fill('.program-auto-textarea', program.name);
      await page.fill('.program-description-textarea', program.description);
      await page.attach('.program-cover-picker-input', path.join(root, 'public/assets/program-fullbody-example.webp'));
      await page.click('text=Применить кадр');
      picture = await cover();
      await page.click('text=Силовой');
      await page.choose('select', 'Дом', { nth: 0 });
      await page.choose('select', 'Средний', { nth: 2 });
      await page.click('.create-program-next');
      await page.click('.cycle-add-workout');
      await page.fill('.cycle-workout-name-input', 'Ноги дома');
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await tickExercise(page, SQUAT);
      await page.click('.create-program-next');
      await page.fill('input[type=number]', '15');
    });

    await step('the app is closed in the middle: «Создать» asks «Продолжить создание программы?»', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.click(tab('Тренировки'));
      await page.click('.training-create-compact');
      await page.seeText('Продолжить создание программы?');
      await look();
      // «Отмена» leaves the draft where it is.
      await page.click('text=Отмена');
      await page.gone('.program-draft-choice-dialog');
      await page.click('.training-create-compact');
      await page.click('text=Продолжить создание');
    });

    await step('the workout, its exercise and the repetitions are as they were left', async () => {
      await page.see('.cycle-workout-name-input');
      same(await values(page, '.cycle-workout-name-input'), ['Ноги дома'], 'the name of the workout');
      await page.seeText(SQUAT);
      same(await values(page, 'input[type=number]'), ['15'], 'the repetitions');
      await look();
    });

    await step('the way out with «Назад» and back in: the name, the text, the photo, the tag and the lists are there', async () => {
      await page.click('text=Назад к циклу');
      await page.click('text=Назад к описанию программы');
      await page.click('text=Назад к тренировкам');
      await page.click('.training-create-compact');
      await page.click('text=Продолжить создание');
      await page.see('.program-auto-textarea');
      same(await values(page, '.program-auto-textarea'), [program.name, program.description], 'the name and the text');
      same(await cover(), picture, 'the size of the photo');
      await page.see('.program-category-list .active');
      same((await values(page, 'select')).slice(0, 3), ['Дом', '', 'Средний'], 'the lists');
      await look();
    });

    await step('the program is finished and saved with everything', async () => {
      await page.click('.create-program-next');
      await page.click('.create-program-next');
      await page.click('text=Сохранить и начать позже');
      await myPrograms(page, 'Мои');
      await seeState(page, program.name, 'Не начата');
      await page.until(() => page.evaluate(`Boolean(document.querySelector('.catalog-program-cover-image img')?.naturalWidth)`), 'the cover in the list');
      const [saved] = await server.rows(`select p.name, p.description, p.categories, p.training_place as place, p.level, (p.cover_path is not null) as cover, w.name as workout, e.exercise_name_snapshot as exercise, s.reps
        from programs p join program_weeks pw on pw.program_id = p.id join program_workouts w on w.week_id = pw.id join program_workout_exercises e on e.workout_id = w.id join program_exercise_sets s on s.workout_exercise_id = e.id where p.owner_id = $1`, [me]);
      same(saved, { ...program, categories: ['Силовой'], place: 'Дом', level: 'Средний', cover: true, workout: 'Ноги дома', exercise: SQUAT, reps: 15 }, 'the saved program');
    });

    await step('the draft is over: «Создать» opens an empty form without a question', async () => {
      await page.reload();
      await page.click(tab('Тренировки'));
      await page.click('.training-create-compact');
      await page.see('.program-auto-textarea');
      same(await values(page, '.program-auto-textarea'), ['', ''], 'the form of a new program');
      expect(await page.count('.program-cover.has-image') === 0, 'the photo of the saved program is in the new form');
    });

    await step('«Начать заново» throws a draft away', async () => {
      await page.fill('.program-auto-textarea', 'Передумаю');
      await page.click('text=Назад к тренировкам');
      await page.click('.training-create-compact');
      await page.click('text=Начать заново');
      await page.see('.program-auto-textarea');
      same(await values(page, '.program-auto-textarea'), ['', ''], 'the form after «Начать заново»');
    });
  }),

  journey('П14', 'изменить свою идущую программу: новое название, подходы, упражнение и отдых видны в ней и в будущих тренировках', async ({ page, step, look, open, server, person }) => {
    const before = 'Старое название';
    const after = 'Новое название';
    let me;
    // What the workouts of the calendar will really ask for: the exercises with their repetitions.
    const sets = async () => (await server.rows(`select sw.workout_name as workout, sw.status, e.exercise_name_snapshot as exercise, (select array_agg(s.planned_reps order by s.set_number) from scheduled_sets s where s.scheduled_workout_exercise_id = e.id) as reps
      from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id join scheduled_workout_exercises e on e.scheduled_workout_id = sw.id where up.user_id = $1 order by sw.sequence_number, e.position`, [me]))
      .map((row) => [row.workout, row.status, row.exercise, row.reps]);

    await step('a program of two workouts, the first is done today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await createProgram(page, before, [{ name: 'Ноги', exercise: SQUAT, reps: 8 }, { name: 'Грудь', exercise: BENCH, reps: 10 }]);
      await openCard(page, before);
      await page.click('#owned-schedule-tab');
      await page.click('.owned-schedule-row-head');
      await page.click('button=Отметить выполненной');
      await page.click('.program-detail-delete-buttons button', { nth: 1 });
      await page.seeText('Вы сделали это!');
      await page.click('.completed-reference-done');
    });

    await step('«Редактировать программу»: what was entered is in the form; a new name', async () => {
      await myPrograms(page, 'Активные');
      await openCard(page, before);
      await page.click('text=Редактировать программу');
      await page.see('.program-auto-textarea');
      same(await values(page, '.program-auto-textarea'), [before, ''], 'the name and the text');
      await page.fill('.program-auto-textarea', after);
      await page.fill('.program-description-textarea', 'Стало тяжелее.');
      await page.click('.create-program-next');
    });

    await step('both workouts: other repetitions, one more set, one more exercise', async () => {
      await page.click('text=Открыть Ноги');
      await page.fill('input[type=number]', '5');
      await page.click('.create-program-next');
      await page.click('text=Открыть Грудь');
      same(await values(page, 'input[type=number]'), ['10'], 'the repetitions as they were');
      await page.fill('input[type=number]', '12');
      await page.click('.program-workout-add-set');
      await page.fill('input[type=number]', '9', { nth: 1 });
      await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
      await tickExercise(page, DEADLIFT);
      await page.click('.create-program-next');
      await page.seeText('2 упражнения');
      await page.fill('input[type=number]', '15', { nth: 2 });
      await look();
      await page.click('.create-program-next');
      await page.click('.create-program-next');
    });

    await step('one more day of rest after «Ноги»; the number of cycles of a going program is closed', async () => {
      await page.seeText('Ритм и повторение цикла');
      await page.seeText('Количество циклов зафиксировано');
      await page.click('.program-schedule-stepper button', { nth: 1 });
      await look();
      await page.click('text=Сохранить изменения');
    });

    await step('the program shows the changes', async () => {
      await page.see(card(after));
      expect(await page.count(card(before)) === 0, 'the old name is still in the list');
      await openCard(page, after);
      await page.seeText('Стало тяжелее.');
      await page.click('#owned-workouts-tab');
      await page.click('.catalog-workout-head', { nth: 1 });
      for (const text of [BENCH, '2 подхода по 9–12 раз', DEADLIFT, '1 подход по 15 раз']) await page.seeText(text);
      await look();
      await page.click('text=Назад');
    });

    await step('the workout ahead has them too, on its new day; the one that was done stays as it was', async () => {
      same(await planOf(server, me, after), planned(['Ноги', new Date(), 'completed'], ['Грудь', daysFromToday(3)]), 'the calendar');
      same(await sets(), [['Ноги', 'completed', SQUAT, [8]], ['Грудь', 'scheduled', BENCH, [12, 9]], ['Грудь', 'scheduled', DEADLIFT, [15]]], 'the sets of the calendar');
      await page.reload();
      await seeDots(page, [new Date(), daysFromToday(3)]);
      await page.see('.workout-done');
      await chooseDay(page, daysFromToday(3));
      await page.click('.summary-col.workout.ahead .workout-btn');
      // Today has two workouts now: the page in view is the one still to be done.
      await page.click('.workout-carousel-slide:not([aria-hidden]) .workout-btn');
      for (const text of [BENCH, '1 · 12 повт.', '2 · 9 повт.', DEADLIFT, '1 · 15 повт.']) await page.seeText(text);
    });
  }),
];
