// Issue #160: «История» of an exercise is one table. A row is a completed workout, newest first;
// a column is a working set; a cell is the weight over the reps. A value that grew since the workout
// before is marked, so progress is read down a column. Warm-ups are left out: they say nothing of it.
import { compareResults, readSet, resultKind, stepsWord } from './setResult.js';
import { toDisplayWeight, weightUnitLabel } from './weightUnits.js';

const present = (value) => value !== null && value !== undefined && value !== '';
// The loaded sets carry the result read by their card; a set by itself is read as weight × reps.
const resultOf = (set) => set?.result ?? readSet(set);

// Two sets are compared only when they were measured the same way. Weight × reps: more weight is growth, and so
// are more reps with the same weight; a set of the old format is not held against a results v2 set, nor a weight
// per dumbbell against a whole load. The other kinds grow by the rule of their record (setResult.js, #206).
// Cardio has no single «more», so it is not compared.
export function setGrew(set, olderSet) {
  if (!set || !olderSet) return false;
  const now = resultOf(set);
  const before = resultOf(olderSet);
  if (resultKind(now) !== 'lifted:reps') return compareResults(now, before) > 0;
  if (resultKind(before) !== 'lifted:reps' || (now.stored?.load_mode ?? 'columns') !== (before.stored?.load_mode ?? 'columns')) return false;
  const load = (now.weight ?? 0) - (before.weight ?? 0);
  return load > 0 || (load === 0 && (now.amount ?? 0) > (before.amount ?? 0));
}

// A cell has two lines: `value` (the weight, or the only number there is) and `detail` (the reps).
// `kind` says what the numbers are, for the caption over the table. The set is stored in kilograms;
// `unit` is the one its workout is shown in (#123).
export function historyCell(set, unit = 'kg') {
  const shown = (value) => (unit === 'lb' ? toDisplayWeight(value, unit) : String(value));
  const result = resultOf(set);
  const kind = resultKind(result);
  if (!kind) {
    const seconds = present(result.stored.duration_seconds) ? `${result.stored.duration_seconds} с` : '';
    const metres = present(result.stored.distance_meters) ? `${result.stored.distance_meters} м` : '';
    if (result.stored.measurement_type === 'carry') return { kind: 'other', value: present(result.stored.weight) ? shown(result.stored.weight) : '—', detail: metres || seconds };
    return { kind: 'other', value: seconds || metres || '—', detail: seconds ? metres : '' };
  }
  const { weightKind, amountKind, weight, amount } = result;
  const word = { reps: 'повт.', seconds: 'сек', steps: stepsWord(amount ?? 0) }[amountKind];
  // Nothing but the amount: own weight, a hold, a walk without a weight.
  if (kind !== 'lifted:reps' && weightKind !== 'assistance' && !(weight > 0)) return { kind: 'other', value: present(amount) ? String(amount) : '—', detail: present(amount) ? word : '' };
  const sign = { added: '+', assistance: '−' }[weightKind] ?? '';
  return {
    kind: kind === 'lifted:reps' ? (result.perImplement ? 'each' : 'weight') : `${result.perImplement ? 'each:' : ''}${kind}`,
    value: weight === null ? '—' : `${sign}${shown(weight)}`,
    detail: !present(amount) ? '' : amountKind === 'seconds' ? `${amount} ${word}` : `× ${amount}`,
  };
}

// `workouts`: the completed workouts with the exercise, newest first, each { id, date, sets }.
// `unitAt(time)` gives the unit kept for a workout done at that time (#123).
// A workout without a completed working set has a row only for its note. A set is compared with the set of the same
// number in the row under it, the workout before, whichever page that row is on.
export function buildHistoryRows(workouts, unitAt = () => 'kg') {
  const listed = (workouts ?? [])
    .map((workout) => ({ ...workout, working: (workout.sets ?? []).filter((set) => set.setType !== 'warmup') }))
    .filter((workout) => workout.working.length > 0 || workout.note);
  return listed.map((workout, index) => {
    const older = listed.slice(index + 1).find((item) => item.working.length > 0);
    const unit = unitAt(workout.working[0]?.completedAt ?? workout.date);
    return {
      id: workout.id,
      date: workout.date,
      unit,
      note: workout.note || '',
      cells: workout.working.map((set, position) => ({ id: set.id, ...historyCell(set, unit), grew: setGrew(set, older?.working[position]) })),
    };
  });
}

// The rows on screen: `size` of them from `offset`. The oldest page is a full one as well, so the
// sheet keeps its height while the list is turned over. `columns` is the longest workout on the page.
export function historyPage(rows, offset, size) {
  const start = Math.max(0, Math.min(offset, rows.length - size));
  const shown = rows.slice(start, start + size);
  return {
    rows: shown,
    offset: start,
    columns: Math.max(1, ...shown.map((row) => row.cells.length)),
    hasOlder: start + size < rows.length,
    hasNewer: start > 0,
  };
}

// What the numbers of the table are, named once over it: the unit is not repeated in the cells.
const CELL_NAMES = {
  weight: ['вес', 'повторы'], each: ['вес одного снаряда', 'повторы'], 'added:reps': ['доп. вес', 'повторы'], 'assistance:reps': ['помощь', 'повторы'],
  'lifted:steps': ['вес', 'шаги'], 'each:lifted:steps': ['вес одного снаряда', 'шаги'],
};
export function historyCaption(rows, unit = 'kg') {
  const kinds = new Set(rows.flatMap((row) => row.cells.map((cell) => cell.kind)));
  const names = kinds.size === 1 ? CELL_NAMES[[...kinds][0]] : null;
  return names ? `Рабочие подходы · ${names[0]}, ${weightUnitLabel(unit)} × ${names[1]}` : 'Рабочие подходы';
}

const sameYear = (date, now) => date.getFullYear() === new Date(now).getFullYear();
// «22 нояб» in a row of the table; a workout of another year is «28.10.25».
export function formatHistoryShortDate(value, now = new Date()) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return sameYear(date, now)
    ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date).replace(/\./g, '')
    : new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(date);
}
// «22 ноября» beside the best set; with the year when it is not this one.
export function formatHistoryDay(value, now = new Date()) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return sameYear(date, now)
    ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date)
    : new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}
