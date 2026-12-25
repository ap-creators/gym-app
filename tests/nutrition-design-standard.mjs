import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NUTRITION_SORT_OPTIONS, sortNutritionCatalog } from '../src/lib/nutritionCatalogSort.js';

const read = (path) => fs.readFileSync(path, 'utf8');
const ui = read('src/components/NutritionScreen.jsx');
const styles = ['app', 'nutrition'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const main = read('src/main.jsx');
const design = ['design-system', 'base', 'app', 'auth', 'exercises', 'home', 'training', 'program', 'create-program', 'workout', 'statistics', 'nutrition', 'sportpit', 'menu'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
const sportpit = read('src/components/SportPitScreen.jsx');
const docs = read('docs/design-system.md');

assert.doesNotMatch(ui, /Персональный расчёт/);
assert.doesNotMatch(ui, /Помогает оценить суточную потребность/);
assert.doesNotMatch(ui, /className="nutrition-intro"/);
assert.match(ui, /\{tab === 'calculator' && <section className="nutrition-calculator">/);
assert.match(ui, /label: 'Калькулятор КБЖУ'/);
assert.doesNotMatch(ui, /className="recipe-catalog-head"/);
assert.doesNotMatch(ui, /className="meal-plan-catalog-head"/);
assert.match(ui, /<CatalogToolbar filterOpen=\{recipeFilterOpen\}/);
assert.match(ui, /<CatalogToolbar filterOpen=\{planFilterOpen\}/);
assert.match(ui, /sortedRecipes\.map\(\(recipe\)/);
assert.match(ui, /sortedMealPlans\.map\(\(plan\)/);
assert.match(ui, /label: 'Рецепты'/);
assert.match(ui, /label: 'Готовые рационы'/);
// The standard is a part of the sheet of the screen (issue #210): below the older rules of the screen it overrides.
const nutritionCss = read('src/styles/nutrition.css').replace(/\r\n/g, '\n');
assert.match(main, /import '\.\/styles\/index\.js';/);
assert.doesNotMatch(ui, /import '[^']*\.css';/, 'The screen imports no sheet of its own.');
const standardAt = nutritionCss.indexOf('\n.nutrition-screen .nutrition-content{');
assert.ok(standardAt >= 0, 'nutrition.css holds the standard of the screen');
assert.ok(nutritionCss.indexOf('.nutrition-content{display:grid;gap:18px;padding:8px 18px 28px}') >= 0 && nutritionCss.indexOf('.nutrition-content{display:grid;gap:18px;padding:8px 18px 28px}') < standardAt, 'Nutrition CSS should be loaded after the older rules of the screen');
const sharedGap = '\n.nutrition-content, .recipe-detail-content, .meal-plan-detail-content{gap:var(--space-4)';
assert.ok(nutritionCss.indexOf(sharedGap) >= 0 && nutritionCss.indexOf(sharedGap) < standardAt, 'Nutrition CSS should be loaded after shared audits');
assert.match(styles, /\.nutrition-screen \.nutrition-card h2/);
assert.match(styles, /font-size:var\(--text-h2\)/);
assert.match(styles, /font-size:var\(--text-body\)/);
assert.match(styles, /font-size:var\(--text-caption\)/);
assert.match(styles, /gap:var\(--space-4\)/);
assert.match(styles, /padding:var\(--card-pad\)/);
assert.match(styles, /min-height:var\(--control-h\)/);
assert.match(styles, /\.nutrition-screen \.recipe-detail-content/);
assert.match(styles, /\.nutrition-screen \.meal-plan-detail-content/);
assert.match(docs, /Nutrition: standardizing the three tabs/);
// The rule of the two sections is split by screen (issue #210): each sheet has its own copy.
assert.match(nutritionCss, /\.root-section-header \+ \.nutrition-content\s*\{padding-top:var\(--space-2\)(?: ?!important)?\}/);
assert.match(read('src/styles/sportpit.css'), /\.root-section-header \+ \.sportpit-content\s*\{padding-top:var\(--space-2\)(?: ?!important)?\}/);
assert.match(styles, /\.nutrition-screen \.nutrition-tabs\s*\{[\s\S]*?padding:0 0 var\(--space-2\)(?: ?!important)?;/);
assert.match(ui, /<RootSectionHeader title="Питание" \/>/);
assert.match(sportpit, /<RootSectionHeader title="СпортПит" \/>/);
assert.match(docs, /8px below the shared header boundary/);
const catalogCardCss = read('src/styles/nutrition.css');
const alignmentAt = nutritionCss.indexOf('\n.nutrition-screen .catalog-sort-panel {');
assert.ok(alignmentAt >= 0, 'nutrition.css holds the alignment of the catalog cards');
assert.ok(alignmentAt > nutritionCss.lastIndexOf('\n.nutrition-screen .nutrition-card h2{'), 'The alignment comes after the standard of the screen');
assert.ok(alignmentAt > standardAt);
assert.match(ui,/function SortIcon\(\)/);
assert.match(ui,/function CatalogSortOptions\(/);
const toolbarSource = ui.slice(ui.indexOf('function CatalogToolbar('),ui.indexOf('function CatalogSortOptions('));
assert.ok(toolbarSource.indexOf('title="Фильтры"') < toolbarSource.indexOf('title="Сортировка"'), 'Filter must precede sort');
assert.ok(toolbarSource.indexOf('title="Сортировка"') < toolbarSource.indexOf('title="Избранное"'), 'Sort must precede favorites');
assert.match(ui,/sortOpen=\{recipeSortOpen\}/);
assert.match(ui,/sortOpen=\{planSortOpen\}/);
assert.match(ui,/sortedRecipes\.map\(\(recipe\)/);
assert.match(ui,/sortedMealPlans\.map\(\(plan\)/);
assert.match(ui,/sortNutritionCatalog\(filteredRecipes, recipeSortMode, 'calories'\)/);
assert.match(ui,/sortNutritionCatalog\(filteredMealPlans, planSortMode, 'calories_per_day'\)/);
assert.match(catalogCardCss,/\.nutrition-screen \.recipe-card-copy > strong/);
assert.match(catalogCardCss,/-webkit-line-clamp: 2/);
assert.match(catalogCardCss,/text-overflow: ellipsis/);
assert.match(catalogCardCss,/padding: 0 44px 0 0(?: ?!important)?;/);
assert.match(catalogCardCss,/\.nutrition-screen \.meal-plan-card-shell \.meal-plan-card \{\s*align-items: start(?: ?!important)?;/);
assert.match(catalogCardCss,/\.nutrition-screen \.recipe-tags,/);
assert.equal(NUTRITION_SORT_OPTIONS.length,5);
const sample = [
  {title:'Яичница',calories:400,calories_per_day:2500},
  {title:'Борщ',calories:150,calories_per_day:1800},
  {title:'Авокадо',calories:300,calories_per_day:2200},
];
const names = list => list.map(item => item.title);
assert.deepEqual(names(sortNutritionCatalog(sample,'title-asc','calories')),['Авокадо','Борщ','Яичница']);
assert.deepEqual(names(sortNutritionCatalog(sample,'title-desc','calories')),['Яичница','Борщ','Авокадо']);
assert.deepEqual(names(sortNutritionCatalog(sample,'calories-asc','calories')),['Борщ','Авокадо','Яичница']);
assert.deepEqual(names(sortNutritionCatalog(sample,'calories-desc','calories_per_day')),['Яичница','Авокадо','Борщ']);
assert.equal(sortNutritionCatalog(sample,'default','calories'),sample);
assert.deepEqual(names(sample),['Яичница','Борщ','Авокадо'],'Sorting does not mutate fetched catalog');
console.log('Nutrition sections, typography, spacing and catalog headings verified.');
