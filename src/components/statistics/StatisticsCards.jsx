import { formatCompactDuration, formatDuration, formatVolume } from '../../lib/statisticsFormat.js';

export function FavoriteButton({ id, favorites, onToggle, label = 'показатель' }) {
  const active = favorites.includes(id);
  return <button className={`statistics-favorite-button${active ? ' active' : ''}`} type="button" aria-label={`${active ? 'Убрать' : 'Добавить'} ${label} ${active ? 'из избранного' : 'в избранное'}`} onClick={() => onToggle(id)}>{active ? '♥' : '♡'}</button>;
}

export function ExerciseProgress({ record }) {
  const points = record.points.slice(-8);
  const max = Math.max(...points.map((item) => item.value), 1);
  const min = Math.min(...points.map((item) => item.value), 0);
  const span = Math.max(max - min, 1);
  const width = 180;
  const height = 52;
  const coords = points.map((item, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
    const y = height - 5 - ((item.value - min) / span) * (height - 10);
    return `${x},${y}`;
  }).join(' ');
  return <svg className="statistics-mini-line" viewBox={`0 0 ${width} ${height}`} aria-hidden="true"><polyline points={coords} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function LoadingCard() {
  return <section className="statistics-state-card"><div className="statistics-spinner" /><strong>Собираем статистику…</strong><span>Считаем только завершённые тренировки.</span></section>;
}

// The workouts did not arrive: said in words, never shown as zeros (#327).
export function LoadErrorCard({ onRetry }) {
  return <section className="statistics-state-card error"><strong>Не удалось загрузить статистику</strong><span>Проверьте соединение и попробуйте ещё раз.</span><button type="button" onClick={onRetry}>Повторить</button></section>;
}

export function EmptyState() {
  return <section className="statistics-state-card"><div className="statistics-empty-mark">↗</div><strong>В этом периоде пока нет тренировок</strong><span>Выберите другой период или завершите тренировку — показатели появятся автоматически.</span></section>;
}

export function MetricCard({ id, label, value, caption, favorites, onToggle }) {
  return <article className="statistics-favoritable-card"><div className="statistics-card-label"><span>{label}</span><FavoriteButton id={id} favorites={favorites} onToggle={onToggle} label={label} /></div><strong>{value}</strong><small>{caption}</small></article>;
}

export function MetricsGrid({ metrics, favorites, onToggle }) {
  return <section className="statistics-metric-grid"><MetricCard id="workouts.count" label="Тренировок" value={metrics.workouts} caption="завершено" favorites={favorites} onToggle={onToggle} /><MetricCard id="workouts.duration" label="Время" value={formatCompactDuration(metrics.duration)} caption={formatDuration(metrics.duration)} favorites={favorites} onToggle={onToggle} /><MetricCard id="workouts.volume" label="Тоннаж" value={formatVolume(metrics.volume)} caption="только рабочие" favorites={favorites} onToggle={onToggle} /><MetricCard id="workouts.sets" label="Подходов" value={metrics.workingSets} caption="рабочих" favorites={favorites} onToggle={onToggle} /></section>;
}
