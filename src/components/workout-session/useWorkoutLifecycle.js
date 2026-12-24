import { useEffect, useState } from 'react';
import { describeRequestError, withDeadline } from '../../lib/requestResilience.js';
import { supabase } from '../../lib/supabase.js';
import { useChanged } from '../../lib/useChanged.js';

const LIFECYCLE_DEADLINE_MS = 30_000;

// Where the workout stands on the server before it is shown: on pause, on another day, running.
// `version` grows when this workout changed, and the check runs again.
export function useWorkoutLifecycle(scheduledWorkoutId, version) {
  const [lifecycle, setLifecycle] = useState({ loading: true, error: '', paused: false, hasActiveSession: false, scheduledDate: '', status: '', canShiftTail: true });

  // Another workout, or this one changed: its state is checked again.
  const lifecycleRequestChanged = useChanged(scheduledWorkoutId, version);
  if (lifecycleRequestChanged) setLifecycle((current) => ({ ...current, loading: true, error: '' }));

  useEffect(() => {
    let active = true;
    async function loadLifecycle() {
      const { data: workout, error: workoutError } = await supabase
        .from('scheduled_workouts')
        .select('id, scheduled_date, status, sequence_number, user_program_id')
        .eq('id', scheduledWorkoutId)
        .single();
      if (workoutError || !workout) throw workoutError ?? new Error('Scheduled workout not found');
      const [{ data: sessions, error: sessionsError }, { data: laterCompleted }] = await Promise.all([
        supabase.from('workout_sessions').select('id, status, paused_at').eq('scheduled_workout_id', scheduledWorkoutId).eq('status', 'active').limit(1),
        workout.user_program_id ? supabase.from('scheduled_workouts').select('id').eq('user_program_id', workout.user_program_id).gt('sequence_number', workout.sequence_number).eq('status', 'completed').limit(1) : Promise.resolve({ data: [] }),
      ]);
      if (sessionsError) throw sessionsError;
      return {
        loading: false,
        error: '',
        paused: Boolean(sessions?.[0]?.paused_at),
        hasActiveSession: Boolean(sessions?.[0]),
        scheduledDate: workout.scheduled_date,
        status: workout.status,
        standalone: !workout.user_program_id,
        canShiftTail: !(laterCompleted?.length),
      };
    }
    withDeadline(loadLifecycle(), LIFECYCLE_DEADLINE_MS)
      .then((next) => { if (active) setLifecycle(next); })
      .catch((error) => { if (active) setLifecycle((current) => ({ ...current, loading: false, error: describeRequestError(error, 'Не удалось проверить тренировку.') })); });
    return () => { active = false; };
  }, [scheduledWorkoutId, version]);

  return lifecycle;
}
