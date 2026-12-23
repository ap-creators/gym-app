import ResultSetV2, { ResultSetV2Head } from './ResultSetV2.jsx';
import ExerciseConfigurationEditor, { ExecutionSettingsRow, MachineRow } from './ExerciseConfigurationEditor.jsx';
import WorkoutSettingsSheet from './WorkoutSettingsSheet.jsx';
import { WorkoutFinishConfirmation } from './WorkoutFinishConfirmation.jsx';
import { readWorkoutCardLines, WORKOUT_CARD_LINES, writeWorkoutCardLines } from '../lib/workoutCardLines.js';
import { configurationKey, MACHINE_CHOICE_KEY, machineCharacteristics, parseConfigurationKey } from '../lib/exerciseConfiguration.js';
import { rememberedExecution, startingSettings } from '../lib/executionMemory.js';
import { loadExerciseEquipment } from '../lib/exerciseEquipment.js';
import { rebuiltExerciseMachines } from '../lib/rebuiltExerciseMachines.js';
import { settingFieldsFor, catalogVariationAxesOf, catalogSettingValues } from '../lib/executionSettingFields.js';
import { WorkoutExerciseAdder } from './WorkoutExerciseAdder.jsx';
import { WorkoutStartChoice } from './WorkoutStartChoice.jsx';
import {assertResultsSaved,flushPendingSetEdits,onUnsavedSetsMessageChange,registerSetFlusher} from '../lib/resultDraftGuard.js';
import {clearSetDraft,readSetDraft,writeSetDraft} from '../lib/setDraftJournal.js';
import { amountCaption, weightCaption } from '../lib/setCaptions.js';
import { failedSetsError, failedSetsMessage, refusedSetRows, repeatsSave, withSaveFailure, withoutSaveFailure } from '../lib/setSaveFailures.js';
import { fromDisplayWeight, pastUnitPeriodsAfterSwitch, pastWeightUnit, toDisplayWeight, weightUnitLabel, withUnitIfOther } from '../lib/weightUnits.js';
import { completedWorkoutExerciseRows, workingTonnage } from '../lib/completedWorkoutTonnage.js';
import { ExerciseDetailsContent } from './ExerciseDetailsContent.jsx';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useChanged } from '../lib/useChanged.js';
import {
  addPerformedSet,
  completeWorkout,
  deletePerformedSet,
  deleteSessionExercise,
  finishActiveWorkout,
  resumeCompletedWorkout,
  getExerciseHistorySummary,
  getPastExerciseNotes,
  getPreviousWorkout,
  getWorkoutEntry,
  getWorkoutSessionState,
  loadWorkoutSession,
  reorderPerformedSets,
  startWorkout,
  updateExerciseConfiguration,
  updateExerciseNote,
  updatePerformedSet,
} from '../lib/workoutSessions.js';
import { getExerciseDetails, reorderSessionExercises } from '../lib/workoutSessionExperience.js';
import { applySetOrder, isWarmupSet, labelSets, moveSet, orderSets, renumberSets, sameSetOrder } from '../lib/setOrder.js';
import '../workout-session.css';
import '../workout-session-active-v2.css';
import '../workout-session-active-v3.css';
import '../workout-exercise-card.css';
import '../workout-set-order.css';
import '../workout-previous-hints.css';
import '../workout-unit-question.css';
import '../workout-past-notes.css';
import { buildHistoryRows, formatHistoryDay, formatHistoryShortDate, historyCaption, historyPage } from '../lib/exerciseHistoryTable.js';
import '../workout-exercise-history.css';
import '../workout-unsaved-set.css';
import '../workout-set-save-error.css';
import '../workout-set-unfilled.css';
import '../workout-execution-settings.css';
import '../workout-superset.css';
import { closesSupersetRound, groupSessionExercises, nextSupersetSet, supersetLabels, supersetMemberLabel, supersetOf, supersetRestOf, supersetRoundCount, warmupSets, workingSets } from '../lib/workoutSupersets.js';
import { formatRounds, formatSupersetRest } from '../lib/programSupersets.js';
import { fillEmptyFromHints, legacyRowHints, matchPreviousSets } from '../lib/previousWorkoutHints.js';
import '../workout-exercise-info-screen.css';
import { CompletedWorkoutEditor } from './CompletedWorkoutEditor.jsx';
import { formatExerciseCount } from '../lib/formatRussianCount.js';
import {
  canShortenRest,
  clearRestTimer,
  clockSkewMs,
  createRestTimer,
  extendRestTimer,
  isRestEnding,
  msUntilNextSecond,
  readRestAutostart,
  readRestTimer,
  restRemainingSeconds,
  shortenRestTimer,
  shouldAlertRestEnd,
  shouldAlertRestEnding,
  startRestOfSet,
  workoutElapsedSeconds,
  writeRestAutostart,
  writeRestTimer,
} from '../lib/workoutTimers.js';
import { playRestSignal, primeRestSound, syncRestSoundToPage } from '../lib/restTimerSounds.js';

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
const REST_PRESETS = [30, 60, 90, 120];

function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${value}T12:00:00`));
}
function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return [Math.floor(safe / 3600), Math.floor((safe % 3600) / 60), safe % 60].map((v) => String(v).padStart(2, '0')).join(':');
}
function formatRest(seconds) {
  const safe = Math.max(0, Math.ceil(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
function plannedSetLabel(set, prescription = '') {
  const source = String(prescription || '').trim();
  // A numeric target loses important context in “12 на каждую ногу” or mixed prescriptions.
  if (source && (/(?:кажд|ног|рук|сторон|поочерёд|поочеред|секунд|минут|отказ)/i.test(source) || !set.plannedReps)) return source;
  return set.plannedReps ? `${set.plannedReps} повт.` : 'Повторы не заданы';
}
function formatWeight(weightKg, unit = 'kg') {
  const display = toDisplayWeight(weightKg, unit);
  return display === '' ? '—' : `${display} ${weightUnitLabel(unit)}`;
}
function BackIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m15 5-7 7 7 7" /></svg>; }
function RepeatIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-.9 5" /><path d="M20 4v7h-7" /></svg>; }
function CheckIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 12 4 4L19 6" /></svg>; }
function TrashIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>; }
function InfoIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 10v6M12 7.2v.2" /></svg>; }
// A clock turning back: the button opens past results, not information about the exercise.
function HistoryIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" /><path d="M3.5 3.5v5h5" /><path d="M12 7.5V12l3 2" /></svg>; }
// Issue #124: a page of notes with a clock turning back: the past notes of the exercise, not its results.

function CloseIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>; }
function StopwatchIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.6v3.9l2.4 1.5M10 2.8h4M12 2.8V6M18.3 6.9l1.2-1.2" /></svg>; }
function PlayIcon() { return <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.6v10.8a.8.8 0 0 0 1.2.7l8.6-5.4a.8.8 0 0 0 0-1.4L5.2 1.9A.8.8 0 0 0 4 2.6z" /></svg>; }
function ChevronIcon() { return <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 2 4 4-4 4" /></svg>; }
function GearIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>; }
function MoreIcon() { return <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>; }
function GripIcon() { return <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="8" cy="7" r="1.3"/><circle cx="16" cy="7" r="1.3"/><circle cx="8" cy="12" r="1.3"/><circle cx="16" cy="12" r="1.3"/><circle cx="8" cy="17" r="1.3"/><circle cx="16" cy="17" r="1.3"/></svg>; }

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

function PlannedWorkout({ workout, onStart, onMarkedCompleted, starting, error }) {
  const marks = supersetLabels(workout.exercises);
  return <><main className="workout-session-content"><section className="workout-session-hero"><span>{formatDate(workout.scheduledDate)}</span><h1>{workout.name}</h1><p>{formatExerciseCount(workout.exercises.length)} · тренировка ещё не начата</p></section><section className="workout-plan-list">{workout.exercises.map((exercise, index) => <article className="workout-plan-card" key={exercise.id}><div className="workout-plan-number">{index + 1}</div><div className="workout-plan-main"><span>{marks.has(exercise.id) ? `Суперсет ${marks.get(exercise.id)} · ` : ''}{exercise.muscleGroup || 'Упражнение'}</span><h2>{exercise.name}</h2><div className="workout-plan-sets">{exercise.sets.map((set) => <span key={set.id}>{set.setNumber} · {plannedSetLabel(set, exercise.prescription)}</span>)}</div></div></article>)}</section>{error && <div className="workout-session-error">{error}</div>}</main><WorkoutStartChoice workout={workout} starting={starting} onStart={onStart} onMarkedCompleted={onMarkedCompleted} /></>;
}

// Issue #124: the notes left on the exercise in earlier completed workouts, newest first, each in full under its date.
// Issue #160: «История» is one table that never scrolls. It starts with this many workouts and gives up
// its oldest row while the sheet would have to scroll, down to the minimum.
const HISTORY_ROWS_MAX = 8;
const HISTORY_ROWS_MIN = 3;
// Up to four sets a workout the cells are roomy; a longer one gets smaller type, then loses the arrows.
const historyDensity = (columns) => (columns <= 4 ? undefined : columns === 5 ? 'dense' : columns <= 7 ? 'tight' : 'packed');

function HistoryModal({ data, exerciseName, unit, pastUnits, onClose }) {
  const cardRef = useRef(null);
  const [size, setSize] = useState(HISTORY_ROWS_MAX);
  const [offset, setOffset] = useState(0);
  // A long note shows two lines; a tap opens it whole.
  const [openNoteId, setOpenNoteId] = useState(null);
  // Issue #123: a past workout is shown in the unit kept for it; its row names a unit that is not the current one.
  const unitAt = (doneAt) => pastWeightUnit(pastUnits, doneAt, unit);
  const rows = buildHistoryRows(data?.workouts, unitAt);
  const page = historyPage(rows, offset, size);
  // The sheet is as high as the screen allows (78dvh). The shell covers the screen, so when its
  // height changes (a browser bar hides, the window is resized) the table is fitted anew.
  const shellRef = useRef(null);
  const [viewport, setViewport] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => { setSize(HISTORY_ROWS_MAX); setViewport(entry.contentRect.height); });
    observer.observe(shellRef.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (card && size > HISTORY_ROWS_MIN && card.scrollHeight > card.clientHeight + 1) setSize(size - 1);
  }, [size, viewport, offset, openNoteId]);
  return <div ref={shellRef} className="workout-modal-shell" role="dialog" aria-modal="true">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section ref={cardRef} className="workout-modal-card history-modal">
      <div className="workout-modal-head"><div><span>История упражнения</span><h3>{exerciseName}</h3></div><button type="button" onClick={onClose}>×</button></div>
      {data?.best && <div className="history-best-card"><span>Лучший подход</span><strong>{formatWeight(data.best.set.weight, unitAt(data.best.set.completedAt ?? data.best.date))} × {data.best.set.reps} · {formatHistoryDay(data.best.date)}</strong></div>}
      {rows.length === 0 ? <p className="history-empty">Это упражнение ещё не выполнялось в завершённой тренировке.</p> : <>
        <div className="history-caption">{historyCaption(page.rows, unit)}</div>
        <div className="history-log" data-density={historyDensity(page.columns)} style={{ '--history-sets': page.columns }}>
          <div className="history-log-row head"><span>Дата</span>{Array.from({ length: page.columns }, (_, index) => <span key={index}>{index + 1}</span>)}</div>
          {page.rows.map((row) => <div className={`history-log-workout${row.note ? ' noted' : ''}`} key={row.id}><div className={`history-log-row${row.id === rows[0].id ? ' latest' : ''}`}>
            <span className="history-log-date">{formatHistoryShortDate(row.date)}{row.unit !== unit && <small>{weightUnitLabel(row.unit)}</small>}</span>
            {row.cells.map((cell) => <span className={cell.grew ? 'grew' : undefined} key={cell.id}><strong>{cell.value}{cell.grew && <i aria-label="больше, чем в прошлый раз">↑</i>}</strong><small>{cell.detail}</small></span>)}
          </div>{row.note && <button className={`history-log-note${openNoteId === row.id ? ' open' : ''}`} type="button" aria-label={`Заметка: ${row.note}`} aria-expanded={openNoteId === row.id} onClick={() => { setSize(HISTORY_ROWS_MAX); setOpenNoteId(openNoteId === row.id ? null : row.id); }}><span><i>{row.note}</i></span></button>}</div>)}
        </div>
        {rows.length > size && <div className="history-pager">
          <button type="button" disabled={!page.hasOlder} onClick={() => setOffset(page.offset + size)}>‹ Раньше</button>
          <span>{formatHistoryShortDate(page.rows.at(-1).date)} – {formatHistoryShortDate(page.rows[0].date)}</span>
          <button type="button" disabled={!page.hasNewer} onClick={() => setOffset(Math.max(0, page.offset - size))}>Позже ›</button>
        </div>}
      </>}
    </section>
  </div>;
}

// Issue #123: the unit of an exercise changes only after this question is answered. «Да» shows past
// workouts in the new unit, «Нет» leaves them in the one they were done in; «Отмена» keeps the old unit.
function WeightUnitQuestion({ exercise, unit, onAnswer, onClose }) {
  const next = weightUnitLabel(unit);
  return <div className="reorder-scope-shell weight-unit-question" role="dialog" aria-modal="true" aria-label="Пересчитать прошлые тренировки">
    <button className="exercise-actions-scrim" type="button" aria-label="Отмена" onClick={onClose} />
    <section className="reorder-scope-card">
      <span>{exercise.name}</span>
      <h3>Пересчитать прошлые тренировки?</h3>
      <p>Новые подходы будут в {next}. Прошлые результаты этого упражнения можно пересчитать в {next} или оставить как есть: тогда рядом с ними будет указана их единица.</p>
      <button className="primary" type="button" onClick={() => onAnswer(true)}>Да, пересчитать в {next}</button>
      <button type="button" onClick={() => onAnswer(false)}>Нет, оставить как есть</button>
      <button className="cancel" type="button" onClick={onClose}>Отмена</button>
    </section>
  </div>;
}

function ExerciseActionsPopup({ exercise, unit, restSeconds, onUnitChange, onRestChange, onReplace, onReorder, onDelete, onClose }) {
  return <div className="exercise-actions-shell" role="dialog" aria-modal="true"><button className="exercise-actions-scrim" type="button" onClick={onClose} /><section className="exercise-actions-popup"><div className="exercise-actions-heading"><div><span>Упражнение</span><strong>{exercise.name}</strong></div><button type="button" onClick={onClose}>×</button></div><button className="exercise-action-row" type="button" onClick={onReplace}><span>Заменить упражнение</span><ChevronIcon /></button><button className="exercise-action-row" type="button" onClick={onReorder}><span>Переместить упражнение</span><ChevronIcon /></button><button className="exercise-action-row danger" type="button" onClick={onDelete}><span>Удалить упражнение</span><ChevronIcon /></button><div className="exercise-unit-row"><span>Единица измерения веса</span><div className="exercise-unit-toggle"><button className={unit === 'kg' ? 'active' : ''} type="button" onClick={() => onUnitChange('kg')}>{weightUnitLabel('kg')}</button><button className={unit === 'lb' ? 'active' : ''} type="button" onClick={() => onUnitChange('lb')}>{weightUnitLabel('lb')}</button></div></div><div className="exercise-rest-settings"><span>Отдых после подхода</span><div>{REST_PRESETS.map((seconds) => <button className={restSeconds === seconds ? 'active' : ''} type="button" key={seconds} onClick={() => onRestChange(seconds)}>{seconds < 60 ? `${seconds} с` : `${seconds / 60} мин`}</button>)}</div></div></section></div>;
}

function ExerciseInfoScreen({ exercise, details, configuration, loading, onClose }) {
  // The workout shares exactly the same content as Training → Exercises.
  // Keep this in the workout's scroll flow so its running rest timer remains usable.
  const resolved = {
    ...(details || {}),
    id: details?.id || exercise.linkedExerciseId || exercise.id,
    name: details?.name || exercise.name,
    display_muscle_group: details?.display_muscle_group || details?.muscle_group || exercise.muscleGroup || 'Упражнение',
    equipment: details?.equipment || exercise.equipment || '',
    variation_axes: details?.variation_axes ?? exercise.variationAxes,
    executionConfiguration: configuration,
  };
  return <section className="exercise-info-screen" aria-label="Упражнение"><header><button type="button" data-swipe-back aria-label="Назад" onClick={onClose}><BackIcon /></button><strong>Информация</strong><span /></header><main className="training-exercise-page-content">
    <ExerciseDetailsContent exercise={resolved} />
    {loading && <div className="exercise-info-loading">Загружаем информацию…</div>}
  </main></section>;
}

function ReorderExerciseScreen({ exercises, sessionOnly, focusId, saving, onSave, onClose }) {
  const [draft, setDraft] = useState(() => [...exercises]);
  const [draggingId, setDraggingId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  // The list changed under the screen: the order being arranged starts from it again.
  const exercisesChanged = useChanged(exercises);
  if (exercisesChanged) setDraft([...exercises]);
  useEffect(() => {
    if (!draggingId) return undefined;
    function moveOver(targetId) { if (draggingId === targetId) return; setDraft((current) => { const from = current.findIndex((x) => x.id === draggingId); const to = current.findIndex((x) => x.id === targetId); if (from < 0 || to < 0 || from === to) return current; const next = [...current]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next; }); }
    function pointerMove(event) { const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-reorder-id]'); if (target?.dataset?.reorderId) moveOver(target.dataset.reorderId); }
    function stop() { setDraggingId(null); }
    // On the window: the dragged row moves in the DOM mid-gesture and the finger may leave the list.
    window.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [draggingId]);
  const changed = draft.some((item, i) => item.id !== exercises[i]?.id);
  return <div className="exercise-reorder-screen" role="dialog" aria-modal="true"><header><button type="button" data-swipe-back aria-label="Назад" onClick={onClose} disabled={saving}><BackIcon /></button><strong>Порядок упражнений</strong><span /></header><main><div className="exercise-reorder-intro"><span>Перетащите за значок справа</span><p>Новый порядок применится после подтверждения.</p></div><div className="exercise-reorder-list">{draft.map((exercise, index) => <div className={`exercise-reorder-row${draggingId === exercise.id ? ' dragging' : ''}${focusId === exercise.id ? ' focused' : ''}`} data-reorder-id={exercise.id} key={exercise.id}><span className="exercise-reorder-number">{index + 1}</span><strong>{exercise.name}</strong><span className="exercise-reorder-grip" onPointerDown={() => setDraggingId(exercise.id)}><GripIcon /></span></div>)}</div></main><footer><button type="button" disabled={!changed || saving} onClick={() => setConfirming(true)}>{saving ? 'Сохраняем…' : 'Подтвердить порядок'}</button></footer>{confirming && <div className="reorder-scope-shell"><button className="exercise-actions-scrim" type="button" onClick={() => !saving && setConfirming(false)} /><section className="reorder-scope-card"><span>Где изменить порядок?</span><h3>Применить новый порядок упражнений</h3><p>История завершённых тренировок не изменится.</p><button className="primary" type="button" disabled={saving} onClick={() => onSave(draft.map((x) => x.id), 'session')}>Только в этой тренировке</button>{!sessionOnly && <button type="button" disabled={saving} onClick={() => onSave(draft.map((x) => x.id), 'program')}>Во всех таких же будущих тренировках программы</button>}<button className="cancel" type="button" disabled={saving} onClick={() => setConfirming(false)}>Отмена</button></section></div>}</div>;
}

// Ticks stay in these leaf components: re-rendering the whole exercise list every
// second kept the main thread busy, and a touch scroll has to wait for it to start.
function useSecondTick(anchorMs) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer;
    const tick = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      // Aligned to the displayed second: a fixed interval drifts onto its boundary,
      // and the display then stalls for a second and skips the next one.
      timer = window.setTimeout(tick, msUntilNextSecond(current, anchorMs));
    };
    // A suspended page runs no timers, so show the real time as soon as it is back.
    const refresh = () => { if (document.visibilityState !== 'hidden') tick(); };
    tick();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [anchorMs]);
  return now;
}

function WorkoutElapsedTime({ session }) {
  const startedAtMs = new Date(session.startedAt).getTime();
  // A phone clock behind the server would otherwise hold the display until it catches up.
  // Measured once: a start moved by a pause or a resume mounts the timer anew (its `key`).
  const [skewMs] = useState(() => clockSkewMs(startedAtMs, Date.now()));
  const now = useSecondTick(startedAtMs - skewMs);
  return <div className="workout-timer" role="timer">{formatTime(workoutElapsedSeconds(session, now, skewMs))}</div>;
}

const REST_STEP_SECONDS = 30;

function RestCountdown({ timer, onStop, onAdd, onShorten }) {
  const now = useSecondTick(timer.endsAt);
  const notifiedEndsAt = useRef(null);
  useEffect(() => {
    // Two sound signals (#148): a short one when the display reaches 0:15, a longer one at the end.
    if (shouldAlertRestEnding(timer, now)) playRestSignal('ending', timer.endsAt);
    if (now < timer.endsAt || notifiedEndsAt.current === timer.endsAt) return;
    notifiedEndsAt.current = timer.endsAt;
    if (!shouldAlertRestEnd(timer, now)) return;
    playRestSignal('finished', timer.endsAt);
    if (navigator.vibrate) navigator.vibrate([160, 80, 160]);
  }, [now, timer]);
  const remaining = restRemainingSeconds(timer, now);
  const progress = timer.duration > 0 ? Math.max(0, Math.min(1, remaining / timer.duration)) : 0;
  const title = remaining === 0 ? 'Отдых закончен' : `Отдых${timer.exerciseName ? ` · ${timer.exerciseName}` : ''}`;
  return <section className={`rest-countdown${remaining === 0 ? ' finished' : isRestEnding(remaining) ? ' ending' : ''}`} aria-label="Таймер отдыха"><div className="rest-countdown-copy"><span aria-live="polite">{title}</span><strong role="timer">{formatRest(remaining)}</strong></div><div className="rest-countdown-track"><span style={{ transform: `scaleX(${progress})` }} /></div><div className="rest-countdown-actions"><button type="button" onClick={() => onShorten(REST_STEP_SECONDS)} disabled={!canShortenRest(remaining, REST_STEP_SECONDS)}>−30 сек</button><button type="button" onClick={() => onAdd(REST_STEP_SECONDS)}>+30 сек</button><button className="rest-countdown-stop" type="button" aria-label={remaining === 0 ? 'Закрыть таймер' : 'Остановить отдых'} onClick={onStop}><CloseIcon /></button></div></section>;
}

// Lives in the footer: visible wherever the list is scrolled, and its appearing does not move the cards under the finger.
function RestTimerDock({ timer, autostart, idleSeconds, onStart, onStop, onAdd, onShorten, onAutostartChange }) {
  if (timer) return <RestCountdown key={timer.id} timer={timer} onStop={onStop} onAdd={onAdd} onShorten={onShorten} />;
  // Idle row (#106): the mode under «Таймер», the «Авто» mark for starting after every set, and the start button showing the rest time.
  return <section className="rest-timer-idle" aria-label="Таймер отдыха"><StopwatchIcon /><div className="rest-timer-idle-copy"><strong>Таймер</strong><span>{autostart ? 'Запуск после подхода' : 'Ручной запуск'}</span></div><div className="rest-timer-idle-actions"><button className={`rest-timer-auto${autostart ? ' active' : ''}`} type="button" aria-pressed={autostart} aria-label="Автозапуск таймера после подхода" onClick={() => onAutostartChange(!autostart)}>{autostart && <CheckIcon />}Авто</button><button className="rest-timer-start" type="button" aria-label={`Запустить таймер отдыха, ${formatRest(idleSeconds)}`} onClick={onStart}><PlayIcon />{formatRest(idleSeconds)}</button></div></section>;
}

function LegacySetRow({ set, previous, unit, previousUnit = unit, saving, failure = null, dragging, handleProps, onPersist, onToggle, onDelete }) {
  const [restored]=useState(()=>readSetDraft(set.id));
  const [weight,setWeight]=useState(()=>toDisplayWeight(restored?restored.weight:set.weight,unit));
  const [reps,setReps]=useState(()=>(restored?restored.reps:set.reps)??'');
  const draftRef=useRef(restored??{weight:set.weight,reps:set.reps});
  const dirtyRef=useRef(Boolean(restored));
  const inFlightRef=useRef(null);
  const timerRef=useRef(null);
  const [retrying,setRetrying]=useState(false);
  // Issue #289: ✓ on a row with nothing to record marks the row itself, with no words in the footer.
  const [unfilled,setUnfilled]=useState(false);
  // Issue #100: last time's weight and reps, shown in grey; without them, the planned reps.
  const hints=legacyRowHints(previous,set.plannedReps);
  const setRef=useRef(set);
  setRef.current=set;
  const failureRef=useRef(failure);
  failureRef.current=failure;
  // The row has no server id yet, so anything typed into it could not be saved.
  const creating=String(set.id).startsWith('temp:');

  // In the unit shown now; a change of the unit alone is the next effect's.
  const showSavedValues=useEffectEvent(()=>{
    // Unsent input is newer than anything arriving through props.
    if(dirtyRef.current)return;
    setWeight(toDisplayWeight(set.weight,unit));
    setReps(set.reps??'');
    draftRef.current={weight:set.weight,reps:set.reps};
  });
  useEffect(()=>{showSavedValues();},[set.id,set.weight,set.reps]);

  useEffect(()=>{setWeight(toDisplayWeight(draftRef.current.weight,unit));},[unit]);

  // The row saves with what it knows at that moment, whenever it is asked.
  const flushUnsaved=useEffectEvent(()=>{clearTimer();return persistUnsaved();});
  const sendDraft=useEffectEvent(()=>onPersistDraft());
  useEffect(()=>{
    const unregister=registerSetFlusher(set.id,()=>flushUnsaved());
    if(dirtyRef.current)sendDraft().catch(()=>{});
    return ()=>{unregister();clearTimer();if(dirtyRef.current)sendDraft().catch(()=>{});};
  },[set.id]);

  function clearTimer(){
    if(timerRef.current){clearTimeout(timerRef.current);timerRef.current=null;}
  }
  function markSaved(snapshot){
    if(draftRef.current!==snapshot)return;
    dirtyRef.current=false;
    clearSetDraft(set.id);
  }
  function onPersistDraft(){
    if(!dirtyRef.current)return inFlightRef.current?.promise??Promise.resolve();
    const snapshot=draftRef.current;
    if(inFlightRef.current?.snapshot===snapshot)return inFlightRef.current.promise;
    const promise=onPersist({...setRef.current,...snapshot})
      .then(()=>markSaved(snapshot))
      .finally(()=>{if(inFlightRef.current?.snapshot===snapshot)inFlightRef.current=null;});
    inFlightRef.current={snapshot,promise};
    return promise;
  }
  // Issue #179: finishing, pausing and the connection coming back also repeat a ✓ that did not get through,
  // not only the typed values. Not through toggle(): that would start the rest of a set done long ago.
  function persistUnsaved(){
    const wanted=failureRef.current?.completed;
    if(wanted===undefined||wanted===Boolean(setRef.current.completed))return onPersistDraft();
    const snapshot=draftRef.current;
    return onPersist({...setRef.current,...snapshot,completed:wanted},true).then(()=>markSaved(snapshot));
  }
  function schedule(next){
    draftRef.current=next;
    dirtyRef.current=true;
    writeSetDraft(set.id,next);
    clearTimer();
    timerRef.current=setTimeout(()=>{timerRef.current=null;onPersistDraft().catch(()=>{});},450);
  }
  function flush(){
    clearTimer();
    onPersistDraft().catch(()=>{});
  }
  function toggle(){
    // A pending autosave carries the old "completed" value and would undo this tap.
    clearTimer();
    let snapshot=draftRef.current;
    if(!setRef.current.completed){
      // Issue #289: an empty cell records what it shows in grey. The weight stays in kilograms, as it is stored.
      const filled=fillEmptyFromHints(snapshot,hints);
      if(!filled.reps||Number(filled.reps)<=0){setUnfilled(true);return Promise.resolve();}
      if(filled!==snapshot){
        snapshot=filled;
        draftRef.current=filled;
        dirtyRef.current=true;
        writeSetDraft(set.id,filled);
        setWeight(toDisplayWeight(filled.weight,unit));
        setReps(filled.reps);
      }
    }
    setUnfilled(false);
    return onToggle({...setRef.current,...snapshot}).then((saved)=>{if(saved)markSaved(snapshot);else flush();});
  }
  // Issue #179: ↻ repeats what did not reach the server, the ✓ itself or the typed values.
  function retry(){
    clearTimer();
    setRetrying(true);
    const attempt=failure.completed!==Boolean(set.completed)?toggle():onPersistDraft();
    attempt.catch(()=>{}).finally(()=>setRetrying(false));
  }
  function remove(){
    clearTimer();
    dirtyRef.current=false;
    clearSetDraft(set.id);
    onDelete();
  }
  function changeWeight(value){
    setUnfilled(false);
    setWeight(value);
    schedule({weight:fromDisplayWeight(value,unit),reps:draftRef.current.reps});
  }
  function changeReps(value){
    setUnfilled(false);
    setReps(value);
    schedule({weight:draftRef.current.weight,reps:value});
  }

  // The column head names the unit, so an empty weight shows a dash rather than repeating “кг”.
  // Issue #123: last time's weight stays in the unit kept for that workout, named when it is not the column's.
  const weightHint=hints.weight!==''?withUnitIfOther(toDisplayWeight(hints.weight,previousUnit),previousUnit,unit):'—';
  const repsHint=hints.reps||'—';
  const repeats=repeatsSave(failure,set.completed);
  return <div className={`exercise-set-row${set.completed?' done':''}${set.warmup?' warmup':''}${dragging?' dragging':''}${failure?' unsaved':''}${unfilled?' unfilled':''}`} data-set-id={set.id}>
    <span className="exercise-set-number" {...handleProps}>{set.displayLabel}</span>
    <input aria-label={`Вес, ${weightUnitLabel(unit)}`} inputMode="decimal" enterKeyHint="next" placeholder={weightHint} data-past-unit={hints.weight!==''&&previousUnit!==unit?previousUnit:undefined} value={weight} disabled={creating} onFocus={e=>e.currentTarget.select()} onChange={e=>changeWeight(e.target.value)} onBlur={flush}/>
    <input aria-label="Повторы" data-reps-set-id={set.id} aria-invalid={unfilled||undefined} inputMode="numeric" enterKeyHint="done" placeholder={repsHint} value={reps} disabled={creating} onFocus={e=>e.currentTarget.select()} onChange={e=>changeReps(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={flush}/>
    <button className="exercise-set-check" type="button" aria-label={repeats?'Подход не сохранён, повторить':unfilled?'Подход пуст: введите повторы':set.completed?'Снять отметку':'Подход выполнен'} onClick={repeats?retry:toggle} disabled={saving||creating||retrying}>{repeats?<RepeatIcon />:<CheckIcon />}</button>
    <button className="exercise-set-delete" type="button" aria-label="Удалить подход" onClick={remove} disabled={saving||creating}><TrashIcon /></button>
  </div>;
}

function ActiveWorkout({ entry, onEntryChange, onFinish, onPauseRequest, onSessionPaused, onRequestReplacement, finishing, pausing, error, cardLines = WORKOUT_CARD_LINES }) {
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
  async function openHistory(exercise) { setHistoryLoadingId(exercise.id); setLocalError(''); try { setHistory({ exerciseName: exercise.name, unit: getUnit(exercise), pastUnits: getPastUnits(exercise), data: await getExerciseHistorySummary(exercise.exerciseId, session.id) }); } catch (e) { setLocalError(e.message); } finally { setHistoryLoadingId(null); } }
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

function CompletedWorkout({ entry, onDone, onReload, onResume }) {
  const [recordExerciseIds, setRecordExerciseIds] = useState(() => new Set());
  const [shareState, setShareState] = useState('idle');
  const tonnage = workingTonnage(entry.workout.exercises.flatMap((exercise) => exercise.sets));

  function e1rm(set) {
    const weight = Number(set?.weight || 0);
    const reps = Number(set?.reps || 0);
    if (weight <= 0 || reps <= 0) return 0;
    return weight * (1 + reps / 30);
  }

  const rows = useMemo(() => completedWorkoutExerciseRows(entry.workout.exercises), [entry.workout.exercises]);
  const supersetMarks = useMemo(() => supersetLabels(entry.workout.exercises), [entry.workout.exercises]);

  useEffect(() => {
    let active = true;
    Promise.all(rows.map(async (row) => {
      // A results v2 set is not awarded a record: its machine or load may differ from last time's.
      // A weight × reps set is, and has to beat the results v2 sets of the exercise as well (#222).
      if (!row.best || !row.exercise.exerciseId || row.best.fromV2) return null;
      try {
        const history = await getExerciseHistorySummary(row.exercise.exerciseId, entry.session.id);
        const previousBest = history?.best?.set;
        const previousScore = previousBest ? e1rm(previousBest) : 0;
        return row.score > previousScore + 0.0001 ? row.exercise.id : null;
      } catch {
        return null;
      }
    })).then((ids) => {
      if (!active) return;
      setRecordExerciseIds(new Set(ids.filter(Boolean)));
    });
    return () => { active = false; };
  }, [entry.session.id, rows]);

  const completionDay = entry.workout.completedDate || entry.workout.scheduledDate;
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const resumeDeadline = Date.parse(entry.session.endedAt) + 3600000;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const delay = resumeDeadline - Date.now();
    if (!(delay > 0)) return undefined;
    const timeout = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timeout);
  }, [resumeDeadline]);
  const canResume = Number.isFinite(resumeDeadline) && now < resumeDeadline;

  async function resume() {
    if (resumeBusy || Date.now() >= resumeDeadline) { setNow(Date.now()); return; }
    setResumeBusy(true);
    setResumeError('');
    try {
      await resumeCompletedWorkout(entry.session.id);
      onResume();
    } catch (e) {
      setResumeError(e.message);
      setNow(Date.now());
    } finally { setResumeBusy(false); }
  }

  const completedDate = completionDay
    ? new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${completionDay}T12:00:00`))
    : '';
  const originallyScheduled = entry.workout.scheduledDate && entry.workout.scheduledDate !== completionDay
    ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${entry.workout.scheduledDate}T12:00:00`))
    : '';
  const durationSeconds = Number(entry.session.activeDurationSeconds || 0);
  const duration = durationSeconds < 3600
    ? `${String(Math.floor(durationSeconds / 60)).padStart(2, '0')}:${String(durationSeconds % 60).padStart(2, '0')}`
    : formatTime(durationSeconds);

  const shareText = [
    `Вы сделали это! ${entry.workout.name}`,
    completedDate,
    `Время: ${duration}`,
    `Тоннаж: ${Math.round(tonnage).toLocaleString('ru-RU')} кг`,
    ...rows.map((row) => (recordExerciseIds.has(row.exercise.id) ? '🏆 ' : '') + row.exercise.name + ': ' + row.summary),
  ].filter((line) => line !== undefined).join('\n');

  async function shareResult() {
    setShareState('idle');
    if (navigator.share) {
      try {
        await navigator.share({ title: `Тренировка · ${entry.workout.name}`, text: shareText });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 1800);
    } catch {
      setShareState('error');
    }
  }

  return <main className="completed-reference-screen">
    <header className="completed-reference-header">
      <h1>Вы сделали это!</h1>
      <button className="completed-reference-done" type="button" onClick={onDone}>Готово</button>
    </header>

    <section className="completed-result-card" aria-label="Итог тренировки">
      <div className="completed-result-card-top"><span>Результат тренировки</span><strong className="completed-result-brand">GYM</strong></div>
      <h2>{entry.workout.name}</h2>
      <p className="completed-result-date">{completedDate}</p>{entry.session.autoCompleted&&<p className="completed-editor-notice">Автоматически завершена через 3 часа</p>}{originallyScheduled && <p className="completed-result-original-date">По плану: {originallyScheduled}</p>}
      <div className="completed-result-meta">
        <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{duration}</span>
        <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 9V7a4 4 0 0 1 8 0v2"/><path d="M6 9h12l2 11H4L6 9Z"/></svg>{Math.round(tonnage).toLocaleString('ru-RU')} кг</span>
      </div>

      <div className="completed-result-table">
        <div className="completed-result-table-head"><span>Упражнение</span><span>Результат</span></div>
        {rows.length ? rows.map((row) => <div className="completed-result-row" key={row.exercise.id}>
          <span className="completed-result-exercise">{supersetMarks.has(row.exercise.id) && <small className="completed-result-superset">Суперсет {supersetMarks.get(row.exercise.id)}</small>}{row.exercise.name}</span>
          <span className="completed-result-best">{recordExerciseIds.has(row.exercise.id) && <span className="completed-result-trophy" aria-label="Личный рекорд">🏆</span>}<span>{row.summary}</span></span>
        </div>) : <div className="completed-result-empty">В тренировке нет упражнений.</div>}
      </div>
    </section>

    <CompletedWorkoutEditor key={entry.session.id + entry.workout.completedDate} entry={entry} onReload={onReload} resumeBusy={resumeBusy} resumeAction={onResume && (canResume || resumeError) && <div className="completed-resume-action">
      {canResume && <button className="completed-results-edit-button" type="button" onClick={resume} disabled={resumeBusy}>{resumeBusy ? 'Возобновляем…' : 'Возобновить тренировку'}</button>}
      {resumeError && <p className="completed-editor-error" role="alert">{resumeError}</p>}
    </div>}/>
    <section className="completed-share-section">
      <h3>Поделитесь результатами тренировки со своими друзьями</h3>
      <button className="completed-share-button" type="button" onClick={shareResult}>
        <span className="completed-share-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 15V3"/><path d="m7.5 7.5 4.5-4.5 4.5 4.5"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg></span>
        <span>{shareState === 'copied' ? 'Скопировано' : shareState === 'error' ? 'Не удалось скопировать' : 'Поделиться'}</span>
      </button>
    </section>
  </main>;
}

function AbandonedWorkout({ entry, onDone }) {
  const completedSets = entry.workout.exercises.flatMap((exercise) => exercise.sets).filter((set) => set.completed);
  const workingSets = completedSets.filter((set) => set.setType === 'working');
  return <><main className="workout-session-content completed"><section className="workout-complete-hero abandoned"><div className="workout-abandoned-mark">×</div><span>Тренировка прервана</span><h1>{entry.workout.name}</h1><p>Она отмечена как пропущенная. Следующая тренировка программы останется в расписании.</p></section><section className="workout-result-grid"><div><span>Время до остановки</span><strong>{formatTime(entry.session.activeDurationSeconds)}</strong></div><div><span>Выполнено подходов</span><strong>{completedSets.length}</strong></div><div><span>Рабочих</span><strong>{workingSets.length}</strong></div><div><span>Статус</span><strong>Пропущена</strong></div></section><div className="workout-abandoned-note">Выполненные подходы сохранены внутри этой сессии, но не используются как завершённый результат для «Предыдущего результата» и личных рекордов.</div></main><footer className="workout-session-footer"><button type="button" onClick={onDone}>На главную</button></footer></>;
}

export function WorkoutSessionScreen({ scheduledWorkoutId, initialEntry, canRecoverFinish = false, onBack, onExit, onCompleted, onRequestReplacement, onPauseRequest, onSessionPaused, onResumeCompleted, pausing = false }) {
  const [entry, setEntry] = useState(initialEntry ?? null); const [loading, setLoading] = useState(!initialEntry); const [starting, setStarting] = useState(false); const [finishing, setFinishing] = useState(false); const [error, setError] = useState(''); const [reloadKey, setReloadKey] = useState(0);
  const skipFirstLoad = useRef(Boolean(initialEntry));
  const finishPending = useRef(false);
  const [finishConfirmation, setFinishConfirmation] = useState('');
  // Issue #255: the gear in the header opens «Настройки тренировки»; what it hides, it hides in every card.
  const [cardLines, setCardLines] = useState(readWorkoutCardLines); const [settingsOpen, setSettingsOpen] = useState(false);
  // Issue #125: the plan, the running workout and the result take turns in the same scrolling .phone.
  // Each opens at its top; without this the result opened where the exercise list had been scrolled to.
  const phoneRef = useRef(null);
  const mode = entry?.mode;
  useLayoutEffect(() => { if (phoneRef.current) phoneRef.current.scrollTop = 0; }, [mode]);
  useEffect(() => { if (skipFirstLoad.current) { skipFirstLoad.current = false; return undefined; } let active = true; setLoading(true); setError(''); getWorkoutEntry(scheduledWorkoutId).then((result) => { if (active) setEntry(result); }).catch((e) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [scheduledWorkoutId, reloadKey]);
  // Issue #147: «Не записан подход…» in the footer follows its rows: it names the ones still unsaved and
  // leaves once the last of them is confirmed or cancelled.
  useEffect(() => onUnsavedSetsMessageChange((shown, next) => setError((current) => current === shown ? next : current)), []);
  async function handleStart() { if (starting) return; setStarting(true); setError(''); try { setEntry(await startWorkout(scheduledWorkoutId)); } catch (e) { setError(e.message); } finally { setStarting(false); } }
  async function handleFinish() {
    if (finishPending.current || !entry?.session?.id) return;
    finishPending.current = true; setFinishing(true); setError('');
    try {
      assertResultsSaved();
      try { await flushPendingSetEdits(); }
      catch (saveError) {
        // A value the server keeps rejecting must not make the workout impossible to finish.
        if (!window.confirm(`${saveError.message}\n\nЗавершить тренировку без этих изменений?`)) throw saveError;
      }
      setEntry(await completeWorkout(entry.session.id));
      // Unsaved sets were named in the question and are marked in their rows (#179).
    } catch (e) { if (!e.failedSets) setError(e.message); } finally { finishPending.current = false; setFinishing(false); }
  }
  async function handleRecoveryFinish() {
    if (finishPending.current) return;
    finishPending.current = true; setFinishing(true); setError('');
    try { setEntry(await finishActiveWorkout(scheduledWorkoutId)); } catch (e) { setError(e.message); } finally { finishPending.current = false; setFinishing(false); }
  }
  const requestFinish = () => setFinishConfirmation('active');
  const requestRecoveryFinish = () => setFinishConfirmation('recovery');
  // Pausing only applies to a running session; every other state must always be able to leave.
  const handleBack = entry?.mode === 'active' ? onBack : (onExit ?? onBack);
  return <div ref={phoneRef} className={`phone workout-session-phone${entry?.mode === 'completed' ? ' completed-reference-mode' : ''}`}>{entry?.mode !== 'completed' && <header className="workout-session-header"><button type="button" aria-label="Назад" onClick={handleBack}><BackIcon /></button><strong>Тренировка</strong>{!loading && entry?.mode === 'active' ? <button type="button" className="workout-session-settings" aria-label="Настройки тренировки" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}><GearIcon /></button> : <span />}</header>}{loading && <div className="workout-session-loading">Загружаем тренировку…</div>}{!loading && !entry && <div className="workout-session-error standalone" role="alert">{error || 'Тренировка не найдена.'}<div className="workout-session-recovery"><button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={finishing}>Повторить</button>{canRecoverFinish && <button className="secondary" type="button" onClick={requestRecoveryFinish} disabled={finishing}>{finishing ? 'Завершаем…' : 'Завершить тренировку'}</button>}</div></div>}{!loading && entry?.mode === 'planned' && <PlannedWorkout workout={entry.workout} onStart={handleStart} onMarkedCompleted={setEntry} starting={starting} error={error} />}{!loading && entry?.mode === 'active' && <ActiveWorkout entry={entry} onEntryChange={setEntry} onFinish={requestFinish} onPauseRequest={onPauseRequest} onSessionPaused={onSessionPaused} onRequestReplacement={onRequestReplacement} finishing={finishing} pausing={pausing} error={error} cardLines={cardLines} />}{!loading && entry?.mode === 'active' && settingsOpen && <WorkoutSettingsSheet lines={cardLines} onChange={(next) => setCardLines(writeWorkoutCardLines(next))} onClose={() => setSettingsOpen(false)} />}{!loading && entry?.mode === 'completed' && <CompletedWorkout entry={entry} onDone={onCompleted} onResume={onResumeCompleted} onReload={async()=>setEntry(await loadWorkoutSession(entry.session.id))}/>}{!loading && entry?.mode === 'abandoned' && <AbandonedWorkout entry={entry} onDone={onCompleted} />}{finishConfirmation && <WorkoutFinishConfirmation onCancel={() => setFinishConfirmation('')} onConfirm={() => { const confirm = finishConfirmation; setFinishConfirmation(''); if (confirm === 'active') handleFinish(); else handleRecoveryFinish(); }} />}</div>;
}
