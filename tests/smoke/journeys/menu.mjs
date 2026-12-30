// The paths of the section «Меню, настройки, подписка, поддержка» (М) of docs/user-journeys.md.
// The subscription and the payment (М8–М12) are in menu-subscription.mjs.
import { APP, tab, journey, expect, same, register, createProgram } from './common.mjs';

const squat = 'Приседания';
const BACK = 'button[aria-label="Назад"]';

const idOf = async (server, email) => (await server.rows('select id from auth.users where email = $1', [email]))[0]?.id;
const openMenu = async (page) => { await page.click('button[aria-label="Открыть меню"]'); await page.see('.phone.menu-open .drawer'); };
/** Главная → меню → the item, and the heading of its screen. */
const fromMenu = async (page, item, heading) => { await openMenu(page); await page.click(`button=${item}`); await page.see(`h1=${heading ?? item}`); };
const openSettings = async (page) => { await fromMenu(page, 'Настройки'); await page.gone('.settings-loading'); };
const closeMenu = async (page) => { await page.click('.close-button'); await page.see('.app-bottom-nav'); };
const reopened = async (page) => { await page.reload(); await page.see('.app-bottom-nav'); };
const signIn = async (page, email, password) => {
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.click('.auth-submit');
};
const signOut = async (page) => {
  await page.click('text=Профиль');
  await page.click('.account-logout-button');
  await page.click('.account-confirm-primary');
  await page.see('.auth-tab.active');
};
/** The field of the settings under a caption: its value, or the number of the select for `choose`. */
const SELECTS = ['Единицы веса', 'Тема', 'Язык', 'Регион'];
const select = (page, caption, option) => page.choose('.settings-select select', option, { nth: SELECTS.indexOf(caption) });
const chosen = (page) => page.evaluate(`Object.fromEntries(window.__smoke.find('.settings-select select').map((field) => [field.closest('label').querySelector('span').innerText.trim(), field.selectedOptions[0].textContent]))`);
/** The four switches of «Уведомления», from top to bottom: training push, training mail, offers push, offers mail. */
const switches = (page) => page.evaluate(`window.__smoke.find('.settings-switch').map((item) => item.getAttribute('aria-pressed') === 'true')`);
const theme = (page) => page.evaluate('document.documentElement.dataset.theme');
/** How light the page really is, 0…255: the chosen theme must be seen, not only noted on <html>. */
const lightness = (page, selector) => page.evaluate(`(() => { const [r, g, b] = getComputedStyle(document.querySelector('${selector}')).backgroundColor.match(/[\\d.]+/g).map(Number); return (r + g + b) / 3; })()`);
const network = (page, state) => page.evaluate(state ? `localStorage.setItem('journeys-network', '${state}')` : `localStorage.removeItem('journeys-network')`);

/** The way between the phone and the site: the requests that match go to `answer`, which must let them on. */
export async function onTheWay(page, patterns, answer) {
  page.connection.on(page.sessionId, (method, params) => { if (method === 'Fetch.requestPaused') answer(params).catch(() => {}); });
  await page.send('Fetch.enable', { patterns });
}
const reply = (page, request, body, contentType, responseCode = 200) => page.send('Fetch.fulfillRequest', { requestId: request.requestId, responseCode, responseHeaders: [{ name: 'Content-Type', value: contentType }], body: Buffer.from(body).toString('base64') });
/** A file of the app as the release build has it: with a value that only the release build is given. */
async function withBuildValue(page, request, name, value) {
  const { body, base64Encoded } = await page.send('Fetch.getResponseBody', { requestId: request.requestId });
  const code = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
  await reply(page, request, code.replaceAll(`import.meta.env.${name}`, JSON.stringify(value)), 'text/javascript');
}

/** A finger that goes down the screen by `distance`, slowly enough to be a pull and not a tap. */
async function pullDown(page, distance, { x = 200, y = 105 } = {}) {
  const touch = (type, at) => page.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ x, y: at }] });
  await page.evaluate('window.scrollTo(0, 0)');
  // A finger on a field belongs to the field: such a pull would prove nothing.
  const under = await page.evaluate(`(() => { const el = document.elementFromPoint(${x}, ${y}); return el?.closest('input, select, textarea') ? el.outerHTML.slice(0, 80) : ''; })()`);
  expect(!under, `the finger starts on a field: ${under}`);
  await touch('touchStart', y);
  for (let moved = 15; moved < distance; moved += 15) await touch('touchMove', y + moved);
  await touch('touchMove', y + distance);
  // The screen follows with the next frame it draws.
  const pulled = await page.evaluate(`new Promise((resolve) => setTimeout(() => resolve(document.documentElement.classList.contains('gym-pull-active')), 200))`);
  await touch('touchEnd', null);
  return pulled;
}

export const journeys = [
  journey(['М1', 'М2'], 'сменить пароль: зная старый и не помня его, по письму из настроек', async ({ page, step, look, open, server, person }) => {
    const second = `${person.password}-2`, third = `${person.password}-3`;
    const type = async (...values) => { for (const [nth, value] of values.entries()) await page.fill('.settings-password input', value, { nth }); await page.click('.settings-password .settings-primary'); };
    let link;

    await step('М1: «Настройки» → «Изменить пароль»: a short one, two different ones and a wrong old one are refused in words', async () => {
      await register(page, open, person);
      await openSettings(page);
      await page.click('.settings-link', { nth: 0 });
      // Six characters are enough at sign-up and after «Забыли пароль?», here it is eight.
      await type(person.password, '1234567', '1234567');
      await page.seeText('Новый пароль должен содержать минимум 8 символов.');
      await type(person.password, second, third);
      await page.seeText('Новые пароли не совпадают.');
      server.expectRefusal(/Invalid login credentials/);
      await type(`${person.password}?`, second, second);
      await page.seeText('Старый пароль указан неверно.');
      await look();
    });

    await step('М1: the old one and the new one twice → «Пароль изменён.», the form is closed', async () => {
      await type(person.password, second, second);
      await page.seeText('Пароль изменён.');
      await page.gone('.settings-password');
      await look();
    });

    await step('М1: at the next sign-in the old password is refused, the new one opens the app', async () => {
      await page.click(BACK);
      await closeMenu(page);
      await signOut(page);
      await signIn(page, person.email, person.password);
      await page.seeText('Неверный email или пароль.');
      await page.fill('input[type=password]', second);
      await page.click('.auth-submit');
      await page.see('.app-bottom-nav');
    });

    await step('М2: «Не помню старый пароль»: the message, and the letter goes to the address of the account', async () => {
      await openSettings(page);
      await page.click('.settings-link', { nth: 0 });
      await page.click('text=Не помню старый пароль');
      await page.seeText('Письмо для смены пароля отправлено на почту.');
      await look();
      const letters = server.doors().filter((item) => item.door === 'mail:reset-password');
      same(letters.map((item) => item.payload.email), [person.email], 'the letters');
      link = letters[0].payload.link;
    });

    await step('М2: the link → «Новый пароль» → the app; the next sign-in takes only the newest password', async () => {
      await open(link);
      await page.see('h1=Новый пароль');
      await page.fill('input[type=password]', third);
      await page.fill('input[type=password]', third, { nth: 1 });
      await page.click('text=Сохранить новый пароль');
      await page.see('.app-bottom-nav');
      await signOut(page);
      await signIn(page, person.email, second);
      await page.seeText('Неверный email или пароль.');
      await page.fill('input[type=password]', third);
      await page.click('.auth-submit');
      await page.see('.app-bottom-nav');
    });
  }),

  journey(['М3', 'М4', 'М5', 'М6'], 'настроить приложение: тема, единицы веса, язык, регион, письма', async ({ page, step, look, open, server, person, phone }) => {
    let me;
    const saved = async () => (await server.rows('select theme, weight_unit, language, region, timezone, workout_email, promos_email from user_app_settings where user_id = $1', [me]))[0];
    const keeps = (wanted, what) => page.until(async () => { const row = await saved(); return row && Object.entries(wanted).every(([key, value]) => row[key] === value); }, `${what} to be saved: ${JSON.stringify(wanted)}`);
    const system = (mode) => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
    const isDark = async (selector, what) => { same(await theme(page), 'dark', `the theme of ${what}`); const light = await lightness(page, selector); expect(light < 90, `${what} is light in the dark theme: ${light}`); };
    const isLight = async (selector, what) => { same(await theme(page), 'light', `the theme of ${what}`); const light = await lightness(page, selector); expect(light > 200, `${what} is dark in the light theme: ${light}`); };
    /** How light the words are, 0…255. */
    const words = (selector) => page.evaluate(`(() => { const [r, g, b] = getComputedStyle(document.querySelector('${selector}')).color.match(/[\\d.]+/g).map(Number); return (r + g + b) / 3; })()`);

    await step('М3: «Тёмная»: the screen is dark at once, «Главная» too, also after the app is opened again', async () => {
      await page.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Almaty' });
      await system('light');
      await register(page, open, person);
      me = await idOf(server, person.email);
      await openSettings(page);
      same(await chosen(page), { 'Единицы веса': 'Килограммы (кг)', 'Тема': 'Светлая', 'Язык': 'Русский', 'Регион': 'Россия' }, 'the settings of a new person');
      await isLight('.settings-screen', '«Настройки»');
      await select(page, 'Тема', 'Тёмная');
      await isDark('.settings-screen', '«Настройки»');
      await page.seeText('Сохранено');
      await look();
      await keeps({ theme: 'dark' }, 'the theme');
      await page.click(BACK);
      // The menu the person returns to: dark as well, with words that can be read on it.
      await page.see('.phone.menu-open .drawer');
      await isDark('.drawer', '«Меню»');
      for (const part of ['.drawer-title', '.drawer-link', '.close-button']) { const light = await words(part); expect(light > 200, `the words of ${part} are dark on the dark menu: ${light}`); }
      await isDark('.drawer .close-button', 'the cross of «Меню»');
      await closeMenu(page);
      await isDark('.phone', '«Главная»');
      await reopened(page);
      await isDark('.phone', '«Главная» after a reload');
    });

    await step('М3: «Как в системе» goes with the phone, «Светлая» does not', async () => {
      await openSettings(page);
      await select(page, 'Тема', 'Как в системе');
      await isLight('.settings-screen', '«Настройки» on a light phone');
      await system('dark');
      await page.until(async () => (await theme(page)) === 'dark', 'the app to follow the phone into the dark');
      await isDark('.settings-screen', '«Настройки» on a dark phone');
      await keeps({ theme: 'system' }, 'the theme');
      await reopened(page);
      await isDark('.phone', '«Главная» on a dark phone after a reload');
      await openSettings(page);
      await select(page, 'Тема', 'Светлая');
      await isLight('.settings-screen', '«Настройки» with «Светлая» on a dark phone');
      await keeps({ theme: 'light' }, 'the theme');
    });

    await step('М4, М5: pounds, English, Сербия: each is saved; «Часовой пояс» is that of the phone', async () => {
      await select(page, 'Единицы веса', 'Фунты (lbs)');
      await keeps({ weight_unit: 'lb' }, 'the unit');
      await select(page, 'Язык', 'English');
      await keeps({ language: 'en' }, 'the language');
      await select(page, 'Регион', 'Сербия');
      await keeps({ region: 'RS', timezone: 'Asia/Almaty' }, 'the region');
      same(await page.evaluate(`document.querySelector('input[aria-label="Часовой пояс"]').value`), 'Asia/Almaty', 'the time zone on the screen');
      // Defect (reported): the choice of a unit and of a language changes nothing else in the app:
      // no weight is shown in pounds, not one caption is in English.
    });

    await step('М6: the letters about workouts and about offers are switched on, then one off', async () => {
      same(await switches(page), [false, false, false, false], 'the switches of a new person');
      await page.click('.settings-switch', { nth: 1 });
      await keeps({ workout_email: true, promos_email: false }, 'the letters about workouts');
      await page.click('.settings-switch', { nth: 3 });
      await keeps({ workout_email: true, promos_email: true }, 'the letters about offers');
      await page.click('.settings-switch', { nth: 1 });
      await keeps({ workout_email: false, promos_email: true }, 'the letters');
      same(await switches(page), [false, false, false, true], 'the switches');
      await look();
    });

    const all = { 'Единицы веса': 'Фунты (lbs)', 'Тема': 'Тёмная', 'Язык': 'English', 'Регион': 'Сербия' };
    await step('the app is opened again: every choice is as it was left', async () => {
      await select(page, 'Тема', 'Тёмная');
      await keeps({ theme: 'dark' }, 'the theme');
      await reopened(page);
      await openSettings(page);
      same(await chosen(page), all, 'the settings after a reload');
      same(await switches(page), [false, false, false, true], 'the switches after a reload');
    });

    await step('the same account on another phone: the same settings', async () => {
      const other = await phone();
      await open(APP, other);
      await signIn(other, person.email, person.password);
      await other.see('.app-bottom-nav');
      // Defect (reported): the dark theme of the account comes to another phone only when «Настройки»
      // is opened there; until then the app is light.
      await openSettings(other);
      same(await chosen(other), all, 'the settings on another phone');
      same(await switches(other), [false, false, false, true], 'the switches on another phone');
      same(await theme(other), 'dark', 'the theme on another phone');
    });
  }),

  journey('М7', 'включить пуш-уведомления: отказать телефону, разрешить, получить напоминание, выключить', async ({ page, step, look, open, server, person }) => {
    const KEY = 'BD8wn0J1hg1k7rZK1uVhHOAzbwHrh9g2Ozp_wuK5TyGox3xi-Fip62DnccgpMFebDof-bZmY2s4rrjwGSh8oSow';
    const ENDPOINT = 'https://push.journeys.test/phone-1';
    let me;
    const subscriptions = () => server.rows('select endpoint, p256dh, auth, is_active from push_subscriptions where user_id = $1', [me]);
    const permission = (setting) => page.connection.send('Browser.setPermission', { permission: { name: 'notifications' }, setting, origin: page.origin, browserContextId: page.contextId });
    // The service that carries the pushes belongs to the maker of the browser; it is replaced here,
    // behind the app: it gives the phone an address and remembers it, like the real one.
    const PUSH_SERVICE = `(() => {
      const make = () => ({ endpoint: '${ENDPOINT}', toJSON: () => ({ endpoint: '${ENDPOINT}', keys: { p256dh: 'key-of-the-phone', auth: 'secret-of-the-phone' } }), unsubscribe: async () => { localStorage.removeItem('stand-push'); return true; } });
      PushManager.prototype.getSubscription = async () => (localStorage.getItem('stand-push') ? make() : null);
      PushManager.prototype.subscribe = async (options) => { localStorage.setItem('stand-push', String(options.userVisibleOnly && options.applicationServerKey.length)); return make(); };
    })()`;

    await step('the phone does not allow notifications: the app says so, the switch stays off, nothing is saved', async () => {
      // The public key of the push service is given to the release build only (.github/workflows/pages.yml).
      await onTheWay(page, [{ urlPattern: '*/src/lib/pushNotifications.js*', requestStage: 'Response' }], (request) => withBuildValue(page, request, 'VITE_VAPID_PUBLIC_KEY', KEY));
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PUSH_SERVICE });
      await register(page, open, person);
      me = await idOf(server, person.email);
      await permission('denied');
      await openSettings(page);
      page.expectError(/Unable to update push notifications/);
      await page.click('.settings-switch', { nth: 0 });
      await page.seeText('Разрешение на push-уведомления не выдано.');
      await look();
      same(await switches(page), [false, false, false, false], 'the switches');
      same(await subscriptions(), [], 'subscriptions without a permission');
    });

    await step('allowed: «Push-уведомления включены.», the server knows the address of this phone', async () => {
      await permission('granted');
      await page.click('.settings-switch', { nth: 0 });
      await page.seeText('Push-уведомления включены.');
      await look();
      same(await switches(page), [true, false, false, false], 'the switches');
      same(await subscriptions(), [{ endpoint: ENDPOINT, p256dh: 'key-of-the-phone', auth: 'secret-of-the-phone', is_active: true }], 'the saved subscription');
      // 65 bytes: the public key of the app went to the push service whole.
      same(await page.evaluate(`localStorage.getItem('stand-push')`), '65', 'the key given to the push service');
      same(await server.rows('select workout_push, promos_push from user_app_settings where user_id = $1', [me]), [{ workout_push: true, promos_push: false }], 'the saved settings');
    });

    await step('the switch is on after the app is opened again', async () => {
      await reopened(page);
      await openSettings(page);
      await page.until(async () => (await switches(page))[0], 'the switch to be on');
    });

    await step('the reminder of the server is shown by the phone, as send-workout-reminders words it', async () => {
      const registration = new Promise((resolve) => page.connection.on(page.sessionId, (method, params) => { if (method === 'ServiceWorker.workerRegistrationUpdated' && params.registrations[0]) resolve(params.registrations[0].registrationId); }));
      await page.send('ServiceWorker.enable');
      const data = JSON.stringify({ title: 'Тренировка сегодня', body: 'Ноги запланирована на сегодня.', url: '/gym-app/' });
      await page.send('ServiceWorker.deliverPushMessage', { origin: page.origin, registrationId: await registration, data });
      const shown = await page.until(() => page.evaluate(`navigator.serviceWorker.ready.then((worker) => worker.getNotifications()).then((list) => list.length && list.map((item) => [item.title, item.body, item.data.url]))`), 'the notification on the phone');
      same(shown, [['Тренировка сегодня', 'Ноги запланирована на сегодня.', '/gym-app/']], 'the notification');
    });

    await step('off again: the message, the server forgets the phone, also after a reload', async () => {
      await page.click('.settings-switch', { nth: 0 });
      await page.seeText('Настройка push-уведомлений обновлена.');
      same(await subscriptions(), [], 'subscriptions after switching off');
      await reopened(page);
      await openSettings(page);
      same(await switches(page), [false, false, false, false], 'the switches after a reload');
      same(await server.rows('select workout_push from user_app_settings where user_id = $1', [me]), [{ workout_push: false }], 'the saved setting');
    });
  }),

  journey(['М13', 'М16', 'М17', 'М18'], 'боковое меню: открыть и закрыть, прочитать вопросы и политику, поделиться приложением', async ({ page, step, look, open, person }) => {
    const said = [];
    const replacePhone = (script) => page.evaluate(`(() => { ${script} })()`);

    await step('М13: «Открыть меню»: «Меню» and its items, no lower navigation; closed by the cross and by a tap beside it', async () => {
      await register(page, open, person);
      await openMenu(page);
      await page.see('text=Меню');
      await page.gone('.app-bottom-nav');
      same(await page.evaluate(`window.__smoke.find('.drawer-link').map((item) => item.innerText.trim())`), ['Подписка', 'Настройки', 'Политика конфиденциальности', 'Поддержка', 'Частые вопросы', 'Рассказать о приложении', 'Оценить приложение'], 'the items of the menu');
      await look();
      await closeMenu(page);
      await page.gone('.phone.menu-open');
      await openMenu(page);
      // The dark strip to the right of the menu, where a finger lands.
      const box = await page.evaluate(`(() => { const box = document.querySelector('.drawer').getBoundingClientRect(); return { right: box.right, width: innerWidth }; })()`);
      expect(box.right < box.width - 20, `no room beside the menu: ${JSON.stringify(box)}`);
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: (box.right + box.width) / 2, y: 400, button: 'left', clickCount: 1 });
      await page.gone('.phone.menu-open');
      await page.see('.app-bottom-nav');
    });

    await step('М16: «Частые вопросы»: every «+» opens its own answer and closes the one before', async () => {
      await fromMenu(page, 'Частые вопросы');
      const questions = await page.count('.faq-question');
      same(questions, 10, 'the questions');
      for (let nth = 0; nth < questions; nth += 1) {
        await page.click('.faq-question', { nth });
        const answers = await page.evaluate(`window.__smoke.find('.faq-item').map((item) => item.querySelector('.faq-answer')?.innerText.trim().length ?? 0)`);
        expect(answers.every((length, index) => (index === nth ? length > 40 : length === 0)), `question ${nth + 1} opens the wrong answer: ${JSON.stringify(answers)}`);
      }
      await look();
      await page.click('.faq-question', { nth: questions - 1 });
      await page.gone('.faq-answer');
      // Defect (reported): «Как изменить единицы веса?» promises units «по умолчанию», the setting does nothing.
      await page.click(BACK);
      await page.see('.phone.menu-open');
    });

    await step('М17: «Политика конфиденциальности»: the edition and the text to its last heading', async () => {
      await page.click('button=Политика конфиденциальности');
      await page.see('h1=Политика конфиденциальности');
      await page.see('text=Редакция от 9 сентября 2026 года');
      await look();
      const headings = await page.evaluate(`window.__smoke.find('.policy-card h2').map((item) => [item.innerText.trim(), item.nextElementSibling?.innerText.length > 60])`);
      same(headings, ['Какие данные мы обрабатываем', 'Для чего нужны данные', 'Хранение и защита', 'Передача третьим лицам', 'Удаление данных', 'Уведомления и маркетинг', 'Изменения политики'].map((name) => [name, true]), 'the chapters, each with its text');
      await page.click(BACK);
      await page.see('.phone.menu-open');
    });

    await step('М18: «Рассказать о приложении» hands the address of the app to «Поделиться» of the phone', async () => {
      await replacePhone(`Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared = data; } });`);
      await page.click('button=Рассказать о приложении');
      const shared = await page.until(() => page.evaluate('window.__shared'), 'the app to be handed to «Поделиться»');
      same(shared, { title: 'GYM', text: 'Попробуй приложение GYM для тренировок и отслеживания прогресса.', url: `${page.origin}/` }, 'what is shared');
      await page.see('.app-bottom-nav');
    });

    await step('М18: a phone without «Поделиться»: the address is copied, «Ссылка на приложение скопирована.»', async () => {
      // The message is a window of the browser itself; the person presses «ОК» there.
      page.connection.on(page.sessionId, (method, params) => { if (method === 'Page.javascriptDialogOpening') { said.push(params.message); page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); } });
      await replacePhone(`Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });`);
      await openMenu(page);
      await page.click('button=Рассказать о приложении');
      await page.until(() => said.length, 'the message of the browser');
      same(said, ['Ссылка на приложение скопирована.'], 'the message');
      const copied = await page.evaluate('window.__copied');
      same(copied, `${page.origin}/`, 'the copied address');
    });
  }),

  // М14 (#264). The app is a site put on the screen «Домой»: no shop keeps a page of it, so the rating
  // is given in the app itself — five stars and a word about it, kept with the requests to the support.
  journey('М14', 'оценить приложение: звёзды и комментарий, оценка сохранена и видна при следующем заходе', async ({ page, step, look, open, server, person }) => {
    const HEADINGS = { 'Подписка': 'Подписка / Тариф' };
    const COMMENT = 'Удобно записывать подходы.\nНе хватает таймера на часах.';
    const ratings = () => server.rows('select r.topic, r.reply_email, r.message, r.status from support_requests r join auth.users u on u.id = r.user_id where u.email = $1 order by r.created_at', [person.email]);
    const stars = () => page.evaluate(`window.__smoke.find('.rate-app-star').map((star) => star.classList.contains('on'))`);
    const ready = () => page.evaluate(`!window.__smoke.find('.rate-app-form .menu-primary')[0].disabled`);

    await step('«Меню» → «Оценить приложение»: five empty stars, and a comment alone cannot be sent', async () => {
      await register(page, open, person);
      await fromMenu(page, 'Оценить приложение');
      same(await stars(), [false, false, false, false, false], 'the stars of a person who has not rated the app');
      await page.fill('.rate-app-form textarea', COMMENT);
      expect(!(await ready()), 'a comment without a rating can be sent');
      await look();
    });

    await step('the fourth star → «Отправить оценку»: «Спасибо! Оценка сохранена.», and the support has it as it was given', async () => {
      await page.click('.rate-app-star', { nth: 3 });
      same(await stars(), [true, true, true, true, false], 'the stars after a tap on the fourth');
      await page.click('text=Отправить оценку');
      await page.seeText('Спасибо! Оценка сохранена.');
      await look();
      same(await page.evaluate(`document.querySelector('.rate-app-form textarea').value`), '', 'the comment field');
      same(await ratings(), [{ topic: 'Оценка приложения', reply_email: person.email, message: `Оценка: 4 из 5\n${COMMENT}`, status: 'new' }], 'the rating');
    });

    await step('after a reload the screen opens with the four stars; five without a comment are one more rating', async () => {
      await page.click(BACK);
      await closeMenu(page);
      await reopened(page);
      await fromMenu(page, 'Оценить приложение');
      await page.until(async () => (await stars())[3], 'the stars of the last rating');
      same(await stars(), [true, true, true, true, false], 'the stars of the last rating');
      await page.click('.rate-app-star', { nth: 4 });
      await page.click('text=Отправить оценку');
      await page.seeText('Спасибо! Оценка сохранена.');
      same((await ratings()).map((rating) => rating.message), [`Оценка: 4 из 5\n${COMMENT}`, 'Оценка: 5 из 5'], 'the ratings');
      await page.click(BACK);
    });

    await step('no item of the menu leads nowhere: each opens its screen, or the app goes to «Поделиться»', async () => {
      const offered = await page.evaluate(`window.__smoke.find('.drawer-link').map((item) => item.innerText.trim())`);
      expect(offered.length > 0, 'the menu has no items');
      await page.evaluate(`(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared = data; } }); })()`);
      for (const item of offered) {
        const heading = HEADINGS[item] ?? item;
        await page.see('.phone.menu-open .drawer');
        await page.click(`button=${item}`);
        const answer = await page.until(() => page.evaluate(`window.__shared ? 'shared' : window.__smoke.find('h1').some((title) => title.innerText.trim() === ${JSON.stringify(heading)}) ? 'screen' : ''`),
          `«${item}» of the menu to open «${heading}» or to share the app`);
        if (answer === 'shared') {
          await page.evaluate('(() => { delete window.__shared; })()');
          await openMenu(page);
        } else {
          await page.gone('.phone.menu-open');
          await page.click(BACK);
        }
      }
      await page.see('.phone.menu-open .drawer');
      await closeMenu(page);
    });
  }),

  journey('М15', 'написать в поддержку: тема, почта для ответа, текст, обращение сохранено', async ({ page, step, look, open, server, person }) => {
    const TEXT = 'Не сохраняется вес в жиме.\nЧто делать?';
    const requests = async () => server.rows('select r.topic, r.reply_email, r.message, r.status from support_requests r join auth.users u on u.id = r.user_id where u.email = $1', [person.email]);
    const ready = () => page.evaluate(`!window.__smoke.find('.support-form .menu-primary')[0].disabled`);

    await step('«Поддержка»: the own address is there already; without a text or with a wrong address it cannot be sent', async () => {
      await register(page, open, person);
      await fromMenu(page, 'Поддержка');
      same(await page.evaluate(`document.querySelector('.support-form input').value`), person.email, 'the address for the answer');
      expect(!(await ready()), 'an empty request can be sent');
      await page.fill('.support-form input', 'anna@');
      await page.fill('.support-form textarea', TEXT);
      // Defect (reported): the button is grey and the screen does not say that the address is wrong.
      expect(!(await ready()), 'a request with a wrong address can be sent');
      await look();
    });

    await step('the theme, another address, the text → «Отправить обращение»: the message, the text field is empty again', async () => {
      await page.choose('.support-form select', 'Предложение по улучшению');
      await page.fill('.support-form input', `reply-${person.email}`);
      await page.click('text=Отправить обращение');
      await page.seeText('Обращение отправлено. Мы сохранили его в поддержке.');
      await look();
      same(await page.evaluate(`document.querySelector('.support-form textarea').value`), '', 'the text field');
      expect(!(await ready()), 'the same request can be sent twice');
    });

    await step('the support has it as it was written, once', async () => {
      same(await requests(), [{ topic: 'Предложение по улучшению', reply_email: `reply-${person.email}`, message: TEXT, status: 'new' }], 'the request');
      await page.click(BACK);
      await closeMenu(page);
    });
  }),

  journey('М19', 'обновить приложение, когда вышла новая версия', async ({ page, step, look, open, person }) => {
    const OLD = 'a'.repeat(40), NEW = 'b'.repeat(40);
    // The site: which version it serves now and what its version.json says.
    let published = OLD, asked = 0;
    const back = async () => {
      // The person comes back to the app from another one; without that it asks every 90 seconds.
      const before = asked;
      await page.evaluate(`window.dispatchEvent(new Event('focus'))`);
      await page.until(() => asked > before, 'the app to ask the site for its version');
    };

    await step('the phone has the version that is on the site: no icon', async () => {
      await onTheWay(page, [{ urlPattern: '*/src/components/AppUpdateNotice.jsx*', requestStage: 'Response' }, { urlPattern: '*/version.json*', requestStage: 'Request' }], async (request) => {
        if (!request.request.url.includes('/version.json')) return withBuildValue(page, request, 'VITE_APP_BUILD_ID', published);
        await reply(page, request, JSON.stringify({ version: published }), 'application/json');
        asked += 1;
      });
      await register(page, open, person);
      await back();
      await new Promise((resolve) => setTimeout(resolve, 300));
      same(await page.count('.app-update-notice button'), 0, 'icons of an update');
    });

    await step('a new version comes out: the icon at the top right of «Главная» and of the screens with a heading', async () => {
      published = NEW;
      await back();
      await page.see('.app-update-notice button');
      const box = await page.evaluate(`(() => { const box = document.querySelector('.app-update-notice button').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
      expect(box.x > 187 && box.y < 120, `the icon is not at the top right: ${JSON.stringify(box)}`);
      await look();
      // The screens of the lower navigation have no heading to put it in: it is not shown there.
      await page.click(tab('Тренировки'));
      await page.gone('.app-update-notice button');
      await page.click(tab('Главная'));
      await openSettings(page);
      await page.see('.app-update-notice button');
    });

    await step('a tap on it opens the new version, with the person still signed in; the icon is gone', async () => {
      const before = asked;
      await page.click('.app-update-notice button');
      await page.until(() => page.evaluate(`location.search === '?app_version=${NEW.slice(0, 12)}'`), 'the address of the new version');
      await page.see('.app-bottom-nav');
      await page.until(() => asked > before, 'the new version to ask the site');
      await new Promise((resolve) => setTimeout(resolve, 300));
      same(await page.count('.app-update-notice button'), 0, 'icons of an update in the new version');
      await page.click('text=Профиль');
      await page.seeText(person.email);
    });
  }),

  journey('М20', 'обновить экран жестом вниз: «Главная», «Тренировки», «Статистика», «Питание», «Спортпит», но не тренировка', async ({ page, step, look, open, server, person }) => {
    let me;
    const quiet = () => page.until(() => page.evaluate(`!document.documentElement.classList.contains('gym-pull-active')`), 'the screen to go back up');
    const pull = async (from) => { await quiet(); expect(await pullDown(page, 190, from), 'the screen does not follow the finger'); };

    await step('«Главная»: the plan was changed on another phone; a short pull does nothing, a full one brings the change', async () => {
      await register(page, open, person);
      me = await idOf(server, person.email);
      await createProgram(page, 'Моя программа', [{ name: 'Ноги', exercise: squat, reps: 8 }]);
      await page.click(tab('Главная'));
      await page.seeText('Ноги');
      // What another phone of the same person would save.
      await server.rows(`update scheduled_workouts sw set workout_name = 'Ноги дома' from user_programs up where up.id = sw.user_program_id and up.user_id = $1`, [me]);
      expect(await pullDown(page, 70), 'the screen does not follow the finger');
      await quiet();
      expect(!(await page.evaluate('document.body.innerText')).includes('Ноги дома'), 'a short pull refreshes the screen');
      await pull();
      await page.see('.pull-refresh-indicator.refreshing');
      await look();
      await page.seeText('Ноги дома');
      // Defect (reported): the calories and the numbers beside them are not read again, only the workouts.
    });

    await step('during a workout the same gesture does nothing', async () => {
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await quiet();
      expect(!(await pullDown(page, 190, { y: 30 })), 'the workout is pulled down');
      same(await page.count('.pull-refresh-indicator.refreshing'), 0, 'refreshing during a workout');
      await page.see('.workout-pause-button');
      await page.click('.workout-session-header button[aria-label="Назад"]');
      await page.click('text=Выйти без паузы');
      await page.see('.app-bottom-nav');
    });

    await step('«Тренировки» and «Статистика»: a program that got another name, a workout finished on another phone', async () => {
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.seeText('Моя программа');
      await server.rows(`update programs set name = 'Программа с другого телефона' where owner_id = $1`, [me]);
      await pull();
      await page.seeText('Программа с другого телефона');
      await quiet();
      await page.click(tab('Статистика'));
      await page.click('.statistics-tabs button', { nth: 1 });
      await page.see('.statistics-tabs button.active');
      const screen = () => page.evaluate('document.body.innerText');
      expect(!(await screen()).includes('Ноги дома'), 'a workout that is still going on is in the statistics');
      await server.rows("update workout_sessions set status = 'completed', ended_at = now() where user_id = $1", [me]);
      await pull();
      await quiet();
      // The pull reads the workouts again (#323): the workout is here without leaving the section.
      await page.seeText('Ноги дома');
    });

    // The catalogues belong to everybody: they are put back at the end of the step.
    await step('«Питание» (рецепты) and «Спортпит»: a new name of a recipe, a new product', async () => {
      const NEW = 'Новинка каталога';
      await page.click(tab('Питание'));
      await page.click('text=Рецепты');
      const [recipe] = await server.rows('select id, title from recipes where is_active order by sort_order limit 1');
      await page.seeText(recipe.title);
      try {
        await server.rows('update recipes set title = $2 where id = $1', [recipe.id, NEW]);
        await pull();
        await page.seeText(NEW);
      } finally { await server.rows('update recipes set title = $2 where id = $1', [recipe.id, recipe.title]); }
      await quiet();
      await page.click(tab('Спортпит'));
      await page.see('.sportpit-global-warning');
      expect(!(await page.evaluate('document.body.innerText')).includes(NEW), 'the product is there before it is added');
      try {
        await server.rows("insert into supplement_catalog(slug, title, category, short_description, description, recommendations) values ('journeys-new', $1, 'Протеин', 'Для проверки', 'Для проверки', 'Для проверки')", [NEW]);
        // From the note above the search field.
        await pull({ y: 50 });
        await page.seeText(NEW);
        await look();
      } finally { await server.rows("delete from supplement_catalog where slug = 'journeys-new'"); }
    });
  }),

  journey('М21', 'пользоваться приложением при плохом интернете: формы говорят, что не сохранили, и сохраняют потом', async ({ page, step, look, open, server, person }) => {
    let me;
    const settings = () => server.rows('select theme from user_app_settings where user_id = $1', [me]);
    const requests = () => server.rows('select message from support_requests where user_id = $1', [me]);
    const targets = () => server.rows('select count(*)::int as rows from nutrition_targets where user_id = $1', [me]);
    const weights = () => server.rows('select weight::float8 as weight from user_statistics_measurements where user_id = $1', [me]);

    await step('«Настройки» without the internet: «Не удалось сохранить настройки.»; with it the same choice is saved', async () => {
      await register(page, open, person);
      me = await idOf(server, person.email);
      await openSettings(page);
      await network(page, 'off');
      // The app writes the refused request to the console, as an object.
      page.expectError(/^Object$|^Unable to .*Object$|Failed to fetch/);
      await select(page, 'Тема', 'Тёмная');
      // Defect (reported): this message, like «Сохранено», stands at the top of the long screen: whoever
      // changes something in its lower half does not see it. The person scrolls up here.
      await page.see('text=Не удалось сохранить настройки.');
      await page.evaluate('window.scrollTo(0, 0)');
      await look();
      same(await settings(), [], 'settings saved without the internet');
      await network(page);
      await select(page, 'Тема', 'Светлая');
      await page.seeText('Сохранено');
      same(await settings(), [{ theme: 'light' }], 'the settings');
      await page.click(BACK);
    });

    await step('«Поддержка»: «Не удалось отправить обращение», the text stays and goes with the second try', async () => {
      await page.click('button=Поддержка');
      await page.fill('.support-form textarea', 'Плохая связь в зале');
      await network(page, 'off');
      await page.click('text=Отправить обращение');
      await page.seeText('Не удалось отправить обращение. Попробуйте ещё раз.');
      await look();
      same(await requests(), [], 'requests sent without the internet');
      await network(page);
      await page.click('text=Отправить обращение');
      await page.seeText('Обращение отправлено.');
      same(await requests(), [{ message: 'Плохая связь в зале' }], 'the requests');
      await page.click(BACK);
      await closeMenu(page);
    });

    await step('«Питание»: «Не удалось сохранить расчёт.», the result stays and is saved with the second try', async () => {
      await page.click(tab('Питание'));
      await page.click('text=Женский');
      for (const [index, value] of ['170', '60', '30'].entries()) await page.fill('.nutrition-calculator input[type=number]', value, { nth: index });
      await page.choose('.nutrition-calculator select', 1);
      await page.click('text=Поддержание');
      await page.click('text=Рассчитать');
      await network(page, 'off');
      await page.click('text=Сохранить КБЖУ');
      await page.seeText('Не удалось сохранить расчёт.');
      same(await targets(), [{ rows: 0 }], 'numbers saved without the internet');
      await network(page);
      await page.click('text=Сохранить КБЖУ');
      await page.seeText('КБЖУ сохранены.');
      same(await targets(), [{ rows: 1 }], 'the saved numbers');
    });

    await step('«Замеры»: a measurement made without the internet is on the phone and reaches the server later', async () => {
      await page.click(tab('Статистика'));
      await page.click('text=Замеры');
      await page.see('h2=Добавить замеры');
      await network(page, 'off');
      await page.fill('input[placeholder="72.4"]', '61.5');
      await page.click('text=Сохранить замеры');
      await page.seeText('61,5 кг');
      same(await weights(), [], 'measurements on the server without the internet');
      await network(page);
      // The phone says that the network is back; that is when the waiting measurement is sent (#205: no timer asks).
      await page.evaluate(`window.dispatchEvent(new Event('online'))`);
      await page.until(async () => (await weights()).length === 1, 'the measurement to reach the server', 20000);
      same(await weights(), [{ weight: 61.5 }], 'the measurements');
    });

    // Defect (reported): «Личные данные» and «Ваши параметры» of the cabinet do not say in Russian that
    // nothing was saved: the person reads «TypeError: Failed to fetch».

    await step('the app is opened without the internet (#207): «Главная» with «Нет сети», which goes away when the network is back', async () => {
      await network(page, 'off');
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.see('.offline-notice');
      expect(await page.count('h1=Нет связи с сервером') === 0, '«Нет связи с сервером» instead of the app');
      await look();
      await network(page);
      await page.evaluate(`window.dispatchEvent(new Event('online'))`);
      await page.gone('.offline-notice', { timeout: 30000 });
      await page.see('.app-bottom-nav');
    });
  }),

  journey('М22', 'поставить приложение на экран «Домой»: значок, отдельное окно, вертикальное положение', async ({ page, step, look, open, person }) => {
    let manifest;
    const at = (address) => new URL(address, `${page.origin}/gym-app/`).href;
    const box = () => page.evaluate(`(() => { const box = document.body.getBoundingClientRect(); return { lock: document.documentElement.dataset.portraitLock ?? '', width: Math.round(box.width), height: Math.round(box.height) }; })()`);

    await step('the page of the site tells the phone how to put the app on the Home Screen', async () => {
      // The real index.html at its real address /gym-app/, which the stand has at its root.
      await onTheWay(page, [{ urlPattern: '*/gym-app/*', requestStage: 'Request' }], (request) => {
        const url = new URL(request.request.url);
        // The folder of the repository may have the same name: only the address of the site counts.
        if (url.pathname === '/gym-app/') url.pathname = '/index.html';
        else if (url.pathname.startsWith('/gym-app/')) url.pathname = url.pathname.slice('/gym-app'.length);
        return page.send('Fetch.continueRequest', { requestId: request.requestId, url: url.href });
      });
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await open('/gym-app/');
      await page.see('.auth-tab.active');
      const head = await page.evaluate(`(() => { const meta = (name) => document.querySelector('meta[name="' + name + '"]')?.content; return { manifest: document.querySelector('link[rel=manifest]').getAttribute('href'), apple: meta('apple-mobile-web-app-capable'), android: meta('mobile-web-app-capable'), title: meta('apple-mobile-web-app-title') }; })()`);
      same(head, { manifest: '/gym-app/manifest.webmanifest', apple: 'yes', android: 'yes', title: 'GYM' }, 'what the page says about itself');
      manifest = await page.evaluate(`fetch('${head.manifest}').then((answer) => answer.json())`);
      same([manifest.name, manifest.display, manifest.orientation, manifest.start_url, manifest.scope], ['GYM', 'standalone', 'portrait', '/gym-app/', '/gym-app/'], 'the manifest');
    });

    await step('its icon really loads', async () => {
      expect(manifest.icons.length > 0, 'the app has no icon');
      for (const icon of manifest.icons) {
        const width = await page.evaluate(`new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image.naturalWidth); image.onerror = () => resolve(0); image.src = ${JSON.stringify(at(icon.src))}; })`);
        expect(width > 0, `the icon ${icon.src} does not load`);
      }
      // Defect (reported): the only icon is an SVG and there is no apple-touch-icon.
    });

    await step('the address the icon opens is the app: an account is made there, and the next start opens «Главная»', async () => {
      await page.click('text=Регистрация');
      await page.fill('input[type=text]', person.name);
      await signIn(page, person.email, person.password);
      await page.see('.app-bottom-nav');
      await open(manifest.start_url);
      await page.see('.app-bottom-nav');
      await look();
    });

    await step('the phone is turned on its side, as an iPhone does it: the app stays upright', async () => {
      const turn = (width, height, type, angle) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenWidth: width, screenHeight: height, screenOrientation: { type, angle } });
      const upright = await box();
      same(upright.lock, '', 'the lock of an upright phone');
      await turn(667, 375, 'landscapePrimary', 90);
      const turned = await page.until(async () => { const now = await box(); return now.lock && now; }, 'the app to hold itself upright');
      // The app is turned back by a quarter: on the page it is as wide as the phone is long.
      same(turned.lock, '90', 'the lock');
      expect(turned.width >= 660, `the app does not fill the turned phone: ${JSON.stringify(turned)}`);
      await page.see('.app-bottom-nav');
      await look();
      await turn(375, 667, 'portraitPrimary', 0);
      await page.until(async () => !(await box()).lock, 'the lock to go');
      await page.see('.app-bottom-nav');
    });
  }),

  // #212: «Статистика», «Питание», «Спортпит» and the screens of the menu are files of their own.
  journey('М23', 'открыть раздел, когда его файл идёт долго или не дошёл: «Загружаем раздел…», «Повторить», а после новой версии — свежая страница', async ({ page, step, look, open, person }) => {
    // The files of two sections on their way to the phone: 'wait' holds them, 'lost' drops them.
    const way = { StatisticsScreen: 'wait', SportPitScreen: 'lost' };
    const held = [];
    let versionAsked = 0;
    const drop = (request) => page.send('Fetch.failRequest', { requestId: request.requestId, errorReason: 'InternetDisconnected' });
    const fresh = () => page.evaluate('window.__sameStart !== true').catch(() => false);

    await step('a section on a slow network: «Загружаем раздел…» stands in its place, the menu stays', async () => {
      page.expectError(/StatisticsScreen\.jsx|SportPitScreen\.jsx/);
      await onTheWay(page, [
        { urlPattern: '*/src/components/StatisticsScreen.jsx*', requestStage: 'Request' },
        { urlPattern: '*/src/components/SportPitScreen.jsx*', requestStage: 'Request' },
        { urlPattern: '*/src/lib/onDemandSection.jsx*', requestStage: 'Response' },
        { urlPattern: '*/version.json*', requestStage: 'Request' },
      ], async (request) => {
        const { url } = request.request;
        // The site answers, so the network is there: as on a phone with a version that was replaced.
        if (url.includes('/version.json')) { versionAsked += 1; return reply(page, request, JSON.stringify({ version: 'd'.repeat(40) }), 'application/json'); }
        if (url.includes('onDemandSection.jsx')) return withBuildValue(page, request, 'VITE_APP_BUILD_ID', 'c'.repeat(40));
        const mode = way[Object.keys(way).find((name) => url.includes(name))];
        if (mode === 'wait') { held.push(request); return undefined; }
        if (mode === 'lost') return drop(request);
        return page.send('Fetch.continueRequest', { requestId: request.requestId });
      });
      await register(page, open, person);
      await page.click(tab('Статистика'));
      await page.seeText('Загружаем раздел…');
      await page.see('.app-nav-item.active[aria-label="Статистика"]');
      await look();
    });

    await step('the file did not arrive: «Раздел не загрузился», the rest of the app works', async () => {
      way.StatisticsScreen = 'lost';
      for (const request of held.splice(0)) await drop(request);
      await page.seeText('Раздел не загрузился');
      await page.seeText('Проверьте интернет и повторите.');
      await page.see('.app-bottom-nav');
      await look();
      await page.click(tab('Питание'));
      await page.see('.nutrition-calculator');
      await page.click(tab('Статистика'));
      await page.seeText('Раздел не загрузился');
    });

    await step('the network is back: «Повторить» opens the section, and the next visit opens it at once', async () => {
      way.StatisticsScreen = 'pass';
      await page.click('button=Повторить');
      await page.see('.statistics-tabs');
      await page.gone('.section-load-failed');
      same(versionAsked, 0, 'questions to the site about its version: one failure is a blink of the network');
      await page.click(tab('Главная'));
      await page.click(tab('Статистика'));
      await page.see('.statistics-tabs');
      same(await page.count('.section-loading'), 0, 'loading states of a section that is already here');
    });

    await step('a new version replaced the files of this one: a second failure with the site in reach opens a fresh page', async () => {
      await page.evaluate('window.__sameStart = true');
      await page.click(tab('Спортпит'));
      await page.seeText('Раздел не загрузился');
      await page.click('button=Повторить');
      await page.until(fresh, 'the app to load itself anew');
      expect(versionAsked > 0, 'the app did not ask the site whether it is in reach');
      await page.see('.app-bottom-nav');
      way.SportPitScreen = 'pass';
      await page.click(tab('Спортпит'));
      await page.see('.app-nav-item.active[aria-label="Спортпит"]');
      await page.gone('.section-load-failed');
      await page.gone('.section-loading');
      await look();
    });
  }),
];
