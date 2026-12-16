// Changing the order of the workouts of a running program (#223): what the sheets offer and
// what is said after a change. The change itself is made by the database, see
// scheduledWorkoutControls.js; here a workout is
// { id, workoutName, scheduledDate, sequenceNumber, status }.

const DATE_FORMAT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

export function planDate(value) {
  return value ? DATE_FORMAT.format(new Date(`${value}T12:00:00`)) : '';
}

export function planDay(value, today) {
  return value === today ? 'сегодня' : planDate(value);
}

// The workouts still to do from today on, in the order of their dates. They can be dragged:
// the dates stay and the workouts move along them. One whose day has passed is not among them.
export function workoutQueue(workouts, today) {
  return (workouts ?? [])
    .filter((item) => item.status === 'scheduled' && item.scheduledDate && item.scheduledDate >= today)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.sequenceNumber - b.sequenceNumber);
}

export function moveInQueue(queue, from, to) {
  const next = queue.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// «Что делаем сегодня?»: the nearest workout of every other name. A program whose workouts all
// share one name offers the next three of them instead.
export function todayChoices(workouts, current, today) {
  const others = workoutQueue(workouts, today).filter((item) => item.id !== current.id && item.scheduledDate > today);
  const seen = new Set([current.workoutName]);
  const named = others.filter((item) => !seen.has(item.workoutName) && seen.add(item.workoutName));
  return named.length ? named : others.slice(0, 3);
}

// Where today's workout goes when another one takes its place.
export function displacedDate(workouts, current, today) {
  if (current.scheduledDate !== today) return null;
  return workoutQueue(workouts, today).filter((item) => item.id !== current.id)[0]?.scheduledDate ?? null;
}

// The names a workout can be skipped by «до конца программы», in the order of the plan.
export function plannedNames(workouts) {
  return [...new Set((workouts ?? []).filter((item) => item.status === 'scheduled').map((item) => item.workoutName))];
}

export function plannedIdsByName(workouts, names) {
  return (workouts ?? []).filter((item) => item.status === 'scheduled' && names.includes(item.workoutName)).map((item) => item.id);
}

// What a single skip does to the rest of the plan, for the line under «Только один раз».
export function singleSkipEffect(workouts, item, today) {
  const rest = (workouts ?? []).filter((row) => row.status === 'scheduled' && row.id !== item.id);
  if (!rest.length) return 'это последняя тренировка, программа завершится';
  const movesUp = item.scheduledDate >= today && workoutQueue(rest, today).some((row) => row.scheduledDate >= item.scheduledDate);
  return movesUp ? 'следующие сдвинутся на её место' : 'остальные останутся на своих датах';
}

export function todayNotice(workouts, chosen, today) {
  const replaced = workoutQueue(workouts, today).find((item) => item.scheduledDate === today && item.id !== chosen.id);
  const moved = replaced && chosen.scheduledDate > today ? displacedDate(workouts, replaced, today) : null;
  if (moved && moved !== today) return `Сегодня «${chosen.workoutName}». «${replaced.workoutName}» теперь ${planDate(moved)}`;
  return `Сегодня «${chosen.workoutName}». Остальные остались на своих датах`;
}
