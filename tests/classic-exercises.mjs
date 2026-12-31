// Classic exercises (#275): a star after the name of the well-known basics and the «Классика» button
// that leaves only them. The list was agreed with the owner by name; it is kept by `canonical_key`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeCatalogSearch } from '../src/lib/exerciseCatalogV2.js';
import { implementFamilyOf } from '../src/lib/exerciseImplements.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

globalThis.__classicTest = { normalizeCatalogSearch };
const source = read('src/lib/exerciseLibrary.js')
  .replace("import { supabase } from './supabase.js';", 'const supabase = null;')
  .replace("import { normalizeCatalogSearch } from './exerciseCatalogV2.js';", 'const normalizeCatalogSearch = globalThis.__classicTest.normalizeCatalogSearch;')
  .replace("import { signVariationMedia } from './exerciseVariationSelection.js';", 'const signVariationMedia = async axes => axes;')
  // The cards of one movement are one row of a list (#178): the real module, by its full address,
  // since a module read from a data: address cannot follow a relative one.
  .replace("from './exerciseImplements.js';", `from ${JSON.stringify(new URL('../src/lib/exerciseImplements.js', import.meta.url).href)};`)
  .replace("import.meta.env.VITE_EXERCISE_CATALOG_V2 === 'true'", 'true');
const library = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { CLASSIC_EXERCISE_KEYS, isClassicExercise, filterExerciseList, linkedExerciseFilters, exerciseMuscleTags } = library;

// The five sheets of the rebuilt base, as the app lists them.
const base = [['legs', 'Ноги'], ['chest', 'Грудь'], ['arms', 'Руки'], ['shoulders', 'Плечи'], ['back', 'Спина']]
  .flatMap(([file, group]) => {
    const snapshot = JSON.parse(read(`data/exercise-catalog/rebuilt-${file}-from-sheet.json`));
    return snapshot.exercises.map(row => ({
      ...row, id: `${file}-${row.source_row}`, owner_id: null, muscle_group: group, source_sheet: snapshot.source_sheet,
    }));
  });
assert.equal(base.length, 344);

// ---- The agreed list, by the main muscle group of the exercise.
// It was agreed by the names of the cards. Since #178 the cards of one movement carry its name alone
// and «Снаряд» tells them apart, so a card is named here by the name it was agreed under (`was`).
const agreedName = exercise => implementFamilyOf(exercise)?.member.was ?? exercise.name;
const AGREED = {
  'ППБ': ['Приседания со штангой на плечах', 'Приседания со штангой на груди', 'Приседания без отягощения', 'Приседания в тренажёре Смита',
    'Гакк-приседания в наклонном тренажёре (классические)', 'Выпады вперёд', 'Жим ногами в наклонном тренажёре (в две ноги)', 'Разгибания ног в тренажёре'],
  'ЗПП': ['Сгибания ног сидя в тренажёре', 'Сгибания ног лёжа в тренажёре', 'Румынская тяга со штангой', 'Румынская тяга с гантелями'],
  'Ягодицы': ['Выпады назад', 'Болгарские выпады', 'Выпады в ходьбе', 'Становая тяга классическая', 'Становая тяга сумо со штангой',
    'Ягодичный мост на полу', 'Ягодичный мост с опорой', 'Отведение ног сидя в тренажёре',
    'Гиперэкстензия в наклонном тренажёре на двух ногах (стопы параллельно)'],
  'Приводящие': ['Сведение ног сидя в тренажёре'],
  'Икроножные': ['Подъёмы на носки стоя в тренажёре', 'Подъёмы на носки сидя в тренажёре'],
  'Грудные': ['Жим штанги лёжа на горизонтальной скамье', 'Жим гантелей лёжа на горизонтальной скамье', 'Жим штанги лёжа на наклонной скамье',
    'Жим гантелей лёжа на наклонной скамье', 'Жим сидя в рычажном тренажёре вперёд', 'Разведения гантелей лёжа на горизонтальной скамье',
    'Сведения рук сидя в тренажёре «Бабочка» с рукоятями', 'Сведения рук в кроссовере сверху вниз', 'Отжимания от пола на прямых ногах',
    'Отжимания на параллельных брусьях'],
  'Широчайшие': ['Подтягивания на перекладине прямым хватом', 'Подтягивания на перекладине обратным хватом', 'Подтягивания в гравитроне прямым хватом',
    'Тяга верхнего блока к груди', 'Горизонтальная тяга параллельным хватом', 'Тяга штанги в наклоне', 'Тяга Т-грифа',
    'Тяга гантелей в наклоне в одну руку', 'Пуловер с гантелью'],
  'Трапеция': ['Шраги со штангой', 'Шраги с гантелями'],
  'Разгибатели спины': ['Гиперэкстензия в наклонном тренажёре'],
  'Передняя дельта': ['Жим штанги стоя', 'Жим гантелей сидя', 'Жим Арнольда с гантелями сидя', 'Подъём гантелей перед собой'],
  'Средняя дельта': ['Тяга штанги к подбородку стоя', 'Подъём гантелей через стороны'],
  'Задняя дельта': ['Тяга к лицу в кроссовере', 'Разведения гантелей в наклоне на заднюю дельту', 'Обратная бабочка двумя руками'],
  'Бицепс': ['Сгибания рук со штангой стоя', 'Сгибания рук с гантелями стоя', 'Сгибания рук со штангой на скамье Скотта',
    'Концентрированное сгибание руки с гантелью сидя'],
  'Трицепс': ['Разгибания рук с гантелями из-за головы стоя', 'Разгибания рук стоя в кроссовере лицом к блоку', 'Обратные отжимания от скамьи',
    'Французский жим со штангой лёжа'],
  'Предплечья': ['Сгибания запястий со штангой сидя'],
};
const classics = base.filter(isClassicExercise);
assert.equal(classics.length, 64);
assert.equal(CLASSIC_EXERCISE_KEYS.size, 64, 'every key of the list is an exercise of the base');
const byGroup = {};
for (const exercise of classics) (byGroup[exerciseMuscleTags(exercise)[0]] ??= []).push(agreedName(exercise));
assert.deepEqual(Object.fromEntries(Object.entries(byGroup).map(([group, names]) => [group, names.sort()])),
  Object.fromEntries(Object.entries(AGREED).map(([group, names]) => [group, [...names].sort()])), 'the stars stand where they were agreed');

// A person's own exercise is never classic, whatever its key says. A program row carries `canonicalKey`.
assert.equal(isClassicExercise({ owner_id: 'me', canonical_key: 'rebuild_chest_1' }), false);
assert.equal(isClassicExercise({ canonicalKey: 'rebuild_chest_1' }), true);
assert.equal(isClassicExercise({ canonical_key: 'rebuild_chest_6' }), false);
assert.equal(isClassicExercise(null), false);

// ---- The filter: only the classics, together with the other filters and the search.
assert.equal(filterExerciseList(base).length, 344);
assert.equal(filterExerciseList(base, { classicOnly: true }).length, 64);
assert.deepEqual(filterExerciseList(base, { classicOnly: true, muscleGroup: 'Грудные', equipment: 'Штанга' }).map(agreedName).sort(),
  ['Жим штанги лёжа на горизонтальной скамье', 'Жим штанги лёжа на наклонной скамье']);
assert.deepEqual(filterExerciseList(base, { classicOnly: true, query: 'подтягивания' }).map(item => item.name).sort(),
  ['Подтягивания в гравитроне прямым хватом', 'Подтягивания на перекладине обратным хватом', 'Подтягивания на перекладине прямым хватом']);

// ---- «Классика» stands above the three linked filters (#254): they offer only what the classics have,
// and no way through them ends in an empty list.
const off = linkedExerciseFilters(base);
assert.equal(off.hasClassics, true);
assert.equal(off.selected.classicOnly, false);
const on = linkedExerciseFilters(base, { classicOnly: true });
assert.equal(on.selected.classicOnly, true);
assert(on.muscleGroups.length > 10 && on.muscleGroups.length <= off.muscleGroups.length);
assert(on.equipmentOptions.length < off.equipmentOptions.length, 'equipment no classic exercise uses is not offered');
let paths = 0;
for (const muscleGroup of on.muscleGroups) {
  const afterGroup = linkedExerciseFilters(base, { classicOnly: true, muscleGroup });
  for (const equipment of afterGroup.equipmentOptions) {
    const afterEquipment = linkedExerciseFilters(base, { classicOnly: true, muscleGroup, equipment });
    for (const movementType of afterEquipment.movementTypes) {
      paths += 1;
      const found = filterExerciseList(base, { classicOnly: true, muscleGroup, equipment, movementType });
      assert(found.length > 0, `Empty list for «Классика» + ${muscleGroup} / ${equipment} / ${movementType}`);
      assert(found.every(isClassicExercise));
    }
  }
}
assert(paths > 60);
// Turned on over a choice the classics do not have: the choice goes back to «Все», the list is not empty.
// Checked from every choice the whole base allows.
let turnedOn = 0;
let corrected = 0;
for (const muscleGroup of off.muscleGroups) {
  for (const equipment of linkedExerciseFilters(base, { muscleGroup }).equipmentOptions) {
    for (const movementType of linkedExerciseFilters(base, { muscleGroup, equipment }).movementTypes) {
      turnedOn += 1;
      const { selected } = linkedExerciseFilters(base, { classicOnly: true, muscleGroup, equipment, movementType });
      assert.equal(selected.classicOnly, true);
      if (selected.muscleGroup !== muscleGroup || selected.equipment !== equipment || selected.movementType !== movementType) corrected += 1;
      assert(filterExerciseList(base, selected).length > 0, `«Классика» over ${muscleGroup} / ${equipment} / ${movementType} left an empty list`);
    }
  }
}
assert(turnedOn > 300 && corrected > 0 && corrected < turnedOn);
assert.deepEqual(linkedExerciseFilters(base, { classicOnly: true, muscleGroup: 'Грудные', equipment: 'Штанга', movementType: 'Жим' }).selected,
  { muscleGroup: 'Грудные', equipment: 'Штанга', movementType: 'Жим', classicOnly: true }, 'a choice the classics have is kept');
// A list without classics, as a person's own exercises, has no such choice: it cannot be left on.
const mine = [{ id: 'm1', name: 'Наклоны головы', owner_id: 'me', muscle_group: 'Шея', equipment: 'Свой вес' }];
const own = linkedExerciseFilters(mine, { classicOnly: true });
assert.equal(own.hasClassics, false);
assert.equal(own.selected.classicOnly, false);

// ---- The screens: the star after the name, the button beside the filters.
const mark = read('src/components/ClassicExerciseMark.jsx');
const browser = read('src/components/TrainingExerciseBrowser.jsx');
const picker = read('src/components/ExerciseLibraryPicker.jsx');
assert.match(mark, /if \(!isClassicExercise\(exercise\)\) return null;/);
assert.match(mark, /role="img" aria-label="Классическое упражнение"/, 'the star is read aloud');
assert.match(mark, /aria-pressed=\{active\}[\s\S]*?aria-label="Только классические упражнения"[\s\S]*?<span>Классика<\/span>/);
for (const [name, file] of [['browser', browser], ['picker', picker]]) {
  assert.match(file, /<strong>\{exercise\.name\}<ClassicExerciseMark exercise=\{exercise\} \/><\/strong>/, `${name}: the star follows the name`);
  assert.match(file, /\{hasClassics && <ClassicExerciseToggle active=\{classicOnly\} onChange=\{\(?value\)? => chooseFilter\(\{ classicOnly: value \}\)\} \/>\}/,
    `${name}: the button is there only when the list has classics`);
  assert.match(file, /linkedFilters\(\{ muscleGroup, equipment, (?:movementType, )?classicOnly, \.\.\.change \}\)/, `${name}: the choice goes through the link`);
}
// Training → Exercises: the button is a sibling of the «Фильтры» icon, outside the filter panel.
assert.match(browser, /<FilterIcon \/><\/button>\s*<\/div>\s*\{hasClassics && <ClassicExerciseToggle/);
assert.match(browser, /query, muscleGroup, equipment, movementType, classicOnly,/);
assert.match(browser, /const anyFilter = hasFilters \|\| classicOnly;/);
assert.match(browser, /\{\(query \|\| anyFilter\) &&\s*<button type="button" onClick=\{clearFilters\}>Сбросить фильтры<\/button>\}/, '«Сбросить фильтры» of the count line turns the button off too');
assert.match(browser, /function clearFilters\(\) \{ setQuery\(''\); setFilterChoice\(NO_FILTERS\); \}/);
assert.match(browser, /const NO_FILTERS = \{ muscleGroup: 'Все', equipment: 'Все', movementType: 'Все', classicOnly: false \};/);
// The picker: its own line under the two filters, so their values keep their width at 375px.
// (#361: the filters and the button stand together on «Все упражнения» of a replacement, hence the fragment.)
assert.match(picker, /<\/div>\s*\{hasClassics && <ClassicExerciseToggle[^\n]*\n\s*(?:<\/>\}\s*)?<\/section>/);
assert.match(picker, /const filterConfig = useMemo\(\(\) => \(\{ query, muscleGroup, equipment, classicOnly \}\)/);

// ---- The look: tokens only, 38px as a button with a word, 12px as a small button.
const css = ['design-system', 'exercises'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
assert.match(css, /\.classic-exercise-toggle \{[^}]*height: var\(--control-button\);[^}]*border-radius: var\(--radius-sm\);/);
assert.match(css, /:is\(#root, body\) \.classic-exercise-toggle,\s*:is\(#root, body\) \.classic-exercise-toggle > span \{[^}]*font-size: var\(--text-caption\) !important;/);
assert.match(css, /\.classic-exercise-toggle\.active \{ border-color: var\(--ink\); background: var\(--ink\); color: var\(--surface\); \}/);
assert.match(css, /html\[data-theme='dark'\] \{ --classic-star: /, 'the star has its dark-theme colour');
assert.match(css, /\.classic-exercise-mark \{[^}]*color: var\(--classic-star\);/);
assert.match(css, /\.exercise-library-top > \.classic-exercise-toggle \{ justify-self: start; \}/);
// The sheet of the exercises holds many features (issue #210): the rules whose selector names the star or its button.
function rulesOf(sheet, feature) {
  const text = sheet.replace(/\/\*[^]*?\*\//g, '');
  const found = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open < 0) break;
    let depth = 1;
    let close = open + 1;
    for (; close < text.length && depth; close += 1) {
      if (text[close] === '{') depth += 1;
      else if (text[close] === '}') depth -= 1;
    }
    const prelude = text.slice(index, open).trim();
    const start = open - text.slice(index, open).trimStart().length;
    if (/^@(media|supports)/.test(prelude)) {
      const inner = rulesOf(text.slice(open + 1, close - 1), feature);
      if (inner) found.push(`${text.slice(start, open + 1)}\n${inner}\n}`);
    } else if (feature.test(prelude)) found.push(text.slice(start, close));
    index = close;
  }
  return found.join('\n');
}
const classicCss = rulesOf(css, /classic-exercise/);
assert.match(classicCss, /\.classic-exercise-toggle \{/);
assert.match(classicCss, /\.classic-exercise-mark \{/);
assert.doesNotMatch(classicCss, /font-size:\s*\d/, 'no size of its own: the tokens of the scale');
// A long classic name is not clamped to two lines: the clamp would cut the star off with the third line.
assert.match(css, /\.exercise-library-row-copy > strong:has\(\.classic-exercise-mark\) \{[^}]*display: block;[^}]*-webkit-line-clamp: unset;[^}]*overflow: visible;/);

// ---- The stands keep loading: their stub of the library exports what the screens import.
const stand = read('tests/ui/mock-services.js');
assert.match(stand, /export const isClassicExercise = /);
assert.match(stand, /hasClassics: false/);

// ---- Told where the rules live.
assert.match(read('docs/design-system.md'), /## Classic exercises: a star and the «Классика» button — December 2026 \(#275\)/);
assert.match(read('AGENTS.md'), /### Classic exercises \(#275\)/);
assert.match(read('docs/user-journeys.md'), /^- \[x\] \*\*У8\. Оставить только классические упражнения\*\*/m);

console.log(`Classic exercises verified: ${classics.length} stars, ${paths} paths through the filters with «Классика».`);
