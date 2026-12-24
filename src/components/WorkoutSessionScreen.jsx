import '../workout-session-completed-reference.css';
import { useEffect, useState } from 'react';
import { useChanged } from '../lib/useChanged.js';
import { findActiveWorkoutId, getWorkoutEntry, startWorkout } from '../lib/workoutSessions.js';
import { localDateKey, plannedWorkoutIsInFuture } from '../lib/workoutLifecycle.js';
import { OpenedWorkout } from './workout-session/OpenedWorkout.jsx';
import { PlannedWorkout } from './workout-session/PlannedWorkout.jsx';
import { BackIcon } from './workout-session/WorkoutIcons.jsx';
import '../workout-session-report-fixes.css';

// The workout screen. It reads the workout and shows the plan with «Начать»; a workout already started, and one
// planned for a day ahead, goes to `OpenedWorkout`, which mounts at that moment and is dropped with another workout.
// The parts are in `workout-session/`. The order of the style imports, here and in the parts, is the order of the build.
export function WorkoutSessionScreen({ scheduledWorkoutId, onBack, onCompleted, onOpenWorkout }) {
  const [entry, setEntry] = useState(null);
  const [loadedEntry, setLoadedEntry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  const [activeWorkoutId, setActiveWorkoutId] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Another workout or «Повторить»: the screen starts over while it loads.
  const entryRequestChanged = useChanged(scheduledWorkoutId, reloadKey);
  if (entryRequestChanged) {
    setLoading(true);
    setError('');
    setOpened(false);
    setEntry(null);
    setLoadedEntry(null);
    setActiveWorkoutId(null);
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

  async function handleStart() {
    if (starting) return;
    setStarting(true);
    setError('');
    setActiveWorkoutId(null);
    try {
      setLoadedEntry(await startWorkout(scheduledWorkoutId));
      setOpened(true);
    } catch (requestError) {
      setError(requestError?.message || 'Не удалось начать тренировку.');
      if (requestError?.code === 'another-active') {
        // Otherwise the only way forward would be finding that other workout unaided.
        findActiveWorkoutId().then((id) => { if (id && id !== scheduledWorkoutId) setActiveWorkoutId(id); }).catch(() => {});
      } else {
        // The server may have started the session even though its response was lost.
        getWorkoutEntry(scheduledWorkoutId).then((latest) => {
          if (latest?.mode && latest.mode !== 'planned') { setLoadedEntry(latest); setOpened(true); }
        }).catch(() => {});
      }
    } finally {
      setStarting(false);
    }
  }

  if (opened) return <OpenedWorkout scheduledWorkoutId={scheduledWorkoutId} initialEntry={loadedEntry} onBack={onBack} onCompleted={onCompleted} />;
  if (loading) return <div className="phone workout-session-phone"><header className="workout-session-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header><div className="workout-session-loading">Загружаем тренировку…</div></div>;
  if (!entry) return <div className="phone workout-session-phone"><header className="workout-session-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header><div className="workout-session-error standalone" role="alert">{error || 'Тренировка не найдена.'}<div className="workout-session-recovery"><button type="button" onClick={() => setReloadKey((value) => value + 1)}>Повторить</button></div></div></div>;
  return <PlannedWorkout workout={entry.workout} onBack={onBack} onStart={handleStart} onMarkedCompleted={(completed) => { setLoadedEntry(completed); setOpened(true); }} onOpenActive={activeWorkoutId && onOpenWorkout ? () => onOpenWorkout(activeWorkoutId) : null} starting={starting} error={error} />;
}
