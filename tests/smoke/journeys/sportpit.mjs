// The paths of the section «Спортпит» (Ш) of docs/user-journeys.md.
import { tab, journey, expect, same, register } from './common.mjs';

// The supplements live only in the real database: no file of the repository holds them. The owner
// fills that catalogue, not the person, so the walk puts in three of its own. The slugs are the
// real ones, so the pictures are those of the app; the texts and the numbers are test data.
const SUPPLEMENTS = [
  { slug: 'protein', title: 'Протеин', category: 'Белок', description: 'Концентрат белка для тех, кому не хватает его в обычной еде.', recommendations: 'Одна порция после тренировки.', composition: ['Сывороточный белок', 'Какао'], calories: 120, protein: 24, fat: 1.5, carbs: 3, serving: 'на порцию 30 г', caution: 'Не подходит при непереносимости лактозы.' },
  { slug: 'creatine', title: 'Креатин', category: 'Сила', description: 'Моногидрат для коротких и тяжёлых подходов.', recommendations: 'Пять граммов в день с водой.', composition: ['Моногидрат креатина'], calories: 0, protein: 0, fat: 0, carbs: 0, serving: 'на порцию 5 г', caution: 'Осторожно при болезнях почек.' },
  { slug: 'omega3', title: 'Омега-3', category: 'Жирные кислоты', description: 'Рыбий жир в капсулах.', recommendations: 'Две капсулы во время еды.', composition: ['Рыбий жир', 'Желатин', 'Витамин E'], calories: 18, protein: 0, fat: 2, carbs: 0, serving: 'на 2 капсулы', caution: 'Осторожно при аллергии на рыбу.' },
];
/** The catalogue as the owner left it: a walk that stopped halfway leaves nothing behind for the next one. */
async function fillCatalogue(server) {
  for (const [index, item] of SUPPLEMENTS.entries()) {
    await server.rows(`insert into supplement_catalog(slug, title, category, short_description, description, recommendations, composition, calories, protein_g, fat_g, carbs_g, serving_label, caution, sort_order)
      values ($1, $2, $3, $4, $4, $5, $6::text::jsonb, $7, $8, $9, $10, $11, $12, $13)
      on conflict (slug) do update set title = excluded.title, is_active = true, description = excluded.description, recommendations = excluded.recommendations, calories = excluded.calories returning id`,
    [item.slug, item.title, item.category, item.description, item.recommendations, JSON.stringify(item.composition), item.calories, item.protein, item.fat, item.carbs, item.serving, item.caution, index + 1]);
  }
}
const names = (page) => page.evaluate(`window.__smoke.find('.sportpit-card strong').map((title) => title.innerText.trim())`);
const list = (page, wanted, what) => page.until(async () => JSON.stringify(await names(page)) === JSON.stringify(wanted), `${what}: ${JSON.stringify(wanted)}`);
const catalogue = async (server) => (await server.rows('select title from supplement_catalog where is_active order by sort_order')).map((row) => row.title);
const picture = (page, selector) => page.until(() => page.evaluate(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(`${selector} img`)})]; return all.length > 0 && all.every((img) => img.complete && img.naturalWidth > 0) && !document.querySelector(${JSON.stringify(`${selector} .sportpit-jar`)}); })()`), `the pictures of ${selector} to load`);

/** The screen is pulled down with a finger: the wheel «Обновление» turns and goes away, the page itself is not opened again. */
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
  const touch = (type, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
  await touch('touchStart', 320);
  for (let y = 344; y <= 560; y += 24) await touch('touchMove', y);
  await touch('touchEnd');
  await page.until(() => page.evaluate('window.__wheelTurned'), 'the wheel «Обновление» to turn after the pull');
  await page.gone('.pull-refresh-indicator.refreshing', { timeout: 15000 });
  expect(await page.evaluate('window.__samePage === true'), 'the whole app was loaded again instead of the screen');
}

export const journeys = [
  journey(['Ш1', 'Ш2', 'Ш3', 'Ш4'], 'прочитать предупреждение, найти добавку, узнать о ней подробнее и обновить каталог жестом вниз', async ({ page, step, look, open, server, person }) => {
    const [protein, creatine] = SUPPLEMENTS;
    let all;

    await step('a new person opens «Спортпит»: every supplement with its picture', async () => {
      await fillCatalogue(server);
      all = await catalogue(server);
      await register(page, open, person);
      await page.click(tab('Спортпит'));
      await list(page, all, 'the whole catalogue');
      await picture(page, '.sportpit-card');
    });

    await step('Ш1: «еще» opens the whole warning, «скрыть» folds it', async () => {
      const cut = () => page.evaluate(`(() => { const text = document.querySelector('#sportpit-disclaimer-text'); return text.scrollHeight - text.clientHeight > 2; })()`);
      await page.see('[aria-label="Важная информация"]');
      expect(await cut(), 'the folded warning is not cut');
      await page.click('text=еще');
      await page.see('text=скрыть');
      expect(!(await cut()), 'the warning is still cut after «еще»');
      await page.seeText('Перед применением спортивного питания и добавок проконсультируйтесь со специалистом');
      await look();
      await page.click('text=скрыть');
      await page.see('text=еще');
      expect(await cut(), 'the warning is not folded after «скрыть»');
    });

    await step('Ш2: the search: one supplement by a part of its name, nothing for a strange word, the cross brings all back', async () => {
      await page.fill('text=Поиск спортивного питания', 'креа');
      await list(page, [creatine.title], 'the supplements for «креа»');
      await look();
      await page.fill('text=Поиск спортивного питания', 'велосипед');
      await page.seeText('Ничего не найдено.');
      await list(page, [], 'no supplement for «велосипед»');
      await page.click('text=Очистить поиск');
      await list(page, all, 'the whole catalogue after the cross');
      expect(await page.evaluate(`document.querySelector('.sportpit-search input').value`) === '', 'the search field is not empty after the cross');
    });

    await step('Ш3: the card: the picture, the description, how to take it, what it is made of, the calories', async () => {
      await page.click('.sportpit-card', { nth: all.indexOf(protein.title) });
      await page.see(`h1=${protein.title}`);
      await picture(page, '.sportpit-detail-screen .sportpit-product-visual');
      for (const text of [protein.description, 'Рекомендации по приёму', protein.recommendations, 'Состав', ...protein.composition, 'Примерное КБЖУ', protein.serving]) await page.seeText(text);
      same(await page.evaluate(`window.__smoke.find('.sportpit-kbju > div').map((value) => value.innerText.replace(/\\s+/g, ' ').trim())`),
        [`${protein.calories} ккал`, `${protein.protein} г Белки`, `${protein.fat} г Жиры`, `${protein.carbs} г Углеводы`], 'the calories and macros of the supplement');
    });

    await step('Ш3: «i» opens «Важно знать» with the caution of this supplement, «Понятно» closes it', async () => {
      await page.click('text=Информация и меры предосторожности');
      await page.see('h2=Важно знать');
      await page.seeText(protein.caution);
      await look();
      await page.click('text=Понятно');
      await page.gone('.sportpit-info-dialog');
      await page.see(`h1=${protein.title}`);
    });

    await step('Ш4: the owner edits the supplement; the pull brings the new text, the card stays open', async () => {
      // The catalogue is filled by the owner past the app.
      await server.rows(`update supplement_catalog set title = 'Протеин новый', recommendations = 'Две порции в день.', calories = 131 where slug = 'protein'`);
      expect(await page.count(`h1=${protein.title}`) === 1, 'the new name came without the pull');
      await pullDown(page);
      await page.see('.sportpit-detail-screen');
      await page.see('h1=Протеин новый');
      for (const text of ['Две порции в день.', '131']) await page.seeText(text);
      await look();
      await page.click('text=Назад');
      await page.gone('.sportpit-detail-screen');
      await list(page, await catalogue(server), 'the catalogue with the new name');
    });

    await step('Ш4: the list: the owner takes a supplement away, the pull takes it off the screen', async () => {
      await server.rows(`update supplement_catalog set is_active = false where slug = 'creatine'`);
      expect((await names(page)).includes(creatine.title), 'the supplement went away without the pull');
      await pullDown(page);
      const left = await catalogue(server);
      expect(!left.includes(creatine.title), 'the supplement is still in the catalogue');
      await list(page, left, 'the catalogue after the pull');
      await fillCatalogue(server);
    });
  }),
];
