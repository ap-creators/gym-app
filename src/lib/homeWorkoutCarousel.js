import { pickWorkoutOfDay } from './workoutLifecycle.js';

// #142: the home «Тренировка» card pages through every workout of the day.
// Pure helpers: no Supabase and no React here, so tests can run them.

// A workout the card still asks the user to act on: «Продолжить», «Начать», «Перенести на сегодня».
export function workoutAwaitsAction(workout) {
  return Boolean(workout) && (Boolean(workout.active) || Boolean(workout.recovery) || workout.status === 'scheduled');
}

// The page the card opens on. A running workout comes first; otherwise the rule of #140 holds:
// the first workout still to do, and with nothing left to do the first of the day.
export function firstWorkoutSlide(workouts) {
  const list = workouts ?? [];
  const first = list.find((workout) => workout.active) ?? pickWorkoutOfDay(list);
  return Math.max(0, list.indexOf(first));
}

// The card turns its pages by itself, like the advertising banner, only when the day is settled.
// While a workout waits to be started or continued, its button must not slide away from the finger.
export function workoutCarouselAutoplays(workouts) {
  const list = workouts ?? [];
  return list.length > 1 && !list.some(workoutAwaitsAction);
}

// The workouts of the day in the order of the pages: the workouts of the programs as the
// programs order them, then the finished one-off workouts in the order they were finished.
// A workout that is in both lists, or twice in one, takes one page.
export function workoutsOfDay(programRows, standaloneRows) {
  const seen = new Set();
  return [...(programRows ?? []), ...(standaloneRows ?? [])].filter((row) => {
    if (!row?.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}
