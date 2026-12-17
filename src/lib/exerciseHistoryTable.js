// Issue #160: «История» of an exercise is one table. A row is a completed workout, newest first;
// a column is a working set; a cell is the weight over the reps. A value that grew since the workout
// before is marked, so progress is read down a column. Warm-ups are left out: they say nothing of it.
import { toDisplayWeight, weightUnitLabel } from './weightUnits.js';

const PER_IMPLEMENT = ['dumbbell_each', 'kettlebell_each'];
const present = (value) => value !== null && value !== undefined && value !== '';
const amount = (value) => (present(value) && Number.isFinite(Number(value)) ? Number(value) : null);

// What a set is compared by. Two sets are compared only when they were measured the same way:
// a weight × reps set of the old kind is never held against a results v2 set, a per-dumbbell weight
// never against a whole load. `load` first, then `work`: more weight is growth, and so are more
// reps (or seconds, or metres) with the same weight. Cardio has no single «more», so it is not compared.
function measure(set) {
  const result = set?.resultV2;
  if (!set) return null;
  if (!result) {
    const weight = amount(set.weight);
    const reps = amount(set.reps);
    return weight === null && reps === null ? null : { way: 'legacy', load: weight ?? 0, work: reps ?? 0 };
  }
  const way = `${result.measurement_type}:${result.load_mode}`;
  switch (result.measurement_type) {
    case 'weight_reps':
    case 'bodyweight_reps':
      return { way, load: amount(result.weight) ?? 0, work: amount(result.reps) ?? 0 };
    // Less help is more work.
    case 'assisted_reps':
      return { way, load: -(amount(result.assistance_weight) ?? 0), work: amount(result.reps) ?? 0 };
    case 'duration':
      return { way, load: amount(result.weight) ?? 0, work: amount(result.duration_seconds) ?? 0 };
    case 'carry':
      return { way, load: amount(result.weight) ?? 0, work: amount(result.reps) ?? amount(result.distance_meters) ?? amount(result.duration_seconds) ?? 0 };
    default:
      return null;
  }
}

export function setGrew(set, olderSet) {
  const now = measure(set);
  const before = measure(olderSet);
  if (!now || !before || now.way !== before.way) return false;
  return now.load > before.load || (now.load === before.load && now.work > before.work);
}

// A cell has two lines: `value` (the weight, or the only number there is) and `detail` (the reps).
// `kind` says what `value` is, for the caption over the table. The set is stored in kilograms;
// `unit` is the one its workout is shown in (#123).
export function historyCell(set, unit = 'kg') {
  const shown = (value) => (unit === 'lb' ? toDisplayWeight(value, unit) : String(value));
  const result = set.resultV2;
  if (!result) {
    const weight = toDisplayWeight(set.weight, unit);
    return { kind: 'weight', value: weight === '' ? '—' : weight, detail: present(set.reps) ? `× ${set.reps}` : '' };
  }
  const reps = present(result.reps) ? `× ${result.reps}` : '';
  const seconds = present(result.duration_seconds) ? `${result.duration_seconds} с` : '';
  const metres = present(result.distance_meters) ? `${result.distance_meters} м` : '';
  switch (result.measurement_type) {
    case 'weight_reps':
      return { kind: PER_IMPLEMENT.includes(result.load_mode) ? 'each' : 'weight', value: present(result.weight) ? shown(result.weight) : '—', detail: reps };
    case 'bodyweight_reps':
      return amount(result.weight) > 0
        ? { kind: 'other', value: `+${shown(result.weight)}`, detail: reps }
        : { kind: 'other', value: present(result.reps) ? String(result.reps) : '—', detail: 'повт.' };
    case 'assisted_reps':
      return { kind: 'other', value: present(result.assistance_weight) ? `−${shown(result.assistance_weight)}` : '—', detail: reps };
    case 'carry':
      return { kind: 'other', value: present(result.weight) ? shown(result.weight) : '—', detail: reps || metres || seconds };
    case 'duration':
      return amount(result.weight) > 0 ? { kind: 'other', value: `+${shown(result.weight)}`, detail: seconds } : { kind: 'other', value: seconds || '—', detail: '' };
    default:
      return { kind: 'other', value: seconds || metres || '—', detail: seconds ? metres : '' };
  }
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
export function historyCaption(rows, unit = 'kg') {
  const kinds = new Set(rows.flatMap((row) => row.cells.map((cell) => cell.kind)));
  if (kinds.size !== 1 || kinds.has('other')) return 'Рабочие подходы';
  return `Рабочие подходы · ${kinds.has('each') ? 'вес одного снаряда' : 'вес'}, ${weightUnitLabel(unit)} × повторы`;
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
