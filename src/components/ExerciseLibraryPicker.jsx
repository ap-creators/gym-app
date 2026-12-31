import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  exerciseMuscleGroupFilterOptions,
  filterExerciseList,
  linkedExerciseFilters,
  listedExercises,
  listExerciseLibrary,
  muscleGroupDraft,
} from '../lib/exerciseLibrary.js';
import { replacementSuggestions } from '../lib/exerciseReplacement.js';
import { implementFamilyOf } from '../lib/exerciseImplements.js';
import { useChanged } from '../lib/useChanged.js';
import { CustomExerciseForm } from './CustomExerciseForm.jsx';
import { ExerciseInfoModal } from './ExerciseInfoModal.jsx';
import { ExerciseMuscleTagLine } from './ExerciseMuscleTagLine.jsx';
import { ClassicExerciseMark, ClassicExerciseToggle } from './ClassicExerciseMark.jsx';

function SearchIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>; }
function PlusIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>; }
function InfoIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7.2v.2"/></svg>; }
function ChevronIcon({ open = false }) { return <svg className={open ? 'open' : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m8 10 4 4 4-4" /></svg>; }

function LibraryRow({ exercise, selected, onClick, onInfo, multi }) {
  return <div className={`exercise-library-row-wrap${selected ? ' selected' : ''}`}>
    <button className="exercise-library-row" type="button" onClick={onClick} aria-pressed={multi ? selected : undefined}>
      {multi && <span className="exercise-library-check">{selected ? '✓' : ''}</span>}
      {exercise.resolvedPhotoUrl && <span className="exercise-library-row-photo"><img src={exercise.resolvedPhotoUrl} alt="" loading="lazy" /></span>}
      <span className="exercise-library-row-copy"><strong>{exercise.name}<ClassicExerciseMark exercise={exercise} /></strong><ExerciseMuscleTagLine exercise={exercise} /></span>
      {!multi && <span className="exercise-library-row-chevron">›</span>}
    </button>
    <button className="exercise-library-row-info" type="button" aria-label={`Информация об упражнении ${exercise.name}`} onClick={() => onInfo(exercise)}><InfoIcon /></button>
  </div>;
}

// #284: «Недавние» and «Мои» start folded, so the whole base is on the screen at once.
function LibrarySection({ title, items, selectedIds, multi, onPick, onInfo, hideHeading = false, startOpen = true }) {
  const [open, setOpen] = useState(startOpen);
  return <section className="exercise-library-section" aria-label={title}>
    {!hideHeading && <button className="exercise-library-section-head" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <span className="exercise-library-section-title"><strong>{title}</strong><small>{items.length}</small></span>
      <ChevronIcon open={open} />
    </button>}
    {(hideHeading || open) && <div className="exercise-library-section-list">{items.length ? items.map((exercise) => <LibraryRow key={exercise.id} exercise={exercise} selected={selectedIds.includes(exercise.id)} multi={multi} onClick={() => onPick(exercise)} onInfo={onInfo} />) : <div className="exercise-library-empty">Пока здесь ничего нет</div>}</div>}
  </section>;
}

// `replacing` (#202, #281): `{ exercise, performedIds }`, the exercise being replaced and what the person has
// already done. The picker then opens on «Подходящие», the closest stand-ins as a plain list; filters and
// the whole base wait on «Все упражнения». The search stands on both tabs (#361): on «Подходящие» a typed
// name finds the stand-ins first and then the rest of the base, so nobody has to change the tab to type.
const NONE_SELECTED = [];
export function ExerciseLibraryPicker({ selectedIds = NONE_SELECTED, multi = false, browseOnly = false, hideTitle = false, excludeId = null, replacing = null, onChange, onSelect, searchPlaceholder = 'Название упражнения' }) {
  const [listTab, setListTab] = useState('suggested');
  const [library, setLibrary] = useState({ all: [], mine: [], recent: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filterChoice, setFilterChoice] = useState({ muscleGroup: 'Все', equipment: 'Все', classicOnly: false });
  const [formOpen, setFormOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState(null);
  const [lastChoice, setLastChoice] = useState(null);
  const [infoExercise, setInfoExercise] = useState(null);

  function editExercise(exercise) {
    setEditingExercise(exercise);
    setInfoExercise(null);
    setFormOpen(true);
  }

  // «Повторить», or the list of another mode: the base loads again from the loading state.
  const [reloadKey, setReloadKey] = useState(0);
  const requestChanged = useChanged(browseOnly, reloadKey);
  if (requestChanged) { setLoading(true); setError(''); }
  function reload() { setReloadKey((value) => value + 1); }

  useEffect(() => {
    listExerciseLibrary({ includeLegacy: browseOnly }).then(setLibrary).catch((requestError) => setError(requestError?.message || 'Не удалось загрузить базу упражнений.')).finally(() => setLoading(false));
  }, [browseOnly, reloadKey]);

  // Linked filters (#254): the equipment list offers only what the chosen muscle group has, and an
  // equipment choice the new group lacks reads «Все».
  const linkedFilters = useCallback(choice => linkedExerciseFilters(library.all, choice,
    { muscleGroupOptions: exerciseMuscleGroupFilterOptions(library.mine) }), [library]);
  const { muscleGroups: muscleGroupOptions, equipmentOptions, hasClassics, selected: { muscleGroup, equipment, classicOnly } }
    = useMemo(() => linkedFilters(filterChoice), [linkedFilters, filterChoice]);
  function chooseFilter(change) {
    const { selected } = linkedFilters({ muscleGroup, equipment, classicOnly, ...change });
    setFilterChoice({ muscleGroup: selected.muscleGroup, equipment: selected.equipment, classicOnly: selected.classicOnly });
  }
  const filterConfig = useMemo(() => ({ query, muscleGroup, equipment, classicOnly }), [query, muscleGroup, equipment, classicOnly]);
  // Issue #178: another implement of the exercise being replaced is «Снаряд» in its settings, not a
  // replacement: the cards of its movement are not offered.
  const offered = useCallback((exercise) => {
    if (exercise.id === excludeId) return false;
    const family = excludeId ? implementFamilyOf({ id: excludeId })?.family : null;
    return !family || implementFamilyOf(exercise)?.family !== family;
  }, [excludeId]);
  const visible = useMemo(() => {
    // Issue #178: one row for a movement done with several implements; a chosen card keeps its own row.
    const filter = (items) => listedExercises(filterExerciseList(items, filterConfig).filter(offered), { selectedIds });
    return { recent: filter(library.recent).slice(0, 5), mine: filter(library.mine), all: filter(library.all) };
  }, [library, filterConfig, offered, selectedIds]);
  // The filters belong to «Все упражнения»: without a typed name the stand-ins are offered whole.
  const standIns = useMemo(() => (replacing
    ? replacementSuggestions(replacing.exercise, library.all, { performedIds: replacing.performedIds }).filter(offered)
    : []), [replacing, library.all, offered]);
  const suggested = useMemo(() => listedExercises(standIns), [standIns]);
  // Nothing to suggest (an exercise of an unknown muscle): the picker is the ordinary one, without tabs.
  const hasSuggestions = suggested.length > 0;
  // While the base loads a replacement shows the spinner alone, not a search that would vanish a moment later.
  const onlySuggested = replacing && loading ? true : hasSuggestions && listTab === 'suggested';
  // #361: a name typed on «Подходящие» is looked for in the whole base, the stand-ins first and in their
  // own order. The filters of the other tab do not narrow this list: they are not on the screen here.
  const searching = query.trim() !== '';
  const found = useMemo(() => {
    if (!searching || !standIns.length) return null;
    const suitable = new Set(standIns.map((exercise) => exercise.id));
    const rows = listedExercises(filterExerciseList([...standIns, ...library.all.filter((exercise) => !suitable.has(exercise.id) && offered(exercise))], { query }));
    return { suitable: rows.filter((row) => suitable.has(row.id)), other: rows.filter((row) => !suitable.has(row.id)) };
  }, [searching, standIns, library.all, offered, query]);

  function pick(row) {
    // A row of a list may stand for several cards (#178): what is chosen is the card itself.
    const exercise = library.all.find((item) => item.id === row.id) ?? row;
    if (browseOnly) { setInfoExercise(exercise); return; }
    if (multi) {
      const next = selectedIds.includes(exercise.id) ? selectedIds.filter((id) => id !== exercise.id) : [...selectedIds, exercise.id];
      onChange?.(next, library.all.some(item=>item.id===exercise.id)?library.all:[...library.all,exercise]);
    } else onSelect?.(exercise);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingExercise(null);
  }

  async function handleSaved(saved) {
    if (editingExercise) {
      setLibrary(current=>Object.fromEntries(Object.entries(current).map(([key,items])=>[key,items.map(item=>item.id===saved.id?saved:item)])));
      closeForm();
      return;
    }
    setLibrary((current) => ({ all: [...current.all, saved].sort((a, b) => a.name.localeCompare(b.name, 'ru')), mine: [saved, ...current.mine], recent: current.recent }));
    // The next exercise starts from the same group, a typed one included, and equipment.
    setLastChoice({ ...muscleGroupDraft(saved.muscle_group), equipment: saved.equipment });
    closeForm();
    await pick(saved);
  }

  return <div className="exercise-library-shell">
    {!loading && !error && hasSuggestions && <div className="exercise-library-tabs" role="tablist" aria-label="Какие упражнения показать">
      <button type="button" role="tab" aria-selected={listTab === 'suggested'} className={listTab === 'suggested' ? 'active' : ''} onClick={() => setListTab('suggested')}>Подходящие</button>
      <button type="button" role="tab" aria-selected={listTab === 'all'} className={listTab === 'all' ? 'active' : ''} onClick={() => setListTab('all')}>Все упражнения</button>
    </div>}
    {/* One search field for both tabs of a replacement (#361): it keeps its place and its text when the
        tab changes. */}
    {!(replacing && loading) && <section className="exercise-library-top">
      {!browseOnly && !hideTitle && <div className="exercise-library-heading"><span>База упражнений</span><h2>Выберите упражнение</h2></div>}
      <label className={`exercise-library-search${browseOnly ? ' exercise-search training-search' : ''}`}><SearchIcon /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} />{query && <button type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>×</button>}</label>
      {!onlySuggested && <>
      <div className="exercise-library-filter-row">
        <label className="exercise-library-filter"><span>Группа мышц</span><select value={muscleGroup} onChange={(event) => chooseFilter({ muscleGroup: event.target.value })}>{muscleGroupOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="exercise-library-filter"><span>Оборудование</span><select value={equipment} onChange={(event) => chooseFilter({ equipment: event.target.value })}>{equipmentOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
      </div>
      {hasClassics && <ClassicExerciseToggle active={classicOnly} onChange={(value) => chooseFilter({ classicOnly: value })} />}
      </>}
    </section>}

    {!onlySuggested && <button className={`exercise-library-create${formOpen ? ' active' : ''}`} type="button" onClick={() => {setEditingExercise(null);setFormOpen((value) => !value);}}>
      <span className="exercise-library-create-icon"><PlusIcon /></span>
      <span className="exercise-library-create-copy"><strong>Создать своё упражнение</strong><small>Добавьте упражнение, которого нет в общей базе</small></span>
      <span className="exercise-library-create-arrow">›</span>
    </button>}

    {!onlySuggested && formOpen && <CustomExerciseForm key={editingExercise?.id ?? 'new'} exercise={editingExercise} initialChoice={lastChoice} onCancel={closeForm} onSaved={handleSaved} />}

    {loading && <div className="exercise-library-state"><div className="exercise-list-spinner" aria-hidden="true" /><span>Загружаем упражнения…</span></div>}
    {!loading && error && <div className="exercise-library-state error"><span>{error}</span><button type="button" onClick={reload}>Повторить</button></div>}
    {!loading && !error && onlySuggested && !found && <div className="exercise-library-sections">
      <LibrarySection title="Подходящие замены" hideHeading items={suggested} selectedIds={selectedIds} multi={multi} onPick={pick} onInfo={setInfoExercise} />
    </div>}
    {!loading && !error && onlySuggested && found && <div className="exercise-library-sections">
      {found.suitable.length > 0 && <LibrarySection title="Подходящие замены" hideHeading items={found.suitable} selectedIds={selectedIds} multi={multi} onPick={pick} onInfo={setInfoExercise} />}
      {found.other.length > 0 && <LibrarySection title="Другие упражнения" items={found.other} selectedIds={selectedIds} multi={multi} onPick={pick} onInfo={setInfoExercise} />}
      {!found.suitable.length && !found.other.length && <div className="exercise-library-state"><span>Ничего не найдено</span></div>}
    </div>}
    {!loading && !error && !onlySuggested && <div className="exercise-library-sections">
      {!browseOnly && <LibrarySection title="Недавние упражнения" startOpen={false} items={visible.recent} selectedIds={selectedIds} multi={multi} onPick={pick} onInfo={setInfoExercise} />}
      {!browseOnly && <LibrarySection title="Мои упражнения" startOpen={false} items={visible.mine} selectedIds={selectedIds} multi={multi} onPick={pick} onInfo={setInfoExercise} />}
      <LibrarySection title="Все упражнения" items={visible.all} selectedIds={selectedIds} multi={multi} hideHeading={browseOnly} onPick={pick} onInfo={setInfoExercise} />
    </div>}
    {infoExercise && <ExerciseInfoModal exercise={infoExercise} onClose={() => setInfoExercise(null)} onEdit={editExercise} />}
  </div>;
}
