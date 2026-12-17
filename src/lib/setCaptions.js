// The captions over the two fields of a set, agreed with the owner (December 2026). Always two fields:
// the weight on the left, the amount on the right. One short word each, so a caption never wraps or ends
// in an ellipsis, down to a 320px phone and with «lbs».
import { weightUnitLabel } from './weightUnits.js';

const PER_IMPLEMENT = ['dumbbell_each', 'kettlebell_each'];
// Exercises without a measurement contract (the rebuilt base and the user's own) are told by their equipment.
const OWN_WEIGHT = ['Свой вес', 'Турник', 'Брусья', 'Подвесные петли'];
const WALKING = ['rebuild_legs_33', 'rebuild_legs_34', 'walking_dumbbell_lunge', 'dumbbell_farmer_carry'];

const equipmentOf = (exercise) => String(exercise?.equipment ?? '').split(',')[0].trim();

export function weightCaption(exercise, unit = 'kg') {
  const name = weightUnitLabel(unit);
  const mode = exercise?.metricContract?.load_mode;
  if (mode ? PER_IMPLEMENT.includes(mode) : false) return `${name}/шт.`;
  if (mode ? mode === 'assistance' : equipmentOf(exercise) === 'Гравитрон') return `помощь, ${name}`;
  if (mode ? ['bodyweight', 'none'].includes(mode) : OWN_WEIGHT.includes(equipmentOf(exercise))) return `доп. ${name}`;
  return name;
}

export function amountCaption(exercise) {
  const type = exercise?.metricContract?.measurement_type;
  if (type === 'carry' || WALKING.includes(exercise?.canonicalKey)) return 'шаги';
  if (type ? type === 'duration' : exercise?.movementType === 'Удержание') return 'сек';
  return 'повт.';
}

// Captions by field of a results v2 row.
export function fieldCaption(field, exercise, unit = 'kg') {
  if (field === 'weight' || field === 'assistance_weight') return weightCaption(exercise, unit);
  if (field === 'duration_seconds') return 'сек';
  if (field === 'distance_meters') return 'м';
  return amountCaption(exercise);
}
