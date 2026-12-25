import { supabase } from './supabase.js';
import { EXERCISE_KIND_COLUMNS, estimatedMax, exerciseFromRow, exerciseMeaning, isRanked, readSet, setTonnage } from './setResult.js';
import { exerciseKeysServedBy } from './exercisePredecessors.js';
import { movementExerciseIds, movementKeyOf } from './exerciseImplements.js';

// Issue #222: an old card of the base and the new card of the same exercise are one exercise here, under the
// new one's name, once the user has done the new one. Until then the old card stays by itself, as it was.
// Issue #178: the cards of one movement, one for each implement, are one exercise here too, under the
// one key of the movement; an old card joins it once any card of the movement has been done.
export function joinedExerciseId(exerciseId, performedIds) {
  if (!exerciseId) return null;
  const [own, ...successors] = exerciseKeysServedBy(exerciseId);
  const done = (id) => movementExerciseIds(id).some((card) => performedIds.has(card));
  return movementKeyOf(successors.find(done) ?? own);
}

function dateKey(value) {
  if (!value) return '';
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return raw.slice(0, 10);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function loadStatistics() {
  const { data: sessions, error: sessionError } = await supabase
    .from('workout_sessions')
    .select('id, scheduled_workout_id, started_at, ended_at, completed_on, active_duration_seconds')
    .eq('status', 'completed')
    .order('ended_at', { ascending: true });
  if (sessionError) throw new Error('Не удалось загрузить историю тренировок.');

  const sessionRows = sessions ?? [];
  if (sessionRows.length === 0) return { sessions: [], exercises: [], sets: [] };

  const sessionIds = sessionRows.map((row) => row.id);
  const scheduledIds = [...new Set(sessionRows.map((row) => row.scheduled_workout_id).filter(Boolean))];

  const [{ data: exerciseRows, error: exerciseError }, { data: scheduledRows, error: scheduledError }] = await Promise.all([
    supabase
      .from('workout_session_exercises')
      .select('id, workout_session_id, exercise_id, exercise_name_snapshot, position')
      .in('workout_session_id', sessionIds),
    scheduledIds.length
      ? supabase.from('scheduled_workouts').select('id, workout_name, scheduled_date').in('id', scheduledIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (exerciseError) throw new Error('Не удалось загрузить упражнения из истории.');
  if (scheduledError) throw new Error('Не удалось загрузить названия тренировок.');

  const exercises = exerciseRows ?? [];
  const exerciseIds = exercises.map((row) => row.id);
  const linkedExerciseIds = [...new Set(exercises.map((row) => row.exercise_id).filter(Boolean))];
  const performedIds = new Set(linkedExerciseIds);

  const [{ data: sets, error: setsError }, { data: catalogRows, error: catalogError }] = await Promise.all([
    exerciseIds.length
      ? supabase
          .from('performed_sets')
          .select('id, workout_session_exercise_id, set_number, set_type, weight, reps, completed, completed_at')
          .in('workout_session_exercise_id', exerciseIds)
          .eq('completed', true)
          .order('set_number', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    linkedExerciseIds.length
      ? supabase.from('exercises').select(`id, name, muscle_group, ${EXERCISE_KIND_COLUMNS}`).in('id', linkedExerciseIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (setsError) throw new Error('Не удалось загрузить подходы из истории.');
  if (catalogError) throw new Error('Не удалось загрузить названия упражнений.');

  const workoutById = new Map((scheduledRows ?? []).map((row) => [row.id, row]));
  const catalogById = new Map((catalogRows ?? []).map((row) => [row.id, row]));
  const sessionById = new Map(sessionRows.map((row) => [row.id, row]));
  const exerciseById = new Map(exercises.map((row) => [row.id, row]));
  // The card that names an exercise of the statistics: its own, else a card of the same movement that was done.
  const shownCard = (exerciseId) => (exerciseId
    ? catalogById.get(exerciseId) ?? movementExerciseIds(exerciseId).map((id) => catalogById.get(id)).find(Boolean) ?? null
    : null);

  const normalizedSessions = sessionRows.map((row) => {
    const workout = workoutById.get(row.scheduled_workout_id);
    return {
      id: row.id,
      workoutName: workout?.workout_name || 'Тренировка',
      date: row.completed_on || dateKey(row.ended_at || workout?.scheduled_date || row.started_at),
      endedAt: row.ended_at,
      durationSeconds: Number(row.active_duration_seconds || 0),
    };
  });

  const normalizedExercises = exercises.map((row) => {
    const exerciseId = joinedExerciseId(row.exercise_id, performedIds);
    const catalog = shownCard(exerciseId);
    const session = sessionById.get(row.workout_session_id);
    return {
      id: row.id,
      sessionId: row.workout_session_id,
      exerciseKey: exerciseId || `snapshot:${row.exercise_name_snapshot || 'Упражнение'}`,
      name: catalog?.name || row.exercise_name_snapshot || 'Упражнение',
      muscleGroup: catalog?.muscle_group || '',
      position: Number(row.position || 0),
      date: session?.completed_on || dateKey(session?.ended_at || session?.started_at),
    };
  });

  const normalizedSets = (sets ?? []).map((row) => {
    const exercise = exerciseById.get(row.workout_session_exercise_id);
    const session = exercise ? sessionById.get(exercise.workout_session_id) : null;
    const exerciseId = joinedExerciseId(exercise?.exercise_id, performedIds);
    const catalog = shownCard(exerciseId);
    const name = catalog?.name || exercise?.exercise_name_snapshot || 'Упражнение';
    // The tonnage is that of the finished workout: a set by its own card.
    const stored = { completed: row.completed, setType: row.set_type, weight: row.weight, reps: row.reps };
    const card = exerciseFromRow(catalogById.get(exercise?.exercise_id));
    // The result is named and ranked with those of the new card, so an old card that does not say its kind is read as the new one.
    const result = readSet(stored, exerciseMeaning(card, exerciseFromRow(catalog)));
    return {
      id: row.id,
      sessionId: exercise?.workout_session_id,
      sessionExerciseId: row.workout_session_exercise_id,
      exerciseKey: exerciseId || `snapshot:${exercise?.exercise_name_snapshot || 'Упражнение'}`,
      exerciseName: name,
      setNumber: Number(row.set_number || 0),
      setType: row.set_type,
      completedAt: row.completed_at ?? null,
      result,
      weight: result.weight ?? 0,
      reps: result.amount ?? 0,
      volume: setTonnage(readSet(stored, card)),
      estimatedOneRepMax: isRanked(result) ? estimatedMax(result) : 0,
      date: session?.completed_on || dateKey(session?.ended_at || session?.started_at),
    };
  });

  return { sessions: normalizedSessions, exercises: normalizedExercises, sets: normalizedSets };
}
