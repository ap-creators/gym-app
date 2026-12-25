// The paths of the section «Аккаунт и вход» (А) of docs/user-journeys.md.
// А2 and А6 (sign in, sign out) are walked by the main path in workout.mjs.
import path from 'node:path';
import { root, APP, tab, journey, expect, same, MONTHS, register, createProgram, finishWorkout, tickExercise } from './common.mjs';

const squat = 'Приседания';
const PHOTO = path.join(root, 'public/assets/home-slider-ad-1.webp');

const idOf = async (server, email) => (await server.rows('select id from auth.users where email = $1', [email]))[0]?.id;
const openCabinet = async (page) => { await page.click('text=Профиль'); await page.see('h1=Личный кабинет'); };
/** The rows of the cabinet as a person reads them: { Телефон: 'Не указано', … }. */
const cabinet = (page) => page.evaluate(`Object.fromEntries(window.__smoke.find('.account-data-row').map((row) => [row.children[0].innerText.trim(), row.children[1].innerText.replace(/\\s+/g, ' ').trim()]))`);
const seeCabinet = (page, wanted, what) => page.until(async () => { const rows = await cabinet(page); return Object.entries(wanted).every(([label, value]) => rows[label] === value); }, `${what}: ${JSON.stringify(wanted)}`);
const signOut = async (page) => {
  await openCabinet(page);
  await page.click('.account-logout-button');
  await page.click('.account-confirm-primary');
  await page.see('.auth-tab.active');
};
const signIn = async (page, email, password) => {
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.click('.auth-submit');
};
/** The letter that went to the door of the mail; there must be exactly one. */
const oneLetter = (server, door) => {
  const letters = server.doors().filter((item) => item.door === door);
  same(letters.length, 1, `letters «${door}»`);
  return letters[0].payload;
};
const formValues = (page, selector) => page.evaluate(`window.__smoke.find(${JSON.stringify(selector)}).map((field) => field.value)`);

/** Питание: the numbers of the day are counted and saved. */
async function saveNutrition(page) {
  await page.click(tab('Питание'));
  await page.click('text=Женский');
  for (const [index, value] of ['170', '60', '30'].entries()) await page.fill('.nutrition-calculator input[type=number]', value, { nth: index });
  await page.choose('.nutrition-calculator select', 1);
  await page.click('text=Поддержание');
  await page.click('text=Рассчитать');
  await page.click('text=Сохранить КБЖУ');
  await page.seeText('КБЖУ сохранены.');
}
async function saveWeight(page, weight) {
  await page.click(tab('Статистика'));
  await page.click('text=Замеры');
  await page.fill('input[placeholder="72.4"]', weight);
  await page.click('text=Сохранить замеры');
  await page.seeText(`${weight.replace('.', ',')} кг`);
}

export const journeys = [
  journey('А1', 'создать аккаунт, подтвердить почту по письму и найти своё имя в кабинете', async ({ page, step, look, open, server, person }) => {
    const signUp = async (password) => {
      await page.click('text=Регистрация');
      await page.fill('input[type=text]', person.name);
      await page.fill('input[type=email]', person.email);
      await page.fill('input[type=password]', password);
      await page.click('.auth-submit');
    };
    const CREATED = 'Аккаунт создан. Проверьте почту и подтвердите email, затем вернитесь в приложение.';
    let link;

    await step('a password of five characters: the form does not go, no account is made', async () => {
      // The real server asks to confirm the address by a letter; the other journeys skip the letter.
      server.answer('mail:confirm-signup', { data: {}, error: null });
      await open(APP);
      await signUp('12345');
      // The browser itself says «at least 6 characters» at the field.
      expect(await page.evaluate(`window.__smoke.find('input[type=password]')[0].validity.tooShort`), 'the short password is accepted by its field');
      await page.see('.auth-submit');
      expect(!(await page.text()).includes('Аккаунт создан'), 'the app says that the account is made');
      same(await idOf(server, person.email) ?? null, null, 'an account with a short password');
    });

    await step('«Создать аккаунт» with a good password: the message about the letter, and nobody is let in yet', async () => {
      await page.fill('input[type=password]', person.password);
      await page.click('.auth-submit');
      await page.seeText(CREATED);
      await look();
      expect(await page.count('.app-bottom-nav') === 0, 'the app is open before the address is confirmed');
      const letter = oneLetter(server, 'mail:confirm-signup');
      same(letter.email, person.email, 'the address of the letter');
      link = letter.link;
    });

    await step('signing in before the letter is opened: «Сначала подтвердите email…»', async () => {
      await page.click('text=Войти');
      server.expectRefusal(/Email not confirmed/);
      await signIn(page, person.email, person.password);
      await page.seeText('Сначала подтвердите email по ссылке из письма.');
    });

    await step('the link of the letter opens «Главная», the cabinet has the name and the address, also after a reload', async () => {
      await open(link);
      await page.see('.app-bottom-nav');
      await openCabinet(page);
      await page.see(`h2=${person.name}`);
      await seeCabinet(page, { 'Почта': person.email }, 'the cabinet of the new person');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openCabinet(page);
      await page.see(`h2=${person.name}`);
      await look();
      same(await server.rows('select p.display_name from profiles p join auth.users u on u.id = p.id where u.email = $1', [person.email]), [{ display_name: person.name }], 'the saved profile');
      await page.click('button[aria-label="Назад"]');
    });

    await step('the same address once more: no second account, no letter, the first password still opens the app', async () => {
      await signOut(page);
      await signUp(`${person.password}-2`);
      // Defect (reported): «Аккаунт с таким email уже существует.» is expected here. A server that
      // confirms addresses hides that this one is taken, and the app says «Аккаунт создан. Проверьте
      // почту…» about a letter that never comes.
      await page.see('.auth-message');
      same(server.doors().filter((item) => item.door.startsWith('mail:')), [], 'letters of the second sign-up');
      same(await server.rows('select count(*)::int as accounts from auth.users where email = $1', [person.email]), [{ accounts: 1 }], 'accounts of the address');
      await page.click('text=Войти');
      await signIn(page, person.email, person.password);
      await page.see('.app-bottom-nav');
    });
  }),

  journey(['А3', 'А4'], 'забыть пароль, попросить письмо и задать новый пароль по ссылке', async ({ page, step, look, open, server, person }) => {
    const fresh = `${person.password}-new`;
    const SENT = 'мы отправили письмо со ссылкой для восстановления пароля.';
    let link;

    await step('somebody with an account who is signed out', async () => {
      await register(page, open, person);
      await signOut(page);
    });

    await step('А3: «Забыли пароль?» for an address without an account: the same words, no letter', async () => {
      await page.click('text=Забыли пароль?');
      await page.see('h1=Восстановление пароля');
      await page.fill('input[type=email]', `nobody-${person.email}`);
      await page.click('text=Отправить ссылку');
      await page.seeText(SENT);
      same(server.doors(), [], 'letters to an address without an account');
      await page.click('text=Вернуться ко входу');
      await page.see('.auth-tab.active');
    });

    await step('А3: the own address → «Отправить ссылку»: the message, and the letter goes', async () => {
      await page.click('text=Забыли пароль?');
      await page.fill('input[type=email]', person.email);
      await page.click('text=Отправить ссылку');
      await page.seeText(SENT);
      await look();
      const letter = oneLetter(server, 'mail:reset-password');
      same(letter.email, person.email, 'the address of the letter');
      link = letter.link;
    });

    await step('А4: the link opens «Новый пароль»; two different passwords and the old one are refused in words', async () => {
      await open(link);
      await page.see('h1=Новый пароль');
      expect(await page.count('.app-bottom-nav') === 0, 'the app is open before the new password is set');
      await page.fill('input[type=password]', fresh);
      await page.fill('input[type=password]', `${fresh}?`, { nth: 1 });
      await page.click('text=Сохранить новый пароль');
      await page.seeText('Пароли не совпадают.');
      await look();
      await page.fill('input[type=password]', person.password);
      await page.fill('input[type=password]', person.password, { nth: 1 });
      server.expectRefusal(/New password should be different/);
      await page.click('text=Сохранить новый пароль');
      await page.seeText('Новый пароль должен отличаться от текущего.');
    });

    await step('А4: the new password twice → «Сохранить новый пароль»: the person is in the app, also after a reload', async () => {
      await page.fill('input[type=password]', fresh);
      await page.fill('input[type=password]', fresh, { nth: 1 });
      await page.click('text=Сохранить новый пароль');
      await page.see('.app-bottom-nav');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openCabinet(page);
      await seeCabinet(page, { 'Почта': person.email }, 'the cabinet of the same person');
      await page.click('button[aria-label="Назад"]');
    });

    await step('А4: at the next sign-in the old password is refused, the new one works', async () => {
      await signOut(page);
      server.expectRefusal(/Invalid login credentials/);
      await signIn(page, person.email, person.password);
      await page.seeText('Неверный email или пароль.');
      await page.fill('input[type=password]', fresh);
      await page.click('.auth-submit');
      await page.see('.app-bottom-nav');
    });

    await step('the link of the letter works once: the second time it changes nothing', async () => {
      await signOut(page);
      await open(link);
      // Defect (reported): the sign-in screen opens without a word that the link is used up or too old.
      await page.see('.auth-tab.active');
      expect(await page.count('h1=Новый пароль') === 0, 'a used link opens «Новый пароль» again');
    });
  }),

  journey('А5', 'открыть приложение снова: проверка сессии, «Главная»; без интернета — сохранённые данные и «Нет сети»', async ({ page, step, look, open, server, person }) => {
    // The internet of the phone (tests/ui/journeys-supabase.js): 'slow', 'off', or as usual.
    const network = (state) => page.evaluate(state ? `localStorage.setItem('journeys-network', '${state}')` : `localStorage.removeItem('journeys-network')`);
    // The phone itself says that the network is back.
    const networkIsBack = async () => { await network(); await page.evaluate(`window.dispatchEvent(new Event('online'))`); };
    const signInAsked = async () => (await page.count('input[type=password]')) + (await page.count('h1=Нет связи с сервером'));

    await step('somebody signed in, with the numbers of the day saved', async () => {
      await register(page, open, person);
      await saveNutrition(page);
      await page.click(tab('Главная'));
      await page.see('.app-bottom-nav');
    });
    const [{ calories }] = await server.rows('select n.calories from nutrition_targets n join auth.users u on u.id = n.user_id where u.email = $1', [person.email]);

    await step('the app is opened again: «Проверяем сессию…», then «Главная» with the own numbers', async () => {
      await network('slow');
      await page.reload();
      await page.seeText('Проверяем сессию…');
      expect(await page.count('.auth-submit') === 0, 'the sign-in form shows while the session is being checked');
      await look();
      await network();
      await page.see('.app-bottom-nav');
      await page.seeText(String(calories));
      expect(await page.count('.offline-notice') === 0, '«Нет сети» shows with the internet');
    });

    await step('without the internet (#207): «Главная» of the same person with the numbers the phone kept, and «Нет сети»', async () => {
      await network('off');
      // The app writes the refused requests to the console.
      page.expectError(/Failed to fetch|^Object$|Unable to .*/);
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.see('.offline-notice');
      await page.seeText('Нет сети');
      await page.seeText(String(calories));
      same(await signInAsked(), 0, 'the sign-in form or «Нет связи с сервером» without the internet');
      await look();
      await openCabinet(page);
      await seeCabinet(page, { 'Почта': person.email }, 'the cabinet of the same person');
      await page.see('.offline-notice');
      await page.click('button[aria-label="Назад"]');
      await page.see('.app-bottom-nav');
    });

    await step('the internet is back: «Нет сети» goes away by itself and what changed meanwhile is shown', async () => {
      // The numbers were changed from another phone while this one had no network.
      await server.rows('update nutrition_targets set calories = calories + 111 where user_id = (select id from auth.users where email = $1)', [person.email]);
      await networkIsBack();
      await page.gone('.offline-notice', { timeout: 30000 });
      await page.seeText(String(calories + 111), { timeout: 30000 });
      await look();
    });

    await step('a phone that kept nothing opens the app without the internet: still no sign-in screen; the numbers come with the network', async () => {
      await page.evaluate('window.__journeysForgetKeptReads()');
      await network('off');
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.see('.offline-notice');
      same(await signInAsked(), 0, 'the sign-in form or «Нет связи с сервером» without the internet');
      expect(!(await page.evaluate('document.body.innerText')).includes(String(calories + 111)), 'numbers nobody kept are shown');
      await look();
      await networkIsBack();
      await page.gone('.offline-notice', { timeout: 30000 });
      await page.seeText(String(calories + 111), { timeout: 30000 });
      await openCabinet(page);
      await seeCabinet(page, { 'Почта': person.email }, 'the cabinet of the same person');
    });
  }),

  journey(['А7', 'А12', 'А8', 'А9', 'А11'], 'посмотреть кабинет и тариф, заполнить личные данные, фото и параметры', async ({ page, step, look, open, server, person }) => {
    let me;
    const saved = async () => (await server.rows(`select display_name, phone, birth_date::text as birth_date, height_cm::float8 as height, weight_kg::float8 as weight, sex, activity_level, avatar_url
      from profiles where id = $1`, [me]))[0];
    const personal = { 'Телефон': '+7 900 123-45-67', 'Дата рождения': `09 ${MONTHS[4]} 1990 г.` };
    const params = { 'Рост': '172,5 см', 'Вес': '64,3 кг', 'Пол': 'Женский', 'Уровень активности': 'Средняя активность' };
    // The picture is really shown, not only its frame.
    const photo = (selector) => page.until(() => page.evaluate(`(() => { const image = document.querySelector('${selector} img'); return image?.complete && image.naturalWidth > 0 ? image.src : ''; })()`), `the photo in ${selector}`);

    await step('А7: «Профиль»: the letter of the name for a photo, the name, the address, everything else «Не указано»', async () => {
      await register(page, open, person);
      me = await idOf(server, person.email);
      await openCabinet(page);
      await page.see(`h2=${person.name}`);
      for (const heading of ['Личные данные', 'Ваши параметры', 'Мой тариф']) await page.see(`h2=${heading}`);
      same(await cabinet(page), { 'Телефон': 'Не указано', 'Почта': person.email, 'Дата рождения': 'Не указано', 'Рост': 'Не указано', 'Вес': 'Не указано', 'Пол': 'Не указано', 'Уровень активности': 'Не указано' }, 'the cabinet of a new person');
      same(await page.evaluate(`document.querySelector('.account-avatar').innerText.trim()`), person.name[0], 'the place of the photo');
    });

    await step('А12: «Текущий тариф»: «Тариф не подключен» and what is included', async () => {
      await page.click('.account-plan-link');
      await page.see('h1=Мой тариф');
      for (const text of ['Тариф не подключен', 'Что входит', 'Тренировочные программы', 'Статистика тренировок', 'Синхронизация данных']) await page.seeText(text);
      await look();
      // Defect (reported): with a paid «Pro» in user_subscriptions this screen still says «Тариф не
      // подключен»: it reads profiles.plan_code, which the payment never changes.
      await page.click('button[aria-label="Назад"]');
      await page.see('h1=Личный кабинет');
    });

    await step('А8, А9: the pencil of «Личные данные»: a photo, a name, a phone, a birthday → «Личные данные сохранены.»', async () => {
      await page.click('button[aria-label="Редактировать личные данные"]');
      await page.see('.account-edit-avatar');
      // A tap on the photo opens the gallery of the phone; the chosen picture comes back to its field.
      await page.attach('.account-edit-avatar-card input[type=file]', PHOTO);
      await photo('.account-edit-avatar');
      await page.fill('.account-form-card input:not([type])', 'Анна Петрова');
      await page.fill('input[type=tel]', personal['Телефон']);
      await page.pick('input[type=date]', '1990-05-09');
      await page.click('.account-save-button');
      await page.seeText('Личные данные сохранены.');
      await look();
      const row = await saved();
      same([row.display_name, row.phone, row.birth_date], ['Анна Петрова', personal['Телефон'], '1990-05-09'], 'the saved personal data');
      expect(row.avatar_url?.startsWith(`${me}/`), `the photo in the profile: ${row.avatar_url}`);
      same(await server.rows(`select count(*)::int as files from storage.objects where bucket_id = 'account-avatars' and name = $1`, [row.avatar_url]), [{ files: 1 }], 'the stored photo');
    });

    await step('А11: the pencil of «Ваши параметры»: height, weight, sex, activity → «Параметры сохранены.»', async () => {
      await page.click('button[aria-label="Назад"]');
      await page.click('button[aria-label="Редактировать параметры"]');
      await page.see('h1=Ваши параметры');
      // Defect (reported): a height of 500 is refused with the words of the database, in English.
      await page.fill('input[type=number]', '172.5');
      await page.fill('input[type=number]', '64.3', { nth: 1 });
      await page.choose('select', 'Женский');
      await page.choose('select', 'Средняя активность', { nth: 1 });
      await page.click('.account-save-button');
      await page.seeText('Параметры сохранены.');
      await look();
      const row = await saved();
      same([row.height, row.weight, row.sex, row.activity_level], [172.5, 64.3, 'female', 'moderate'], 'the saved parameters');
    });

    await step('the cabinet has it all, also after the app is opened again; the forms too', async () => {
      const all = async () => {
        await page.see('h2=Анна Петрова');
        await seeCabinet(page, { ...personal, ...params, 'Почта': person.email }, 'the filled cabinet');
        return photo('.account-avatar');
      };
      await page.click('button[aria-label="Назад"]');
      await all();
      await page.reload();
      await page.see('.app-bottom-nav');
      await openCabinet(page);
      const source = await all();
      expect(source.includes('/account-avatars/'), `the photo after a reload does not come from the server: ${source}`);
      await look();
      await page.click('button[aria-label="Редактировать личные данные"]');
      same(await formValues(page, '.account-form-card input'), ['Анна Петрова', personal['Телефон'], person.email, '1990-05-09'], 'the form of the personal data');
    });

    await step('where the parameters are used: the calculator of «Питание» knows them', async () => {
      await page.click('button[aria-label="Назад"]');
      await page.click('button[aria-label="Назад"]');
      await page.click(tab('Питание'));
      await page.see('.nutrition-calculator');
      const shown = await formValues(page, '.nutrition-calculator .nutrition-grid input');
      same(shown.map(Number), [172.5, 64.3], 'the height and the weight in the calculator');
    });
  }),

  journey('А10', 'сменить почту: письмо на новый адрес, вход по новому адресу', async ({ page, step, look, open, server, person, newPerson }) => {
    const next = newPerson().email;
    let link;

    await step('«Почта» in «Личные данные» → a new address → «Сохранить»: the message about the letter and «Перейти ко входу»', async () => {
      await register(page, open, person);
      await openCabinet(page);
      await page.click('button[aria-label="Редактировать личные данные"]');
      await page.fill('input[type=email]', next);
      await page.click('.account-save-button');
      await page.seeText('Мы отправили письмо на новую почту.');
      await page.see('button=Перейти ко входу');
      await look();
      const letter = oneLetter(server, 'mail:email-change');
      same(letter.email, next, 'the address of the letter');
      link = letter.link;
    });

    await step('until the letter is opened: the cabinet has the old address, and it is the one to sign in with', async () => {
      await page.click('button[aria-label="Назад"]');
      await seeCabinet(page, { 'Почта': person.email }, 'the cabinet before the letter');
      await page.click('button[aria-label="Назад"]');
      await signOut(page);
      server.expectRefusal(/Invalid login credentials/);
      await signIn(page, next, person.password);
      await page.seeText('Неверный email или пароль.');
      await signIn(page, person.email, person.password);
      await page.see('.app-bottom-nav');
    });

    await step('the link of the letter: the cabinet has the new address, also after a reload', async () => {
      await open(link);
      await page.see('.app-bottom-nav');
      await page.reload();
      await page.see('.app-bottom-nav');
      await openCabinet(page);
      await seeCabinet(page, { 'Почта': next }, 'the cabinet after the letter');
      await look();
      same(await idOf(server, person.email) ?? null, null, 'an account with the old address');
      await page.click('button[aria-label="Назад"]');
    });

    await step('at the next sign-in the old address is refused, the new one works with the same password', async () => {
      await signOut(page);
      await signIn(page, person.email, person.password);
      await page.seeText('Неверный email или пароль.');
      await signIn(page, next, person.password);
      await page.see('.app-bottom-nav');
    });

    await step('«Перейти ко входу» right after a change leads to the sign-in screen', async () => {
      await openCabinet(page);
      await page.click('button[aria-label="Редактировать личные данные"]');
      await page.fill('input[type=email]', person.email);
      await page.click('.account-save-button');
      await page.click('button=Перейти ко входу');
      await page.see('.auth-tab.active');
      await page.reload();
      await page.see('.auth-tab.active');
    });
  }),

  journey('А13', 'удалить аккаунт со всей историей: войти больше нельзя, данных не осталось', async ({ page, step, look, open, server, person }) => {
    let me;
    // Every column of the database that can name the person, and how many rows do.
    const traces = async () => {
      const columns = await server.rows(`select table_name as t, column_name as c from information_schema.columns join information_schema.tables using (table_schema, table_name)
        where table_schema = 'public' and table_type = 'BASE TABLE' and data_type = 'uuid'`);
      const rows = await server.rows(columns.map(({ t, c }) => `select '${t}.${c}' as place, count(*)::int as rows from public."${t}" where "${c}" = $1`).join(' union all '), [me]);
      const files = await server.rows("select 'files' as place, count(*)::int as rows from storage.objects where split_part(name, '/', 1) = $1", [me]);
      return [...rows, ...files].filter((row) => row.rows).map((row) => row.place).sort();
    };
    const OWN = 'Тяга резины к поясу';
    const ownPhotos = async () => (await server.rows("select count(*)::int as n from storage.objects where bucket_id = 'exercise-photos' and split_part(name, '/', 1) = $1", [me]))[0].n;

    await step('somebody with a history: a photo, a measurement, a program and a finished workout', async () => {
      await register(page, open, person);
      me = await idOf(server, person.email);
      await openCabinet(page);
      await page.click('button[aria-label="Редактировать личные данные"]');
      await page.attach('.account-edit-avatar-card input[type=file]', PHOTO);
      await page.click('.account-save-button');
      await page.seeText('Личные данные сохранены.');
      await page.click('button[aria-label="Назад"]');
      await page.click('button[aria-label="Назад"]');
      await saveWeight(page, '61.5');
      await createProgram(page, 'Ноги', [{ name: 'Ноги', exercise: squat, reps: 8 }]);
      await page.click(tab('Главная'));
      await page.click('.workout-btn');
      await page.click('text=К тренировке');
      await page.click('text=Начать');
      await page.see('.workout-pause-button');
      await page.fill('input[aria-label="Вес, кг"]', '40');
      await page.click('.exercise-set-check');
      await page.click('.rest-countdown-stop');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
      const places = await traces();
      for (const place of ['files', 'profiles.id', 'programs.owner_id', 'user_statistics_measurements.user_id', 'workout_sessions.user_id']) expect(places.includes(place), `${place} is not among the data of the person: ${places.join(', ')}`);
    });

    // Issue #313: with a one-off workout the server refused to delete the account at all, and so
    // it did with an own exercise that stands in a workout. The photos of own exercises stayed
    // in the storage after the account.
    await step('…and an own exercise with a photo, done in «Разовая тренировка»', async () => {
      await page.click(tab('Тренировки'));
      await page.click('button=Упражнения');
      await page.click('button=Мои упражнения');
      await page.click('button=Создать своё упражнение');
      await page.fill('.exercise-library-create-form input[required]', OWN);
      await page.choose('.exercise-library-create-form-grid select', 'Широчайшие');
      await page.choose('.exercise-library-create-form-grid select', 'Свой вес', { nth: 1 });
      await page.attach('.exercise-library-photo-upload input[type=file]', PHOTO);
      await page.see('.exercise-library-photo-thumb img');
      await page.click('.exercise-library-create-actions .primary');
      await page.gone('.training-exercise-editor-page');
      await page.until(async () => (await ownPhotos()) === 1, 'the photo of the own exercise in the storage');
      await page.click(tab('Главная'));
      await page.click('.standalone-workout-trigger');
      await page.see('.workout-pause-button');
      await page.click('text=Добавить упражнение');
      await tickExercise(page, OWN);
      await page.gone('.workout-modal-shell');
      await page.fill('input[aria-label="Повторы"]', '10');
      await page.click('.exercise-set-check');
      await page.click('.rest-countdown-stop');
      await finishWorkout(page);
      await page.seeText('Вы сделали это!');
      await page.click('.completed-reference-done');
      await page.see('.app-bottom-nav');
      const places = await traces();
      for (const place of ['exercises.owner_id', 'scheduled_workouts.standalone_owner_id']) expect(places.includes(place), `${place} is not among the data of the person: ${places.join(', ')}`);
      same((await server.rows(`select count(*)::int as n from workout_session_exercises e join exercises x on x.id = e.exercise_id where x.owner_id = $1`, [me]))[0].n, 1, 'the own exercise in a workout');
    });

    await step('«Удалить аккаунт» → «Отмена», then up to the last screen → «Оставить аккаунт»: nothing is deleted', async () => {
      await openCabinet(page);
      await page.click('.account-delete-button');
      await page.seeText('Точно хотите удалить аккаунт?');
      await page.click('text=Отмена');
      await page.gone('.account-confirm-modal');
      await page.click('.account-delete-button');
      await page.click('text=Всё равно удалить');
      await page.see('h1=Удаление аккаунта');
      for (const text of ['Это действие необратимо', 'Вы потеряете', 'Замеры тела']) await page.seeText(text);
      await look();
      await page.click('text=Оставить аккаунт');
      await page.see('h1=Личный кабинет');
      same(await idOf(server, person.email), me, 'the account that was kept');
    });

    await step('«Удалить аккаунт навсегда»: the sign-in screen, also after a reload; nothing of the person is left', async () => {
      await page.click('.account-delete-button');
      await page.click('text=Всё равно удалить');
      await page.click('text=Удалить аккаунт навсегда');
      await page.see('.auth-tab.active');
      await page.reload();
      await page.see('.auth-tab.active');
      expect(await page.count('.app-bottom-nav') === 0, 'the app is open without an account');
      same(await idOf(server, person.email) ?? null, null, 'the deleted account');
      same(await traces(), [], 'what is left of the person');
    });

    await step('the old address and password are refused; the address is free, the new account starts empty', async () => {
      server.expectRefusal(/Invalid login credentials/);
      await signIn(page, person.email, person.password);
      await page.seeText('Неверный email или пароль.');
      await look();
      await register(page, open, person);
      await page.seeText('Нет тренировки');
      await page.click(tab('Статистика'));
      await page.click('text=Замеры');
      await page.seeText('Замеров пока нет.');
    });
  }),

  journey('А14', 'войти другим человеком на том же телефоне: чужих данных нет, свои возвращаются', async ({ page, step, look, open, server, person, newPerson }) => {
    const other = { ...newPerson(), name: 'Борис' };
    const PROGRAM = 'Программа Анны';
    let calories;
    const measured = async (email) => (await server.rows('select m.weight::float8 as weight from user_statistics_measurements m join auth.users u on u.id = m.user_id where u.email = $1', [email])).map((row) => row.weight);
    const openMeasurements = async () => { await page.click(tab('Статистика')); await page.click('text=Замеры'); await page.see('h2=Добавить замеры'); };
    const openPrograms = async () => { await page.click(tab('Тренировки')); await page.click('text=Мои программы'); };

    await step('Анна has a program for today, the numbers of the day, a measurement; she signs out', async () => {
      await register(page, open, person);
      await createProgram(page, PROGRAM, [{ name: 'Ноги Анны', exercise: squat, reps: 8 }]);
      await saveNutrition(page);
      [{ calories }] = await server.rows('select n.calories from nutrition_targets n join auth.users u on u.id = n.user_id where u.email = $1', [person.email]);
      await saveWeight(page, '61.5');
      await page.until(async () => (await measured(person.email)).length === 1, 'the measurement to reach the server');
      await page.click(tab('Главная'));
      for (const text of ['Ноги Анны', String(calories)]) await page.seeText(text);
      await signOut(page);
    });

    await step('Борис makes an account on the same phone: «Главная» is empty', async () => {
      await page.click('text=Регистрация');
      await page.fill('input[type=text]', other.name);
      await signIn(page, other.email, other.password);
      await page.see('.app-bottom-nav');
      for (const text of ['Нет тренировки', 'План не выбран']) await page.seeText(text);
      await look();
      const screen = await page.evaluate('document.body.innerText');
      for (const foreign of ['Ноги Анны', String(calories)]) expect(!screen.includes(foreign), `«Главная» of another person has «${foreign}»`);
      same(await page.count('.day.workout'), 0, 'days of training in his calendar');
    });

    await step('neither the programs, nor the measurements, nor the calculator, nor the cabinet have anything of Анна', async () => {
      await openPrograms();
      await page.see('.training-create-compact');
      await page.see('text=Активные');
      expect(await page.count('.program-list-card-open') === 0 && !(await page.evaluate('document.body.innerText')).includes(PROGRAM), 'the program of another person is in «Мои программы»');
      await openMeasurements();
      await page.seeText('Замеров пока нет.');
      await look();
      await page.click(tab('Питание'));
      await page.see('.nutrition-calculator');
      same(await formValues(page, '.nutrition-calculator .nutrition-grid input'), ['', ''], 'the height and the weight in his calculator');
      await page.click(tab('Главная'));
      await openCabinet(page);
      await page.see(`h2=${other.name}`);
      await seeCabinet(page, { 'Почта': other.email }, 'his cabinet');
      await page.click('button[aria-label="Назад"]');
      // The phone keeps the statistics for itself and sends them: hers must not go to his account.
      same(await measured(other.email), [], 'measurements in his account');
    });

    await step('he adds a measurement of his own and signs out; Анна signs in and finds only hers', async () => {
      await saveWeight(page, '83.2');
      await page.until(async () => (await measured(other.email)).length === 1, 'his measurement to reach the server');
      await page.click(tab('Главная'));
      await signOut(page);
      await signIn(page, person.email, person.password);
      await page.see('.app-bottom-nav');
      for (const text of ['Ноги Анны', String(calories)]) await page.seeText(text);
      await openMeasurements();
      await page.seeText('61,5 кг');
      expect(!(await page.evaluate('document.body.innerText')).includes('83,2'), 'the measurement of another person is in her statistics');
      await look();
      await openPrograms();
      await page.see('.program-list-card-open');
      await page.seeText(PROGRAM);
      same([await measured(person.email), await measured(other.email)], [[61.5], [83.2]], 'the measurements of both');
    });
  }),
];
