import { useState } from 'react';
import { useChanged } from '../../lib/useChanged.js';
import { abandonWorkout, findActiveSession, startWorkout } from '../../lib/workoutSessions.js';

// «Начать» of a planned workout, for both looks at its plan. The server refuses it while another workout runs;
// `choice` is then what `AnotherWorkoutChoice` asks: go to that workout, or interrupt it and start this one.
// `onStarted` gets the running workout, `onFailed` every refusal that another workout did not cause.
export function useWorkoutStart(scheduledWorkoutId, { onStarted, onFailed }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [interrupting, setInterrupting] = useState(false);
  const [interruptError, setInterruptError] = useState('');

  function forget() {
    setError('');
    setRunning(null);
    setChoiceOpen(false);
    setInterruptError('');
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
    if (starting || interrupting) return;
    setStarting(true);
    forget();
    try { onStarted(await startOrAsk()); }
    catch (requestError) { showFailure(requestError); }
    finally { setStarting(false); }
  }

  async function interruptAndStart() {
    if (interrupting || !running) return;
    setInterrupting(true);
    setInterruptError('');
    try {
      await abandonWorkout(running.sessionId);
    } catch (requestError) {
      setInterruptError(requestError?.message || 'Не удалось прервать тренировку.');
      setInterrupting(false);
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
      setInterrupting(false);
    }
  }

  function closeChoice() {
    if (interrupting) return;
    setChoiceOpen(false);
    setInterruptError('');
  }

  return {
    starting,
    error,
    start,
    runningWorkoutId: running?.scheduledWorkoutId ?? null,
    choice: choiceOpen ? { interrupting, error: interruptError, onInterrupt: interruptAndStart, onClose: closeChoice } : null,
  };
}
