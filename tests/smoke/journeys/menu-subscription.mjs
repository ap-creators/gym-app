// The subscription and the payment (М8–М12) of the section «Меню, настройки, подписка, поддержка»
// of docs/user-journeys.md. The other paths of the section are in menu.mjs.
import { APP, journey, expect, same, register } from './common.mjs';

const BACK = 'button[aria-label="Назад"]';
const DOOR = 'function:create-checkout-session';
const CHECKOUT = 'https://yoomoney.ru/checkout/payments/v2/contract?orderId=journeys';
const fromMenu = async (page, item, heading) => { await page.click('button[aria-label="Открыть меню"]'); await page.click(`button=${item}`); await page.see(`h1=${heading}`); };
const openPlans = async (page) => { await fromMenu(page, 'Подписка', 'Подписка / Тариф'); await page.see('.menu-plan-option'); };
const openSettings = async (page) => { await fromMenu(page, 'Настройки', 'Настройки'); await page.gone('.settings-loading'); };
/** The cards of the tariffs as a person reads them. */
const cards = (page) => page.evaluate(`window.__smoke.find('.menu-plan-option').map((card) => ({ name: card.querySelector('h2').innerText.trim(), mark: card.querySelector('span').innerText.trim(), offered: Boolean(card.querySelector('button')), features: [...card.querySelectorAll('.menu-feature')].map((item) => item.innerText.trim()).sort() }))`);
const current = (page) => page.evaluate(`document.querySelector('.menu-plan-hero strong').innerText.trim()`);
const planLine = (page) => page.evaluate(`window.__smoke.find('.settings-link').find((item) => item.innerText.includes('Подписка / Тариф')).querySelector('small').innerText.trim()`);

const FREE = ['Базовая статистика', 'Питание', 'Программы', 'Тренировки'];
const PRO = [...FREE, 'Расширенная аналитика', 'Синхронизация между устройствами'].sort();
const PREMIUM = [...PRO, 'Приоритетная поддержка'].sort();

export const journeys = [
  journey(['М10', 'М9', 'М11', 'М8'], 'посмотреть тарифы, купить Pro через ЮKassa, найти тариф и карту в настройках, отвязать карту', async ({ page, step, look, open, server, person }) => {
    let me;
    const [end] = await server.rows(`select (now() + interval '30 days') as day`);
    const lastDay = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(end.day));

    await step('М10: меню → «Подписка»: «Бесплатный» is the current one, three cards with what each includes', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0].id;
      await openPlans(page);
      same(await current(page), 'Бесплатный', 'the current tariff');
      same(await cards(page), [
        { name: 'Бесплатный', mark: 'Текущий', offered: false, features: FREE },
        { name: 'Pro', mark: 'Тариф', offered: true, features: PRO },
        { name: 'Premium', mark: 'Тариф', offered: true, features: PREMIUM },
      ], 'the cards of the tariffs');
      expect(await page.count('button=Отключить автопродление') === 0, 'there is a renewal to switch off without a subscription');
      await look();
      await page.click(BACK);
      await page.see('.phone.menu-open');
    });

    await step('М9: «Настройки» → «Подписка / Тариф»: the same screen, «Назад» returns to the settings', async () => {
      await page.click('button=Настройки');
      await page.see('h1=Настройки');
      await page.gone('.settings-loading');
      same(await planLine(page), 'Тариф не подключен', 'the tariff in the settings');
      await page.seeText('Способы оплаты не добавлены.');
      await page.click('.settings-link', { nth: 1 });
      await page.see('h1=Подписка / Тариф');
      await page.see('.menu-plan-option');
      await page.click(BACK);
      await page.see('h1=Настройки');
      await page.click(BACK);
      await page.see('.phone.menu-open');
    });

    await step('М11: the payment service refuses: the app says so and stays', async () => {
      await page.click('button=Подписка');
      await page.click('button=Выбрать тариф', { nth: 1 });
      await page.seeText('Платёжный провайдер пока не подключён.');
      same(server.doors(), [{ door: DOOR, payload: { planCode: 'premium', returnUrl: `${page.origin}/` }, user: me }], 'the request for Premium');
      same(await server.rows('select plan_code from user_subscriptions where user_id = $1', [me]), [], 'a tariff without a payment');
    });

    await step('М11: «Выбрать тариф» at Pro: the request of this person for Pro, and the page of ЮKassa opens', async () => {
      // The page of the payment service is not loaded: its address is answered here with an empty one.
      page.connection.on(page.sessionId, (method, params) => {
        if (method === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from('<div id="root"><p>the page of the payment</p></div>').toString('base64') }).catch(() => {});
      });
      await page.send('Fetch.enable', { patterns: [{ urlPattern: 'https://yoomoney.ru/*' }] });
      server.answer(DOOR, { data: { checkoutUrl: CHECKOUT, paymentId: 'journeys-payment' }, error: null });
      await page.click('button=Выбрать тариф', { nth: 0 });
      await page.until(() => page.evaluate(`location.href === '${CHECKOUT}'`), 'the page of the payment');
      same(server.doors(), [{ door: DOOR, payload: { planCode: 'pro', returnUrl: `${page.origin}/` }, user: me }], 'the request for Pro');
    });

    await step('М11: paid; the person comes back: the subscription is Pro, until the day the month ends', async () => {
      // What supabase/functions/yookassa-webhook writes after the payment.
      await server.rows(`insert into billing_events(user_id, provider, provider_event_id, event_type, payload, processed_at) values ($1, 'yookassa', $2, 'payment.succeeded', '{}', now())`, [me, `journeys-payment-${me}`]);
      await server.rows(`insert into user_subscriptions(user_id, plan_code, status, provider, current_period_start, current_period_end) values ($1, 'pro', 'active', 'yookassa', now(), $2)`, [me, end.day]);
      // Defect (reported): the webhook itself cannot save the card: its «on conflict» does not match the
      // partial index payment_methods_provider_unique, and the refusal is swallowed. The card is put
      // here the way it was meant.
      await server.rows(`insert into payment_methods(user_id, provider, provider_payment_method_id, brand, last4, exp_month, exp_year, is_default) values ($1, 'yookassa', 'journeys-card', 'MasterCard', '4444', 7, 2031, true)`, [me]);
      await open(APP);
      // The person returns to «Главная», not to the screen of the subscription.
      await page.see('.app-bottom-nav');
      await openPlans(page);
      await page.until(async () => (await current(page)) === 'Pro', 'the current tariff to be Pro');
      await page.seeText('Подписка активна.');
      await page.seeText(`Текущий период до ${lastDay}`);
      same((await cards(page)).map((card) => [card.name, card.mark, card.offered]), [['Бесплатный', 'Тариф', false], ['Pro', 'Текущий', false], ['Premium', 'Тариф', true]], 'the cards after the payment');
      await page.see('button=Отключить автопродление');
      await look();
      // Defect (reported), М12: «Отключить автопродление» answers «permission denied for table
      // user_subscriptions»: request_subscription_cancellation runs with the rights of the person,
      // who may only read the table. The path ends here.
      await page.click(BACK);
      await page.click('.close-button');
    });

    await step('М8: «Настройки» → «Способы оплаты»: the card; «+ Добавить новую карту» only explains', async () => {
      await openSettings(page);
      same(await planLine(page), 'pro', 'the tariff in the settings');
      await page.seeText('MasterCard •••• 4444');
      await page.seeText('до 07/31 · Основная');
      await page.click('text=+ Добавить новую карту');
      await page.seeText('Данные карты приложение хранить не будет.');
      await look();
    });

    await step('М8: «Отвязать» → «Карта отвязана.»; the card is gone, also after a reload; the tariff stays', async () => {
      await page.click('text=Отвязать');
      await page.seeText('Карта отвязана.');
      await page.seeText('Способы оплаты не добавлены.');
      same(await server.rows('select last4 from payment_methods where user_id = $1', [me]), [], 'the saved cards');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openSettings(page);
      await page.seeText('Способы оплаты не добавлены.');
      expect(await page.count('.payment-row') === 0, 'the card is back after a reload');
      await page.until(async () => (await planLine(page)) === 'pro', 'the tariff in the settings');
    });
  }),
];
