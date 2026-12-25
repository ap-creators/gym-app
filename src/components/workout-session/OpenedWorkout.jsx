import { useEffect, useState } from 'react';
import { flushPendingSetEdits } from '../../lib/resultDraftGuard.js';
import { describeRequestError, withDeadline } from '../../lib/requestResilience.js';
import { changeSessionExerciseImplement, finishActiveWorkout, replaceSessionExercise, restoreSessionExercise } from '../../lib/workoutSessions.js';
import { implementStartSettings } from '../../lib/exerciseImplements.js';
import { isStaleSessionError, localDateKey, needsWorkoutDateMove } from '../../lib/workoutLifecycle.js';
import { rescheduleScheduledWorkoutScoped } from '../../lib/scheduledWorkoutControls.js';
import { supabase } from '../../lib/supabase.js';
import { clearRestTimer } from '../../lib/workoutTimers.js';
import { ReplaceExerciseDialog } from './ReplaceExerciseDialog.jsx';
import { WorkoutFinishConfirmation } from '../WorkoutFinishConfirmation.jsx';
import { LoadedWorkout } from './LoadedWorkout.jsx';
import { LeaveOrPauseDialog } from './LeaveOrPauseDialog.jsx';
import { PausedWorkout } from './PausedWorkout.jsx';
import { WorkoutCheckFailed } from './WorkoutCheckFailed.jsx';
import { WorkoutDateMove, WorkoutDateMoveDialog } from './WorkoutDateMove.jsx';
import { BackIcon } from './WorkoutIcons.jsx';
import { useWorkoutLifecycle } from './useWorkoutLifecycle.js';
import '../../exercise-library-picker.css';
import '../../workout-exercise-info-media.css';
import '../../workout-session-lifecycle.css';

const ACTION_DEADLINE_MS = 20_000;

function runWorkoutRpc(name, scheduledWorkoutId) {
  return withDeadline(Promise.resolve(supabase.rpc(name, { p_scheduled_workout_id: scheduledWorkoutId })), ACTION_DEADLINE_MS).catch((error) => ({ error }));
}

// A workout past its opening: what can happen to it as a whole. It is checked on the server, may be on pause
// or on another day, is paused, left and resumed, and one of its exercises is replaced.
// `version` is the reading shown: a change of the workout starts the check and `LoadedWorkout` over.
export function OpenedWorkout({ scheduledWorkoutId, initialEntry, onBack, onCompleted, onOpenWorkout }) {
  const [replacementTarget, setReplacementTarget] = useState(null);
  const [replacementLoading, setReplacementLoading] = useState(false);
  const [replacementError, setReplacementError] = useState('');
  const [pauseConfirmOpen, setPauseConfirmOpen] = useState(false);
  const [leaveAsked, setLeaveAsked] = useState(false);
  const [pauseLoading, setPauseLoading] = useState(false);
  const [pauseError, setPauseError] = useState('');
  const [pauseFailed, setPauseFailed] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [finishLoading, setFinishLoading] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [finishedEntry, setFinishedEntry] = useState(null);
  const [dateMoveOpen, setDateMoveOpen] = useState(false);
  const [dateMoveLoading, setDateMoveLoading] = useState(false);
  const [dateMoveError, setDateMoveError] = useState('');
  const [version, setVersion] = useState(0);

  const lifecycle = useWorkoutLifecycle(scheduledWorkoutId, version);

  // A rest from before the pause means nothing after it, however the pause came about.
  useEffect(() => { if (lifecycle.paused) clearRestTimer(); }, [lifecycle.paused]);

  function openReplacement(exercise) {
    setReplacementError('');
    setReplacementTarget(exercise);
  }

  // Another exercise, or «Вернуть» (#279): the workout is read again with the row as the server has it.
  async function changeReplacedExercise(change, failure) {
    if (!replacementTarget) return;
    setReplacementLoading(true);
    setReplacementError('');
    try {
      await flushPendingSetEdits();
      await change(replacementTarget.id);
      setReplacementTarget(null);
      setVersion((value) => value + 1);
    } catch (error) {
      setReplacementError(error?.message || failure);
    } finally {
      setReplacementLoading(false);
    }
  }
  const chooseReplacement = (exercise) => changeReplacedExercise((id) => replaceSessionExercise(id, exercise.id), 'Не удалось заменить упражнение.');
  const restoreReplaced = () => changeReplacedExercise(restoreSessionExercise, 'Не удалось вернуть упражнение.');

  // «Снаряд» (#178): the row moves to the card of the chosen implement, and the workout is read again
  // with it. A failure is said by the card that asked.
  async function changeImplement(exercise, choice) {
    await flushPendingSetEdits();
    await changeSessionExerciseImplement(exercise.id, choice.id, implementStartSettings(choice));
    setVersion((value) => value + 1);
  }

  function closeReplacement() {
    if (replacementLoading) return;
    setReplacementTarget(null);
    setReplacementError('');
  }

  async function pauseWorkout() {
    if (pauseLoading) return;
    setPauseFailed(false);
    setPauseLoading(true);
    setPauseError('');
    // Unsaved rows stay in the on-device journal, so a failed save must not block pausing.
    await flushPendingSetEdits().catch(() => {});
    const { error } = await runWorkoutRpc('pause_workout', scheduledWorkoutId);
    setPauseLoading(false);
    if (error && isStaleSessionError(error)) {
      setPauseConfirmOpen(false);
      setVersion((value) => value + 1);
      return;
    }
    if (error) {
      setPauseError(`${describeRequestError(error, 'Не удалось поставить тренировку на паузу.')} Можно выйти и без паузы: тренировка останется активной, вернуться к ней можно с главного экрана.`);
      setPauseFailed(true);
      return;
    }
    setPauseConfirmOpen(false);
    onBack?.();
  }

  function leaveWithoutPause() {
    if (pauseLoading) return;
    // Typed weights and reps need no wait: their rows send them when the screen closes.
    setPauseConfirmOpen(false);
    onBack?.();
  }

  async function resumeWorkout() {
    if (resumeLoading) return;
    setResumeLoading(true);
    setPauseError('');
    const { error } = await runWorkoutRpc('resume_workout', scheduledWorkoutId);
    setResumeLoading(false);
    if (error && !isStaleSessionError(error)) {
      setPauseError(describeRequestError(error, 'Не удалось продолжить тренировку.'));
      return;
    }
    setVersion((value) => value + 1);
  }

  async function finishFromRecovery() {
    if (finishLoading) return;
    setFinishLoading(true);
    setPauseError('');
    try {
      // Shown directly: the failed check that led here may still be failing.
      setFinishedEntry(await finishActiveWorkout(scheduledWorkoutId));
    } catch (error) {
      setPauseError(error?.message || 'Не удалось завершить тренировку.');
    } finally {
      setFinishLoading(false);
    }
  }

  async function moveToToday(scope) {
    if (dateMoveLoading) return;
    setDateMoveLoading(true);
    setDateMoveError('');
    try {
      await withDeadline(rescheduleScheduledWorkoutScoped(scheduledWorkoutId, localDateKey(), scope), ACTION_DEADLINE_MS);
      setDateMoveOpen(false);
      setVersion((value) => value + 1);
    } catch (error) {
      setDateMoveError(error?.message || 'Не удалось перенести тренировку на сегодня.');
    } finally {
      setDateMoveLoading(false);
    }
  }

  function onResumeCompleted() {
    clearRestTimer();
    setFinishedEntry(null);
    setVersion(value => value + 1);
  }
  const finishConfirmation = finishConfirmOpen && <WorkoutFinishConfirmation onCancel={() => setFinishConfirmOpen(false)} onConfirm={() => { setFinishConfirmOpen(false); finishFromRecovery(); }} />;

  if (finishedEntry) return <LoadedWorkout key="finished" scheduledWorkoutId={scheduledWorkoutId} initialEntry={finishedEntry} onBack={onBack} onExit={onBack} onCompleted={onCompleted} onResumeCompleted={onResumeCompleted} />;

  const header = <header className="workout-lifecycle-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header>;

  if (lifecycle.loading) return <div className="phone workout-lifecycle-screen">{header}<div className="workout-lifecycle-loading">Проверяем тренировку…</div></div>;

  if (lifecycle.error) return <div className="phone workout-lifecycle-screen">
    {header}
    <WorkoutCheckFailed error={pauseError || lifecycle.error} finishLoading={finishLoading} onRetry={() => { setPauseError(''); setVersion((value) => value + 1); }} onFinish={initialEntry?.mode === 'active' ? () => setFinishConfirmOpen(true) : null} onBack={onBack} />
    {finishConfirmation}
  </div>;

  if (lifecycle.paused) return <div className="phone workout-lifecycle-screen">
    {header}
    <PausedWorkout error={pauseError} resumeLoading={resumeLoading} finishLoading={finishLoading} onResume={resumeWorkout} onFinish={() => setFinishConfirmOpen(true)} onBack={onBack} />
    {finishConfirmation}
  </div>;

  const today = localDateKey();
  if (needsWorkoutDateMove(lifecycle, today)) return <div className="phone workout-lifecycle-screen">
    {header}
    <WorkoutDateMove scheduledDate={lifecycle.scheduledDate} today={today} error={dateMoveError} onMove={() => setDateMoveOpen(true)} onBack={onBack} />
    {dateMoveOpen && <WorkoutDateMoveDialog today={today} canShiftTail={lifecycle.canShiftTail} loading={dateMoveLoading} error={dateMoveError} onMove={moveToToday} onClose={() => setDateMoveOpen(false)} />}
  </div>;

  const openInterrupt = (leaving) => { setPauseError(''); setPauseFailed(false); setLeaveAsked(leaving); setPauseConfirmOpen(true); };
  const requestPause = () => openInterrupt(false);
  // «Назад» asks how to leave (#103); «Поставить на паузу» on the screen asks only about the pause.
  const requestLeave = () => openInterrupt(true);

  return <div>
    <LoadedWorkout key={version} scheduledWorkoutId={scheduledWorkoutId} initialEntry={version === 0 ? initialEntry : undefined} canRecoverFinish={lifecycle.hasActiveSession} onBack={requestLeave} onExit={onBack} onCompleted={onCompleted} onResumeCompleted={onResumeCompleted} onPauseRequest={requestPause} onSessionPaused={() => setVersion((value) => value + 1)} pausing={pauseLoading} onRequestReplacement={openReplacement} onImplementChange={changeImplement} onOpenWorkout={onOpenWorkout} />
    {pauseConfirmOpen && <LeaveOrPauseDialog leaveAsked={leaveAsked} pauseLoading={pauseLoading} pauseError={pauseError} pauseFailed={pauseFailed} onPause={pauseWorkout} onLeaveWithoutPause={leaveWithoutPause} onClose={() => setPauseConfirmOpen(false)} />}
    {replacementTarget && <ReplaceExerciseDialog exercise={replacementTarget} loading={replacementLoading} error={replacementError} onSelect={chooseReplacement} onRestore={restoreReplaced} onClose={closeReplacement} />}
  </div>;
}
