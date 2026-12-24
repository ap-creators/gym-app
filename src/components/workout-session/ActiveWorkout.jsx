// The running workout. The order of the imports is the order of the styles in the build: later sheets
// refine earlier ones, so a part that brings its own sheet is imported at that sheet's place.
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ResultSetV2, { ResultSetV2Head } from '../ResultSetV2.jsx';
import ExerciseConfigurationEditor, { ExecutionSettingsRow, MachineRow } from '../ExerciseConfigurationEditor.jsx';
import { WorkoutExerciseAdder } from '../WorkoutExerciseAdder.jsx';
import { WORKOUT_CARD_LINES } from '../../lib/workoutCardLines.js';
import { configurationKey, MACHINE_CHOICE_KEY, machineCharacteristics, parseConfigurationKey } from '../../lib/exerciseConfiguration.js';
import { rememberedExecution, startingSettings } from '../../lib/executionMemory.js';
import { loadExerciseEquipment } from '../../lib/exerciseEquipment.js';
import { rebuiltExerciseMachines } from '../../lib/rebuiltExerciseMachines.js';
import { settingFieldsFor, catalogVariationAxesOf, catalogSettingValues } from '../../lib/executionSettingFields.js';
import { flushPendingSetEdits } from '../../lib/resultDraftGuard.js';
import { amountCaption, weightCaption } from '../../lib/setCaptions.js';
import { failedSetsError, failedSetsMessage, refusedSetRows, withSaveFailure, withoutSaveFailure } from '../../lib/setSaveFailures.js';
import { pastUnitPeriodsAfterSwitch, pastWeightUnit } from '../../lib/weightUnits.js';
import {
  addPerformedSet,
  deletePerformedSet,
  deleteSessionExercise,
  getExerciseHistorySummary,
  getPastExerciseNotes,
  getPreviousWorkout,
  getWorkoutSessionState,
  loadWorkoutSession,
  reorderPerformedSets,
  updateExerciseConfiguration,
  updateExerciseNote,
  updatePerformedSet,
} from '../../lib/workoutSessions.js';
import { getExerciseDetails, reorderSessionExercises } from '../../lib/workoutSessionExperience.js';
import { applySetOrder, isWarmupSet, labelSets, moveSet, orderSets, renumberSets, sameSetOrder } from '../../lib/setOrder.js';
import { closesSupersetRound, groupSessionExercises, nextSupersetSet, supersetMemberLabel, supersetOf, supersetRestOf, supersetRoundCount, warmupSets, workingSets } from '../../lib/workoutSupersets.js';
import { formatRounds, formatSupersetRest } from '../../lib/programSupersets.js';
import { matchPreviousSets } from '../../lib/previousWorkoutHints.js';
import { clearRestTimer, createRestTimer, extendRestTimer, readRestAutostart, readRestTimer, shortenRestTimer, startRestOfSet, writeRestAutostart, writeRestTimer } from '../../lib/workoutTimers.js';
import { primeRestSound, syncRestSoundToPage } from '../../lib/restTimerSounds.js';
import '../../workout-session.css';
import '../../workout-session-active-v2.css';
import '../../workout-session-active-v3.css';
import '../../workout-exercise-card.css';
import '../../workout-set-order.css';
import '../../workout-previous-hints.css';
import { WeightUnitQuestion } from './WeightUnitQuestion.jsx';
import '../../workout-past-notes.css';
import { HistoryModal } from './HistoryModal.jsx';
import '../../workout-unsaved-set.css';
import '../../workout-set-save-error.css';
import '../../workout-set-unfilled.css';
import '../../workout-execution-settings.css';
import '../../workout-superset.css';
import { ExerciseInfoScreen } from './ExerciseInfoScreen.jsx';
import { ExerciseActionsPopup } from './ExerciseActionsPopup.jsx';
import { LegacySetRow } from './LegacySetRow.jsx';
import { ReorderExerciseScreen } from './ReorderExerciseScreen.jsx';
import { RestTimerDock } from './RestTimerDock.jsx';
import { WorkoutElapsedTime } from './WorkoutElapsedTime.jsx';
import { HistoryIcon, InfoIcon, MoreIcon } from './WorkoutIcons.jsx';
import { REST_PRESETS } from './shared.js';

const WEIGHT_UNIT_STORAGE_KEY = 'gym-exercise-weight-units-v2';
// Issue #123: per exercise, the units its past workouts stay in (see pastWeightUnit in weightUnits.js).
const PAST_WEIGHT_UNIT_STORAGE_KEY = 'gym-exercise-past-weight-units-v1';
const REST_SECONDS_STORAGE_KEY = 'gym-exercise-rest-seconds-v1';
const EXECUTION_SETTINGS_STORAGE_PREFIX = 'gym-exercise-execution-settings-v1:';
const RESULTS_V2 = import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true';
// One object for «nothing set», so the settings block does not see a new value on every render.
const STANDARD_EXECUTION = { configuration: parseConfigurationKey('standard'), equipmentInstanceId: null };
const NO_PREVIOUS_CARDS = { cards: new Map(), plans: new Map() };
const DEFAULT_REST_SECONDS = 90;

function readStoredObject(key) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}
function exerciseStorageKey(exercise) { return String(exercise.id); }
// The exercise itself, whichever workout its card is in (the key «История» and last time's values go by).
function exerciseUnitKey(exercise) { return String(exercise.exerciseId ?? exercise.id); }
// Both kinds of set rows share one order: warm-ups on top, then working sets (src/lib/setOrder.js).
function buildDisplaySets(sets, draggedOrder) {
  return labelSets(draggedOrder ? applySetOrder(sets, draggedOrder) : orderSets(sets));
}
// Holding the set number this long picks the row up; a swipe that starts on the number moves nothing.
const SET_HOLD_MS = 250;
const SET_HOLD_SLOP_PX = 8;

export function ActiveWorkout({ entry, onEntryChange, onFinish, onPauseRequest, onSessionPaused, onRequestReplacement, finishing, pausing, error, cardLines = WORKOUT_CARD_LINES }) {
  const { workout, session } = entry;
  const [savingSetId, setSavingSetId] = useState(null);
  const [localError, setLocalError] = useState('');
  // Issue #179: weight × reps sets whose save failed, by set id. Their rows are marked until they are saved.
  const [saveFailures, setSaveFailures] = useState({});
  const [history, setHistory] = useState(null);
  const [historyLoadingId, setHistoryLoadingId] = useState(null);
  const [actionTarget, setActionTarget] = useState(null);
  const [reorderState, setReorderState] = useState(null);
  const [reorderSaving, setReorderSaving] = useState(false);
  const [exerciseInfo, setExerciseInfo] = useState(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [weightUnits, setWeightUnits] = useState(() => readStoredObject(WEIGHT_UNIT_STORAGE_KEY));
  const [pastWeightUnits, setPastWeightUnits] = useState(() => readStoredObject(PAST_WEIGHT_UNIT_STORAGE_KEY));
  const [unitQuestion, setUnitQuestion] = useState(null);
  const [restSettings, setRestSettings] = useState(() => readStoredObject(REST_SECONDS_STORAGE_KEY));
  const executionSettingsStorageKey = `${EXECUTION_SETTINGS_STORAGE_PREFIX}${session.id}`;
  const [executionSettings, setExecutionSettings] = useState(() => {
    const stored = readStoredObject(executionSettingsStorageKey);
    // Only what this workout already knows: a choice made in it, or its recorded sets. An exercise with
    // neither takes the machine and settings of its last workout (`inheritedExecution` below).
    return Object.fromEntries(workout.exercises.map((exercise) => {
      const saved = exercise.sets.find((set) => set.resultV2)?.resultV2;
      const persisted = stored[exercise.id];
      return [exercise.id, persisted || (saved ? { configuration: parseConfigurationKey(saved.configuration_key || 'standard'), equipmentInstanceId: saved.equipment_instance_id || null } : null)];
    }).filter(([, settings]) => settings));
  });
  // The only rest timer there is: every start replaces it, and it outlives a remount or reload of this screen.
  const [restTimer, setRestTimer] = useState(() => readRestTimer(session.id, Date.now()));
  const [restAutostart, setRestAutostart] = useState(readRestAutostart);
  // Issue #100: last time's sets of each exercise, shown in grey in the empty cells. Optional:
  // without a connection the cells simply stay empty. Reloaded when an exercise is added or replaced.
  const [previousSets, setPreviousSets] = useState(() => new Map());
  // Issue #173: the cards of each exercise in the earlier workouts (machine, grip, stance, bench), from the same load.
  // Issue #290: and, in a workout of a program, what the program planned for every card of this one.
  const [previousCards, setPreviousCards] = useState(NO_PREVIOUS_CARDS);
  const previousKeys = JSON.stringify([...new Set(workout.exercises.map((exercise) => exercise.exerciseId).filter(Boolean).map(String))].sort());
  // Issue #290: a one-off workout remembers the machine only, so it does not ask about a program.
  const programScheduledWorkoutId = workout.standalone ? null : session.scheduledWorkoutId;
  useEffect(() => {
    let active = true;
    getPreviousWorkout(JSON.parse(previousKeys), session.id, programScheduledWorkoutId).then((found) => { if (active) { setPreviousSets(found.sets); setPreviousCards({ cards: found.cards, plans: found.plans }); } }).catch(() => {});
    return () => { active = false; };
  }, [previousKeys, session.id, programScheduledWorkoutId]);
  // Issue #149: the next workout opens an exercise on the machine of its last one.
  // Issue #290: a workout of a program also opens it with the settings of the earlier workouts of that
  // program; a one-off workout takes the machine and nothing else (`rememberedExecution`).
  const inheritedExecution = useMemo(() => new Map(workout.exercises.map((exercise) => {
    const key = String(exercise.exerciseId);
    const kept = rememberedExecution(previousCards.cards.get(key), { standalone: workout.standalone });
    // Issue #222: sets borrowed from the old card of the exercise name its machine and settings, not this card's.
    const lastSet = previousSets.get(key)?.find((set) => set.resultV2 && !set.fromPredecessor);
    // A results v2 set names its machine; weight × reps sets cannot, so their card does (#233).
    const equipmentInstanceId = lastSet ? lastSet.resultV2.equipment_instance_id || null : kept.equipmentInstanceId ?? null;
    // Results v2 sets also tell the settings of a workout done before the cards kept them (#173).
    const settings = kept.settings ?? (lastSet?.sameProgram && !workout.standalone ? { values: parseConfigurationKey(lastSet.resultV2.configuration_key || 'standard'), plannedThen: {} } : null);
    return [exercise.id, { settings, equipmentInstanceId }];
  })), [workout.exercises, workout.standalone, previousSets, previousCards]);
  // Issue #149: the user's machines for the exercises of this workout, in one load. `byExercise` has an
  // entry only for an exercise done on a machine; the others keep the plain settings fields.
  // Issue #183: each entry lists only the machines created in that exercise.
  // Issue #233: the catalog ties machines to the exercise itself; a measurement contract is not needed.
  const [equipment, setEquipment] = useState({ status: RESULTS_V2 ? 'loading' : 'ready', byExercise: {} });
  const [equipmentReload, setEquipmentReload] = useState(0);
  const equipmentKeys = JSON.stringify([...new Set(workout.exercises.map((exercise) => exercise.linkedExerciseId).filter(Boolean).map(String))].sort());
  useEffect(() => {
    if (!RESULTS_V2) return undefined;
    let active = true;
    // A reload after an exercise is added or replaced keeps the loaded machines on the screen.
    setEquipment((current) => (current.status === 'ready' ? current : { ...current, status: 'loading' }));
    loadExerciseEquipment(JSON.parse(equipmentKeys))
      .then((byExercise) => { if (active) setEquipment({ status: 'ready', byExercise }); })
      .catch(() => { if (active) setEquipment((current) => (current.status === 'ready' ? current : { ...current, status: 'error' })); });
    return () => { active = false; };
  }, [equipmentKeys, equipmentReload]);
  // Issue #124: the notes left on each exercise in earlier workouts. The latest one is shown in grey over
  // the empty note field, like last time's weight, and the button beside the field lists them all.
  // Optional like the grey values: `null` until they load, and the field then keeps its «…».
  const [pastNotes, setPastNotes] = useState(null);
  // Issue #149: the open sheet, `{ id, kind }`: the exercise and «Тренажёр» ('machine') or «Настройки
  // выполнения» ('settings').
  const [settingsSheet, setSettingsSheet] = useState(null);
  useEffect(() => {
    let active = true;
    getPastExerciseNotes(JSON.parse(previousKeys), session.id).then((found) => { if (active) setPastNotes(found); }).catch(() => {});
    return () => { active = false; };
  }, [previousKeys, session.id]);
  // Issue #60: a set row picked up by its number, with the order it is being dragged through.
  const [setDrag, setSetDrag] = useState(null);
  const setDragRef = useRef(null);
  const setHoldRef = useRef(null);
  const orderSavesRef = useRef(new Set());
  // Highest set number each exercise may still hold on the server, so a new set never takes a number
  // that a reorder in flight has not yet freed.
  const highestSetNumberRef = useRef(new Map());
  // Issue #65: the exercise information takes the place of the list and scrolls in .phone, like the list.
  // It opens at its top; Back returns the list to where it was scrolled.
  const contentRef = useRef(null);
  const listScrollRef = useRef(0);
  const infoWasOpenRef = useRef(false);
  // Issue #104: only the latest request for exercise information may report its failure or end the loading state.
  const infoRequestRef = useRef(0);
  const infoOpen = Boolean(exerciseInfo);
  useLayoutEffect(() => {
    const phone = contentRef.current?.closest('.phone');
    if (!phone) return;
    if (infoOpen) phone.scrollTop = 0;
    else if (infoWasOpenRef.current) phone.scrollTop = listScrollRef.current;
    infoWasOpenRef.current = infoOpen;
  }, [infoOpen]);

  useEffect(() => {
    if (restTimer) writeRestTimer(restTimer); else clearRestTimer();
  }, [restTimer]);

  // A phone plays no sound until the page is touched, and takes the output away again in the background.
  // Every tap on the workout hands it back, so the rest signals (#148) need no gesture of their own.
  // The output also follows the page into the background and back (#159): one the phone took away
  // by itself can come back silent on an iPhone.
  useEffect(() => {
    const gestures = ['click', 'touchend', 'keydown'];
    const followPage = () => syncRestSoundToPage(document.visibilityState);
    gestures.forEach((name) => document.addEventListener(name, primeRestSound, true));
    document.addEventListener('visibilitychange', followPage);
    return () => {
      gestures.forEach((name) => document.removeEventListener(name, primeRestSound, true));
      document.removeEventListener('visibilitychange', followPage);
    };
  }, []);

  useEffect(() => () => setHoldRef.current?.(), []);

  const dragging = Boolean(setDrag);
  const dragPointerId = setDrag?.pointerId;
  const dragExerciseId = setDrag?.exerciseId;
  const storeSetOrder = useEffectEvent((exerciseId, order, numbers) => saveSetOrder(exerciseId, order, numbers));
  useEffect(() => {
    if (!dragging) return undefined;
    const pointerId = dragPointerId;
    function move(event) {
      const current = setDragRef.current;
      if (!current || event.pointerId !== pointerId) return;
      const targetId = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-set-id]')?.dataset.setId;
      const order = targetId ? moveSet(current.order, current.setId, targetId, current.warmupIds) : current.order;
      if (order === current.order) return;
      setDragRef.current = { ...current, order };
      setSetDrag(setDragRef.current);
    }
    function drop(event) {
      const current = setDragRef.current;
      if (!current || event.pointerId !== pointerId) return;
      setDragRef.current = null;
      setSetDrag(null);
      // When the system takes the gesture over, the sets go back where they were.
      if (event.type === 'pointerup') storeSetOrder(current.exerciseId, current.order, current.numbers);
    }
    // On the window: the dragged row moves in the DOM mid-gesture and the finger may leave the list.
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
    };
  }, [dragging, dragPointerId, dragExerciseId]);

  const adoptEntry = useEffectEvent((next) => onEntryChange(next));
  const noticePause = useEffectEvent(() => onSessionPaused?.());
  useEffect(() => {
    const flush = () => { flushPendingSetEdits().catch(() => {}); };
    // The session may have been finished while the app was away, e.g. by the 3-hour
    // auto-completion; finish and pause could never succeed from a stale active screen.
    // A pause or resume from elsewhere, or a pause whose response was lost, moves the clock too.
    const syncWithServer = () => {
      flush();
      if (document.visibilityState === 'hidden') return;
      getWorkoutSessionState(session.id)
        .then(async (state) => {
          if (!state) return;
          if (state.status !== 'active') { adoptEntry(await loadWorkoutSession(session.id)); return; }
          if (state.paused) { noticePause(); return; }
          adoptEntry((current) => current.session.startedAt === state.startedAt && current.session.activeDurationSeconds === state.activeDurationSeconds
            ? current
            : { ...current, session: { ...current.session, startedAt: state.startedAt, activeDurationSeconds: state.activeDurationSeconds } });
        })
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', syncWithServer);
    window.addEventListener('online', syncWithServer);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', syncWithServer);
      window.removeEventListener('online', syncWithServer);
      window.removeEventListener('pagehide', flush);
    };
  }, [session.id]);

  const machinesOf = useCallback((exercise) => equipment.byExercise[String(exercise.linkedExerciseId)] || null, [equipment]);
  // What new sets of each exercise are recorded with: the chosen machine's own characteristics, as they
  // are now, together with the exercise's own settings (`own`: grip, stance), which are kept apart from
  // the machine and survive a change of machine. An exercise without machine types never carries a
  // machine, whatever an old choice says, because the database would refuse the set. Only the fields the
  // exercise has are kept. Built once per change, so the sheets are not handed a new object on every render.
  // Issue #168: a workout of a program starts with the settings the program planned («как выполнять»).
  // Issue #290: a planned field is as it was chosen in the last workout of the program, until the
  // program plans something else for it (`startingSettings`). The machine is still last time's,
  // because a program does not know the user's machines.
  const startingExecution = useCallback((exercise) => {
    const inherited = inheritedExecution.get(exercise.id);
    const card = exercise.plannedConfiguration;
    // An exercise added in the workout has no plan; of the others it is known once the earlier workouts load.
    const plan = workout.standalone || exercise.addedInWorkout ? null : previousCards.plans.get(exercise.id);
    // Issue #233: the row of this workout also keeps the machine chosen in it, «Без тренажёра» included.
    const machineId = card && MACHINE_CHOICE_KEY in card ? card[MACHINE_CHOICE_KEY] : inherited?.equipmentInstanceId ?? null;
    return { configuration: { ...STANDARD_EXECUTION.configuration, ...startingSettings({ card, plan, remembered: inherited?.settings }) }, equipmentInstanceId: machineId };
  }, [inheritedExecution, previousCards, workout.standalone]);
  // Issue #233: a replaced exercise keeps its row, so a choice counts only for the exercise it was made for.
  const chosenExecution = useCallback((exercise, settings = executionSettings) => {
    const chosen = settings[exercise.id];
    return chosen && (!chosen.exerciseId || chosen.exerciseId === exercise.exerciseId) ? chosen : null;
  }, [executionSettings]);
  const effectiveExecution = useMemo(() => new Map(workout.exercises.map((exercise) => {
    const chosen = chosenExecution(exercise) || startingExecution(exercise);
    const pick = (settings, keys) => Object.fromEntries(Object.entries(settings ?? {}).filter(([key]) => keys.includes(key)));
    // Until the machines load (or when they do not), the last choice is recorded as it is.
    if (equipment.status !== 'ready') return [exercise.id, { ...chosen, own: Object.fromEntries(Object.entries(chosen.configuration ?? {}).filter(([key]) => !machineCharacteristics.includes(key))) }];
    const machines = machinesOf(exercise);
    const fields = settingFieldsFor({ canonicalKey: exercise.canonicalKey, muscleGroup: exercise.muscleGroup, onMachine: Boolean(machines), variationAxes: catalogVariationAxesOf(exercise), equipment: exercise.equipment, name: exercise.name, exerciseId: exercise.linkedExerciseId });
    const own = catalogSettingValues(pick(chosen.configuration, fields.exercise), fields.definitions);
    if (!machines) return [exercise.id, { configuration: own, equipmentInstanceId: null, own }];
    const machine = machines.instances.find((instance) => instance.id === chosen.equipmentInstanceId);
    return [exercise.id, { configuration: machine ? { ...pick(machine.settings, fields.machine), ...own } : own, equipmentInstanceId: machine ? machine.id : null, own }];
  })), [workout.exercises, chosenExecution, startingExecution, machinesOf, equipment]);
  function getExecutionSettings(exercise) {
    return effectiveExecution.get(exercise.id) || STANDARD_EXECUTION;
  }
  function patchExecutionSettings(exercise, patch) {
    setExecutionSettings((current) => {
      const next = { ...current, [exercise.id]: { ...(chosenExecution(exercise, current) || startingExecution(exercise)), ...patch, exerciseId: exercise.exerciseId } };
      try { localStorage.setItem(executionSettingsStorageKey, JSON.stringify(next)); } catch {}
      return next;
    });
  }
  // Issue #183: a created or changed machine joins the list of this exercise only and is chosen for it.
  // No other exercise of the workout gets it, even one loaded the same way.
  function applySavedMachine(exercise, machine) {
    const savedFor = String(exercise.linkedExerciseId);
    setEquipment((current) => {
      const machines = current.byExercise[savedFor];
      if (!machines) return current;
      const known = machines.instances.some((instance) => instance.id === machine.id);
      return { ...current, byExercise: { ...current.byExercise, [savedFor]: { ...machines, instances: known ? machines.instances.map((instance) => (instance.id === machine.id ? machine : instance)) : [...machines.instances, machine] } } };
    });
    chooseMachine(exercise, machine.id);
  }
  const settingFieldsOf = (exercise) => settingFieldsFor({ canonicalKey: exercise.canonicalKey, muscleGroup: exercise.muscleGroup, onMachine: Boolean(machinesOf(exercise)), variationAxes: catalogVariationAxesOf(exercise), equipment: exercise.equipment, name: exercise.name, exerciseId: exercise.linkedExerciseId });
  // Issue #173: every exercise has its «как выполняю» line, in a workout from a program or a one-off one.
  // Issue #233: a card of the rebuilt base takes these fields from its variations, so its line does not
  // wait for the machines; only an exercise with a contract has fields that depend on them.
  const settingsStatusOf = (exercise) => (exercise.metricContract ? equipment.status : 'ready');
  // While the machines are not loaded, only an exercise known to be done on one says so.
  const hasMachineRow = (exercise) => Boolean(machinesOf(exercise) || exercise.metricContract || rebuiltExerciseMachines[exercise.canonicalKey]);
  // What is chosen in the sheet is also kept on the workout's exercise row. An exercise without a
  // contract has no results v2 sets to carry its settings, so the row is what survives a reload.
  function changeExecutionConfiguration(exercise, configuration) {
    patchExecutionSettings(exercise, { configuration });
    const kept = exercise.plannedConfiguration ?? {};
    saveExerciseRow(exercise, MACHINE_CHOICE_KEY in kept ? { ...configuration, [MACHINE_CHOICE_KEY]: kept[MACHINE_CHOICE_KEY] } : configuration);
  }
  // Issue #233: without a contract no set carries the machine, so the row keeps it for a reload, for
  // another device and for the next workout.
  function chooseMachine(exercise, equipmentInstanceId) {
    patchExecutionSettings(exercise, { equipmentInstanceId });
    saveExerciseRow(exercise, { ...exercise.plannedConfiguration, [MACHINE_CHOICE_KEY]: equipmentInstanceId });
  }
  // The entry follows the row, so the next change adds to this one instead of undoing it.
  function saveExerciseRow(exercise, row) {
    onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.map((item) => (item.id === exercise.id ? { ...item, plannedConfiguration: row } : item)) } }));
    updateExerciseConfiguration(exercise.id, row).catch((e) => setLocalError(e.message));
  }
  // The sheet belongs to a card: when its exercise is removed or replaced, the sheet goes with it.
  // «Тренажёр» opens only for an exercise with the machine's line; «Настройки выполнения» for any.
  const settingsExercise = settingsSheet ? workout.exercises.find((exercise) => exercise.id === settingsSheet.id && (hasMachineRow(exercise) || settingsSheet.kind === 'settings')) || null : null;
  // A removed machine leaves the list of its exercise. A card that had it chosen falls back to
  // «Тренажёр не выбран» by itself: `getExecutionSettings` no longer finds it.
  function applyRemovedMachine(machineId) {
    setEquipment((current) => ({ ...current, byExercise: Object.fromEntries(Object.entries(current.byExercise).map(([exerciseId, machines]) => [exerciseId, { ...machines, instances: machines.instances.filter((instance) => instance.id !== machineId) }])) }));
  }
  // Issue #123: the unit belongs to the exercise, not to its card in one workout: the next workout opens
  // in it, and the sets done since the switch are known to be in it. A unit chosen earlier for a card still counts.
  function getUnit(exercise) { return (weightUnits[exerciseUnitKey(exercise)] ?? weightUnits[exerciseStorageKey(exercise)]) === 'lb' ? 'lb' : 'kg'; }
  function setUnit(exercise, unit) { const key = exerciseUnitKey(exercise); setWeightUnits((current) => { const next = { ...current, [key]: unit }; localStorage.setItem(WEIGHT_UNIT_STORAGE_KEY, JSON.stringify(next)); return next; }); }
  function getPastUnits(exercise) { return pastWeightUnits[exerciseUnitKey(exercise)]; }
  // Issue #123: a tap on the other unit only asks; the answer changes the unit and what past workouts show.
  function requestUnit(exercise, unit) { if (unit !== getUnit(exercise)) setUnitQuestion({ exercise, unit }); }
  function answerUnitQuestion(convert) {
    const { exercise, unit } = unitQuestion;
    const key = exerciseUnitKey(exercise);
    const periods = pastUnitPeriodsAfterSwitch(pastWeightUnits[key], getUnit(exercise), convert);
    setPastWeightUnits((current) => { const next = { ...current, [key]: periods }; localStorage.setItem(PAST_WEIGHT_UNIT_STORAGE_KEY, JSON.stringify(next)); return next; });
    setUnit(exercise, unit);
    setUnitQuestion(null);
  }
  function getRestSeconds(exercise) { const value = Number(restSettings[exerciseStorageKey(exercise)]); return REST_PRESETS.includes(value) ? value : DEFAULT_REST_SECONDS; }
  function setRestSeconds(exercise, seconds) { const key = exerciseStorageKey(exercise); setRestSettings((current) => { const next = { ...current, [key]: seconds }; localStorage.setItem(REST_SECONDS_STORAGE_KEY, JSON.stringify(next)); return next; }); }
  function patchSet(exerciseId, setId, patch) { onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.map((exercise) => exercise.id !== exerciseId ? exercise : { ...exercise, sets: exercise.sets.map((set) => set.id === setId ? { ...set, ...patch } : set) }) } })); }
  // `ticked`: the save also carries a ✓ the screen does not show yet.
  async function saveSet(exercise, set, ticked = false) {
    if(String(set.id).startsWith('temp:')) return;
    // A background save must not wipe a message in the footer.
    try { await updatePerformedSet(set.id, set); } catch (e) {
      setSaveFailures((current) => withSaveFailure(current, set.id, { message: e.message, invalidValues: e.invalidValues, completed: Boolean(set.completed) }));
      const shown = buildDisplaySets(exercise.sets);
      const place = shown.findIndex((item) => item.id === set.id);
      const order = workout.exercises.findIndex((item) => item.id === exercise.id) * 1000 + place;
      throw failedSetsError([{ exerciseName: exercise.name, setLabel: shown[place]?.displayLabel ?? set.setNumber, order, message: e.message }]);
    }
    if (ticked) patchSet(exercise.id, set.id, { weight: set.weight, reps: set.reps, completed: set.completed });
    setSaveFailures((current) => withoutSaveFailure(current, set.id, Boolean(set.completed)));
  }
  async function saveV2(exercise, set) {
    applySetToRest(exercise, set);
    // The stored number may predate a reorder that is still on its way; the order stays the screen's.
    const {setNumber:_storedNumber,...saved}=await updatePerformedSet(set.id, set);
    patchSet(exercise.id, set.id, saved);
  }
  function cancelRestOfSet(setId) { setRestTimer((current) => current?.setId === setId ? null : current); }
  // Issue #186: the rest follows the tap, not the server. A save that fails on a slow connection, with a
  // VPN for one, used to take the running countdown away up to 20 seconds later, and both sound signals with it.
  function applySetToRest(exercise, set) {
    if (!set.completed) { cancelRestOfSet(set.id); return; }
    // Issue #168: between the exercises of a superset there is no rest; after the last one of a round
    // the superset's own rest starts («Без отдыха» starts none).
    const superset = isWarmupSet(set) ? null : supersetOf(workout.exercises, exercise.id);
    const seconds = superset ? supersetRestOf(superset.members, getRestSeconds(exercise)) : getRestSeconds(exercise);
    if (superset && (!closesSupersetRound(superset.members, exercise.id, set) || !seconds)) return;
    if (!restAutostart) return;
    const rest = createRestTimer({ sessionId: session.id, setId: set.id, exerciseName: superset ? 'Суперсет' : exercise.name, seconds, now: Date.now() });
    setRestTimer((current) => startRestOfSet(current, rest));
  }
  function changeRestAutostart(enabled) {
    setRestAutostart(enabled);
    writeRestAutostart(enabled);
    if (!enabled) setRestTimer(null);
  }
  async function toggleComplete(exercise, set) {
    // Issue #289: a set with nothing to record is marked in its own row; the footer stays silent.
    if (!set.completed && (!set.reps || Number(set.reps) <= 0)) return false;
    const next={...set,completed:!set.completed};
    patchSet(exercise.id,set.id,{weight:next.weight,reps:next.reps,completed:next.completed});
    applySetToRest(exercise,next);
    setSavingSetId(set.id);
    setLocalError('');
    try {
      await updatePerformedSet(set.id,next);
      setSaveFailures((current) => withoutSaveFailure(current, set.id));
      return true;
    } catch(e) {
      patchSet(exercise.id,set.id,{completed:set.completed});
      setSaveFailures((current) => withSaveFailure(current, set.id, { message: e.message, invalidValues: e.invalidValues, completed: next.completed, ticked: true }));
      return false;
    } finally { setSavingSetId(null); }
  }
  function noteSetNumbers(exerciseId, numbers) {
    highestSetNumberRef.current.set(exerciseId, Math.max(highestSetNumberRef.current.get(exerciseId) ?? 0, ...numbers));
  }
  function patchExerciseSets(exerciseId, change) {
    onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.map((item) => item.id === exerciseId ? { ...item, sets: change(item.sets) } : item) } }));
  }
  // Stores the shown order of an exercise's sets in one call. `numbers` are the stored numbers it replaces.
  // `quiet`: a background tidy-up after adding a warm-up; the screen already shows the right order, so a failure is not reported.
  async function saveSetOrder(exerciseId, order, numbers, { quiet = false } = {}) {
    const stored = [...numbers.keys()].sort((a, b) => numbers.get(a) - numbers.get(b));
    if (sameSetOrder(order, stored)) return;
    if (quiet && orderSavesRef.current.has(exerciseId)) return;
    noteSetNumbers(exerciseId, numbers.values());
    orderSavesRef.current.add(exerciseId);
    patchExerciseSets(exerciseId, (sets) => renumberSets(sets, order));
    if (!quiet) setLocalError('');
    try {
      await reorderPerformedSets(exerciseId, order);
    } catch (e) {
      patchExerciseSets(exerciseId, (sets) => sets.map((set) => numbers.has(set.id) ? { ...set, setNumber: numbers.get(set.id) } : set).sort((a, b) => a.setNumber - b.setNumber));
      if (!quiet) setLocalError(e.message);
    } finally {
      orderSavesRef.current.delete(exerciseId);
    }
  }
  // Holding the number picks the row up; moving the finger first, or lifting it early, does nothing.
  function holdSetHandle(event, exercise, set) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // A set still being created has no id the server knows, and one save of the order runs at a time.
    if (setDragRef.current || orderSavesRef.current.has(exercise.id) || exercise.sets.some((item) => String(item.id).startsWith('temp:'))) return;
    setHoldRef.current?.();
    const { pointerId, clientX, clientY } = event;
    const timer = window.setTimeout(() => {
      release();
      const shown = orderSets(exercise.sets);
      setDragRef.current = {
        exerciseId: exercise.id,
        setId: set.id,
        pointerId,
        order: shown.map((item) => item.id),
        warmupIds: new Set(shown.filter(isWarmupSet).map((item) => item.id)),
        numbers: new Map(exercise.sets.map((item) => [item.id, item.setNumber])),
      };
      setSetDrag(setDragRef.current);
      // A short buzz where the phone can (not iOS); browsers refuse it before the first tap on the page.
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(10);
    }, SET_HOLD_MS);
    const moved = (moveEvent) => { if (moveEvent.pointerId === pointerId && Math.hypot(moveEvent.clientX - clientX, moveEvent.clientY - clientY) > SET_HOLD_SLOP_PX) release(); };
    const lifted = (upEvent) => { if (upEvent.pointerId === pointerId) release(); };
    function release() {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerup', lifted);
      window.removeEventListener('pointercancel', lifted);
      if (setHoldRef.current === release) setHoldRef.current = null;
    }
    window.addEventListener('pointermove', moved);
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', lifted);
    setHoldRef.current = release;
  }
  async function addSet(exercise,setType) {
    const nextNumber=Math.max(highestSetNumberRef.current.get(exercise.id)??0,...exercise.sets.map(set=>set.setNumber))+1;
    noteSetNumbers(exercise.id,[nextNumber]);
    const tempId=`temp:${crypto.randomUUID()}`;
    const optimistic={id:tempId,setNumber:nextNumber,setType,plannedReps:null,weight:'',reps:'',completed:false,completedAt:null,resultV2:null};
    setLocalError('');
    onEntryChange(current=>({...current,workout:{...current.workout,exercises:current.workout.exercises.map(item=>item.id===exercise.id?{...item,sets:[...item.sets,optimistic]}:item)}}));
    try {
      const created=await addPerformedSet(exercise.id,nextNumber,setType);
      onEntryChange(current=>({...current,workout:{...current.workout,exercises:current.workout.exercises.map(item=>item.id===exercise.id?{...item,sets:item.sets.map(set=>set.id===tempId?created:set)}:item)}}));
      // A new warm-up is shown under the other warm-ups; store that order too, so the history and the next
      // load agree with the screen. Skipped while another set of this exercise is still being created.
      const sets=[...exercise.sets,created];
      if(setType==='warmup'&&!sets.some(set=>String(set.id).startsWith('temp:'))) {
        void saveSetOrder(exercise.id,orderSets(sets).map(set=>set.id),new Map(sets.map(set=>[set.id,set.setNumber])),{quiet:true});
      }
    } catch(e) {
      onEntryChange(current=>({...current,workout:{...current.workout,exercises:current.workout.exercises.map(item=>item.id===exercise.id?{...item,sets:item.sets.filter(set=>set.id!==tempId)}:item)}}));
      setLocalError(e.message);
    }
  }
  async function removeSet(exercise,set) {
    if(String(set.id).startsWith('temp:'))return;
    setLocalError('');
    onEntryChange(current=>({...current,workout:{...current.workout,exercises:current.workout.exercises.map(item=>item.id===exercise.id?{...item,sets:item.sets.filter(candidate=>candidate.id!==set.id)}:item)}}));
    try { await deletePerformedSet(set.id); }
    catch(e) {
      onEntryChange(current=>({...current,workout:{...current.workout,exercises:current.workout.exercises.map(item=>item.id===exercise.id?{...item,sets:[...item.sets,set].sort((a,b)=>a.setNumber-b.setNumber)}:item)}}));
      setLocalError(e.message);
    }
  }
  async function saveNote(exercise) { try { await updateExerciseNote(exercise.id, exercise.note ?? ''); } catch (e) { setLocalError(e.message); } }
  async function openHistory(exercise) { setHistoryLoadingId(exercise.id); setLocalError(''); try { setHistory({ exerciseName: exercise.name, unit: getUnit(exercise), pastUnits: getPastUnits(exercise), data: await getExerciseHistorySummary(exercise.exerciseId, session.id, exercise) }); } catch (e) { setLocalError(e.message); } finally { setHistoryLoadingId(null); } }
  function openReplacement(exercise) { setActionTarget(null); onRequestReplacement?.(exercise); }
  async function openInfo(exercise) {
    // The list is about to be hidden: remember where it was scrolled, to put it back on return.
    listScrollRef.current = contentRef.current?.closest('.phone')?.scrollTop ?? 0;
    setExerciseInfo({ exercise, details: null, configuration: getExecutionSettings(exercise).own }); setInfoLoading(true);
    // A new attempt starts clean: the error of an earlier failed load must not outlive a successful one (#104).
    setLocalError('');
    const request = ++infoRequestRef.current;
    try {
      const details = await getExerciseDetails(exercise.linkedExerciseId);
      // Back may have been tapped while the description was loading; it must not reopen the screen.
      setExerciseInfo((current) => current?.exercise === exercise ? { ...current, details } : current);
    } catch (e) {
      // A slow failure of an earlier request must not land on top of the information opened after it.
      if (infoRequestRef.current === request) setLocalError(e.message);
    } finally { if (infoRequestRef.current === request) setInfoLoading(false); }
  }
  async function removeExercise(exercise) {
    const hasResults = exercise.sets.some((set) => set.completed || set.weight || set.reps || set.resultV2);
    if (hasResults && !window.confirm(`Удалить упражнение «${exercise.name}» и все его подходы из этой тренировки?`)) return;
    setActionTarget(null);
    const snapshot = workout.exercises;
    onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.filter((item) => item.id !== exercise.id) } }));
    try {
      await deleteSessionExercise(exercise.id);
    } catch (e) {
      setLocalError(e.message);
      onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: snapshot } }));
    }
  }

  async function saveReorder(ids, scope) { setReorderSaving(true); try { await reorderSessionExercises(session.id, ids, scope); onEntryChange(await loadWorkoutSession(session.id)); setReorderState(null); } catch (e) { setLocalError(e.message); } finally { setReorderSaving(false); } }
  // A manual start has no set to go by: use the exercise on screen, else the one the user has reached.
  const restExercise = exerciseInfo?.exercise ?? workout.exercises.find((exercise) => exercise.sets.some((set) => !set.completed)) ?? workout.exercises[workout.exercises.length - 1];
  const idleRestSeconds = restExercise ? getRestSeconds(restExercise) : DEFAULT_REST_SECONDS;
  const footerError = error || localError || failedSetsMessage(refusedSetRows(workout.exercises, saveFailures, buildDisplaySets));


  // One set row of either kind. `fixed`: a row of a superset round, which is not dragged.
  function renderSetRow(exercise, exerciseIndex, set, setIndex, { unit, previousUnitOf, previousBySet, execution, drag, fixed = false }) {
    const handleProps = fixed ? {} : { onPointerDown: (event) => holdSetHandle(event, exercise, set), onContextMenu: (event) => event.preventDefault() }; const dragging = drag?.setId === set.id; return (set.resultV2 || (import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true' && exercise.metricContract && !set.completed && set.weight === '')) ? <ResultSetV2 key={set.id} set={set} previous={previousBySet.get(set.id)} unit={unit} previousUnit={previousUnitOf(previousBySet.get(set.id))} contract={exercise.metricContract} exerciseName={exercise.name} order={exerciseIndex * 1000 + setIndex} configurationKeyValue={configurationKey(execution.configuration)} equipmentInstanceId={execution.equipmentInstanceId} dragging={dragging} handleProps={handleProps} onSave={next => saveV2(exercise,next)} onDelete={() => removeSet(exercise,set)} /> : <LegacySetRow key={set.id} set={set} previous={previousBySet.get(set.id)} unit={unit} previousUnit={previousUnitOf(previousBySet.get(set.id))} saving={savingSetId===set.id} failure={saveFailures[set.id]} dragging={dragging} handleProps={handleProps} onPersist={(next,ticked)=>saveSet(exercise,next,ticked)} onToggle={next=>toggleComplete(exercise,next)} onDelete={()=>removeSet(exercise,set)} />;
  }
  function exerciseView(exercise) {
    const unit = getUnit(exercise);
    const previousUnitOf = (previous) => pastWeightUnit(getPastUnits(exercise), previous?.completedAt, unit);
    const displaySets = buildDisplaySets(exercise.sets);
    const previousBySet = matchPreviousSets(displaySets, previousSets.get(String(exercise.exerciseId)));
    const execution = getExecutionSettings(exercise);
    const isV2 = (set) => Boolean(set.resultV2 || (import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true' && exercise.metricContract && !set.completed && set.weight === ''));
    const headerContract = displaySets.find((set) => set.resultV2)?.resultV2 || exercise.metricContract;
    const v2Head = displaySets.some(isV2) && headerContract;
    return { unit, previousUnitOf, displaySets, previousBySet, execution, exerciseNotes: pastNotes?.get(String(exercise.exerciseId)) ?? [],
      headKey: v2Head ? JSON.stringify([headerContract.measurement_type, headerContract.load_mode, amountCaption(exercise), unit]) : `legacy:${weightCaption(exercise, unit)}:${amountCaption(exercise)}`,
      head: v2Head ? <ResultSetV2Head exercise={exercise} contract={headerContract} unit={unit} /> : <div className="exercise-set-head" aria-hidden="true"><span /><span>{weightCaption(exercise, unit)}</span><span>{amountCaption(exercise)}</span></div> };
  }
  function noteRow(exercise, exerciseNotes, caption = 'Заметка') {
    return <div className="exercise-card-note-row"><label className="exercise-card-note-field"><span>{caption}</span><textarea className="exercise-card-note" rows="1" value={exercise.note ?? ''} placeholder="…" onChange={(e) => onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.map((item) => item.id === exercise.id ? { ...item, note: e.target.value } : item) } }))} onBlur={() => saveNote(exercise)} /></label>{exerciseNotes[0] && !exercise.note && <span className="exercise-card-note-last">{exerciseNotes[0].note}</span>}</div>;
  }
  // Issue #168: a superset is one card. Its members are named on top, each with its menu and its
  // execution settings; under them the sets stand by rounds, in the order they are done.
  function renderSuperset(block, supersetIndex) {
    const members = block.members.map((member, memberIndex) => ({ ...member, label: supersetMemberLabel(supersetIndex, memberIndex), view: exerciseView(member.exercise) }));
    const rounds = supersetRoundCount(members);
    const rest = supersetRestOf(members, null);
    const nextId = nextSupersetSet(members);
    const sameHead = new Set(members.map((member) => member.view.headKey)).size === 1;
    const rowOf = (member, set, setIndex, label) => <div className={`superset-round-row${set.id === nextId ? ' next' : ''}`} key={set.id}>{renderSetRow(member.exercise, member.index, { ...set, displayLabel: label }, setIndex, { ...member.view, drag: null, fixed: true })}</div>;
    const warmups = members.flatMap((member) => warmupSets(member.exercise).map((set, setIndex) => ({ member, set: member.view.displaySets.find((shown) => shown.id === set.id) ?? set, setIndex })));
    return <article className="workout-exercise-card v3 workout-superset-card" key={block.group} data-superset-group={block.group}>
      <div className="superset-card-head"><strong>Суперсет · {formatRounds(rounds)}</strong>{rest !== null && <span>{rest ? `отдых после круга ${formatSupersetRest(rest)}` : 'без отдыха между кругами'}</span>}</div>
      {members.map((member) => <div className="superset-member" key={member.exercise.id} data-session-exercise-id={member.exercise.id}>
        <div className="exercise-card-head"><button className="exercise-card-title" type="button" onClick={() => openInfo(member.exercise)}><span className="exercise-card-eyebrow">{member.label} · {member.exercise.muscleGroup || 'Упражнение'}</span><span className="exercise-card-name">{member.exercise.name}<InfoIcon /></span></button><button className="exercise-card-more" type="button" aria-label="Действия с упражнением" onClick={() => setActionTarget(member.exercise)}><MoreIcon /></button></div>
        {import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true' && <div className="exercise-execution-settings">{cardLines.machine && hasMachineRow(member.exercise) && <MachineRow equipmentStatus={equipment.status} machines={machinesOf(member.exercise)} machineFields={settingFieldsOf(member.exercise).machine} equipmentInstanceId={member.view.execution.equipmentInstanceId} onOpen={() => setSettingsSheet({ id: member.exercise.id, kind: 'machine' })} />}{cardLines.execution && <ExecutionSettingsRow equipmentStatus={settingsStatusOf(member.exercise)} fields={settingFieldsOf(member.exercise).exercise} definitions={settingFieldsOf(member.exercise).definitions} value={member.view.execution.own} onOpen={() => setSettingsSheet({ id: member.exercise.id, kind: 'settings' })} />}</div>}
      </div>)}
      {warmups.length > 0 && <div className="superset-round"><h4>Разминка</h4><div className="exercise-set-list">{warmups.map(({ member, set, setIndex }) => rowOf(member, set, setIndex, member.label))}</div></div>}
      {Array.from({ length: rounds }, (_, round) => <div className="superset-round" key={round}><h4>Круг {round + 1}</h4><div className="exercise-set-list">{members.map((member) => {
        const set = workingSets(member.exercise)[round];
        if (!set) return null;
        return <div className="superset-round-member" key={member.exercise.id}>{round === 0 && (!sameHead || member === members[0]) && member.view.head}{rowOf(member, set, round, member.label)}</div>;
      })}</div></div>)}
      {members.map((member) => <div key={member.exercise.id}>{noteRow(member.exercise, member.view.exerciseNotes, `Заметка · ${member.label}`)}</div>)}
      <div className="exercise-card-actions"><button className="exercise-card-add" type="button" onClick={() => members.forEach((member) => addSet(member.exercise, 'working'))}>+ Круг</button>{members.map((member) => <button className="exercise-card-history" type="button" key={member.exercise.id} onClick={() => openHistory(member.exercise)} disabled={historyLoadingId === member.exercise.id}><HistoryIcon />{historyLoadingId === member.exercise.id ? '…' : member.label}</button>)}</div>
    </article>;
  }
  function renderExercise(exercise, exerciseIndex) {
    const unit = getUnit(exercise); const previousUnitOf = (previous) => pastWeightUnit(getPastUnits(exercise), previous?.completedAt, unit); const drag = setDrag?.exerciseId === exercise.id ? setDrag : null; const displaySets = buildDisplaySets(exercise.sets, drag?.order); const previousBySet = matchPreviousSets(displaySets, previousSets.get(String(exercise.exerciseId))); const exerciseNotes = pastNotes?.get(String(exercise.exerciseId)) ?? []; const execution = getExecutionSettings(exercise); const hasV2Rows = displaySets.some(set => set.resultV2 || (import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true' && exercise.metricContract && !set.completed && set.weight === '')); const headerContract = displaySets.find(set => set.resultV2)?.resultV2 || exercise.metricContract; return <article className="workout-exercise-card v3" key={exercise.id} data-session-exercise-id={exercise.id}><div className="exercise-card-head"><button className="exercise-card-title" type="button" onClick={() => openInfo(exercise)}><span className="exercise-card-eyebrow">{exerciseIndex + 1} · {exercise.muscleGroup || 'Упражнение'}</span><span className="exercise-card-name">{exercise.name}<InfoIcon /></span></button><button className="exercise-card-more" type="button" aria-label="Действия с упражнением" onClick={() => setActionTarget(exercise)}><MoreIcon /></button></div>{import.meta.env.VITE_EXERCISE_RESULTS_V2 === 'true' && <div className="exercise-execution-settings">{cardLines.machine && hasMachineRow(exercise) && <MachineRow equipmentStatus={equipment.status} machines={machinesOf(exercise)} machineFields={settingFieldsOf(exercise).machine} equipmentInstanceId={execution.equipmentInstanceId} onOpen={() => setSettingsSheet({ id: exercise.id, kind: 'machine' })} />}{cardLines.execution && <ExecutionSettingsRow equipmentStatus={settingsStatusOf(exercise)} fields={settingFieldsOf(exercise).exercise} definitions={settingFieldsOf(exercise).definitions} value={execution.own} onOpen={() => setSettingsSheet({ id: exercise.id, kind: 'settings' })} />}</div>}{displaySets.length > 0 && (hasV2Rows && headerContract ? <ResultSetV2Head exercise={exercise} contract={headerContract} unit={unit} /> : <div className="exercise-set-head" aria-hidden="true"><span /><span>{weightCaption(exercise, unit)}</span><span>{amountCaption(exercise)}</span></div>)}<div className={`exercise-set-list${drag ? ' reordering' : ''}`}>{displaySets.map((set, setIndex) => renderSetRow(exercise, exerciseIndex, set, setIndex, { unit, previousUnitOf, previousBySet, execution, drag }))}</div><div className="exercise-card-note-row"><label className="exercise-card-note-field"><span>Заметка</span><textarea className="exercise-card-note" rows="1" value={exercise.note ?? ''} placeholder="…" onChange={(e) => onEntryChange((current) => ({ ...current, workout: { ...current.workout, exercises: current.workout.exercises.map((item) => item.id === exercise.id ? { ...item, note: e.target.value } : item) } }))} onBlur={() => saveNote(exercise)} /></label>{exerciseNotes[0] && !exercise.note && <span className="exercise-card-note-last">{exerciseNotes[0].note}</span>}</div><div className="exercise-card-actions"><button className="exercise-card-add" type="button" onClick={() => addSet(exercise, 'working')}>+ Подход</button><button className="exercise-card-add" type="button" onClick={() => addSet(exercise, 'warmup')}>+ Разминка</button><button className="exercise-card-history" type="button" onClick={() => openHistory(exercise)} disabled={historyLoadingId === exercise.id}><HistoryIcon />{historyLoadingId === exercise.id ? 'Загрузка…' : 'История'}</button></div></article>;
  }
  return <><main ref={contentRef} className="workout-session-content active v3"><section className="workout-active-head"><div><span>Тренировка идёт</span><h1>{workout.name}</h1></div><WorkoutElapsedTime key={session.startedAt} session={session} /></section><section className="workout-execution-list">{(() => { let supersets = 0; return groupSessionExercises(workout.exercises).map((block) => block.members ? renderSuperset(block, supersets++) : renderExercise(block.exercise, block.index)); })()}</section><WorkoutExerciseAdder sessionId={session.id} empty={!workout.exercises.length} standalone={workout.standalone} canAddToProgram={Boolean(workout.programWorkoutId)} onEntryChange={onEntryChange} /></main><footer className="workout-session-footer workout-session-footer-dual">{footerError && <div className="workout-session-error workout-footer-error" role="alert">{footerError}</div>}<RestTimerDock timer={restTimer} autostart={restAutostart} idleSeconds={idleRestSeconds} onStart={() => setRestTimer(createRestTimer({ sessionId: session.id, exerciseName: restExercise?.name ?? '', seconds: idleRestSeconds, now: Date.now() }))} onStop={() => setRestTimer(null)} onAdd={(seconds) => setRestTimer((current) => current && extendRestTimer(current, seconds, Date.now()))} onShorten={(seconds) => setRestTimer((current) => current && shortenRestTimer(current, seconds, Date.now()))} onAutostartChange={changeRestAutostart} /><button className="workout-pause-button" type="button" onClick={onPauseRequest} disabled={finishing || pausing}>{pausing ? 'Сохраняем…' : 'Пауза'}</button><button type="button" onClick={onFinish} disabled={finishing || pausing}>{finishing ? 'Завершаем…' : 'Завершить'}</button></footer>{unitQuestion && <WeightUnitQuestion exercise={unitQuestion.exercise} unit={unitQuestion.unit} onAnswer={answerUnitQuestion} onClose={() => setUnitQuestion(null)} />}{actionTarget && !unitQuestion && <ExerciseActionsPopup exercise={actionTarget} unit={getUnit(actionTarget)} restSeconds={getRestSeconds(actionTarget)} onUnitChange={(unit) => requestUnit(actionTarget, unit)} onRestChange={(seconds) => setRestSeconds(actionTarget, seconds)} onReplace={() => openReplacement(actionTarget)} onReorder={() => { setReorderState({ focusId: actionTarget.id }); setActionTarget(null); }} onDelete={() => removeExercise(actionTarget)} onClose={() => setActionTarget(null)} />}{settingsExercise && !unitQuestion && <ExerciseConfigurationEditor key={`${settingsSheet.kind}:${settingsExercise.id}`} kind={settingsSheet.kind} exerciseName={settingsExercise.name} exerciseId={settingsExercise.linkedExerciseId ?? null} equipmentStatus={settingsSheet.kind === 'machine' ? equipment.status : settingsStatusOf(settingsExercise)} machines={machinesOf(settingsExercise)} machineFields={settingFieldsOf(settingsExercise).machine} settingFields={settingFieldsOf(settingsExercise).exercise} settingDefinitions={settingFieldsOf(settingsExercise).definitions} onEquipmentRetry={() => setEquipmentReload((count) => count + 1)} equipmentInstanceId={getExecutionSettings(settingsExercise).equipmentInstanceId} value={getExecutionSettings(settingsExercise).own ?? STANDARD_EXECUTION.configuration} onChange={(configuration) => changeExecutionConfiguration(settingsExercise, configuration)} onEquipmentChange={(equipmentInstanceId) => chooseMachine(settingsExercise, equipmentInstanceId)} onEquipmentSaved={(machine) => applySavedMachine(settingsExercise, machine)} onEquipmentRemoved={applyRemovedMachine} onClose={() => setSettingsSheet(null)} />}{history && <HistoryModal data={history.data} exerciseName={history.exerciseName} unit={history.unit} pastUnits={history.pastUnits} onClose={() => setHistory(null)} />}{reorderState && <ReorderExerciseScreen sessionOnly={workout.standalone || workout.exercises.some((exercise) => exercise.addedInWorkout)} exercises={workout.exercises} focusId={reorderState.focusId} saving={reorderSaving} onSave={saveReorder} onClose={() => !reorderSaving && setReorderState(null)} />}{exerciseInfo && <ExerciseInfoScreen exercise={exerciseInfo.exercise} details={exerciseInfo.details} configuration={exerciseInfo.configuration} loading={infoLoading} onClose={() => setExerciseInfo(null)} />}</>;
}
