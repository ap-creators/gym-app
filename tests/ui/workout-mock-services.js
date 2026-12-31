// Test-only services for the active workout stand: no production requests or account writes.
export * from './mock-services.js';
import { readSet, resultKind } from '../../src/lib/setResult.js';
import { EXERCISE_ANIMATION_BINDINGS } from '../../src/lib/exerciseAnimationBindings.js';
import { retiredExerciseSuccessor, successorSelection } from '../../src/lib/retiredExerciseSuccessors.js';

const params = new URLSearchParams(location.search);
// `exercises=0` opens a workout without exercises.
const exerciseCount = params.has('exercises') ? Math.max(0, Number(params.get('exercises')) || 0) : 8;
const setCount = Math.max(1, Number(params.get('sets')) || 6);
// `contract=1`: the second exercise is a card of the old base with a measurement contract, dumbbells with the
// weight of one of them («кг/шт.»). `order=fail`: saving a new set order fails.
// `standalone=1`: a workout without a program. `add=fail`: adding an exercise fails.
// `save=fail`: saving a set fails as on a dead connection (#64), until `window.__saveOnline = true`.
// `contract=bodyweight`: the same, but pull-ups with an added weight («доп. кг»).
// `previous=1`: the last workout had these exercises, so empty cells show its values in grey (#100).
const withContract = ['1', 'bodyweight'].includes(params.get('contract'));
const bodyweightContract = params.get('contract') === 'bodyweight';
const withPrevious = params.get('previous') === '1';
// Machines (#149), with `contract=1`: `machines=1` — the second exercise is done on a machine and the user has
// none yet; `machines=2` — two machines exist, the first with characteristics, and with `previous=1` it
// was used last time; `machines=fail` — the machines do not load until `window.__machinesOnline = true` is set in the console. `machine=fail`: saving a
// machine fails; `machine=half`: the machine is saved but its characteristics fail once.
const machinesParam = params.get('machines');
const onMachine = withContract && !bodyweightContract && Boolean(machinesParam);
// `cable=1`, with `machines`: the machine exercise is a lat pulldown; its machine has a seat and a foot
// support, and no handle (#187).
const onCable = onMachine && params.get('cable') === '1';
// Issue #183, `abduction=1`, with `machines`: the third exercise is a hip abduction, loaded the same way
// as the second. Every machine stays in the exercise it was created in; with `machines=2&previous=1` the
// abduction was done last time on a machine of the second exercise, so its card says «Тренажёр не выбран».
const withAbduction = onMachine && params.get('abduction') === '1';
const isAbduction = (index) => withAbduction && index === 2;
// Issue #233, `base=1`, with `machines`: the first exercise is a gravitron pull-up of the rebuilt base. It
// has no measurement contract, and still has its machines. With `lastmachine=1` the gravitron was used last time.
const onBase = Boolean(machinesParam) && params.get('base') === '1';
const orderFails = params.get('order') === 'fail';
const standalone = params.get('standalone') === '1';
const supersetStand = params.get('superset') === '1';
const addFails = params.get('add') === 'fail';
const saveFails = params.get('save') === 'fail';
// `planned=1`: the workout has not started, so «К тренировке» offers «Начать» and
// «Отметить выполненной» (#66). `mark=fail`: marking it done fails as on a dead connection.
const markFails = params.get('mark') === 'fail';
// `info=fail`: the first load of exercise information fails, the next ones succeed (#104).
let infoFailsLeft = params.get('info') === 'fail' ? 1 : 0;
// `info=old`: the information is that of an exercise of the old catalogue, the live record of
// «Разгибание ног сидя в тренажёре», which borrows the clip of its new card «Разгибания ног в блоке» (#189).
const oldCatalogueInfo = params.get('info') === 'old';
const OLD_LEG_EXTENSION = {
  id: '57454a7c-cb67-4531-be51-3c03d303b601', name: 'Разгибание ног сидя в тренажёре', owner_id: null, status: 'retired',
  source_sheet: 'catalog_v2', catalog_number: null, variation_axes: [], muscle_group: 'Ноги', target_muscle: 'Четырёхглавая мышца бедра',
  exercise_type: 'strength', difficulty: 2, movement_type: 'Разгибание колена', equipment: 'Тренажёр', equipment_tag: null, muscle_tags: [],
  technique: '1. Разогните колени, поднимая валик.\n2. Остановитесь в контролируемой верхней позиции.\n3. Плавно согните колени, не бросая стек.',
  description: 'Разгибание коленей против сопротивления валика для передней поверхности бедра.',
  short_description: 'Разгибание коленей против сопротивления валика для передней поверхности бедра.',
  setup_instructions: ['Совместите ось коленного сустава с осью машины и установите валик на нижнюю часть голени.'],
  execution_steps: ['Разогните колени, поднимая валик.', 'Остановитесь в контролируемой верхней позиции.', 'Плавно согните колени, не бросая стек.'],
  technique_cues: ['Удерживайте таз на сиденье и избегайте подбрасывания валика.'],
  common_mistakes: ['Помощь движением туловища и отрыв таза.'],
  safety_notes: ['Проверьте положение валика: он не должен лежать на стопе.'],
  measurement_note: 'Указанный вес и повторения; для машины фиксировать экземпляр и способ нагрузки.',
};
const LEG_EXTENSION_CARD = { id: EXERCISE_ANIMATION_BINDINGS[45].uuid, catalog_number: 45, variation_axes: [
  { label: 'Рабочие ноги', options: [{ label: 'две' }, { label: 'одна' }] },
  { label: 'Положение стоп', options: [{ label: 'носки внутрь' }, { label: 'параллельно' }, { label: 'носки наружу' }] },
] };
let stage = params.get('planned') === '1' ? 'planned' : 'active';
let markedEntry = null;
// `busy=1` with `planned=1`: another workout with sets marked ✓ is running, so «Начать» is refused until it is finished.
// `busy=empty`: it has no set marked ✓. `busy=oneoff`: an empty one-off workout. `busy=unknown`: its sets cannot be counted.
// `busy=fail`: the first attempt to finish it fails. `busy=ended`: it ends by itself right after the refusal.
const busy = params.get('busy');
const RUNNING = { scheduledWorkoutId: 'fixture-running-workout', standalone: busy === 'oneoff', recordedSets: busy === 'unknown' ? null : ['empty', 'oneoff'].includes(busy) ? 0 : 3 };
let otherRunning = stage === 'planned' && ['1', 'empty', 'oneoff', 'unknown', 'fail', 'ended'].includes(busy);
let finishFailsLeft = busy === 'fail' ? 1 : 0;
// `ahead=1` with `planned=1`: the workout is planned for tomorrow, so it opens on «Перенести на сегодня».
const ahead = params.get('ahead') === '1';
const localDay = (days = 0) => { const date = new Date(); date.setDate(date.getDate() + days); return date.toLocaleDateString('sv'); };
const pause = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

function buildSet(exerciseIndex, setIndex, empty) {
  const warmup = setIndex === 0;
  return {
    id: `set-${exerciseIndex}-${setIndex}`,
    setNumber: setIndex + 1,
    setType: warmup ? 'warmup' : 'working',
    plannedReps: warmup ? 15 : 10,
    weight: !empty && setIndex < 2 ? String(20 + setIndex * 10) : '',
    reps: !empty && setIndex < 2 ? '10' : '',
    completed: !empty && setIndex === 0,
    completedAt: null,
  };
}

// `captions=1`: one exercise for every pair of captions over the fields of a set.
const CAPTION_EXERCISES = [
  ['Жим штанги лёжа', 'Грудь', 'Штанга', 'Жим', null, null],
  ['Жим гантелей сидя', 'Плечи', 'Гантели', null, null, ['weight_reps', 'dumbbell_each', 'bilateral']],
  ['Подтягивания на перекладине', 'Спина', 'Турник', 'Тяга', null, null],
  ['Подтягивания в гравитроне', 'Спина', 'Гравитрон', 'Тяга', null, null],
  ['Планка на предплечьях', 'Пресс', 'Свой вес', null, 'forearm_plank', ['duration', 'bodyweight', 'bilateral']],
  ['Статическое удержание «стульчик»', 'Ноги', 'Свой вес', 'Удержание', 'rebuild_legs_109', null],
  ['Выпады в ходьбе', 'Ноги', 'Свой вес', 'Выпад', 'rebuild_legs_33', null],
  ['Фермерская прогулка с гантелями', 'Руки', 'Гантели', null, 'dumbbell_farmer_carry', ['carry', 'dumbbell_each', 'bilateral']],
  ['Болгарские сплит-приседания с гантелями', 'Ноги', 'Гантели', null, 'dumbbell_bulgarian_split_squat', ['weight_reps', 'dumbbell_each', 'unilateral']],
];
function buildExercise(_, index) {
  const abduction = isAbduction(index);
  if (onBase && index === 0) return {
    id: 'exercise-0', exerciseId: 'catalog-0', linkedExerciseId: 'catalog-0', canonicalKey: 'rebuild_back_17',
    name: 'Подтягивания в гравитроне прямым хватом', muscleGroup: 'Спина', prescription: '', note: '', metricContract: null,
    variationAxes: [{ label: 'Ширина хвата', options: [{ label: 'средний' }, { label: 'широкий' }, { label: 'узкий' }] }],
    plannedConfiguration: { grip_width_setting: 'широкий' },
    sets: Array.from({ length: 3 }, (__, setIndex) => ({ ...buildSet(0, setIndex + 1, true) })),
  };
  if (params.get('captions') === '1' && CAPTION_EXERCISES[index]) {
    const [name, muscleGroup, equipment, movementType, canonicalKey, contract] = CAPTION_EXERCISES[index];
    return { id: `exercise-${index}`, exerciseId: `catalog-${index}`, linkedExerciseId: `catalog-${index}`, canonicalKey, name, muscleGroup, equipment, movementType, prescription: '', note: '',
      metricContract: contract ? { measurement_type: contract[0], load_mode: contract[1] } : null,
      sets: [1, 2].map((setIndex) => buildSet(index, setIndex, true)) };
  }
  const contract = withContract && (index === 1 || abduction);
  return {
    id: `exercise-${index}`,
    exerciseId: `catalog-${index}`,
    linkedExerciseId: `catalog-${index}`,
    canonicalKey: abduction ? 'seated_hip_abduction' : contract && onMachine ? (onCable ? 'lat_pulldown' : 'seated_leg_extension') : null,
    name: abduction ? 'Отведение ног сидя в тренажёре' : contract ? (bodyweightContract ? 'Подтягивания прямым хватом' : onMachine ? (onCable ? 'Тяга верхнего блока к груди' : 'Разгибание ног сидя в тренажёре') : 'Жим гантелей сидя') : `Тестовое упражнение с длинным названием ${index + 1}`,
    muscleGroup: abduction ? 'Ягодицы' : contract ? (bodyweightContract ? 'Спина' : onMachine ? (onCable ? 'Спина' : 'Ноги') : 'Плечи') : index % 2 ? 'Спина' : 'Грудь',
    prescription: '',
    note: '',
    metricContract: contract ? (bodyweightContract
      ? { measurement_type: 'bodyweight_reps', load_mode: 'bodyweight' }
      : { measurement_type: 'weight_reps', load_mode: onMachine ? 'stack' : 'dumbbell_each' }) : null,
    // Issue #168, `&superset=1`: the second and third exercises are one superset, without warm-ups.
    ...(supersetStand && (index === 1 || index === 2) ? { supersetGroup: 'fixture-superset', supersetRestSeconds: 90, plannedConfiguration: index === 1 ? { bench_angle_setting: '60°' } : null } : {}),
    sets: Array.from({ length: setCount }, (__, setIndex) => buildSet(index, setIndex, contract)).filter((set) => !(supersetStand && (index === 1 || index === 2)) || set.setType !== 'warmup'),
  };
}

// The session clock outlives a reload, like the server's: edit this record to imitate another device.
const CLOCK_KEY = 'workout-fixture-clock';
function readClock() {
  const stored = JSON.parse(sessionStorage.getItem(CLOCK_KEY) || 'null');
  if (stored) return stored;
  const clock = { startedAt: new Date().toISOString(), activeDurationSeconds: 0, pausedAt: null };
  sessionStorage.setItem(CLOCK_KEY, JSON.stringify(clock));
  return clock;
}
function writeClock(patch) { sessionStorage.setItem(CLOCK_KEY, JSON.stringify({ ...readClock(), ...patch })); }
const segmentSeconds = (clock) => Math.max(0, Math.floor((Date.now() - new Date(clock.startedAt).getTime()) / 1000));

const workout = { id: 'fixture-workout', name: 'Проверка прокрутки', standalone, programWorkoutId: standalone ? null : 'fixture-template', scheduledDate: localDay(ahead ? 1 : 0), exercises: Array.from({ length: exerciseCount }, buildExercise) };
function buildEntry() {
  const { startedAt, activeDurationSeconds } = readClock();
  return { mode: 'active', session: { id: 'fixture-session', status: 'active', activeDurationSeconds, startedAt }, workout: structuredClone(workout) };
}

function buildPlannedEntry() {
  const plan = structuredClone(workout);
  plan.status = 'scheduled';
  plan.exercises = plan.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((set) => set.setType === 'working').map((set, index) => ({ id: set.id, setNumber: index + 1, plannedReps: set.plannedReps })),
  }));
  return { mode: 'planned', workout: plan };
}
// Like mark_scheduled_workout_completed: a completed session without time, every set done.
function buildMarkedEntry(date) {
  const now = new Date().toISOString();
  const done = structuredClone(workout);
  done.completedDate = date;
  done.exercises.forEach((exercise) => exercise.sets.forEach((set) => Object.assign(set, { reps: String(set.plannedReps), completed: true, completedAt: now })));
  return { mode: 'completed', session: { id: 'fixture-session', status: 'completed', startedAt: now, endedAt: now, activeDurationSeconds: 0, autoCompleted: false }, workout: done };
}
function currentEntry() {
  if (stage === 'planned') return buildPlannedEntry();
  return stage === 'marked' || stage === 'completed' ? structuredClone(markedEntry) : buildEntry();
}

export async function rescheduleScheduledWorkoutScoped(_, newDate) { await pause(300); workout.scheduledDate = newDate; }
export async function getWorkoutEntry(scheduledWorkoutId) {
  await pause();
  // «Перейти к текущей тренировке» opens the other workout of `busy=1`.
  if (scheduledWorkoutId === RUNNING.scheduledWorkoutId) {
    const entry = buildEntry();
    stage = 'active';
    return { ...entry, workout: { ...entry.workout, id: scheduledWorkoutId, name: 'Другая тренировка' } };
  }
  return currentEntry();
}
export async function loadWorkoutSession() { await pause(); return currentEntry(); }
export async function markScheduledWorkoutCompleted(scheduledWorkoutId, date) {
  await pause(400);
  if (markFails) throw new Error('Не удалось отметить тренировку выполненной. Нет связи с сервером. Проверьте интернет и повторите.');
  (window.__markedCompleted ??= []).push({ scheduledWorkoutId, date });
  markedEntry = buildMarkedEntry(date);
  stage = 'marked';
  return structuredClone(markedEntry);
}
export async function getWorkoutSessionState() {
  const clock = readClock();
  return { status: 'active', paused: Boolean(clock.pausedAt), startedAt: clock.startedAt, activeDurationSeconds: clock.activeDurationSeconds };
}
export async function findActiveSession() {
  await pause();
  if (busy === 'ended') otherRunning = false;
  return otherRunning ? { ...RUNNING } : null;
}
export async function finishOrReturnToPlan(scheduledWorkoutId) {
  await pause(400);
  if (finishFailsLeft > 0) { finishFailsLeft -= 1; throw new Error('Не удалось завершить тренировку.'); }
  const returned = RUNNING.recordedSets === 0 && !RUNNING.standalone;
  (window.__otherFinished ??= []).push({ scheduledWorkoutId, returned });
  otherRunning = false;
  return returned;
}
export async function startWorkout() {
  if (otherRunning) { await pause(); throw Object.assign(new Error('У вас уже есть другая активная тренировка. Сначала завершите её.'), { code: 'another-active' }); }
  if (stage === 'planned') { await pause(400); sessionStorage.removeItem(CLOCK_KEY); stage = 'active'; }
  return buildEntry();
}
// The library of the workout stand: enough exercises to tick the members of a superset (#248).
const LIBRARY = [
  { id: 'fixture-exercise', name: 'Тестовый жим', muscle_group: 'Грудь', equipment: 'Гантели' },
  { id: 'fixture-row', name: 'Тяга гантели в наклоне', muscle_group: 'Спина', equipment: 'Гантели' },
  { id: 'fixture-pushup', name: 'Отжимания от пола', muscle_group: 'Грудь', equipment: 'Свой вес' },
  { id: 'fixture-pullup', name: 'Подтягивания широким хватом', muscle_group: 'Спина', equipment: 'Свой вес' },
  { id: 'fixture-squat', name: 'Приседания со штангой', muscle_group: 'Ноги', equipment: 'Штанга' },
];
export async function listExerciseLibrary() { return { all: LIBRARY, recent: [], mine: [] }; }
// The search of this stand looks at the names (#361), so a typed name narrows the lists as in the app.
export const filterExerciseList = (items, { query = '' } = {}) => {
  const typed = query.trim().toLocaleLowerCase('ru');
  return typed ? items.filter((item) => item.name.toLocaleLowerCase('ru').includes(typed)) : items;
};
function addedExercise(exerciseId, scope, setCount, superset = {}) {
  const source = LIBRARY.find((exercise) => exercise.id === exerciseId) ?? LIBRARY[0];
  const id = `exercise-added-${workout.exercises.length}`;
  return { id, exerciseId, linkedExerciseId: exerciseId, name: source.name, muscleGroup: source.muscle_group, prescription: '', note: '', metricContract: null, addedInWorkout: scope !== 'program', ...superset,
    sets: Array.from({ length: setCount }, (_, index) => ({ id: `${id}-set-${index + 1}`, setNumber: index + 1, setType: 'working', plannedReps: null, weight: '', reps: '', completed: false, completedAt: null })) };
}
// Like add_session_exercise: the picked exercise goes to the end of this workout with one empty set;
// scope 'program' links it to the program.
export async function addSessionExercise(_, exerciseId, scope = 'session') {
  await pause(300);
  (window.__exerciseAdds ??= []).push({ exerciseId, scope });
  if (addFails) throw new Error('Не удалось добавить упражнение.');
  const added = addedExercise(exerciseId, scope, 1);
  workout.exercises.push(added);
  return added.id;
}
// Like add_session_superset (#248): the ticked exercises go to the end of this workout as one
// superset, each with a set for every round.
export async function addSessionSuperset(_, exerciseIds, { rounds, restSeconds, scope = 'session' } = {}) {
  await pause(300);
  (window.__supersetAdds ??= []).push({ exerciseIds, rounds, restSeconds, scope });
  if (addFails) throw new Error('Не удалось добавить суперсет.');
  const supersetGroup = `superset-added-${workout.exercises.length}`;
  return exerciseIds.map((exerciseId) => {
    const added = addedExercise(exerciseId, scope, rounds, { supersetGroup, supersetRestSeconds: restSeconds });
    workout.exercises.push(added);
    return added.id;
  });
}
// Issue #349: a result corrected in «История» is kept until the reload, as the server would keep it: the
// table and the grey values of the cards show it. `historysave=fail`: the write is refused.
const historyEdits = new Map();
const withHistoryEdit = (set) => (historyEdits.has(set.id) ? { ...set, ...historyEdits.get(set.id) } : set);
export async function updatePerformedSet(id, values) {
  await pause();
  if (saveFails && !window.__saveOnline) throw new Error(`Не удалось сохранить подход. Нет связи с сервером. Проверьте интернет и повторите.`);
  (window.__setSaves ??= []).push(values);
  if (String(id).startsWith('previous-')) {
    if (params.get('historysave') === 'fail') throw new Error('Не удалось сохранить подход. Проверьте интернет и повторите.');
    historyEdits.set(id, { weight: values.weight, reps: values.reps });
  }
  if (stage === 'completed' || stage === 'marked') {
    for (const exercise of markedEntry.workout.exercises) {
      const set = exercise.sets.find(item => item.id === id);
      if (set) Object.assign(set, values);
    }
  }
  return values;
}
export async function addPerformedSet(_, setNumber, setType = 'working') {
  await pause();
  return { id: `set-new-${crypto.randomUUID()}`, setNumber, setType, plannedReps: null, weight: '', reps: '', completed: false, completedAt: null };
}
export async function reorderPerformedSets(_, orderedSetIds) {
  await pause(300);
  (window.__setOrderSaves ??= []).push(orderedSetIds);
  if (orderFails) throw new Error('Не удалось сохранить порядок подходов.');
}
export async function deletePerformedSet() { await pause(); }
export async function deleteSessionExercise() { await pause(); }
export async function updateExerciseNote() { await pause(); }
// Issue #173: the settings chosen under «как выполняю», as they would be written to the workout's
// exercise row. `settings=fail`: the write fails as on a dead connection.
export async function updateExerciseConfiguration(sessionExerciseId, configuration) {
  await pause();
  if (params.get('settings') === 'fail') throw new Error('Не удалось сохранить настройки выполнения.');
  (window.__configurationSaves ??= []).push({ sessionExerciseId, configuration });
}
// With `previous=1` «История» has the workout the grey values come from, done a week ago (#123), and
// the workouts before it (#160): eleven by default, a week apart and each a little lighter, every
// third one a set shorter, the oldest from last year. `earlier=N` sets their number (`earlier=0`
// leaves one row), `historysets=N` the number of working sets in each (three by default).
const earlierCount = params.has('earlier') ? Math.max(0, Number(params.get('earlier')) || 0) : 11;
const historySets = Math.max(1, Number(params.get('historysets')) || 3);
export async function getExerciseHistorySummary(exerciseKey, _, exercise) {
  await pause();
  if (!withPrevious) return { best: null, bests: [], workouts: [] };
  const lastTime = previousSetsOf(Number(String(exerciseKey).replace('catalog-', '')));
  // Longer workouts repeat the last working set a little lighter each time.
  const sets = Array.from({ length: historySets + 1 }, (_, index) => {
    const source = lastTime[Math.min(index, lastTime.length - 1)];
    const extra = Math.max(0, index - lastTime.length + 1);
    return withHistoryEdit(extra === 0 ? source : { ...source, id: `${source.id}-more-${extra}`, setNumber: index + 1, reps: source.reps === '' ? '' : String(Math.max(1, Number(source.reps) - extra)) });
  });
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const date = daysAgo(7);
  const score = (set) => Number(set.weight) * (1 + Number(set.reps) / 30);
  const top = sets.filter((set) => set.setType === 'working').sort((a, b) => score(b) - score(a))[0];
  const lighter = (weight, step) => Math.max(Number(weight) > 0 ? 2.5 : 0, Number(weight) - 2.5 * Math.ceil((step + 1) / 2));
  const earlier = Array.from({ length: earlierCount }, (_, step) => ({
    id: `earlier-${step}`,
    date: daysAgo(step === earlierCount - 1 && step > 0 ? 400 : 14 + step * 7),
    sets: sets.slice(0, step % 3 === 2 ? sets.length - 1 : sets.length).map((set) => ({
      ...set,
      id: `${set.id}-earlier-${step}`,
      weight: set.weight === '' ? '' : String(lighter(set.weight, step)),
    })),
  }));
  // Past notes stand in the table: last time's, one of three weeks ago and one of the oldest workout.
  const notes = pastNotesOf(Number(String(exerciseKey).replace('catalog-', ''))).map((item) => item.note);
  const workouts = [{ id: 'previous', date, sets }, ...earlier];
  [0, 2, workouts.length - 1].forEach((place, index) => { if (notes[index] && workouts[place]) workouts[place] = { ...workouts[place], note: notes[index] }; });
  const result = top && readSet(top, exercise);
  for (const past of workouts) past.sets = past.sets.map(withHistoryEdit).map((set) => ({ ...set, result: readSet(set, exercise) }));
  const best = top ? { kind: resultKind(result), set: top, result, date } : null;
  return { best, bests: best ? [best] : [], workouts };
}
// Last time: a warm-up and three working sets of every exercise, so the 4th working set and later get no hint.
function previousSetsOf(index) {
  const usual = [[20, 15], [40, 10], [45, 8], [45, 6]];
  const old = bodyweightContract ? [['', 12], ['', 8], ['', 5], [5, 4]] : [[8, 15], [22.5, 10], [22.5, 9], [20, 8]];
  return (withContract && (index === 1 || isAbduction(index)) ? old : usual).map(([weight, reps], setIndex) => ({
    id: `previous-${index}-${setIndex}`, setNumber: setIndex + 1, setType: setIndex === 0 ? 'warmup' : 'working', plannedReps: null,
    weight: String(weight), reps: String(reps), completed: true, completedAt: null,
  })).map(withHistoryEdit);
}
// Issue #173: with `lastsettings=1` every exercise was done with a narrow reverse grip last time.
// Issue #290: last time is the same workout of the same program. A one-off workout (`standalone=1`)
// has no program, so it takes the machine from these cards and leaves the grip.
const lastCard = (configuration) => ({ configuration, plan: null, sameProgram: !standalone, sameWorkout: !standalone });
export async function getPreviousWorkout(exerciseKeys) {
  const cards = new Map(params.get('lastsettings') === '1' ? (exerciseKeys ?? []).map((key) => [String(key), [lastCard({ grip_width_setting: 'узкий', grip_type_setting: 'обратный' })]]) : []);
  if (onBase && params.get('lastmachine') === '1') cards.set('catalog-0', [...(cards.get('catalog-0') ?? []), lastCard({ equipment_instance_id: 'machine-gravitron' })]);
  // The machine of last time and how the exercise was done on it are on its card. The abduction, done on a
  // machine of another exercise, names that one.
  if (withPrevious && onMachine && machinesParam === '2') {
    const settings = onCable ? { grip_width_setting: 'широкий', grip_type_setting: 'прямой' } : { toes_direction_setting: 'параллельно', toes_pitch_setting: 'на себя' };
    for (const key of ['catalog-1', ...(withAbduction ? ['catalog-2'] : [])]) cards.set(key, [...(cards.get(key) ?? []), lastCard({ ...settings, equipment_instance_id: 'machine-1' })]);
  }
  return { sets: await getPreviousWorkoutSets(exerciseKeys), cards, plans: new Map() };
}
export async function getPreviousWorkoutSets(exerciseKeys) {
  await pause(400);
  if (!withPrevious) return new Map();
  return new Map(exerciseKeys.map((key) => [key, previousSetsOf(Number(String(key).replace('catalog-', '')))]));
}
// Past notes (#124), with `previous=1`: the first exercise has a short one from last week and two
// older ones, the second a long one, the others none. `notes=fail`: the notes do not load, with the
// workout or on a tap on the button, until `window.__notesOnline = true` is set in the console.
const notesFail = params.get('notes') === 'fail';
function pastNotesOf(index) {
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
  if (index === 0) return [
    { id: 'note-0-a', date: daysAgo(7), note: 'Сиденье 4, валик 2. В следующий раз +2,5 кг' },
    { id: 'note-0-b', date: daysAgo(21), note: 'Тянуло левое колено, снизила вес' },
    { id: 'note-0-c', date: daysAgo(400), note: 'Сиденье 4, валик 2' },
  ];
  if (index === 1) return [
    { id: 'note-1-a', date: daysAgo(14), note: 'Хват чуть шире плеч, локти вести вниз и назад.\nПоследние два повтора с помощью, держать корпус ровно и не раскачиваться. На следующей тренировке попробовать лямки и добавить один подход, если останутся силы после разминки.' },
  ];
  return [];
}
export async function getPastExerciseNotes(exerciseKeys) {
  await pause(400);
  if (notesFail && !window.__notesOnline) throw new Error('Не удалось загрузить прошлые заметки.');
  if (!withPrevious) return new Map();
  return new Map(exerciseKeys.map((key) => [key, pastNotesOf(Number(String(key).replace('catalog-', '')))]).filter(([, notes]) => notes.length));
}
// «Заменить упражнение» (#202, #279): the card takes the picked exercise of the stand's library and
// remembers the one it stood for, so the sheet offers «Вернуть» the next time it is opened: one step back at a time.
// What was sent is kept in `window.__replacements` as `{ sessionExerciseId, exerciseId }`, a return with `exerciseId: null`.
const replacedSteps = new Map();
export async function replaceSessionExercise(sessionExerciseId, exerciseId) {
  await pause();
  const row = workout.exercises.find((exercise) => exercise.id === sessionExerciseId);
  const next = LIBRARY.find((exercise) => exercise.id === exerciseId);
  if (!row || !next) return;
  const steps = replacedSteps.get(row.id) ?? [];
  steps.push(structuredClone(row));
  replacedSteps.set(row.id, steps);
  const previous = steps.at(-1);
  Object.assign(row, { exerciseId, linkedExerciseId: exerciseId, name: next.name, muscleGroup: next.muscle_group, equipment: next.equipment,
    canonicalKey: null, metricContract: null, note: '', replacedFrom: { exerciseId: previous.exerciseId, name: previous.name } });
  (window.__replacements ??= []).push({ sessionExerciseId, exerciseId });
}
// One step back, as in the app: the exercise that stood there just before, and «Вернуть» stays while there is an earlier one.
export async function restoreSessionExercise(sessionExerciseId) {
  await pause();
  const row = workout.exercises.find((exercise) => exercise.id === sessionExerciseId);
  const previous = replacedSteps.get(sessionExerciseId)?.pop();
  if (!row || !previous) return;
  // The sets stay as they are now: only the exercise comes back.
  Object.assign(row, { ...previous, sets: row.sets });
  (window.__replacements ??= []).push({ sessionExerciseId, exerciseId: null });
}
// «Снаряд» (#178) is asked for the cards of the real base only: no exercise of the stand has another implement.
export async function changeSessionExerciseImplement() { throw new Error('Не используется на этом стенде'); }
// `performed=fixture-pushup` (ids through a comma): the exercises done before, which stand higher among the stand-ins.
export async function listPerformedExerciseIds() { await pause(); return (params.get('performed') ?? '').split(',').filter(Boolean); }
function buildCompletedEntry() {
  const clock = readClock();
  const completed = buildEntry();
  sessionStorage.removeItem(CLOCK_KEY);
  return { ...completed, mode: 'completed', session: { ...completed.session, status: 'completed', endedAt: new Date().toISOString(), activeDurationSeconds: clock.activeDurationSeconds + (clock.pausedAt ? 0 : segmentSeconds(clock)), autoCompleted: false }, workout: { ...completed.workout, completedDate: workout.scheduledDate } };
}
export async function completeWorkout() { await pause(); markedEntry = buildCompletedEntry(); stage = 'completed'; return structuredClone(markedEntry); }
export async function finishActiveWorkout() { return completeWorkout(); }
export async function changeCompletedWorkoutDate() { throw new Error('Не используется на этом стенде'); }

export async function getExerciseDetails(id) {
  await pause();
  if (infoFailsLeft > 0) { infoFailsLeft -= 1; throw new Error('Не удалось загрузить информацию об упражнении.'); }
  if (oldCatalogueInfo) {
    const successor = retiredExerciseSuccessor(OLD_LEG_EXTENSION);
    return { ...OLD_LEG_EXTENSION, resolvedVideoUrl: null, resolvedPhotoUrls: [], resolvedPhotoUrl: null,
      animationSource: successor && { ...LEG_EXTENSION_CARD, selection: successorSelection(LEG_EXTENSION_CARD, successor.options) } };
  }
  return {
    id,
    name: 'Тестовое упражнение',
    muscle_group: 'Грудь',
    target_muscle: 'Большая грудная',
    synergists: 'Трицепс, передняя дельта',
    exercise_type: 'Базовое',
    difficulty: 2,
    technique: 'Длинное описание техники. '.repeat(40),
    description: 'Длинные подсказки к выполнению. '.repeat(40),
    resolvedVideoUrl: '',
  };
}
export async function reorderSessionExercises() { await pause(); }

// Machines (#149). They live until the reload; every save is pushed to `window.__machineSaves`,
// every removal to `window.__machineRemovals`.
const SETTING_KEYS = ['seat_setting', 'back_setting', 'foot_support_setting', 'handle_setting', 'handle_position_setting'];
// Issue #184: `custom` holds the characteristics the person added, as the real service returns them.
export const emptyMachineSettings = () => ({ ...Object.fromEntries(SETTING_KEYS.map((key) => [key, null])), custom: [] });
const MACHINE_PROFILES = [{ id: 'profile-stack', name_ru: 'Блочный тренажёр со стеком' }, { id: 'profile-lever', name_ru: 'Рычажный тренажёр с дисками' }];
const machineStore = machinesParam === '2' ? [
  { id: 'machine-1', custom_name: 'Hammer в Меркурии', machine_profile_id: 'profile-stack', exercise_id: 'catalog-1', settings: { ...emptyMachineSettings(), seat_setting: '4', back_setting: '2', foot_support_setting: '3' } },
  { id: 'machine-2', custom_name: 'Рычажный у окна, красный, с длинным названием', machine_profile_id: 'profile-lever', exercise_id: 'catalog-1', settings: emptyMachineSettings() },
  ...(onBase ? [{ id: 'machine-gravitron', custom_name: 'Гравитрон у окна', machine_profile_id: 'profile-assisted', exercise_id: 'catalog-0', settings: emptyMachineSettings() }] : []),
] : [];
let machineSettingsFailLeft = params.get('machine') === 'half' ? 1 : 0;
export async function loadExerciseEquipment(exerciseIds) {
  await pause(300);
  if (machinesParam === 'fail' && !window.__machinesOnline) { throw new Error('Не удалось загрузить тренажёры. Проверьте интернет и повторите.'); }
  if (!onMachine && !onBase) return {};
  // Issue #183: an exercise lists only the machines created in it.
  const machineExercises = [...(onBase ? ['catalog-0'] : []), ...(onMachine ? ['catalog-1'] : []), ...(withAbduction ? ['catalog-2'] : [])];
  return Object.fromEntries(exerciseIds.filter((id) => machineExercises.includes(id)).map((id) => [id, { profiles: onBase && id === 'catalog-0' ? [{ id: 'profile-assisted', name_ru: 'Тренажёр с противовесом' }] : MACHINE_PROFILES, instances: machineStore.filter((machine) => machine.exercise_id === id).map((machine) => ({ ...machine })) }]));
}
export async function archiveEquipmentInstance(id) {
  await pause(300);
  if (params.get('machine') === 'fail') throw new Error('Не удалось удалить тренажёр. Проверьте интернет и повторите.');
  const index = machineStore.findIndex((item) => item.id === id);
  if (index >= 0) machineStore.splice(index, 1);
  (window.__machineRemovals ??= []).push(id);
}
export async function saveEquipmentInstance({ id = null, exerciseId, profileId, name, settings = {} }) {
  await pause(300);
  if (params.get('machine') === 'fail') throw new Error('Не удалось сохранить тренажёр. Проверьте интернет и повторите.');
  const fields = { custom_name: name.trim() };
  let machine = machineStore.find((item) => item.id === id);
  if (machine) Object.assign(machine, fields);
  else { machine = { id: `machine-${crypto.randomUUID()}`, machine_profile_id: profileId, exercise_id: exerciseId, settings: emptyMachineSettings(), ...fields }; machineStore.push(machine); }
  if (machineSettingsFailLeft > 0) {
    machineSettingsFailLeft -= 1;
    const failure = new Error('Тренажёр сохранён, но его характеристики записать не удалось. Нажмите «Сохранить» ещё раз.');
    failure.instance = { id: machine.id, custom_name: machine.custom_name, machine_profile_id: machine.machine_profile_id, exercise_id: machine.exercise_id };
    throw failure;
  }
  machine.settings = { ...Object.fromEntries(SETTING_KEYS.map((key) => [key, String(settings[key] ?? '').trim() || null])),
    custom: (settings.custom ?? []).map((row) => ({ label: String(row.label ?? '').trim(), value: String(row.value ?? '').trim() })).filter((row) => row.label) };
  (window.__machineSaves ??= []).push({ id, ...machine });
  return { ...machine };
}
export async function updateCustomExercise() { throw new Error('Не используется на этом стенде'); }

const tableResults = {
  scheduled_workouts: () => ({ id: 'fixture-workout', scheduled_date: workout.scheduledDate, status: stage === 'planned' ? 'scheduled' : 'in_progress', sequence_number: 1, user_program_id: standalone ? null : 'fixture-program' }),
  workout_sessions: () => stage === 'planned' ? [] : [{ id: 'fixture-session', status: 'active', paused_at: readClock().pausedAt }],
};

function queryBuilder(table) {
  const result = { data: tableResults[table]?.() ?? [], error: null };
  const builder = {
    select: () => builder,
    eq: () => builder,
    gt: () => builder,
    limit: () => builder,
    single: () => builder,
    then: (resolve, reject) => pause().then(() => result).then(resolve, reject),
  };
  return builder;
}

export const isSupabaseConfigured = true;
export const supabase = {
  from: queryBuilder,
  rpc: async (name) => {
    const clock = readClock();
    if (name === 'pause_workout' && !clock.pausedAt) writeClock({ activeDurationSeconds: clock.activeDurationSeconds + segmentSeconds(clock), pausedAt: new Date().toISOString() });
    if (name === 'resume_workout') writeClock({ startedAt: new Date().toISOString(), pausedAt: null });
    return { data: null, error: null };
  },
  auth: { getUser: async () => ({ data: { user: { id: 'fixture-user' } }, error: null }) },
};

export async function addCompletedWorkoutExercises(_, additions) {
  await pause();
  for (const item of additions) {
    const source = LIBRARY.find(exercise => exercise.id === item.exercise_id);
    const exercise = { id: item.id, exerciseId: source.id, linkedExerciseId: source.id, name: source.name,
      supersetGroup: item.superset_group, supersetRestSeconds: item.superset_rest_seconds, sets: item.sets.map((set, index) => ({
        id: set.id, setNumber: index + 1, setType: 'working', weight: set.weight ?? '', reps: set.reps ?? '', completed: set.completed,
      })) };
    markedEntry.workout.exercises.push(exercise);
  }
  return 'fixture-session';
}
export async function resumeCompletedWorkout() {
  await pause();
  workout.exercises = structuredClone(markedEntry.workout.exercises);
  writeClock({ startedAt: new Date().toISOString(), activeDurationSeconds: markedEntry.session.activeDurationSeconds, pausedAt: null });
  stage = 'active';
  return 'fixture-session';
}
