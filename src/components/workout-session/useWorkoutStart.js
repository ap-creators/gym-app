import { useState } from 'react';
import { useChanged } from '../../lib/useChanged.js';
import { findActiveSession, finishOrReturnToPlan, startWorkout } from '../../lib/workoutSessions.js';

// «Начать» of a planned workout, for both looks at its plan. The server refuses it while another workout runs;
// `choice` is then what `AnotherWorkoutChoice` asks: go to that workout, or finish it and start this one.
// `onStarted` gets the running workout, `onFailed` every refusal that another workout did not cause.
export function useWorkoutStart(scheduledWorkoutId, { onStarted, onFailed }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState('');

  function forget() {
    setError('');
    setRunning(null);
    setChoiceOpen(false);
    setFinishError('');
  }
  const workoutChanged = useChanged(scheduledWorkoutId);
  if (workoutChanged) forget();

  async function startOrAsk() {
    try {
      return await startWorkout(scheduledWorkoutId);
    } catch (refusal) {
      if (refusal?.code !== 'another-active') throw refusal;
      const found = await findActiveSession().catch(() => undefined);
      // The other workout ended meanwhile: nothing stands in the way any more.
      if (found === null) return startWorkout(scheduledWorkoutId);
      if (found) { setRunning(found); setChoiceOpen(true); }
      throw refusal;
    }
  }

  function showFailure(requestError) {
    setError(requestError?.message || 'Не удалось начать тренировку.');
    if (requestError?.code !== 'another-active') onFailed?.(requestError);
  }

  async function start() {
    if (starting || finishing) return;
    setStarting(true);
    forget();
    try { onStarted(await startOrAsk()); }
    catch (requestError) { showFailure(requestError); }
    finally { setStarting(false); }
  }

  async function finishAndStart() {
    if (finishing || !running) return;
    setFinishing(true);
    setFinishError('');
    try {
      await finishOrReturnToPlan(running.scheduledWorkoutId);
    } catch (requestError) {
      setFinishError(requestError?.message || 'Не удалось завершить тренировку.');
      setFinishing(false);
      return;
    }
    try {
      const started = await startWorkout(scheduledWorkoutId);
      forget();
      onStarted(started);
    } catch (requestError) {
      forget();
      showFailure(requestError);
    } finally {
      setFinishing(false);
    }
  }

  function closeChoice() {
    if (finishing) return;
    setChoiceOpen(false);
    setFinishError('');
  }

  return {
    starting,
    error,
    start,
    runningWorkoutId: running?.scheduledWorkoutId ?? null,
    choice: choiceOpen ? { running, finishing, error: finishError, onFinish: finishAndStart, onClose: closeChoice } : null,
  };
}
