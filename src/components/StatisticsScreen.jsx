import { useEffect, useMemo, useRef, useState } from 'react';
import { loadStatistics } from '../lib/statistics.js';
import { workoutAverages } from '../lib/statisticsAverages.js';
import { readStatisticsCache, saveStatisticsChange, startStatisticsSync } from '../lib/statisticsCloudSync.js';
import { SECTION_TABS } from '../lib/statisticsOptions.js';
import { ALL_TIME_BOUNDS, dateKey, filterDataset, periodBounds } from '../lib/statisticsPeriods.js';
import { supabase } from '../lib/supabase.js';
import { useChanged } from '../lib/useChanged.js';
import ResultStatisticsV2 from './ResultStatisticsV2.jsx';
import { RootSectionHeader } from './RootSectionHeader.jsx';
import { FavoritesView } from './statistics/FavoritesView.jsx';
import { WorkoutsView } from './statistics/WorkoutsView.jsx';
import { MeasurementsView } from './statistics/MeasurementsView.jsx';
import { PhotosView } from './statistics/PhotosView.jsx';
import { PeriodControls } from './statistics/PeriodControls.jsx';
import { LoadingCard } from './statistics/StatisticsCards.jsx';
import '../section-placeholder.css';
import '../statistics.css';
import '../statistics-hub.css';
import '../statistics-hub-v2.css';
import '../statistics-cloud-sync.css';

// «Статистика»: the workouts of a period come from the server; measurements, progress photos and
// hearts are kept on the phone and exchanged with the server by src/lib/statisticsCloudSync.js.
export function StatisticsScreen({ refreshKey = 0 }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState('favorites');
  const [periodType, setPeriodType] = useState('month');
  const [periodAnchor, setPeriodAnchor] = useState(() => dateKey(new Date()));
  // The first exchange with the server is awaited before the screen shows what the phone keeps.
  const [synced, setSynced] = useState(false);
  const [kept, setKept] = useState(readStatisticsCache);
  const sync = useRef(null);
  // A pull to refresh or «Повторить»: the numbers load again.
  const reloadAsked = useChanged(reloadKey, refreshKey);
  if (reloadAsked) setStatus('loading');
  useEffect(() => { let active = true; loadStatistics().then((result) => { if (!active) return; setData(result); setStatus('ready'); }).catch(() => { if (!active) return; setStatus('error'); }); return () => { active = false; }; }, [reloadKey, refreshKey]);
  useEffect(() => {
    let closed = false;
    startStatisticsSync({ client: supabase, onChange: (next) => { if (!closed) setKept(next); } }).then((started) => {
      if (closed) { started?.stop(); return; }
      sync.current = started;
      setKept(readStatisticsCache());
      setSynced(true);
    }).catch((error) => {
      console.error('Unable to initialize statistics cloud sync:', error);
      if (!closed) setSynced(true);
    });
    return () => { closed = true; sync.current?.stop(); sync.current = null; };
  }, []);
  // A pull down also sends what waits and reads what other devices saved.
  useEffect(() => { if (refreshKey) void sync.current?.refresh(); }, [refreshKey]);
  const bounds = useMemo(() => periodBounds(periodType, periodAnchor), [periodType, periodAnchor]);
  const filtered = useMemo(() => filterDataset(data, bounds), [data, bounds]);
  const metrics = useMemo(() => { const workingSets = filtered.sets.filter((set) => set.setType === 'working'); return { workouts: filtered.sessions.length, duration: filtered.sessions.reduce((sum, session) => sum + Number(session.durationSeconds || 0), 0), volume: workingSets.reduce((sum, set) => sum + Number(set.volume || 0), 0), workingSets: workingSets.length, averages: workoutAverages(filtered.sessions, filtered.sets) }; }, [filtered]);
  const recentWorkouts = useMemo(() => { const setsBySession = new Map(); filtered.sets.filter((set) => set.setType === 'working').forEach((set) => setsBySession.set(set.sessionId, [...(setsBySession.get(set.sessionId) || []), set])); return [...filtered.sessions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((session) => ({ ...session, volume: (setsBySession.get(session.id) || []).reduce((sum, set) => sum + Number(set.volume || 0), 0) })); }, [filtered]);
  const exerciseRecords = useMemo(() => { const groups = new Map(); filtered.sets.filter((set) => set.setType === 'working' && set.estimatedOneRepMax > 0).forEach((set) => { const current = groups.get(set.exerciseKey) || { key: set.exerciseKey, name: set.exerciseName, best: 0, bestSet: null, pointsByDate: new Map() }; if (set.estimatedOneRepMax > current.best) { current.best = set.estimatedOneRepMax; current.bestSet = set; } const dateBest = current.pointsByDate.get(set.date) || 0; if (set.estimatedOneRepMax > dateBest) current.pointsByDate.set(set.date, set.estimatedOneRepMax); groups.set(set.exerciseKey, current); }); return [...groups.values()].map((item) => ({ ...item, points: [...item.pointsByDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value })) })).sort((a, b) => b.points.length - a.points.length || b.best - a.best).slice(0, 6); }, [filtered]);
  const { measurements, photos, favorites } = kept;
  // Signed out, the lists stay on the phone and are sent after the next sign-in.
  function save(kind, next) { const saved = sync.current ? sync.current.save(kind, next) : saveStatisticsChange(kind, next); setKept((current) => ({ ...current, [kind]: saved })); }
  const saveMeasurements = (next) => save('measurements', next);
  const savePhotos = (next) => save('photos', next);
  const toggleFavorite = (id) => save('favorites', favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id]);
  if (!synced) {
    return (
      <div className="phone statistics-phone statistics-sync-loading">
        <main className="statistics-content">
          <section className="statistics-state-card">
            <div className="statistics-spinner" />
            <strong>Синхронизируем статистику…</strong>
            <span>Загружаем данные вашего аккаунта.</span>
          </section>
        </main>
      </div>
    );
  }
  return <div className="phone statistics-phone statistics-hub-phone"><RootSectionHeader title="Статистика" /><main className="statistics-content statistics-hub-content"><div className="statistics-tabs" role="tablist" aria-label="Раздел статистики">{SECTION_TABS.map((item) => <button key={item.key} role="tab" aria-selected={tab === item.key} className={tab === item.key ? 'active' : ''} type="button" onClick={() => setTab(item.key)}>{item.label}</button>)}</div>{(tab === 'favorites' || tab === 'workouts') && <PeriodControls type={periodType} anchor={periodAnchor} onTypeChange={setPeriodType} onAnchorChange={setPeriodAnchor} />}{tab === 'favorites' && <FavoritesView favorites={favorites} onToggle={toggleFavorite} metrics={metrics} recentWorkouts={recentWorkouts} exerciseRecords={exerciseRecords} measurements={measurements} bounds={bounds} />}{tab === 'workouts' && status === 'loading' && <LoadingCard />}{tab === 'workouts' && status === 'error' && <section className="statistics-state-card error"><strong>Не удалось загрузить статистику</strong><span>Проверьте соединение и попробуйте ещё раз.</span><button type="button" onClick={() => setReloadKey((value) => value + 1)}>Повторить</button></section>}{tab === 'workouts' && status === 'ready' && <WorkoutsView filtered={filtered} metrics={metrics} recentWorkouts={recentWorkouts} exerciseRecords={exerciseRecords} favorites={favorites} onToggle={toggleFavorite} />}{tab === 'workouts' && status === 'ready' && <ResultStatisticsV2 sets={filtered.sets} />}{tab === 'measurements' && <MeasurementsView measurements={measurements} bounds={ALL_TIME_BOUNDS} onSave={saveMeasurements} favorites={favorites} onToggle={toggleFavorite} />}{tab === 'photos' && <PhotosView photos={photos} bounds={ALL_TIME_BOUNDS} onSave={savePhotos} />}</main></div>;
}
