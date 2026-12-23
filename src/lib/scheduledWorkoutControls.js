import { supabase } from './supabase.js';
import { singleMoveArrangement, tailBeforeMove } from './workoutOrder.js';

function assertDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) throw new Error('Выберите новую дату тренировки.');
}

async function requireUser() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Сессия истекла. Войдите в аккаунт ещё раз.');
}

function mapWorkoutControlError(error, fallback) {
  const message = error?.message ?? '';
  // #293: the rest of the plan changes during a workout, only the workout going on stays on its day.
  if (message.includes('workout that is going on')) return new Error('Тренировку, которая сейчас идёт, перенести нельзя.');
  // A database without that change closes the whole plan: the order screens offer to finish first.
  if (message.includes('active workout')) return Object.assign(new Error('Сначала завершите или выйдите из текущей тренировки.'), { code: 'workout-running' });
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

// #292: a workout goes to another date. «Только эту тренировку» moves that one alone to any day
// from today on: it steps over the workouts it passes and they keep their dates. «Эту и все
// оставшиеся» moves it and recounts the ones after it by the rhythm of the program.
// Answers the arrangement as it was, for «Вернуть».
export async function moveWorkoutToDate(workoutId, newDate, scope, today) {
  assertDate(newDate);
  if (!['single', 'tail'].includes(scope)) throw new Error('Не удалось определить способ переноса.');
  if (today && newDate < today) throw new Error('Новая дата не может быть в прошлом.');
  await requireUser();
  const fallback = 'Не удалось перенести тренировку.';
  const { data: workout, error: workoutError } = await supabase.from('scheduled_workouts')
    .select('user_program_id, status, user_programs(start_date)').eq('id', workoutId).maybeSingle();
  if (workoutError) throw new Error(fallback);
  if (!workout) throw new Error('Тренировка уже изменилась. Обновите экран.');
  // A skipped workout that comes back is the server's own case, with its rules about the history.
  if (workout.status !== 'scheduled') { await rescheduleScheduledWorkoutScoped(workoutId, newDate, scope); return null; }
  const { data: plan, error: planError } = await supabase.from('scheduled_workouts')
    .select('id, sequence_number, scheduled_date, status').eq('user_program_id', workout.user_program_id).in('status', ['scheduled', 'completed']).order('sequence_number');
  if (planError || !plan?.length) throw new Error(fallback);
  const moved = plan.find((row) => row.id === workoutId);
  // A workout done after this one closes the move, as it does on the server.
  if (moved && plan.some((row) => row.status === 'completed' && row.sequence_number > moved.sequence_number)) throw new Error('Нельзя перестроить расписание после уже сохранённой более поздней тренировки.');
  const rows = plan.filter((row) => row.status === 'scheduled');
  if (scope === 'tail') {
    const before = { user_program_id: workout.user_program_id, start_date: workout.user_programs?.start_date ?? null, workouts: tailBeforeMove(rows, workoutId) };
    await rescheduleScheduledWorkoutScoped(workoutId, newDate, 'tail');
    return before.workouts.length ? before : null;
  }
  const workouts = singleMoveArrangement(rows, workoutId, newDate);
  if (!workouts) throw new Error('Тренировка уже изменилась. Обновите экран.');
  // The program starts on the day of its first workout.
  const first = workouts.find((row) => row.sequence_number === 1);
  return changeOrder('arrange_scheduled_workouts', { p_arrangement: { user_program_id: workout.user_program_id, start_date: first?.scheduled_date ?? null, workouts } }, fallback);
}

// #293: the workout going on now, running or paused: «Сделать сегодня» offers to finish it first.
// Null when there is none, or when it cannot be read: then the change is simply tried.
export async function findRunningWorkout() {
  try {
    const { data, error } = await supabase.from('workout_sessions').select('scheduled_workout_id, paused_at, scheduled_workouts(workout_name)').eq('status', 'active').limit(1);
    const row = error ? null : data?.[0];
    return row?.scheduled_workout_id ? { id: row.scheduled_workout_id, workoutName: row.scheduled_workouts?.workout_name || 'Тренировка', paused: Boolean(row.paused_at) } : null;
  } catch {
    return null;
  }
}

export function undoWorkoutOrder(arrangement) {
  return changeOrder('arrange_scheduled_workouts', { p_arrangement: arrangement }, 'Не удалось вернуть прежний порядок.');
}
