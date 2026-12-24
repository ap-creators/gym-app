import '../workout-session-completed-reference.css';
import { useEffect, useState } from 'react';
import { useChanged } from '../lib/useChanged.js';
import { getWorkoutEntry } from '../lib/workoutSessions.js';
import { localDateKey, plannedWorkoutIsInFuture } from '../lib/workoutLifecycle.js';
import { OpenedWorkout } from './workout-session/OpenedWorkout.jsx';
import { PlannedWorkout } from './workout-session/PlannedWorkout.jsx';
import { AnotherWorkoutChoice } from './workout-session/AnotherWorkoutChoice.jsx';
import { BackIcon } from './workout-session/WorkoutIcons.jsx';
import { useWorkoutStart } from './workout-session/useWorkoutStart.js';
import '../workout-session-report-fixes.css';

// The workout screen. It reads the workout and shows the plan with «Начать»; a workout already started, and one
// planned for a day ahead, goes to `OpenedWorkout`, which mounts at that moment and is dropped with another workout.
// The parts are in `workout-session/`. The order of the style imports, here and in the parts, is the order of the build.
export function WorkoutSessionScreen({ scheduledWorkoutId, onBack, onCompleted, onOpenWorkout }) {
  const [entry, setEntry] = useState(null);
  const [loadedEntry, setLoadedEntry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Another workout or «Повторить»: the screen starts over while it loads.
  const entryRequestChanged = useChanged(scheduledWorkoutId, reloadKey);
  if (entryRequestChanged) {
    setLoading(true);
    setError('');
    setOpened(false);
    setEntry(null);
    setLoadedEntry(null);
  }

  useEffect(() => {
    let active = true;
    getWorkoutEntry(scheduledWorkoutId)
      .then((result) => {
        if (!active) return;
        if (result?.mode !== 'planned') { setLoadedEntry(result); setOpened(true); }
        else if (plannedWorkoutIsInFuture(result.workout, localDateKey())) setOpened(true);
        else setEntry(result);
      })
      .catch((requestError) => { if (active) setError(requestError?.message || 'Не удалось открыть тренировку.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scheduledWorkoutId, reloadKey]);

  function openLoaded(loaded) { setLoadedEntry(loaded); setOpened(true); }
  const workoutStart = useWorkoutStart(scheduledWorkoutId, {
    onStarted: openLoaded,
    // The server may have started the session even though its response was lost.
    onFailed: () => { getWorkoutEntry(scheduledWorkoutId).then((latest) => { if (latest?.mode && latest.mode !== 'planned') openLoaded(latest); }).catch(() => {}); },
  });
  const openRunning = workoutStart.runningWorkoutId && onOpenWorkout ? () => onOpenWorkout(workoutStart.runningWorkoutId) : null;

  if (opened) return <OpenedWorkout scheduledWorkoutId={scheduledWorkoutId} initialEntry={loadedEntry} onBack={onBack} onCompleted={onCompleted} onOpenWorkout={onOpenWorkout} />;
  if (loading) return <div className="phone workout-session-phone"><header className="workout-session-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header><div className="workout-session-loading">Загружаем тренировку…</div></div>;
  if (!entry) return <div className="phone workout-session-phone"><header className="workout-session-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header><div className="workout-session-error standalone" role="alert">{error || 'Тренировка не найдена.'}<div className="workout-session-recovery"><button type="button" onClick={() => setReloadKey((value) => value + 1)}>Повторить</button></div></div></div>;
  return <>
    <PlannedWorkout workout={entry.workout} onBack={onBack} onStart={workoutStart.start} onMarkedCompleted={openLoaded} onOpenActive={openRunning} starting={workoutStart.starting} error={workoutStart.error} />
    {workoutStart.choice && <AnotherWorkoutChoice choice={workoutStart.choice} onOpenRunning={openRunning} />}
  </>;
}
