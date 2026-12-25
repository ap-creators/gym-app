import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(p, 'utf8');
const screen = read('src/components/ExercisesScreen.jsx');
const browser = read('src/components/TrainingExerciseBrowser.jsx');
const detail = read('src/components/ExerciseDetailsContent.jsx');
const css = ['base', 'app', 'exercises'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const programsCss = ['app', 'exercises', 'training', 'program', 'workout', 'nutrition', 'sportpit'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const form = read('src/components/CustomExerciseForm.jsx');
const docs = read('AGENTS.md');
const faq = read('src/components/MenuScreens.jsx');
const library = read('src/lib/exerciseLibrary.js');

assert.match(screen, /\{ id: 'exercises', label: 'Упражнения' \}/);
assert.doesNotMatch(screen, /\{ id: 'my-exercises', label: 'Мои упражнения' \}/);
assert.match(screen, /<TrainingExerciseBrowser refreshKey=\{refreshKey\}/);
assert.match(screen, /const tabOf = \(tab\) => \(tab === 'my-exercises' \? 'exercises' : tab\);/);
assert.match(screen, /useState\(\(\) => tabOf\(initialTab\)\)/);
assert.match(screen, /if \(initialTabChanged\) setActiveTab\(tabOf\(initialTab\)\);/);
assert.match(browser, /<button[^>]+onClick=\{\(\) => changeSource\('base'\)\}>База<\/button>/);
assert.match(browser, /<button[^>]+onClick=\{\(\) => changeSource\('mine'\)\}>Мои упражнения<\/button>/);
assert.match(browser, /listExerciseLibrary\(\{ includeLegacy: true \}\)/);
assert.match(browser, /listMyExercises\(\)/);
assert.match(browser, /library\.all\.filter\(item => !item\.isMine\)/);
assert.match(library, /export async function listMyExercises/);
assert.match(browser, /filterExerciseList\(source === 'base' \? base : mine/);
assert.match(browser, /className="training-toolbar-row compact-training-toolbar training-exercise-tools-row"/);
assert.match(browser, /<button type="button" className=\{filtersOpen \|\| hasFilters \? 'active' : ''\}/);
assert.match(browser, /aria-expanded=\{filtersOpen\}/);
assert.match(browser, /aria-controls="training-exercise-filter-panel"/);
assert.match(browser, /\{filtersOpen && <section id="training-exercise-filter-panel" className="catalog-filters training-exercise-filter-panel"/);
assert.match(browser, /<span>Группа мышц<\/span>/);
assert.match(browser, /<span>Оборудование<\/span>/);
assert.match(browser, /<span>Тип движения<\/span>/);
assert.match(browser, /linkedExerciseFilters\(sourceExercises, choice,/, 'The three lists are linked (#254)');
assert.match(browser, /onClick=\{resetFilterChoices\}>Сбросить фильтры<\/button>/);
assert.match(browser, /query, muscleGroup, equipment, movementType,/);
assert.match(browser, /<select value=\{muscleGroup\} onChange=\{event => chooseFilter\(\{ muscleGroup: event.target.value \}\)\}>/);
assert.match(browser, /<select value=\{equipment\} onChange=\{event => chooseFilter\(\{ equipment: event.target.value \}\)\}>/);
assert.match(browser, /<select value=\{movementType\} onChange=\{event => chooseFilter\(\{ movementType: event.target.value \}\)\}>/);
assert.equal((browser.match(/<label className="training-exercise-filter-field">/g) || []).length, 3,
  'Exactly three native dropdown filters');
assert.doesNotMatch(browser, /catalog-filter-pills|aria-pressed=\{(?:muscleGroup|equipment|movementType) === value\}/,
  'Exercise filters must not use option tiles');
assert.match(browser, /\{movementTypes.map\(value => <option key=\{value\} value=\{value\}>\{value\}<\/option>\)\}/);
assert.match(browser, /className="training-create-compact training-exercise-create"/);
assert.match(css, /\.training-exercise-tools-row\.training-toolbar-row \{[\s\S]*?display: flex;/);
assert.match(css, /\.training-exercise-filter-panel \.training-exercise-filter-field > span \{[\s\S]*?font-size: var\(--gym-type-s\)(?: !important)?/);
assert.match(css, /\.training-exercise-filter-panel \.training-exercise-filter-field select \{[\s\S]*?font-size: var\(--gym-type-xs\)(?: !important)?/);
assert.match(css, /\.training-exercise-filter-panel \.training-exercise-filter-field select:focus-visible \{/);
assert.match(css, /\.training-exercise-tools-row \.training-exercise-create \{[\s\S]*?height: 40px/);
assert.match(browser, /<span className="exercise-library-row-copy">/);
assert.match(browser, /<ExerciseMuscleTagLine exercise=\{exercise\} \/>/);
assert.match(read('src/components/ExerciseLibraryPicker.jsx'), /<ExerciseMuscleTagLine exercise=\{exercise\} \/>/);
assert.match(read('src/components/ExerciseMuscleTagLine.jsx'), /className="exercise-library-row-tags"/);
assert.match(['base', 'exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /\.exercise-library-row-tags \{/);
// Issue #178: a row that stands for the cards of one movement names every implement behind it.
assert.match(read('src/components/ExerciseMuscleTagLine.jsx'), /\(exercise\.implementLabels \?\? exerciseEquipmentTags\(exercise\)\)\.map/);
assert.match(detail, /exerciseEquipmentTags\(exercise, variation.selection\).map/);
assert.match(form, /exercise-library-secondary-muscles/);
assert.match(form, /additionalMuscleGroups/);

assert.doesNotMatch(browser, /exercise-library-row-chevron/);
assert.match(browser, /<button className="exercise-library-row-info"/);
assert.match(css, /\.training-library-browser \.exercise-library-row-info \{[\s\S]*?background: transparent(?: !important)?/);
assert.match(browser, /function ExerciseDetails\(/);
assert.match(browser, /<ExerciseDetailsContent exercise=\{exercise\} \/>/);
assert.match(browser, /<ExercisePage title="Информация"/);
assert.match(browser, /createPortal\(<div role="dialog"/, 'An exercise opens as a top-level full screen');
assert.match(browser, /<ExerciseDetails key=\{selected.id\}/, 'Switching exercises resets detail state');
// Issue #178: a movement done with several implements is one exercise of the list and of both numbers.
assert.match(browser, /Показано \{visible.length\} из \{sourceCount\} упражнений/, 'The browser discloses visible vs loaded count');
assert.match(browser, /const sourceCount = useMemo\(\(\) => listedExercises\(sourceExercises\)\.length, \[sourceExercises\]\);/);
assert.match(browser, /onClick=\{clearFilters\}>Сбросить фильтры<\/button>/);
assert.match(browser, /function changeSource\(next\) \{ setSource\(next\); clearFilters\(\); setFiltersOpen\(false\); \}/, 'Source changes clear filters and close the panel');
const infoPage = read('src/components/ExerciseInfoModal.jsx');
assert.match(infoPage, /createPortal\(<div className="training-exercise-page exercise-info-fullscreen"/, 'Program exercise information is also a separate screen');
assert.match(infoPage, /<ExerciseDetailsContent key=\{exercise.id\} exercise=\{exercise\} \/>/);
assert.doesNotMatch(infoPage, /exercise-library-info-scrim|exercise-library-info-card/, 'No bottom sheet behind the new screen');
assert.match(css, /\.training-exercise-page \{[\s\S]*?z-index: 1000;/);

assert.match(detail, /<ExercisePhotoGallery photos=\{photos\}/);
assert.match(detail, /<ExerciseTechnique exercise=\{exercise\}/);
assert.match(detail, /training-exercise-video-empty/);
assert.match(detail, /Видео пока нет/);
assert.match(detail, /animatedImage \? <img key=\{video\} src=\{video\}/);
assert.match(detail, /ResizeObserver/);
assert.match(css, /-webkit-line-clamp: 5/);
assert.match(detail, /Подробнее/);
assert.match(detail, /Скрыть/);
assert.match(css, /\.training-exercise-detail-video\.is-empty \{[\s\S]*?border: 1px dashed var\(--line\)/);
assert.match(css, /\.training-exercise-variation-options button.active \{/);
assert.match(detail, /Видео выбранной вариации пока не добавлено/);
assert.doesNotMatch(detail, /<span>Упражнение<\/span>/);
assert.match(['base', 'exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n'), /\.exercise-library-row-copy \.exercise-library-row-tags > span \{[\s\S]*?border:0;/);
const sharedRowCss = ['base', 'exercises', 'workout'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
assert.match(sharedRowCss, /\.exercise-library-row-copy > strong \{[^}]*-webkit-line-clamp: 2;[^}]*white-space: normal;/,
  'Exercise names wrap to two lines instead of single-line truncation');
assert.match(sharedRowCss, /\.exercise-library-row-copy small\.exercise-library-row-tags \{[^}]*-webkit-line-clamp: 2;[^}]*white-space: normal;/,
  'Exercise metadata wraps to two lines');
assert.match(sharedRowCss, /\.exercise-library-row-copy \.exercise-library-row-tags > span \{[^}]*display: inline;[^}]*white-space: normal;/,
  'Muscle and equipment tags remain borderless inline text with natural wrapping');
assert.match(browser, /<span className="exercise-library-row-copy">\s*<strong>\{exercise.name\}<ClassicExerciseMark exercise=\{exercise\} \/><\/strong>\s*<ExerciseMuscleTagLine exercise=\{exercise\} \/>\s*<\/span>/);
assert.match(read('src/components/ExerciseLibraryPicker.jsx'), /<span className="exercise-library-row-copy"><strong>\{exercise.name\}<ClassicExerciseMark exercise=\{exercise\} \/><\/strong><ExerciseMuscleTagLine exercise=\{exercise\} \/><\/span>/);

assert.match(css, /\.training-exercise-source-switcher button \{[\s\S]*?min-height: 32px;[\s\S]*?padding: 0 4px 4px/);
// Both Training subsection switches use identical vertical/horizontal spacing.
assert.match(programsCss, /\.my-programs-switcher \{[\s\S]*?gap: var\(--space-3\);[\s\S]*?margin: 0;/);
assert.match(programsCss, /\.my-programs-switcher button \{[\s\S]*?min-height: 32px;[\s\S]*?padding: 0 4px 4px;/);
assert.match(programsCss, /\.my-programs-switcher button::after \{[\s\S]*?left: 3px;[\s\S]*?right: 3px;/);
assert.match(programsCss, /\.my-programs-section \{ margin-top: var\(--space-3\); \}/);
assert.match(css, /\.training-exercise-editor-page \.exercise-library-create-form \{[\s\S]*?display: contents/);
assert.match(css, /\.training-exercise-editor-page \.training-exercise-page-header > strong \{[\s\S]*?font-size: var\(--gym-type-l\)/);
assert.match(css, /\.training-exercise-editor-page \.exercise-library-create-form label,[\s\S]*?font-size: var\(--gym-type-m\)/);
assert.match(css, /\.training-exercise-editor-page \.exercise-library-create-actions button \{[\s\S]*?font-size: var\(--gym-type-s\)/);
assert.match(browser, /page === 'detail'/);
assert.match(browser, /page === 'editor'/);
assert.match(browser, /<CustomExerciseForm key=\{selected\?\.id \?\? 'new'\} exercise=\{selected\} hideIntro/);
assert.match(form, /hideIntro = false/);
assert.match(form, /\{!hideIntro && <div className="exercise-library-create-form-head">/);
assert.doesNotMatch(browser, /<ExerciseInfoModal/);
assert.match(css, /\.training-exercise-page \{[\s\S]*?position: fixed/);
assert.match(css, /body:has\(\.training-exercise-page\) \.app-bottom-nav \{[\s\S]*?display: none !important/);
assert.match(browser, /<DeleteExerciseDialog exercise=\{deleting\}/);
assert.match(browser, /setMine\(current => current\.filter\(item => item\.id !== id\)\)/);
assert.doesNotMatch(form, /<span>Мои упражнения<\/span><h3>/);
assert.match(form, /<small>Обязательные поля отмечены \*<\/small>/);
assert.match(css, /\.training-exercise-page-header > strong \{[\s\S]*?font-size: var\(--gym-type-l\)/);
assert.match(css, /\.training-exercise-detail-heading > h1 \{[\s\S]*?font-size: var\(--gym-type-m\) !important/);
assert.match(css, /\.training-exercise-detail-tags > span \{[\s\S]*?font-size: var\(--gym-type-xxs\)(?: !important)?/);
assert.match(css, /\.training-exercise-detail-description \.exercise-technique h4 \{[\s\S]*?font-size: var\(--gym-type-m\) !important/);
assert.match(css, /\.training-exercise-detail-description \.exercise-technique p,[\s\S]*?font-size: var\(--gym-type-s\) !important/);
assert.doesNotMatch(css, /\.training-exercise-editor-page \.exercise-library-create-form-head > small \{/);
assert.match(css, /\.training-exercise-editor-page \.exercise-library-video-divider \{[\s\S]*?font-size: var\(--gym-type-xxs\)(?: !important)?/);
assert.match(faq, /«Тренировки» → «Упражнения» → «Мои упражнения»/);
assert.match(docs, /Exercises.*Base.*My/);

console.log('Unified Training Exercise browser, full-page flows and typography verified.');
