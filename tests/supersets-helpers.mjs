// Issue #168: the pure rules of supersets: the editor's list, the workout's rounds and the sheet import.
import assert from 'node:assert/strict';
import {
  createSupersetMembers, dissolveSmallSupersets, formatSupersetRest, groupWorkoutExercises, moveSupersetMember, normalizeSupersetsForSave,
  parseSupersetRest, removeSupersetMember, replaceSupersetMembers, setSupersetRounds, supersetRounds, supersetSummary,
} from '../src/lib/programSupersets.js';
import { closesSupersetRound, groupSessionExercises, nextSupersetSet, supersetLabels, supersetRestOf } from '../src/lib/workoutSupersets.js';
import { formatReport, formatSql, parseCsv, parseScheme, planSupersetImport } from '../scripts/import-supersets.mjs';

const keyOf = (exercise) => exercise.uid ?? exercise.id;
const plain = { id: 'squat', name: 'Приседания', sets: [{ id: 's1', reps: '8' }] };
const members = createSupersetMembers([{ id: 'a', name: 'Жим' }, { id: 'b', name: 'Тяга' }], { group: 'g' });
let list = [plain, ...members];

// The editor: a superset is one block, every member has the same rounds, a lone member is ordinary again.
assert.deepEqual(groupWorkoutExercises(list).map((block) => block.supersetGroup ? block.members.length : 1), [1, 2]);
assert.equal(supersetRounds(members), 3);
assert.equal(supersetSummary(members), '3 круга · отдых 1 мин 30 с');
list = setSupersetRounds(list, 'g', 5);
assert.deepEqual(list.filter((exercise) => exercise.supersetGroup).map((exercise) => exercise.sets.length), [5, 5]);
assert.equal(list[0].sets.length, 1, 'An ordinary exercise keeps its sets');
const moved = moveSupersetMember(list, keyOf(list[1]), 1, keyOf);
assert.deepEqual(moved.map((exercise) => exercise.name), ['Приседания', 'Тяга', 'Жим']);
assert.equal(moveSupersetMember(list, keyOf(list[1]), -1, keyOf), list, 'A member does not leave its superset');
const alone = removeSupersetMember(list, keyOf(list[2]), keyOf);
assert.equal(alone.length, 2);
assert.equal(alone[1].supersetGroup, undefined, 'One exercise left is an ordinary exercise');
assert.equal(alone[1].sets.length, 5, 'It keeps its sets');
const grown = replaceSupersetMembers(list, 'g', [{ id: 'b', name: 'Тяга' }, { id: 'c', name: 'Махи' }]);
assert.deepEqual(grown.map((exercise) => exercise.name), ['Приседания', 'Тяга', 'Махи']);
assert.equal(grown[2].sets.length, 5, 'A new member gets the rounds of its superset');
assert.equal(dissolveSmallSupersets([{ ...members[0] }])[0].supersetGroup, undefined);
const torn = normalizeSupersetsForSave([members[0], plain, { ...members[1], sets: [] }]);
assert.deepEqual(torn.map((exercise) => exercise.name), ['Жим', 'Тяга', 'Приседания'], 'Saved members stand together');
assert.deepEqual(torn.slice(0, 2).map((exercise) => exercise.sets.length), [3, 3]);
assert.equal(formatSupersetRest(0), 'Без отдыха');
assert.equal(formatSupersetRest(105), '1 мин 45 с');
assert.deepEqual(['1:45', '1.45', '105', '0', '61:00', 'abc', '1:75'].map(parseSupersetRest), [105, 105, 105, 0, null, null, null]);

// The workout: rounds go member by member, the rest starts only after the last member of a round.
const set = (id, completed = false, setType = 'working') => ({ id, setNumber: Number(id.slice(-1)), setType, completed });
const session = [
  { id: 'x', sets: [set('x1')] },
  { id: 'a', supersetGroup: 'g', supersetRestSeconds: 90, sets: [set('a1'), set('a2')] },
  { id: 'b', supersetGroup: 'g', supersetRestSeconds: 90, sets: [set('b1'), set('b2')] },
  { id: 'c', supersetGroup: 'lonely', sets: [set('c1')] },
];
const blocks = groupSessionExercises(session);
assert.deepEqual(blocks.map((block) => block.members ? block.members.length : block.exercise.id), ['x', 2, 'c'], 'A member without a partner is an ordinary exercise');
const superset = blocks[1].members;
assert.equal(supersetRestOf(superset, 120), 90);
assert.equal(nextSupersetSet(superset), 'a1');
assert.equal(closesSupersetRound(superset, 'a', session[1].sets[0]), false, 'No rest inside a round');
session[1].sets[0].completed = true;
assert.equal(nextSupersetSet(groupSessionExercises(session)[1].members), 'b1');
assert.equal(closesSupersetRound(groupSessionExercises(session)[1].members, 'b', session[2].sets[0]), true, 'The rest follows the round');
assert.deepEqual([...supersetLabels(session)], [['a', 'A1'], ['b', 'A2']]);

// The import: only a superset whose every member is «Готово» and is in the base is loaded.
assert.deepEqual(parseScheme('3 круга 15-20', 2), { rounds: 3, reps: [15, 20] });
assert.deepEqual(parseScheme('3/15-15', 2), { rounds: 3, reps: [15, 15] });
assert.deepEqual(parseScheme('4 круга', 2), { rounds: 4, reps: null });
assert.equal(parseScheme('12 повторений', 2).rounds, null);
const csv = (rows) => rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
const supersetHead = ['ID суперсета', 'ID программы', 'ID тренировки', 'ID позиции-родителя', 'Порядок в суперсете', 'Название компонента в программе', 'Упражнение из базы', 'Подходов', 'Повторов от', 'Повторов до', 'Кругов / схема', 'Отдых после, сек', 'Статус импорта', 'Исходный файл', 'Исходный лист', 'Исходное название суперсета', 'Тип группы'];
const member = (id, workout, parent, order, name, base, status, title, scheme = '3 круга 15-20') => [id, 'P1', workout, parent, order, name, base, '', '', '', scheme, '60', status, 'Зал/a.xlsx', 'Программа 1', title, 'Через + / одна строка'];
const supersetRows = parseCsv(csv([supersetHead,
  member('SS1', 'W2', 'E3', 2, 'скручивания, "на фитболе"', 'Скручивания на фитболе', 'Готово', 'Суперсет: Гиперэкстензия + Скручивания'),
  member('SS1', 'W2', 'E3', 1, 'Гиперэкстензия', 'Гиперэкстензия в тренажёре', 'Готово', 'Суперсет: Гиперэкстензия + Скручивания'),
  member('SS2', 'W1', 'E1', 1, 'Жим', 'Жим гантелей стоя', 'Готово', 'Жим+планка'),
  member('SS2', 'W1', 'E1', 2, 'Планка', '', 'На проверку', 'Жим+планка'),
]));
const positionRows = parseCsv(csv([['ID позиции', 'ID программы', 'ID тренировки', 'Источник: столбец'], ['E1', 'P1', 'W1', '2'], ['E3', 'P1', 'W2', '2']]));
assert.equal(supersetRows[0]['Название компонента в программе'], 'скручивания, "на фитболе"', 'Quoted cells are read whole');
const workouts = () => [{ exercises: [{ name: 'Жим + планка', prescription: '3 круга' }] }, { exercises: [{ name: 'Присед', prescription: '4*10' }, { name: 'Суперсет: Гиперэкстензия+скручивания', prescription: '3 круга 15-20' }] }];
const catalog = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Программа', source_key: 'Зал/a.xlsx|Программа 1|c2', source_payload: { cycle: { workouts: workouts() }, weeks: [{ number: 1, workouts: workouts() }] } }];
const plan = planSupersetImport({ supersetRows, positionRows, catalog });
assert.deepEqual(plan.loaded.map((item) => item.id), ['SS1']);
assert.deepEqual(plan.skipped.map((item) => item.id), ['SS2']);
assert.match(plan.skipped[0].reasons.join(' '), /на проверке: «Планка».*нет в базе упражнений: «Планка»/);
for (const list of [plan.changes[0].source_payload.cycle.workouts, plan.changes[0].source_payload.weeks[0].workouts]) {
  assert.deepEqual(list[0].exercises, workouts()[0].exercises, 'A superset on review stays as it was');
  assert.deepEqual(list[1].exercises.slice(1), [
    { name: 'Гиперэкстензия в тренажёре', prescription: '3 круга 15-20', superset_group: 'SS1', superset_rest_seconds: 60, sets: [{ reps: 15 }, { reps: 15 }, { reps: 15 }] },
    { name: 'Скручивания на фитболе', prescription: '3 круга 15-20', superset_group: 'SS1', superset_rest_seconds: 60, sets: [{ reps: 20 }, { reps: 20 }, { reps: 20 }] },
  ]);
}
assert.equal(catalog[0].source_payload.cycle.workouts[1].exercises.length, 2, 'The dump itself is not changed');
assert.match(formatReport(plan), /Загрузится: 1\. Пропущено: 1\./);
assert.match(formatSql(plan.changes), /^update public\.catalog_programs set source_payload = \$superset\$\{.*\}\$superset\$::jsonb, updated_at = now\(\) where id = '11111111-1111-4111-8111-111111111111';\n$/);
assert.equal(planSupersetImport({ supersetRows, positionRows, catalog: [] }).skipped.length, 2, 'A program missing in the catalog is reported, not guessed');

console.log('Superset helpers passed: editor list, workout rounds and the sheet import plan.');
