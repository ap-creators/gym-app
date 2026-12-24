import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buildHistoryRows, formatHistoryDay, formatHistoryShortDate, historyCaption, historyPage } from '../../lib/exerciseHistoryTable.js';
import { resultText } from '../../lib/setResult.js';
import { pastWeightUnit, weightUnitLabel } from '../../lib/weightUnits.js';
import '../../workout-exercise-history.css';

// Issue #160: «История» is one table that never scrolls. It starts with this many workouts and gives up
// its oldest row while the sheet would have to scroll, down to the minimum.
const HISTORY_ROWS_MAX = 8;
const HISTORY_ROWS_MIN = 3;
// Up to four sets a workout the cells are roomy; a longer one gets smaller type, then loses the arrows.
const historyDensity = (columns) => (columns <= 4 ? undefined : columns === 5 ? 'dense' : columns <= 7 ? 'tight' : 'packed');

// «Лучший подход» breaks only between the result and its date.
const unbroken = (text) => text.replace(/ /g, '\u00a0');

export function HistoryModal({ data, exerciseName, unit, pastUnits, onClose }) {
  const cardRef = useRef(null);
  const [size, setSize] = useState(HISTORY_ROWS_MAX);
  const [offset, setOffset] = useState(0);
  // A long note shows two lines; a tap opens it whole.
  const [openNoteId, setOpenNoteId] = useState(null);
  // Issue #123: a past workout is shown in the unit kept for it; its row names a unit that is not the current one.
  const unitAt = (doneAt) => pastWeightUnit(pastUnits, doneAt, unit);
  const rows = buildHistoryRows(data?.workouts, unitAt);
  const page = historyPage(rows, offset, size);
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
    if (card && size > HISTORY_ROWS_MIN && card.scrollHeight > card.clientHeight + 1) setSize(size - 1);
  }, [size, viewport, offset, openNoteId]);
  return <div ref={shellRef} className="workout-modal-shell" role="dialog" aria-modal="true">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section ref={cardRef} className="workout-modal-card history-modal">
      <div className="workout-modal-head"><div><span>История упражнения</span><h3>{exerciseName}</h3></div><button type="button" onClick={onClose}>×</button></div>
      {data?.best && <div className="history-best-card"><span>Лучший подход</span><strong>{unbroken(resultText({ ...data.best.result, perImplement: false }, unitAt(data.best.set.completedAt ?? data.best.date)))} · {unbroken(formatHistoryDay(data.best.date))}</strong></div>}
      {rows.length === 0 ? <p className="history-empty">Это упражнение ещё не выполнялось в завершённой тренировке.</p> : <>
        <div className="history-caption">{historyCaption(page.rows, unit)}</div>
        <div className="history-log" data-density={historyDensity(page.columns)} style={{ '--history-sets': page.columns }}>
          <div className="history-log-row head"><span>Дата</span>{Array.from({ length: page.columns }, (_, index) => <span key={index}>{index + 1}</span>)}</div>
          {page.rows.map((row) => <div className={`history-log-workout${row.note ? ' noted' : ''}`} key={row.id}><div className={`history-log-row${row.id === rows[0].id ? ' latest' : ''}`}>
            <span className="history-log-date">{formatHistoryShortDate(row.date)}{row.unit !== unit && <small>{weightUnitLabel(row.unit)}</small>}</span>
            {row.cells.map((cell) => <span className={cell.grew ? 'grew' : undefined} key={cell.id}><strong>{cell.value}{cell.grew && <i aria-label="больше, чем в прошлый раз">↑</i>}</strong><small>{cell.detail}</small></span>)}
          </div>{row.note && <button className={`history-log-note${openNoteId === row.id ? ' open' : ''}`} type="button" aria-label={`Заметка: ${row.note}`} aria-expanded={openNoteId === row.id} onClick={() => { setSize(HISTORY_ROWS_MAX); setOpenNoteId(openNoteId === row.id ? null : row.id); }}><span><i>{row.note}</i></span></button>}</div>)}
        </div>
        {rows.length > size && <div className="history-pager">
          <button type="button" disabled={!page.hasOlder} onClick={() => setOffset(page.offset + size)}>‹ Раньше</button>
          <span>{formatHistoryShortDate(page.rows.at(-1).date)} – {formatHistoryShortDate(page.rows[0].date)}</span>
          <button type="button" disabled={!page.hasNewer} onClick={() => setOffset(Math.max(0, page.offset - size))}>Позже ›</button>
        </div>}
      </>}
    </section>
  </div>;
}
