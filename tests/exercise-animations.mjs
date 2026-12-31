// Verify each approved variation against the stable catalogue identity and both WebP files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXERCISE_ANIMATIONS, EXERCISE_ANIMATION_FORMAT, EXERCISE_ANIMATION_AVAILABLE } from '../src/lib/exerciseAnimationManifest.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../src/lib/exerciseAnimationBindings.js';
import { EXERCISE_ANIMATION_DIR, exerciseAnimationFile, exerciseAnimationUrl } from '../src/lib/exerciseAnimations.js';
import { LIMB_SPLITS } from '../src/lib/exerciseLimbSplit.js';
import { axesAlwaysOf } from '../src/lib/catalogAxesNotAsked.js';
// Issue #283: a card is shown without its one-option axes; its choices are those of the rest.
// Issue #239: a card that asked how many arms or legs work is two exercises now, the card and its pair
// «… в одну руку» / «… на одной ноге», a row of its own with the same axes. The checks below still name
// a clip by the full choice of the axes, as the catalogue snapshots have them; `clip` asks the exercise
// that is done so: the pair for the option of one arm or leg, the card for the rest.
const splitOf = exercise => LIMB_SPLITS.find(item => item.id === exercise?.id);
function clip(exercise, selected, theme) {
  const split = splitOf(exercise);
  const at = split ? exercise.variation_axes.findIndex(axis => axis.label === split.axis) : -1;
  if (at < 0 || !selected || selected.length <= at) return exerciseAnimationFile(exercise, selected, theme);
  const rest = selected.filter((_, index) => index !== at);
  if (selected[at] === split.one) return exerciseAnimationFile({ ...exercise, id:split.pair.id, catalog_number:exercise.catalog_number === undefined ? undefined : split.pair.number }, rest, theme);
  // The rows of the back keep the widths of «Руки и хват» as a choice of the card.
  return exerciseAnimationFile(exercise, split.both.length > 1 ? selected : rest, theme);
}
// The axes a full choice is made of: every axis but the one-option ones of #283 and #234.
const shownAxesOf = exercise => exercise.variation_axes.filter(axis => axis.label === splitOf(exercise)?.axis || !Object.prototype.hasOwnProperty.call(axesAlwaysOf(exercise), axis.label));

const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const catalog = JSON.parse(read('data/exercise-catalog/rebuilt-legs-from-sheet.json')).exercises;
const updatedRows = JSON.parse(read('tests/fixtures/exercise-animation-axes.json'));
const updatedCard = number => {
  const row = updatedRows.find(r => r.catalog_number === number);
  return { catalog_number:number, id:row.id, variation_axes:row.axes.map(([label,options])=>({label,options:options.map(label=>({label}))})) };
};
const rollerDeck = updatedCard(147);
for (const theme of ['light','dark']) {
  const exercise = { ...rollerDeck, catalog_number:147 };
  for (const [label, coordinate] of [['согнутые · друг к другу','0-0'],['прямые · друг к другу','1-0'],['прямые · вниз','1-1']]) {
    assert.equal(clip(exercise, [label], theme), 'chest-39-' + coordinate + '-' + theme + '.webp');
  }
  assert.equal(clip(exercise, ['согнутые · вниз'], theme), null);
}
const asRow = exercise => {
  const [number, binding] = Object.entries(EXERCISE_ANIMATION_BINDINGS).find(([, b]) => b.assetKey === String(exercise.source_row));
  return { catalog_number:Number(number), id:binding.uuid, canonical_key:'rebuild_legs_' + exercise.source_row, variation_axes:exercise.variation_axes };
};

// --- the manifest is the sheet: every exercise, every axis, every option, in the same order ---
const chestSheet = JSON.parse(read('data/exercise-catalog/rebuilt-chest-from-sheet.json')).exercises;
const legsKeys = Object.keys(EXERCISE_ANIMATIONS).filter(key => /^\d+$/.test(key));
const chestKeys = Object.keys(EXERCISE_ANIMATIONS).filter(key => /^chest-\d+$/.test(key));
const backSnapshot = JSON.parse(read('data/exercise-catalog/rebuilt-back-from-sheet.json'));
const backSheet = backSnapshot.exercises;
const backKeys = Object.keys(EXERCISE_ANIMATIONS).filter(key => /^back-\d+$/.test(key));
assert.equal(legsKeys.length, catalog.length + 1, 'every exercise of the legs sheet has render coordinates');
assert.equal(chestKeys.length, chestSheet.length + 1, 'every exercise of the chest sheet was drawn');
assert.equal(backKeys.length, backSheet.length + backSnapshot.retired_duplicates.length, 'every originally drawn back exercise is accounted for');
assert.deepEqual(EXERCISE_ANIMATIONS['back-29'], [['Хват',['прямой','параллельный']],['Количество рук',['две','одна']]], 'Retired duplicate keeps immutable render coordinates');
const limbRows = updatedRows.filter(row => row.catalog_number >= 174 && row.catalog_number <= 283);
assert.equal(limbRows.length, 52 + 54);
// Issues #280, #282: the machine of «Приседания из ямы» is a second clip of legs row 12 with a render key of its own.
// #366 also supplies separate fixed-equipment, angle and technique variants.
const optionKeys = Object.keys(EXERCISE_ANIMATIONS).filter(key => /-\D+$/.test(key));
assert.equal(optionKeys.length, 17);
for (const key of optionKeys) {
  assert.ok(Object.values(EXERCISE_ANIMATION_BINDINGS).some(b => b.alternates?.some(a => a.assetKey === key)), key);
}
assert.equal(legsKeys.length + chestKeys.length + backKeys.length + limbRows.length + optionKeys.length, Object.keys(EXERCISE_ANIMATIONS).length);
for (const row of limbRows) {
  const binding = EXERCISE_ANIMATION_BINDINGS[row.catalog_number];
  assert.equal(binding.uuid, row.id);
  const drawn = row.catalog_number === 192 ? [['Положение рукоятей',['верхнее','нижнее']]]
    : row.axes.filter(([label]) => !Object.hasOwn(binding.fixed ?? {}, label));
  assert.deepEqual(EXERCISE_ANIMATIONS[binding.assetKey], drawn);
}
for (const exercise of chestSheet) {
  const axes = (exercise.variation_axes || []).map(axis => [axis.label, axis.options.map(option => option.label)]);
  // The current roller deck combines two historical axes. Both formats resolve the same files.
  const drawn = exercise.canonical_key === 'rebuild_chest_38'
    ? [['Положение рук',['согнутые','прямые']],['Положение ладоней',['друг к другу','вниз']]]
    : axes;
  assert.deepEqual(EXERCISE_ANIMATIONS['chest-' + exercise.source_row], drawn, 'the manifest follows the chest sheet for row ' + exercise.source_row);
}
for (const exercise of backSheet) {
  const axes = (exercise.variation_axes || []).map(axis => [axis.label, axis.options.map(option => option.label)]);
  // The render manifest is immutable. The current snapshot added a machine axis to these
  // cable rows and a grip axis to the Hammer waist row; validate the original render coordinates.
  const widths = [26,28].includes(exercise.source_row) ? ['средний','широкий'] : ['узкий','средний','широкий'];
  const drawnAxes=[21,26,27,28].includes(exercise.source_row)
    ? [['Ширина хвата',widths],...(exercise.source_row===21 ? [axes.find(([label]) => label === 'Хват')] : []),['Количество рук',['две','одна']]]
    : axes.filter(([label])=> !(exercise.source_row===31&&label==='Хват'));
  assert.deepEqual(EXERCISE_ANIMATIONS['back-' + exercise.source_row], drawnAxes, 'historical render coordinates for back row ' + exercise.source_row);
}
for (const exercise of catalog) {
  const axes = (exercise.variation_axes || []).map(axis => [axis.label, axis.options.map(option => option.label)]);
  // The render manifest is immutable: row 12 was drawn with a belt before the sheet got «Оборудование».
  const drawnAxes = exercise.source_row === 12 ? axes.filter(([label]) => label !== 'Оборудование') : axes;
  assert.deepEqual(EXERCISE_ANIMATIONS[exercise.source_row], drawnAxes, 'the manifest follows the sheet for row ' + exercise.source_row);
}

// --- one file for every combination of the options, in both themes ---
const dir = path.join('public', EXERCISE_ANIMATION_DIR);
const combinations = axes => axes.reduce((all, [, options]) => all.flatMap(head => options.map((_, index) => [...head, index])), [[]]);
const expected = new Set();
// Keep superseded cards out of the web bundle. The single-arm crossover presses
// now belong to catalogue 247. Each of the other 12 approved pairs has a separate copy in Git.
const archived = new Set([
  'back-58', 'chest-22-0', 'chest-22-1', 'chest-23', 'chest-24', 'chest-43',
  'chest-26-0-0', 'chest-26-0-1', 'chest-26-1-0', 'chest-26-1-1', 'chest-28-0-0', 'chest-28-0-1',
]);
const excluded = new Set([
  '14','36','53-1-2','53-1-3','108-0','arms-20-0','chest-39-0-1',
  'back-26-1-1','back-27-0-1','back-27-2-1','back-28-1-1','back-28-block-1-1',
  ...[0,2].flatMap(width => [0,1,2].map(grip => 'back-21-' + width + '-' + grip + '-1')),
]);
const archiveDir = 'assets/approved-exercise-animations';
const archiveFiles = [...archived].flatMap(id => ['light','dark'].map(theme => id + '-' + theme + '.webp'));
assert.deepEqual(fs.readdirSync(archiveDir).sort(), archiveFiles.sort());
for (const [row, axes] of Object.entries(EXERCISE_ANIMATIONS)) {
  for (const indexes of combinations(axes)) {
    const stem = [row,...indexes].join('-');
    if (archived.has(stem) || excluded.has(stem)) continue;
    for (const theme of ['light','dark']) expected.add(stem + '-' + theme + '.webp');
  }
}
assert.deepEqual([...EXERCISE_ANIMATION_AVAILABLE].sort(), [...expected].filter(name=>name.endsWith('-light.webp')).map(name=>name.slice(0,-11)).sort(), 'the available render index exactly matches shipped pairs');
assert.equal(expected.size, 2 * (412 + 201 + 138 + 247 + 171));
assert.equal(expected.size + archiveFiles.length, 2 * 1181);
const header = EXERCISE_ANIMATION_FORMAT === 'gif' ? content => content.toString('ascii', 0, 6) === 'GIF89a'
  : content => content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP';
for (const name of [...expected, ...archiveFiles]) {
  const file = path.join(expected.has(name) ? dir : archiveDir, name);
  assert.ok(fs.existsSync(file), 'Missing animation: ' + file);
  const content = fs.readFileSync(file);
  assert.ok(content.length > 5000, 'Animation suspiciously small: ' + file);            // a hold is one still of 8 KB
  assert.ok(header(content), 'Not a ' + EXERCISE_ANIMATION_FORMAT + ' file: ' + file);
}
const extra = fs.readdirSync(dir).filter(name => !expected.has(name));
assert.deepEqual(extra, [], 'no files of variations that no longer exist');

// --- the file of a chosen variation ---
const squat = asRow(catalog.find(exercise => exercise.source_row === 2));      // «Постановка ног» x «Пятки»
assert.equal(clip(squat, ['шире плеч', 'на полу'], 'light'), '2-0-0-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(squat, ['на ширине плеч', 'на возвышении'], 'dark'), '2-1-1-dark.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(squat, undefined, 'dark'), '2-0-0-dark.' + EXERCISE_ANIMATION_FORMAT, 'no choice yet: the first options');
assert.equal(clip(squat, ['на ширине плеч', 'на возвышении'], 'system'), '2-1-1-light.' + EXERCISE_ANIMATION_FORMAT,
  'only the resolved theme of <html data-theme> names a file');
const plain = asRow(catalog.find(exercise => exercise.source_row === 15));
assert.equal(clip(plain, [], 'light'), plain.canonical_key.split('_').at(-1) + '-light.' + EXERCISE_ANIMATION_FORMAT);
// axes are matched by their labels: another order in the database row still finds the same file
const swapped = { ...squat, variation_axes:[...squat.variation_axes].reverse() };
assert.equal(clip(swapped, ['на возвышении', 'на ширине плеч'], 'light'), '2-1-1-light.' + EXERCISE_ANIMATION_FORMAT);
// an option the animations do not know shows no animation rather than a wrong one
const grown = { ...squat, variation_axes:[{ label:'Постановка ног', options:['очень широко', 'шире плеч'] }, squat.variation_axes[1]] };
assert.equal(clip(grown, ['очень широко', 'на полу'], 'light'), null);
assert.equal(clip({ canonical_key:'bench_press', variation_axes:[] }, [], 'light'), null, 'other exercises have none');
assert.equal(clip({ variation_axes:[] }, [], 'light'), null);
assert.match(exerciseAnimationUrl(squat, ['шире плеч', 'на полу'], 'dark', '/gym-app/'),
  /^\/gym-app\/assets\/exercise-animations\/2-0-0-dark\.webp\?v=[a-f0-9]+$/);
assert.equal(exerciseAnimationUrl({ canonical_key:'bench_press' }, [], 'dark', '/gym-app/'), null);

// --- stable ID bindings: verify every original render is reachable after catalogue edits ---
assert.equal(Object.keys(EXERCISE_ANIMATION_BINDINGS).length, 114 + 60 + 56 + 52 + 54);
assert.equal(new Set(Object.values(EXERCISE_ANIMATION_BINDINGS).map(b => b.uuid)).size, 114 + 60 + 56 + 52 + 54);
assert.equal(new Set(Object.values(EXERCISE_ANIMATION_BINDINGS).map(b => b.assetKey)).size, 114 + 60 + 56 + 52 + 54);
const currentCatalog = [{"catalog_number":1,"id":"63ee1d6c-a12c-4fdf-810b-fb2cf72b671b","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Пятки",["на полу","на возвышении"]]]},{"catalog_number":2,"id":"aa41c095-dab1-4a8b-8033-467d6f19ce96","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":3,"id":"fed6e492-d4a2-4e8e-8974-99d01b334fee","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":4,"id":"041a73f7-b20c-4cc9-ba9d-714396dfcf9b","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":5,"id":"a12c7755-8fd0-43e9-ae83-240514e3312b","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":6,"id":"1ac406e4-ee9b-4970-b1ae-a4b3ab993ded","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Пятки",["на полу","на возвышении"]]]},{"catalog_number":7,"id":"25bff950-4fc5-4796-8443-ff16651ae27c","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":8,"id":"cc7deabe-7870-457b-9d65-991287cabfa9","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":9,"id":"8b2e655d-10a6-4bde-8e6a-2e72b7ab43d0","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":10,"id":"435d3a84-9a70-45ea-ae61-79d26840bbe1","axes":[["Постановка ног",["шире плеч","на ширине плеч"]]]},{"catalog_number":11,"id":"0f119071-2706-4ce7-85ee-0c0166837410","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Оборудование",["пояс","тренажёр"]]]},{"catalog_number":12,"id":"0fc5b889-a9b7-4551-bb6a-1f32daaa9bef","axes":[["Постановка ног",["на ширине плеч"]],["Отягощение",["штанга","гиря","без отягощения"]]]},{"catalog_number":13,"id":"aac62267-6ff9-4213-9304-9cd097f859d7","axes":[]},{"catalog_number":14,"id":"06831b50-6aa8-4353-bd3c-74b4bafcecde","axes":[]},{"catalog_number":15,"id":"2399cb42-a521-4d47-9bb4-9e95b89e15c8","axes":[["Отягощение",["штанга","гиря"]]]},{"catalog_number":16,"id":"8a8ddb4d-0bdf-4f97-89ce-3c173a601d66","axes":[["Отягощение",["штанга","гиря","пояс с блином"]]]},{"catalog_number":17,"id":"18d58455-a55f-4e54-a9ea-21bc6a047827","axes":[["Отягощение",["без отягощения","гиря","гантели"]]]},{"catalog_number":18,"id":"9d0b5ab5-9371-47c2-9f28-58aedf9c0536","axes":[["Отягощение",["без отягощения","гиря","гантели"]]]},{"catalog_number":19,"id":"cae870d2-7f8b-4941-b10e-81d26f55eed2","axes":[["Отягощение",["без отягощения","гиря","гантели","штанга"]]]},{"catalog_number":20,"id":"4b4ecbaf-7e69-46d7-9159-4db919c95cad","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":21,"id":"ac45241a-946b-4693-ad56-43e1ae3e7a1e","axes":[]},{"catalog_number":22,"id":"0de91c17-a98b-40af-b5a4-c8c6809c1a0e","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":23,"id":"5d538b99-8266-498b-8898-b8151f13e37a","axes":[]},{"catalog_number":24,"id":"d60ced6c-2682-4be7-8e0c-4b949132fcd8","axes":[]},{"catalog_number":25,"id":"0466aa4e-39fb-49d6-af71-f4874a2a69d9","axes":[["Опора второй ноги",["с опорой","без опоры"]]]},{"catalog_number":26,"id":"62fe7c32-4e02-4e53-954b-51543d8b5b14","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":27,"id":"d726fd8f-0049-4868-ba6d-604992da551e","axes":[]},{"catalog_number":28,"id":"725b648b-88d6-4400-a765-ff9f21186ae5","axes":[]},{"catalog_number":29,"id":"71bbd105-3517-4cf6-bc63-fe80e93d9e94","axes":[["Опора второй ноги",["с опорой","без опоры"]]]},{"catalog_number":30,"id":"961d0a52-1d3d-4c22-aba3-b6dcba2f239b","axes":[["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":31,"id":"5e68ed53-9152-4b9c-a09c-997a7cd359dd","axes":[]},{"catalog_number":32,"id":"8e5d4925-4f47-42ed-8dbf-90916bf2b2bf","axes":[["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":33,"id":"212f815a-c87d-42b1-bb06-7814d62eeeb5","axes":[["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":34,"id":"72651a0c-92bf-46e0-ae04-523de8c6d3fd","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":35,"id":"8117c169-bf46-494b-981c-a60a4f0e1993","axes":[]},{"catalog_number":36,"id":"e1d28d6f-23be-4590-965f-5819db39c3f9","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":37,"id":"3e285e32-5e8c-4f61-9076-7ba5c7aefcb7","axes":[]},{"catalog_number":38,"id":"2e261a6d-e1d0-4f64-aab7-492e312ed778","axes":[["Поверхность",["пол","BOSU"]],["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":39,"id":"95255253-faa9-4eb9-9afd-55035645a672","axes":[]},{"catalog_number":40,"id":"b657c135-7cd9-4690-95cd-c37ce3c247ea","axes":[["Постановка стоп",["стопы параллельно","носки развёрнуты наружу"]],["Высота стоп на платформе",["верх","середина","низ"]],["Ширина постановки стоп",["узкая","средняя","широкая"]]]},{"catalog_number":41,"id":"ce5f4234-b4f8-4cc1-b4bd-16483601aced","axes":[["Постановка стоп",["стопы параллельно","носки развёрнуты наружу"]],["Высота стоп на платформе",["верх","середина","низ"]],["Ширина постановки стоп",["средняя","широкая"]]]},{"catalog_number":42,"id":"ee783c62-845a-4247-bcc7-0fcfde59a46e","axes":[["Постановка стоп",["стопы параллельно","носки развёрнуты наружу"]],["Высота стоп на платформе",["верх","середина","низ"]],["Ширина постановки стоп",["узкая","средняя","широкая"]]]},{"catalog_number":43,"id":"ebf99c93-3547-4e58-8e64-25755b4910e7","axes":[["Постановка стоп",["стопы параллельно","носки развёрнуты наружу"]],["Высота стоп на платформе",["верх","середина","низ"]],["Ширина постановки стоп",["средняя","широкая"]]]},{"catalog_number":44,"id":"e8b09d19-8391-482b-a28e-123286f72163","axes":[["Отягощение",["штанга","гантели","без отягощения"]]]},{"catalog_number":45,"id":"e46573ae-e78a-4b60-bd9e-36973f367f00","axes":[["Рабочие ноги",["две","одна"]],["Положение стоп",["носки внутрь","параллельно","носки наружу"]]]},{"catalog_number":46,"id":"1ea83835-8d59-44ec-919c-7ab93dd8d209","axes":[["Положение стоп",["носки внутрь","параллельно","носки наружу"]]]},{"catalog_number":47,"id":"c8ca1ae2-5005-47bf-86f2-b3b9bb557541","axes":[["Рабочие ноги",["две","одна"]],["Положение стоп",["носки внутрь","параллельно","носки наружу","с супинацией"]]]},{"catalog_number":48,"id":"a8f3b25c-25ce-4d38-9d01-81bd614eb93a","axes":[["Рабочие ноги",["две","одна"]],["Положение колен",["на весу","прижаты"]],["Положение стоп",["носки внутрь","параллельно","носки наружу"]]]},{"catalog_number":49,"id":"ba63d3c4-8b59-4209-bbde-a8ea33483184","axes":[["Тип скамьи",["горизонтальная","наклонная"]]]},{"catalog_number":50,"id":"be148ff2-9c2a-4c38-a6db-48885c1977dc","axes":[]},{"catalog_number":51,"id":"34b0307a-41f9-41ba-84f5-7d051bf4b69d","axes":[]},{"catalog_number":52,"id":"30d59311-715b-486f-bac4-31eca74ad85b","axes":[["Хват",["Прямой хват","Разнохват"]],["Отягощение",["штанга","трап-гриф","гантели","гиря"]]]},{"catalog_number":53,"id":"40e17872-8550-438b-96cf-a73e29d80969","axes":[["Хват",["Прямой хват","Разнохват"]]]},{"catalog_number":54,"id":"2e94ddaf-fcb4-4daf-9c87-11acfe8185c0","axes":[["Хват",["Прямой хват","Разнохват","Параллельный"]]]},{"catalog_number":55,"id":"615bf032-212e-477c-a4da-ece0e5649fce","axes":[["Хват",["Прямой хват","Разнохват"]]]},{"catalog_number":56,"id":"bbc65cec-379a-4460-80ae-bdf4bce9a6fc","axes":[["Опора",["пол","возвышенность"]]]},{"catalog_number":57,"id":"59d4df35-2ce3-4e14-9de8-f1cdcdbe145a","axes":[["Хват",["Прямой хват","Разнохват"]]]},{"catalog_number":58,"id":"2cc4cd9b-441f-4b9a-a497-c1aa089cec00","axes":[["Пятки",["на полу","на возвышении"]],["Хват",["Прямой хват","Разнохват"]]]},{"catalog_number":59,"id":"e4cbe484-ae1b-4a75-b43d-f0c03975a021","axes":[["Пятки",["на полу","на возвышении"]],["Высота опоры стоп",["Стопы на полу","Стопы на возвышенности"]]]},{"catalog_number":60,"id":"318c22c3-5f47-4c7e-a541-27fcfe691744","axes":[["Пятки",["на полу","на возвышении"]],["Высота опоры стоп",["Стопы на полу","Стопы на возвышенности"]]]},{"catalog_number":61,"id":"57cc40f1-7cf0-4d49-b00a-ec8cae04bb91","axes":[["Пятки",["на полу","на возвышении"]]]},{"catalog_number":62,"id":"a24fa73c-e418-428c-9c74-0ea13779f450","axes":[["Отягощение",["штанга","гантели","гиря"]]]},{"catalog_number":63,"id":"13f4cc97-caab-467b-bfaa-464b8396cb75","axes":[["Пятки",["на полу","на возвышении"]],["Хват",["Прямой хват","Разнохват"]]]},{"catalog_number":64,"id":"8f2d758b-2cf6-45e0-882b-c5415718b2df","axes":[["Хват",["Прямой хват","Параллельный хват","Разнохват"]]]},{"catalog_number":65,"id":"ec021b7e-8a57-4971-bbb9-01a1bec95c5e","axes":[["Положение второй ноги",["опора на стену","на полу","отводится назад","опирается на голень"]],["Отягощение",["штанга","гантели","гиря","резинка"]]]},{"catalog_number":66,"id":"ce83799c-2572-4c3f-856c-32dc19e94fdc","axes":[["Положение второй ноги",["на полу","отводится назад","опирается на голень"]]]},{"catalog_number":67,"id":"ac4dfa97-9d20-4a53-a7f8-f22dfd321f0d","axes":[["Положение второй ноги",["на полу","отводится назад","опирается на голень"]]]},{"catalog_number":68,"id":"8aef91ee-fee8-4dd1-a123-8f7e1ef75ab8","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Положение стоп",["параллельно","носки наружу"]],["Отягощение",["гиря","гантель","без отягощения"]]]},{"catalog_number":69,"id":"5543338f-2820-42e9-b7bd-90db65e404de","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Положение стоп",["параллельно","носки наружу"]],["Отягощение",["штанга","гиря","гантель","без отягощения"]]]},{"catalog_number":70,"id":"e35c917e-add3-4d88-a08a-cb79eb9cd08e","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Положение стоп",["параллельно","носки наружу"]]]},{"catalog_number":71,"id":"e9fbcdb5-d334-4abc-a5ce-bd8d781e9a62","axes":[["Постановка ног",["шире плеч","на ширине плеч"]],["Положение стоп",["параллельно","носки наружу"]]]},{"catalog_number":72,"id":"9f079f64-4521-4702-9419-4ec9f637b2c7","axes":[["Отягощение",["гиря","гантель","без отягощения"]]]},{"catalog_number":73,"id":"31d3f6ee-2f00-43ff-8b30-9581b7c8882a","axes":[["Отягощение",["гиря","гантель","без отягощения"]]]},{"catalog_number":74,"id":"048ecd58-5f71-4937-9aaa-9a5dc4341785","axes":[]},{"catalog_number":75,"id":"91f644a1-a0c4-4940-b6e1-21fe76572e1e","axes":[]},{"catalog_number":76,"id":"9cb1c9d9-f1ed-4b95-ac9b-3c83a41eda7b","axes":[["Рабочие ноги",["две","одна"]],["Высота опоры стоп",["на полу","на возвышении"]],["Отягощение",["штанга","гиря","гантели","без отягощения"]]]},{"catalog_number":77,"id":"6c20705a-4557-44dd-bf1c-63265b3914df","axes":[["Рабочие ноги",["две","одна"]]]},{"catalog_number":78,"id":"bc193f0a-6ccd-4708-82d9-c7e11053ec27","axes":[["Рабочие ноги",["две","одна"]]]},{"catalog_number":79,"id":"7022443e-eef9-40bb-a05f-e6de613aba16","axes":[["Рабочие ноги",["две","одна"]]]},{"catalog_number":80,"id":"140efbbf-90e9-4180-844c-3e5bc84efd0a","axes":[["Рабочие ноги",["две","одна"]]]},{"catalog_number":81,"id":"28473c9e-e86a-405a-bccd-36bda7e13881","axes":[["Рабочие ноги",["две","одна"]]]},{"catalog_number":82,"id":"75469688-e059-4256-bb66-6cffd0e23d2d","axes":[["Отягощение",["штанга","без отягощения"]]]},{"catalog_number":83,"id":"123cff1c-a2dd-4854-afcb-10ca83de9487","axes":[]},{"catalog_number":84,"id":"645478be-4742-4ff6-bff2-196a31bdebb3","axes":[]},{"catalog_number":85,"id":"e9b71482-1be5-48df-9eed-5b63f6b371c6","axes":[["Положение второй ноги",["на полу","отводится назад","опирается на колено"]],["Отягощение",["штанга","без отягощения"]]]},{"catalog_number":86,"id":"1c7a774d-d896-434c-b093-7863021d5461","axes":[["Положение второй ноги",["на полу","отводится назад","опирается на колено"]]]},{"catalog_number":87,"id":"df5c8c30-854e-4d53-b8ff-ab6c00d6ae78","axes":[["Положение второй ноги",["на полу","отводится назад","опирается на колено"]]]},{"catalog_number":88,"id":"8ce6b396-1704-455e-a286-482587ae5933","axes":[["Наклон корпуса",["вперёд","прямо","назад"]]]},{"catalog_number":89,"id":"d47f9af0-3acc-42b1-aa9e-b01c0399bd2f","axes":[["Наклон корпуса",["вперёд","прямо","назад"]]]},{"catalog_number":90,"id":"99af1322-7bbc-4f8e-932a-d26d27952c00","axes":[["Режим",["динамический","статическое удержание"]]]},{"catalog_number":91,"id":"fb3e1673-e341-4c66-8cce-0dc2f3f41ecb","axes":[]},{"catalog_number":92,"id":"8457fac8-93a4-4e4f-b4ea-186486e9cf7a","axes":[["Направление носка",["наружу","внутрь"]]]},{"catalog_number":93,"id":"a92aab26-0584-4602-aa30-61f4373dc0c7","axes":[["Направление носка",["наружу","внутрь"]]]},{"catalog_number":94,"id":"5b49d721-14ce-44e4-af22-54ff0728deec","axes":[["Положение ноги",["прямая","с разгибанием"]]]},{"catalog_number":95,"id":"8b156bc2-4c7b-448e-888d-066b79ebf735","axes":[]},{"catalog_number":96,"id":"58df2997-e63f-4da4-bdef-dea2ea54577b","axes":[]},{"catalog_number":97,"id":"63960bab-f73c-4959-9cd5-0fe97c3587b9","axes":[["Направление",["в сторону","назад"]]]},{"catalog_number":98,"id":"2c6a7553-660e-4c6a-ab08-9df38a4dc37e","axes":[["Направление",["в сторону","назад"]]]},{"catalog_number":99,"id":"9848d643-a521-4ffb-867a-a734f08c4841","axes":[["Постановка ног",["на ширине плеч","шире плеч"]],["Положение стоп",["параллельно","носки наружу"]]]},{"catalog_number":100,"id":"067c9d2b-11bf-4352-a992-483ecef70934","axes":[["Постановка ног",["на ширине плеч","шире плеч"]],["Положение стоп",["параллельно","носки наружу"]]]},{"catalog_number":101,"id":"434e6222-7a4e-4e3a-902a-6fa5ffa8a854","axes":[["Количество рук",["две","одна"]]]},{"catalog_number":102,"id":"aa5e6579-f961-4ec5-bbc3-cfcd78cbf704","axes":[["Положение колен",["прямые","согнутые"]]]},{"catalog_number":103,"id":"dba2a042-2f85-4108-81a6-ccc13955904c","axes":[["Положение колен",["прямые","согнутые"]]]},{"catalog_number":104,"id":"fe205d46-5928-4548-9327-2ec4f42b93fd","axes":[]},{"catalog_number":105,"id":"68db8a6a-fcc8-4ace-81da-17fd72f6e107","axes":[["Положение стоп",["параллельно","носки наружу"]]]},{"catalog_number":106,"id":"2b0a9472-1faa-4242-9700-b331333148a9","axes":[]},{"catalog_number":107,"id":"fe8fd663-15eb-42d7-b8b4-e48f204f9e2f","axes":[["Вес",["свободное отягощение","тренажёр"]]]},{"catalog_number":108,"id":"146367ea-0290-42ca-84a7-c23a87624687","axes":[["Отягощение",["без отягощения","гантель","гиря","диск"]]]},{"catalog_number":109,"id":"6a8b9b12-b74f-4e89-9f77-3e6beea1f0a9","axes":[["Отягощение",["без отягощения","гантель","гиря","диск"]]]},{"catalog_number":110,"id":"090f2061-f9c9-48ad-bad7-235f4653c352","axes":[["Отягощение",["без отягощения","гантели","штанга"]]]},{"catalog_number":111,"id":"acb7a835-4930-4d34-b7c8-73a91d835fea","axes":[["Отягощение",["без отягощения","гантели","штанга"]]]},{"catalog_number":112,"id":"8f66855b-ea9a-48ad-aeda-c4fcd94db124","axes":[["Положение стоп",["носки наружу","параллельно"]]]},{"catalog_number":113,"id":"ce9d7876-2d01-4a19-855d-b8b018376d83","axes":[]},{"catalog_number":114,"id":"ab9281d3-819d-4965-a955-f7c2705eed79","axes":[["Рабочие ноги",["две","одна"]],["Положение стоп",["носки внутрь","параллельно","носки наружу"]]]}];
const reachable = new Set();
let fullyCovered = 0, partiallyCovered = 0, uncovered = 0, missingCombinations = 0;
for (const row of currentCatalog) {
  const exercise = { catalog_number:row.catalog_number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options})) };
  const choices = shownAxesOf(exercise).reduce((all, { options }) => all.flatMap(head => options.map(label => [...head, label])), [[]]);
  let covered = 0;
  for (const selected of choices) {
    const light = clip(exercise, selected, 'light');
    const dark = clip(exercise, selected, 'dark');
    assert.equal(Boolean(light), Boolean(dark), 'both themes or neither');
    if (!light) { missingCombinations++; continue; }
    covered++;
    for (const [theme, file] of [['light', light], ['dark', dark]]) {
      assert.ok(expected.has(file), 'file present: ' + file);
      reachable.add(file);
      assert.equal(clip({...exercise, source_row:9999, canonical_key:'changed'}, selected, theme), file);
      assert.equal(clip({...exercise, catalog_number:undefined}, selected, theme), file, 'UUID compatibility');
    }
  }
  if (covered === choices.length) fullyCovered++;
  else if (covered > 0) partiallyCovered++;
  else uncovered++;
}
// #366: «Power Runner» now uses only the approved machine clip.
assert.deepEqual([fullyCovered, partiallyCovered, uncovered, missingCombinations], [111, 1, 2, 4]);
assert.equal(reachable.size, 824, 'all 412 approved leg pairs remain reachable');
for (const removed of ['14','36','53-1-2','53-1-3','108-0']) {
  assert.ok(!EXERCISE_ANIMATION_AVAILABLE.has(removed));
}
for (const theme of ['light','dark']) {
  assert.equal(clip({ catalog_number:35, variation_axes:[] },[],theme),null);
  assert(!fs.existsSync(path.join(dir,'36-'+theme+'.webp')));
}

// --- chest (#170): the live catalogue of 2026-12-08 against the clips drawn from the sheet ---
const chestCatalog = [{"catalog_number":115,"id":"57225368-be75-4da3-9655-8082f21b893b","axes":[["Хват",["прямой","обратный"]],["Ширина хвата",["средний","широкий","узкий"]],["Опора ногами",["да","нет"]]]},{"catalog_number":116,"id":"851d44d2-41be-4397-beef-21a44eb1c636","axes":[["Хват",["прямой","параллельный","обратный"]],["Опора ногами",["да","нет"]]]},{"catalog_number":117,"id":"fbf87c77-5580-4862-b57f-ed5444fd8ca2","axes":[["Хват",["прямой","обратный"]],["Ширина хвата",["средний","широкий","узкий"]],["Опора ногами",["да","нет"]]]},{"catalog_number":118,"id":"554ebfb5-5ac0-4bb7-a7b5-d6d4b6e560c9","axes":[["Хват",["прямой","параллельный"]],["Опора ногами",["да","нет"]]]},{"catalog_number":119,"id":"91ca729f-3ed3-4924-99f0-398670b56e29","axes":[["Хват",["прямой","параллельный"]],["Опора ногами",["да","нет"]]]},{"catalog_number":120,"id":"2cd16904-7c03-4db8-ad55-9abc05cd8665","axes":[["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":121,"id":"73587d7e-997d-4ad0-a628-dfab8e92f277","axes":[["Хват",["прямой","параллельный","обратный"]]]},{"catalog_number":122,"id":"8f42a3cf-2ee7-4472-8d13-8f44a761e879","axes":[["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":123,"id":"299ab5e7-2db6-4e7c-9d3c-646fef4661f1","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":124,"id":"83fef712-63e8-44b8-9e1f-19e5e03e96d2","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":125,"id":"da17faa9-222c-43a4-91f7-5048ba0db4c4","axes":[["Угол скамьи",["15–30°","45°","60°"]],["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":126,"id":"f638390f-f231-4522-980e-382d6b071890","axes":[["Угол скамьи",["15–30°","45°","60°"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":127,"id":"71f012e1-dd97-41a8-a2f2-8d0541324db7","axes":[["Угол скамьи",["15–30°","45°","60°"]],["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":128,"id":"7c0a5c97-a760-4251-b443-fdabc0012cff","axes":[["Угол скамьи",["15–30°","45°","60°"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":129,"id":"14ff3b2b-194b-4953-a1ff-a281bb4b50e1","axes":[["Угол скамьи",["15–30°","45°","60°"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":130,"id":"bb4e2b97-ad3c-4849-b41d-8aa0f88f52c9","axes":[["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":131,"id":"ad5fac7c-1291-4582-9e78-b6c44c5d0dbd","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":132,"id":"1a3106d5-487c-4cd5-8c6c-925c0210b1e6","axes":[["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":133,"id":"8b596ba6-3ef1-445e-bbb3-30d08cfc9ea8","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":134,"id":"83623a91-010c-40d0-a673-1984d9a38910","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":135,"id":"162c401e-efb1-42af-a272-73cbe8a46687","axes":[["Количество рук",["две","одна"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":136,"id":"3ea3c8d2-51d8-46df-98fe-77fe104ed915","axes":[["Количество рук",["две","одна"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":137,"id":"b494db89-2789-40cc-b56e-26c6d5649365","axes":[["Количество рук",["две","одна"]]]},{"catalog_number":138,"id":"4b3aa4de-448d-4d01-ab3e-8d7f29dbe84b","axes":[["Количество рук",["две","одна"]]]},{"catalog_number":139,"id":"e0aa9efc-f13f-4a7d-b1a2-502706098224","axes":[["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":140,"id":"54a9e693-da93-430e-bd42-9baecb05fbaf","axes":[["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":141,"id":"02baa79f-41e9-493e-a157-d4b961e7adde","axes":[["Угол скамьи",["15–20°","30–45°"]],["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":142,"id":"4734a46b-1ad2-4cb5-94ab-44f4f378cfea","axes":[["Угол скамьи",["15–20°","30–45°"]],["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":143,"id":"eb60c290-9d3a-4388-8cad-e5664b9cf779","axes":[["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":144,"id":"863bc0ad-df67-4919-8a43-ac6230e01104","axes":[["Положение рук",["прямые","слегка согнутые"]]]},{"catalog_number":145,"id":"0f90b241-8dec-4eaf-b81a-c1c25eca7ebe","axes":[["Положение рук",["прямые","слегка согнутые"]],["Положение блока",["сверху","снизу"]]]},{"catalog_number":146,"id":"39d274d6-f5a3-49c0-8f63-0131673a83d6","axes":[["Положение рук",["прямые","слегка согнутые"]],["Положение ладоней",["друг к другу","вниз"]]]},{"catalog_number":147,"id":"f6b80721-f7c4-47ef-9b81-4c23eec05b18","axes":[["Положение рук",["согнутые","прямые"]],["Положение ладоней",["друг к другу","вниз"]]]},{"catalog_number":148,"id":"a51cbdbf-ff19-4ee3-9c91-f1411f67649f","axes":[["Положение тела",["стоя","на коленях"]]]},{"catalog_number":149,"id":"47b012f2-38d2-4ef5-910b-4e41e74d80c5","axes":[]},{"catalog_number":150,"id":"260304bd-d703-4852-a74e-934687cb965f","axes":[]},{"catalog_number":151,"id":"15009c01-28df-4e54-a6d8-4dec5004e87b","axes":[["Постановка рук",["обычная","широкая","узкая"]],["Нагрузка",["свой вес","дополнительный вес","с отрывом ладоней"]]]},{"catalog_number":152,"id":"1ae334f9-e552-4738-bef1-0472b02bf800","axes":[["Постановка рук",["обычная","широкая","узкая"]]]},{"catalog_number":153,"id":"95ad072c-ce53-4fca-b25d-1b46393771b9","axes":[["Постановка рук",["обычная","широкая"]]]},{"catalog_number":154,"id":"59afe810-f4ea-4c1d-b3cd-77e372d2db7e","axes":[["Постановка рук",["обычная","широкая"]],["Оборудование",["Силовая рама","Тренажёр Смита"]]]},{"catalog_number":155,"id":"99e5f9b2-697e-4e75-9acc-e12be0547ba8","axes":[["Постановка рук",["обычная","широкая"]],["Оборудование",["Скамья","Платформа"]]]},{"catalog_number":156,"id":"f284755a-31a1-4d3b-9e7a-6db5dfb835f9","axes":[["Постановка рук",["обычная","широкая"]],["Оборудование",["Скамья","Платформа"]]]},{"catalog_number":157,"id":"80b8b479-324a-4df2-91a3-7831f8b60781","axes":[["Амплитуда",["обычная","увеличенная"]],["Оборудование",["Упоры","Паралетсы"]]]},{"catalog_number":158,"id":"49c88d39-464c-4b25-8f03-9095a36f1474","axes":[["Вариант",["стандартные","с колен"]],["Оборудование",["Гимнастические кольца","Подвесные петли"]]]},{"catalog_number":159,"id":"af9d3806-beb0-4e84-80c4-63232ab7e387","axes":[]},{"catalog_number":160,"id":"5d6ca1be-b427-4172-99f7-56304d44ea2d","axes":[]},{"catalog_number":161,"id":"b12203ed-5654-4c6e-9dff-07ffa3952644","axes":[]},{"catalog_number":162,"id":"ba493d44-66a3-4e02-965f-ba807d888f94","axes":[]},{"catalog_number":163,"id":"71543921-4e43-4187-9a13-f1d9952ce4ee","axes":[]},{"catalog_number":164,"id":"bdb6e5b0-1e24-4fe0-9a24-a96b0fae9877","axes":[]},{"catalog_number":165,"id":"3f886f43-85a8-457f-91c1-04805a7578b9","axes":[]},{"catalog_number":166,"id":"e920981c-e99d-4c8b-8d5e-32b6168e360a","axes":[]},{"catalog_number":167,"id":"1ec82937-4458-418c-8949-294b8b95b12a","axes":[]},{"catalog_number":168,"id":"1f85e201-2a3f-48c8-8281-9c8788d9fca6","axes":[["Положение корпуса",["наклон вперёд","вертикально"]],["Нагрузка",["свой вес","дополнительный вес"]]]},{"catalog_number":169,"id":"be8a1ba0-fdfb-45fa-8556-d5b4b618aaa8","axes":[["Положение корпуса",["наклон вперёд","вертикально"]]]},{"catalog_number":170,"id":"0d921adc-1c52-44ff-94db-cf8a0fe48a4c","axes":[]},{"catalog_number":171,"id":"58a0a386-7711-415b-ae12-44556734fd71","axes":[]},{"catalog_number":172,"id":"06f09b77-07e6-47ef-87f1-aec15f3c60d6","axes":[]},{"catalog_number":173,"id":"1ada8d18-35d2-42f9-a9e1-4bddaf015b1b","axes":[["Количество рук",["две","одна"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":284,"id":"54193def-5d9c-4263-a8bf-911f4f349bc2","axes":[]}];
const chestCover = { full:0, part:0, none:0, missing:0 };
for (const row of chestCatalog) {
  const exercise = { catalog_number:row.catalog_number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options})) };
  const choices = row.axes.reduce((all, [, options]) => all.flatMap(head => options.map(label => [...head, label])), [[]]);
  let covered = 0;
  for (const selected of choices) {
    const light = clip(exercise, selected, 'light');
    const dark = clip(exercise, selected, 'dark');
    assert.equal(Boolean(light), Boolean(dark), 'both themes or neither');
    if (!light) { chestCover.missing++; continue; }
    covered++;
    for (const [theme, file] of [['light', light], ['dark', dark]]) {
      assert.ok(file.startsWith('chest-') && expected.has(file), 'file present: ' + file);
      assert.ok(!reachable.has(file), 'one choice, one file: ' + file);
      reachable.add(file);
      assert.equal(clip({...exercise, catalog_number:undefined}, selected, theme), file, 'UUID compatibility');
    }
  }
  chestCover[covered === choices.length ? 'full' : covered > 0 ? 'part' : 'none']++;
}
// The old roller-deck snapshot also includes the invalid bent-down combination.
assert.deepEqual(chestCover, { full:59, part:1, none:0, missing:1 });

// --- back (#175): the live catalogue of 2026-12-14 against the clips drawn from the sheet ---
// All six repaired exercises use their complete catalog axes; several render combinations have no shipped file.
const archivedCableRow = {"catalog_number":340,"id":"8febf6b8-fe5e-4d99-b3ce-8f6502702314","axes":[["Хват",["прямой","параллельный"]],["Количество рук",["две","одна"]]]};
const backCatalog = [{"catalog_number":285,"id":"964dcfd6-0f29-4855-bb43-bb732aec91ec","axes":[["Ширина хвата",["узкий","средний","широкий"]]]},{"catalog_number":286,"id":"458b1a0f-e03c-467a-b6fa-f92060ea5d85","axes":[["Ширина хвата",["узкий","средний"]]]},{"catalog_number":287,"id":"0d2c4acf-0ccb-4e5c-bb54-6e5951a02287","axes":[["Ширина хвата",["узкий","средний"]]]},{"catalog_number":288,"id":"6c1ce5ac-921a-4b35-b563-9a1ce013922f","axes":[]},{"catalog_number":289,"id":"cf332a71-8894-433c-bab8-f84b4f5fade5","axes":[["Ширина хвата",["узкий","средний","широкий"]],["Отягощение",["пояс с отягощением"]]]},{"catalog_number":290,"id":"5d717e26-06dd-4c32-95aa-6464da0f1680","axes":[["Ширина хвата",["узкий","средний"]],["Отягощение",["пояс с отягощением"]]]},{"catalog_number":291,"id":"2a42ab6f-2b50-42af-96b8-02c0e9fec9d1","axes":[["Ширина хвата",["узкий","средний"]],["Отягощение",["пояс с отягощением"]]]},{"catalog_number":292,"id":"e20f1178-2d32-47a6-9885-8d5afbb2a098","axes":[["Отягощение",["пояс с отягощением"]]]},{"catalog_number":293,"id":"7304353f-0b09-4230-8408-c054d933ea9d","axes":[["Ширина хвата",["узкий","средний","широкий"]],["Поддержка",["резиновая лента"]]]},{"catalog_number":294,"id":"51932f26-7c42-4d4f-81c4-be6ddebec462","axes":[["Ширина хвата",["узкий","средний"]],["Поддержка",["резиновая лента"]]]},{"catalog_number":295,"id":"237c4774-0aba-4edc-82f9-0cbe0a4e6b1a","axes":[["Ширина хвата",["узкий","средний"]],["Поддержка",["резиновая лента"]]]},{"catalog_number":296,"id":"2cdad8df-0e0f-4f9c-b55d-bf082c0820a5","axes":[["Поддержка",["резиновая лента"]]]},{"catalog_number":297,"id":"ed0e4ea0-3c26-4f16-a150-0c0ac89ef9c9","axes":[["Хват",["параллельный","супинированный"]]]},{"catalog_number":298,"id":"cba2f815-0ab4-4a0a-8da5-1920e851d94a","axes":[["Поддержка",["со второй рукой","без поддержки"]]]},{"catalog_number":299,"id":"c82b6ab3-6f07-4016-95b9-86d62d81cbbe","axes":[["Хват",["обратный","прямой"]]]},{"catalog_number":300,"id":"fd210a54-d9ce-4e3b-bd62-28cdfc515ac0","axes":[["Ширина хвата",["средний","широкий","узкий"]]]},{"catalog_number":301,"id":"d09c73c0-0b42-4a88-bbd1-403c6a79da7e","axes":[["Ширина хвата",["узкий","средний"]]]},{"catalog_number":302,"id":"9b070faa-9279-44ef-a661-aeed21685b24","axes":[["Ширина хвата",["узкий","средний"]]]},{"catalog_number":303,"id":"0e6a10d1-3363-49c3-b9e4-f0f19d9526a0","axes":[["Поддержка",["со второй рукой","без поддержки"]]]},{"catalog_number":304,"id":"8deedbe9-44f3-4fd3-b083-c742d42966ff","axes":[["Ширина хвата",["узкий","средний","широкий"]],["Хват",["обратный","прямой","параллельный"]],["Количество рук",["две","одна"]]]},{"catalog_number":305,"id":"9be54072-2a56-42b5-8798-7dbf1dcf0c4b","axes":[]},{"catalog_number":306,"id":"abc8bed5-6de4-4db6-a431-6038e7feeb68","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":307,"id":"a8b7c887-a812-488f-a611-c36d70e95b72","axes":[["Хват",["прямой","обратный","параллельный"]],["Количество рук",["две","одна"]]]},{"catalog_number":308,"id":"3b2aa8df-0a4e-4c75-bfa6-62f1f22efe47","axes":[["Хват",["прямой","обратный"]],["Количество рук",["две","одна"]]]},{"catalog_number":309,"id":"aa68e250-e1e8-4ef3-a483-ea0154f834c5","axes":[["Ширина хвата",["средний","широкий"]],["Количество рук",["две","одна"]],["Тренажер",["блочный тренажер","кроссовер"]]]},{"catalog_number":310,"id":"7d6a5495-832e-4872-bcce-1906ff34e51a","axes":[["Ширина хвата",["узкий","средний","широкий"]],["Количество рук",["две","одна"]],["Тренажер",["блочный тренажер","кроссовер"]]]},{"catalog_number":311,"id":"7d7e334d-8f94-4173-b4cf-7c544cae44e1","axes":[["Ширина хвата",["средний","широкий"]],["Количество рук",["две","одна"]],["Тренажер",["блочный тренажер","кроссовер"]]]},{"catalog_number":312,"id":"d12f68d2-64fd-4eb3-9572-f0e4ee8366bd","axes":[["Хват",["прямой","параллельный"]],["Количество рук",["две","одна"]]]},{"catalog_number":313,"id":"45672e97-a7cf-40ad-b088-33b71e4c265a","axes":[["Хват",["прямой","параллельный"]],["Количество рук",["две","одна"]]]},{"catalog_number":314,"id":"c80a678a-2684-4b83-a301-4d609e7f76c0","axes":[["Хват",["прямой","обратный"]]]},{"catalog_number":315,"id":"021a5270-e660-4acb-9332-a55ff28f97d7","axes":[["Положение тела",["лёжа на скамье 60°","сидя на скамье 60°"]]]},{"catalog_number":316,"id":"d851b7a2-dfbc-4f1b-9e0c-a7bd84d1b3c1","axes":[["Количество рук",["две","одна"]]]},{"catalog_number":317,"id":"4d866a7a-6f22-4d41-8b34-86ad7762fd86","axes":[]},{"catalog_number":318,"id":"a0bb26e8-2312-4ef2-b6dd-c50a4dd88efc","axes":[["Хват",["прямой","параллельный","обратный"]]]},{"catalog_number":319,"id":"ddd54328-62bc-4458-9e53-5fb07cbd3e80","axes":[["Положение тела",["лёжа на скамье 60°","сидя на скамье 60°"]],["Хват",["прямой","параллельный"]]]},{"catalog_number":320,"id":"f7663cea-86c2-468f-8e90-2251cd7e1b4f","axes":[["Хват",["прямой","параллельный"]]]},{"catalog_number":321,"id":"69061318-d60e-4738-bee6-292497e52df4","axes":[["Хват",["прямой","обратный"]]]},{"catalog_number":322,"id":"2c2f6928-3734-4f78-a4ee-a2d94763d061","axes":[]},{"catalog_number":323,"id":"b5db6dcc-bbe9-4025-8a2c-5231c2008270","axes":[["Хват",["прямой","обратный"]]]},{"catalog_number":324,"id":"69712bc4-761b-4d89-a832-480d58699d61","axes":[]},{"catalog_number":325,"id":"efef775a-fc2b-4e74-9c97-3267aa1d6c55","axes":[]},{"catalog_number":326,"id":"a7cfbba0-1341-4585-97d8-bd87750d07ff","axes":[]},{"catalog_number":327,"id":"6205b700-277e-4967-8b09-94fa0ca5c385","axes":[["Положение ног",["на полу","подняты"]]]},{"catalog_number":328,"id":"f36fb675-04cd-415f-864d-e7f2e1896e11","axes":[["Положение корпуса",["в наклоне","стоя"]],["Рукоять",["прямая","канат"]]]},{"catalog_number":329,"id":"43649514-7c88-4f7d-af58-a108d9d84630","axes":[]},{"catalog_number":330,"id":"faf4eaeb-69a3-47e9-b45c-bea04fe79255","axes":[["Положение корпуса",["в наклоне","стоя"]]]},{"catalog_number":331,"id":"8eaf3216-d41a-4225-b046-69df89531c19","axes":[["Положение грифа",["перед собой","за спиной"]]]},{"catalog_number":332,"id":"bed53502-2ad6-4188-8cf0-b664bab5586d","axes":[]},{"catalog_number":333,"id":"faf2b219-cb48-4b21-9742-313856141fad","axes":[]},{"catalog_number":334,"id":"b78d9969-3e0f-4950-be6e-4ec7207af08d","axes":[]},{"catalog_number":335,"id":"84c25980-e883-49ac-9006-2d670b584bc2","axes":[["Положение грифа",["перед собой","за спиной"]]]},{"catalog_number":336,"id":"6a9af485-9b71-47c9-8b96-5f80ef6e015b","axes":[]},{"catalog_number":337,"id":"e3080782-bfe3-42c4-b42d-b0275d1d5031","axes":[]},{"catalog_number":338,"id":"925accd0-07da-4ae1-b476-8ecd4d930b4c","axes":[["Положение ног",["прямые","согнутые"]]]},{"catalog_number":339,"id":"0125df46-056e-4c17-97ac-d4a73d987d5f","axes":[["Опора ног",["две ноги","одна нога"]]]}];
const backCover = { full:0, part:0, none:0, missing:0 };
for (const row of backCatalog) {
  const exercise = { catalog_number:row.catalog_number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options})) };
  const shown = row.axes.filter(([, options]) => options.length);
  const choices = shown.reduce((all, [, options]) => all.flatMap(head => options.map(label => [...head, label])), [[]]);
  let covered = 0;
  for (const selected of choices) {
    const light = clip(exercise, selected, 'light');
    const dark = clip(exercise, selected, 'dark');
    assert.equal(Boolean(light), Boolean(dark), 'both themes or neither');
    if (!light) { backCover.missing++; continue; }
    covered++;
    for (const [theme, file] of [['light', light], ['dark', dark]]) {
      assert.ok(file.startsWith('back-') && expected.has(file), 'file present: ' + file);
      assert.ok(!reachable.has(file), 'one choice, one file: ' + file);
      reachable.add(file);
      assert.equal(clip({...exercise, catalog_number:undefined}, selected, theme), file, 'UUID compatibility');
    }
  }
  backCover[covered === choices.length ? 'full' : covered > 0 ? 'part' : 'none']++;
}
assert.deepEqual(backCover, { full:51, part:4, none:0, missing:14 });

// Arms and shoulders use the current catalogue labels, including the additional bench angles.

for (const {catalog_number:number} of limbRows) {
  const card = updatedCard(number);
  const combos = shownAxesOf(card).reduce((list, axis) => list.flatMap(c => axis.options.map(o => [...c, o.label])), [[]]);
  for (const selected of combos) {
    const light = clip(card,selected,'light');
    const dark = clip(card,selected,'dark');
    assert.equal(Boolean(light),Boolean(dark));
    for (const [theme,file] of [['light',light],['dark',dark]]) {
      if (!file) continue;
      assert.ok(expected.has(file) && !reachable.has(file), 'distinct approved clip for ' + number + ' ' + file);
      assert.equal(clip({...card,catalog_number:undefined},selected,theme),file);
      reachable.add(file);
    }
  }
}
for (const theme of ['light','dark']) {
  for (const [number, choices, stem] of [
    [192, [], 'arms-20-1'],
    [239, ['прямой','классическая','80°'], 'shoulders-15-0-0'],
    [239, ['прямой','классическая','90°'], 'shoulders-15-upright-0-0'],
    [247, ['прямой','классическая','одна'], 'chest-28-1-0'],
    [247, ['прямой','с супинацией','одна'], 'shoulders-23-single-0'],
    [270, ['гантель'], 'shoulders-46-0'], [270, ['гиря'], 'shoulders-46-1'],
    [283, ['Гантели'], 'shoulders-59'], [283, ['Свой вес'], null],
  ]) assert.equal(clip(updatedCard(number),choices,theme),stem && stem + '-' + theme + '.webp');
}
// Issue #283: a one-option axis has no switch, and the clip drawn for it stays bound to the exercise;
// an axis shown under another name is still matched by the label of the sheet. No clip is lost.
for (const theme of ['light','dark']) {
  for (const [number, choices, stem] of [
    [221, [], 'arms-49-0'],
    [224, ['две'], 'arms-52-0-0'], [224, ['одна'], 'arms-52-1-0'],
    [211, ['перед собой','штанга'], 'arms-39-0-0'], [211, ['за спиной','гантели'], 'arms-39-1-1'],
    [217, ['штанга'], 'arms-45-0'], [217, ['гантели'], 'arms-45-1'],
    [238, ['стоя'], 'shoulders-14-2'], [238, ['на одном колене'], 'shoulders-14-1'], [238, [], 'shoulders-14-2'],
  ]) assert.equal(clip(updatedCard(number),choices,theme),stem + '-' + theme + '.webp', 'bound to the exercise: ' + stem);
}
assert.deepEqual([...reachable].sort(), [...expected].sort(), 'every shipped file is reachable by a stable ID');
const chestRow = number => {
  const row = chestCatalog.find(r => r.catalog_number === number);
  return { catalog_number:number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options})) };
};
// the incline bar press: «Угол скамьи» x «Ширина хвата», drawn from sheet row 12
assert.equal(clip(chestRow(125), ['45°', 'широкий'], 'light'), 'chest-12-1-1-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(chestRow(125), undefined, 'dark'), 'chest-12-0-0-dark.' + EXERCISE_ANIMATION_FORMAT);
// drawn as «Работа руками», renamed in the catalogue to «Количество рук»
assert.equal(clip(chestRow(137), ['одна'], 'light'), 'chest-29-1-light.' + EXERCISE_ANIMATION_FORMAT);
// push-ups from a bar: the clip shows the rack, so the Smith machine choice has no animation rather than a wrong one
assert.equal(clip(chestRow(154), ['широкая', 'Силовая рама'], 'light'), 'chest-47-1-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(chestRow(154), ['широкая'], 'light'), 'chest-47-1-light.' + EXERCISE_ANIMATION_FORMAT, 'no choice yet: the first option');
assert.equal(clip(chestRow(154), ['широкая', 'Тренажёр Смита'], 'light'), 'chest-47-smith-1-light.webp');
assert.equal(clip({...chestRow(154), variation_axes:chestRow(154).variation_axes.slice(0, 1)}, ['широкая'], 'light'), null,
  'the axis the clip is fixed on must be there');
assert.equal(clip({...chestRow(125), catalog_number:126}, undefined, 'light'), null, 'ID mismatch is rejected');
const backRow = number => {
  const row = backCatalog.find(r => r.catalog_number === number) ?? (number === 340 ? archivedCableRow : null);
  return { catalog_number:number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options})) };
};
// weighted pull-ups: the catalogue added «Отягощение» with its one option, the belt the clip shows
assert.equal(clip(backRow(289), ['широкий', 'пояс с отягощением'], 'light'), 'back-6-2-light.' + EXERCISE_ANIMATION_FORMAT);
// Issue #234: an axis of one option is no choice. The card is always done with the belt, so the clip is
// its own whether the base lists that axis or not.
assert.equal(clip({...backRow(289), variation_axes:backRow(289).variation_axes.slice(0, 1)}, ['широкий'], 'light'), 'back-6-2-light.' + EXERCISE_ANIMATION_FORMAT);
// Restored options do not request missing files or show the wrong grip/number of hands.
assert.equal(clip(backRow(304), ['широкий','прямой','две'], 'dark'), 'back-21-2-1-0-dark.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(backRow(304), ['средний','прямой','две'], 'light'), 'back-21-1-1-0-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(backRow(304), ['узкий','прямой','две'], 'light'), 'back-21-0-1-0-light.webp');
assert.equal(clip(backRow(309), ['средний','две','кроссовер'], 'light'), 'back-26-0-0-light.' + EXERCISE_ANIMATION_FORMAT);
for (const [number, grip] of [[309, 0], [310, 1]]) {
  for (const [hands, index] of [['две', 0], ['одна', 1]]) {
    for (const theme of ['light', 'dark']) {
      const expected = 'back-29-' + grip + '-' + index + '-' + theme + '.' + EXERCISE_ANIMATION_FORMAT;
      assert.equal(clip(backRow(number), ['средний',hands,'блочный тренажер'], theme), expected);
      assert.equal(clip(backRow(340), [grip === 0 ? 'прямой' : 'параллельный',hands], theme), expected,
        'Retired card still resolves the same clip in past workouts');
      assert.equal(clip(backRow(number), ['широкий',hands,'блочный тренажер'], theme),
        index === 1 ? null : (number === 309 ? 'back-26-block-0-' : 'back-27-block-1-') + theme + '.webp');
    }
  }
}
assert.equal(clip(backRow(310), ['узкий','две','блочный тренажер'], 'light'), 'back-27-block-0-light.webp');
for (const [row,number,grip,widths] of [[26,309,0,['средний','широкий']], [27,310,1,['узкий','средний','широкий']]]) {
  const exercise = updatedCard(number);
  assert.deepEqual(exercise.variation_axes.map(a=>a.label), ['Руки и хват','Тренажер']);
  assert.deepEqual(exercise.variation_axes[0].options.map(o=>o.label),
    [...widths.map(width=>'двумя руками · '+width),'одной рукой']);
  for (const theme of ['light','dark']) {
    for (const [i,width] of widths.entries()) {
      const cable = ['двумя руками · '+width,'кроссовер'];
      assert.equal(clip(exercise,cable,theme), 'back-'+row+'-'+i+'-0-'+theme+'.webp');
      assert.equal(clip(exercise,['одной рукой · '+width,'кроссовер'],theme), null);
    }
    assert.equal(clip(exercise,['одной рукой','блочный тренажер'],theme),'back-29-'+grip+'-1-'+theme+'.webp');
    assert.equal(clip(exercise,['двумя руками · средний','блочный тренажер'],theme),'back-29-'+grip+'-0-'+theme+'.webp');
    assert.equal(clip(exercise,['одной рукой','кроссовер'],theme),
      'back-'+row+'-'+widths.indexOf('средний')+'-1-'+theme+'.webp');
  }
}
assert.equal(clip(backRow(311), ['средний','две','блочный тренажер'], 'light'), 'back-28-block-0-0-light.webp');
for (const [row,number,second,widths] of [[21,304,'Хват',['узкий','средний','широкий']],[28,311,'Тренажер',['средний','широкий']]]) {
  const exercise = updatedCard(number);
  const [variant,other]=exercise.variation_axes;
  assert.deepEqual(exercise.variation_axes.map(a=>a.label),['Руки и хват',second]);
  assert.deepEqual(variant.options.map(o=>o.label),[...widths.map(w=>'двумя руками · '+w),'одной рукой']);
  for (const {label} of other.options) for (const theme of ['light','dark']) {
    for (const width of widths) {
      const historical = row===21 ? [width,label,'две'] : [width,'две',label];
      assert.equal(clip(exercise,['двумя руками · '+width,label],theme),
        clip(backRow(number),historical,theme));
      assert.equal(clip(exercise,['одной рукой · '+width,label],theme),null);
    }
    const stem = row === 21 ? 'back-21-1-' + other.options.findIndex(o=>o.label===label) + '-1'
      : label === 'кроссовер' ? 'back-28-0-1' : 'back-28-block-0-1';
    assert.equal(clip(exercise,['одной рукой',label],theme),stem && stem+'-'+theme+'.webp');
  }
}
assert.equal(clip(backRow(312), ['параллельный','две'], 'light'), 'back-30-1-0-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(backRow(312), ['прямой','одна'], 'light'), 'back-30-0-1-light.webp');
assert.equal(clip(backRow(313), ['прямой','две'], 'light'), 'back-31-0-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(backRow(313), ['параллельный','две'], 'light'), 'back-31-parallel-0-light.webp');
assert.equal(clip(backRow(313), ['прямой','одна'], 'light'), 'back-31-1-light.webp');
// The retired duplicate remains readable by its original stable ID for historical workouts.
assert.equal(clip(backRow(340), ['параллельный', 'одна'], 'light'), 'back-29-1-1-light.' + EXERCISE_ANIMATION_FORMAT);
assert.equal(clip(backRow(313), [], 'dark'), 'back-31-0-dark.' + EXERCISE_ANIMATION_FORMAT);
for (const number of [17, 18, 19]) {
  const row = currentCatalog.find(r => r.catalog_number === number);
  const exercise = {catalog_number:number, id:row.id, variation_axes:row.axes.map(([label, options]) => ({label, options}))};
  assert.ok(clip(exercise, ['гантели'], 'light'));
  assert.equal(clip(exercise, ['гиря'], 'light'), (number + 1) + '-kettlebell-light.webp');
  assert.notEqual(clip(exercise, ['гантели'], 'light'), clip(exercise, ['гиря'], 'light'));
}
assert.equal(clip({...squat, catalog_number:114}, undefined, 'light'), null, 'ID mismatch is rejected');
assert.equal(clip({...squat, owner_id:'custom'}, undefined, 'light'), null);
assert.equal(clip({...squat, variation_axes:[...squat.variation_axes, {label:'New axis', options:['new']}]}, undefined, 'light'), null);
assert.equal(clip({canonical_key:squat.canonical_key, variation_axes:squat.variation_axes}, undefined, 'light'), null, 'a row-based key alone cannot resolve an animation');

// --- the exercise screen: an uploaded video first, then the animation of the chosen variation and theme ---
const screen = read('src/components/ExerciseDetailsContent.jsx');
assert.match(screen, /const theme = useAppTheme\(\);/);
// An exercise of the old catalogue takes the clip of its new card instead (#189, tests/retired-exercise-animations.mjs).
assert.match(screen, /const animation = variation\.video \? null\s*: source \? exerciseAnimationUrl\(source, source\.selection, theme\)\s*: exerciseAnimationUrl\(exercise, variation\.selection, theme\);/);
assert.match(screen, /const requestedVideo = variation\.video \|\| animation;/);
assert.match(screen, /onError=\{\(\)=>setFailedVideo\(video\)\}/);
assert.match(screen, /<img key=\{video\} src=\{video\} className=\{animation \? 'is-generated' : undefined\}/);
const hook = read('src/lib/useAppTheme.js');
assert.match(hook, /document\.documentElement\.getAttribute\('data-theme'\) === 'dark' \? 'dark' : 'light'/);
assert.match(hook, /attributeFilter:\['data-theme'\]/, 'the picture follows a change of the theme while the screen is open');
const css = ['base', 'app', 'exercises'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(css, /\.training-exercise-detail-video img\.is-generated \{ aspect-ratio: 4 \/ 3; \}/);
assert.match(css, /\.training-exercise-detail-video \{[^}]*background: var\(--surface\)/, 'the animation is drawn on the card colour');

// --- the colours of the generator are the card colours of the app ---
const generator = read('scripts/exercise-gifs/render3d.py');
assert.match(generator, /'dark': \{\s*'stage': \(27, 28, 25\)/, 'dark stage is --surface #1b1c19');
assert.match(generator, /'light': \{\s*'stage': \(255, 255, 255\)/, 'light stage is --surface #ffffff');
assert.match(read('scripts/exercise-gifs/blender/compose.py'), /STAGE = \{'light': \(255, 255, 255\), 'dark': \(27, 28, 25\)\}/,
  'the files of the app are composed on the same two colours');
assert.match(['design-system', 'base', 'app', 'home', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /--surface:\s*#ffffff/i);
assert.match(['base', 'home', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /--surface:\s*#1b1c19/i);

assert.match(read('docs/design-system.md'), /## Technique animations of the legs exercises — December 2026 \(#116\)/);
assert.match(read('docs/design-system.md'), /## Technique animations of the chest exercises — December 2026 \(#170\)/);
assert.match(read('docs/design-system.md'), /## Technique animations of the back exercises — December 2026 \(#175\)/);
console.log('All ' + expected.size + ' exercise animations exist, and the exercise screen shows the one of the chosen variation and theme.');
