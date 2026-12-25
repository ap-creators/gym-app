// Issue #172: «разгибания» brought push-ups, Romanian deadlifts and leg presses, because the search
// looked for the letters anywhere in the description. A query word now finds an exercise by a whole
// word of its name, of a hidden search name or of a tag (muscles, equipment), in any form of the word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCatalogSearch } from '../src/lib/exerciseCatalogV2.js';

globalThis.__searchTest = { normalizeCatalogSearch };
const source = readFileSync(new URL('../src/lib/exerciseLibrary.js', import.meta.url), 'utf8')
  .replace("import { supabase } from './supabase.js';", 'const supabase = null;')
  .replace("import { normalizeCatalogSearch } from './exerciseCatalogV2.js';", 'const normalizeCatalogSearch = globalThis.__searchTest.normalizeCatalogSearch;')
  .replace("import { signVariationMedia } from './exerciseVariationSelection.js';", 'const signVariationMedia = async axes => axes;')
  // The cards of one movement are one row of a list (#178): the real module, by its full address,
  // since a module read from a data: address cannot follow a relative one.
  .replace("from './exerciseImplements.js';", `from ${JSON.stringify(new URL('../src/lib/exerciseImplements.js', import.meta.url).href)};`)
  .replace("import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true'", 'true');
const { filterExerciseList, exerciseMatchesSearch, exerciseSearchStem } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

// The five sheets of the base as they are in the repository, with the hidden search names the live
// base keeps for the exercises this issue is about (they are not part of the sheets).
const hiddenNames = (name) => {
  if (/^Французский жим.*лёжа/.test(name)) return ['разгибания рук лёжа', 'разгибания рук на трицепс лёжа', 'скаллкрашер'];
  if (/^Французский жим.*из-за головы/.test(name)) return ['разгибания рук из-за головы', 'трицепс из-за головы'];
  if (/^Отжимания от пола/.test(name)) return ['классические отжимания', 'отжимания'];
  if (/^Жим ногами/.test(name)) return ['жим платформы ногами', 'leg press'];
  if (/гиперэкстенз/i.test(name)) return ['гиперэкстензии'];
  return [];
};
const sheets = { legs: 'Ноги', chest: 'Грудь', arms: 'Руки', shoulders: 'Плечи', back: 'Спина' };
const catalog = Object.entries(sheets).flatMap(([file, group]) =>
  JSON.parse(readFileSync(new URL(`../data/exercise-catalog/rebuilt-${file}-from-sheet.json`, import.meta.url), 'utf8')).exercises
    .map(row => ({ ...row, muscle_group: group, movement_type: 'Силовое', aliases: hiddenNames(row.name).map(alias => ({ alias })) })));
assert.equal(catalog.length, 344);

const search = (query, rows = catalog) => filterExerciseList(rows, { query });
const names = (query) => search(query).map(row => row.name);
const lower = (value) => normalizeCatalogSearch(value);

// --- The reported query -------------------------------------------------------------------------
const extensions = search('разгибания');
const namedExtensions = catalog.filter(row => /разгибан/i.test(row.name));
assert.equal(namedExtensions.length, 18, 'The sheets hold 18 exercises named «Разгибания…» / «Разгибание…»');
for (const row of namedExtensions) assert(extensions.includes(row), `«${row.name}» is found by «разгибания»`);
assert(names('разгибания').includes('Разгибание одной руки с гантелью лёжа'), 'The singular form of the name is found by the plural query');
assert.equal(names('разгибания').filter(name => name.startsWith('Французский жим')).length, 3,
  'An exercise with a hidden search name «разгибания рук …» is found');
for (const row of extensions) {
  const reason = [row.name, ...row.aliases.map(alias => alias.alias)].join(' ');
  assert.match(lower(reason), /(^| )разгибан/, `«${row.name}» is in the results only for a name of its own`);
}
for (const unwanted of ['Отжимания', 'Алмазные отжимания', 'Румынская тяга', 'Жим ногами', 'Махи гирей', 'Наклоны вперёд', 'Приседания плие']) {
  assert(!names('разгибания').some(name => name.startsWith(unwanted)), `«${unwanted}…» is not a result of «разгибания»`);
}
assert(catalog.some(row => /^Отжимания/.test(row.name) && /разгибани/i.test(row.description || '')),
  'The sheets still describe push-ups with the word, so this test keeps its meaning');
assert.deepEqual(names('разгибание'), names('разгибания'), 'Singular and plural give the same list');

// --- Hyperextensions are not «разгибания» -------------------------------------------------------
// The live base listed them for the hidden name «разгибания спины»; the migration removes it.
const hyperextensions = catalog.filter(row => /гиперэкстенз/i.test(row.name));
assert.equal(hyperextensions.length, 8);
assert(!names('разгибания').some(name => /гиперэкстенз/i.test(name)), 'A hyperextension is not a result of «разгибания»');
assert.equal(names('разгибания').length, 21, '18 named extensions and 3 French presses');
for (const row of hyperextensions) assert(search('гиперэкстензия').includes(row), `«${row.name}» is still found by its own name`);
const withOldName = hyperextensions.map(row => ({ ...row, aliases: [...row.aliases, { alias: 'разгибания спины' }] }));
assert.equal(search('разгибания', withOldName).length, 8, 'With the old hidden name they would be listed: the base must not keep it');
const aliasMigration = readFileSync(new URL('../supabase/migrations/20261207120000_drop_back_extension_search_alias.sql', import.meta.url), 'utf8');
assert.match(aliasMigration, /delete from public\.exercise_aliases\s+where lower\(btrim\(alias\)\) = 'разгибания спины';/);
assert.deepEqual(names('разгибаний'), names('разгибания'));
assert.deepEqual(names('РАЗГИБАНИЯ  '), names('разгибания'));

// --- Whole words, not letters inside a word -----------------------------------------------------
assert(names('жим').length > 40);
assert(!names('жим').some(name => /^(Алмазные )?отжимания/i.test(name)), '«жим» is not «отжимания»');
assert(names('сгибания').length > 20);
assert(!names('сгибания').some(name => /^Разгибани/.test(name)), '«сгибания» is not «разгибания»');
assert(names('сгибания').includes('Сгибание руки стоя'));
// Issue #178: a card that no longer names its implement is still found by the name it had and by
// the implement itself.
assert(search('штангой на плечах').some(row => row.canonical_key === 'rebuild_legs_2'), '«Приседания» is found by «со штангой на плечах»');
assert(search('румынская гантели').some(row => row.canonical_key === 'rebuild_legs_60'));

// --- A word that is still being typed -----------------------------------------------------------
for (const typed of ['р', 'раз', 'разг', 'разгиб', 'разгибани']) {
  for (const row of namedExtensions) assert(search(typed).includes(row), `«${row.name}» stays in the list while «${typed}» is typed`);
}

// --- Several words: every one must be found -----------------------------------------------------
assert(names('разгибания рук').length >= 10);
assert(!names('разгибания рук').includes('Разгибания ног в тренажёре'));
assert(names('разгибания ног').includes('Разгибания ног в тренажёре'));
assert(names('жим лежа').every(name => /жим/i.test(name)), '«жим лежа» lists presses only');
assert.equal(names('leg press').length, 4);
assert(names('leg press').every(name => name.startsWith('Жим ногами')), 'A hidden English name finds its exercise');

// --- Tags: muscles and equipment ----------------------------------------------------------------
const one = (fields) => ({ id: 'x', name: 'Проверочное упражнение', ...fields });
assert(exerciseMatchesSearch(one({ muscle_tags: ['Трицепс', 'Грудные'] }), 'трицепс'));
assert(exerciseMatchesSearch(one({ muscle_tags: ['Задняя поверхность бедра (ЗПБ)'] }), 'зпп'), 'The compact tag shown on the card is searchable');
assert(exerciseMatchesSearch(one({ muscle_group: 'Грудь' }), 'груди'));
assert(exerciseMatchesSearch(one({ target_muscle: 'Широчайшие' }), 'широчайшие'));
assert(exerciseMatchesSearch(one({ equipment: 'Гантели' }), 'гантелями'));
assert(exerciseMatchesSearch(one({ equipment: 'Тренажёр Смита' }), 'смит'));
assert(exerciseMatchesSearch(one({ aliases: [{ alias: 'Bench Press' }] }), 'press bench'));
assert(exerciseMatchesSearch(one({ family_name_ru: 'Жимы от груди' }), 'жим'));
assert(exerciseMatchesSearch(one({}), ''), 'An empty query filters nothing');
assert(exerciseMatchesSearch(one({}), '  —  '));

// --- What is not searched -----------------------------------------------------------------------
assert(!exerciseMatchesSearch(one({ description: 'В верхней точке завершите разгибание рук.' }), 'разгибание'), 'The description is not searched');
assert(!exerciseMatchesSearch(one({ synergists: 'Трицепс, передняя дельта' }), 'трицепс'), 'Muscles outside the tags are not searched');
assert(!exerciseMatchesSearch(one({ movement_type: 'Силовое' }), 'силовое'));
assert(!exerciseMatchesSearch(one({ muscle_tags: ['Разгибатели спины'] }), 'разгибания'), '«Разгибатели» is another word');

// --- Word forms ---------------------------------------------------------------------------------
const sameStem = (...words) => new Set(words.map(exerciseSearchStem)).size === 1;
assert(sameStem('разгибания', 'разгибание', 'разгибаний', 'разгибанием'));
assert(sameStem('гантели', 'гантель', 'гантелей', 'гантелями', 'гантелью'));
assert(sameStem('штанга', 'штанги', 'штангой', 'штангу'));
assert(sameStem('ноги', 'ног', 'ногами', 'ногах'));
assert(sameStem('жим', 'жимы', 'жима', 'жимом'));
assert(sameStem('тренажер', 'тренажере', 'тренажером', 'тренажеров'));
assert(sameStem('верхний', 'верхнего', 'верхнем'));
assert.equal(exerciseSearchStem('жим'), 'жим', 'A stem is never shorter than three letters');
assert.equal(exerciseSearchStem('press'), 'press', 'Latin words are left as typed');
assert.notEqual(exerciseSearchStem('стоя'), exerciseSearchStem('стопы'));
assert.notEqual(exerciseSearchStem('сгибания'), exerciseSearchStem('разгибания'));
assert(!names('стоя').some(name => !/стоя/i.test(name) && /стопы/i.test(name)), '«стоя» does not find «стопы параллельно»');

// --- The filters still narrow the search --------------------------------------------------------
assert(filterExerciseList(catalog, { query: 'разгибания', muscleGroup: 'Ноги' }).every(row => row.muscle_group === 'Ноги'));
assert.equal(filterExerciseList(catalog, { query: 'разгибания', equipment: 'Гантели' })
  .every(row => row.equipment === 'Гантели'), true);
assert.equal(filterExerciseList(catalog).length, 344, 'No query and no filters: the whole list');

// --- Source contract ----------------------------------------------------------------------------
const matcher = source.slice(source.indexOf('export function exerciseMatchesSearch'), source.indexOf('export function filterExerciseList'));
assert(matcher.length > 0);
assert.doesNotMatch(matcher, /\.description|\.synergists|\.movement_type/, 'The search reads names and tags only');
assert.doesNotMatch(matcher, /\.includes\(token\)/, 'Words are matched whole, not as a substring of the text');

console.log('Exercise search relevance contracts passed.');
