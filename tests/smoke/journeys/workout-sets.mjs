// The paths of the section «Тренировка» (Т) of docs/user-journeys.md that happen inside a workout:
// its sets, the rest, a superset, the unit of the weight, and the list of its exercises.
import { tab, journey, expect, same, iso, daysFromToday, MONTHS, dayLabel, register, tickExercise, chooseDay, finishWorkout } from './common.mjs';
import { EXERCISE_PREDECESSORS } from '../../../src/lib/exercisePredecessors.js';

const SQUAT = 'Приседания';
const DEADLIFT = 'Румынская тяга';
const BENCH = 'Жим лёжа на горизонтальной скамье';
const INCLINE = 'Жим лёжа на наклонной скамье';
const CHECKED = '[aria-label="Снять отметку"]';

const fullDate = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;

/** Тренировки → Создать: workouts of any exercises, `{ name, exercises: [[name, [reps of every set]]] }`; the cycle may repeat; it starts today. */
async function buildProgram(page, name, workouts, { cycles = 1, superset = false } = {}) {
  await page.click(tab('Тренировки'));
  await page.click('.training-create-compact');
  await page.fill('.program-auto-textarea', name);
  await page.click('.create-program-next');
  for (const workout of workouts) {
    await page.click('.cycle-add-workout');
    await page.fill('.cycle-workout-name-input', workout.name);
    await page.click(superset ? '.program-workout-add-superset' : '.program-workout-add-exercise:not(.program-workout-add-superset)');
    for (const [exercise] of workout.exercises) await tickExercise(page, exercise);
    await page.click('.create-program-next');
    if (superset) {
      await page.see('select[aria-label="Отдых после круга"]');
      await page.choose('select[aria-label="Отдых после круга"]', '1 мин');
      for (const [exercise, reps] of workout.exercises) for (const [round, value] of reps.entries()) await page.fill(`input[aria-label="${exercise}: повторения, круг ${round + 1}"]`, String(value));
      await page.click('.create-program-next');
    } else {
      let field = 0;
      await page.see('.program-workout-add-set');
      for (const [index, [, reps]] of workout.exercises.entries()) for (const [set, value] of reps.entries()) {
        if (set) await page.click('.program-workout-add-set', { nth: index });
        await page.fill('input[type=number]', String(value), { nth: field });
        field += 1;
      }
    }
    await page.click('.create-program-next');
    await page.see(`.program-workout-open[aria-label="Открыть ${workout.name}"]`);
  }
  await page.click('.create-program-next');
  await page.seeText('Ритм и повторение цикла');
  for (let cycle = 1; cycle < cycles; cycle += 1) await page.click('.cycle-repeat-stepper button', { nth: 1 });
  await page.pick('input[type=date]', iso(new Date()));
  await page.click('.create-program-next');
  await page.see('.program-list-card-open');
}

/** The workout goes. The stand draws a just started one twice (React's strict mode): a finger waits for the last time. */
async function going(page) {
  let calm = 0;
  await page.until(async () => { calm = (await page.count('.workout-pause-button')) ? calm + 1 : 0; return calm >= 4; }, 'the workout to go');
  await page.check();
}

/** Главная → «Начать» → «К тренировке» → «Начать»: the workout of today goes. */
async function startToday(page) {
  await page.click(tab('Главная'));
  await page.click('.workout-btn');
  await page.click('text=К тренировке');
  await page.click('text=Начать');
  await going(page);
}

/** The next workout of the program, taken today: its day → its button; it moves to today, the last of `today` workouts there. Ends on its plan. */
async function openNextWorkout(page, server, me, today = 2) {
  const [next] = await server.rows(`select sw.scheduled_date::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
    where up.user_id = $1 and sw.status = 'scheduled' order by sw.sequence_number limit 1`, [me]);
  await chooseDay(page, new Date(`${next.day}T12:00:00`));
  await page.click('.summary-col.workout.ahead .workout-btn');
  // Today has several workouts now: the card turns its pages by itself, the dot brings the one to do.
  await page.click(`text=Тренировка ${today} из ${today}`);
  await page.click('.workout-carousel-slide:not([aria-hidden]) .summary-col.workout:not(.workout-done) .workout-btn', { timeout: 15000 });
  await page.see('text=К тренировке');
}

/** The app is closed and opened again in the middle of a workout: the card on «Главная» leads back to it. */
async function reopen(page, by = 'text=Продолжить') {
  await page.reload();
  await page.see('.app-bottom-nav');
  await page.seeText('Активная тренировка');
  await page.click(by);
  await going(page);
}

async function finish(page) {
  await finishWorkout(page);
  await page.seeText('Вы сделали это!');
}

/** Every exercise card as a person reads it: the name, the captions over the fields, the sets «label weight×amount ✓». */
// An empty field is read with its grey value in brackets (#362): «2 ×(6)» has nothing typed, 6 stands in grey.
const cards = (page) => page.evaluate(`[...document.querySelectorAll('.workout-exercise-card')].map((card) => ({
  name: card.querySelector('.exercise-card-name')?.innerText.trim(),
  head: [...card.querySelectorAll('.exercise-set-head span')].filter((span) => !span.children.length).map((span) => span.innerText.trim()).filter(Boolean),
  sets: [...card.querySelectorAll('[data-set-id]')].map((row) => row.firstElementChild.innerText.trim() + ' ' + [...row.querySelectorAll('input')].map((field) => field.value.replace(',', '.') || (field.placeholder && field.placeholder !== '—' ? '(' + field.placeholder + ')' : '')).join('×') + (row.classList.contains('done') ? ' ✓' : '')) }))`);
const names = async (page) => (await cards(page)).map((card) => card.name);
const until = async (page, read, wanted, what) => {
  let now;
  try { await page.until(async () => { now = await read(); return JSON.stringify(now) === JSON.stringify(wanted); }, what); }
  catch (error) { throw now === undefined ? error : new Error(`${what}: wanted ${JSON.stringify(wanted)}, got ${JSON.stringify(now)}`); }
};
/** A field, a button of one exercise card: the n-th on the card with this exercise. */
const inCard = async (page, exercise, selector, nth = 0) => {
  const index = await page.evaluate(`(() => { const card = [...document.querySelectorAll('.workout-exercise-card')].find((item) => item.querySelector('.exercise-card-name')?.innerText.trim() === ${JSON.stringify(exercise)});
    return window.__smoke.find(${JSON.stringify(selector)}).indexOf([...(card?.querySelectorAll(${JSON.stringify(selector)}) ?? [])][${nth}]); })()`);
  expect(index >= 0, `the card «${exercise}» has no «${selector}» number ${nth + 1}`);
  return { nth: index };
};
const openMenu = async (page, exercise) => {
  await page.click('.exercise-card-more', await inCard(page, exercise, '.exercise-card-more'));
  await page.see('.exercise-actions-popup');
};

/** The finger takes one thing and puts it on another; `hold`: how long it rests before it moves. */
async function drag(page, selector, from, to, { hold = 0, over = selector } = {}) {
  const { x, y } = await page.locate(selector, from);
  const target = await page.evaluate(`(() => { const box = window.__smoke.find(${JSON.stringify(over)})[${to}].getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
  expect(target.y > 0 && target.y < 667, `the place to drag to is off the screen: ${Math.round(target.y)}`);
  const mouse = (type, at, extra) => page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', buttons: 1, clickCount: 1, ...extra });
  await mouse('mouseMoved', { x, y }, { button: 'none', buttons: 0, clickCount: 0 });
  await mouse('mousePressed', { x, y });
  await new Promise((resolve) => setTimeout(resolve, hold));
  for (const part of [0.25, 0.5, 0.75, 1]) {
    await mouse('mouseMoved', { x: x + (target.x - x) * part, y: y + (target.y - y) * part }, { clickCount: 0 });
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  await mouse('mouseReleased', target, { buttons: 0 });
  await page.check();
}

/** The next question of the phone itself («ОК» / «Отмена») gets this answer; returns how to read what it asked. */
function answerQuestion(page, accept) {
  let asked = null;
  page.connection.on(page.sessionId, (method, params) => {
    if (method !== 'Page.javascriptDialogOpening' || asked !== null) return;
    asked = params.message;
    page.send('Page.handleJavaScriptDialog', { accept });
  });
  return () => asked;
}

const SETS = `select e.exercise_name_snapshot as exercise, ps.set_number, ps.set_type, ps.weight::float8 as weight, ps.reps, ps.completed from performed_sets ps
  join workout_session_exercises e on e.id = ps.workout_session_exercise_id join workout_sessions ws on ws.id = e.workout_session_id where ws.user_id = $1 order by ws.started_at, e.position, ps.set_number`;

export const journeys = [
  journey(['Т3', 'Т6'], 'разовая тренировка без программы: штанга, гравитрон, вис, шаги и одна нога, затем итог', async ({ page, step, look, open, server, person }) => {
    const assisted = 'Отжимания на брусьях в гравитроне';
    const hang = 'Вис на перекладине';
    const lunges = 'Выпады в ходьбе';
    const oneLeg = 'Приседания на одной ноге на полу';
    const today = new Date();
    let me;
    // What each kind is entered by: the captions over the two fields, the weight, the amount.
    const kinds = [
      [SQUAT, ['кг', 'повт.'], '60', '8'],
      [assisted, ['помощь, кг', 'повт.'], '20', '8'],
      [hang, ['доп. кг', 'сек'], '', '45'],
      [lunges, ['доп. кг', 'шаги'], '10', '24'],
      [oneLeg, ['доп. кг', 'повт.'], '', '6'],
    ];

    await step('Т3: «Главная» → «Разовая тренировка»: an empty workout goes, without any program', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await page.seeText('Нет тренировки');
      await page.click('text=Разовая тренировка');
      await going(page);
      for (const text of ['Тренировка идёт', 'Разовая тренировка', 'Пока нет упражнений.']) await page.seeText(text);
    });

    await step('«Добавить упражнение» five times: each card has the fields of its kind and no question about a program', async () => {
      for (const [index, [name]] of kinds.entries()) {
        await page.click('text=Добавить упражнение');
        await tickExercise(page, name);
        await page.gone('.workout-modal-shell');
        await page.until(async () => (await names(page)).length === index + 1, `the card «${name}»`);
      }
      same((await cards(page)).map((card) => [card.name, card.head]), kinds.map(([name, head]) => [name, head]), 'the cards and the captions over their fields');
      await look();
    });

    await step('Т6: the weight, the help, the seconds, the steps and the repetitions, each ticked', async () => {
      for (const [index, [, , weight, amount]] of kinds.entries()) {
        if (weight) await page.fill('.exercise-set-row input', weight, { nth: index * 2 });
        await page.fill('.exercise-set-row input', amount, { nth: index * 2 + 1 });
        await page.click('.exercise-set-check', { nth: index });
        await page.see('.rest-countdown-stop');
      }
      await until(page, async () => (await server.rows(SETS, [me])).map((row) => [row.exercise, row.weight, row.reps, row.completed]),
        kinds.map(([name, , weight, amount]) => [name, weight ? Number(weight) : null, Number(amount), true]), 'the recorded sets');
    });

    await step('«Назад» → «Выйти без паузы», the app is opened again: «Главная» leads back to the same sets', async () => {
      await page.click('text=Назад');
      await page.seeText('Выйти из тренировки?');
      await page.click('text=Выйти без паузы');
      await page.see('.app-bottom-nav');
      await page.reload();
      await page.click('text=Продолжить разовую тренировку');
      await going(page);
      await until(page, async () => (await cards(page)).map((card) => [card.name, card.sets]), kinds.map(([name, , weight, amount]) => [name, [`1 ${weight}×${amount} ✓`]]), 'the sets after the app is opened again');
    });

    await step('«Завершить»: the result names every exercise', async () => {
      await finish(page);
      for (const text of ['Разовая тренировка', fullDate(today), ...kinds.map(([name]) => name), '60 кг × 8']) await page.seeText(text);
      // Every result in its own words, each the first of its kind; the tonnage is 60 × 8 + 10 × 24: the help
      // of the machine and the seconds give nothing (#317).
      const results = () => page.evaluate(`[...document.querySelectorAll('.completed-result-row')].map((row) => [Boolean(row.querySelector('.completed-result-trophy')), row.querySelector('.completed-result-best > span:last-child').innerText])`);
      await until(page, results, ['60 кг × 8', 'помощь 20 кг × 8', '45 сек', '10 кг × 24 шага', '6 повт.'].map((text) => [true, text]), 'the results and their cups');
      await page.seeText('720 кг');
      await look();
      await page.click('.completed-reference-done');
    });

    await step('«Главная»: today has a dot and «Выполнена», also after the app is opened again; «Результат» opens the result', async () => {
      const done = async () => {
        await page.see('.workout-done');
        for (const text of ['Выполнена', 'Разовая тренировка']) await page.seeText(text);
        await page.see(`.day.workout[aria-label^="${dayLabel(today)},"]`);
      };
      await done();
      await page.evaluate(`document.querySelector('.workout-done').scrollIntoView({ block: 'center' })`);
      await look();
      await page.reload();
      await done();
      await page.click('.workout-done .workout-btn');
      for (const text of ['Вы сделали это!', '60 кг × 8', oneLeg]) await page.seeText(text);
      same(await server.rows(`select ws.status, sw.status as day, (sw.user_program_id is null) as alone, (select count(*)::int from programs p where p.owner_id = $1) as programs
        from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1`, [me]),
      [{ status: 'completed', day: 'completed', alone: true, programs: 0 }], 'the one-off workout');
    });
  }),

  // The cards of the old base are told by their measurement contract. Nobody can add them any more, but a
  // program made in autumn still holds them, so its workouts are recorded, in the same row as any other (#206).
  journey('Т6', 'программа со старыми карточками: свой вес, помощь, время, шаги и вес одной гантели, всё сохраняется сразу', async ({ page, step, look, open, server, person }) => {
    // Name, the contract of the card, the captions, the names of the fields, what is typed, what the result says.
    const kinds = [
      ['Отжимания от пола (2025)', 'bodyweight_reps', 'bodyweight', 'bilateral', ['доп. кг', 'повт.'], ['Доп. вес, кг', 'Повторы'], ['', '15'], '15 повт.'],
      ['Подтягивания с помощью (2025)', 'assisted_reps', 'assistance', 'bilateral', ['помощь, кг', 'повт.'], ['Помощь, кг', 'Повторы'], ['25', '8'], 'помощь 25 кг × 8'],
      ['Боковая планка (2025)', 'duration', 'bodyweight', 'unilateral', ['доп. кг', 'сек'], ['Доп. вес, кг', 'Секунды'], ['', '45'], '45 сек'],
      ['Прогулка фермера (2025)', 'carry', 'dumbbell_each', 'bilateral', ['кг/шт.', 'шаги'], ['Вес, кг/шт.', 'Шаги'], ['24', '30'], '24 кг / снаряд × 30 шагов'],
      ['Тяга гантели одной рукой (2025)', 'weight_reps', 'dumbbell_each', 'unilateral', ['кг/шт.', 'повт.'], ['Вес, кг/шт.', 'Повторы'], ['12.5', '10'], '12.5 кг / снаряд × 10'],
    ];
    const base = [SQUAT, DEADLIFT, BENCH, INCLINE, 'Выпады в ходьбе'];
    const recorded = async () => (await server.rows(SETS, [me])).map((row) => [row.exercise, row.weight, row.reps, row.completed]);
    const typed = (done) => kinds.map(([name, , , , , , [weight, amount]]) => [name, weight ? Number(weight) : null, Number(amount), done]);
    const names = () => page.evaluate(`window.__smoke.find('.exercise-set-row input').map((field) => field.getAttribute('aria-label'))`);
    let me;

    await step('somebody whose program was made when the old base was in use', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Осенняя программа', [{ name: 'Круговая', exercises: base.map((name) => [name, [10]]) }]);
      // Time that has passed: the program was made of cards that are retired today.
      for (const [index, [name, measurement, load, laterality]] of kinds.entries()) {
        const [{ id }] = await server.rows(`insert into exercises(name, muscle_group, exercise_type, movement_type, measurement_type, load_mode, laterality, status)
          values ($1, 'Ноги', 'Силовое', 'Силовое', $2, $3, $4, 'retired') returning id`, [name, measurement, load, laterality]);
        await server.rows(`update program_workout_exercises e set exercise_id = $1, exercise_name_snapshot = $2 from program_workouts w join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id
          where e.workout_id = w.id and p.owner_id = $3 and e.exercise_name_snapshot = $4`, [id, name, me, base[index]]);
        await server.rows(`update scheduled_workout_exercises e set exercise_id = $1, exercise_name_snapshot = $2 from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
          where e.scheduled_workout_id = sw.id and up.user_id = $3 and e.exercise_name_snapshot = $4`, [id, name, me, base[index]]);
      }
      await page.reload();
      await page.see('.app-bottom-nav');
    });

    await step('the workout goes: every card has the two fields of its kind', async () => {
      await startToday(page);
      same((await cards(page)).map((card) => [card.name, card.head]), kinds.map(([name, , , , head]) => [name, head]), 'the cards and the captions over their fields');
      same(await names(), kinds.flatMap(([, , , , , fields]) => fields), 'the names of the fields');
      await look();
    });

    await step('the numbers are typed and saved at once, without ✓ and without a word about it', async () => {
      for (const [index, [, , , , , , numbers]] of kinds.entries()) {
        for (const [field, value] of numbers.entries()) if (value) await page.fill('.exercise-set-row input', value, { nth: index * 2 + field });
      }
      await until(page, recorded, typed(false), 'the sets typed and not ticked');
      await page.gone('.workout-footer-error');
      await reopen(page);
      await until(page, async () => (await cards(page)).map((card) => card.sets), kinds.map(([, , , , , , [weight, amount]]) => [`1 ${weight}×${amount}`]), 'the typed sets after the app is opened again');
    });

    await step('✓ in every card: the set is done and the rest begins; the app is opened again, they are as they were', async () => {
      for (const index of kinds.keys()) {
        await page.click('.exercise-set-check', { nth: index });
        await page.until(async () => (await page.count(`.exercise-set-check${CHECKED}`)) === index + 1, 'the set to be ticked');
        await page.see('.rest-countdown-stop');
      }
      await until(page, recorded, typed(true), 'the recorded sets');
      await reopen(page);
      await until(page, async () => (await cards(page)).map((card) => card.sets), kinds.map(([, , , , , , [weight, amount]]) => [`1 ${weight}×${amount} ✓`]), 'the sets after the app is opened again');
    });

    await step('«Завершить»: every result in its own words with a cup; the tonnage is 24 × 30 + 12.5 × 10; «Главная» shows the day done', async () => {
      await finish(page);
      for (const [name, , , , , , , result] of kinds) { await page.seeText(name); await page.seeText(result); }
      await page.seeText('845 кг');
      await until(page, () => page.count('.completed-result-trophy'), 5, 'the cups of the first results');
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });
  }),

  journey(['Т8', 'Т7'], 'отдохнуть по таймеру, а пока он идёт — добавить разминку и подход, удалить и переставить подходы', async ({ page, step, look, open, server, person }) => {
    let me;
    const left = () => page.evaluate(`(() => { const parts = document.querySelector('.rest-countdown strong')?.innerText.split(':').map(Number); return parts ? parts[0] * 60 + parts[1] : null; })()`);
    const between = async (from, to, what) => { const now = await left(); expect(now !== null && now >= from && now <= to, `${what}: ${now} s left, wanted ${from}–${to}`); };
    const squats = async () => (await cards(page)).find((card) => card.name === SQUAT)?.sets;
    const shorten = '.rest-countdown-actions button';

    await step('the workout of today goes', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Ноги', [{ name: 'Ноги', exercises: [[SQUAT, [8, 6]], [DEADLIFT, [12]]] }]);
      await startToday(page);
      // Nobody chose a rest yet: a minute and a half.
      await page.see('[aria-label="Запустить таймер отдыха, 01:30"]');
    });

    await step('Т8: the menu of the exercise → «Отдых после подхода» → «1 мин»', async () => {
      await openMenu(page, SQUAT);
      await page.seeText('Отдых после подхода');
      await page.click('text=1 мин');
      await page.see('.exercise-rest-settings button.active');
      same(await page.evaluate(`document.querySelector('.exercise-rest-settings button.active').innerText`), '1 мин', 'the chosen rest');
      await look();
      await page.click('.exercise-actions-heading button');
      await page.gone('.exercise-actions-popup');
      await page.see('[aria-label="Запустить таймер отдыха, 01:00"]');
    });

    await step('✓: the rest of a minute runs; «+30 сек» and «−30 сек» change it, but do not end it', async () => {
      await page.fill('input[aria-label="Вес, кг"]', '40');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.seeText(`Отдых · ${SQUAT}`);
      await between(50, 60, 'the rest of the squats');
      const before = await left();
      await page.until(async () => (await left()) < before, 'the rest to run');
      await page.click('text=+30 сек');
      await between(75, 90, 'after «+30 сек»');
      await page.click('text=−30 сек');
      await between(45, 60, 'after «−30 сек»');
      await page.click('text=−30 сек');
      await between(10, 30, 'after the second «−30 сек»');
      expect(await page.evaluate(`document.querySelector('${shorten}').disabled`), '«−30 сек» may end the rest');
      await look();
    });

    await step('Т7: while resting: «+ Подход» and «+ Разминка»; the warm-up stands on top as «Р1»', async () => {
      await page.click('text=+ Подход');
      await until(page, squats, ['1 40×8 ✓', '2 ×(6)', '3 ×'], 'the squats with one more set');
      await page.click('text=+ Разминка');
      await until(page, squats, ['Р1 ×', '1 40×8 ✓', '2 ×(6)', '3 ×'], 'the squats with a warm-up');
      await page.fill('input[aria-label="Вес, кг"]', '20');
      await page.fill('input[aria-label="Повторы"]', '15');
      await page.fill('input[aria-label="Вес, кг"]', '50', { nth: 3 });
      await page.fill('input[aria-label="Повторы"]', '4', { nth: 3 });
      await until(page, squats, ['Р1 20×15', '1 40×8 ✓', '2 ×(6)', '3 50×4'], 'the typed sets');
    });

    await step('Т8: 15 seconds before the end a signal, at the end «Отдых закончен» and one more', async () => {
      await page.see('.rest-countdown.ending', { timeout: 32000 });
      await page.seeText('Отдых закончен', { timeout: 20000 });
      // The stand plays no sound and keeps what it was asked to play.
      same(await page.evaluate(`window.__restSignals.map((signal) => [signal.kind, signal.display])`), [['ending', '00:15'], ['finished', '00:00']], 'the signals of the rest');
      await look();
      await page.click('text=Закрыть таймер');
      await page.gone('.rest-countdown');
    });

    await step('Т7: the bin removes a set, a set held by its number moves to another place', async () => {
      await page.click('.exercise-set-delete', { nth: 2 });
      await until(page, squats, ['Р1 20×15', '1 40×8 ✓', '2 50×4'], 'the squats without the removed set');
      await drag(page, '.exercise-set-number', 2, 1, { hold: 400 });
      await until(page, squats, ['Р1 20×15', '1 50×4', '2 40×8 ✓'], 'the squats in the new order');
      await until(page, async () => (await server.rows(SETS, [me])).filter((row) => row.exercise === SQUAT).map((row) => [row.set_type, row.weight, row.reps, row.completed]),
        [['warmup', 20, 15, false], ['working', 50, 4, false], ['working', 40, 8, true]], 'the recorded sets in the new order');
      await look();
    });

    await step('the app is opened again: the sets stand as they were left, the rest of the squats is a minute, of the other exercise a minute and a half', async () => {
      await reopen(page);
      await until(page, squats, ['Р1 20×15', '1 50×4', '2 40×8 ✓'], 'the squats after the app is opened again');
      await page.click('.exercise-set-check', { nth: 1 });
      await page.see('.rest-countdown-stop');
      await between(50, 60, 'the rest of the squats after the app is opened again');
      await page.click('.exercise-set-check', { nth: 3 });
      await page.seeText(`Отдых · ${DEADLIFT}`);
      await between(80, 90, 'the rest of the other exercise');
      // The countdown outlives the app too.
      await reopen(page);
      await page.seeText(`Отдых · ${DEADLIFT}`);
      await between(65, 90, 'the rest after the app is opened again');
      await page.click('text=Остановить отдых');
      await page.gone('.rest-countdown');
    });

    await step('«Авто» off: ✓ starts no rest, the button starts it by hand', async () => {
      await page.click('.rest-timer-auto');
      await page.seeText('Ручной запуск');
      await page.click('.exercise-set-check', { nth: 0 });
      await page.until(async () => (await page.count(`.exercise-set-check${CHECKED}`)) === 4, 'the warm-up to be ticked');
      expect(await page.count('.rest-countdown') === 0, 'the rest began by itself with «Авто» off');
      await page.click('.rest-timer-start');
      await page.see('.rest-countdown-stop');
    });

    await step('«Завершить»: the warm-up is not in the tonnage', async () => {
      await finish(page);
      // 50 × 4 + 40 × 8; the warm-up 20 × 15 and the set without a weight add nothing.
      for (const text of ['520 кг', '50 кг × 4']) await page.seeText(text);
    });
  }),

  journey('Т9', 'выполнить суперсет по кругам, добавить круг: отдых только после последнего упражнения круга', async ({ page, step, look, open, server, person }) => {
    let me;
    const rounds = () => page.evaluate(`[...document.querySelectorAll('.superset-round')].map((round) => round.querySelector('h4').innerText + ': ' + [...round.querySelectorAll('[data-set-id]')]
      .map((row) => row.firstElementChild.innerText.trim() + ' ' + [...row.querySelectorAll('input')].map((field) => field.value || (field.placeholder && field.placeholder !== '—' ? '(' + field.placeholder + ')' : '')).join('×') + (row.classList.contains('done') ? ' ✓' : '')).join(', '))`);
    const enter = async (row, weight) => { await page.fill('input[aria-label="Вес, кг"]', weight, { nth: row }); await page.click('.exercise-set-check', { nth: row }); };

    await step('the workout of today is a superset of two presses: one card by rounds', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Грудь', [{ name: 'Грудь', exercises: [[BENCH, [10, 10, 8]], [INCLINE, [12, 12, 10]]] }], { superset: true });
      await startToday(page);
      for (const text of ['Суперсет · 3 круга', 'отдых после круга 1 мин', BENCH, INCLINE]) await page.seeText(text);
      expect(await page.count('.workout-exercise-card') === 1, 'the superset is not one card');
      same(await rounds(), ['Круг 1: A1 ×(10), A2 ×(12)', 'Круг 2: A1 ×(10), A2 ×(12)', 'Круг 3: A1 ×(8), A2 ×(10)'], 'the rounds');
      await look();
    });

    await step('the first exercise of the round: no rest; the last one: the rest of the superset begins', async () => {
      await enter(0, '50');
      await page.until(async () => (await rounds())[0] === 'Круг 1: A1 50×10 ✓, A2 ×(12)', 'the first set to be ticked');
      // The server has it, so the tap is over: a rest would be there by now.
      await until(page, async () => (await server.rows(SETS, [me])).filter((row) => row.completed).map((row) => [row.exercise, row.set_number, row.weight]), [[BENCH, 1, 50]], 'the first recorded set');
      expect(await page.count('.rest-countdown') === 0, 'the rest began in the middle of the round');
      await enter(1, '40');
      await page.see('.rest-countdown-stop');
      await page.seeText('Отдых · Суперсет');
      const left = await page.evaluate(`document.querySelector('.rest-countdown strong').innerText`);
      expect(/^(01:00|00:5\d)$/.test(left), `the rest after the round is not a minute: ${left}`);
      await look();
      await page.click('.rest-countdown-stop');
    });

    await step('the second round; «+ Круг» adds a fourth one', async () => {
      await enter(2, '50');
      await enter(3, '42,5');
      await page.see('.rest-countdown-stop');
      await page.click('.rest-countdown-stop');
      await page.click('text=+ Круг');
      await page.seeText('Суперсет · 4 круга');
      await until(page, async () => (await rounds()).at(-1), 'Круг 4: A1 ×, A2 ×', 'the added round');
    });

    await step('the app is opened again: four rounds, two of them done', async () => {
      await reopen(page);
      await page.seeText('Суперсет · 4 круга');
      await until(page, async () => (await rounds()).map((round) => round.replaceAll(',', '.')), ['Круг 1: A1 50×10 ✓. A2 40×12 ✓', 'Круг 2: A1 50×10 ✓. A2 42.5×12 ✓', 'Круг 3: A1 ×(8). A2 ×(10)', 'Круг 4: A1 ×. A2 ×'], 'the rounds after the app is opened again');
    });

    await step('«Завершить»: both exercises of the superset are in the result', async () => {
      await finish(page);
      // 50 × 10 × 2 + 40 × 12 + 42,5 × 12.
      for (const text of ['Суперсет A1', 'Суперсет A2', BENCH, INCLINE, '50 кг × 10', '42.5 кг × 12', '1 990 кг']) await page.seeText(text);
      await look();
      same((await server.rows(SETS, [me])).map((row) => [row.exercise, row.weight, row.reps, row.completed]), [
        [BENCH, 50, 10, true], [BENCH, 50, 10, true], [BENCH, null, null, false], [BENCH, null, null, false],
        [INCLINE, 40, 12, true], [INCLINE, 42.5, 12, true], [INCLINE, null, null, false], [INCLINE, null, null, false]], 'the recorded sets');
    });
  }),

  journey('Т10', 'сменить единицы веса упражнения на фунты и обратно, с пересчётом прошлых тренировок и без', async ({ page, step, look, open, server, person }) => {
    let me;
    const units = () => page.evaluate(`window.__smoke.find('.exercise-set-row input:first-of-type').map((field) => field.getAttribute('aria-label') + ': ' + (field.value.replace(',', '.') || '(' + field.placeholder.replace(',', '.') + ')'))`);
    const weights = async () => (await server.rows(SETS, [me])).map((row) => row.weight);
    const switchTo = async (unit) => {
      await openMenu(page, SQUAT);
      await page.seeText('Единица измерения веса');
      await page.click(`button=${unit}`);
      await page.seeText('Пересчитать прошлые тренировки?');
    };

    await step('a workout with 40 kg in the first set', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Присед', [{ name: 'Присед', exercises: [[SQUAT, [8, 8]]] }], { cycles: 2 });
      await startToday(page);
      await page.fill('input[aria-label="Вес, кг"]', '40');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      await page.click('.rest-countdown-stop');
    });

    await step('the menu → lbs → «Отмена»: still kilograms; → «Да, пересчитать в lbs»: the same weight in pounds', async () => {
      await switchTo('lbs');
      await look();
      await page.click('.weight-unit-question .cancel');
      await page.click('.exercise-actions-heading button');
      same(await units(), ['Вес, кг: 40', 'Вес, кг: (—)'], 'the fields after «Отмена»');
      await switchTo('lbs');
      await page.click('text=Да, пересчитать в lbs');
      await page.click('.exercise-actions-heading button');
      await until(page, units, ['Вес, lbs: 88.18', 'Вес, lbs: (—)'], 'the fields in pounds');
      same((await cards(page))[0].head, ['lbs', 'повт.'], 'the captions');
    });

    await step('100 lbs are typed and recorded; the app is opened again: still pounds', async () => {
      await page.fill('input[aria-label="Вес, lbs"]', '100', { nth: 1 });
      await page.click('.exercise-set-check', { nth: 1 });
      await until(page, weights, [40, 45.36], 'the recorded weights in kilograms');
      await reopen(page);
      await until(page, units, ['Вес, lbs: 88.18', 'Вес, lbs: 100'], 'the fields after the app is opened again');
      await finish(page);
      await page.click('.completed-reference-done');
    });

    await step('the next workout opens in pounds, last time’s weights and «История» too', async () => {
      await openNextWorkout(page, server, me);
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await going(page);
      await until(page, units, ['Вес, lbs: (88.18)', 'Вес, lbs: (100)'], 'the grey weights of the last time');
      await page.click('.exercise-card-history');
      for (const text of ['Лучший подход 100 lbs × 8', '88.18 × 8', '100 × 8']) await page.seeText(text);
      await look();
      await page.click('text=×');
      await page.gone('.workout-modal-shell');
    });

    await step('back to kg with «Нет, оставить как есть»: new sets in kilograms, the past ones keep their «lbs»', async () => {
      await switchTo('кг');
      await page.click('text=Нет, оставить как есть');
      await page.click('.exercise-actions-heading button');
      await until(page, units, ['Вес, кг: (88.18 lbs)', 'Вес, кг: (100 lbs)'], 'the fields in kilograms beside past pounds');
      await page.click('.exercise-card-history');
      await page.seeText('Лучший подход 100 lbs × 8');
      await look();
      await page.click('text=×');
      await page.gone('.workout-modal-shell');
      await page.fill('input[aria-label="Вес, кг"]', '47,5');
      await page.click('.exercise-set-check');
      await until(page, weights, [40, 45.36, 47.5, null], 'the recorded weights: nothing past is rewritten');
      // Today has two workouts now, their cards take turns: the button above them stands still.
      await reopen(page, 'text=Текущая тренировка');
      await until(page, units, ['Вес, кг: 47.5', 'Вес, кг: (100 lbs)'], 'the fields after the app is opened again');
    });
  }),

  journey(['Т13', 'Т12', 'Т11', 'Т30', 'Т14'], 'переделать список упражнений: порядок, добавить, заменить, вернуть, убрать — в этой тренировке и во всей программе', async ({ page, step, look, open, server, person }) => {
    const lunges = 'Выпады в ходьбе';
    const oneLeg = 'Приседания на одной ноге на полу';
    let me;
    let later;
    const planned = async () => (await server.rows(`select e.exercise_name_snapshot as name from scheduled_workout_exercises e where e.scheduled_workout_id = $1 order by e.position`, [later])).map((row) => row.name);
    const program = async () => (await server.rows(`select e.exercise_name_snapshot as name from program_workout_exercises e join program_workouts w on w.id = e.workout_id join program_weeks pw on pw.id = w.week_id
      join programs p on p.id = pw.program_id where p.owner_id = $1 order by e.position`, [me])).map((row) => row.name);
    const session = async () => (await server.rows(`select x.name from workout_session_exercises e join exercises x on x.id = e.exercise_id join workout_sessions ws on ws.id = e.workout_session_id where ws.user_id = $1 and ws.status = 'active' order by e.position`, [me])).map((row) => row.name);
    const reorder = async (from, to, scope) => {
      await openMenu(page, SQUAT);
      await page.click('text=Переместить упражнение');
      await page.seeText('Перетащите за значок справа');
      await page.see('.exercise-reorder-screen footer button[disabled]');
      await drag(page, '.exercise-reorder-grip', from, to);
      await page.click('text=Подтвердить порядок');
      await page.seeText('Применить новый порядок упражнений');
      await look();
      await page.click(`text=${scope}`);
      await page.gone('.exercise-reorder-screen');
    };
    const add = async (name, scope) => {
      await page.click('text=Добавить упражнение');
      await tickExercise(page, name);
      await page.seeText('Куда добавить упражнение?');
      await look();
      await page.click(`text=${scope}`);
      await page.gone('.workout-modal-shell');
    };

    await step('a program whose workout comes twice; the first one goes', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Ноги дважды', [{ name: 'Ноги', exercises: [[SQUAT, [8]], [DEADLIFT, [10]], [lunges, [12]]] }], { cycles: 2 });
      later = (await server.rows(`select sw.id from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.sequence_number desc limit 1`, [me]))[0].id;
      await startToday(page);
      same(await names(page), [SQUAT, DEADLIFT, lunges], 'the exercises of the workout');
    });

    await step('Т13: a new order «Только в этой тренировке»: the next workout keeps its own', async () => {
      await reorder(0, 1, 'Только в этой тренировке');
      await until(page, () => names(page), [DEADLIFT, SQUAT, lunges], 'the new order on the screen');
      same(await planned(), [SQUAT, DEADLIFT, lunges], 'the next workout after a change of this one');
    });

    await step('Т13: a new order «Во всех таких же будущих тренировках программы»: the next workout and the program follow', async () => {
      await reorder(2, 0, 'Во всех таких же будущих тренировках программы');
      await until(page, () => names(page), [lunges, DEADLIFT, SQUAT], 'the new order on the screen');
      same(await planned(), [lunges, DEADLIFT, SQUAT], 'the next workout');
      same(await program(), [lunges, DEADLIFT, SQUAT], 'the program');
    });

    await step('Т12: one exercise «Только в эту тренировку», another «Во всю программу»', async () => {
      await add(BENCH, 'Только в эту тренировку');
      await until(page, () => names(page), [lunges, DEADLIFT, SQUAT, BENCH], 'the card of the added exercise');
      same(await planned(), [lunges, DEADLIFT, SQUAT], 'the next workout after an exercise of this one only');
      await add(INCLINE, 'Во всю программу');
      await until(page, () => names(page), [lunges, DEADLIFT, SQUAT, BENCH, INCLINE], 'the card of the second added exercise');
      same(await planned(), [lunges, DEADLIFT, SQUAT, INCLINE], 'the next workout');
      same(await program(), [lunges, DEADLIFT, SQUAT, INCLINE], 'the program');
    });

    // #202, #281: the sheet opens on the exercises of the same main muscle, the same movement first and the
    // classic one of them on top; search, filters and the whole base wait on «Все упражнения».
    // #178: the cards of the exercise's own movement are not offered, on either tab: the same pull with
    // dumbbells is «Снаряд» in its settings, not a replacement.
    const oneLegPull = 'Румынская тяга на одной ноге';
    const bosu = 'Румынская тяга на BOSU';
    // The cards by their keys: the pull of the program is the one with a barbell, and its name is that of six cards.
    const PULL = 'rebuild_legs_59', BOSU = 'rebuild_legs_63';
    const offered = () => page.evaluate(`window.__smoke.find('.replace-modal .exercise-library-row strong').map((name) => name.innerText.replace(/\\s+/g, ' ').trim())`);
    const replacedFrom = async () => (await server.rows(`select x.canonical_key as card from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id
      left join exercises x on x.id = (e.replaced_from->>'exercise_id')::uuid where ws.user_id = $1 and ws.status = 'active' order by e.position`, [me])).map((row) => row.card);
    const second = async () => (await server.rows(`select x.canonical_key as card from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id
      join exercises x on x.id = e.exercise_id where ws.user_id = $1 and ws.status = 'active' order by e.position`, [me]))[1].card;
    await step('Т11: «Заменить упражнение» offers the exercises of the same muscle, the same movement first', async () => {
      await openMenu(page, DEADLIFT);
      await page.click('text=Заменить упражнение');
      await page.see('.exercise-library-tabs');
      await page.see('.replace-modal input[type=search]');
      await page.gone('.replace-modal .exercise-library-filter-row');
      await page.gone('.replace-previous');
      const list = await page.until(async () => { const names = await offered(); return names.length ? names : null; }, 'the stand-ins');
      same(list[0], oneLegPull, 'the classic exercise of the same movement stands first');
      // What kind of movement every exercise of the base is, as the base itself says.
      const movement = new Map((await server.rows(`select distinct name, movement_filter_type as kind from exercises where owner_id is null and status <> 'retired' and canonical_key like 'rebuild_%'`)).map((item) => [item.name, item.kind]));
      const pulls = list.filter((name) => movement.get(name) === 'Тяга');
      same(list.slice(0, pulls.length), pulls, 'the same movement before any other');
      same([...pulls].sort(), [bosu, oneLegPull].sort(), 'the other pulls of the same muscle');
      expect(list.length > pulls.length, 'other movements of the same muscle follow');
      expect(new Set(list).size === list.length, `an exercise is offered twice: ${list}`);
      expect(!list.includes(DEADLIFT), 'the exercise itself is offered, with another implement');
      expect(!list.includes(BENCH) && !list.includes(SQUAT), 'an exercise of another muscle is offered');
      await look();
      // #361: a name typed right here finds a stand-in, and an exercise of another muscle from the whole base.
      await page.fill('.replace-modal input[type=search]', bosu);
      await page.until(async () => { const names = await offered(); return names[0] === bosu && names.length < list.length; }, 'the stand-in found by its name');
      expect(!(await offered()).includes(DEADLIFT), 'the search offers the exercise itself');
      await page.click('.replace-modal .exercise-library-search button');
      await page.fill('.replace-modal input[type=search]', BENCH);
      await page.seeText('Другие упражнения');
      await page.until(async () => (await offered()).includes(BENCH), 'an exercise of another muscle, found in the whole base');
      await page.gone('.replace-modal .exercise-library-filter-row');
      await look();
      await page.click('.replace-modal .exercise-library-search button');
      await until(page, offered, list, 'the field cleared: the stand-ins as they were');
      await page.click('.replace-modal .exercise-library-row');
      await page.gone('.workout-modal-shell');
      await until(page, async () => (await cards(page)).slice(0, 3).map((card) => [card.name, card.sets]), [[lunges, ['1 ×(12)']], [oneLegPull, ['1 ×']], [SQUAT, ['1 ×(8)']]], 'the exercise in the place of the old one, without its plan of 10 repetitions (#362)');
      same((await replacedFrom())[1], PULL, 'the workout remembers what stood there');
    });

    await step('Т30: «Вернуть» in the same sheet brings the previous exercise back', async () => {
      await openMenu(page, oneLegPull);
      await page.click('text=Заменить упражнение');
      await page.seeText('Предыдущее упражнение');
      same(await page.evaluate(`window.__smoke.find('.replace-previous strong')[0].innerText.trim()`), DEADLIFT, 'the name of the exercise that comes back');
      await look();
      await page.click('.replace-previous button');
      await page.gone('.workout-modal-shell');
      await until(page, async () => (await cards(page)).slice(0, 3).map((card) => [card.name, card.sets]), [[lunges, ['1 ×(12)']], [DEADLIFT, ['1 ×(10)']], [SQUAT, ['1 ×(8)']]], 'the previous exercise in its place again, with its own plan');
      same(await second(), PULL, 'the card that came back: the pull with a barbell');
      same(await replacedFrom(), [null, null, null, null, null], 'nothing is remembered as replaced any more');
    });

    await step('Т11, Т30: any exercise through «Все упражнения»; after two replacements «Вернуть» goes one step back', async () => {
      const previousName = () => page.evaluate(`window.__smoke.find('.replace-previous strong')[0].innerText.trim()`);
      const three = async () => (await cards(page)).slice(0, 3).map((card) => [card.name, card.sets]);
      await openMenu(page, DEADLIFT);
      await page.click('text=Заменить упражнение');
      await page.gone('.replace-previous');
      await page.click('text=Все упражнения');
      // #178: the whole base does not offer the pull itself either, whatever it is done with.
      await page.fill('.replace-modal input[type=search]', DEADLIFT);
      await until(page, async () => (await offered()).sort(), [bosu, oneLegPull].sort(), 'the pulls of the whole base, without the one being replaced');
      await look();
      await tickExercise(page, bosu);
      await page.gone('.workout-modal-shell');
      await until(page, () => names(page), [lunges, bosu, SQUAT, BENCH, INCLINE], 'the card of the first replacement');
      await openMenu(page, bosu);
      await page.click('text=Заменить упражнение');
      await page.click('text=Все упражнения');
      await tickExercise(page, oneLeg);
      await page.gone('.workout-modal-shell');
      await until(page, three, [[lunges, ['1 ×(12)']], [oneLeg, ['1 ×']], [SQUAT, ['1 ×(8)']]], 'the exercise in the place of the old one');
      same((await replacedFrom())[1], BOSU, 'the exercise that stood there just before, not the first one');
      // One step back: the exercise in between, and «Вернуть» still leads to the first one.
      await openMenu(page, oneLeg);
      await page.click('text=Заменить упражнение');
      await page.seeText('Предыдущее упражнение');
      same(await previousName(), bosu, 'the sheet names the previous exercise');
      await page.click('.replace-previous button');
      await page.gone('.workout-modal-shell');
      await until(page, three, [[lunges, ['1 ×(12)']], [bosu, ['1 ×']], [SQUAT, ['1 ×(8)']]], 'one step back');
      same((await replacedFrom())[1], PULL, 'the step before it is still remembered');
      await openMenu(page, bosu);
      await page.click('text=Заменить упражнение');
      same(await previousName(), DEADLIFT, 'the next «Вернуть» would bring the first exercise');
      await look();
      await page.click('text=Все упражнения');
      await tickExercise(page, oneLeg);
      await page.gone('.workout-modal-shell');
      await until(page, three, [[lunges, ['1 ×(12)']], [oneLeg, ['1 ×']], [SQUAT, ['1 ×(8)']]], 'replaced once more');
      same((await replacedFrom())[1], BOSU, 'and remembered again');
    });

    await step('Т14: an exercise without results goes at once; one with a recorded set only after «ОК»', async () => {
      await openMenu(page, BENCH);
      await page.click('text=Удалить упражнение');
      await until(page, () => names(page), [lunges, oneLeg, SQUAT, INCLINE], 'the cards without the removed exercise');
      await page.fill('input[aria-label="Вес, кг"]', '60', await inCard(page, SQUAT, 'input[aria-label="Вес, кг"]'));
      await page.click('.exercise-set-check', await inCard(page, SQUAT, '.exercise-set-check'));
      await page.see('.rest-countdown-stop');
      const first = answerQuestion(page, false);
      await openMenu(page, SQUAT);
      await page.click('text=Удалить упражнение');
      same(first(), `Удалить упражнение «${SQUAT}» и все его подходы из этой тренировки?`, 'the question about an exercise with results');
      same(await names(page), [lunges, oneLeg, SQUAT, INCLINE], 'the cards after «Отмена»');
      const second = answerQuestion(page, true);
      await page.click('text=Удалить упражнение');
      expect(second(), 'the app did not ask again');
      await until(page, () => names(page), [lunges, oneLeg, INCLINE], 'the cards after «ОК»');
      await until(page, session, [lunges, oneLeg, INCLINE], 'the exercises of the workout in the database');
    });

    await step('the app is opened again: the workout has the exercises it was left with', async () => {
      await reopen(page);
      await until(page, () => names(page), [lunges, oneLeg, INCLINE], 'the cards after the app is opened again');
      await finish(page);
      await page.click('.completed-reference-done');
    });

    await step('the next workout: the order and the addition made for the whole program, nothing of what was for one day', async () => {
      await openNextWorkout(page, server, me);
      same(await page.evaluate(`window.__smoke.find('.workout-plan-card h2').map((name) => name.innerText.trim())`), [lunges, DEADLIFT, SQUAT, INCLINE], 'the plan of the next workout');
      await look();
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await going(page);
      await until(page, () => names(page), [lunges, DEADLIFT, SQUAT, INCLINE], 'the cards of the next workout');
    });
  }),

  // #178: what an exercise is done with is not a part of its name: it is «Снаряд», the first of
  // «Настройки выполнения». Another implement is another card of the base, so the row of the workout moves
  // to that card with its plan, its note and its sets, and the same exercise of the program and of its
  // workouts not yet started follows.
  journey('Т31', 'сменить снаряд упражнения в идущей тренировке программы: подходы и заметка остаются, программа и следующая тренировка переходят следом', async ({ page, step, look, open, server, person }) => {
    // The cards of «Румынская тяга» with a barbell and with dumbbells, and the squat with the barbell on the shoulders.
    const BARBELL = 'rebuild_legs_59', DUMBBELLS = 'rebuild_legs_60', OTHER = 'rebuild_legs_2';
    const WEIGHT = 'input[aria-label="Вес, кг"]';
    const IMPLEMENT = 'select[aria-label="Снаряд"]';
    let me;
    let later;
    /** The memo of a card: how the exercise is done, line by line. */
    const memo = (exercise) => page.evaluate(`(() => { const card = [...document.querySelectorAll('.workout-exercise-card')].find((item) => item.querySelector('.exercise-card-name')?.innerText.trim() === ${JSON.stringify(exercise)});
      return [...(card?.querySelectorAll('.execution-settings-row') ?? [])].map((line) => line.innerText.replace(/\\s+/g, ' ').trim()); })()`);
    const shown = async () => (await cards(page)).map((card) => [card.name, card.sets]);
    const note = () => page.evaluate(`document.querySelector('.exercise-card-note')?.value`);
    /** The fields of «Настройки выполнения» in their order, and what the first of them offers and holds. */
    const sheet = () => page.evaluate(`(() => { const lists = window.__smoke.find('.execution-settings-sheet select'); return { fields: lists.map((list) => list.getAttribute('aria-label')), offered: [...lists[0].options].map((option) => option.textContent.trim()), chosen: lists[0].value }; })()`);
    const openSettings = async () => { await page.click('.execution-settings-row', await inCard(page, DEADLIFT, '.execution-settings-row')); await page.seeText('Настройки выполнения'); };
    // The rows of the running workout, of the program and of its next workout: which card each stands on.
    const running = () => server.rows(`select e.id, x.canonical_key as card, e.exercise_name_snapshot as name, e.note, e.replaced_from as replaced from workout_session_exercises e
      join workout_sessions ws on ws.id = e.workout_session_id join exercises x on x.id = e.exercise_id where ws.user_id = $1 and ws.status = 'active' order by e.position`, [me]);
    const program = async () => (await server.rows(`select x.canonical_key as card, e.exercise_name_snapshot as name from program_workout_exercises e join exercises x on x.id = e.exercise_id
      join program_workouts w on w.id = e.workout_id join program_weeks pw on pw.id = w.week_id join programs p on p.id = pw.program_id where p.owner_id = $1 order by e.position`, [me])).map((row) => [row.card, row.name]);
    const planned = async () => (await server.rows(`select x.canonical_key as card, e.exercise_name_snapshot as name from scheduled_workout_exercises e join exercises x on x.id = e.exercise_id
      where e.scheduled_workout_id = $1 order by e.position`, [later])).map((row) => [row.card, row.name]);
    const recorded = async () => (await server.rows(SETS, [me])).map((row) => [row.exercise, row.set_number, row.weight, row.reps, row.completed]);
    const SETS_TYPED = [[DEADLIFT, 1, 60, 10, true], [DEADLIFT, 2, 62.5, null, false], [SQUAT, 1, null, null, false]];
    const ON_SCREEN = [[DEADLIFT, ['1 60×10 ✓', '2 62.5×(8)']], [SQUAT, ['1 ×(8)']]];
    let row;

    await step('a program whose workout comes twice, with «Румынская тяга» in it; the first one goes: the card says «Штанга»', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Тяга дважды', [{ name: 'Спина', exercises: [[DEADLIFT, [10, 8]], [SQUAT, [8]]] }], { cycles: 2 });
      later = (await server.rows(`select sw.id from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id where up.user_id = $1 order by sw.sequence_number desc limit 1`, [me]))[0].id;
      await startToday(page);
      same(await names(page), [DEADLIFT, SQUAT], 'the exercises of the workout');
      // The row of a movement in the library is its classic card: the pull with a barbell.
      await until(page, () => memo(DEADLIFT), ['Штанга'], 'the implement in the memo of the card');
      [row] = await running();
      same([row.card, row.name], [BARBELL, DEADLIFT], 'the card of the running workout');
      same(await program(), [[BARBELL, DEADLIFT], [OTHER, SQUAT]], 'the program');
      same(await planned(), [[BARBELL, DEADLIFT], [OTHER, SQUAT]], 'the next workout');
    });

    await step('a set is done, another is typed, a note is left', async () => {
      await page.fill(WEIGHT, '60', await inCard(page, DEADLIFT, WEIGHT));
      await page.click('.exercise-set-check', await inCard(page, DEADLIFT, '.exercise-set-check'));
      await page.click('.rest-countdown-stop');
      await page.fill(WEIGHT, '62.5', await inCard(page, DEADLIFT, WEIGHT, 1));
      await page.fill('.exercise-card-note', 'Спина прямая');
      // The finger goes on to something else: the note is saved when its field is left.
      await page.click('.workout-active-head');
      await until(page, recorded, SETS_TYPED, 'the sets typed so far');
      await page.until(async () => (await running())[0].note === 'Спина прямая', 'the note to be saved');
    });

    await step('Т31: the settings line → «Настройки выполнения»: «Снаряд» stands first and always holds something', async () => {
      await openSettings();
      const settings = await sheet();
      same(settings.fields[0], 'Снаряд', 'the first setting');
      same(settings.offered, ['Штанга', 'Гантели', 'Гиря', 'Резинка', 'Тренажёр Смита', 'Рычажный тренажёр'], 'what the pull can be done with: no «Не выбрано» among them');
      same(settings.chosen, 'штанга', 'the implement of the card');
      await look();
    });

    await step('Т31: «Гантели»: the sheet closes by itself, the card has the same name, sets and note, its memo says «Гантели»', async () => {
      await page.choose(IMPLEMENT, 'Гантели');
      await page.gone('.execution-settings-sheet');
      await until(page, () => memo(DEADLIFT), ['Гантели'], 'the new implement in the memo of the card');
      await until(page, shown, ON_SCREEN, 'the cards with the sets typed before');
      same(await note(), 'Спина прямая', 'the note of the card');
      same(await memo(SQUAT), ['Штанга на плечах'], 'the other exercise');
      await look();
    });

    await step('in the database the same row stands on the card with dumbbells; the program and its next workout follow, the squat does not', async () => {
      const [now, other] = await running();
      same([now.id, now.card, now.name, now.note, now.replaced], [row.id, DUMBBELLS, DEADLIFT, 'Спина прямая', null], 'the row of the running workout: moved, not replaced');
      same(other.card, OTHER, 'the other exercise of the workout');
      same(await recorded(), SETS_TYPED, 'the sets of the workout');
      same(await program(), [[DUMBBELLS, DEADLIFT], [OTHER, SQUAT]], 'the program');
      same(await planned(), [[DUMBBELLS, DEADLIFT], [OTHER, SQUAT]], 'the next workout');
    });

    await step('the settings are those of the dumbbells now, and one of them is chosen', async () => {
      await openSettings();
      const settings = await sheet();
      same([settings.fields, settings.chosen], [['Снаряд', 'Пятки', 'Положение стоп'], 'гантели'], 'the settings of the card with dumbbells');
      await page.choose('select[aria-label="Пятки"]', 'На возвышении');
      await page.click('button=Готово');
      await page.gone('.execution-settings-sheet');
      await page.until(async () => (await memo(DEADLIFT))[0]?.startsWith('Гантели · '), 'the implement first, the heels after it');
      await until(page, async () => (await server.rows('select configuration from workout_session_exercises where id = $1', [row.id]))[0].configuration?.heels_setting, 'на возвышении', 'the setting to be saved');
      same((await running())[0].card, DUMBBELLS, 'a setting of the card moves nothing');
      await look();
    });

    let memoBefore;
    await step('the app is opened again: dumbbells, the same sets and the same note', async () => {
      memoBefore = await memo(DEADLIFT);
      await reopen(page);
      await until(page, shown, ON_SCREEN, 'the sets after the app is opened again');
      await until(page, () => memo(DEADLIFT), memoBefore, 'the memo after the app is opened again');
      same(await note(), 'Спина прямая', 'the note after the app is opened again');
      await openSettings();
      same((await sheet()).chosen, 'гантели', '«Снаряд» after the app is opened again');
      await page.click('button=Готово');
      await page.gone('.execution-settings-sheet');
    });

    await step('«Завершить»: the result names the movement alone, and its first result is a record', async () => {
      await finish(page);
      for (const text of [DEADLIFT, SQUAT, '60 кг × 10', '600 кг']) await page.seeText(text);
      for (const text of ['· гантели', '· штанга']) expect(!(await page.text()).includes(text), `the result adds «${text}» to a name`);
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });

    await step('the next workout of the program opens with dumbbells', async () => {
      await openNextWorkout(page, server, me);
      same(await page.evaluate(`window.__smoke.find('.workout-plan-card h2').map((name) => name.innerText.trim())`), [DEADLIFT, SQUAT], 'the plan of the next workout');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await going(page);
      await until(page, () => names(page), [DEADLIFT, SQUAT], 'the cards of the next workout');
      await page.until(async () => (await memo(DEADLIFT))[0]?.startsWith('Гантели'), 'the implement of the last workout in the memo');
      same((await running()).map((item) => item.card), [DUMBBELLS, OTHER], 'the cards of the next workout in the database');
      await look();
    });
  }),

  journey('Т4', 'отметить тренировку выполненной без записи подходов: график программы, карандаш на «Главной», экран тренировки', async ({ page, step, look, open, server, person }) => {
    const today = new Date();
    const yesterday = daysFromToday(-1);
    let me;
    const statuses = async () => (await server.rows(`select sw.status, ws.completed_on::text as day from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
      left join workout_sessions ws on ws.scheduled_workout_id = sw.id where up.user_id = $1 order by sw.sequence_number`, [me])).map((row) => [row.status, row.day]);
    const result = async (date) => {
      for (const text of ['Вы сделали это!', 'Ноги', fullDate(date), SQUAT, '8 повт.']) await page.seeText(text);
      await look();
    };

    const openSchedule = async () => {
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-open');
      await page.click('text=График');
      await page.see('.owned-schedule-list');
    };

    await step('a program with three workouts, the first one today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Ноги трижды', [{ name: 'Ноги', exercises: [[SQUAT, [8, 8]]] }], { cycles: 3 });
      same(await statuses(), [['scheduled', null], ['scheduled', null], ['scheduled', null]], 'the workouts');
    });

    await step('the program → «График» → the workout of today → «Отметить выполненной», yesterday: the result has that date', async () => {
      await openSchedule();
      await page.click('.owned-schedule-row-head');
      await page.click('text=Отметить выполненной');
      await page.see('.manual-workout-date-label input');
      same(await page.evaluate(`document.querySelector('.manual-workout-date-label input').value`), iso(today), 'the offered date');
      await page.pick('.manual-workout-date-label input', iso(yesterday));
      await page.click('.program-detail-delete-buttons button', { nth: 1 });
      await result(yesterday);
      same(await statuses(), [['completed', iso(yesterday)], ['scheduled', null], ['scheduled', null]], 'the workouts');
      await page.reload();
      await page.see('.app-bottom-nav');
    });

    await step('a workout of a later day is refused in words that say what to do', async () => {
      await openSchedule();
      await page.seeText('Выполненные и пропущенные: 1');
      await page.click('.owned-schedule-row-head');
      await page.click('text=Отметить выполненной');
      server.expectRefusal(/Future workout cannot be started/);
      await page.click('.program-detail-delete-buttons button', { nth: 1 });
      await page.seeText('Будущую тренировку нельзя отметить выполненной. Сначала перенесите её на сегодня.');
      await look();
      await page.click('.program-detail-delete-buttons button');
      same((await statuses())[1], ['scheduled', null], 'the workout of a later day');
    });

    await step('«Сделать сегодня», then «Главная» → the pencil → «Отметить выполненной», today', async () => {
      await page.click('text=Сделать сегодня');
      await page.until(async () => (await server.rows(`select 1 from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
        where up.user_id = $1 and sw.status = 'scheduled' and sw.scheduled_date = $2`, [me, iso(today)])).length === 1, 'the next workout to move to today');
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.click('text=Тренировка 2 из 2');
      // The pencil belongs to the card in view; on a done one it is off.
      await page.click('text=Редактировать тренировку', { timeout: 15000 });
      await page.click('.home-schedule-complete-action');
      await page.seeText('Отметить выполненной?');
      await page.pick('.home-schedule-date-field input', iso(today));
      await look();
      await page.click('.home-schedule-primary');
      await result(today);
      same(await statuses(), [['completed', iso(yesterday)], ['completed', iso(today)], ['scheduled', null]], 'the workouts');
    });

    await step('the screen of the last workout, taken today → «К тренировке» → «Отметить выполненной»', async () => {
      await page.reload();
      await page.see('.app-bottom-nav');
      await openNextWorkout(page, server, me, 3);
      await page.click('text=К тренировке');
      await page.click('text=Отметить выполненной');
      await page.seeText('Дата выполнения');
      await page.click('.workout-start-complete .primary');
      await result(today);
      same((await statuses()).map(([status]) => status), ['completed', 'completed', 'completed'], 'the workouts');
      await page.click('.completed-reference-done');
    });

    await step('nothing was typed: the sets are those of the plan, ticked; «Главная» shows the day done after the app is opened again', async () => {
      same((await server.rows(SETS, [me])).map((row) => [row.weight, row.reps, row.completed]), Array(6).fill([null, 8, true]), 'the recorded sets');
      await page.reload();
      await page.see('.workout-done');
      await page.seeText('Выполнена');
      await page.see(`.day.workout[aria-label^="${dayLabel(today)},"]`);
      await look();
    });
  }),

  // The same button for an exercise of the rebuilt base. Its past workouts stand on a card of the base
  // before it; the app reads them through its map of old cards, and the server, which fills the workout
  // here, reads the same map.
  journey('Т4', 'отметить выполненной тренировку с упражнением новой базы: веса берутся из прошлой тренировки на его старой карточке', async ({ page, step, look, open, server, person }) => {
    const OLD = 'Приседания со штангой на спине';
    let me; let card;
    const squats = async () => (await server.rows(SETS, [me])).filter((set) => set.exercise === SQUAT).map((set) => [set.weight, set.reps, set.completed]);

    await step('a program with squats of the new base, three sets of eight; its first workout is today', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await buildProgram(page, 'Ноги', [{ name: 'Ноги', exercises: [[SQUAT, [8, 8, 8]]] }], { cycles: 2 });
      [{ card }] = await server.rows(`select e.exercise_id as card from scheduled_workout_exercises e join scheduled_workouts sw on sw.id = e.scheduled_workout_id
        join user_programs up on up.id = sw.user_program_id where up.user_id = $1 limit 1`, [me]);
      expect(EXERCISE_PREDECESSORS[card]?.length > 0, `«${SQUAT}» of the program has no old cards in the map: ${card}`);
    });

    await step('the squats were done a week ago, before the base was rebuilt: the workout stands on the old card', async () => {
      // Time that has passed: the workout is put into the database the way the app left it then.
      const [old] = EXERCISE_PREDECESSORS[card];
      await server.rows(`insert into exercises (id, name, muscle_group, equipment, exercise_type, movement_type, status, source_sheet, measurement_type, load_mode, laterality)
        values ($1, $2, 'Ноги', 'Штанга', 'Силовое', 'Силовое', 'retired', 'Старая база', 'weight_reps', 'barbell_total', 'bilateral') on conflict (id) do nothing`, [old, OLD]);
      const [{ program }] = await server.rows('select id as program from user_programs where user_id = $1', [me]);
      const day = iso(daysFromToday(-7));
      const [{ id: scheduled }] = await server.rows(`insert into scheduled_workouts (user_program_id, sequence_number, week_number, workout_name, scheduled_date, status) values ($1, 100, 1, 'Ноги', $2, 'completed') returning id`, [program, day]);
      const [{ id: session }] = await server.rows(`insert into workout_sessions (user_id, scheduled_workout_id, status, started_at, ended_at, active_duration_seconds) values ($1, $2, 'completed', $3, $3, 3000) returning id`, [me, scheduled, `${day}T12:00:00Z`]);
      const [{ id: performed }] = await server.rows('insert into workout_session_exercises (workout_session_id, exercise_id, exercise_name_snapshot, position) values ($1, $2, $3, 1) returning id', [session, old, OLD]);
      // Two working sets were done; the third was typed and left without a tick.
      await server.rows(`insert into performed_sets (workout_session_exercise_id, set_number, set_type, weight, reps, completed) values
        ($1, 1, 'working', 80, 6, true), ($1, 2, 'working', 75, 5, true), ($1, 3, 'working', 70, 4, false)`, [performed]);
    });

    await step('«График» → the workout of today → «Отметить выполненной»: two sets with the weight and repetitions of that workout, the third by the plan', async () => {
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-open');
      await page.click('text=График');
      await page.see('.owned-schedule-list');
      await page.click('.owned-schedule-row-head');
      await page.click('text=Отметить выполненной');
      await page.see('.manual-workout-date-label input');
      await page.click('.program-detail-delete-buttons button', { nth: 1 });
      // The result shows the best set of the exercise and the tonnage of both sets with a weight: 80 × 6 + 75 × 5.
      for (const text of ['Вы сделали это!', SQUAT, '80 кг × 6', '855 кг']) await page.seeText(text);
      await look();
      same(await squats(), [[80, 6, true], [75, 5, true], [null, 8, true]], 'the sets of the marked workout');
    });
  }),
];
