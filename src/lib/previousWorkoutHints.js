// Issue #100: an empty cell of a set row shows, in grey, what the same set held in the previous workout.
// The previous workout is the latest completed one with this exercise, the same one «История» shows.
import { isWarmupSet, orderSets } from './setOrder.js';

const present = (value) => value !== null && value !== undefined && value !== '';

// Lines the previous sets up with the shown ones: the Nth warm-up with the Nth warm-up of last time,
// the Nth working set with the Nth working set. A set with no counterpart gets null.
export function matchPreviousSets(displaySets, previousSets) {
  const ordered = orderSets(previousSets ?? []);
  const pools = { warmup: ordered.filter(isWarmupSet), working: ordered.filter((set) => !isWarmupSet(set)) };
  const seen = { warmup: 0, working: 0 };
  return new Map((displaySets ?? []).map((set) => {
    const kind = isWarmupSet(set) ? 'warmup' : 'working';
    return [set.id, pools[kind][seen[kind]++] ?? null];
  }));
}

// Issue #289: ✓ on a row records what its empty cells show in grey; a typed value is never replaced.
// Returns `values` itself when there is nothing to add.
export function fillEmptyFromHints(values, hints) {
  const added = Object.entries(hints ?? {}).filter(([field, hint]) => !present(values?.[field]) && present(hint));
  return added.length ? { ...values, ...Object.fromEntries(added) } : values;
}

// What a row shows in grey: last time's weight (kg) and amount; with no amount from last time, the planned one.
// Issue #362: a started workout holds no amount of its own, so from the second workout on the amount is last time's.
export function rowHints(previous, plannedReps) {
  const last = previousValues(previous);
  return { weight: last.weight, reps: last.reps !== '' ? last.reps : plannedReps ? String(plannedReps) : '' };
}

// Issue #362: the plan of a set belongs to the exercise the program put on the card. An exercise put in its
// place during the workout has no plan: with nothing from its own last time its cell stays empty.
// «Вернуть» brings the exercise back, and its plan with it.
export const plannedAmount = (exercise, set) => (exercise?.replacedFrom ? null : set?.plannedReps ?? null);

// Weight (kg) and amount of a set of last time. Issue #222: a set done on the old card of the exercise
// (`fromPredecessor`) holds the same number the new card asks for (setCaptions.js names it); a zero of the old
// card stands for no weight.
export function previousValues(previous) {
  const text = (value) => (present(value) ? String(value) : '');
  return {
    weight: previous?.fromPredecessor && !(Number(previous.weight) > 0) ? '' : text(previous?.weight),
    reps: text(previous?.reps),
  };
}
