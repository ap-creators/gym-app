import { entryFieldsV2, validateResultV2 } from './exerciseResultsV2.js';

const editableMetrics = ['weight', 'reps', 'assistance_weight'];

export function editableCompletedSetFields(set) {
  return set.resultV2
    ? entryFieldsV2(set.resultV2.measurement_type).filter(field => editableMetrics.includes(field))
    : ['weight', 'reps'];
}

export function initialCompletedSetDraft(set) {
  return {
    weight: set.resultV2?.weight ?? set.weight ?? '',
    reps: set.resultV2?.reps ?? set.reps ?? '',
    assistance_weight: set.resultV2?.assistance_weight ?? '',
    completed: Boolean(set.completed),
  };
}

function numericValue(raw, field) {
  const input = String(raw ?? '').trim();
  if (!input) return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0 || n > (field === 'reps' ? 999 : 10000))
    throw new Error(field === 'reps' ? 'Проверьте число повторений.' : 'Вес должен быть от 0 до 10 000 кг.');
  if (field === 'reps' && (n < 1 || !/^\d+$/.test(input)))
    throw new Error('Повторения должны быть от 1 до 999.');
  return n;
}

// Checking "Выполнен" is explicit: typed values alone never change status.
// This prepares an updatePerformedSet payload and validates it before any write.
export function prepareCompletedSetUpdate(set, draft) {
  if (!draft) return null;
  const completed = Boolean(draft.completed);
  let modified = completed !== Boolean(set.completed);
  if (set.resultV2) {
    const next = { ...set.resultV2 };
    for (const field of editableCompletedSetFields(set)) {
      const value = numericValue(draft[field], field);
      if ((next[field] ?? null) !== value) {
        next[field] = value;
        modified = true;
      }
    }
    if (!modified) return null;
    const resultV2 = { ...next, completed, set_type: set.setType };
    if (validateResultV2(resultV2).length)
      throw new Error('Нельзя сохранить подход: проверьте обязательные показатели результата и сторону выполнения.');
    return { ...set, resultV2, completed };
  }
  const rawWeight = numericValue(draft.weight, 'weight');
  const rawReps = numericValue(draft.reps, 'reps');
  const weight = rawWeight === null ? '' : String(rawWeight);
  const reps = rawReps === null ? '' : String(rawReps);
  if (completed && rawReps === null)
    throw new Error('Чтобы отметить подход выполненным, укажите количество повторений.');
  modified ||= weight !== String(set.weight ?? '') || reps !== String(set.reps ?? '');
  return modified ? { ...set, weight, reps, completed, resultV2: null } : null;
}

// New cards remain drafts until «Сохранить изменения», with stable IDs for a safe retry.
export function emptyCompletedSet(setNumber) {
  return { id: crypto.randomUUID(), setNumber, setType: 'working', weight: '', reps: '', completed: false, resultV2: null };
}

export function newCompletedExercises(members, rounds, restSeconds) {
  const group = members.length > 1 ? crypto.randomUUID() : null;
  return members.map(member => ({
    id: crypto.randomUUID(), exerciseId: member.id, name: member.name,
    supersetGroup: group, supersetRestSeconds: group ? restSeconds : null,
    sets: Array.from({ length: rounds }, (_, index) => emptyCompletedSet(index + 1)),
  }));
}

// An added exercise with no repetitions in any set is not saved silently: the result would get an
// empty row. The person fills it in or takes it away.
export function completedAdditionsPayload(additions, drafts) {
  return additions.map(exercise => {
    const sets = exercise.sets.map(set => {
      const values = prepareCompletedSetUpdate(set, drafts[set.id]) ?? set;
      return { id: set.id, weight: values.weight === '' ? null : Number(values.weight),
        reps: values.reps === '' ? null : Number(values.reps), completed: Boolean(values.completed) };
    });
    if (!sets.some(set => set.reps !== null))
      throw new Error(`У «${exercise.name}» нет ни одного подхода с повторами. Заполните его или уберите.`);
    return {
      id: exercise.id,
      exercise_id: exercise.exerciseId,
      superset_group: exercise.supersetGroup,
      superset_rest_seconds: exercise.supersetRestSeconds,
      sets,
    };
  });
}
