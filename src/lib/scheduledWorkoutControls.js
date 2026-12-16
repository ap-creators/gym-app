import { supabase } from './supabase.js';

function assertDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) throw new Error('Выберите новую дату тренировки.');
}

async function requireUser() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Сессия истекла. Войдите в аккаунт ещё раз.');
}

function mapWorkoutControlError(error, fallback) {
  const message = error?.message ?? '';
  if (message.includes('active workout')) return new Error('Сначала завершите или выйдите из текущей тренировки.');
  if (message.includes('cannot be in the past')) return new Error('Новая дата не может быть в прошлом.');
  // #140: two workouts of a program may share a day, so only a date out of order is refused.
  // The older wording still comes from a database without that change.
  if (message.includes('before the previous workout') || message.includes('after the previous workout')) return new Error('Выберите дату не раньше предыдущей тренировки программы.');
  if (message.includes('after the next workout') || message.includes('before the next workout')) return new Error('Для переноса только этой тренировки выберите дату не позже следующей. Либо перенесите эту и все оставшиеся тренировки.');
  if (message.includes('Monday, Wednesday or Friday')) return new Error('Для ритма программы выберите понедельник, среду или пятницу.');
  if (message.includes('Tuesday, Thursday or Saturday')) return new Error('Для ритма программы выберите вторник, четверг или субботу.');
  if (message.includes('overdue workout')) return new Error('День этой тренировки уже прошёл. Нажмите на неё и выберите «Сделать сегодня».');
  if (message.includes('later workout history')) return new Error('Нельзя перестроить расписание после уже сохранённой более поздней тренировки.');
  if (message.includes('not found')) return new Error('Тренировка уже изменилась. Обновите экран.');
  return new Error(fallback);
}

export async function rescheduleScheduledWorkout(scheduledWorkoutId, newDate) {
  assertDate(newDate);
  await requireUser();
  const { data, error } = await supabase.rpc('reschedule_scheduled_workout', {
    p_scheduled_workout_id: scheduledWorkoutId,
    p_new_date: newDate,
  });
  if (error || !data) throw mapWorkoutControlError(error, 'Не удалось перенести тренировку.');
  return data;
}

export async function rescheduleScheduledWorkoutScoped(scheduledWorkoutId, newDate, scope = 'single') {
  assertDate(newDate);
  if (!['single', 'tail'].includes(scope)) throw new Error('Не удалось определить способ переноса.');
  await requireUser();
  const { data, error } = await supabase.rpc('reschedule_scheduled_workout_scoped', {
    p_scheduled_workout_id: scheduledWorkoutId,
    p_new_date: newDate,
    p_scope: scope,
  });
  if (error || !data) throw mapWorkoutControlError(error, 'Не удалось изменить расписание.');
  return data;
}

// #223: the order of a running program. Each call answers with the arrangement as it was,
// and undoWorkoutOrder takes it back. `today` is the day of the phone: the server lives in UTC.
async function changeOrder(name, params, fallback) {
  await requireUser();
  const { data, error } = await supabase.rpc(name, params);
  if (error || !data) throw mapWorkoutControlError(error, fallback);
  return data;
}

// The workout goes to the place of another one, the ones between them shift by one; the dates stay.
export function moveScheduledWorkout(workoutId, targetId, today) {
  return changeOrder('move_scheduled_workout', { p_workout_id: workoutId, p_target_id: targetId, p_today: today }, 'Не удалось изменить порядок тренировок.');
}

export function doScheduledWorkoutToday(workoutId, today) {
  return changeOrder('do_scheduled_workout_today', { p_workout_id: workoutId, p_today: today }, 'Не удалось поставить тренировку на сегодня.');
}

// Skips one or several workouts, the rest move up to the freed dates.
// Answers { finished, undo }: the last workout skipped finishes the program, and that has no undo.
export function skipScheduledWorkouts(workoutIds, today) {
  return changeOrder('skip_scheduled_workouts', { p_workout_ids: workoutIds, p_today: today }, 'Не удалось пропустить тренировку.');
}

export function undoWorkoutOrder(arrangement) {
  return changeOrder('arrange_scheduled_workouts', { p_arrangement: arrangement }, 'Не удалось вернуть прежний порядок.');
}
