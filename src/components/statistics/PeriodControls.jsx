import { useMemo } from 'react';
import { dateKey, PERIOD_TYPES, periodBounds, shiftPeriod } from '../../lib/statisticsPeriods.js';

export function PeriodControls({ type, anchor, onTypeChange, onAnchorChange }) {
  const bounds = useMemo(() => periodBounds(type, anchor), [type, anchor]);
  const today = dateKey(new Date());
  return <section className="statistics-period-shell" aria-label="Фильтр периода"><div className="statistics-period-type" role="group">{PERIOD_TYPES.map((item) => <button key={item.key} className={type === item.key ? 'active' : ''} type="button" onClick={() => onTypeChange(item.key)}>{item.label}</button>)}</div><div className="statistics-period-nav"><button type="button" aria-label="Предыдущий период" onClick={() => onAnchorChange(shiftPeriod(anchor, type, -1))}>‹</button><button className="statistics-period-label" type="button" onClick={() => onAnchorChange(today)}><strong>{bounds.label.charAt(0).toUpperCase() + bounds.label.slice(1)}</strong><span>к текущему периоду</span></button><button type="button" aria-label="Следующий период" onClick={() => onAnchorChange(shiftPeriod(anchor, type, 1))}>›</button></div></section>;
}
