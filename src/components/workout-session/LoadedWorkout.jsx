import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import WorkoutSettingsSheet from '../WorkoutSettingsSheet.jsx';
import { WorkoutFinishConfirmation } from '../WorkoutFinishConfirmation.jsx';
import { readWorkoutCardLines, writeWorkoutCardLines } from '../../lib/workoutCardLines.js';
import { assertResultsSaved, flushPendingSetEdits, onUnsavedSetsMessageChange } from '../../lib/resultDraftGuard.js';
import { completeWorkout, finishActiveWorkout, getWorkoutEntry, loadWorkoutSession } from '../../lib/workoutSessions.js';
// Only for the order of the styles in the build: its sheet stands before the one of the start choice.
import '../WorkoutExerciseAdder.jsx';
import { PlannedWorkoutAfterMove } from './PlannedWorkoutAfterMove.jsx';
import { ActiveWorkout } from './ActiveWorkout.jsx';
import { CompletedWorkout } from './CompletedWorkout.jsx';
import { AbandonedWorkout } from './AbandonedWorkout.jsx';
import { AnotherWorkoutChoice } from './AnotherWorkoutChoice.jsx';
import { BackIcon, GearIcon } from './WorkoutIcons.jsx';
import { useWorkoutStart } from './useWorkoutStart.js';

// One reading of the workout, in the state it is in: planned, running, completed or abandoned. `OpenedWorkout`
// gives it a new `key` when the workout has to be read again, and everything here starts over.
export function LoadedWorkout({ scheduledWorkoutId, initialEntry, canRecoverFinish = false, onBack, onExit, onCompleted, onRequestReplacement, onPauseRequest, onSessionPaused, onResumeCompleted, onOpenWorkout, pausing = false }) {
  const [entry, setEntry] = useState(initialEntry ?? null); const [loading, setLoading] = useState(!initialEntry); const [finishing, setFinishing] = useState(false); const [error, setError] = useState(''); const [reloadKey, setReloadKey] = useState(0);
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
  const workoutStart = useWorkoutStart(scheduledWorkoutId, { onStarted: setEntry });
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
  return <div ref={phoneRef} className={`phone workout-session-phone${entry?.mode === 'completed' ? ' completed-reference-mode' : ''}`}>{entry?.mode !== 'completed' && <header className="workout-session-header"><button type="button" aria-label="Назад" onClick={handleBack}><BackIcon /></button><strong>Тренировка</strong>{!loading && entry?.mode === 'active' ? <button type="button" className="workout-session-settings" aria-label="Настройки тренировки" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}><GearIcon /></button> : <span />}</header>}{loading && <div className="workout-session-loading">Загружаем тренировку…</div>}{!loading && !entry && <div className="workout-session-error standalone" role="alert">{error || 'Тренировка не найдена.'}<div className="workout-session-recovery"><button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={finishing}>Повторить</button>{canRecoverFinish && <button className="secondary" type="button" onClick={requestRecoveryFinish} disabled={finishing}>{finishing ? 'Завершаем…' : 'Завершить тренировку'}</button>}</div></div>}{!loading && entry?.mode === 'planned' && <PlannedWorkoutAfterMove workout={entry.workout} onStart={workoutStart.start} onMarkedCompleted={setEntry} starting={workoutStart.starting} error={workoutStart.error} />}{!loading && entry?.mode === 'planned' && workoutStart.choice && <AnotherWorkoutChoice choice={workoutStart.choice} onOpenRunning={() => onOpenWorkout?.(workoutStart.runningWorkoutId)} />}{!loading && entry?.mode === 'active' && <ActiveWorkout entry={entry} onEntryChange={setEntry} onFinish={requestFinish} onPauseRequest={onPauseRequest} onSessionPaused={onSessionPaused} onRequestReplacement={onRequestReplacement} finishing={finishing} pausing={pausing} error={error} cardLines={cardLines} />}{!loading && entry?.mode === 'active' && settingsOpen && <WorkoutSettingsSheet lines={cardLines} onChange={(next) => setCardLines(writeWorkoutCardLines(next))} onClose={() => setSettingsOpen(false)} />}{!loading && entry?.mode === 'completed' && <CompletedWorkout entry={entry} onDone={onCompleted} onResume={onResumeCompleted} onReload={async()=>setEntry(await loadWorkoutSession(entry.session.id))}/>}{!loading && entry?.mode === 'abandoned' && <AbandonedWorkout entry={entry} onDone={onCompleted} />}{finishConfirmation && <WorkoutFinishConfirmation onCancel={() => setFinishConfirmation('')} onConfirm={() => { const confirm = finishConfirmation; setFinishConfirmation(''); if (confirm === 'active') handleFinish(); else handleRecoveryFinish(); }} />}</div>;
}
