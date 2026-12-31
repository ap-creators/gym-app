// The second half of the section «Тренировка» (Т) of docs/user-journeys.md: what a person uses
// around the sets of a workout (the machine, the settings, the history, the notes, the pause) and
// what becomes of a workout afterwards (forgotten, corrected, aborted, left for another one, not wanted any more).
import { tab, journey, expect, same, iso, daysFromToday, dayLabel, MONTHS, register, createProgram, chooseDay, tickExercise, finishWorkout } from './common.mjs';

const SQUAT = 'Приседания';
const BENCH = 'Жим лёжа на горизонтальной скамье';
const DEADLIFT = 'Румынская тяга';
const WEIGHT = 'input[aria-label="Вес, кг"]';
const REPS = 'input[aria-label="Повторы"]';

/** The questions the journeys of this file ask the database about one person. */
const asked = (server, me) => ({
  day: async (workout) => (await server.rows(`select sw.scheduled_date::text as day, sw.status from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
    where up.user_id = $1 and sw.workout_name = $2`, [me, workout]))[0],
  sets: async (workout) => (await server.rows(`select ps.weight::float8 as weight, ps.reps, ps.completed from performed_sets ps
    join workout_session_exercises e on e.id = ps.workout_session_exercise_id join workout_sessions ws on ws.id = e.workout_session_id
    join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 and sw.workout_name = $2 order by e.position, ps.set_number`, [me, workout]))
    .map((row) => [row.weight, row.reps, row.completed]),
  session: async (workout) => (await server.rows(`select ws.* from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id
    where ws.user_id = $1 and sw.workout_name = $2`, [me, workout]))[0],
});
const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0].id;
const eventually = (page, probe, wanted, what) => page.until(async () => JSON.stringify(await probe()) === JSON.stringify(wanted), what);

/** «К тренировке» → «Начать» on the plan of a workout. */
async function begin(page) {
  await page.click('text=К тренировке');
  await page.click('text=Начать');
  await page.see('.workout-pause-button');
}
/** Главная → «Начать» on the card of today. */
async function startToday(page) {
  await page.click(tab('Главная'));
  await page.click('.workout-btn');
  await begin(page);
}
/** A later workout of the program is taken for today and started. `place`: its page on the card of today. */
async function startNext(page, ask, workout, place) {
  await chooseDay(page, new Date(`${(await ask.day(workout)).day}T12:00:00`));
  await page.seeText(workout);
  await page.click('.summary-col.workout.ahead .workout-btn');
  await page.until(async () => (await ask.day(workout)).day === iso(new Date()), `«${workout}» to move to today`);
  await page.click(`text=Тренировка ${place} из ${place}`);
  await page.click('.workout-carousel-slide:not([aria-hidden]) .summary-col.workout:not(.workout-done) .workout-btn', { timeout: 15000 });
  await page.seeText(workout);
  await begin(page);
}
/** One set: the weight, ✓, and the rest that starts is stopped. */
async function recordSet(page, nth, weight, reps) {
  await page.fill(WEIGHT, weight, { nth });
  if (reps) await page.fill(REPS, reps, { nth });
  await page.click('.exercise-set-check', { nth });
  await page.click('.rest-countdown-stop');
}
/** «Завершить» → the result → «Готово» → «Главная». */
async function finish(page) {
  await finishWorkout(page);
  await page.seeText('Вы сделали это!');
  await page.click('.completed-reference-done');
  await page.see('.workout-done');
}
/** The app is closed and opened again in the middle of a workout. `place`: its page on the card of today. */
async function comeBack(page, place = 1) {
  await page.reload();
  // The card of a day with two workouts turns its pages by itself; the dot brings the one that goes.
  if (place > 1) await page.click(`text=Тренировка ${place} из ${place}`);
  await page.click(`${place > 1 ? '.workout-carousel-slide:not([aria-hidden]) ' : ''}.summary-col.workout:not(.workout-done) .workout-btn`, { timeout: 15000 });
  await page.see('.workout-pause-button');
}
const leave = async (page, how) => {
  await page.click('.workout-session-header button[aria-label="Назад"]');
  await page.seeText('Выйти из тренировки?');
  await page.click(`text=${how}`);
};

export const journeys = [
  journey(['Т15', 'Т16'], 'завести свой тренажёр, указать постановку ног и найти их в следующей тренировке программы, а в разовой — только тренажёр', async ({ page, step, look, open, server, person }) => {
    const press = 'Жим ногами в горизонтальном тренажёре (в две ноги)';
    const FEET = 'Постановка стоп: носки развёрнуты наружу · Ширина постановки стоп: широкая';
    const NO_FEET = 'Постановка стоп · Высота стоп на платформе · Ширина постановки стоп';
    let ask;
    let me;
    const row = async (workout) => (await server.rows(`select e.configuration, i.custom_name as machine from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id
      join scheduled_workouts sw on sw.id = ws.scheduled_workout_id left join equipment_instances i on i.id::text = e.configuration->>'equipment_instance_id'
      where ws.user_id = $1 and sw.workout_name = $2`, [me, workout]))[0];
    // The memo of the card, line by line.
    const memo = () => page.evaluate(`window.__smoke.find('.execution-settings-row').map((line) => line.innerText.replace(/\\s+/g, ' ').trim())`);

    await step('a program of two workouts with the same leg press, the first one goes', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Жим ногами', [{ name: 'Ноги', exercise: press, reps: 10 }, { name: 'Ноги ещё раз', exercise: press, reps: 10 }]);
      await startToday(page);
      await eventually(page, memo, ['Тренажёр не выбран', NO_FEET], 'the empty memo of the card');
    });

    await step('Т15: «Тренажёр не выбран» → «+ Добавить тренажёр»: without a name it says what is missing, then it is saved and chosen', async () => {
      await page.click('.execution-settings-row');
      await page.see('.machine-option[aria-pressed="true"]');
      await page.click('text=+ Добавить тренажёр');
      await page.click('button=Сохранить');
      await page.seeText('Укажите название тренажёра.');
      await page.seeText('Выберите способ нагрузки.');
      await page.fill('input[aria-label="Название в моём зале"]', 'Жим у окна');
      await page.choose('select[aria-label="Способ нагрузки"]', 'Рычажный тренажёр с дисками');
      await page.fill('input[aria-label="Положение спинки"]', '4');
      // Issue #184: a characteristic of one's own, with a name and a value.
      await page.click('text=+ Новая характеристика');
      await page.fill('input[aria-label="Новая характеристика 1: название"]', 'Ролик');
      await page.fill('input[aria-label="Новая характеристика 1: значение"]', '3');
      await look();
      await page.click('button=Сохранить');
      await page.seeText('Тренажёр сохранён и выбран');
      await page.click('.execution-settings-sheet .workout-modal-head button');
      await page.gone('.execution-settings-sheet');
      await page.seeText('Спинка 4 · Ролик 3');
      await eventually(page, async () => (await row('Ноги')).machine, 'Жим у окна', 'the machine to be kept with the exercise');
      await eventually(page, async () => (await server.rows('select custom_settings from exercise_configurations where owner_user_id = $1', [me]))[0]?.custom_settings, [{ label: 'Ролик', value: '3' }], 'the characteristic of one’s own to be kept with the machine');
    });

    await step('Т16: the settings line → «Настройки выполнения»: the feet, «Готово»', async () => {
      await page.click('.execution-settings-row', { nth: 1 });
      await page.seeText('Настройки выполнения');
      await page.choose('select[aria-label="Постановка стоп"]', 'Носки развёрнуты наружу');
      await page.choose('select[aria-label="Ширина постановки стоп"]', 'Широкая');
      await look();
      await page.click('button=Готово');
      await page.gone('.execution-settings-sheet');
      await eventually(page, memo, ['Жим у окна Спинка 4 · Ролик 3', FEET], 'both lines of the memo');
      await page.until(async () => (await row('Ноги')).configuration?.['variation:Ширина постановки стоп'] === 'широкая', 'the settings to be saved');
    });

    await step('after the app is opened again the machine with its back and the feet are in the card', async () => {
      await comeBack(page);
      await eventually(page, memo, ['Жим у окна Спинка 4 · Ролик 3', FEET], 'both lines to come back');
      await look();
    });

    await step('the gear: both lines are switched off, and stay off in the next workout', async () => {
      await page.click('text=Настройки тренировки');
      await page.see('.workout-settings-row.on');
      await page.click('.workout-settings-row', { nth: 0 });
      await page.click('.workout-settings-row', { nth: 1 });
      await look();
      await page.click('.workout-settings-sheet .workout-modal-head button');
      await page.gone('.execution-settings-row');
      await recordSet(page, 0, '120');
      await finish(page);
      await startNext(page, ask, 'Ноги ещё раз', 2);
      await page.see(WEIGHT);
      expect(await page.count('.execution-settings-row') === 0, 'the lines switched off are shown in the next workout');
    });

    await step('the next workout: switched on again, the lines hold the same machine and the same feet', async () => {
      await page.click('text=Настройки тренировки');
      await page.click('.workout-settings-row', { nth: 0 });
      await page.click('.workout-settings-row', { nth: 1 });
      await page.click('.workout-settings-sheet .workout-modal-head button');
      await eventually(page, memo, ['Жим у окна Спинка 4 · Ролик 3', FEET], 'the machine and the feet of the last workout');
      // The sheet opens on the same values.
      await page.click('.execution-settings-row', { nth: 1 });
      same(await page.evaluate(`['Постановка стоп', 'Ширина постановки стоп'].map((label) => window.__smoke.find('select[aria-label="' + label + '"]')[0].value)`), ['носки развёрнуты наружу', 'широкая'], 'the chosen values in «Настройки выполнения»');
      await look();
      await page.click('button=Готово');
    });

    await step('«Без тренажёра» this time: it stays so after a reload, the feet are kept', async () => {
      await page.click('.execution-settings-row');
      await page.click('text=Без тренажёра');
      await page.gone('.execution-settings-sheet');
      await eventually(page, memo, ['Тренажёр не выбран', FEET], 'the card without a machine');
      await page.until(async () => 'equipment_instance_id' in ((await row('Ноги ещё раз')).configuration ?? {}), 'the choice to be saved');
      await comeBack(page, 2);
      await eventually(page, memo, ['Тренажёр не выбран', FEET], 'the card without a machine after a reload');
      // The machine itself is not lost: it is still in the list.
      await page.click('.execution-settings-row');
      await page.seeText('Жим у окна');
      await look();
    });

    // Issue #290: a one-off workout remembers the machine of the last workout and nothing else.
    await step('the machine is chosen again and the workout of the program is finished', async () => {
      await page.click('text=Жим у окна');
      await page.gone('.execution-settings-sheet');
      await eventually(page, memo, ['Жим у окна Спинка 4 · Ролик 3', FEET], 'the machine in the card again');
      await recordSet(page, 0, '125');
      await finish(page);
    });

    await step('«Разовая тренировка» with the same leg press: the machine is there, the feet are asked anew', async () => {
      await page.click('.standalone-workout-trigger');
      await page.see('.workout-pause-button');
      await page.click('text=Добавить упражнение');
      await tickExercise(page, press);
      await page.gone('.workout-modal-shell');
      await eventually(page, memo, ['Жим у окна Спинка 4 · Ролик 3', NO_FEET], 'the machine of the last workout and an empty settings line');
      await page.click('.execution-settings-row', { nth: 1 });
      same(await page.evaluate(`['Постановка стоп', 'Ширина постановки стоп'].map((label) => window.__smoke.find('select[aria-label="' + label + '"]')[0].value)`), ['', ''], 'nothing chosen in «Настройки выполнения»');
      await look();
      await page.click('button=Готово');
      await page.gone('.execution-settings-sheet');
      same((await row('Разовая тренировка')).configuration?.['variation:Ширина постановки стоп'] ?? null, null, 'no feet written to the card of the one-off workout');
    });
  }),

  journey('Т17', 'посмотреть посреди отдыха, как делать упражнение, и вернуться на то же место', async ({ page, step, look, open, server, person }) => {
    const incline = 'Жим лёжа на наклонной скамье';
    let ask;
    const scrolled = () => page.evaluate(`Math.round(document.querySelector('.phone').scrollTop)`);
    const rest = async () => { const [, minutes, seconds] = /(\d\d):(\d\d)/.exec(await page.evaluate(`document.querySelector('.rest-countdown strong').innerText`)); return Number(minutes) * 60 + Number(seconds); };

    await step('a workout of two exercises goes', async () => {
      await register(page, open, person);
      ask = asked(server, await idOf(server, person));
      await createProgram(page, 'Жим лёжа', [{ name: 'Жим', exercise: BENCH, reps: [8, 8, 8, 8] }]);
      await startToday(page);
      // A second card, so that the list has where to scroll.
      await page.click('text=Добавить упражнение');
      await tickExercise(page, incline);
      await page.click('text=Только в эту тренировку');
      await page.gone('.replace-modal');
      await page.until(async () => (await page.count('.workout-exercise-card')) === 2, 'the second card');
    });

    let before;
    let seenAt;
    let place;
    await step('Т17: a set is done, the rest goes; the name of the exercise opens «Информация» like the library', async () => {
      await page.fill(WEIGHT, '40');
      await page.click('.exercise-set-check');
      await page.see('.rest-countdown-stop');
      before = await rest();
      seenAt = Date.now();
      // Where the list stands at the very moment of the tap.
      await page.evaluate(`document.addEventListener('pointerdown', () => { window.__place = Math.round(document.querySelector('.phone').scrollTop); }, { capture: true, once: true })`);
      await page.click('.exercise-card-title', { nth: 1 });
      place = await page.evaluate('window.__place');
      expect(place > 0, 'the list of the workout does not scroll');
      for (const text of ['Информация', incline, 'Вариации', 'Угол скамьи', 'Техника выполнения']) await page.seeText(text);
      expect(await scrolled() === 0, '«Информация» does not open at its top');
      await page.see('.training-exercise-detail-tags');
      await page.gone('.workout-exercise-card');
      await look();
    });

    await step('Т17: another angle of the bench shows its own technique; the rest keeps counting; «Назад» returns to the same place', async () => {
      const technique = () => page.evaluate(`document.querySelector('.training-exercise-description-text').innerText`);
      await page.gone('.exercise-info-loading');
      const first = await technique();
      await page.click('button=60°');
      await page.until(async () => (await technique()) !== first, 'the technique of another angle');
      await page.click('text=Подробнее');
      await page.see('text=Скрыть');
      await page.see('.rest-countdown-stop');
      await page.click('.exercise-info-screen button[aria-label="Назад"]');
      await page.see('.workout-exercise-card');
      await page.until(async () => (await scrolled()) === place, `the list to return to ${place}`);
      await page.until(async () => (await rest()) < before, 'the rest to go on');
      const left = await rest();
      const wanted = Math.max(0, before - (Date.now() - seenAt) / 1000);
      expect(Math.abs(left - wanted) <= 3, `the rest was not left alone: ${left} s, wanted about ${Math.round(wanted)} s`);
      // A look at the technique changes nothing in the workout.
      await eventually(page, async () => (await ask.sets('Жим')).slice(0, 4), [[40, 8, true], [null, null, false], [null, null, false], [null, null, false]], 'the sets as they were');
    });
  }),

  journey(['Т19', 'Т18'], 'оставить заметку, а в следующие разы свериться с прошлым и увидеть рост', async ({ page, step, look, open, server, person }) => {
    let ask;
    let me;
    const hints = () => page.evaluate(`window.__smoke.find('input[aria-label="Вес, кг"], input[aria-label="Повторы"]').map((field) => field.value + '/' + field.placeholder)`);
    const noteOf = async (workout) => (await server.rows(`select e.note from workout_session_exercises e join workout_sessions ws on ws.id = e.workout_session_id
      join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 and sw.workout_name = $2`, [me, workout]))[0]?.note;
    const writeNote = async (workout, text) => {
      await page.fill('.exercise-card-note', text);
      // The finger goes on to something else: the note is saved when its field is left.
      await page.click('.workout-active-head');
      await page.until(async () => (await noteOf(workout)) === text, 'the note to be saved');
    };

    await step('a program with the bench press in three workouts, the first one goes', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Жим лёжа', ['Жим первый', 'Жим второй', 'Жим третий', 'Жим четвёртый'].map((name) => ({ name, exercise: BENCH, reps: [8, 8] })));
      await startToday(page);
    });

    await step('Т19: «Заметка» of the first workout is there after a reload', async () => {
      // Nothing to look back at yet.
      expect(await page.count('.exercise-card-note-last') === 0, 'a past note is shown to somebody who has none');
      await writeNote('Жим первый', 'Лопатки вместе');
      await comeBack(page);
      await page.until(() => page.evaluate(`document.querySelector('.exercise-card-note')?.value === 'Лопатки вместе'`), 'the note to come back');
      await recordSet(page, 0, '40');
      await recordSet(page, 1, '40', '7');
      await finish(page);
      // Time that has passed: this workout was a week ago.
      await server.rows(`update workout_sessions set started_at = started_at - interval '7 days', ended_at = ended_at - interval '7 days', completed_on = current_date - 7 where user_id = $1`, [me]);
    });

    await step('Т19: the next workout: last time’s weight, repetitions and note in grey', async () => {
      await startNext(page, ask, 'Жим второй', 2);
      await eventually(page, hints, ['/40', '/8', '/40', '/7'], 'the grey values of the last workout');
      await page.seeText('Лопатки вместе');
      expect(await page.evaluate(`document.querySelector('.exercise-card-note')?.value`) === '', 'the past note was put into the new one');
      await look();
      await recordSet(page, 0, '45');
      // One repetition more than the last time. Nothing typed into the weight: ✓ takes the grey one.
      await page.fill(REPS, '8', { nth: 1 });
      await page.click('.exercise-set-check', { nth: 1 });
      await page.click('.rest-countdown-stop');
      await writeNote('Жим второй', 'В следующий раз 47,5');
      // A note of today takes the place of the grey one.
      await page.gone('.exercise-card-note-last');
      await eventually(page, () => ask.sets('Жим второй'), [[45, 8, true], [40, 8, true]], 'the sets of the second workout');
      await finish(page);
    });

    await step('Т18, Т19: the third workout: «История» with the best set, both days, the arrows where it grew and both notes', async () => {
      await startNext(page, ask, 'Жим третий', 3);
      await eventually(page, hints, ['/45', '/8', '/40', '/8'], 'the grey values of the second workout');
      await page.see('.exercise-card-note-last');
      same(await page.evaluate(`document.querySelector('.exercise-card-note-last').innerText`), 'В следующий раз 47,5', 'the latest past note');
      await page.click('.exercise-card-history');
      await page.seeText('История упражнения');
      await page.seeText('45 кг × 8');
      same(await page.evaluate(`window.__smoke.find('.history-log-workout').map((item) => [...item.querySelectorAll('.history-log-row > span:not(.history-log-date):not(.history-log-edit)')].map((cell) => cell.innerText.replace(/\\s+/g, ' ').trim()).concat(item.querySelector('.history-log-note')?.innerText.trim() ?? ''))`),
        [['45↑ × 8', '40↑ × 8', 'В следующий раз 47,5'], ['40 × 8', '40 × 7', 'Лопатки вместе']], 'the table of the history');
      const days = await page.evaluate(`window.__smoke.find('.history-log-workout .history-log-date').map((cell) => cell.innerText.trim())`);
      expect(days.length === 2 && days[0] !== days[1], `the two workouts have one date: ${days}`);
      await look();
      await page.click('.history-modal .workout-modal-head button');
      await page.gone('.history-modal');
      await page.see('.workout-pause-button');
    });

    // Issues #350, #356: the workout that was closed without the exercise took the place of its last time,
    // and the cells of the next one were empty although «История» showed the results.
    await step('Т19: the bench press is left out of the third workout, and the fourth still shows the second in grey', async () => {
      // The machine is taken: the squat is done instead, and the workout is finished without the bench press.
      await page.click('.workout-add-exercise:not(.workout-add-superset)');
      await tickExercise(page, SQUAT);
      await page.seeText('Куда добавить упражнение?');
      await page.click('text=Только в эту тренировку');
      await page.gone('.replace-modal');
      await page.until(async () => (await page.count(WEIGHT)) > 2, 'the card of the squat');
      await recordSet(page, 2, '60', '5');
      await finish(page);
      same((await ask.sets('Жим третий')).slice(0, 3), [[null, null, false], [null, null, false], [60, 5, true]], 'the third workout: the bench press untouched, one set of the squat');

      await startNext(page, ask, 'Жим четвёртый', 4);
      await eventually(page, hints, ['/45', '/8', '/40', '/8'], 'the grey values of the second workout, the last one with the bench press done');
      await page.click('.exercise-card-history');
      await page.seeText('История упражнения');
      same(await page.evaluate(`window.__smoke.find('.history-log-workout').map((item) => [...item.querySelectorAll('.history-log-row > span:not(.history-log-date):not(.history-log-edit)')].map((cell) => cell.innerText.replace(/\\s+/g, ' ').trim()))`),
        [['45↑ × 8', '40↑ × 8'], ['40 × 8', '40 × 7']], '«История» has no row of the workout without the bench press');
      await look();
      await page.click('.history-modal .workout-modal-head button');
      await page.gone('.history-modal');
      // ✓ with nothing typed takes the grey weight, as after any other workout.
      await page.click('.exercise-set-check', { nth: 0 });
      await page.click('.rest-countdown-stop');
      await eventually(page, async () => (await ask.sets('Жим четвёртый'))[0], [45, 8, true], 'the set recorded from the grey values');
    });
  }),

  // Issue #349: a result seen in «История» is corrected there. Issue #362: a workout opens with empty
  // cells, the plan of the program and then the last time stand in them in grey.
  journey('Т32', 'исправить прошлый результат в «Истории»: вес был в фунтах, а записан в килограммах', async ({ page, step, look, open, server, person }) => {
    let ask;
    let me;
    let before;
    const hints = () => page.evaluate(`window.__smoke.find('input[aria-label="Вес, кг"], input[aria-label="Повторы"]').map((field) => field.value + '/' + field.placeholder)`);
    const table = () => page.evaluate(`window.__smoke.find('.history-log-workout').map((item) => [...item.querySelectorAll('.history-log-row > span:not(.history-log-date):not(.history-log-edit)')].map((cell) => cell.innerText.replace(/\\s+/g, ' ').trim()))`);
    const form = () => page.evaluate(`window.__smoke.find('.history-edit-sets input').map((field) => field.value)`);
    const marks = async () => (await server.rows(`select ps.completed_at::text as at from performed_sets ps join workout_session_exercises e on e.id = ps.workout_session_exercise_id
      join workout_sessions ws on ws.id = e.workout_session_id join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where ws.user_id = $1 and sw.workout_name = 'Жим раз' order by ps.set_number`, [me])).map((row) => row.at);
    const openHistory = async () => {
      await page.click('.exercise-card-history');
      await page.seeText('История упражнения');
    };

    await step('the first workout of a program opens with empty cells, its plan in grey; ✓ records the grey repetitions', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Жим в фунтах', ['Жим раз', 'Жим два'].map((name) => ({ name, exercise: BENCH, reps: [12, 12] })));
      await startToday(page);
      await eventually(page, hints, ['/—', '/12', '/—', '/12'], 'the empty cells with the plan in grey');
      same(await ask.sets('Жим раз'), [[null, null, false], [null, null, false]], 'nothing is recorded for the person before a set is done');
      await look();
      await recordSet(page, 0, '40');
      await recordSet(page, 1, '40', '10');
      await eventually(page, () => ask.sets('Жим раз'), [[40, 12, true], [40, 10, true]], 'the sets of the first workout');
      await finish(page);
      // Time that has passed: this workout was a week ago.
      await server.rows(`update workout_sessions set started_at = started_at - interval '7 days', ended_at = ended_at - interval '7 days', completed_on = current_date - 7 where user_id = $1`, [me]);
    });

    await step('the next workout shows the last one in grey; a row of «История» opens the sets of that day', async () => {
      await startNext(page, ask, 'Жим два', 2);
      await eventually(page, hints, ['/40', '/12', '/40', '/10'], 'the weight and the repetitions of the last workout in grey');
      await openHistory();
      await eventually(page, table, [['40 × 12', '40 × 10']], 'the table of the history');
      await page.seeText('40 кг × 12');
      before = await marks();
      await page.click('button.history-log-row');
      await page.seeText('Изменить результат');
      same(await form(), ['40', '12', '40', '10'], 'the sets of that day in the form');
      await look();
    });

    await step('Т32: the weight was in pounds, and the second set had 11 repetitions: «lbs», «Сохранить»', async () => {
      await page.click('.history-edit-units button', { nth: 1 });
      same(await form(), ['40', '12', '40', '10'], 'the switch says what the numbers are and does not recount them');
      await page.fill('.history-edit-sets input', '11', { nth: 3 });
      await look();
      await page.click('.history-edit .primary');
      await page.gone('.history-edit');
      await eventually(page, table, [['18.14 × 12', '18.14 × 11']], 'the corrected row of the table');
      await page.seeText('18.14 кг × 12');
      same(await ask.sets('Жим раз'), [[18.14, 12, true], [18.14, 11, true]], 'the corrected sets in the database');
      same(await marks(), before, 'the sets are still done at the time they were done');
      await look();
      await page.click('.history-modal .workout-modal-head button');
      await page.gone('.history-modal');
      await eventually(page, hints, ['/18.14', '/12', '/18.14', '/11'], 'the grey values follow the correction');
    });

    await step('the app is opened again: the correction is there; «Отмена» changes nothing', async () => {
      await comeBack(page, 2);
      await eventually(page, hints, ['/18.14', '/12', '/18.14', '/11'], 'the grey values after the app is opened again');
      await openHistory();
      await eventually(page, table, [['18.14 × 12', '18.14 × 11']], 'the table after the app is opened again');
      await page.click('button.history-log-row');
      await page.fill('.history-edit-sets input', '50');
      await page.click('text=Отмена');
      await page.gone('.history-edit');
      same(await table(), [['18.14 × 12', '18.14 × 11']], 'the table after «Отмена»');
      same(await ask.sets('Жим раз'), [[18.14, 12, true], [18.14, 11, true]], 'the sets after «Отмена»');
    });
  }),

  journey('Т20', 'прерваться посреди тренировки: пауза, выход и возвращение к тем же подходам', async ({ page, step, look, open, server, person }) => {
    let ask;
    const fields = () => page.evaluate(`window.__smoke.find('input[aria-label="Вес, кг"], input[aria-label="Повторы"]').map((field) => field.value)`);
    const clock = async () => { const [, hours, minutes, seconds] = /\b(\d\d):(\d\d):(\d\d)\b/.exec(await page.text()) ?? []; return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds); };

    await step('a workout goes: one set is done, the weight of the next one is typed', async () => {
      await register(page, open, person);
      ask = asked(server, await idOf(server, person));
      await createProgram(page, 'Ноги', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }]);
      await startToday(page);
      await recordSet(page, 0, '60');
      await page.fill(WEIGHT, '65', { nth: 1 });
    });

    await step('«Пауза»: «Продолжить сейчас» changes nothing, «Поставить на паузу» leads to «Главная» with «На паузе»', async () => {
      await page.click('.workout-pause-button');
      await page.seeText('Поставить тренировку на паузу?');
      await look();
      await page.click('text=Продолжить сейчас');
      await page.gone('.workout-interrupt-confirm');
      await page.click('.workout-pause-button');
      await page.click('text=Поставить на паузу');
      await page.see('.app-bottom-nav');
      await page.seeText('На паузе');
      const session = await ask.session('Присед');
      expect(session.status === 'active' && session.paused_at, 'the workout is not on a pause in the database');
      // The weight typed without ✓ went to the server with the pause.
      same(await ask.sets('Присед'), [[60, 8, true], [65, null, false]], 'the sets of the paused workout');
    });

    await step('forty minutes later the app is opened again: «Тренировка на паузе» → «Продолжить тренировку», the pause is not in the time', async () => {
      // Time that has passed on the pause.
      await server.rows(`update workout_sessions set started_at = started_at - interval '40 minutes', paused_at = paused_at - interval '40 minutes' where id = $1`, [(await ask.session('Присед')).id]);
      await page.reload();
      await page.seeText('На паузе');
      await page.click('text=Продолжить');
      await page.seeText('Тренировка на паузе');
      await look();
      await page.click('text=Продолжить тренировку');
      await page.see('.workout-pause-button');
      await eventually(page, fields, ['60', '8', '65', ''], 'the sets as they were left');
      expect(await page.count('.exercise-set-check[aria-label="Снять отметку"]') === 1, 'the done set lost its mark');
      const shown = await clock();
      expect(shown < 600, `the pause went into the time of the workout: ${shown} s`);
      expect((await ask.session('Присед')).paused_at === null, 'the workout is still on a pause in the database');
    });

    await step('«Назад» asks how to leave: «Остаться в тренировке» stays', async () => {
      await leave(page, 'Остаться в тренировке');
      await page.gone('.workout-interrupt-confirm');
      await page.see('.workout-pause-button');
    });

    await step('«Выйти без паузы»: «Активная тренировка» on «Главная», the time goes on while the person is away', async () => {
      const before = await clock();
      await leave(page, 'Выйти без паузы');
      await page.see('.app-bottom-nav');
      await page.seeText('Активная тренировка');
      // Time that has passed: ten minutes outside the workout.
      await server.rows(`update workout_sessions set started_at = started_at - interval '10 minutes' where id = $1`, [(await ask.session('Присед')).id]);
      await page.click('text=Продолжить');
      await page.see('.workout-pause-button');
      expect(await clock() >= before + 600, 'the time of the workout stood still without a pause');
    });

    await step('«Назад» → «Поставить на паузу», then «Завершить тренировку» right from the pause: the result', async () => {
      await leave(page, 'Поставить на паузу');
      await page.seeText('На паузе');
      await page.click('text=Продолжить');
      await page.seeText('Тренировка на паузе');
      // The question «Завершить?» (#315): «Отмена» leaves the pause as it was, «Завершить тренировку» ends it.
      await page.click('text=Завершить тренировку');
      await page.see('.workout-finish-confirm'); await page.seeText('Завершить?');
      await page.click('.workout-finish-confirm .workout-interrupt-confirm-actions button:not(.primary)');
      await page.seeText('Тренировка на паузе');
      await page.click('text=Завершить тренировку');
      await look();
      await page.click('.workout-finish-confirm .primary');
      await page.seeText('Вы сделали это!');
      await page.seeText('480 кг');
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
      expect((await ask.session('Присед')).status === 'completed', 'the workout is not finished in the database');
    });
  }),

  // Since #206 every set saves itself, on the cards of the old base too: they are retired, but still stand in the
  // programs made with them. No question and no message stands between a person and the end of a workout.
  journey('Т21', 'не потерять подход без галочки: он сохраняется сам, на старой карточке тоже, и ничто не мешает уйти', async ({ page, step, look, open, server, person }) => {
    const old = 'Жим штанги лёжа (старая карточка)';
    let ask;
    let me;
    const untold = () => page.gone('.workout-session-error');

    await step('a program of two workouts, the first one goes', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Присед и жим', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }, { name: 'Жим', exercise: BENCH, reps: 8 }]);
      await startToday(page);
    });

    await step('a set typed and not ticked: «Завершить» keeps its numbers, as «не отмечен» and out of the tonnage', async () => {
      await page.fill(WEIGHT, '70');
      await page.fill(REPS, '9');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.seeText('70 кг × 9 (не отмечен)');
      await page.seeText('0 кг');
      same(await ask.sets('Присед'), [[70, 9, false], [null, null, false]], 'the set typed without ✓');
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
    });

    await step('the next workout has a card of the old base: its set is typed, ✓ is not pressed', async () => {
      // The program was made before the base was rebuilt: a retired card with a contract stands in it.
      const [{ id }] = await server.rows(`insert into exercises(name, muscle_group, exercise_type, movement_type, equipment, measurement_type, load_mode, laterality, status)
        values ($1, 'Грудь', 'Базовое', 'Силовое', 'Штанга', 'weight_reps', 'barbell_total', 'bilateral', 'retired') returning id`, [old]);
      await server.rows(`update scheduled_workout_exercises e set exercise_id = $1, exercise_name_snapshot = $2 from scheduled_workouts sw join user_programs up on up.id = sw.user_program_id
        where sw.id = e.scheduled_workout_id and up.user_id = $3 and sw.workout_name = 'Жим'`, [id, old, me]);
      await startNext(page, ask, 'Жим', 2);
      await page.seeText(old);
      await page.fill(WEIGHT, '50');
      await page.fill(REPS, '8');
      await eventually(page, () => ask.sets('Жим'), [[50, 8, false]], 'the typed set to be saved');
    });

    await step('the pause goes through, and the numbers are there after it', async () => {
      await page.fill(WEIGHT, '52,5');
      await page.click('.workout-pause-button');
      await page.click('text=Поставить на паузу');
      await page.seeText('На паузе');
      expect((await ask.session('Жим')).paused_at !== null, 'the workout is not on a pause');
      same(await ask.sets('Жим'), [[52.5, 8, false]], 'the set typed right before the pause');
      await page.click('text=Тренировка 2 из 2');
      await page.click('.workout-carousel-slide:not([aria-hidden]) .workout-btn', { timeout: 15000 });
      await page.seeText('Тренировка на паузе');
      await page.click('text=Продолжить тренировку');
      await page.see(WEIGHT);
      await eventually(page, () => page.evaluate(`window.__smoke.find('.exercise-set-row input').map((field) => field.value.replace(',', '.'))`), ['52.5', '8'], 'the typed numbers after the pause');
      await untold();
    });

    await step('so does adding an exercise', async () => {
      await page.fill(WEIGHT, '55');
      await page.click('text=Добавить упражнение');
      await tickExercise(page, SQUAT);
      await page.click('text=Только в эту тренировку');
      await page.gone('.workout-modal-shell');
      await page.seeText(SQUAT);
      await untold();
      same((await server.rows('select exercise_name_snapshot as name from workout_session_exercises where workout_session_id = $1 order by position', [(await ask.session('Жим')).id])).map((row) => row.name), [old, SQUAT], 'the exercises of the workout');
      expect(JSON.stringify(await ask.sets('Жим')).includes('[55,8,false]'), 'the set typed right before the new exercise');
      await look();
    });

    await step('«Завершить» goes through as well: the numbers are «не отмечен» and out of the tonnage', async () => {
      await page.fill(WEIGHT, '57,5');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.seeText('57.5 кг × 8 (не отмечен)');
      await page.seeText('0 кг');
      expect(JSON.stringify(await ask.sets('Жим')).includes('[57.5,8,false]'), 'the set typed right before the end');
      await look();
    });
  }),

  journey('Т22', 'забыть закрыть тренировку: сервер готовит напоминание, через 3 часа завершает её сам', async ({ page, step, look, open, server, person }) => {
    let ask;
    // Every minute the scheduler of the server runs this; the tester's database has no scheduler.
    const minutePasses = () => server.rows('select private.process_workout_timeouts()');
    const reminders = async (id) => (await server.rows('select public.gym_pending_idle_reminders() as list'))[0].list.filter((item) => item.session_id === id).map((item) => item.workout_name);

    await step('a workout goes, one set is recorded, the phone is put away', async () => {
      await register(page, open, person);
      ask = asked(server, await idOf(server, person));
      await createProgram(page, 'Ноги', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }]);
      await startToday(page);
      await recordSet(page, 0, '60');
      await eventually(page, () => ask.sets('Присед'), [[60, 8, true], [null, null, false]], 'the recorded set');
      await minutePasses();
      same(await reminders((await ask.session('Присед')).id), [], 'the reminders of a workout that goes');
    });

    await step('half an hour without a set: the reminder is ready to be sent, the workout goes on', async () => {
      const { id } = await ask.session('Присед');
      // Time that has passed. The push itself is another party: the walk ends at the list it is sent from.
      await server.rows(`update workout_sessions set started_at = started_at - interval '40 minutes', last_activity_at = last_activity_at - interval '31 minutes' where id = $1`, [id]);
      await minutePasses();
      same(await reminders(id), ['Присед'], 'the reminder for the person');
      await comeBack(page);
      expect((await ask.session('Присед')).status === 'active', 'the workout ended after half an hour');
    });

    await step('three hours: the workout is finished by itself, and the phone taken out again shows the result', async () => {
      // Time that has passed.
      await server.rows(`update workout_sessions set started_at = started_at - interval '2 hours 30 minutes' where id = $1`, [(await ask.session('Присед')).id]);
      await minutePasses();
      const session = await ask.session('Присед');
      same([session.status, session.auto_completed], ['completed', true], 'the workout forgotten for three hours');
      // The app was open all the time: the phone tells it that it is on the screen again.
      await page.evaluate(`document.dispatchEvent(new Event('visibilitychange'))`);
      for (const text of ['Вы сделали это!', 'Автоматически завершена через 3 часа', '03:10:', '480 кг', '60 кг × 8']) await page.seeText(text);
      await look();
      same(await reminders(session.id), [], 'the reminders of a finished workout');
    });

    await step('«Главная»: the day is «Выполнена», «Результат» says the same after the app is opened again', async () => {
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
      await page.reload();
      await page.see('.workout-done');
      await page.seeText('480');
      await page.click('.workout-done .workout-btn');
      await page.seeText('Автоматически завершена через 3 часа');
      await page.seeText('480 кг');
    });
  }),

  journey('Т25', 'исправить прошедшую тренировку: другая дата, вес и забытая галочка', async ({ page, step, look, open, server, person }) => {
    let ask;
    // A week back: always another week of the statistics.
    const wasDone = daysFromToday(-7);
    const written = `${wasDone.getDate()} ${MONTHS[wasDone.getMonth()]} ${wasDone.getFullYear()}`;

    await step('a finished workout: the first set is ticked, the second only typed', async () => {
      await register(page, open, person);
      ask = asked(server, await idOf(server, person));
      await createProgram(page, 'Ноги', [{ name: 'Присед', exercise: SQUAT, reps: [10, 8] }, { name: 'Жим', exercise: BENCH, reps: 8 }]);
      await startToday(page);
      await recordSet(page, 0, '40');
      await page.fill(WEIGHT, '50', { nth: 1 });
      await finish(page);
      await page.seeText('400');
    });

    await step('«Результат» → «Изменить дату и веса»: the sets as they were recorded', async () => {
      await page.click('.workout-done .workout-btn');
      await page.seeText('400 кг');
      await page.click('text=Изменить дату и веса');
      same(await page.evaluate(`window.__smoke.find('.completed-editor-set input').map((field) => field.type === 'checkbox' ? field.checked : field.value)`), ['40', '10', true, '50', '', false], 'the editor');
      await look();
    });

    await step('a day that has not come is refused, a ticked set without repetitions too, and nothing is saved', async () => {
      await page.pick('.completed-results-date input', iso(daysFromToday(1)));
      await page.click('text=Сохранить изменения');
      await page.seeText('Выберите сегодняшнюю или более раннюю дату.');
      await page.pick('.completed-results-date input', iso(wasDone));
      await page.click('.completed-editor-completion input', { nth: 1 });
      await page.pick('.completed-editor-set input[inputmode="numeric"]', '', { nth: 1 });
      await page.click('text=Сохранить изменения');
      await page.seeText('Чтобы отметить подход выполненным, укажите количество повторений.');
      same(await ask.sets('Присед'), [[40, 10, true], [50, null, false]], 'the sets before saving');
    });

    await step('a week earlier, 45 kg instead of 40 and the second set ticked: the result is counted anew', async () => {
      await page.fill('.completed-editor-set input[inputmode="numeric"]', '8', { nth: 1 });
      await page.fill('.completed-editor-set input[inputmode="decimal"]', '45');
      await look();
      await page.click('text=Сохранить изменения');
      // Defect (reported): «Изменения сохранены.» does not appear when the date was changed too, only when it was not.
      await page.gone('.completed-results-save-button');
      // 45 × 10 + 50 × 8. The best set is by the estimated maximum: 50 × 8.
      for (const text of ['850 кг', '50 кг × 8', written, 'По плану:']) await page.seeText(text);
      same(await ask.sets('Присед'), [[45, 10, true], [50, 8, true]], 'the corrected sets');
      same((await server.rows('select completed_on::text as day from workout_sessions where id = $1', [(await ask.session('Присед')).id]))[0].day, iso(wasDone), 'the corrected day');
    });

    await step('one more correction, without a new date, says «Изменения сохранены.»', async () => {
      await page.click('text=Изменить дату и веса');
      await page.fill('.completed-editor-set input[inputmode="decimal"]', '46');
      await page.click('text=Сохранить изменения');
      await page.seeText('Изменения сохранены.');
      // 46 × 10 + 50 × 8.
      await page.seeText('860 кг');
      await look();
    });

    await step('after the app is opened again «Главная» has the new tonnage, «Результат» the new day', async () => {
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
      await page.reload();
      await page.see('.workout-done');
      await page.seeText('860');
      // Defect (reported): the dot of the calendar and the card «Выполнена» stay on the planned day,
      // the day the person has just entered reads «Нет тренировки».
      await page.click('.workout-done .workout-btn');
      for (const text of ['860 кг', written]) await page.seeText(text);
      await look();
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
    });

    await step('«Статистика»: the workout left this week and stands in the last one with 860 kg', async () => {
      await page.click(tab('Статистика'));
      await page.click('.statistics-tabs button', { nth: 1 });
      await page.click('text=Неделя');
      await page.seeText('В этом периоде пока нет тренировок');
      await page.click('text=Предыдущий период');
      for (const text of ['Присед', '860 кг', '50 кг × 8']) await page.seeText(text);
      await look();
    });
  }),

  journey('Т26', 'увидеть прерванную тренировку', async ({ page, step, look, open, server, person }) => {
    let ask;
    await step('a workout goes, one set is recorded', async () => {
      await register(page, open, person);
      ask = asked(server, await idOf(server, person));
      await createProgram(page, 'Ноги', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }, { name: 'Жим', exercise: BENCH, reps: 8 }]);
      await startToday(page);
      await recordSet(page, 0, '60');
      await eventually(page, () => ask.sets('Присед'), [[60, 8, true], [null, null, false]], 'the recorded set');
    });

    await step('the server aborts it: the phone taken out again shows «Тренировка прервана» with what was done', async () => {
      // Another party: what the server function abandon_workout does. No screen of the app calls it.
      const { id } = await ask.session('Присед');
      await server.rows(`update workout_sessions set status = 'abandoned', ended_at = now(), active_duration_seconds = greatest(active_duration_seconds, floor(extract(epoch from now() - started_at))::int), updated_at = now() where id = $1`, [id]);
      await server.rows(`update scheduled_workouts set status = 'skipped' where id = (select scheduled_workout_id from workout_sessions where id = $1)`, [id]);
      await page.evaluate(`document.dispatchEvent(new Event('visibilitychange'))`);
      for (const text of ['Тренировка прервана', 'Присед', 'Пропущена', 'Выполнено подходов 1']) await page.seeText(text);
      await look();
      await page.click('text=На главную');
      await page.see('.app-bottom-nav');
    });

    await step('«Главная»: the day reads «Пропущена» without a dot, the next workout stays in the plan, the sets are kept', async () => {
      const kept = async () => {
        await page.seeText('Пропущенная тренировка');
        await page.see(`.day[aria-label^="${dayLabel(new Date())}"]`);
        await page.until(async () => (await page.count(`.day.workout[aria-label^="${dayLabel(new Date())},"]`)) === 0, 'the dot of the aborted day to go');
      };
      await kept();
      await page.reload();
      await page.see('.app-bottom-nav');
      await kept();
      await look();
      expect((await ask.day('Жим')).status === 'scheduled', 'the next workout left the plan');
      same(await ask.sets('Присед'), [[60, 8, true], [null, null, false]], 'the sets of the aborted workout');
    });
  }),

  // «Начать» while another workout runs: not a dead end, but a choice. The other one is never «Пропущена»: with a
  // set marked ✓ it is finished, without one it goes back to the plan (#293), an empty one-off workout is finished.
  journey('Т29', 'начать тренировку, пока идёт другая: завершить ту с подходами, вернуть пустую в план, закрыть пустую разовую', async ({ page, step, look, open, server, person }) => {
    let ask;
    let me;
    const FINISHED = 'Она завершится с тем, что уже записано.';
    const RETURNED = 'В ней нет отмеченных подходов, она вернётся в план.';
    const ONE_OFF = 'В ней нет отмеченных подходов, она сохранится как выполненная.';
    /** Главная: the page of this workout on the card of today, whose button is not «Результат». */
    const openToday = async (name) => {
      await page.click(tab('Главная'));
      const shown = `(document.querySelector('.workout-carousel-slide:not([aria-hidden])') ?? document.querySelector('.date-card'))?.querySelector('.summary-col.workout h3')?.innerText`;
      await page.until(async () => {
        if ((await page.evaluate(shown)) === name) return true;
        await page.evaluate(`(() => { const dots = [...document.querySelectorAll('.workout-carousel-dot')]; const at = dots.findIndex((dot) => dot.classList.contains('active') || dot.getAttribute('aria-current')); dots[(at + 1) % dots.length]?.click(); })()`);
        await new Promise((resolve) => { setTimeout(resolve, 500); });
        return false;
      }, `«${name}» on the card of today`, 20000);
      await page.click(`${(await page.count('.workout-carousel')) ? '.workout-carousel-slide:not([aria-hidden]) ' : ''}.summary-col.workout .workout-btn`, { timeout: 15000 });
      await page.see('text=К тренировке');
      await page.seeText(name);
    };
    const refused = async (name, line) => {
      await openToday(name);
      server.expectRefusal(/Another workout is already active/);
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.seeText('Уже идёт другая тренировка');
      await page.seeText(line);
    };
    const finishAndStart = async (exercise) => {
      await page.click('text=Завершить её и начать эту');
      await page.see('.workout-pause-button');
      await page.gone('.workout-interrupt-confirm');
      await page.seeText(exercise);
    };
    const toToday = async (name) => {
      await page.click(tab('Главная'));
      await chooseDay(page, new Date(`${(await ask.day(name)).day}T12:00:00`));
      await page.seeText(name);
      await page.click('.home-edit-day');
      await page.click('button=Сегодня');
      await page.click('.home-schedule-primary');
      await page.click('.home-schedule-option:not(.primary)');
      await page.gone('.home-schedule-card');
      await page.until(async () => (await ask.day(name)).day === iso(new Date()), `«${name}» to move to today`);
    };
    /** «name: session, plan» of the three workouts. */
    const state = async () => Promise.all(['Присед', 'Жим', 'Тяга'].map(async (name) => `${name}: ${(await ask.session(name))?.status ?? 'no session'}, ${(await ask.day(name)).status}`));

    await step('«Присед» goes with one set recorded, and the person leaves it on pause', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Три тренировки', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }, { name: 'Жим', exercise: BENCH, reps: 8 }, { name: 'Тяга', exercise: DEADLIFT, reps: 10 }]);
      await startToday(page);
      await recordSet(page, 0, '60');
      await eventually(page, () => ask.sets('Присед'), [[60, 8, true], [null, null, false]], 'the recorded set');
      await leave(page, 'Поставить на паузу');
      await page.seeText('На паузе');
      await toToday('Жим');
    });

    await step('«Начать» of «Жим» asks; «Перейти к текущей тренировке» opens «Присед», nothing has changed', async () => {
      await refused('Жим', FINISHED);
      await look();
      await page.click('.workout-interrupt-confirm .primary');
      await page.seeText('Тренировка на паузе');
      same(await state(), ['Присед: active, scheduled', 'Жим: no session, scheduled', 'Тяга: no session, scheduled'], 'the workouts');
      await page.click('text=Вернуться на главную');
    });

    await step('«Завершить её и начать эту»: «Жим» runs, «Присед» is finished with its set', async () => {
      await refused('Жим', FINISHED);
      await finishAndStart(BENCH);
      same(await state(), ['Присед: completed, completed', 'Жим: active, scheduled', 'Тяга: no session, scheduled'], 'the workouts');
      same(await ask.sets('Присед'), [[60, 8, true], [null, null, false]], 'the sets of the finished workout');
      await leave(page, 'Выйти без паузы');
    });

    await step('«Главная»: «Присед» is «Выполнена», and its result has the 480 kg, also after a reload', async () => {
      await page.reload();
      await page.click(tab('Главная'));
      await page.until(async () => (await page.count('.workout-done')) > 0, 'the done workout on the card');
      await page.click('text=Тренировка 1 из 2');
      await page.click('.workout-carousel-slide:not([aria-hidden]) .workout-done .workout-btn', { timeout: 15000 });
      await page.seeText('Присед');
      await page.seeText('480 кг');
      await look();
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
    });

    await step('«Жим» has no set marked: «Начать» of «Тяга» puts it back in the plan', async () => {
      await toToday('Тяга');
      await refused('Тяга', RETURNED);
      await look();
      await finishAndStart(DEADLIFT);
      same(await state(), ['Присед: completed, completed', 'Жим: no session, scheduled', 'Тяга: active, scheduled'], 'the workouts');
      await finish(page);
    });

    await step('an empty «Разовая тренировка» runs; «Жим» is started later and finishes it', async () => {
      await page.click(tab('Главная'));
      await page.click('text=Разовая тренировка');
      await page.seeText('Пока нет упражнений.');
      await leave(page, 'Выйти без паузы');
      await refused('Жим', ONE_OFF);
      await finishAndStart(BENCH);
      same(await state(), ['Присед: completed, completed', 'Жим: active, scheduled', 'Тяга: completed, completed'], 'the workouts');
      same(await server.rows('select ws.status, sw.status as plan from workout_sessions ws join scheduled_workouts sw on sw.id = ws.scheduled_workout_id where sw.standalone_owner_id = $1', [me]), [{ status: 'completed', plan: 'completed' }], 'the one-off workout');
    });
  }),

  // There is no button that deletes a whole workout. The walk is what a person does instead, and on
  // every screen it passes it looks for such a button: the day one appears, this journey says so.
  journey('Т27', 'убрать тренировку целиком: кнопки нет, остаются удаление подходов и упражнений и «Пропустить»', async ({ page, step, look, open, server, person }) => {
    let ask;
    let me;
    const noDeleting = async (where) => {
      const found = await page.evaluate(`window.__smoke.find('button, a, [role="menuitem"]').map((el) => (el.getAttribute('aria-label') || el.innerText).replace(/\\s+/g, ' ').trim()).filter((name) => /(удалить|убрать|отменить|стереть).*тренировк/i.test(name) || /^удалить$/i.test(name))`);
      same(found, [], `the buttons that delete a workout on ${where}`);
    };

    await step('a workout goes with one set recorded', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      ask = asked(server, me);
      await createProgram(page, 'Ноги и грудь', [{ name: 'Присед', exercise: SQUAT, reps: [8, 6] }, { name: 'Жим', exercise: BENCH, reps: 8 }]);
      await page.click(tab('Главная'));
      await page.click('.home-edit-day');
      await page.seeText('Редактирование тренировки');
      await noDeleting('the sheet of the pencil');
      await page.click('.home-schedule-close');
      await page.gone('.home-schedule-card');
      await page.click('.workout-btn');
      await page.see('text=К тренировке');
      await noDeleting('the plan of the workout');
      await begin(page);
      await recordSet(page, 0, '60');
    });

    await step('the running workout: a set goes by its bin, the exercise by its menu after a question', async () => {
      await noDeleting('the running workout');
      await page.click('.exercise-set-delete', { nth: 1 });
      await eventually(page, () => ask.sets('Присед'), [[60, 8, true]], 'the second set to go');
      // The phone's own question; first the person says «Отмена», then «ОК».
      await page.evaluate(`window.confirm = (question) => { window.__question = question; return false; }`);
      await page.click('.exercise-card-more');
      await noDeleting('the menu of the exercise');
      await page.click('text=Удалить упражнение');
      expect((await page.evaluate('window.__question'))?.includes(`Удалить упражнение «${SQUAT}»`), 'a recorded exercise goes without a question');
      same(await ask.sets('Присед'), [[60, 8, true]], 'the sets after «Отмена»');
      await page.evaluate('window.confirm = () => true');
      await page.click('text=Удалить упражнение');
      await page.seeText('Пока нет упражнений.');
      await eventually(page, () => ask.sets('Присед'), [], 'the exercise to go with its set');
      await look();
    });

    await step('the emptied workout can only be finished: it stays in the calendar as «Выполнена»', async () => {
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.seeText('В тренировке нет упражнений.');
      await page.click('text=Изменить дату и веса');
      await noDeleting('the result with its editor');
      await look();
      await page.click('.completed-reference-done');
      await page.see('.workout-done');
      await noDeleting('«Главная» with a done workout');
      await page.see(`.day.workout[aria-label^="${dayLabel(new Date())},"]`);
    });

    await step('a planned workout: «График» → «Пропустить» takes it off the calendar', async () => {
      const planned = new Date(`${(await ask.day('Жим')).day}T12:00:00`);
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-heading strong');
      await page.click('text=График');
      // The done workout is folded into the history of the schedule: the first row is the planned one.
      await page.click('.owned-schedule-row-head');
      await noDeleting('the schedule');
      await page.click('.owned-schedule-action.danger');
      await page.seeText('Пропустить «Жим»?');
      await page.click('.workout-order-submit');
      await page.until(async () => (await ask.day('Жим')).status === 'skipped', 'the workout to be skipped');
      await look();
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.click(tab('Главная'));
      await page.see('.days');
      const months = (planned.getFullYear() - new Date().getFullYear()) * 12 + planned.getMonth() - new Date().getMonth();
      for (let turn = 0; turn < months; turn += 1) await page.click('button[aria-label="Следующий месяц"]');
      await page.see(`.day[aria-label^="${dayLabel(planned)}"]`);
      expect(await page.count(`.day.workout[aria-label^="${dayLabel(planned)},"]`) === 0, 'the skipped workout keeps its dot');
    });
  }),
];
