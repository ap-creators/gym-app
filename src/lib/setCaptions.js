// The captions over the two fields of a set, agreed with the owner (December 2026). Always two fields:
// the weight on the left, the amount on the right. One short word each, so a caption never wraps or ends
// in an ellipsis, down to a 320px phone and with «lbs». What the numbers are is told by setResult.js, by
// which the recorded sets are read as well.
import { amountKindOf, isPerImplement, weightKindOf } from './setResult.js';
import { weightUnitLabel } from './weightUnits.js';

export function weightCaption(exercise, unit = 'kg') {
  const name = weightUnitLabel(unit);
  if (isPerImplement(exercise?.metricContract?.load_mode)) return `${name}/шт.`;
  return { assistance: `помощь, ${name}`, added: `доп. ${name}`, lifted: name }[weightKindOf(exercise)];
}

export function amountCaption(exercise) {
  return { reps: 'повт.', seconds: 'сек', steps: 'шаги' }[amountKindOf(exercise)];
}

// Captions by field of a results v2 row.
export function fieldCaption(field, exercise, unit = 'kg') {
  if (field === 'weight' || field === 'assistance_weight') return weightCaption(exercise, unit);
  if (field === 'duration_seconds') return 'сек';
  if (field === 'distance_meters') return 'м';
  return amountCaption(exercise);
}
