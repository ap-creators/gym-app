import { amountKindOf, exerciseFromRow } from './setResult.js';

export function initialCompletedSetDraft(set) {
  return { weight: set.weight ?? '', reps: set.reps ?? '', completed: Boolean(set.completed) };
}

// What the second field holds, in the words of a refusal (setResult.js tells which).
const AMOUNTS = {
  reps: { check: 'Проверьте число повторений.', range: 'Повторения должны быть от 1 до 999.', missing: 'количество повторений' },
  seconds: { check: 'Проверьте число секунд.', range: 'Секунды должны быть от 1 до 999.', missing: 'время в секундах' },
  steps: { check: 'Проверьте число шагов.', range: 'Шаги должны быть от 1 до 999.', missing: 'количество шагов' },
};

function numericValue(raw, field, amount) {
  const input = String(raw ?? '').trim();
  if (!input) return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0 || n > (field === 'reps' ? 999 : 10000))
    throw new Error(field === 'reps' ? amount.check : 'Вес должен быть от 0 до 10 000 кг.');
  if (field === 'reps' && (n < 1 || !/^\d+$/.test(input))) throw new Error(amount.range);
  return n;
}

// Checking "Выполнен" is explicit: typed values alone never change status.
// This prepares an updatePerformedSet payload and validates it before any write.
export function prepareCompletedSetUpdate(set, draft, exercise = null) {
  if (!draft) return null;
  const amount = AMOUNTS[amountKindOf(exercise)];
  const completed = Boolean(draft.completed);
  const rawWeight = numericValue(draft.weight, 'weight', amount);
  const rawReps = numericValue(draft.reps, 'reps', amount);
  const weight = rawWeight === null ? '' : String(rawWeight);
  const reps = rawReps === null ? '' : String(rawReps);
  if (completed === Boolean(set.completed) && weight === String(set.weight ?? '') && reps === String(set.reps ?? '')) return null;
  if (completed && rawReps === null)
    throw new Error(`Чтобы отметить подход выполненным, укажите ${amount.missing}.`);
  return { ...set, weight, reps, completed };
}

// New cards remain drafts until «Сохранить изменения», with stable IDs for a safe retry.
export function emptyCompletedSet(setNumber) {
  return { id: crypto.randomUUID(), setNumber, setType: 'working', weight: '', reps: '', completed: false };
}

export function newCompletedExercises(members, rounds, restSeconds) {
  const group = members.length > 1 ? crypto.randomUUID() : null;
  return members.map(member => ({
    ...exerciseFromRow(member), id: crypto.randomUUID(), exerciseId: member.id, name: member.name,
    supersetGroup: group, supersetRestSeconds: group ? restSeconds : null,
    sets: Array.from({ length: rounds }, (_, index) => emptyCompletedSet(index + 1)),
  }));
}

// An added exercise with no amount (repetitions, seconds or steps) in any set is not saved silently: the result would get an
// empty row. The person fills it in or takes it away.
export function completedAdditionsPayload(additions, drafts) {
  return additions.map(exercise => {
    const sets = exercise.sets.map(set => {
      const values = prepareCompletedSetUpdate(set, drafts[set.id], exercise) ?? set;
      return { id: set.id, weight: values.weight === '' ? null : Number(values.weight),
        reps: values.reps === '' ? null : Number(values.reps), completed: Boolean(values.completed) };
    });
    if (!sets.some(set => set.reps !== null))
      throw new Error(`У «${exercise.name}» нет ни одного подхода с ${{ reps: 'повторами', seconds: 'временем', steps: 'шагами' }[amountKindOf(exercise)]}. Заполните его или уберите.`);
    return {
      id: exercise.id,
      exercise_id: exercise.exerciseId,
      superset_group: exercise.supersetGroup,
      superset_rest_seconds: exercise.supersetRestSeconds,
      sets,
    };
  });
}
