// Issue #349: a result of a past workout is corrected in «История». A row of the table opens the sets of
// the exercise in that workout as fields: the weight and the amount of every set, and the unit the weights
// are written in. Typed «40» that was pounds and went down as kilograms is put right by the unit alone.
import { prepareCompletedSetUpdate } from './completedWorkoutEdits.js';
import { labelSets, orderSets } from './setOrder.js';
import { fromDisplayWeight, toDisplayWeight } from './weightUnits.js';

const text = (value) => (value === null || value === undefined ? '' : String(value));

// The rows of the form: every completed set of the exercise in that workout, the warm-ups first and
// named as on the card of a workout («Р1», «1», «2»). The weight is shown in `unit`.
export function historyEditRows(workout, unit = 'kg') {
  return labelSets(orderSets(workout?.sets ?? [])).map((set) => ({
    id: set.id,
    label: set.displayLabel,
    weight: toDisplayWeight(set.weight, unit),
    reps: text(set.reps),
  }));
}

/**
 * What to write: [{ id, values }], `values` for `updatePerformedSet`. A set nothing changed in is left out.
 * `unit`: the unit the weights of the form are in now. `shownUnit`: the unit they were shown in when the form
 * opened. Changing the unit does not recount the numbers: 40 stays 40 and is read in the new unit.
 * A weight nobody touched, in the unit it was shown in, stays as it is stored: 20.41 kg shown as «45» lbs
 * is not rounded a second time.
 * Throws with the words for the person when a number cannot be a result.
 */
export function historyEditChanges(workout, rows, { unit = 'kg', shownUnit = unit, exercise = null } = {}) {
  const byId = new Map((rows ?? []).map((row) => [row.id, row]));
  return (workout?.sets ?? []).flatMap((set) => {
    const row = byId.get(set.id);
    if (!row) return [];
    const typed = text(row.weight).trim().replace(',', '.');
    const untouched = unit === shownUnit && typed === toDisplayWeight(set.weight, shownUnit);
    // A text that is not a number goes on as it is, to be refused in the words of the weight.
    const weight = untouched ? text(set.weight) : typed !== '' && Number.isFinite(Number(typed)) ? fromDisplayWeight(typed, unit) : typed;
    const values = prepareCompletedSetUpdate(set, { weight, reps: text(row.reps).trim(), completed: Boolean(set.completed) }, exercise);
    return values ? [{ id: set.id, values }] : [];
  });
}
