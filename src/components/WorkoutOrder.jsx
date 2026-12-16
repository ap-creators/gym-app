import { useEffect, useRef, useState } from 'react';
import { localToday } from '../lib/programSchedule.js';
import { doScheduledWorkoutToday, moveScheduledWorkout, skipScheduledWorkouts, undoWorkoutOrder } from '../lib/scheduledWorkoutControls.js';
import { displacedDate, planDate, planDay, plannedIdsByName, plannedNames, singleSkipEffect, todayChoices, todayNotice } from '../lib/workoutOrder.js';
import '../workout-order.css';

// #223: changing the order of the workouts of a running program, shared by the home card and
// the «График» tab: the sheets «Что делаем сегодня?» and «Пропустить», and the message after
// every change, which takes it back with «Вернуть».

const NOTICE_MS = 10_000;

export function OtherWorkoutIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" /></svg>; }

// `reload` reads the changed plan again and is awaited, so the old plan is never shown as the new one.
export function useWorkoutOrder(reload) {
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

  // `describe` turns the answer of the database into the message.
  async function change(request, describe) {
    if (running.current) return false;
    running.current = true;
    setBusy(true); setError(''); setNotice(null);
    try {
      const next = describe(await request());
      await reload();
      setSheet(null); setNotice(next);
      return true;
    } catch (requestError) {
      const text = requestError?.message || 'Не удалось изменить порядок тренировок.';
      // With a sheet open the refusal is read there, otherwise in the place of the message.
      if (sheet) setError(text); else setNotice({ text, failed: true });
      return false;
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
      return change(() => doScheduledWorkoutToday(workout.id, today), (undo) => ({ text: todayNotice(workouts, workout, today), undo }));
    },
    move: (workout, target) => {
      const today = localToday();
      return change(() => moveScheduledWorkout(workout.id, target.id, today), (undo) => ({ text: `«${workout.workoutName}» теперь ${planDay(target.scheduledDate, today)}`, undo }));
    },
    skip: (ids, text) => change(() => skipScheduledWorkouts(ids, localToday()),
      ({ finished, undo }) => (finished ? { text: 'Тренировок больше не осталось, программа завершена' } : { text, undo })),
    undo: () => {
      const arrangement = notice?.undo;
      if (arrangement) change(() => undoWorkoutOrder(arrangement), () => ({ text: 'Вернули как было' }));
    },
    dismiss: () => setNotice(null),
  };
}

function OrderSheet({ title, busy, error, onClose, children }) {
  const card = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    card.current?.focus();
    const escape = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); if (opener?.isConnected) opener.focus?.({ preventScroll: true }); };
  }, []);
  return <div className="workout-order-shell" role="dialog" aria-modal="true" aria-label={title}>
    <button className="workout-order-scrim" type="button" aria-label="Закрыть" disabled={busy} onClick={onClose} />
    <section className="workout-order-sheet" ref={card} tabIndex={-1} aria-busy={busy}>
      <h2>{title}</h2>
      {children}
      {error && <div className="workout-order-error" role="alert">{error}</div>}
    </section>
  </div>;
}

function TodaySheet({ order }) {
  const { workout, workouts } = order.sheet;
  const today = localToday();
  const date = displacedDate(workouts, workout, today);
  const overdue = workout.scheduledDate < today;
  return <OrderSheet title="Что делаем сегодня?" busy={order.busy} error={order.error} onClose={order.close}>
    <p>{overdue ? `«${workout.workoutName}» останется в графике, её можно сделать позже`
      : `«${workout.workoutName}» перейдёт на ${date === today ? 'второе место сегодня' : planDate(date)}`}</p>
    {todayChoices(workouts, workout, today).map((item) => <button key={item.id} className="workout-order-option" type="button" disabled={order.busy}
      onClick={() => order.doToday(item, workouts)}><strong>{item.workoutName}</strong><span>по плану {planDate(item.scheduledDate)}</span></button>)}
    <button className="workout-order-quiet" type="button" disabled={order.busy} onClick={() => order.openSkip(workout, workouts)}>Пропустить «{workout.workoutName}»</button>
  </OrderSheet>;
}

function SkipSheet({ order }) {
  const { workout, workouts } = order.sheet;
  const today = localToday();
  const names = plannedNames(workouts);
  const [forever, setForever] = useState(false);
  const [chosen, setChosen] = useState([workout.workoutName]);
  const nothingLeft = forever && chosen.length === names.length;
  const toggle = (name) => setChosen((list) => (list.includes(name) ? list.filter((item) => item !== name) : [...list, name]));
  const effect = singleSkipEffect(workouts, workout, today);
  function submit() {
    if (forever) order.skip(plannedIdsByName(workouts, chosen), `Убрали до конца программы: ${names.filter((name) => chosen.includes(name)).join(', ')}`);
    else order.skip([workout.id], `«${workout.workoutName}» пропущена, ${effect === 'следующие сдвинутся на её место' ? 'следующие сдвинулись на её место' : 'остальные остались на своих датах'}`);
  }
  return <OrderSheet title={`Пропустить «${workout.workoutName}»?`} busy={order.busy} error={order.error} onClose={order.close}>
    <button className="workout-order-option" type="button" aria-pressed={!forever} disabled={order.busy} onClick={() => setForever(false)}>
      <strong>Только один раз, {planDay(workout.scheduledDate, today)}</strong><span>{effect}</span></button>
    {names.length > 1 && <button className="workout-order-option" type="button" aria-pressed={forever} disabled={order.busy} onClick={() => setForever(true)}>
      <strong>До конца программы</strong><span>отметьте все, которые больше не делаете</span></button>}
    {forever && <div className="workout-order-names">{names.map((name) => <button key={name} type="button" aria-pressed={chosen.includes(name)} disabled={order.busy} onClick={() => toggle(name)}>{name}</button>)}</div>}
    {nothingLeft && <p role="status">Оставьте хотя бы одну тренировку</p>}
    <button className="workout-order-submit" type="button" disabled={order.busy || nothingLeft || (forever && !chosen.length)} onClick={submit}>{order.busy ? 'Сохраняем…' : 'Пропустить'}</button>
  </OrderSheet>;
}

export function WorkoutOrderLayer({ order, noticeAtTop = false }) {
  const { sheet, notice, busy } = order;
  return <>
    {sheet?.kind === 'today' && <TodaySheet order={order} />}
    {sheet?.kind === 'skip' && <SkipSheet key={sheet.workout.id} order={order} />}
    {!sheet && notice && <div className={`workout-order-notice${noticeAtTop ? ' top' : ''}`} role={notice.failed ? 'alert' : 'status'}>
      <span>{notice.text}</span>
      {notice.undo ? <button type="button" disabled={busy} onClick={order.undo}>Вернуть</button>
        : <button type="button" onClick={order.dismiss}>Закрыть</button>}
    </div>}
  </>;
}
