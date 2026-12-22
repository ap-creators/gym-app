import { pickWorkoutOfDay } from './workoutLifecycle.js';

// #142: the home «Тренировка» card pages through every workout of the day.
// Pure helpers: no Supabase and no React here, so tests can run them.

// The page the card opens on. A running workout comes first; otherwise the rule of #140 holds:
// the first workout still to do, and with nothing left to do the first of the day.
export function firstWorkoutSlide(workouts) {
  const list = workouts ?? [];
  const first = list.find((workout) => workout.active) ?? pickWorkoutOfDay(list);
  return Math.max(0, list.indexOf(first));
}

// Status determines the initial page only. Touch handling pauses the timer in WorkoutCarousel.
export function workoutCarouselAutoplays(workouts) {
  return (workouts?.length ?? 0) > 1;
}

// #221: the workout of the running session, if it has a page on this day: its own day and today.
// A one-off workout («Разовая тренировка») has no program; one from a program needs that program active.
export function runningWorkoutOfDay(row, dateKey, todayKey) {
  if (!row || !(row.standalone_owner_id || row.user_programs?.status === 'active')) return null;
  return row.scheduled_date === dateKey || dateKey === todayKey ? row : null;
}

// #299: a workout that was done stays in its day whatever became of its program: the last
// workout of a program completes the program, and the day would otherwise read «Нет тренировки».
// A workout still to do, or a skipped one, is shown only while its program is going.
export function programWorkoutOnHome(row) {
  return Boolean(row) && (row.status === 'completed' || row.user_programs?.status === 'active');
}

// The workouts of the day in the order of the pages: the workouts of the programs as the
// programs order them, then the one-off workouts: the running one, then the finished ones in the order they were finished.
// A workout that is in both lists, or twice in one, takes one page.
export function workoutsOfDay(programRows, standaloneRows) {
  const seen = new Set();
  return [...(programRows ?? []), ...(standaloneRows ?? [])].filter((row) => {
    if (!row?.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}
