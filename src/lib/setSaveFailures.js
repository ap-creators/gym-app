// Issue #179: a set that did not reach the server is shown by its own row, without text. Words are left for
// two cases: finishing or adding an exercise over unsaved sets, and values the server refuses.
const GENERIC = 'Не удалось сохранить подход.';

export const listWithAnd = (items) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} и ${items.at(-1)}`;

export function groupSetLabels(rows) {
  const groups = new Map();
  for (const row of rows) groups.set(row.exerciseName, [...(groups.get(row.exerciseName) ?? []), row.setLabel]);
  return [...groups];
}

// What is left of the server's message once the set is named: the reason and what to do.
const reasonOf = (message) => String(message ?? '').replace(GENERIC, '').trim();

// `rows`: `{ exerciseName, setLabel, message }`, top to bottom as on the screen.
export function failedSetsMessage(rows) {
  if (!rows.length) return '';
  const reason = reasonOf(rows.at(-1).message);
  const groups = groupSetLabels(rows);
  const [[name, labels]] = groups;
  const named = groups.length > 1
    ? `Не сохранены подходы: ${groups.map(([exercise, sets]) => `«${exercise}» — ${sets.join(', ')}`).join('; ')}.`
    : labels.length > 1
      ? `Не сохранены подходы ${listWithAnd(labels)} в упражнении «${name}».`
      : `Не сохранён подход ${labels[0]} в упражнении «${name}».`;
  return reason ? `${named} ${reason}` : named;
}

// The error the screens that wait for the saves (finishing, adding an exercise) show. `order` is the row's place on the screen.
export function failedSetsError(rows) {
  const failedSets = [...rows].sort((a, b) => a.order - b.order);
  const error = new Error(failedSetsMessage(failedSets));
  error.failedSets = failedSets;
  return error;
}

// `completed` is what the user last asked for. A failed ✓ is kept until a save carries it: the values
// alone may be saved right after it, with the set still unticked.
export function withSaveFailure(failures, setId, { message, invalidValues = false, completed, ticked = false }) {
  return { ...failures, [setId]: { message, invalidValues, completed: ticked ? completed : failures[setId]?.completed ?? completed } };
}
export function withoutSaveFailure(failures, setId, completed = failures[setId]?.completed) {
  if (!failures[setId] || failures[setId].completed !== completed) return failures;
  const { [setId]: _saved, ...rest } = failures;
  return rest;
}

// ↻ stands in place of ✓ when there is a ✓ to repeat. An unticked set whose typed values alone did not get
// through keeps ✓: the tap sends the values too, and «repeat» there would leave the set unticked.
export const repeatsSave = (failure, completed) => Boolean(failure && (failure.completed || completed));

// Refused values: sending them again cannot help, so the footer says what to correct. In the order of the screen.
export function refusedSetRows(exercises, failures, displaySetsOf) {
  if (!Object.keys(failures).length) return [];
  return exercises.flatMap((exercise) => displaySetsOf(exercise.sets)
    .filter((set) => failures[set.id]?.invalidValues)
    .map((set) => ({ exerciseName: exercise.name, setLabel: set.displayLabel, message: failures[set.id].message })));
}
