import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buildHistoryRows, formatHistoryDay, formatHistoryShortDate, historyCaption, historyPage } from '../../lib/exerciseHistoryTable.js';
import { historyEditChanges, historyEditRows } from '../../lib/historyEdits.js';
import { amountFieldName, weightFieldName } from '../../lib/setCaptions.js';
import { resultText } from '../../lib/setResult.js';
import { pastWeightUnit, weightUnitLabel } from '../../lib/weightUnits.js';

// Issue #160: «История» is one table that never scrolls. It starts with this many workouts and gives up
// its oldest row while the sheet would have to scroll, down to the minimum.
const HISTORY_ROWS_MAX = 8;
const HISTORY_ROWS_MIN = 3;
// Up to four sets a workout the cells are roomy; a longer one gets smaller type, then loses the arrows.
const historyDensity = (columns) => (columns <= 4 ? undefined : columns === 5 ? 'dense' : columns <= 7 ? 'tight' : 'packed');

// «Лучший подход» breaks only between the result and its date.
const unbroken = (text) => text.replace(/ /g, '\u00a0');

function PencilIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg>; }

// Issue #349: the sets of one past workout as fields. «кг / lbs» says what the weights are written in and
// recounts nothing: «40» typed as pounds and kept as kilograms is put right by the switch alone.
function HistoryEdit({ workout, exercise, shownUnit, onSave, onClose }) {
  const [unit, setUnit] = useState(shownUnit);
  const [rows, setRows] = useState(() => historyEditRows(workout, shownUnit));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (id, field, value) => { setError(''); setRows((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row))); };
  async function save() {
    if (busy) return;
    let changes;
    try { changes = historyEditChanges(workout, rows, { unit, shownUnit, exercise }); } catch (refusal) { setError(refusal.message); return; }
    if (changes.length === 0) { onClose(); return; }
    setBusy(true);
    setError('');
    try { await onSave(changes); onClose(); } catch (failure) { setError(failure?.message || 'Не удалось сохранить изменения.'); setBusy(false); }
  }
  return <div className="history-edit">
    <div className="history-edit-head">
      <strong>{formatHistoryDay(workout.date)}</strong>
      <div className="exercise-unit-toggle history-edit-units" role="group" aria-label="В чём записан вес">
        {['kg', 'lb'].map((option) => <button type="button" key={option} className={unit === option ? 'active' : undefined} aria-pressed={unit === option} disabled={busy} onClick={() => { setError(''); setUnit(option); }}>{weightUnitLabel(option)}</button>)}
      </div>
    </div>
    <div className="history-edit-row head"><span>Подход</span><span>{weightFieldName(exercise, unit)}</span><span>{amountFieldName(exercise)}</span></div>
    <div className="history-edit-sets">
      {rows.map((row) => <div className="history-edit-row" key={row.id}>
        <span>{row.label}</span>
        <input aria-label={`Подход ${row.label}: ${weightFieldName(exercise, unit)}`} inputMode="decimal" enterKeyHint="next" placeholder="—" value={row.weight} disabled={busy} onFocus={(event) => event.currentTarget.select()} onChange={(event) => change(row.id, 'weight', event.target.value)} />
        <input aria-label={`Подход ${row.label}: ${amountFieldName(exercise)}`} inputMode="numeric" enterKeyHint="done" placeholder="—" value={row.reps} disabled={busy} onFocus={(event) => event.currentTarget.select()} onChange={(event) => change(row.id, 'reps', event.target.value)} />
      </div>)}
    </div>
    {error && <p className="history-edit-error" role="alert">{error}</p>}
    <div className="execution-settings-actions">
      <button type="button" disabled={busy} onClick={onClose}>Отмена</button>
      <button type="button" className="primary" disabled={busy} onClick={save}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
    </div>
  </div>;
}

export function HistoryModal({ data, exerciseName, exercise = null, unit, pastUnits, onSaveEdit, onClose }) {
  const cardRef = useRef(null);
  const [size, setSize] = useState(HISTORY_ROWS_MAX);
  const [offset, setOffset] = useState(0);
  // A long note shows two lines; a tap opens it whole.
  const [openNoteId, setOpenNoteId] = useState(null);
  // Issue #349: the workout whose results are being corrected.
  const [editingId, setEditingId] = useState(null);
  // Issue #123: a past workout is shown in the unit kept for it; its row names a unit that is not the current one.
  const unitAt = (doneAt) => pastWeightUnit(pastUnits, doneAt, unit);
  const rows = buildHistoryRows(data?.workouts, unitAt);
  const page = historyPage(rows, offset, size);
  const editing = editingId && (data?.workouts ?? []).find((workout) => workout.id === editingId);
  // The sheet is as high as the screen allows (78dvh). The shell covers the screen, so when its
  // height changes (a browser bar hides, the window is resized) the table is fitted anew.
  const shellRef = useRef(null);
  const [viewport, setViewport] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => { setSize(HISTORY_ROWS_MAX); setViewport(entry.contentRect.height); });
    observer.observe(shellRef.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (card && !editingId && size > HISTORY_ROWS_MIN && card.scrollHeight > card.clientHeight + 1) setSize(size - 1);
  }, [size, viewport, offset, openNoteId, editingId]);
  const closeEdit = () => { setSize(HISTORY_ROWS_MAX); setEditingId(null); };
  const editable = Boolean(onSaveEdit);
  return <div ref={shellRef} className="workout-modal-shell" role="dialog" aria-modal="true">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section ref={cardRef} className={`workout-modal-card history-modal${editing ? ' editing' : ''}`}>
      <div className="workout-modal-head"><div><span>{editing ? 'Изменить результат' : 'История упражнения'}</span><h3>{exerciseName}</h3></div><button type="button" onClick={onClose}>×</button></div>
      {editing ? <HistoryEdit key={editing.id} workout={editing} exercise={exercise} shownUnit={rows.find((row) => row.id === editing.id)?.unit ?? unit} onSave={onSaveEdit} onClose={closeEdit} /> : <>
        {data?.best && <div className="history-best-card"><span>Лучший подход</span><strong>{unbroken(resultText({ ...data.best.result, perImplement: false }, unitAt(data.best.set.completedAt ?? data.best.date)))} · {unbroken(formatHistoryDay(data.best.date))}</strong></div>}
        {rows.length === 0 ? <p className="history-empty">Это упражнение ещё не выполнялось в завершённой тренировке.</p> : <>
          <div className="history-caption">{historyCaption(page.rows, unit)}</div>
          <div className={`history-log${editable ? ' editable' : ''}`} data-density={historyDensity(page.columns)} style={{ '--history-sets': page.columns }}>
            <div className="history-log-row head"><span>Дата</span>{Array.from({ length: page.columns }, (_, index) => <span key={index}>{index + 1}</span>)}{editable && <span />}</div>
            {page.rows.map((row) => {
              // A workout kept only for its note has nothing to correct.
              const Row = editable && row.cells.length ? 'button' : 'div';
              return <div className={`history-log-workout${row.note ? ' noted' : ''}`} key={row.id}><Row className={`history-log-row${row.id === rows[0].id ? ' latest' : ''}`} {...(Row === 'button' ? { type: 'button', 'aria-label': `Изменить результат: ${formatHistoryDay(row.date)}`, onClick: () => setEditingId(row.id) } : {})}>
                <span className="history-log-date">{formatHistoryShortDate(row.date)}{row.unit !== unit && <small>{weightUnitLabel(row.unit)}</small>}</span>
                {row.cells.map((cell) => <span className={cell.grew ? 'grew' : undefined} key={cell.id}><strong>{cell.value}{cell.grew && <i aria-label="больше, чем в прошлый раз">↑</i>}</strong><small>{cell.detail}</small></span>)}
                {Row === 'button' && <span className="history-log-edit"><PencilIcon /></span>}
              </Row>{row.note && <button className={`history-log-note${openNoteId === row.id ? ' open' : ''}`} type="button" aria-label={`Заметка: ${row.note}`} aria-expanded={openNoteId === row.id} onClick={() => { setSize(HISTORY_ROWS_MAX); setOpenNoteId(openNoteId === row.id ? null : row.id); }}><span><i>{row.note}</i></span></button>}</div>;
            })}
          </div>
          {rows.length > size && <div className="history-pager">
            <button type="button" disabled={!page.hasOlder} onClick={() => setOffset(page.offset + size)}>‹ Раньше</button>
            <span>{formatHistoryShortDate(page.rows.at(-1).date)} – {formatHistoryShortDate(page.rows[0].date)}</span>
            <button type="button" disabled={!page.hasNewer} onClick={() => setOffset(Math.max(0, page.offset - size))}>Позже ›</button>
          </div>}
        </>}
      </>}
    </section>
  </div>;
}
