// The paths of the section «Питание» (Н) of docs/user-journeys.md.
import { tab, journey, expect, same, register } from './common.mjs';

// The recipes of the stand are the app's own (supabase/schema/recipes.sql). The ready meal plans live
// only in the real database: no file of the repository holds them. The owner fills that catalogue, not
// the person, so the walk puts in two plans of its own; they are test data, not the real plans.
const PHOTO = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=80`;
const meal = (type, title, photo, calories, protein, fat, carbs, ingredients, steps) => ({ type, title, photo: PHOTO(photo), calories, protein, fat, carbs, ingredients, steps });
const PLANS = [
  { slug: 'tester-plan-gain', title: 'Рацион тестировщика: набор', goal: 'Набор', calories: 2800, photo: PHOTO('1543353071-10c8ba85a904'), order: 1, meals: [
    meal('Завтрак', 'Овсянка с бананом', '1517673400267-0251440c45dc', 620, 24, 16, 95, ['100 г овсяных хлопьев', '1 банан'], ['Сварите овсянку.', 'Добавьте банан.']),
    meal('Обед', 'Паста с курицей', '1551183053-bf91a1d81141', 1180, 74, 32, 149, ['140 г пасты', '200 г куриного филе'], ['Отварите пасту.', 'Обжарьте курицу и смешайте.']),
    meal('Ужин', 'Лосось с рисом', '1467003909585-2f8a72700288', 1000, 62, 38, 102, ['200 г лосося', '120 г риса'], ['Запеките лосося.', 'Подайте с рисом.']),
  ] },
  { slug: 'tester-plan-loss', title: 'Рацион тестировщика: похудение', goal: 'Похудение', calories: 1500, photo: PHOTO('1498837167922-ddd27525d352'), order: 2, meals: [
    meal('Завтрак', 'Йогурт с ягодами', '1488477181946-6428a0291777', 400, 30, 10, 47, ['250 г йогурта', '100 г ягод'], ['Смешайте йогурт с ягодами.']),
  ] },
];
const NEW_RECIPE = { slug: 'tester-new-recipe', title: 'Новый рецепт тестировщика' };

/** The catalogue as the owner left it: a walk that stopped halfway leaves nothing behind for the next one. */
async function fillCatalogue(server) {
  await server.rows('delete from recipes where slug = $1', [NEW_RECIPE.slug]);
  for (const plan of PLANS) {
    const [{ id }] = await server.rows(`insert into meal_plans(slug, title, image_url, goal, calories_per_day, sort_order) values ($1, $2, $3, $4, $5, $6)
      on conflict (slug) do update set title = excluded.title returning id`, [plan.slug, plan.title, plan.photo, plan.goal, plan.calories, plan.order]);
    for (const [index, item] of plan.meals.entries()) {
      await server.rows(`insert into meal_plan_meals(meal_plan_id, meal_order, meal_type, title, image_url, calories, protein_g, fat_g, carbs_g, ingredients, steps)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::text::jsonb, $11::text::jsonb) on conflict (meal_plan_id, meal_order) do update set title = excluded.title returning id`,
      [id, index + 1, item.type, item.title, item.photo, item.calories, item.protein, item.fat, item.carbs, JSON.stringify(item.ingredients), JSON.stringify(item.steps)]);
    }
  }
}

const idOf = async (server, person) => (await server.rows('select id from auth.users where email = $1', [person.email]))[0].id;
const names = (page, card) => page.evaluate(`window.__smoke.find('${card} strong').map((title) => title.innerText.trim())`);
const list = (page, card, wanted, what) => page.until(async () => JSON.stringify(await names(page, card)) === JSON.stringify(wanted), `${what}: ${JSON.stringify(wanted)}`);
const pictures = (page, selector) => page.until(() => page.evaluate(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(`${selector} img`)})]; return all.length > 0 && all.every((img) => img.complete && img.naturalWidth > 0) && !document.querySelector(${JSON.stringify(`${selector} .recipe-image-placeholder`)}); })()`), `the picture of ${selector} to load`);
const macros = (page) => page.evaluate(`window.__smoke.find('.recipe-macros strong').map((value) => value.innerText.trim())`);

/** One finger goes from one point of the screen to another. */
async function drag(page, [x1, y1], [x2, y2]) {
  const touch = (type, x, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', x1, y1);
  for (let part = 1; part <= 10; part += 1) await touch('touchMove', x1 + (x2 - x1) * part / 10, y1 + (y2 - y1) * part / 10);
  await touch('touchEnd');
}
/** The screen is pulled down from its top: the wheel «Обновление» turns and goes away, the page itself is not opened again. */
async function pullDown(page) {
  await page.evaluate(`(() => {
    window.scrollTo(0, 0);
    window.__samePage = true;
    window.__wheelTurned = false;
    // The wheel may turn for less than a second: a busy machine would look too late, so the page notes it.
    const wheel = document.querySelector('.pull-refresh-indicator');
    const watch = new MutationObserver(() => { if (wheel.classList.contains('refreshing')) { window.__wheelTurned = true; watch.disconnect(); } });
    watch.observe(wheel, { attributes: true, attributeFilter: ['class'] });
  })()`);
  await page.until(() => page.evaluate('window.scrollY <= 1'), 'the screen to be at its top');
  await drag(page, [200, 320], [200, 560]);
  await page.until(() => page.evaluate('window.__wheelTurned'), 'the wheel «Обновление» to turn after the pull');
  await page.gone('.pull-refresh-indicator.refreshing', { timeout: 15000 });
  expect(await page.evaluate('window.__samePage === true'), 'the whole app was loaded again instead of the screen');
}

// The formula of the owner's Excel table (tests/nutrition-calculator-excel.mjs), written here on its
// own: the numbers on the screen are checked against it and not against the code of the app.
function target({ height, weight, age, activity, change, shares }) {
  const calories = (447.593 + 9.247 * weight + 3.098 * height - 4.33 * age) * activity * (1 + change / 100);
  const [protein, fat, carbs] = [[0, 4], [1, 9], [2, 4]].map(([index, energy]) => Math.round(calories * shares[index] / 100 / energy));
  return { calories: Math.round(calories), protein, fat, carbs };
}

export const journeys = [
  journey(['Н8', 'Н1', 'Н2'], 'параметры из кабинета в калькуляторе, рассчитать КБЖУ, сохранить и увидеть на «Главной»', async ({ page, step, look, open, server, person }) => {
    let me;
    const body = { height: 172, weight: 68.5, age: 30, activity: 1.55 };
    const loss = target({ ...body, change: -15, shares: [30, 25, 45] });
    const gain = target({ ...body, change: 10, shares: [30, 25, 45] });
    const field = (label) => page.evaluate(`window.__smoke.find('.nutrition-calculator label').find((item) => item.innerText.trim().startsWith(${JSON.stringify(label)}))?.querySelector('input, select')?.value`);
    const share = (index) => `.nutrition-macro-share-grid label:nth-child(${index}) input`;
    const shown = () => page.evaluate(`window.__smoke.find('.nutrition-calories, .nutrition-macros strong').map((value) => value.innerText.replace(/\\s+/g, ' ').trim())`);
    const result = ({ calories, protein, fat, carbs }) => [`${calories} ккал`, `${protein} г`, `${fat} г`, `${carbs} г`];
    const onHome = async (wanted) => {
      await page.see('.summary-col.food .food-grid');
      await page.until(async () => JSON.stringify(await page.evaluate(`window.__smoke.find('.summary-col.food h3, .summary-col.food .food-stat').map((value) => value.innerText.replace(/\\s+/g, ' ').trim())`))
        === JSON.stringify([String(wanted.calories), `Белки ${wanted.protein} г`, `Жиры ${wanted.fat} г`, `Углеводы ${wanted.carbs} г`]), `the card «Питание» to show ${JSON.stringify(wanted)}`);
    };
    const saved = () => server.rows(`select sex, height_cm::float8 as height, weight_kg::float8 as weight, age, activity_level as activity, goal, calories, protein_g as protein, fat_g as fat, carbs_g as carbs, is_active as active
      from nutrition_targets where user_id = $1`, [me]);
    const row = (goal, numbers) => [{ sex: 'female', height: 172, weight: 68.5, age: 30, activity: 'moderate', goal, ...numbers, active: true }];

    await step('a new person: «Главная» has no nutrition yet', async () => {
      await register(page, open, person);
      me = await idOf(server, person);
      await page.see('.summary-col.food.home-empty-card');
    });

    await step('Н8: «Профиль» → «Ваши параметры»: height, weight, sex and activity are saved', async () => {
      await page.click('text=Профиль');
      await page.click('text=Редактировать параметры');
      await page.fill('.account-form-card input', '172');
      await page.fill('.account-form-card input', '68.5', { nth: 1 });
      await page.choose('.account-form-card select', 'Женский');
      await page.choose('.account-form-card select', 'Средняя активность', { nth: 1 });
      await page.click('text=Сохранить');
      await page.seeText('Параметры сохранены.');
      await page.click('text=Назад');
      for (const text of ['172 см', '68,5 кг', 'Женский', 'Средняя активность']) await page.seeText(text);
      same(await server.rows('select height_cm::float8 as height, weight_kg::float8 as weight, sex, activity_level as activity from profiles where id = $1', [me]),
        [{ height: 172, weight: 68.5, sex: 'female', activity: 'moderate' }], 'the saved parameters');
      await page.click('text=Назад');
    });

    await step('Н8: «Питание»: the calculator has them in its fields, also after the app is opened again', async () => {
      const filled = async () => {
        await page.click(tab('Питание'));
        await page.see('.nutrition-calculator');
        await page.until(async () => (await field('Рост')) === '172', 'the height of the profile in the calculator');
        same([await field('Вес'), await field('Дневная активность')], ['68.5', 'moderate'], 'the weight and the activity in the calculator');
        same(await page.evaluate(`window.__smoke.find('.nutrition-segment .active').map((button) => button.innerText)`), ['Женский'], 'the sex in the calculator');
      };
      await filled();
      await page.reload();
      await filled();
      await look();
    });

    await step('Н1: the age, the goal and the shares; while the shares are not 100% «Рассчитать» is off', async () => {
      await page.fill('.nutrition-field input', '30');
      await page.click('text=Похудение');
      same(await field('Дефицит, %'), '15', 'the deficit offered for «Похудение»');
      await page.fill(share(1), '30');
      await page.seeText('Сумма: 105% из 100%.');
      await page.see('.nutrition-calc-button:disabled');
      await page.fill(share(3), '45');
      await page.seeText('Сумма: 100% из 100%.');
    });

    await step('Н1: «Рассчитать»: «Ваша дневная цель» is what the formula gives', async () => {
      await page.click('text=Рассчитать');
      await page.seeText('Ваша дневная цель');
      same(await shown(), result(loss), 'the daily goal');
      same(await saved(), [], 'the goal before it is saved');
    });

    await step('Н2: «Сохранить КБЖУ»: the message, the row, the card «Питание» on «Главная», also after the app is opened again', async () => {
      await page.click('text=Сохранить КБЖУ');
      await page.seeText('КБЖУ сохранены. Они уже доступны на Главной.');
      same(await saved(), row('loss', loss), 'the saved goal');
      await page.click(tab('Главная'));
      await onHome(loss);
      await page.reload();
      await onHome(loss);
      await page.evaluate(`document.querySelector('.summary-col.food').scrollIntoView({ block: 'center' })`);
    });

    await step('Н2: another goal later: the new numbers take the place of the old ones', async () => {
      await page.click(tab('Питание'));
      await page.fill('.nutrition-field input', '30');
      await page.click('text=Набор');
      same(await field('Профицит, %'), '10', 'the surplus offered for «Набор»');
      await page.fill(share(1), '30');
      await page.fill(share(3), '45');
      await page.click('text=Рассчитать');
      await page.seeText('Ваша дневная цель');
      same(await shown(), result(gain), 'the new daily goal');
      await page.click('text=Сохранить КБЖУ');
      await page.seeText('КБЖУ сохранены. Они уже доступны на Главной.');
      same(await saved(), row('gain', gain), 'the goal saved over the old one');
      await page.click(tab('Главная'));
      await onHome(gain);
    });
  }),

  journey(['Н3', 'Н4', 'Н6', 'Н5'], 'найти рецепт фильтрами и сортировкой, прочитать его, пройти готовый рацион, отметить любимые', async ({ page, step, look, open, server, person }) => {
    let me;
    let recipes;
    const omelet = 'Омлет с томатами и шпинатом';
    const [gain, loss] = PLANS;
    const titles = (rows) => rows.map((row) => row.title);
    const found = (wanted, what) => list(page, '.recipe-card', titles(wanted), what);
    const hearts = () => server.rows(`select f.entity_type as type, coalesce(r.title, p.title) as title from nutrition_favorites f left join recipes r on r.id = f.entity_id left join meal_plans p on p.id = f.entity_id
      where f.user_id = $1 order by 1 desc, 2`, [me]);

    await step('a new person opens «Питание» → «Рецепты»: the whole catalogue', async () => {
      await fillCatalogue(server);
      recipes = await server.rows(`select title, meal_type, goal, calories, prep_minutes, protein_g::float8 as protein, fat_g::float8 as fat, carbs_g::float8 as carbs, ingredients, steps from recipes where is_active order by sort_order`);
      expect(recipes.length >= 3, `the catalogue has only ${recipes.length} recipes`);
      await register(page, open, person);
      me = await idOf(server, person);
      await page.click(tab('Питание'));
      await page.click('text=Рецепты');
      await found(recipes, 'all recipes');
      await pictures(page, '.recipe-card-image');
    });

    await step('Н3: «Фильтры»: the meal, the goal and the calories leave the recipes that fit', async () => {
      await page.click('text=Фильтры');
      await page.choose('.catalog-filter-panel select', 'Завтрак');
      await found(recipes.filter((row) => row.meal_type === 'Завтрак'), 'the breakfasts');
      await page.choose('.catalog-filter-panel select', 'Набор', { nth: 1 });
      expect(!recipes.some((row) => row.meal_type === 'Завтрак' && row.goal === 'Набор'), 'the catalogue has a breakfast for «Набор» now: choose another empty pair');
      await page.seeText('По выбранным фильтрам рецептов нет.');
      await found([], 'no recipe');
      await page.choose('.catalog-filter-panel select', 'Все');
      await found(recipes.filter((row) => row.goal === 'Набор'), 'the recipes for «Набор»');
      await page.click('text=Сбросить фильтры');
      await found(recipes, 'all recipes after the reset');
      await page.fill('.catalog-calorie-row input', '330');
      await page.fill('.catalog-calorie-row input', '500', { nth: 1 });
      const fit = recipes.filter((row) => row.calories >= 330 && row.calories <= 500);
      expect(fit.length > 0 && fit.length < recipes.length, 'the limits of calories choose nothing in this catalogue');
      await found(fit, 'the recipes of 330–500 kcal');
      await look();
      await page.click('text=Сбросить фильтры');
      await page.click('.catalog-tool-button[aria-label="Фильтры"]');
      await page.gone('.catalog-filter-panel');
    });

    await step('Н3: «Сортировка»: by calories and by name', async () => {
      const sort = async (label, wanted) => { await page.click('text=Сортировка'); await page.click(`text=${label}`); await found(wanted, label); };
      await sort('Калорийность: по возрастанию', [...recipes].sort((a, b) => a.calories - b.calories));
      await sort('Название: Я–А', [...recipes].sort((a, b) => b.title.localeCompare(a.title, 'ru')));
      await sort('По умолчанию', recipes);
    });

    await step('Н4: the recipe: calories, macros, every ingredient and step; «Назад к рецептам» returns to the list', async () => {
      const recipe = recipes.find((row) => row.title === omelet);
      await page.click('.recipe-card', { nth: recipes.indexOf(recipe) });
      await page.see(`h1=${omelet}`);
      await page.seeText(`${recipe.meal_type} · ${recipe.prep_minutes} мин`);
      same(await macros(page), [String(recipe.calories), `${recipe.protein} г`, `${recipe.fat} г`, `${recipe.carbs} г`], 'the calories and macros of the recipe');
      for (const text of ['Ингредиенты', ...recipe.ingredients, 'Приготовление', ...recipe.steps]) await page.seeText(text);
      await pictures(page, '.recipe-hero-image');
      await page.click('text=Назад к рецептам');
      await found(recipes, 'the list after the recipe');
    });

    await step('Н5: the hearts of two recipes, one taken back; «Только избранное» leaves the marked one', async () => {
      const other = recipes.find((row) => row.title !== omelet).title;
      await page.click('text=Только избранное');
      await page.seeText('В избранном пока нет рецептов.');
      await page.click('text=Только избранное');
      await page.click(`text=Добавить в избранное: ${omelet}`);
      await page.see(`text=Убрать из избранного: ${omelet}`);
      await page.click(`text=Добавить в избранное: ${other}`);
      await page.click(`text=Убрать из избранного: ${other}`);
      await page.see(`text=Добавить в избранное: ${other}`);
      await page.click('text=Только избранное');
      await list(page, '.recipe-card', [omelet], 'the favourite recipes');
      await look();
    });

    await step('Н6: «Готовые рационы»: the plans, the one for the goal, its meals one after another', async () => {
      await page.click('text=Готовые рационы');
      const plans = await server.rows('select title, goal from meal_plans where is_active order by sort_order');
      await list(page, '.meal-plan-card', titles(plans), 'the ready plans');
      await page.click('text=Фильтры');
      await page.choose('.catalog-filter-panel select', 'Набор');
      await list(page, '.meal-plan-card', titles(plans.filter((plan) => plan.goal === 'Набор')), 'the plans for «Набор»');
      await page.click('.meal-plan-card');
      const eats = async (number) => {
        const item = gain.meals[number - 1];
        await page.seeText(`Приём пищи ${number} из ${gain.meals.length}`);
        await page.see(`h1=${item.title}`);
        same(await macros(page), [String(item.calories), `${item.protein} г`, `${item.fat} г`, `${item.carbs} г`], `the calories and macros of the meal ${number}`);
        for (const text of [gain.title, item.type, ...item.ingredients, ...item.steps]) await page.seeText(text);
        await pictures(page, '.recipe-hero-image');
      };
      await eats(1);
      expect(await page.count('.meal-plan-step-nav .secondary:disabled') === 1, '«← Предыдущий» is on at the first meal');
      await page.click('text=Следующий →');
      await eats(2);
      await look();
      await page.click('text=Следующий →');
      await eats(3);
      expect(await page.count('.meal-plan-step-nav .primary:disabled') === 1, '«Следующий →» is on at the last meal');
      await page.click('text=← Предыдущий');
      await eats(2);
      await page.click('text=Назад к рационам');
      await page.see('.meal-plan-card');
      await page.click('text=Сбросить фильтры');
      await list(page, '.meal-plan-card', titles(plans), 'the ready plans after the reset');
    });

    await step('Н5: the heart of a plan; all marks are there after the app is opened again and in the database', async () => {
      await page.click(`text=Добавить в избранное: ${loss.title}`);
      await page.see(`text=Убрать из избранного: ${loss.title}`);
      same(await hearts(), [{ type: 'recipe', title: omelet }, { type: 'meal_plan', title: loss.title }], 'the saved marks');
      await page.reload();
      await page.click(tab('Питание'));
      await page.click('text=Рецепты');
      await page.see(`text=Убрать из избранного: ${omelet}`);
      await page.click('text=Только избранное');
      await list(page, '.recipe-card', [omelet], 'the favourite recipes after the reload');
      await page.click('text=Готовые рационы');
      await page.click('text=Только избранное');
      await list(page, '.meal-plan-card', [loss.title], 'the favourite plans after the reload');
    });
  }),

  journey('Н7', 'потянуть «Питание» вниз и увидеть новое: избранное с другого телефона, рецепты и открытый рацион', async ({ page, step, look, open, server, person, phone }) => {
    const omelet = 'Омлет с томатами и шпинатом';
    const [plan] = PLANS;

    await step('a person has «Рецепты» open, nothing is marked', async () => {
      await fillCatalogue(server);
      await register(page, open, person);
      await page.click(tab('Питание'));
      await page.click('text=Рецепты');
      await page.see(`text=Добавить в избранное: ${omelet}`);
    });

    await step('on the other phone the same person marks a recipe; the owner adds a new one', async () => {
      const other = await phone();
      await open('/tests/ui/app.html', other);
      await other.fill('input[type=email]', person.email);
      await other.fill('input[type=password]', person.password);
      await other.click('.auth-submit');
      await other.click(tab('Питание'));
      await other.click('text=Рецепты');
      await other.click(`text=Добавить в избранное: ${omelet}`);
      await other.see(`text=Убрать из избранного: ${omelet}`);
      // The catalogue is filled by the owner past the app.
      await server.rows(`insert into recipes(slug, title, meal_type, goal, calories, sort_order) values ($1, $2, 'Ужин', 'Поддержание', 410, 999)`, [NEW_RECIPE.slug, NEW_RECIPE.title]);
      // Nothing comes by itself: what is seen after the pull is the work of the pull.
      expect(await page.count(`text=Добавить в избранное: ${omelet}`) === 1, 'the mark came without the pull');
      expect(!(await names(page, '.recipe-card')).includes(NEW_RECIPE.title), 'the new recipe came without the pull');
    });

    await step('the pull: the mark and the new recipe are here, «Рецепты» stays open', async () => {
      await pullDown(page);
      await page.see(`text=Убрать из избранного: ${omelet}`);
      expect((await names(page, '.recipe-card')).includes(NEW_RECIPE.title), 'the new recipe is not in the list after the pull');
      await look();
      // The owner takes the recipe back: the catalogue is the same for the next walks.
      await server.rows('delete from recipes where slug = $1', [NEW_RECIPE.slug]);
      await pullDown(page);
      expect(!(await names(page, '.recipe-card')).includes(NEW_RECIPE.title), 'the withdrawn recipe is still in the list after the pull');
    });

    await step('an open plan on its second meal: the owner renames the plan and the meal, the pull brings both and keeps the meal open', async () => {
      await page.click('text=Готовые рационы');
      await page.click('.meal-plan-card', { nth: (await server.rows('select slug from meal_plans where is_active order by sort_order')).findIndex((row) => row.slug === plan.slug) });
      await page.click('text=Следующий →');
      await page.see(`h1=${plan.meals[1].title}`);
      await server.rows('update meal_plans set title = $2 where slug = $1', [plan.slug, 'Рацион с новым названием']);
      await server.rows('update meal_plan_meals set title = $2 where meal_order = 2 and meal_plan_id = (select id from meal_plans where slug = $1)', [plan.slug, 'Паста с индейкой']);
      expect(await page.count(`h1=${plan.meals[1].title}`) === 1, 'the new name of the meal came without the pull');
      await pullDown(page);
      await page.see('h1=Паста с индейкой');
      await page.seeText('Рацион с новым названием');
      await page.seeText(`Приём пищи 2 из ${plan.meals.length}`);
      await look();
      await page.click('text=Назад к рационам');
      expect((await names(page, '.meal-plan-card')).includes('Рацион с новым названием'), 'the list of plans has the old name after the pull');
      await fillCatalogue(server);
    });
  }),
];
