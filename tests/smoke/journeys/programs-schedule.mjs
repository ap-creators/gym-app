// Programs: a new date for one workout in «График» (#292).
import { tab, journey, expect, same, iso, register, createProgram, chooseDay } from './common.mjs';

export const journeys = [
  // #292: «Перенести на другую дату» of the «График» tab. The date moves only the chosen workout;
  // after it the app asks whether the rest of the program moves too. The message that follows
  // takes the move back with «Вернуть».
  journey('П11', 'перенести тренировку на другую дату в «Графике»: только её, «Вернуть», потом её и все оставшиеся', async ({ page, step, look, open, server, person }) => {
    const squat = 'Приседания со штангой на плечах';
    const bench = 'Жим штанги лёжа на горизонтальной скамье';
    const deadlift = 'Румынская тяга со штангой';
    const plus = (day, days) => { const date = new Date(`${day}T12:00:00`); date.setDate(date.getDate() + days); return iso(date); };
    let me;
    let before;
    let later;
    // The workouts still to do, in the order of the plan.
    const plan = async () => (await server.rows(`select sw.workout_name, sw.scheduled_date::text as day from scheduled_workouts sw
      join user_programs up on up.id = sw.user_program_id where up.user_id = $1 and sw.status = 'scheduled' order by sw.sequence_number`, [me])).map((row) => `${row.workout_name} ${row.day}`);
    const shown = () => page.evaluate(`window.__smoke.find('.owned-schedule-row-copy > strong').map((node) => node.innerText.trim())`);
    const names = (rows) => rows.map((row) => row.split(' ')[0]);
    const day = (row) => row.split(' ')[1];
    const openMove = async (date) => {
      await page.click('.owned-schedule-row-head', { nth: 1 });
      await page.click('text=Перенести на другую дату');
      await page.pick('.owned-schedule-confirm input', date);
    };

    await step('a program of three workouts that starts today, its «График»', async () => {
      await register(page, open, person);
      me = (await server.rows('select id from auth.users where email = $1', [person.email]))[0]?.id;
      await createProgram(page, 'Три тренировки', [{ name: 'Ноги', exercise: squat, reps: 8 }, { name: 'Грудь', exercise: bench, reps: 10 }, { name: 'Спина', exercise: deadlift, reps: 10 }]);
      before = await plan();
      same(names(before).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the plan starts with the three workouts');
      await page.click(tab('Тренировки'));
      await page.click('text=Мои программы');
      await page.click('.program-list-card-heading strong');
      await page.click('text=График');
      same((await shown()).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the rows of «График»');
    });

    await step('«Грудь» → a day after «Спина»: the date field fits, then the question', async () => {
      later = plus(day(before[2]), 1);
      await openMove(later);
      const fits = await page.evaluate(`(() => { const field = document.querySelector('.owned-schedule-confirm input').getBoundingClientRect(); const box = document.querySelector('.owned-schedule-confirm').getBoundingClientRect(); return field.left >= box.left && field.right <= box.right && Math.round(field.height); })()`);
      same(fits, 32, 'the date field stays inside its panel and is 32px high');
      same(await plan(), before, 'the date alone moves nothing');
      await look();
      await page.click('text=Продолжить');
      await page.seeText('Что подвинуть на');
      same(await plan(), before, 'nor does the question');
      await look();
    });

    await step('«Только эту тренировку»: «Грудь» steps over «Спина», the others keep their dates', async () => {
      await page.click('text=Только эту тренировку');
      await page.seeText('Перенесли на');
      const wanted = before.map((row, index) => (index === 1 ? `Грудь ${later}` : row))
        .map((row, index) => ({ row, index })).sort((a, b) => day(a.row).localeCompare(day(b.row)) || a.index - b.index).map((item) => item.row);
      same(await plan(), wanted, 'the plan');
      same(names(wanted).slice(0, 3), ['Ноги', 'Спина', 'Грудь'], '«Грудь» is after «Спина» now');
      same((await shown()).slice(0, 3), ['Ноги', 'Спина', 'Грудь'], 'the rows of «График»');
      await look();
    });

    await step('«Вернуть» takes the move back', async () => {
      await page.click('text=Вернуть');
      await page.seeText('Вернули как было');
      same(await plan(), before, 'the plan');
      same((await shown()).slice(0, 3), ['Ноги', 'Грудь', 'Спина'], 'the rows of «График»');
    });

    await step('«Эту и все оставшиеся»: «Грудь» and everything after it move, «Ноги» stays', async () => {
      const target = plus(day(before[1]), 2);
      await openMove(target);
      await page.click('text=Продолжить');
      await page.click('text=Эту и все оставшиеся');
      await page.seeText('Перенесли с');
      const after = await plan();
      same(names(after), names(before), 'the order of the workouts');
      same(after[0], before[0], '«Ноги»');
      same(after[1], `Грудь ${target}`, '«Грудь»');
      expect(after.slice(2).every((row, index) => day(row) > day(before[index + 2])), `every workout after «Грудь» is later than it was: ${JSON.stringify(after)}`);
      expect(after.every((row, index) => !index || day(row) >= day(after[index - 1])), `the dates go in the order of the plan: ${JSON.stringify(after)}`);
      later = target;
      await look();
    });

    await step('after a reload the home calendar has «Грудь» on its new day', async () => {
      const kept = await plan();
      await page.reload();
      await page.see('.app-bottom-nav');
      await page.click(tab('Главная'));
      await chooseDay(page, new Date(`${later}T12:00:00`));
      await page.seeText('Грудь');
      same(await plan(), kept, 'the plan after the reload');
      await look();
    });
  }),
];
