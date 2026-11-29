import { useEffect, useRef, useState } from 'react';
import { formatExerciseCount } from '../lib/formatRussianCount.js';
import { appBox, appHeight, appPoint } from '../lib/portraitLock.js';
import { canSwapWorkout, hasLaterHistory, isAllowedStartDate, localToday, nearestScheduledWorkoutId, scheduleRowStatus, startDateHint } from '../lib/programSchedule.js';
import '../program-schedule-list.css';

const DAY_FORMAT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric' });
const MONTH_FORMAT = new Intl.DateTimeFormat('ru-RU', { month: 'short' });
// How close to the edge of the scrolling area a dragged row starts scrolling it, and how fast.
const SCROLL_EDGE = 56;
const SCROLL_STEP = 10;
// A row is the target while the finger is over it or this close to it: the gap between two rows belongs to the nearer one.
const TARGET_REACH = 12;

function ChevronIcon() { return <svg className="owned-schedule-row-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>; }
function GripIcon() { return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>; }

// The nearest ancestor that scrolls: a dragged row moves with it.
function scrollParent(element) {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
}

// The «График» tab of a running program: every scheduled workout is one row
// of one list. The row shows the date, the name and the status; its actions
// open under it, one row at a time (#119).
// With `reordering` the rows are closed and a workout still to do is dragged
// by its grip onto another one: the two trade places, the rest stay.
export function ProgramScheduleList({ workouts, isCycle, scheduleMode, reordering = false, onOpenResult, onMarkComplete, onReschedule, onSwap, onSkip }) {
  const today = localToday();
  // undefined: the user has not chosen a row yet, so the nearest workout is open.
  const [chosenId, setChosenId] = useState(undefined);
  const [panel, setPanel] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The dragged row: { id, offset, targetId, targetOffset }. Once dropped it is
  // `settled`: both rows hold their new places until the plan comes back swapped.
  const [drag, setDrag] = useState(null);
  const dragState = useRef(null);
  const rowNodes = useRef(new Map());
  const openId = chosenId === undefined ? nearestScheduledWorkoutId(workouts) : chosenId;
  const hint = startDateHint(scheduleMode);
  const swappable = reordering ? workouts.filter((item) => canSwapWorkout(item, today)) : [];
  const swapOrder = swappable.map((item) => item.id).join(' ');
  // A settled preview belongs to the order it was dropped in: the swapped plan shows without it.
  const preview = drag && (!drag.settled || drag.order === swapOrder) ? drag : null;
  const previewTarget = preview?.targetId ? swappable.find((item) => item.id === preview.targetId) : null;
  const previewSource = previewTarget ? swappable.find((item) => item.id === preview.id) : null;

  useEffect(() => { setPanel(null); setError(''); }, [reordering]);
  useEffect(() => () => cancelAnimationFrame(dragState.current?.frame), []);

  function toggle(item) {
    if (busy) return;
    setChosenId(openId === item.id ? null : item.id);
    setPanel(null); setError('');
  }

  async function submitReschedule(item) {
    if (busy || !rescheduleDate) return;
    if (rescheduleDate < today) { setError('Новая дата не может быть в прошлом.'); return; }
    if (!isAllowedStartDate(rescheduleDate, scheduleMode)) { setError(hint); return; }
    setBusy(true); setError('');
    try {
      await onReschedule(item, rescheduleDate);
      setPanel(null);
    } catch (actionError) {
      setError(actionError?.message || 'Не удалось перенести тренировку.');
    } finally {
      setBusy(false);
    }
  }

  async function submitSkip(item) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await onSkip(item);
      // The skipped row has nothing left to do: open the next workout instead.
      setPanel(null); setChosenId(undefined);
    } catch (actionError) {
      setError(actionError?.message || 'Не удалось пропустить тренировку.');
    } finally {
      setBusy(false);
    }
  }

  async function submitSwap(item, target) {
    if (busy || !target) return;
    setBusy(true); setError('');
    try {
      await onSwap(item, target);
    } catch (actionError) {
      setError(actionError?.message || 'Не удалось поменять тренировки местами.');
    } finally {
      setBusy(false); setDrag(null);
    }
  }

  // Where the dragged row is now and which workout lies under the finger. That
  // workout is shown in the place the dragged one left, so the list reads as it
  // will after the drop. Places are the ones measured when the drag began: the
  // preview moves rows, and a moved row must not stop being the target.
  function trackDrag() {
    const state = dragState.current;
    if (!state) return;
    const scrolled = state.scroller.scrollTop - state.startScroll;
    const pointer = state.pointerY + scrolled;
    const distance = (candidate) => {
      const place = state.places.get(candidate.id);
      return Math.max(place.top - pointer, pointer - place.bottom, 0);
    };
    const nearest = state.candidates.reduce((best, candidate) => (distance(candidate) < distance(best) ? candidate : best));
    const target = nearest.id !== state.item.id && distance(nearest) <= TARGET_REACH ? nearest : null;
    state.target = target;
    setDrag({
      id: state.item.id, offset: state.pointerY - state.startY + scrolled, targetId: target?.id ?? null,
      targetOffset: target ? state.places.get(state.item.id).top - state.places.get(target.id).top : 0,
    });
  }

  // A long plan does not fit the screen: near its edge the list scrolls under the row.
  function scrollWhileDragging() {
    const state = dragState.current;
    if (!state) return;
    const box = appBox(state.scroller);
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, appHeight());
    const step = state.pointerY < top + SCROLL_EDGE ? -SCROLL_STEP : state.pointerY > bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
    if (step) { state.scroller.scrollTop += step; trackDrag(); }
    state.frame = requestAnimationFrame(scrollWhileDragging);
  }

  function startDrag(event, item) {
    if (busy || dragState.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    // The grip keeps getting the pointer after the finger leaves it. A pointer
    // that is already gone cannot be captured; the drag then just ends.
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* nothing to capture */ }
    const scroller = scrollParent(event.currentTarget);
    const places = new Map(swappable.map((candidate) => {
      const box = appBox(rowNodes.current.get(candidate.id));
      return [candidate.id, { top: box.top, bottom: box.bottom }];
    }));
    const finger = appPoint(event).y;
    dragState.current = { item, candidates: swappable, places, pointerId: event.pointerId, startY: finger, pointerY: finger, scroller, startScroll: scroller.scrollTop, target: null, frame: 0 };
    dragState.current.frame = requestAnimationFrame(scrollWhileDragging);
    setDrag({ id: item.id, offset: 0, targetId: null, targetOffset: 0 });
  }

  function moveDrag(event) {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    state.pointerY = appPoint(event).y;
    trackDrag();
  }

  function endDrag(event, drop) {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    cancelAnimationFrame(state.frame);
    dragState.current = null;
    if (!drop || !state.target) { setDrag(null); return; }
    // Both rows stay where the preview put them while the swap is saved.
    const offset = state.places.get(state.target.id).top - state.places.get(state.item.id).top;
    setDrag({ id: state.item.id, offset, targetId: state.target.id, targetOffset: -offset, settled: true, order: swapOrder });
    submitSwap(state.item, state.target);
  }

  // Without a pointer: the arrows swap the workout with the one before or after it.
  function swapWithArrow(event, item) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const index = swappable.findIndex((candidate) => candidate.id === item.id);
    submitSwap(item, swappable[index + (event.key === 'ArrowUp' ? -1 : 1)]);
  }

  return <ol className={`owned-schedule-list${reordering ? ' reordering' : ''}${preview && !preview.settled ? ' dragging' : ''}`} aria-label="График тренировок">
    {reordering && error && <li className="owned-schedule-error" role="alert">{error}</li>}
    {workouts.map((item) => {
      const status = scheduleRowStatus(item, today);
      const actionable = item.status === 'scheduled';
      const expandable = actionable || item.status === 'completed';
      const open = !reordering && expandable && openId === item.id;
      const laterHistory = actionable && hasLaterHistory(workouts, item);
      const movable = swappable.length > 1 && swappable.includes(item);
      const dragging = preview?.id === item.id;
      const swapTarget = previewTarget?.id === item.id;
      // In the preview of a swap each of the two rows already shows the date it will get.
      const scheduledDate = previewTarget && dragging ? previewTarget.scheduledDate : swapTarget ? previewSource.scheduledDate : item.scheduledDate;
      const date = scheduledDate ? new Date(`${scheduledDate}T12:00:00`) : null;
      const bodyId = `owned-schedule-row-${item.id}`;
      const rowClass = ['owned-schedule-row', `status-${status.key}`, open && 'open', reordering && !movable && 'locked',
        dragging && 'dragging', swapTarget && 'swap-target', preview?.settled && (dragging || swapTarget) && 'swapping'].filter(Boolean).join(' ');
      const head = <>
        <span className="owned-schedule-row-date">{date
          ? <><strong>{DAY_FORMAT.format(date)}</strong><small>{MONTH_FORMAT.format(date)}</small></>
          : <strong>№ {item.sequenceNumber}</strong>}</span>
        <span className="owned-schedule-row-copy">
          <strong>{item.workoutName}</strong>
          <span className="owned-schedule-row-meta">
            {status.label && <span className="owned-schedule-row-status">{status.label}</span>}
            <span>{isCycle ? `Цикл ${item.cycleNumber ?? 1}` : `Этап ${item.weekNumber}`}</span>
            <span>{formatExerciseCount((item.exercises ?? []).length)}</span>
          </span>
        </span>
        {!reordering && expandable && <ChevronIcon />}
        {movable && <button type="button" className="owned-schedule-row-grip" disabled={busy}
          aria-label={`Перетащить «${item.workoutName}» на другую тренировку, чтобы поменять их местами. Стрелки вверх и вниз меняют с соседней.`}
          onPointerDown={(event) => startDrag(event, item)} onPointerMove={moveDrag}
          onPointerUp={(event) => endDrag(event, true)} onPointerCancel={(event) => endDrag(event, false)} onLostPointerCapture={(event) => endDrag(event, false)}
          onKeyDown={(event) => swapWithArrow(event, item)}><GripIcon /></button>}
      </>;
      return <li key={item.id} ref={(node) => { if (node) rowNodes.current.set(item.id, node); else rowNodes.current.delete(item.id); }}
        className={rowClass} style={dragging || swapTarget ? { transform: `translateY(${dragging ? preview.offset : preview.targetOffset}px)` } : undefined}>
        {expandable && !reordering
          ? <button type="button" className="owned-schedule-row-head" aria-expanded={open} aria-controls={bodyId} onClick={() => toggle(item)}>{head}</button>
          : <div className="owned-schedule-row-head">{head}</div>}
        {open && <div className="owned-schedule-row-body" id={bodyId}>
          {item.status === 'completed' && <button type="button" className="owned-schedule-action" onClick={() => onOpenResult(item)}>Посмотреть / изменить веса</button>}
          {actionable && panel === null && <>
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => onMarkComplete(item)}>Отметить выполненной</button>
            <div className={`owned-schedule-action-pair${laterHistory ? ' single' : ''}`}>
              {!laterHistory && <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => { setRescheduleDate(item.scheduledDate < today ? today : item.scheduledDate); setPanel('reschedule'); setError(''); }}>Перенести</button>}
              <button type="button" className="owned-schedule-action danger" disabled={busy} onClick={() => { setPanel('skip'); setError(''); }}>Пропустить</button>
            </div>
            {laterHistory && <p className="owned-schedule-note">Перенос недоступен: после этой тренировки уже сохранён результат. Её можно только пропустить.</p>}
          </>}
          {actionable && panel === 'reschedule' && !laterHistory && <div className="owned-schedule-confirm">
            <label><span>Новая дата</span><input type="date" min={today} value={rescheduleDate} onChange={(event) => { setRescheduleDate(event.target.value); setError(''); }} /></label>
            {hint && <small>{hint}</small>}
            <p>Эта и все следующие невыполненные тренировки будут пересчитаны по ритму программы.</p>
            <div className="owned-schedule-action-pair">
              <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => setPanel(null)}>Отмена</button>
              <button type="button" className="owned-schedule-action primary" disabled={busy || !rescheduleDate || !isAllowedStartDate(rescheduleDate, scheduleMode)} onClick={() => submitReschedule(item)}>{busy ? 'Переносим…' : 'Сохранить'}</button>
            </div>
          </div>}
          {actionable && panel === 'skip' && <div className="owned-schedule-confirm">
            <strong>Пропустить тренировку?</strong>
            <p>Она останется в истории со статусом «Пропущена». Остальные даты не изменятся.</p>
            <div className="owned-schedule-action-pair">
              <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => setPanel(null)}>Отмена</button>
              <button type="button" className="owned-schedule-action danger" disabled={busy} onClick={() => submitSkip(item)}>{busy ? 'Пропускаем…' : 'Да, пропустить'}</button>
            </div>
          </div>}
          {error && <div className="owned-schedule-error" role="alert">{error}</div>}
        </div>}
      </li>;
    })}
  </ol>;
}
