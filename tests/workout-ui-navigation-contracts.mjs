import assert from 'node:assert/strict';
import fs from 'node:fs';
import { workoutPart } from './workout-screen-source.mjs';

const read=(p)=>fs.readFileSync(p,'utf8');

const app=read('src/App.jsx');
const nav=read('src/components/BottomNavigation.jsx');
// Since #210 the rules of a feature are a part of the sheets of the screens. The shared navigation stands
// together in the sheet of the app, from its own heading to the heading of the nested pages; the room it
// leaves under each root section is in the sheet of that section. The checks are about these rules only.
const part=(css,start,end)=>{
  const from=css.indexOf(start);
  assert.ok(from>=0,`missing ${start}`);
  const to=css.indexOf(end,from);
  assert.ok(to>from,`missing ${end}`);
  return css.slice(from,to);
};
const rulesOf=(css,classes)=>[...css.replace(/\r\n/g,'\n').replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,selector])=>classes.test(selector)).map(([text])=>text.trim()).join('\n');
const appCss=read('src/styles/app.css');
const navCss=[
  part(appCss,'/* One fixed navigation component for every root section. */','/* Nested recipe / meal-plan detail pages never show the root navigation.'),
  ...['training','statistics','nutrition','sportpit'].map((sheet)=>{
    const room=rulesOf(read(`src/styles/${sheet}.css`),/#root:has\(> \.app-bottom-nav\)/);
    assert.match(room,/padding-bottom/,`${sheet} leaves room for the navigation`);
    return room;
  }),
].join('\n');
// The highlight of the active item: from its own heading to the heading of the dark theme.
const navHighlight=part(appCss,'/* Active navigation highlight is an INSET, fading glow','/* Active section highlight on the dark theme (#96).');
const home=read('src/components/HomeScreen.jsx');
const training=read('src/components/ExercisesScreen.jsx');
const statistics=['StatisticsScreen.jsx','statistics/FavoritesView.jsx','statistics/WorkoutsView.jsx','statistics/MeasurementsView.jsx','statistics/PhotosView.jsx','statistics/PeriodControls.jsx','statistics/StatisticsCards.jsx'].map(file=>read(`src/components/${file}`)).join('\n');
const nutrition=read('src/components/NutritionScreen.jsx');
const sportpit=read('src/components/SportPitScreen.jsx');
const workout=workoutPart('ActiveWorkout.jsx');
const setRow=read('src/components/workout-session/SetRow.jsx');
const standalone=read('src/components/StandaloneWorkoutLauncher.jsx');
const standaloneCss=rulesOf(read('src/styles/workout.css'),/\.standalone-/);
assert.match(standaloneCss,/\.standalone-workout-trigger/);

// One shared bottom navigation, fixed 5-column geometry, centralized active route.
assert.match(app,/BottomNavigation/);
assert.match(app,/activeScreen=\{activeScreen\}/);
assert.match(nav,/id: 'training'/);
assert.match(nav,/id: 'statistics'/);
assert.match(nav,/id: 'home'/);
assert.match(nav,/id: 'nutrition'/);
assert.match(nav,/id: 'sportpit'/);
assert.match(nav,/aria-current=\{active \? 'page'/);
assert.match(navCss,/grid-template-columns:\s*repeat\(5/);
assert.match(navCss,/position:\s*fixed/);
assert.ok(nav.indexOf("id: 'home'") < nav.indexOf("id: 'training'"), 'Home appears first');
assert.ok(nav.indexOf("id: 'training'") < nav.indexOf("id: 'statistics'"), 'Statistics follows Training');
assert.ok(nav.indexOf("id: 'statistics'") < nav.indexOf("id: 'nutrition'"), 'Nutrition follows Statistics');
assert.ok(nav.indexOf("id: 'nutrition'") < nav.indexOf("id: 'sportpit'"), 'SportPit is last');
assert.doesNotMatch(nav,/home \? ' home'/);
assert.doesNotMatch(navCss,/\.app-nav-item\.home|margin-top:\s*-22px|border:\s*2px solid var\(--ink\)/);
assert.match(navCss,/\.app-nav-item\.active \.app-nav-icon/);
const navigationPolish = ['app', 'exercises', 'training', 'program', 'workout', 'nutrition', 'sportpit'].map((sheet) => read(`src/styles/${sheet}.css`)).join('\n');
assert.match(navigationPolish,/\.app-nav-item\.active::before/);
assert.match(navigationPolish,/\.app-bottom-nav \.app-nav-item\.active::before \{[\s\S]*?inset: 6px 4px;/);
assert.match(navigationPolish,/radial-gradient\(ellipse 62% 60% at center,[\s\S]*?color-mix\(in srgb, var\(--accent-soft\) 90%, var\(--ink\) 10%\)[\s\S]*?transparent 100%\)/);
assert.match(navigationPolish,/\.app-bottom-nav \.app-nav-item\.active \{[\s\S]*?isolation: isolate;/);
assert.match(navHighlight,/\.app-bottom-nav \.app-nav-item\.active::before \{/);
assert.doesNotMatch(navHighlight,/\.app-nav-item\.active:not\(\.home\)/);
// The highlight has the last word, as its file had when it was imported after the older layers.
const navRules=rulesOf(navigationPolish,/\.app-nav-/);
const highlightAt=navRules.indexOf('.app-bottom-nav .app-nav-item.active {');
assert.ok(highlightAt>=0,'the highlight is found among the rules of the navigation');
assert.doesNotMatch(navRules.slice(highlightAt),/\.app-nav-item\.active:not\(\.home\)/,'nothing after the highlight brings the old tile back');
assert.doesNotMatch(home,/function BottomNav\(/);
assert.doesNotMatch(training,/function TrainingBottomNav\(/);
assert.doesNotMatch(statistics,/function StatisticsBottomNav\(/);
assert.doesNotMatch(nutrition,/function NutritionBottomNav\(/);
assert.doesNotMatch(sportpit,/function SportPitBottomNav\(/);

// Execution settings belong to the exercise block, not each set.
assert.match(workout,/exercise-execution-settings/);
assert.match(workout,/const chosen = settings\[exercise\.id\];/);
assert.match(workout,/EXECUTION_SETTINGS_STORAGE_PREFIX/);
assert.match(workout,/equipmentInstanceId=\{execution\.equipmentInstanceId\}/);
assert.doesNotMatch(setRow,/ExerciseConfigurationEditor|EquipmentInstancePicker|configurationKey/);

// Standalone launcher is a compact one-line action without explanatory copy.
assert.match(standalone,/standalone-workout-trigger/);
assert.match(standalone,/>Разовая тренировка</);
assert.doesNotMatch(standalone,/С нуля, вне программы|Результаты попадут в статистику/);
assert.match(standaloneCss,/min-height:\s*40px/);
assert.doesNotMatch(standaloneCss,/standalone-workout-card/);

console.log('Workout UI and navigation contracts passed.');
