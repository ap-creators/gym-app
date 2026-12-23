import { useEffect, useRef, useState } from 'react';
import { localToday } from './programSchedule.js';
import { doScheduledWorkoutToday, findRunningWorkout, moveScheduledWorkout, moveWorkoutToDate, skipScheduledWorkouts, undoWorkoutOrder } from './scheduledWorkoutControls.js';
import { discardUnrecordedWorkout, finishActiveWorkout, startWorkout } from './workoutSessions.js';
import { planDate, planDay, todayNotice } from './workoutOrder.js';

// #223: the state behind changing the order of the workouts of a running program. The sheets and
// the message that show it are in components/WorkoutOrder.jsx; the home card and the «График» tab
// share both. While a workout of the program goes on, the rest of the plan changes as usual; only
// «Сделать сегодня» offers to finish it first (#293).

const NOTICE_MS = 10_000;

// `reload` reads the changed plan again and is awaited, so the old plan is never shown as the new one.
// `onOpenWorkout` opens a workout: the one going on, or the one started after it (#293).
export function useWorkoutOrder(reload, { onOpenWorkout } = {}) {
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const running = useRef(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // `describe` turns the answer of the database into the message. `next` is the workout the person
  // wants to do today, if that is the change, and `workouts` the plan it is chosen from (#293).
  async function change(request, describe, { workouts = [], next = null } = {}) {
    if (running.current) return false;
    running.current = true;
    setBusy(true); setError(''); setNotice(null);
    const offerToFinish = (going) => setSheet({ kind: 'running', running: going, next, retry: () => change(request, describe, { workouts, next }) });
    try {
      const going = next ? await findRunningWorkout() : null;
      if (going && workouts.some((item) => item.id === going.id)) { offerToFinish(going); return false; }
      const result = describe(await request());
      await reload();
      setSheet(null); setNotice(result);
      return true;
    } catch (requestError) {
      // The workout began elsewhere after this screen read the plan, or the server is older.
      const going = requestError?.code === 'workout-running' ? await findRunningWorkout() : null;
      if (going) { offerToFinish(going); return false; }
      const text = requestError?.message || 'Не удалось изменить порядок тренировок.';
      // With a sheet open the refusal is read there, otherwise in the place of the message.
      if (sheet) setError(text); else setNotice({ text, failed: true });
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  // «Завершить»: the workout going on is finished with the sets it has, then what was asked is done.
  // One with no set recorded is not saved at all: it goes back to the plan (the owner's rule, #293).
  // The workout chosen for today is also started and opened at once.
  async function finishFirst() {
    if (running.current || sheet?.kind !== 'running') return;
    const { running: going, next, retry } = sheet;
    running.current = true;
    setBusy(true); setError('');
    let discarded;
    try {
      discarded = await discardUnrecordedWorkout(going.id);
      if (!discarded) await finishActiveWorkout(going.id);
    } catch (finishError) {
      setError(finishError?.message || 'Не удалось завершить тренировку.');
      running.current = false; setBusy(false);
      return;
    }
    if (!next) { running.current = false; setBusy(false); await retry(); return; }
    try {
      await doScheduledWorkoutToday(next.id, localToday());
      // A start that fails still opens the workout: «Начать» is there.
      await startWorkout(next.id).catch(() => null);
      setSheet(null);
      onOpenWorkout?.(next.id);
    } catch (todayError) {
      await reload().catch(() => {});
      setSheet(null);
      setNotice({ text: `«${going.workoutName}» ${discarded ? 'вернулась в план' : 'завершена'}. ${todayError?.message || 'Не удалось поставить тренировку на сегодня.'}`, failed: true });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return {
    sheet, busy, error, notice,
    openToday: (workout, workouts) => { setError(''); setNotice(null); setSheet({ kind: 'today', workout, workouts }); },
    openSkip: (workout, workouts) => { setError(''); setNotice(null); setSheet({ kind: 'skip', workout, workouts }); },
    close: () => { if (!running.current) { setSheet(null); setError(''); } },
    doToday: (workout, workouts) => {
      const today = localToday();
      return change(() => doScheduledWorkoutToday(workout.id, today), (undo) => ({ text: todayNotice(workouts, workout, today), undo }), { workouts, next: workout });
    },
    move: (workout, target) => {
      const today = localToday();
      return change(() => moveScheduledWorkout(workout.id, target.id, today), (undo) => ({ text: `«${workout.workoutName}» теперь ${planDay(target.scheduledDate, today)}`, undo }));
    },
    // #292: «Перенести на другую дату» of the «График» tab, `scope` is 'single' or 'tail'.
    reschedule: (workout, date, scope) => change(() => moveWorkoutToDate(workout.id, date, scope, localToday()),
      (undo) => ({ text: scope === 'tail' ? `Перенесли с ${planDate(date)}: «${workout.workoutName}» и все оставшиеся` : `Перенесли на ${planDate(date)}: «${workout.workoutName}»`, undo })),
    skip: (ids, text) => change(() => skipScheduledWorkouts(ids, localToday()),
      ({ finished, undo }) => (finished ? { text: 'Тренировок больше не осталось, программа завершена' } : { text, undo })),
    undo: () => {
      const arrangement = notice?.undo;
      if (arrangement) change(() => undoWorkoutOrder(arrangement), () => ({ text: 'Вернули как было' }));
    },
    finishFirst,
    backToRunning: () => { if (running.current || sheet?.kind !== 'running') return; const { id } = sheet.running; setSheet(null); onOpenWorkout?.(id); },
    dismiss: () => setNotice(null),
  };
}
