// The paths of the section «Программы» (П) of docs/user-journeys.md that take two people:
// a program is handed over by a link. The other paths of the section are in programs.mjs.
import path from 'node:path';
import { root, APP, tab, journey, expect, same, register, tickExercise } from './common.mjs';

/** The clipboard belongs to the phone: here its place is taken to read what the app puts there. */
const watchClipboard = (page) => page.evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } })`);
const copied = (page) => page.until(() => page.evaluate('window.__copied'), 'the link to be copied');
const pictured = (page, selector, what) => page.until(() => page.evaluate(`(() => { const img = document.querySelector(${JSON.stringify(selector)}); return Boolean(img?.complete && img.naturalWidth); })()`), what);

const PROGRAM = { name: 'Программа для друга', description: 'Ноги два раза.' };
const SQUAT = 'Приседания со штангой на плечах';
/** The program as its owner has it in the database: whole, with a photo in the owner's own folder. */
const owned = (server, who) => server.rows(`select p.name, p.description, p.training_place as place, p.cycle_repeat_count as cycles, (p.cover_path like u.id::text || '/%') as own_cover, w.name as workout, e.exercise_name_snapshot as exercise, s.reps
  from programs p join auth.users u on u.id = p.owner_id join program_weeks pw on pw.program_id = p.id join program_workouts w on w.week_id = pw.id join program_workout_exercises e on e.workout_id = w.id
  join program_exercise_sets s on s.workout_exercise_id = e.id where u.email = $1`, [who.email]);
const WHOLE = [{ ...PROGRAM, place: 'Дом', cycles: 2, own_cover: true, workout: 'Ноги', exercise: SQUAT, reps: 8 }];

/** Somebody builds a program with a photo and opens it from «Мои». */
async function buildProgram(page, open, person) {
  await register(page, open, person);
  await page.click(tab('Тренировки'));
  await page.click('.training-create-compact');
  await page.fill('.program-auto-textarea', PROGRAM.name);
  await page.fill('.program-description-textarea', PROGRAM.description);
  await page.attach('.program-cover-picker-input', path.join(root, 'public/assets/program-fullbody-example.webp'));
  await page.click('text=Применить кадр');
  await page.see('.program-cover.has-image img');
  await page.choose('select', 'Дом');
  await page.click('.create-program-next');
  await page.click('.cycle-add-workout');
  await page.fill('.cycle-workout-name-input', 'Ноги');
  await page.click('.program-workout-add-exercise:not(.program-workout-add-superset)');
  await tickExercise(page, SQUAT);
  await page.click('.create-program-next');
  await page.fill('input[type=number]', '8');
  await page.click('.create-program-next');
  await page.click('.create-program-next');
  await page.click('.cycle-repeat-stepper button', { nth: 1 });
  await page.click('text=Сохранить и начать позже');
  await page.click('button=Мои');
  await page.click('.program-list-card-heading strong');
  await page.seeText(PROGRAM.description);
}
// Somebody opens the app, or a link to it, on a phone where it is new to them, and makes an account.
const registerOn = (that, open, address, who) => register(that, () => open(address, that), who);

export const journeys = [
  journey(['П15', 'П16'], 'поделиться программой, а другому человеку принять её по ссылке; отозвать ссылку', async ({ page, step, look, open, server, person, newPerson, phone }) => {
    const friend = { ...newPerson(), name: 'Борис' };
    const links = [];
    let his;
    const codes = async () => (await server.rows(`select s.code::text as code from program_shares s join auth.users u on u.id = s.owner_id where u.email = $1 and s.revoked_at is null order by s.created_at`, [person.email])).map((row) => row.code);

    await step('somebody has a program with a photo', async () => {
      await buildProgram(page, open, person);
      same(await owned(server, person), WHOLE, 'the program of the sender');
    });

    await step('П15: «Поделиться программой» → «+ Создать ссылку»: the link is copied and listed', async () => {
      await watchClipboard(page);
      await page.click('.program-share-trigger');
      await page.click('text=+ Создать ссылку');
      await page.seeText('Ссылка скопирована.');
      await page.seeText('Действующие ссылки');
      links.push(await copied(page));
      same(await page.evaluate(`document.querySelector('.program-share-link-card input').value`), links[0], 'the link in the list');
      same([new URL(links[0]).searchParams.get('program_share')], await codes(), 'the code of the link');
      await look();
    });

    await step('the sheet opened again still has the link, «Копировать» hands it over once more', async () => {
      await page.click('.program-share-sheet button[aria-label="Закрыть"]');
      await page.gone('.program-share-sheet');
      await page.evaluate('window.__copied = null');
      await page.click('.program-share-trigger');
      await page.click('text=Копировать');
      same(await copied(page), links[0], 'the copied link');
      await page.evaluate('window.__copied = null');
      await page.click('text=+ Создать ссылку');
      links.push(await copied(page));
      expect(links[1] !== links[0], 'the second link is the first one');
      await page.until(async () => (await page.count('.program-share-link-card')) === 2, 'both links in the list');
    });

    await step('П16: a friend without an account opens the link: after the registration the invitation is there', async () => {
      his = await phone();
      // The app of the stand is at its own address; the link brings its question to it.
      await registerOn(his, open, APP + new URL(links[0]).search, friend);
      await his.seeText('Вам поделились программой');
      for (const text of [PROGRAM.name, `Отправитель: ${person.name}`, PROGRAM.description, '1 тренировка', '2 цикла']) await his.seeText(text);
      await his.click('text=Принять программу');
      await his.see('.program-detail-phone');
      await his.seeText(PROGRAM.name);
      await pictured(his, '.program-detail-cover img', 'the cover of the received program');
      same(await owned(server, friend), WHOLE, 'the copy of the friend, its photo in his own folder');
    });

    await step('the program is in his «Мои» with the photo, also after the app is opened again; it can be started', async () => {
      await his.reload();
      // The link is used up: the app opens as always.
      await his.see('.app-nav-item[aria-label="Главная"][aria-current="page"]');
      await his.click(tab('Тренировки'));
      await his.click('text=Мои программы');
      await his.click('button=Мои');
      await his.seeText(PROGRAM.name);
      await pictured(his, '.catalog-program-cover-image img', 'the cover in the list');
      await his.click('.program-list-card-heading strong');
      await his.click('#owned-workouts-tab');
      await his.click('.catalog-workout-head');
      await his.seeText(SQUAT);
      await his.see('button=Начать программу');
    });

    await step('П15: «Отозвать»: the link leaves the list and opens nothing any more', async () => {
      const at = await page.until(async () => (await page.evaluate(`[...document.querySelectorAll('.program-share-link-card input')].findIndex((el) => el.value === ${JSON.stringify(links[0])})`)) + 1, 'the first link in the list');
      await page.click('.program-share-link-card .danger', { nth: at - 1 });
      await page.seeText('Ссылка отозвана.');
      await page.until(async () => (await page.count('.program-share-link-card')) === 1, 'one link to be left');
      await look();
      same(await codes(), [new URL(links[1]).searchParams.get('program_share')], 'the links in the database');
      await his.click('text=Назад');
      await his.click('text=Получить');
      await his.fill('#received-program-code', links[0]);
      server.expectRefusal(/Invitation not found or expired/);
      await his.click('text=Открыть приглашение');
      await his.seeText('Приглашение не найдено или срок ссылки истёк.');
    });

    await step('what was received by the revoked link stays', async () => {
      await his.reload();
      await his.click(tab('Тренировки'));
      await his.click('text=Мои программы');
      await his.click('button=Мои');
      await his.seeText(PROGRAM.name);
      await pictured(his, '.catalog-program-cover-image img', 'the cover in the list');
      same(await owned(server, friend), WHOLE, 'the copy of the friend');
    });
  }),

  journey('П16', 'вставить полученную ссылку в «Получить» и принять программу', async ({ page, step, open, server, person, newPerson, phone }) => {
    const third = { ...newPerson(), name: 'Вера' };
    let link;

    await step('somebody makes a link to a program', async () => {
      await buildProgram(page, open, person);
      await watchClipboard(page);
      await page.click('.program-share-trigger');
      await page.click('text=+ Создать ссылку');
      link = await copied(page);
    });

    await step('П16: another person pastes the link into «Получить» → «Открыть приглашение»', async () => {
      const hers = await phone();
      await registerOn(hers, open, APP, third);
      await hers.click(tab('Тренировки'));
      await hers.click('text=Получить');
      await hers.fill('#received-program-code', 'привет');
      await hers.click('text=Открыть приглашение');
      await hers.seeText('Вставьте корректную ссылку или код приглашения.');
      await hers.fill('#received-program-code', link);
      await hers.click('text=Открыть приглашение');
      await hers.click('text=Принять программу');
      await hers.see('.program-detail-phone');
      await hers.seeText(PROGRAM.name);
      same(await owned(server, third), WHOLE, 'the copy of the third person');
    });

    await step('the sender opens the own link: it is meant for somebody else', async () => {
      await page.click('.program-share-sheet button[aria-label="Закрыть"]');
      await page.click('text=Назад');
      await page.click('text=Получить');
      await page.fill('#received-program-code', link);
      await page.click('text=Открыть приглашение');
      await page.seeText('Это ваша собственная программа');
      expect(await page.count('text=Принять программу') === 0, 'the own program is offered to be accepted');
    });
  }),
];
