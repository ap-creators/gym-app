// What the tester walks through (issue #213). A scenario is what a person does on one stand:
// `open` an address of the stand, then named steps of taps and checks.
//   page.click('text=Начать')   a tap where the finger would land; fails when the button is
//                               missing, disabled or covered by something else
//   page.fill(target, value)    typing into a field
//   page.choose(target, option) an option of a drop-down list, by its text or its number
//   page.see / page.gone        waits until it is shown or has gone
//   page.seeText('…')           the words are somewhere on the screen
// After every action the tester itself looks for a white screen, «Что-то пошло не так» and
// errors in the console: a scenario need not check for them.
//
// The stands are described in tests/ui/README.md. A new screen or flow gets a scenario here.

export const stands = {
  app: 'tests/ui/app.vite.config.mjs',
  workout: 'tests/ui/workout.vite.config.mjs',
  programs: 'tests/ui/vite.config.mjs',
  journeys: 'tests/ui/journeys.vite.config.mjs',
};

const APP = '/tests/ui/app.html';
const WORKOUT = '/tests/ui/workout.html';
const PROGRAMS = '/tests/ui/index.html';
const tab = (name) => `.app-nav-item[aria-label="${name}"]`;

const app = (name, run) => ({ name: `Приложение: ${name}`, stand: 'app', warmup: APP, run });
const workout = (name, run) => ({ name: `Тренировка: ${name}`, stand: 'workout', warmup: `${WORKOUT}?exercises=2&sets=2`, run });
const programs = (name, run) => ({ name: `Программы: ${name}`, stand: 'programs', warmup: `${PROGRAMS}?screen=your-programs`, run });

export const scenarios = [
  // ---- The whole app on an empty account: every screen opens and its controls answer.
  app('пять вкладок нижнего меню', async ({ page, step, open }) => {
    await step('open the app', async () => { await open(APP); await page.see('.app-bottom-nav'); });
    for (const name of ['Тренировки', 'Статистика', 'Питание', 'Спортпит', 'Главная']) {
      await step(`tab «${name}»`, async () => { await page.click(tab(name)); await page.see(`.app-nav-item.active[aria-label="${name}"]`); });
    }
  }),
  app('главная и календарь', async ({ page, step, open }) => {
    await step('open the app', async () => { await open(APP); await page.see('text=Открыть меню'); });
    await step('next and previous month', async () => { await page.click('text=Следующий месяц'); await page.click('text=Предыдущий месяц'); await page.click('text=Предыдущий месяц'); await page.click('text=Следующий месяц'); });
    await step('another day', async () => { await page.click('.day:not(.out):not(.selected)'); await page.see('.day.selected'); });
    await step('banner dots', async () => { await page.click('text=Баннер 2'); await page.see('.dot.active[aria-label="Баннер 2"]'); });
  }),
  app('боковое меню и его экраны', async ({ page, step, open }) => {
    await step('open the menu', async () => { await open(APP); await page.click('text=Открыть меню'); await page.see('.drawer-link'); await page.gone('.app-bottom-nav'); });
    for (const link of ['Подписка', 'Настройки', 'Политика конфиденциальности', 'Поддержка', 'Частые вопросы', 'Оценить приложение']) {
      await step(`«${link}» and back`, async () => {
        await page.click(`text=${link}`);
        await page.gone('.drawer-link');
        await page.click('text=Назад');
        // The way back from a menu screen reopens the menu.
        await page.see('.drawer-link');
      });
    }
    await step('close the menu', async () => { await page.click('.close-button'); await page.see('.app-bottom-nav'); });
  }),
  app('личный кабинет и настройки', async ({ page, step, open }) => {
    await step('open the account', async () => { await open(APP); await page.click('text=Профиль'); await page.seeText('Личный кабинет'); });
    await step('settings and back', async () => { await page.click('text=Настройки'); await page.gone('text=Выйти из аккаунта'); await page.click('text=Назад'); await page.seeText('Личный кабинет'); });
    await step('back to home', async () => { await page.click('text=Назад'); await page.see('.app-bottom-nav'); });
    await step('the form of personal data', async () => { await page.click('text=Профиль'); await page.click('text=Редактировать личные данные'); await page.see('text=Сохранить'); });
  }),
  app('вкладки «Тренировок»', async ({ page, step, open }) => {
    await step('open «Тренировки»', async () => { await open(APP); await page.click(tab('Тренировки')); await page.see('text=Рекомендации'); });
    for (const name of ['Каталог', 'Упражнения', 'Мои программы', 'Получить', 'Пройденные', 'Рекомендации']) {
      await step(`upper tab «${name}»`, async () => { await page.click(`text=${name}`); await page.see('.app-bottom-nav'); });
    }
    await step('«Упражнения»: base and own', async () => { await page.click('text=Упражнения'); await page.click('text=Мои упражнения'); await page.click('text=База'); await page.click('text=Фильтры'); });
  }),
  app('статистика: разделы и периоды', async ({ page, step, open }) => {
    await step('open «Статистика»', async () => { await open(APP); await page.click(tab('Статистика')); await page.see('text=Избранное'); });
    for (const name of ['Тренировки', 'Замеры', 'Фото', 'Избранное']) {
      // «Тренировки» is also a tab of the bottom menu: the section switch stands in the screen itself.
      await step(`section «${name}»`, async () => { await page.click(`button:not(.app-nav-item)`, { nth: await sectionIndex(page, name) }); await page.see('.app-bottom-nav'); });
    }
    for (const name of ['Год', 'Неделя', 'Месяц']) await step(`period «${name}»`, async () => { await page.click(`text=${name}`); });
    await step('previous and next period', async () => { await page.click('text=Предыдущий период'); await page.click('text=Следующий период'); });
  }),
  app('питание: калькулятор, рецепты и рационы', async ({ page, step, open }) => {
    await step('open «Питание»', async () => { await open(APP); await page.click(tab('Питание')); await page.see('text=Калькулятор КБЖУ'); });
    await step('fill the calculator', async () => {
      await page.click('text=Женский');
      await page.fill('.nutrition-content input[type="number"]', '30', { nth: 0 });
      await page.fill('.nutrition-content input[type="number"]', '170', { nth: 1 });
      await page.fill('.nutrition-content input[type="number"]', '65', { nth: 2 });
      await page.choose('.nutrition-content select', 1);
      await page.click('text=Поддержание');
    });
    await step('calculate', async () => { await page.click('.nutrition-calc-button'); await page.seeText('ккал'); });
    await step('recipes and meal plans', async () => { await page.click('text=Рецепты'); await page.click('text=Готовые рационы'); await page.click('text=Калькулятор КБЖУ'); });
  }),
  app('спортпит: поиск', async ({ page, step, open }) => {
    await step('open «Спортпит»', async () => { await open(APP); await page.click(tab('Спортпит')); await page.see('text=Поиск спортивного питания'); });
    await step('search', async () => { await page.fill('text=Поиск спортивного питания', 'протеин'); });
  }),

  // ---- An active workout on test data.
  workout('от старта до результата', async ({ page, step, open }) => {
    await step('open a planned workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2&planned=1`); await page.click('text=К тренировке'); });
    await step('start with the timer', async () => { await page.click('text=Начать'); await page.see('.workout-pause-button'); });
    await step('enter weight and reps', async () => { await page.fill('text=Вес, кг', '42,5', { nth: 1 }); await page.fill('text=Повторы', '8', { nth: 1 }); });
    await step('tick the set: the rest starts', async () => { await page.click('text=Подход выполнен'); await page.see('text=Остановить отдых'); });
    await step('longer rest, then stop it', async () => { await page.click('text=+30 сек'); await page.click('text=Остановить отдых'); await page.see('.rest-timer-start'); });
    await step('cancel finishing and continue', async () => {
      await page.click('text=Завершить'); await page.see('.workout-finish-confirm'); await page.seeText('Завершить?');
      await page.click('.workout-finish-confirm .workout-interrupt-confirm-actions button:not(.primary)');
      await page.gone('.workout-finish-confirm'); await page.see('.workout-pause-button');
    });
    await step('finish', async () => { await page.click('text=Завершить'); await page.click('.workout-finish-confirm .primary'); await page.seeText('Вы сделали это!'); });
    await step('the result has the workout', async () => { await page.see('text=Поделиться'); await page.see('text=Изменить дату и веса'); });
  }),
  // «Начать» while another workout runs: a choice instead of a refusal, on both looks at the plan.
  workout('идёт другая тренировка: перейти к ней или завершить её', async ({ page, step, open }) => {
    const refusedStart = async () => { await page.click('text=К тренировке'); await page.click('text=Начать'); await page.seeText('Уже идёт другая тренировка'); await page.gone('.workout-start-choice'); };
    await step('a refused start opens the sheet, «×» leaves the refusal and its button', async () => {
      await open(`${WORKOUT}?exercises=2&sets=2&planned=1&busy=1`);
      await refusedStart();
      await page.click('text=×'); await page.gone('.workout-modal-shell');
      await page.seeText('Сначала завершите её'); await page.see('text=Перейти к текущей тренировке');
    });
    await step('«Начать» asks again, «Перейти к текущей тренировке» opens the running one', async () => {
      await refusedStart();
      await page.click('.workout-interrupt-confirm .primary');
      await page.see('.workout-pause-button'); await page.seeText('Другая тренировка');
    });
    await step('a failed finish stays in the sheet, the next one starts this workout', async () => {
      await open(`${WORKOUT}?exercises=2&sets=2&planned=1&busy=fail`);
      await refusedStart();
      await page.click('text=Завершить её и начать эту'); await page.seeText('Не удалось завершить тренировку.');
      await page.click('text=Завершить её и начать эту');
      await page.see('.workout-pause-button'); await page.gone('.workout-modal-shell'); await page.seeText('Проверка прокрутки');
    });
    for (const [busy, text] of [
      ['1', 'Она завершится с тем, что уже записано.'],
      ['empty', 'В ней нет отмеченных подходов, она вернётся в план.'],
      ['oneoff', 'В ней нет отмеченных подходов, она сохранится как выполненная.'],
      ['unknown', 'Она завершится с тем, что уже записано. Без отмеченных подходов вернётся в план.'],
    ]) await step(`busy=${busy}: the sheet says what becomes of the other workout`, async () => {
      await open(`${WORKOUT}?exercises=2&sets=2&planned=1&busy=${busy}`);
      await refusedStart();
      await page.until(async () => (await page.evaluate("document.querySelector('.workout-interrupt-confirm > p').innerText")) === text, `the line «${text}»`);
    });
    await step('the other workout has just ended: this one starts without a question', async () => {
      await open(`${WORKOUT}?exercises=2&sets=2&planned=1&busy=ended`);
      await page.click('text=К тренировке'); await page.click('text=Начать'); await page.see('.workout-pause-button'); await page.gone('.workout-modal-shell');
    });
    const moveToToday = async () => {
      await open(`${WORKOUT}?exercises=2&sets=2&planned=1&ahead=1&busy=1`);
      await page.click('text=Перенести на сегодня'); await page.click('.workout-date-move-options button');
      await refusedStart();
    };
    await step('after «Перенести на сегодня»: the same sheet, to the running workout', async () => {
      await moveToToday();
      await page.click('text=×'); await page.gone('.workout-modal-shell'); await page.seeText('Сначала завершите её');
      await refusedStart();
      await page.click('text=Перейти к текущей тренировке'); await page.see('.workout-pause-button'); await page.seeText('Другая тренировка');
    });
    await step('after «Перенести на сегодня»: the other one is finished, this one starts', async () => {
      await moveToToday();
      await page.click('text=Завершить её и начать эту'); await page.see('.workout-pause-button'); await page.gone('.workout-modal-shell'); await page.seeText('Проверка прокрутки');
    });
  }),
  workout('отметить выполненной без таймера', async ({ page, step, open }) => {
    await step('open a planned workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2&planned=1`); await page.click('text=К тренировке'); });
    await step('mark as done', async () => { await page.click('text=Отметить выполненной'); await page.seeText('Отметить выполненной?'); });
    await step('confirm the date', async () => { await page.click('.workout-start-choice .primary'); await page.seeText('Вы сделали это!'); });
  }),
  workout('карточка упражнения: информация, история, меню, настройки', async ({ page, step, open }) => {
    await step('open the workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2&previous=1`); await page.see('.exercise-card-title'); });
    await step('exercise information and back', async () => { await page.click('.exercise-card-title'); await page.seeText('Техника выполнения'); await page.click('text=Подробнее'); await page.click('text=Назад'); await page.see('.workout-pause-button'); });
    await step('history: earlier and close', async () => { await page.click('.exercise-card-history'); await page.seeText('История упражнения'); await page.click('text=‹ Раньше'); await page.click('text=×'); await page.gone('.workout-modal-shell'); });
    await step('actions menu', async () => { await page.click('.exercise-card-more'); await page.see('text=Заменить упражнение'); await page.click('text=2 мин'); await page.click('text=×'); await page.gone('.exercise-actions-shell'); });
    // #202, #279, #281: the sheet opens on the stand-ins of the same muscle; after a replacement it offers the way back.
    await step('replace: the stand-ins first, the whole base on its own tab', async () => {
      await page.click('.exercise-card-more'); await page.click('text=Заменить упражнение');
      await page.see('.exercise-library-tabs'); await page.see('.replace-modal input[type=search]'); await page.gone('.replace-modal .exercise-library-filter-row'); await page.seeText('Тестовый жим');
      // #361: a name typed on «Подходящие» finds an exercise of the whole base; cleared, the tab is the plain list again.
      await page.fill('.replace-modal input[type=search]', 'присед'); await page.seeText('Другие упражнения'); await page.seeText('Приседания со штангой'); await page.gone('text=Отжимания от пола'); await page.gone('.replace-modal .exercise-library-filter-row');
      await page.click('.replace-modal .exercise-library-search button'); await page.gone('text=Другие упражнения'); await page.seeText('Отжимания от пола');
      await page.click('text=Все упражнения'); await page.see('.replace-modal input[type=search]'); await page.seeText('Приседания со штангой');
      await page.click('text=Подходящие'); await page.click('.replace-modal .exercise-library-row'); await page.gone('.workout-modal-shell'); await page.seeText('Отжимания от пола');
    });
    await step('replace: «Вернуть» brings the previous exercise back', async () => {
      await page.click('.exercise-card-more'); await page.click('text=Заменить упражнение');
      await page.seeText('Предыдущее упражнение'); await page.click('.replace-previous button'); await page.gone('.workout-modal-shell'); await page.gone('text=Отжимания от пола');
    });
    await step('execution settings', async () => { await page.click('.execution-settings-row'); await page.choose('text=Ширина хвата', 'Широкий'); await page.click('text=Готово'); await page.gone('.workout-modal-shell'); await page.seeText('Широкий'); });
    // #255: the gear of the header hides the «как выполняю» line in every card and brings it back.
    await step('workout settings', async () => {
      await page.click('.workout-session-settings'); await page.seeText('Настройки тренировки');
      await page.click('.workout-settings-row', { nth: 1 }); await page.until(async () => (await page.count('.execution-settings-row')) === 0, 'the lines to hide');
      await page.click('.workout-settings-row', { nth: 1 }); await page.until(async () => (await page.count('.execution-settings-row')) > 0, 'the lines to come back');
      await page.click('text=×'); await page.gone('.workout-modal-shell');
    });
  }),
  workout('добавить подход, разминку и упражнение', async ({ page, step, open }) => {
    await step('open the workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2`); await page.see('.exercise-card-title'); });
    await step('one more set and a warm-up', async () => {
      // The cards below the first one are drawn a moment later.
      await page.until(async () => (await page.count('.exercise-set-check')) === 4, 'the four planned sets');
      const before = 4;
      await page.click('text=+ Подход');
      await page.click('text=+ Разминка');
      await page.until(async () => (await page.count('.exercise-set-check')) === before + 2, 'two more set rows');
    });
    await step('add an exercise to this workout only', async () => {
      await page.click('text=Добавить упражнение');
      await page.fill('text=Название упражнения', 'жим');
      await page.click('.exercise-library-row');
      await page.click('text=Только в эту тренировку');
      await page.until(async () => (await page.count('.exercise-card-title')) === 3, 'the third exercise card');
    });
  }),
  // #289: ✓ on an empty set records what its cells show in grey; with nothing in grey the row itself turns red.
  workout('галочка без ввода: цифры прошлого раза или красная строка', async ({ page, step, open }) => {
    const cells = (row) => page.evaluate(`[...document.querySelectorAll('.exercise-set-row')[${row}].querySelectorAll('input')].map((field) => field.value)`);
    await step('open the workout', async () => { await open(`${WORKOUT}?exercises=1&sets=5&previous=1`); await page.until(async () => (await page.count('.exercise-set-check')) === 5, 'the five planned sets'); });
    await step('tick an empty set: the grey values of the last time are recorded', async () => {
      // The last workout arrives a moment after the cards: ✓ records what the cells show by then.
      await page.until(() => page.evaluate(`document.querySelectorAll('.exercise-set-row')[3]?.querySelector('input').placeholder === '45'`), 'the grey weight of the last time');
      await page.click('.exercise-set-check', { nth: 3 });
      await page.see('text=Остановить отдых');
      await page.until(async () => JSON.stringify(await cells(3)) === JSON.stringify(['45', '6']), 'the weight and the repetitions of the last time in the cells');
      await page.until(async () => (await page.count('.exercise-set-row.done')) === 2, 'the set to be ticked');
    });
    await step('a new set has nothing in grey: its row turns red, the footer says nothing', async () => {
      await page.click('text=+ Подход');
      await page.until(async () => (await page.count('.exercise-set-check:not(:disabled)')) === 6, 'the sixth set');
      await page.click('.exercise-set-check', { nth: 5 });
      await page.see('.exercise-set-row.unfilled');
      await page.gone('.workout-footer-error');
      await page.until(async () => (await page.count('.exercise-set-row.done')) === 2, 'the empty set to stay unticked');
    });
    await step('typing the repetitions takes the mark off, ✓ records the set', async () => {
      await page.fill('input[aria-label="Повторы"]', '7', { nth: 5 });
      await page.gone('.exercise-set-row.unfilled');
      await page.click('.exercise-set-check', { nth: 5 });
      await page.until(async () => (await page.count('.exercise-set-row.done')) === 3, 'the typed set to be ticked');
    });
  }),
  workout('добавить суперсет', async ({ page, step, open }) => {
    await step('open the workout', async () => { await open(`${WORKOUT}?exercises=1&sets=2`); await page.see('.exercise-card-title'); });
    await step('tick two exercises', async () => { await page.click('text=Добавить суперсет'); await page.click('.exercise-library-row', { nth: 0 }); await page.click('.exercise-library-row', { nth: 1 }); });
    await step('rounds and scope', async () => { await page.click('.workout-add-superset-next'); await page.seeText('Новый суперсет'); await page.click('text=Только в эту тренировку'); await page.gone('.workout-modal-shell'); });
  }),
  workout('пауза и продолжение', async ({ page, step, open }) => {
    await step('open the workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2`); await page.see('.workout-pause-button'); });
    await step('pause', async () => { await page.click('.workout-pause-button'); await page.click('text=Поставить на паузу'); await page.seeText('Тренировка на паузе'); });
    await step('continue', async () => { await page.click('text=Продолжить тренировку'); await page.see('.workout-pause-button'); });
  }),
  workout('разовая, пустая и длинная тренировки', async ({ page, step, open }) => {
    await step('a one-off workout', async () => { await open(`${WORKOUT}?exercises=2&sets=2&standalone=1`); await page.see('.exercise-card-title'); await page.click('text=Добавить упражнение'); await page.click('.exercise-library-row'); await page.until(async () => (await page.count('.exercise-card-title')) === 3, 'the added exercise'); });
    await step('a workout without exercises', async () => { await open(`${WORKOUT}?exercises=0`); await page.see('text=Добавить упражнение'); });
    await step('fourteen exercises of six sets', async () => { await open(`${WORKOUT}?exercises=14&sets=6`); await page.until(async () => (await page.count('.exercise-card-title')) === 14, 'fourteen cards'); await page.click('.exercise-card-history', { nth: 13 }); await page.seeText('История упражнения'); });
  }),
  workout('карточки старой базы и тренажёры', async ({ page, step, open }) => {
    await step('own weight and past results', async () => { await open(`${WORKOUT}?exercises=2&sets=2&contract=bodyweight&previous=1`); await page.see('.exercise-card-title'); });
    await step('a machine with characteristics', async () => { await open(`${WORKOUT}?exercises=2&sets=2&contract=1&machines=2&previous=1`); await page.see('.exercise-card-title'); await page.click('.exercise-card-title', { nth: 1 }); await page.click('text=Назад'); await page.see('.workout-pause-button'); });
    await step('a set that fails to save keeps the workout', async () => { await open(`${WORKOUT}?exercises=1&sets=2&save=fail`); await page.click('text=Подход выполнен'); await page.see('.exercise-card-title'); });
  }),

  // ---- Programs and own exercises on test data.
  programs('списки программ', async ({ page, step, open }) => {
    await step('open own programs', async () => { await open(`${PROGRAMS}?screen=your-programs`); await page.see('text=Активные'); });
    await step('«Мои» and a filter by search', async () => { await page.click('text=Мои'); await page.fill('text=Поиск программ', 'кардио'); });
    // The stand has links of the same names above the screen: the tabs are buttons.
    for (const name of ['Пройденные', 'Получить', 'Каталог', 'Рекомендации']) await step(`upper tab «${name}»`, async () => { await page.click(`button=${name}`); });
    await step('filters and sorting', async () => { await page.click('text=Фильтры'); });
  }),
  programs('упражнения: информация и своё упражнение', async ({ page, step, open }) => {
    await step('open exercises', async () => { await open(`${PROGRAMS}?screen=my-exercises`); await page.see('.exercise-library-row'); });
    await step('exercise information and back', async () => { await page.click('.exercise-library-row'); await page.seeText('Техника выполнения'); await page.click('text=Назад к упражнениям'); await page.gone('.training-exercise-page'); });
    await step('own exercises', async () => { await page.click('button=Мои упражнения'); });
    await step('the form of a new exercise', async () => { await page.click('text=Создать своё упражнение'); await page.see('text=Отмена'); await page.click('text=Отмена'); });
  }),
  programs('конструктор программы', async ({ page, step, open }) => {
    await step('open the builder', async () => { await open(`${PROGRAMS}?screen=draft`); await page.see('.create-program-next'); });
    await step('name and details', async () => {
      await page.fill('.program-auto-textarea', 'Сила — проверка', { nth: 0 });
      await page.fill('.program-description-textarea', 'Три тренировки в неделю');
      await page.click('text=Силовой');
      await page.choose('.create-program-phone select, select', 'Дом', { nth: 0 });
    });
    await step('to the workouts', async () => { await page.click('.create-program-next'); });
  }),
];

// The index of a section button among the screen's own buttons, by its text.
async function sectionIndex(page, name) {
  const index = await page.evaluate(`window.__smoke.find('button:not(.app-nav-item)').findIndex((el) => el.innerText.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(name)})`);
  if (index < 0) throw new Error(`no section «${name}»`);
  return index;
}
