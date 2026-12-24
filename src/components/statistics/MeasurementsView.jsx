import { useMemo, useState } from 'react';
import { formatDate, formatWeight } from '../../lib/statisticsFormat.js';
import { MEASUREMENT_FIELDS } from '../../lib/statisticsOptions.js';
import { dateKey, inBounds } from '../../lib/statisticsPeriods.js';
import { ScaledTrendChart } from '../StatisticsTrendChart.jsx';
import { FavoriteButton } from './StatisticsCards.jsx';

export function MeasurementsView({ measurements, bounds, onSave, favorites, onToggle }) {
  const emptyDraft = () => ({ date: dateKey(new Date()), ...Object.fromEntries(MEASUREMENT_FIELDS.map((field) => [field.key, ''])) });
  const [draft, setDraft] = useState(emptyDraft);
  const [activeField, setActiveField] = useState('weight');
  const filtered = useMemo(() => measurements.filter((item) => inBounds(item.date, bounds)).sort((a, b) => a.date.localeCompare(b.date)), [measurements, bounds]);
  const activeConfig = MEASUREMENT_FIELDS.find((field) => field.key === activeField) || MEASUREMENT_FIELDS[0];
  function submit(event) {
    event.preventDefault();
    const hasValue = MEASUREMENT_FIELDS.some((field) => Number(draft[field.key]) > 0);
    if (!draft.date || !hasValue) return;
    const record = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date: draft.date };
    MEASUREMENT_FIELDS.forEach((field) => { record[field.key] = draft[field.key] === '' ? null : Number(draft[field.key]); });
    onSave([...measurements, record].sort((a, b) => a.date.localeCompare(b.date)));
    setDraft((current) => ({ ...emptyDraft(), date: current.date }));
  }
  return <><section className="statistics-section statistics-measurement-entry"><div className="statistics-section-head"><div><span>Новая запись</span><h2>Добавить замеры</h2></div></div><form className="statistics-measurement-form" onSubmit={submit}><label className="statistics-field wide"><span>Дата</span><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>{MEASUREMENT_FIELDS.map((field) => <label className="statistics-field" key={field.key}><span>{field.label}, {field.unit}</span><input inputMode="decimal" value={draft[field.key]} onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value.replace(',', '.') })} placeholder={field.unit === 'кг' ? '72.4' : '80'} /></label>)}<button className="statistics-primary-action wide" type="submit">Сохранить замеры</button></form></section><section className="statistics-section"><div className="statistics-section-head"><div><span>Динамика</span><h2>{activeConfig.label}</h2></div><div className="statistics-section-head-actions"><small>{activeConfig.unit}</small><FavoriteButton id={`measurements.${activeConfig.key}`} favorites={favorites} onToggle={onToggle} label={activeConfig.label} /></div></div><div className="statistics-measurement-selector">{MEASUREMENT_FIELDS.map((field) => <button type="button" className={activeField === field.key ? 'active' : ''} key={field.key} onClick={() => setActiveField(field.key)}>{field.label}</button>)}</div><ScaledTrendChart records={filtered} field={activeConfig.key} label={activeConfig.label} unit={activeConfig.unit} /></section><section className="statistics-section"><div className="statistics-section-head"><div><span>История</span><h2>Замеры</h2></div><small>{filtered.length}</small></div>{filtered.length === 0 ? <p className="statistics-muted">Замеров пока нет.</p> : <div className="statistics-measurement-history">{[...filtered].reverse().map((item) => <article key={item.id}><div><strong>{formatDate(item.date, true)}</strong><span>{item.weight ? `${formatWeight(item.weight)} кг` : 'Вес —'}</span></div><div className="statistics-measurement-values">{MEASUREMENT_FIELDS.filter((field) => field.key !== 'weight').map((field) => <span key={field.key}>{field.label} <b>{item[field.key] || '—'}</b></span>)}</div><button type="button" onClick={() => onSave(measurements.filter((record) => record.id !== item.id))}>Удалить</button></article>)}</div>}</section></>;
}
