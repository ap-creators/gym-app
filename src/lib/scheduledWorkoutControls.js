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
  if (message.includes('overdue workout')) return new Error('Просроченную тренировку нельзя поменять местами с другой. Сначала перенесите её на новую дату.');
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

// Two workouts of a running program trade dates and places in the schedule;
// the rest of the plan stays where it is.
export async function swapScheduledWorkouts(firstWorkoutId, secondWorkoutId) {
  if (!firstWorkoutId || !secondWorkoutId || firstWorkoutId === secondWorkoutId) throw new Error('Выберите тренировку, с которой нужно поменяться местами.');
  await requireUser();
  const { data, error } = await supabase.rpc('swap_scheduled_workouts', {
    p_first_workout_id: firstWorkoutId,
    p_second_workout_id: secondWorkoutId,
  });
  if (error || !data) throw mapWorkoutControlError(error, 'Не удалось поменять тренировки местами.');
  return data;
}

export async function skipScheduledWorkout(scheduledWorkoutId) {
  await requireUser();
  const { data, error } = await supabase.rpc('skip_scheduled_workout', {
    p_scheduled_workout_id: scheduledWorkoutId,
  });
  if (error || !data) throw mapWorkoutControlError(error, 'Не удалось пропустить тренировку.');
  return data;
}
