import { useState } from 'react';
import { addCompletedWorkoutExercises, changeCompletedWorkoutDate, updatePerformedSet } from '../lib/workoutSessions.js';
import { completedAdditionsPayload, emptyCompletedSet, initialCompletedSetDraft, newCompletedExercises, prepareCompletedSetUpdate } from '../lib/completedWorkoutEdits.js';

import { WorkoutExerciseAdder } from './WorkoutExerciseAdder.jsx';
import { groupSessionExercises, supersetLabels, supersetRoundCount, warmupSets, workingSets } from '../lib/workoutSupersets.js';
import { formatRounds } from '../lib/programSupersets.js';
import { amountFieldName, weightFieldName } from '../lib/setCaptions.js';

const FIELDS = ['weight', 'reps'];

function localToday() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function CompletedWorkoutEditor({ entry, onReload, resumeAction, resumeBusy = false }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(entry.workout.completedDate || localToday());
  const [drafts, setDrafts] = useState(() => Object.fromEntries(entry.workout.exercises
    .flatMap(exercise => exercise.sets.map(set => [set.id, initialCompletedSetDraft(set)]))));
  const [busy, setBusy] = useState(false);
  const [additions, setAdditions] = useState([]);
  const exercises = [...entry.workout.exercises, ...additions];
  const marks = supersetLabels(exercises);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false);

  function change(id, field, value) {
    setDirty(true);
    setDrafts(current => ({ ...current, [id]: { ...current[id], [field]: value } }));
    setNotice('');
    setError('');
  }

  function addDraft(members, rounds, restSeconds) {
    setDirty(true);
    const next = newCompletedExercises(members, rounds, restSeconds);
    setAdditions(current => [...current, ...next]);
    setDrafts(current => ({ ...current, ...Object.fromEntries(next.flatMap(exercise => exercise.sets.map(set => [set.id, initialCompletedSetDraft(set)]))) }));
    setError(''); setNotice('');
  }

  function addSet(exercise) {
    const set = emptyCompletedSet(exercise.sets.length + 1);
    setAdditions(current => current.map(item => item.id === exercise.id ? { ...item, sets: [...item.sets, set] } : item));
    setDrafts(current => ({ ...current, [set.id]: initialCompletedSetDraft(set) }));
  }

  // A round of an added superset: one more set of every member, as the server asks of a superset.
  function addRound(group) {
    const next = additions.filter(item => item.supersetGroup === group).map(item => [item.id, emptyCompletedSet(item.sets.length + 1)]);
    setAdditions(current => current.map(item => { const set = next.find(([id]) => id === item.id)?.[1]; return set ? { ...item, sets: [...item.sets, set] } : item; }));
    setDrafts(current => ({ ...current, ...Object.fromEntries(next.map(([, set]) => [set.id, initialCompletedSetDraft(set)])) }));
  }

  function removeDraft(exercise) {
    setAdditions(current => current.filter(item => exercise.supersetGroup ? item.supersetGroup !== exercise.supersetGroup : item.id !== exercise.id));
  }

  async function save() {
    if (busy) return;
    if (!date || date > localToday()) { setError('Выберите сегодняшнюю или более раннюю дату.'); return; }

    // Validate all checkmarks and metrics before altering the date or any set.
    let changes, newExercises;
    try {
      changes = entry.workout.exercises.flatMap(exercise => exercise.sets.flatMap(set => {
        const values = prepareCompletedSetUpdate(set, drafts[set.id], exercise);
        return values ? [{ id: set.id, values }] : [];
      }));
      newExercises = completedAdditionsPayload(additions, drafts);
    } catch (validationError) {
      setError(validationError.message);
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (date !== entry.workout.completedDate) await changeCompletedWorkoutDate(entry.session.id, date);
      for (const change of changes) await updatePerformedSet(change.id, change.values);
      if (newExercises.length) await addCompletedWorkoutExercises(entry.session.id, newExercises);
      await onReload();
      setAdditions([]);
      setDirty(false);
      setOpen(false);
      setNotice('Изменения сохранены.');
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить изменения.');
    } finally {
      setBusy(false);
    }
  }

  const isAdded = exercise => additions.some(item => item.id === exercise.id);
  // One row of a set: «Подход 2» in an exercise, the member's mark («A1») in a round of a superset. The two
  // fields are named by the exercise, as in the running workout (#206).
  const setRow = (exercise, set, caption) => <div className="completed-editor-set" key={set.id}>
    <span>{caption}</span>
    {FIELDS.map(field =>
      <label key={field}>{field === 'weight' ? weightFieldName(exercise) : amountFieldName(exercise)}
        <input type="number" inputMode={field === 'reps' ? 'numeric' : 'decimal'}
          min={field === 'reps' ? '1' : '0'} max={field === 'reps' ? '999' : '10000'}
          step={field === 'reps' ? '1' : 'any'}
          value={drafts[set.id]?.[field] ?? ''}
          onChange={event => change(set.id, field, event.target.value)} disabled={busy} />
      </label>)}
    <label className="completed-editor-completion">
      <input type="checkbox" checked={Boolean(drafts[set.id]?.completed)}
        onChange={event => change(set.id, 'completed', event.target.checked)} disabled={busy} />
      <span>Выполнен</span>
    </label>
  </div>;
  // A superset is shown the way it is done in the workout: round by round, every member in a round.
  const supersetBlock = ({ group, members }) => {
    const rounds = supersetRoundCount(members);
    const added = isAdded(members[0].exercise);
    const warmups = members.flatMap(({ exercise }) => warmupSets(exercise).map(set => setRow(exercise, set, marks.get(exercise.id))));
    return <section className="completed-editor-exercise completed-editor-superset" key={group}>
      <strong>Суперсет · {formatRounds(rounds)}</strong>
      <ol className="completed-editor-superset-members">{members.map(({ exercise }) => <li key={exercise.id}><small>{marks.get(exercise.id)}</small>{exercise.name}</li>)}</ol>
      {warmups.length > 0 && <div className="completed-editor-round"><span className="completed-editor-round-title">Разминка</span>{warmups}</div>}
      {Array.from({ length: rounds }, (_, round) => <div className="completed-editor-round" key={round}>
        <span className="completed-editor-round-title">Круг {round + 1}</span>
        {members.map(({ exercise }) => { const set = workingSets(exercise)[round]; return set ? setRow(exercise, set, marks.get(exercise.id)) : null; })}
      </div>)}
      {added && rounds < 20 && <button className="completed-results-edit-button" type="button" disabled={busy} onClick={() => addRound(group)}>+ Круг</button>}
      {added && <button className="completed-results-edit-button" type="button" disabled={busy} onClick={() => removeDraft(members[0].exercise)}>Убрать суперсет</button>}
    </section>;
  };

  return <section className="completed-results-editor">
    {!open && !dirty && resumeAction}
    <button className="completed-results-edit-button" type="button" disabled={busy || resumeBusy} onClick={() => { setOpen(value => !value); setError(''); }}>
      {open ? 'Скрыть редактирование' : 'Изменить дату и веса'}
    </button>
    {notice && <p className="completed-editor-notice" role="status">{notice}</p>}
    {open && <div className="completed-results-edit-fields">
      <label className="completed-results-date">Дата выполнения
        <input type="date" value={date} max={localToday()} disabled={busy} onChange={event => { setDate(event.target.value); setDirty(true); }} />
      </label>
      {groupSessionExercises(exercises.filter(exercise => exercise.sets.length)).map(block => block.members ? supersetBlock(block) :
        <section className="completed-editor-exercise" key={block.exercise.id}>
          <strong>{block.exercise.name}</strong>
          {block.exercise.sets.map(set => setRow(block.exercise, set, `Подход ${set.setNumber}`))}
          {isAdded(block.exercise) && <>
            {block.exercise.sets.length < 20 && <button className="completed-results-edit-button" type="button" disabled={busy} onClick={() => addSet(block.exercise)}>+ Подход</button>}
            <button className="completed-results-edit-button" type="button" disabled={busy} onClick={() => removeDraft(block.exercise)}>Убрать упражнение</button>
          </>}
        </section>)}
      <WorkoutExerciseAdder onDraftAdd={addDraft} disabled={busy} />
      {error && <p className="completed-editor-error" role="alert">{error}</p>}
      <button className="completed-results-save-button" type="button" disabled={busy} onClick={save}>
        {busy ? 'Сохраняем…' : 'Сохранить изменения'}
      </button>
    </div>}
  </section>;
}
