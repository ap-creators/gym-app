import { useMemo, useState } from 'react';
import { formatCompactDuration, formatDuration, formatVolume, formatWeight } from '../../lib/statisticsFormat.js';
import { FAVORITE_OPTIONS, MEASUREMENT_FIELDS } from '../../lib/statisticsOptions.js';
import { inBounds } from '../../lib/statisticsPeriods.js';
import { WorkoutVolumeChart } from '../StatisticsInsights.jsx';
import { ScaledTrendChart } from '../StatisticsTrendChart.jsx';
import { ExerciseProgress, FavoriteButton, LoadErrorCard, LoadingCard, MetricCard } from './StatisticsCards.jsx';

export function FavoritesView({ favorites, onToggle, metrics, recentWorkouts, exerciseRecords, measurements, bounds, status = 'ready', onRetry }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const measurementPeriod = useMemo(() => measurements.filter((item) => inBounds(item.date, bounds)), [measurements, bounds]);
  function renderFavorite(id) {
    if (id === 'workouts.count') return <MetricCard key={id} id={id} label="Тренировок" value={metrics.workouts} caption="завершено" favorites={favorites} onToggle={onToggle} />;
    if (id === 'workouts.duration') return <MetricCard key={id} id={id} label="Время" value={formatCompactDuration(metrics.duration)} caption={formatDuration(metrics.duration)} favorites={favorites} onToggle={onToggle} />;
    if (id === 'workouts.volume') return <MetricCard key={id} id={id} label="Тоннаж" value={formatVolume(metrics.volume)} caption="только рабочие" favorites={favorites} onToggle={onToggle} />;
    if (id === 'workouts.sets') return <MetricCard key={id} id={id} label="Подходов" value={metrics.workingSets} caption="рабочих" favorites={favorites} onToggle={onToggle} />;
    if (id === 'workouts.avgDuration' || id === 'workouts.avgVolume' || id === 'workouts.avgSets') {
      const config = id === 'workouts.avgDuration' ? { label: 'Среднее время', value: formatDuration(metrics.averages.duration), caption: 'на тренировку' } : id === 'workouts.avgVolume' ? { label: 'Средний тоннаж', value: formatVolume(metrics.averages.volume), caption: 'на тренировку' } : { label: 'Средние подходы', value: Math.round(metrics.averages.sets * 10) / 10, caption: 'на тренировку' };
      return <MetricCard key={id} id={id} label={config.label} value={config.value} caption={config.caption} favorites={favorites} onToggle={onToggle} />;
    }
    if (id === 'workouts.volumeChart') return <section className="statistics-section" key={id}><div className="statistics-section-head"><div><span>Динамика</span><h2>Тоннаж по тренировкам</h2></div><div className="statistics-section-head-actions"><small>кг</small><FavoriteButton id={id} favorites={favorites} onToggle={onToggle} label="график тоннажа" /></div></div><WorkoutVolumeChart workouts={recentWorkouts} /></section>;
    if (id === 'workouts.strength') return <section className="statistics-section" key={id}><div className="statistics-section-head"><div><span>Сила</span><h2>Силовые показатели</h2></div><div className="statistics-section-head-actions"><small>e1RM</small><FavoriteButton id={id} favorites={favorites} onToggle={onToggle} label="силовые показатели" /></div></div>{exerciseRecords.length === 0 ? <p className="statistics-muted">Пока недостаточно данных.</p> : <div className="statistics-exercise-list">{exerciseRecords.map((record) => <div className="statistics-exercise-row statistics-exercise-row-static" key={record.key}><div className="statistics-exercise-copy"><strong>{record.name}</strong><span>{formatWeight(record.bestSet.weight)} кг × {record.bestSet.reps} · e1RM {Math.round(record.best)} кг</span></div><ExerciseProgress record={record} /><span /></div>)}</div>}</section>;
    if (id.startsWith('measurements.')) {
      const fieldKey = id.split('.')[1];
      const field = MEASUREMENT_FIELDS.find((item) => item.key === fieldKey);
      if (!field) return null;
      return <section className="statistics-section" key={id}><div className="statistics-section-head"><div><span>Замеры</span><h2>{field.label}</h2></div><div className="statistics-section-head-actions"><small>{field.unit}</small><FavoriteButton id={id} favorites={favorites} onToggle={onToggle} label={field.label} /></div></div><ScaledTrendChart records={measurementPeriod} field={field.key} label={field.label} unit={field.unit} /></section>;
    }
    return null;
  }
  // Until the workouts have arrived their cards are not drawn: «Тренировок 0» would be a lie (#327).
  // One card says that they are loading or did not load; the measurements are on the phone and stay.
  const workoutsMissing = status !== 'ready' && favorites.some((id) => id.startsWith('workouts.'));
  const shown = workoutsMissing ? favorites.filter((id) => !id.startsWith('workouts.')) : favorites;
  const metricIds = ['workouts.count', 'workouts.duration', 'workouts.volume', 'workouts.sets', 'workouts.avgDuration', 'workouts.avgVolume', 'workouts.avgSets'];
  return <><div className="statistics-favorites-toolbar"><div><span>Ваш дашборд</span><strong>{favorites.length ? `${favorites.length} в избранном` : 'Пока пусто'}</strong></div><button type="button" onClick={() => setPickerOpen((value) => !value)}>{pickerOpen ? 'Готово' : '+ Добавить'}</button></div>{pickerOpen && <section className="statistics-favorite-picker"><div className="statistics-section-head"><div><span>Настройка</span><h2>Добавить показатель</h2></div></div><div className="statistics-favorite-picker-list">{FAVORITE_OPTIONS.map((option) => { const active = favorites.includes(option.id); return <button type="button" className={active ? 'active' : ''} key={option.id} onClick={() => onToggle(option.id)}><div><span>{option.group}</span><strong>{option.label}</strong></div><b>{active ? '♥' : '♡'}</b></button>; })}</div></section>}{favorites.length === 0 ? <section className="statistics-favorites-empty"><div>♡</div><h2>Здесь пока нет показателей</h2><p>Добавьте нужные метрики кнопкой выше или нажимайте ♡ рядом с показателями в других разделах.</p><button type="button" onClick={() => setPickerOpen(true)}>Добавить показатель</button></section> : <>{workoutsMissing ? (status === 'error' ? <LoadErrorCard onRetry={onRetry} /> : <LoadingCard />) : <section className="statistics-favorite-metric-grid">{shown.filter((id) => metricIds.includes(id)).map(renderFavorite)}</section>}{shown.filter((id) => !metricIds.includes(id)).map(renderFavorite)}</>}</>;
}
