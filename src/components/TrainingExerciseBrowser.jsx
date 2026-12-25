import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  exerciseMuscleGroupFilterOptions,
  filterExerciseList,
  linkedExerciseFilters,
  listedExercises,
  listExerciseLibrary,
  listMyExercises,
} from '../lib/exerciseLibrary.js';
import { CustomExerciseForm } from './CustomExerciseForm.jsx';
import { DeleteExerciseDialog } from './MyExercisesPanel.jsx';
import { ExerciseDetailsContent } from './ExerciseDetailsContent.jsx';
import { ExerciseMuscleTagLine } from './ExerciseMuscleTagLine.jsx';
import { ClassicExerciseMark, ClassicExerciseToggle } from './ClassicExerciseMark.jsx';
import { appPoint } from '../lib/portraitLock.js';
import { useChanged } from '../lib/useChanged.js';
import '../exercise-library-picker.css';
import '../training-exercise-browser.css';

function BackIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>;
}
function SearchIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>;
}
function FilterIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>;
}
function PlusIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
}
function InfoIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 10v6M12 7.2v.2" /></svg>;
}
function ExercisePage({ title, onBack, children, editor = false }) {
  const [touchStart, setTouchStart] = useState(null);
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onBack(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onBack]);
  // A real top-level screen, not a fixed child of the scrollable .phone.
  // The portal escapes ancestor clipping, transforms and image stacking contexts.
  return createPortal(<div role="dialog" aria-modal="true" aria-label={title}
    className={`training-exercise-page${editor ? ' training-exercise-editor-page' : ''}`}
    onTouchStart={event => {
      const start = event.touches.length === 1 ? appPoint(event.touches[0]) : null;
      if (start && start.x < 38) setTouchStart(start);
    }}
    onTouchEnd={event => {
      if (!touchStart || event.changedTouches.length !== 1) return;
      const end = appPoint(event.changedTouches[0]);
      const dx = end.x - touchStart.x;
      const dy = end.y - touchStart.y;
      setTouchStart(null);
      if (dx > 90 && Math.abs(dy) < dx * 0.65) onBack();
    }}
    onTouchCancel={() => setTouchStart(null)}>
    <header className="training-exercise-page-header">
      <button type="button" aria-label="Назад к упражнениям" onClick={onBack}><BackIcon /></button>
      <strong>{title}</strong>
      <span aria-hidden="true" />
    </header>
    <main className="training-exercise-page-content">{children}</main>
  </div>, document.body);
}

function ExerciseDetails({ exercise, onBack, onEdit, onDelete }) {
  return <ExercisePage title="Информация" onBack={onBack}>
    <ExerciseDetailsContent exercise={exercise} />
    {exercise.isMine && <div className="training-exercise-detail-actions">
      <button type="button" onClick={() => onEdit(exercise)}>Редактировать упражнение</button>
      <button className="danger" type="button" onClick={() => onDelete(exercise)}>Удалить упражнение</button>
    </div>}
  </ExercisePage>;
}

const NO_FILTERS = { muscleGroup: 'Все', equipment: 'Все', movementType: 'Все', classicOnly: false };

/** The one Training → Exercises screen: shared catalog and saved own exercises. */
export function TrainingExerciseBrowser({ refreshKey = 0 }) {
  const [base, setBase] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [source, setSource] = useState('base');
  const [query, setQuery] = useState('');
  const [filterChoice, setFilterChoice] = useState(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState('list');
  const [selected, setSelected] = useState(null);
  const [editOrigin, setEditOrigin] = useState('list');
  const [deleting, setDeleting] = useState(null);

  // A pull to refresh or «Повторить»: both lists load again.
  const reloadAsked = useChanged(refreshKey, reloadKey);
  if (reloadAsked) { setLoading(true); setError(''); }

  useEffect(() => {
    let active = true;
    Promise.all([listExerciseLibrary({ includeLegacy: true }), listMyExercises()])
      .then(([library, own]) => {
        if (!active) return;
        setBase(library.all.filter(item => !item.isMine));
        setMine(own);
      })
      .catch(err => { if (active) setError(err?.message || 'Не удалось загрузить упражнения.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey, reloadKey]);

  const sourceExercises = source === 'base' ? base : mine;
  // Issue #178: a movement done with several implements is one exercise of the list and of the count.
  const sourceCount = useMemo(() => listedExercises(sourceExercises).length, [sourceExercises]);
  // Linked filters (#254): each list offers only what the filters above it leave, specialised
  // machines of the imported sheets included, and a choice left without exercises reads «Все».
  const linkedFilters = useCallback(choice => linkedExerciseFilters(sourceExercises, choice,
    { muscleGroupOptions: exerciseMuscleGroupFilterOptions(mine) }), [sourceExercises, mine]);
  const { muscleGroups, equipmentOptions, movementTypes, hasClassics, selected: { muscleGroup, equipment, movementType, classicOnly } }
    = useMemo(() => linkedFilters(filterChoice), [linkedFilters, filterChoice]);
  const hasFilters = muscleGroup !== 'Все' || equipment !== 'Все' || movementType !== 'Все';
  const anyFilter = hasFilters || classicOnly;
  const visible = useMemo(() => listedExercises(filterExerciseList(source === 'base' ? base : mine, {
    query, muscleGroup, equipment, movementType, classicOnly,
  })), [source, base, mine, query, muscleGroup, equipment, movementType, classicOnly]);

  // A change above drops the choices below that it leaves without exercises, so they cannot come back later.
  function chooseFilter(change) { setFilterChoice(linkedFilters({ muscleGroup, equipment, movementType, classicOnly, ...change }).selected); }
  // «Сбросить фильтры» of the panel clears its three lists; «Классика» is its own button.
  function resetFilterChoices() { setFilterChoice({ ...NO_FILTERS, classicOnly }); }
  function clearFilters() { setQuery(''); setFilterChoice(NO_FILTERS); }
  function changeSource(next) { setSource(next); clearFilters(); setFiltersOpen(false); }
  function openInfo(exercise) { setSelected(exercise); setPage('detail'); }
  function create() { setSelected(null); setEditOrigin('list'); setPage('editor'); }
  function edit(exercise) { setSelected(exercise); setEditOrigin('detail'); setPage('editor'); }
  function closeEditor() { setPage(editOrigin === 'detail' ? 'detail' : 'list'); }
  function saved(exercise) {
    setSelected(exercise);
    setMine(current => {
      const existing = current.some(item => item.id === exercise.id);
      return existing ? current.map(item => item.id === exercise.id ? exercise : item) : [exercise, ...current];
    });
    setSource('mine');
    setPage(editOrigin === 'detail' ? 'detail' : 'list');
    setReloadKey(value => value + 1);
  }
  function deleted(id) {
    setMine(current => current.filter(item => item.id !== id));
    setDeleting(null);
    setSelected(null);
    setSource('mine');
    setPage('list');
    setReloadKey(value => value + 1);
  }

  return <>
    <div className="exercise-library-shell training-library-browser" aria-hidden={page !== 'list'}>
      <section className="exercise-library-top">
        <label className="exercise-library-search exercise-search training-search">
          <SearchIcon />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            placeholder="Найти упражнение" aria-label="Найти упражнение" />
          {query && <button type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>×</button>}
        </label>
        <div className="training-toolbar-row compact-training-toolbar training-exercise-tools-row">
          <div className="training-tools">
            <button type="button" className={filtersOpen || hasFilters ? 'active' : ''}
              title="Фильтры" aria-label="Фильтры" aria-expanded={filtersOpen}
              aria-controls="training-exercise-filter-panel"
              onClick={() => setFiltersOpen(value => !value)}><FilterIcon /></button>
          </div>
          {hasClassics && <ClassicExerciseToggle active={classicOnly} onChange={value => chooseFilter({ classicOnly: value })} />}
          <button className="training-create-compact training-exercise-create" type="button"
            onClick={create} aria-label="Создать своё упражнение"><PlusIcon /><span>Создать</span></button>
        </div>
        {filtersOpen && <section id="training-exercise-filter-panel" className="catalog-filters training-exercise-filter-panel"
          aria-label="Фильтры упражнений">
          <label className="training-exercise-filter-field">
            <span>Группа мышц</span>
            <select value={muscleGroup} onChange={event => chooseFilter({ muscleGroup: event.target.value })}>
              {muscleGroups.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="training-exercise-filter-field">
            <span>Оборудование</span>
            <select value={equipment} onChange={event => chooseFilter({ equipment: event.target.value })}>
              {equipmentOptions.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="training-exercise-filter-field">
            <span>Тип движения</span>
            <select value={movementType} onChange={event => chooseFilter({ movementType: event.target.value })}>
              {movementTypes.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {hasFilters && <button className="catalog-filters-reset" type="button"
            onClick={resetFilterChoices}>Сбросить фильтры</button>}
        </section>}
      </section>
      <div className="training-exercise-source-switcher" role="tablist" aria-label="Источник упражнений">
        <button type="button" role="tab" aria-selected={source === 'base'} className={source === 'base' ? 'active' : ''}
          onClick={() => changeSource('base')}>База</button>
        <button type="button" role="tab" aria-selected={source === 'mine'} className={source === 'mine' ? 'active' : ''}
          onClick={() => changeSource('mine')}>Мои упражнения</button>
      </div>
      {!loading && !error && <div className="training-exercise-count" aria-live="polite">
        <span>Показано {visible.length} из {sourceCount} упражнений</span>
        {(query || anyFilter) &&
          <button type="button" onClick={clearFilters}>Сбросить фильтры</button>}
      </div>}
      {loading && <div className="exercise-library-state"><div className="exercise-list-spinner" aria-hidden="true" /><span>Загружаем упражнения…</span></div>}
      {!loading && error && <div className="exercise-library-state error" role="alert"><span>{error}</span>
        <button type="button" onClick={() => setReloadKey(value => value + 1)}>Повторить</button></div>}
      {!loading && !error && <div className="exercise-library-section">
        <div className="exercise-library-section-list">
          {visible.length ? visible.map(exercise => <div className="exercise-library-row-wrap" key={exercise.id}>
            <button className="exercise-library-row" type="button" onClick={() => openInfo(exercise)}>
              {exercise.resolvedPhotoUrl && <span className="exercise-library-row-photo"><img src={exercise.resolvedPhotoUrl} alt="" loading="lazy" /></span>}
              <span className="exercise-library-row-copy">
                <strong>{exercise.name}<ClassicExerciseMark exercise={exercise} /></strong>
                <ExerciseMuscleTagLine exercise={exercise} />
              </span>
            </button>
            <button className="exercise-library-row-info" type="button"
              aria-label={`Информация об упражнении ${exercise.name}`} onClick={() => openInfo(exercise)}><InfoIcon /></button>
          </div>) : <div className="exercise-library-empty">
            {source === 'mine' && !query && !anyFilter
              ? 'Пока нет своих упражнений. Нажмите «Создать», чтобы добавить первое.'
              : 'Упражнения не найдены'}
          </div>}
        </div>
      </div>}
    </div>
    {page === 'detail' && selected && <ExerciseDetails key={selected.id} exercise={selected} onBack={() => setPage('list')}
      onEdit={edit} onDelete={setDeleting} />}
    {page === 'editor' && <ExercisePage editor title={selected ? 'Редактировать упражнение' : 'Создать упражнение'} onBack={closeEditor}>
      <CustomExerciseForm key={selected?.id ?? 'new'} exercise={selected} hideIntro onCancel={closeEditor} onSaved={saved} />
    </ExercisePage>}
    {deleting && <DeleteExerciseDialog exercise={deleting} onClose={() => setDeleting(null)} onDeleted={deleted} />}
  </>;
}
