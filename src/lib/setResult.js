// Issue #206: what the two numbers of a set mean, in one place. A set is stored in one of two formats: the
// columns `weight` and `reps`, or `result_v2` (`resultV2` in the client). Every place that reads a result goes
// through `readSet`, and the captions over the fields (setCaptions.js) are told by the same rules, so what is
// typed under «помощь, кг» is never read as a lifted weight.
import { formatResultV2 } from './exerciseResultsV2.js';
import { toDisplayWeight, weightUnitLabel } from './weightUnits.js';

// Exercises without a measurement contract (the rebuilt base and the user's own) are told by their equipment.
// The catalogue names some of it in two words («Турник / пояс с весом», «Кольца / TRX»): the first one tells.
const OWN_WEIGHT = ['Свой вес', 'Турник', 'Перекладина', 'Брусья', 'Упоры', 'Подвесные петли', 'Гимнастические кольца', 'Кольца', 'Стена'];
const WALKING = ['rebuild_legs_33', 'rebuild_legs_34', 'walking_dumbbell_lunge', 'dumbbell_farmer_carry'];
const PER_IMPLEMENT = ['dumbbell_each', 'kettlebell_each'];

const equipmentOf = (exercise) => String(exercise?.equipment ?? '').split(/,| \/ /)[0].trim();
export const isPerImplement = (loadMode) => PER_IMPLEMENT.includes(loadMode);

// 'lifted': an external weight; 'added': on top of the body, may be empty; 'assistance': the help of a machine.
export function weightKindOf(exercise) {
  const { load_mode: mode, measurement_type: type } = exercise?.metricContract ?? {};
  if (mode || type) {
    if (mode === 'assistance' || type === 'assisted_reps') return 'assistance';
    return ['bodyweight', 'none'].includes(mode) || ['bodyweight_reps', 'duration'].includes(type) ? 'added' : 'lifted';
  }
  if (equipmentOf(exercise) === 'Гравитрон') return 'assistance';
  return OWN_WEIGHT.includes(equipmentOf(exercise)) ? 'added' : 'lifted';
}

// 'reps', 'seconds' or 'steps'.
export function amountKindOf(exercise) {
  const type = exercise?.metricContract?.measurement_type;
  if (type === 'carry' || WALKING.includes(exercise?.canonicalKey)) return 'steps';
  return (type ? type === 'duration' : exercise?.movementType === 'Удержание') ? 'seconds' : 'reps';
}

// The columns of `exercises` the meaning is told by, and a row of them in the words of the workout screen.
export const EXERCISE_KIND_COLUMNS = 'equipment, movement_filter_type, canonical_key, measurement_type, load_mode';
export function exerciseFromRow(row) {
  if (!row) return null;
  return {
    equipment: row.equipment ?? null,
    movementType: row.movement_filter_type ?? null,
    canonicalKey: row.canonical_key ?? null,
    metricContract: row.measurement_type ? { measurement_type: row.measurement_type, load_mode: row.load_mode } : null,
  };
}
// An old card of the base may hold neither a contract nor equipment. Beside its new card it is read as that
// one: they were matched as the same movement with the same kind of load (exercisePredecessors.js).
export const exerciseMeaning = (own, current) => (own?.metricContract || equipmentOf(own) ? own : current ?? own);

const numberOf = (value) => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));

/**
 * A stored set of either format, with its exercise: { weightKind, amountKind, weight, amount, perImplement,
 * completed, setType, stored }. Weight is in kilograms as it was recorded; an empty number is null.
 * Cardio and a carry measured by distance or time are outside the two numbers: both kinds are null, and
 * their text is told by `stored`, the row of results v2.
 */
export function readSet(set, exercise = null) {
  const stored = set?.resultV2 ?? null;
  const base = { completed: Boolean(set?.completed) && stored?.completed !== false, setType: set?.setType ?? null, stored,
    perImplement: isPerImplement(stored?.load_mode) };
  const outside = stored && (stored.measurement_type === 'cardio' || (stored.measurement_type === 'carry' && stored.reps == null));
  if (outside) return { ...base, weightKind: null, amountKind: null, weight: null, amount: null };
  // A results v2 row says itself what it measures; only walking is told by the exercise.
  const measured = stored ? { metricContract: stored, canonicalKey: exercise?.canonicalKey } : exercise;
  const amountKind = amountKindOf(measured);
  const kind = weightKindOf(measured);
  // What is carried while walking is a weight, also in a lunge that can be done without one.
  const weightKind = amountKind === 'steps' && kind === 'added' ? 'lifted' : kind;
  return {
    ...base, weightKind, amountKind,
    weight: numberOf(!stored ? set?.weight : weightKind === 'assistance' ? stored.assistance_weight : stored.weight),
    amount: numberOf(!stored ? set?.reps : amountKind === 'seconds' ? stored.duration_seconds : stored.reps),
  };
}

export const resultKind = (result) => (result?.weightKind ? `${result.weightKind}:${result.amountKind}` : null);

// Tonnage: completed working sets, a lifted or an added weight by its repetitions or steps. The body itself,
// the help of a machine and seconds give nothing; the weight is never doubled per implement.
export function setTonnage(result) {
  if (!result?.completed || result.setType !== 'working') return 0;
  if (!['lifted', 'added'].includes(result.weightKind) || !['reps', 'steps'].includes(result.amountKind)) return 0;
  return result.weight > 0 && result.amount > 0 ? result.weight * result.amount : 0;
}

// The estimated maximum exists only for a lifted weight by repetitions.
export function estimatedMax(result) {
  return resultKind(result) === 'lifted:reps' && result.weight > 0 && result.amount > 0 ? result.weight * (1 + result.amount / 30) : 0;
}

// What can be the best set or a record: a completed working set with the numbers its rule needs. A set on an
// assisted machine without the help written down is not known to be done without it.
export function isRanked(result) {
  if (!result?.completed || result.setType !== 'working' || !resultKind(result) || !(result.amount > 0)) return false;
  if (resultKind(result) === 'lifted:reps') return result.weight > 0;
  return result.weightKind !== 'assistance' || result.weight !== null;
}

// Positive: a is better; 0: equal; null: measured differently, never compared.
export function compareResults(a, b) {
  const kind = resultKind(a);
  if (!kind || kind !== resultKind(b)) return null;
  const weight = Math.sign((a.weight ?? 0) - (b.weight ?? 0));
  const amount = Math.sign((a.amount ?? 0) - (b.amount ?? 0));
  if (kind === 'lifted:reps') {
    const gain = estimatedMax(a) - estimatedMax(b);
    return Math.abs(gain) <= 0.0001 ? 0 : Math.sign(gain);
  }
  if (a.weightKind === 'assistance') return -weight || amount;
  return a.amountKind === 'seconds' ? amount || weight : weight || amount;
}

// The best of `items` for every kind among them: Map(kind → item). `resultOf` finds the result of an item.
export function bestByKind(items, resultOf = (item) => item) {
  const best = new Map();
  for (const item of items) {
    const result = resultOf(item);
    if (!isRanked(result)) continue;
    const current = best.get(resultKind(result));
    if (!current || compareResults(result, resultOf(current)) > 0) best.set(resultKind(result), item);
  }
  return best;
}

export function stepsWord(count) {
  const tens = count % 100;
  const ones = count % 10;
  if (ones === 1 && tens !== 11) return 'шаг';
  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'шага' : 'шагов';
}

// «40 кг × 8», «+10 кг × 8», «8 повт.», «помощь 20 кг × 6», «45 сек», «10 кг × 24 шага»; '' when nothing is
// recorded. With `unit` the weight is shown in it, rounded; without it, in kilograms as it was recorded.
export function resultText(result, unit = null) {
  if (!result) return '';
  if (!resultKind(result)) return formatResultV2(result.stored);
  const { weightKind, amountKind, weight, amount } = result;
  const load = weight === null || (weightKind === 'added' && weight <= 0) ? ''
    : `${{ added: '+', assistance: 'помощь ' }[weightKind] ?? ''}${unit ? toDisplayWeight(weight, unit) : weight} ${weightUnitLabel(unit)}${result.perImplement ? ' / снаряд' : ''}`;
  if (!(amount > 0)) return load && weight > 0 ? load : '';
  const named = `${amount} ${amountKind === 'seconds' ? 'сек' : amountKind === 'steps' ? stepsWord(amount) : 'повт.'}`;
  if (!load) return named;
  return `${load} × ${amountKind === 'reps' ? amount : named}`;
}
