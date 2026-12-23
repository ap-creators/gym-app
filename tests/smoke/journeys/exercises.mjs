// The paths of the section «Упражнения» (У) of docs/user-journeys.md.
import { tab, journey, same, register, tickExercise } from './common.mjs';

export const journeys = [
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
