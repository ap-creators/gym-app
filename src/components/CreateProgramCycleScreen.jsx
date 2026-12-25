import { useMemo, useState } from 'react';
import { ExerciseLibraryPicker } from './ExerciseLibraryPicker.jsx';
import '../create-program-step2.css';
import '../create-program-step2-fixes.css';
import '../create-program-workout-draft.css';
import '../create-program-cycle.css';
import '../exercise-library-picker.css';
import '../create-program-cycle-standards.css';
import { formatRussianCount } from '../lib/formatRussianCount.js';
import { ExerciseHowRow, ProgramSupersetEditor, SupersetFoldedCard, SupersetPicker } from './ProgramSupersetEditor.jsx';
import { createSupersetMembers, dissolveSmallSupersets, groupWorkoutExercises } from '../lib/programSupersets.js';

function BackIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>; }
function PlusIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>; }
function TrashIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M8 10v7M12 10v7M16 10v7M7 7l1 13h8l1-13" /></svg>; }
function ChevronIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>; }


function createSet() { return { id: crypto.randomUUID(), reps: '' }; }
// A member of a superset has its own `uid`: the same exercise may also stand in the workout on its own.
function exerciseKey(exercise) { return exercise.uid ?? exercise.sourceWorkoutExerciseId ?? exercise.linkedExerciseId ?? exercise.id; }
function normalizeExercise(exercise) { return { ...exercise, sets: Array.isArray(exercise.sets) && exercise.sets.length ? exercise.sets : [createSet()] }; }

// The library for the workout's ordinary exercises (issue #168: supersets have their own picker).
// Exercises already in the list keep their place, with supersets between them; unticked ones leave,
// new ones are added at the end in the order they were picked.
function ExercisePicker({ workout, onBack, onSave, onChange, draftNotice }) {
  const canonicalId = (exercise) => exercise.supersetGroup ? null : (exercise.linkedExerciseId ?? (!exercise.sourceWorkoutExerciseId ? exercise.id : null));
  const existingCanonicalIds = useMemo(() => workout.exercises.map(canonicalId).filter(Boolean), [workout.exercises]);
  const [selectedIds, setSelectedIds] = useState(existingCanonicalIds);
  const [catalog, setCatalog] = useState([]);

  function selectedExercises(ids, all) {
    const byId = new Map(all.map((exercise) => [exercise.id, exercise]));
    const picked = new Set(ids);
    const kept = workout.exercises.filter((exercise) => !canonicalId(exercise) || picked.has(canonicalId(exercise)));
    const known = new Set(kept.map(canonicalId).filter(Boolean));
    const added = ids.filter((id) => !known.has(id)).map((id) => {
      const source = byId.get(id);
      return source ? normalizeExercise({ ...source, linkedExerciseId: source.id }) : null;
    }).filter(Boolean);
    return [...kept, ...added];
  }

  return <div className="phone create-program-phone program-exercise-picker-phone">
    <header className="create-program-header"><button className="create-program-back" type="button" aria-label="Назад" onClick={onBack}><BackIcon /></button><strong>Упражнения</strong><span className="create-program-header-spacer" /></header>
    <main className="program-exercise-picker-content">
      {draftNotice}
      <ExerciseLibraryPicker
        hideTitle
        multi
        selectedIds={selectedIds}
        onChange={(ids, all) => { setSelectedIds(ids); setCatalog(all); onChange(selectedExercises(ids, all)); }}
      />
    </main>
    <footer className="create-program-footer"><button className="create-program-next" type="button" onClick={() => onSave(selectedExercises(selectedIds, catalog))}>Готово · {selectedIds.length}</button></footer>
  </div>;
}

function WorkoutEditor({ workout, onBack, onSave, onChange, draftNotice }) {
  const draft = workout;
  const setDraft = onChange;
  const [pickerOpen, setPickerOpen] = useState(false);
  // Issue #168: `new` while the exercises of a new superset are picked, then the open superset's group.
  const [supersetPicking, setSupersetPicking] = useState(false);
  const [openSuperset, setOpenSuperset] = useState(null);
  const blocks = groupWorkoutExercises(draft.exercises);

  function updateExercise(key, updater) {
    setDraft((current) => ({ ...current, exercises: current.exercises.map((exercise) => exerciseKey(exercise) === key ? updater(exercise) : exercise) }));
  }

  function removeExercise(key) {
    setDraft((current) => ({ ...current, exercises: current.exercises.filter((exercise) => exerciseKey(exercise) !== key) }));
  }

  if (pickerOpen) {
    return <ExercisePicker workout={draft} draftNotice={draftNotice} onBack={() => setPickerOpen(false)} onChange={(exercises) => setDraft((current) => ({ ...current, exercises }))} onSave={(exercises) => { setDraft((current) => ({ ...current, exercises })); setPickerOpen(false); }} />;
  }

  if (supersetPicking) {
    return <SupersetPicker onBack={() => setSupersetPicking(false)} onSave={(sources) => {
      const members = createSupersetMembers(sources);
      setDraft((current) => ({ ...current, exercises: [...current.exercises, ...members] }));
      setSupersetPicking(false);
      setOpenSuperset(members[0]?.supersetGroup ?? null);
    }} />;
  }

  if (openSuperset && draft.exercises.some((exercise) => exercise.supersetGroup === openSuperset)) {
    return <ProgramSupersetEditor workout={draft} group={openSuperset} keyOf={exerciseKey} draftNotice={draftNotice} onChange={setDraft} onClose={() => setOpenSuperset(null)} />;
  }

  return <div className="phone create-program-phone program-workout-editor-phone program-workout-draft-phone">
    <header className="create-program-header"><button className="create-program-back" type="button" aria-label="Назад к циклу" onClick={onBack}><BackIcon /></button><strong>Тренировка цикла</strong><span className="create-program-header-spacer" /></header>
    <main className="program-workout-editor-content">
      {draftNotice}
      <section className="program-workout-editor-intro"><label className="program-workout-name-field"><span>Название тренировки</span><input className="cycle-workout-name-input" type="text" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} maxLength={80} /></label></section>
      <section className="program-workout-editor-section">
        <div className="program-workout-editor-section-head"><div><h2>{formatRussianCount(draft.exercises.length, ['упражнение', 'упражнения', 'упражнений'])}</h2></div></div>
        <div className="program-workout-selected-list">{blocks.map((block, index) => {
          if (block.supersetGroup) return <SupersetFoldedCard key={block.supersetGroup} number={index + 1} members={block.members} onOpen={() => setOpenSuperset(block.supersetGroup)} />;
          const exercise = block.exercise;
          const key = exerciseKey(exercise);
          return <article className="program-workout-exercise-card" key={key}>
            <header className="program-workout-exercise-head"><span className="program-workout-exercise-number">{index + 1}</span><div><strong>{exercise.name}</strong><small>{exercise.prescription || [exercise.display_muscle_group || exercise.muscle_group, exercise.equipment || exercise.movement_type].filter(Boolean).join(' · ') || 'Нет дополнительных данных'}</small></div><button className="cycle-exercise-remove" type="button" aria-label="Удалить упражнение" onClick={() => removeExercise(key)}><TrashIcon /></button></header>
            <ExerciseHowRow exercise={exercise} onChange={(configuration) => updateExercise(key, (item) => ({ ...item, configuration }))} onReplace={(next) => updateExercise(key, () => next)} />
            <div className="program-workout-sets"><div className="program-workout-set-columns"><span>Подход</span><span>Повторения</span><span /></div>{(exercise.sets ?? []).map((set, setIndex) => <div className="program-workout-set-row" key={set.id}><span className="program-workout-set-number">{setIndex + 1}</span><label><input type="number" inputMode="numeric" min="1" max="999" value={set.reps} onChange={(event) => updateExercise(key, (item) => ({ ...item, sets: item.sets.map((candidate) => candidate.id === set.id ? { ...candidate, reps: event.target.value } : candidate) }))} placeholder="—" /></label><button className="program-workout-set-remove" type="button" onClick={() => updateExercise(key, (item) => ({ ...item, sets: item.sets.filter((candidate) => candidate.id !== set.id) }))}><TrashIcon /></button></div>)}</div>
            <button className="program-workout-add-set" type="button" onClick={() => updateExercise(key, (item) => ({ ...item, sets: [...(item.sets ?? []), createSet()] }))}><PlusIcon /><span>Добавить подход</span></button>
          </article>;
        })}</div>
        <button className="program-workout-add-exercise" type="button" onClick={() => setPickerOpen(true)}><span><PlusIcon /></span><div><strong>Добавить упражнение</strong></div><ChevronIcon /></button>
        <button className="program-workout-add-exercise program-workout-add-superset" type="button" onClick={() => setSupersetPicking(true)}><span><PlusIcon /></span><div><strong>Добавить суперсет</strong></div><ChevronIcon /></button>
      </section>
    </main>
    <footer className="create-program-footer"><button className="create-program-next" type="button" onClick={() => onSave({ ...draft, exercises: dissolveSmallSupersets(draft.exercises), name: draft.name.trim() || 'Без названия' })}>Сохранить тренировку</button></footer>
  </div>;
}

export function CreateProgramCycleScreen({ programName, programWeeks, onProgramWeeksChange, onBack, onNext, editingWorkoutId, onEditingWorkoutChange, draftNotice }) {
  const cycle = programWeeks[0] ?? { id: crypto.randomUUID(), number: 1, workouts: [] };
  const setEditingWorkoutId = onEditingWorkoutChange;
  const totalExercises = cycle.workouts.reduce((sum, workout) => sum + workout.exercises.length, 0);
  const ready = cycle.workouts.length > 0 && cycle.workouts.every((workout) => workout.name.trim() && workout.exercises.length > 0);
  const editingWorkout = cycle.workouts.find((workout) => workout.id === editingWorkoutId) ?? null;

  function updateCycle(updater) {
    onProgramWeeksChange((current) => {
      const currentCycle = current[0] ?? cycle;
      return [{ ...updater(currentCycle), number: 1 }];
    });
  }

  function addWorkout() {
    const nextNumber = cycle.workouts.length + 1;
    const workout = { id: crypto.randomUUID(), name: `Тренировка ${nextNumber}`, restDaysAfter: 1, exercises: [] };
    updateCycle((current) => ({ ...current, workouts: [...current.workouts, workout] }));
    setEditingWorkoutId(workout.id);
  }

  if (editingWorkout) {
    return <WorkoutEditor workout={editingWorkout} draftNotice={draftNotice} onChange={(updater) => updateCycle((current) => ({ ...current, workouts: current.workouts.map((workout) => workout.id === editingWorkout.id ? updater(workout) : workout) }))} onBack={() => setEditingWorkoutId(null)} onSave={(draft) => { updateCycle((current) => ({ ...current, workouts: current.workouts.map((workout) => workout.id === editingWorkout.id ? { ...draft, id: workout.id } : workout) })); setEditingWorkoutId(null); }} />;
  }

  return <div className="phone create-program-phone create-program-step2-phone cycle-builder-phone">
    <header className="create-program-header"><button className="create-program-back" type="button" aria-label="Назад к описанию программы" onClick={onBack}><BackIcon /></button><strong>Создать программу</strong><span className="create-program-header-spacer" /></header>
    <main className="create-program-content create-program-step2-content">
      {draftNotice}
      <section className="program-step2-summary"><div><strong>{programName}</strong></div><div className="program-step2-summary-meta"><span>1 цикл</span><span>{formatRussianCount(cycle.workouts.length, ['тренировка', 'тренировки', 'тренировок'])}</span><span>{formatRussianCount(totalExercises, ['упражнение', 'упражнения', 'упражнений'])}</span></div></section>
      <section className="program-step2-section"><div className="cycle-workout-list">{cycle.workouts.map((workout, index) => <article className="program-workout-card cycle-workout-card" key={workout.id}><div className="program-workout-number">{index + 1}</div><div className="program-workout-copy"><strong>{workout.name}</strong><span>{workout.exercises.length ? formatRussianCount(workout.exercises.length, ['упражнение', 'упражнения', 'упражнений']) : 'Упражнения не выбраны'}</span></div><button className="program-workout-open" type="button" onClick={() => setEditingWorkoutId(workout.id)} aria-label={`Открыть ${workout.name}`}><ChevronIcon /></button><button className="program-workout-remove" type="button" onClick={() => updateCycle((current) => ({ ...current, workouts: current.workouts.filter((item) => item.id !== workout.id) }))} aria-label={`Удалить ${workout.name}`}><TrashIcon /></button></article>)}</div><button className="program-add-workout cycle-add-workout" type="button" onClick={addWorkout}><span><PlusIcon /></span><strong>Добавить тренировку в цикл</strong></button></section>
    </main>
    <footer className="create-program-footer"><button className="create-program-next" type="button" disabled={!ready} onClick={onNext}>Далее</button></footer>
  </div>;
}
