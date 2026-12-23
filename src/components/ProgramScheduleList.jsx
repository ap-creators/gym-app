import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { formatExerciseCount } from '../lib/formatRussianCount.js';
import { appBox, appHeight, appPoint } from '../lib/portraitLock.js';
import { hasLaterHistory, isAllowedStartDate, localToday, scheduleRowStatus, startDateHint } from '../lib/programSchedule.js';
import { moveInQueue, planDate, workoutQueue } from '../lib/workoutOrder.js';
import { useChanged } from '../lib/useChanged.js';
import '../program-schedule-list.css';

const DAY_FORMAT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric' });
const MONTH_FORMAT = new Intl.DateTimeFormat('ru-RU', { month: 'short' });
// How close to the edge of the scrolling area a dragged row starts scrolling it, and how fast.
const SCROLL_EDGE = 56;
const SCROLL_STEP = 10;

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
// The workouts still to do are always dragged by their grips (#223): the dates
// stay and the workouts move along them. The ones that are done or skipped
// stand folded above.
// «Перенести на другую дату» (#292): the date first, then «Только эту тренировку» or «Эту и все
// оставшиеся». Nothing moves until that answer; the last workout of the plan has nothing after
// it, so its date is saved at once.
export function ProgramScheduleList({ workouts, isCycle, scheduleMode, orderBusy = false, onOpenResult, onMarkComplete, onReschedule, onMove, onDoToday, onSkip, onReturn }) {
  const today = localToday();
  const [openId, setOpenId] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const [panel, setPanel] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // The dragged row: { id, offset, to, height }. Once dropped it is `settled`:
  // the rows hold their new places until the plan comes back rearranged.
  const [drag, setDrag] = useState(null);
  const dragState = useRef(null);
  const rowNodes = useRef(new Map());
  const busy = saving || orderBusy;
  const hint = startDateHint(scheduleMode);
  const queue = workoutQueue(workouts, today);
  const past = workouts.filter((item) => item.status !== 'scheduled');
  const overdue = workouts.filter((item) => item.status === 'scheduled' && !queue.includes(item));
  const rows = [...past, ...overdue, ...queue];
  const queueOrder = queue.map((item) => item.id).join(' ');
  // A settled preview belongs to the order it was dropped in: the new plan shows without it.
  const preview = drag && (!drag.settled || drag.order === queueOrder) ? drag : null;
  const from = preview ? queue.findIndex((item) => item.id === preview.id) : -1;
  const arranged = from >= 0 ? moveInQueue(queue, from, preview.to) : queue;

  useEffect(() => () => cancelAnimationFrame(dragState.current?.frame), []);
  // The plan came back rearranged: the open row has done its work.
  const orderChanged = useChanged(queueOrder);
  if (orderChanged) { setOpenId(null); setPanel(null); }

  function toggle(item) {
    if (busy) return;
    setOpenId(openId === item.id ? null : item.id);
    setPanel(null); setError('');
  }

  async function submitReschedule(item, scope) {
    if (busy || !rescheduleDate) return;
    if (rescheduleDate < today) { setError('Новая дата не может быть в прошлом.'); return; }
    // The rhythm of the program binds the rest of the plan, not one workout moved by hand.
    if (scope === 'tail' && !isAllowedStartDate(rescheduleDate, scheduleMode)) { setError(hint); return; }
    setSaving(true); setError('');
    try {
      // The answer and a refusal are said by the message with «Вернуть»; a refusal leaves the row open.
      if (await onReschedule(item, rescheduleDate, scope) !== false) { setPanel(null); setOpenId(null); }
    } catch (actionError) {
      setError(actionError?.message || 'Не удалось перенести тренировку.');
    } finally {
      setSaving(false);
    }
  }

  async function submitReturn(item) {
    if (busy) return;
    setSaving(true); setError('');
    try {
      await onReturn(item);
      setOpenId(null);
    } catch (actionError) {
      setError(actionError?.message || 'Не удалось вернуть тренировку.');
    } finally {
      setSaving(false);
    }
  }

  async function submitMove(item, target) {
    try { await onMove(item, target); } finally { setDrag(null); }
  }

  // Where the dragged row is now and which place it would take. Places are the
  // ones measured when the drag began: the preview moves rows, and a moved row
  // must not change the answer.
  function trackDrag() {
    const state = dragState.current;
    if (!state) return;
    const offset = state.pointerY - state.startY + state.scroller.scrollTop - state.startScroll;
    const own = state.places[state.from];
    let to = state.from;
    state.places.forEach((place, index) => {
      const middle = (place.top + place.bottom) / 2;
      if (index > state.from && own.bottom + offset > middle) to = index;
      if (index < state.from && own.top + offset < middle) to = Math.min(to, index);
    });
    state.to = to;
    setDrag({ id: state.item.id, offset, to, height: state.height });
  }

  // A long plan does not fit the screen: near its edge the list scrolls under the row.
  function scrollWhileDragging() {
    const state = dragState.current;
    if (!state) return;
    const box = appBox(state.scroller);
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, appHeight());
    const step = state.pointerY < top + SCROLL_EDGE ? -SCROLL_STEP : state.pointerY > bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
    // A finger that only pressed a grip near the edge has not asked for anything yet.
    if (step && state.moved) { state.scroller.scrollTop += step; trackDrag(); }
    state.frame = requestAnimationFrame(scrollWhileDragging);
  }

  function startDrag(event, item) {
    if (busy || dragState.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    // The grip keeps getting the pointer after the finger leaves it. A pointer
    // that is already gone cannot be captured; the drag then just ends.
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* nothing to capture */ }
    const scroller = scrollParent(event.currentTarget);
    // Rows are measured by their heads: an open row closes as the drag begins.
    flushSync(() => { setOpenId(null); setPanel(null); setError(''); });
    const places = queue.map((candidate) => {
      const box = appBox(rowNodes.current.get(candidate.id));
      return { top: box.top, bottom: box.bottom };
    });
    const index = queue.findIndex((candidate) => candidate.id === item.id);
    const gap = places.length > 1 ? places[1].top - places[0].bottom : 0;
    const finger = appPoint(event).y;
    dragState.current = { item, queue, from: index, to: index, places, height: places[index].bottom - places[index].top + gap, pointerId: event.pointerId, startY: finger, pointerY: finger, scroller, startScroll: scroller.scrollTop, moved: false, frame: 0 };
    dragState.current.frame = requestAnimationFrame(scrollWhileDragging);
    setDrag({ id: item.id, offset: 0, to: index, height: 0 });
  }

  function moveDrag(event) {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    state.pointerY = appPoint(event).y;
    if (Math.abs(state.pointerY - state.startY) > 6) state.moved = true;
    trackDrag();
  }

  function endDrag(event, drop) {
    const state = dragState.current;
    if (!state || event.pointerId !== state.pointerId) return;
    cancelAnimationFrame(state.frame);
    dragState.current = null;
    if (!drop || state.to === state.from) { setDrag(null); return; }
    // Every row stays where the preview put it while the new order is saved.
    const offset = state.to > state.from
      ? state.places[state.to].bottom - state.places[state.from].bottom
      : state.places[state.to].top - state.places[state.from].top;
    setDrag({ id: state.item.id, offset, to: state.to, height: state.height, settled: true, order: queueOrder });
    submitMove(state.item, state.queue[state.to]);
  }

  // Without a pointer: the arrows move the workout by one place.
  async function moveWithArrow(event, item) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const target = queue[queue.findIndex((candidate) => candidate.id === item.id) + (event.key === 'ArrowUp' ? -1 : 1)];
    if (busy || !target) return;
    await submitMove(item, target);
    rowNodes.current.get(item.id)?.querySelector('.owned-schedule-row-grip')?.focus();
  }

  return <ol className={`owned-schedule-list${preview && !preview.settled ? ' dragging' : ''}`} aria-label="График тренировок">
    {past.length > 0 && <li className="owned-schedule-past">
      <button type="button" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
        <span>Выполненные и пропущенные: {past.length}</span><ChevronIcon />
      </button>
    </li>}
    {rows.map((item) => {
      if (item.status !== 'scheduled' && !showPast) return null;
      const status = scheduleRowStatus(item, today);
      const actionable = item.status === 'scheduled';
      const expandable = actionable || item.status === 'completed' || item.status === 'skipped';
      const open = expandable && openId === item.id;
      const laterHistory = actionable && hasLaterHistory(workouts, item);
      // Something still to do after this workout: only then «все оставшиеся» differs from «только эту».
      const hasRest = actionable && workouts.some((other) => other.status === 'scheduled' && other.sequenceNumber > item.sequenceNumber);
      const place = queue.indexOf(item);
      const movable = place >= 0 && queue.length > 1;
      const dragging = preview?.id === item.id;
      const shift = !preview || dragging || place < 0 ? 0
        : place > from && place <= preview.to ? -preview.height : place < from && place >= preview.to ? preview.height : 0;
      // While a row is dragged every row already shows the date it will get.
      const scheduledDate = place >= 0 ? queue[arranged.indexOf(item)].scheduledDate : item.scheduledDate;
      const isToday = actionable && scheduledDate === today;
      const date = scheduledDate ? new Date(`${scheduledDate}T12:00:00`) : null;
      const bodyId = `owned-schedule-row-${item.id}`;
      const rowClass = ['owned-schedule-row', `status-${status.key}`, isToday && 'today', open && 'open',
        dragging && 'dragging', preview?.settled && 'settling'].filter(Boolean).join(' ');
      const head = <>
        <span className="owned-schedule-row-date">{date
          ? <><strong>{DAY_FORMAT.format(date)}</strong><small>{MONTH_FORMAT.format(date)}</small></>
          : <strong>№ {item.sequenceNumber}</strong>}</span>
        <span className="owned-schedule-row-copy">
          <strong>{item.workoutName}</strong>
          <span className="owned-schedule-row-meta">
            {status.label && <span className="owned-schedule-row-status">{status.label}</span>}
            {isToday && <span className="owned-schedule-row-status">Сегодня</span>}
            <span>{isCycle ? `Цикл ${item.cycleNumber ?? 1}` : `Этап ${item.weekNumber}`}</span>
            <span>{formatExerciseCount((item.exercises ?? []).length)}</span>
          </span>
        </span>
        {!movable && expandable && <ChevronIcon />}
      </>;
      return <li key={item.id} ref={(node) => { if (node) rowNodes.current.set(item.id, node); else rowNodes.current.delete(item.id); }}
        className={rowClass} style={dragging || shift ? { transform: `translateY(${dragging ? preview.offset : shift}px)` } : undefined}>
        <div className={`owned-schedule-row-line${movable ? ' movable' : ''}`}>
          {expandable
            ? <button type="button" className="owned-schedule-row-head" aria-expanded={open} aria-controls={bodyId} onClick={() => toggle(item)}>{head}</button>
            : <div className="owned-schedule-row-head">{head}</div>}
          {movable && <button type="button" className="owned-schedule-row-grip" aria-disabled={busy || undefined}
            aria-label={`Переместить «${item.workoutName}» на другую дату. Стрелки вверх и вниз двигают на одно место.`}
            onPointerDown={(event) => startDrag(event, item)} onPointerMove={moveDrag}
            onPointerUp={(event) => endDrag(event, true)} onPointerCancel={(event) => endDrag(event, false)} onLostPointerCapture={(event) => endDrag(event, false)}
            onKeyDown={(event) => moveWithArrow(event, item)}><GripIcon /></button>}
        </div>
        {open && <div className="owned-schedule-row-body" id={bodyId}>
          {item.status === 'completed' && <button type="button" className="owned-schedule-action" onClick={() => onOpenResult(item)}>Посмотреть / изменить веса</button>}
          {item.status === 'skipped' && <>
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => submitReturn(item)}>Вернуть на сегодня</button>
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => onMarkComplete(item)}>Отметить выполненной</button>
          </>}
          {actionable && panel === null && <>
            <div className={`owned-schedule-action-pair${isToday ? ' single' : ''}`}>
              {!isToday && <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => onDoToday(item)}>Сделать сегодня</button>}
              <button type="button" className="owned-schedule-action danger" disabled={busy} onClick={() => onSkip(item)}>Пропустить</button>
            </div>
            {!laterHistory && <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => { setRescheduleDate(item.scheduledDate < today ? today : item.scheduledDate); setPanel('reschedule'); setError(''); }}>Перенести на другую дату</button>}
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => onMarkComplete(item)}>Отметить выполненной</button>
            {laterHistory && <p className="owned-schedule-note">Перенести на другую дату нельзя: после этой тренировки уже есть выполненная.</p>}
          </>}
          {actionable && panel === 'reschedule' && !laterHistory && <div className="owned-schedule-confirm">
            <label><span>Новая дата</span><input type="date" min={today} value={rescheduleDate} onChange={(event) => { setRescheduleDate(event.target.value); setError(''); }} /></label>
            <div className="owned-schedule-action-pair">
              <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => setPanel(null)}>Отмена</button>
              {!hasRest
                ? <button type="button" className="owned-schedule-action primary" disabled={busy || !rescheduleDate || rescheduleDate === item.scheduledDate} onClick={() => submitReschedule(item, 'single')}>{busy ? 'Переносим…' : 'Сохранить'}</button>
                : <button type="button" className="owned-schedule-action primary" disabled={busy || !rescheduleDate || rescheduleDate === item.scheduledDate} onClick={() => { setError(''); setPanel('scope'); }}>Продолжить</button>}
            </div>
          </div>}
          {actionable && panel === 'scope' && !laterHistory && <div className="owned-schedule-confirm">
            <strong>Что подвинуть на {planDate(rescheduleDate)}?</strong>
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => submitReschedule(item, 'single')}>Только эту тренировку</button>
            <button type="button" className="owned-schedule-action" disabled={busy} onClick={() => submitReschedule(item, 'tail')}>Эту и все оставшиеся</button>
            <button type="button" className="owned-schedule-action quiet" disabled={busy} onClick={() => { setError(''); setPanel('reschedule'); }}>{busy ? 'Переносим…' : '← Изменить дату'}</button>
          </div>}
          {error && <div className="owned-schedule-error" role="alert">{error}</div>}
        </div>}
      </li>;
    })}
  </ol>;
}
