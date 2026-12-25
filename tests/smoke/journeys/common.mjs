// What every journey of the tester shares (issue #213): how a path is named, how a person is
// registered, how a program is built. The journeys themselves stand next to this file, one file a
// section of docs/user-journeys.md; tests/smoke/journeys.mjs gathers them.
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
export const APP = '/tests/ui/app.html';
export const tab = (name) => `.app-nav-item[aria-label="${name}"]`;
// `path` is the number of the path in docs/user-journeys.md: the list of everything a person can
// set out to do. A journey that is walked here is ticked there. A journey that walks several
// paths in one go names them all, in the order it walks them.
export const journey = (path, name, run) => { const paths = [path].flat(); return { path: paths[0], paths, name: `Путь ${paths.join(', ')}: ${name}`, stand: 'journeys', warmup: APP, run }; };

export const expect = (ok, what) => { if (!ok) throw new Error(what); };
export const same = (actual, wanted, what) => expect(JSON.stringify(actual) === JSON.stringify(wanted), `${what}: wanted ${JSON.stringify(wanted)}, got ${JSON.stringify(actual)}`);
export const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const daysFromToday = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date; };
export const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const dayLabel = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

/** A new person opens the app for the first time and makes an account. */
/** «Завершить» of a running workout and the answer to «Завершить?» (#315). */
export async function finishWorkout(page) {
  await page.click('text=Завершить');
  await page.click('.workout-finish-confirm .primary');
}

export async function register(page, open, person) {
  await open(APP);
  await page.click('text=Регистрация');
  await page.fill('input[type=text]', person.name);
  await page.fill('input[type=email]', person.email);
  await page.fill('input[type=password]', person.password);
  await page.click('.auth-submit');
  await page.see('.app-bottom-nav');
}

/**
 * In the library of exercises: find one by its name and tick it. The row is the one that carries
 * exactly this name: «Приседания» is not «Приседания на BOSU».
 * A movement done with several implements is one row (#178): found by its name, it is the classic
 * card of the movement. `typed`: what the person types when it is not the name, say the name the card
 * had: «Румынская тяга с гантелями» leaves the row «Румынская тяга», and it is the card with dumbbells.
 */
export async function tickExercise(page, name, { typed = name } = {}) {
  await page.fill('input[type=search]', typed);
  const index = await page.until(async () => {
    const found = await page.evaluate(`window.__smoke.find('.exercise-library-row').findIndex((row) => (row.querySelector('strong')?.textContent ?? '').replace(/\\s+/g, ' ').trim() === ${JSON.stringify(name)})`);
    return found >= 0 ? found + 1 : 0;
  }, `the exercise «${name}» in the library`);
  await page.click('.exercise-library-row', { nth: index - 1 });
}

/** Тренировки → Создать: a program of the given workouts, one exercise each, that starts today. */
export async function createProgram(page, name, workouts) {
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
export async function chooseDay(page, date) {
  const today = new Date();
  const months = (date.getFullYear() - today.getFullYear()) * 12 + date.getMonth() - today.getMonth();
  for (let turn = 0; turn < months; turn += 1) await page.click('button[aria-label="Следующий месяц"]');
  await page.click(`.day.workout[aria-label^="${dayLabel(date)},"]`);
}
