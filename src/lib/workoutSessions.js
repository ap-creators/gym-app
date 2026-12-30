import { supabase } from './supabase.js';
import { EXERCISE_KIND_COLUMNS, bestByKind, exerciseFromRow, exerciseMeaning, readSet, resultKind } from './setResult.js';
import { exerciseKeysServedBy, historyExerciseKeys } from './exercisePredecessors.js';
import { describeRequestError, withDeadline } from './requestResilience.js';

const LOAD_DEADLINE_MS = 30_000;
const WRITE_DEADLINE_MS = 20_000;
const PERFORMED_HINT_DEADLINE_MS = 4_000;

// Resolves to { data, error } even if the request never finishes or rejects.
function settled(request, milliseconds = WRITE_DEADLINE_MS) {
  return withDeadline(Promise.resolve(request), milliseconds).catch((error) => ({ data: null, error }));
}

async function markRecentExerciseForSet(setId) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase
      .from('performed_sets')
      .select('workout_session_exercises(exercise_id)')
      .eq('id', setId)
      .maybeSingle();
    if (error) throw error;
    const exerciseId = data?.workout_session_exercises?.exercise_id;
    if (!exerciseId) return;
    const { error: recentError } = await supabase.from('user_recent_exercises').upsert({
      user_id: user.id,
      exercise_id: exerciseId,
      last_used_at: new Date().toISOString(),
    }, { onConflict: 'user_id,exercise_id' });
    if (recentError) throw recentError;
  } catch (error) {
    console.error('Unable to update recent exercise from performed set:', error);
  }
}

// Everything the app reads of a set. `result_v2`, the archive of the former second format (#206), is not read.
const SET_COLUMNS = 'id, workout_session_exercise_id, source_scheduled_set_id, set_number, set_type, planned_reps, weight, reps, completed, completed_at';
function mapSet(row) {
  return {
    id: row.id,
    sourceScheduledSetId: row.source_scheduled_set_id ?? null,
    setNumber: row.set_number,
    setType: row.set_type,
    plannedReps: row.planned_reps,
    weight: row.weight === null ? '' : String(row.weight),
    reps: row.reps === null ? '' : String(row.reps),
    completed: row.completed,
    completedAt: row.completed_at ?? null,
  };
}

async function loadExerciseNames(exerciseIds) {
  const ids = [...new Set((exerciseIds ?? []).filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from('exercises')
    .select('*')
    .in('id', ids);
  if (error) {
    // Catalog details are optional here: a session must still open from its own snapshots.
    console.error('Unable to load exercise details for a workout:', error);
    return new Map();
  }
  return new Map((data ?? []).map((row) => [row.id, row]));
}

function snapshotExerciseKey(exerciseId, snapshotName) {
  return exerciseId ?? `snapshot:${snapshotName || 'Упражнение'}`;
}

function inferMuscleGroupFromName(value) {
  const name = String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');
  if (!name) return '';
  if (/скручив|планк|скалолаз|скололаз/.test(name)) return 'Кор';
  if (/подтягив.*гравитрон/.test(name)) return 'Спина';
  if (/разгибан.*рук.*блок/.test(name)) return 'Трицепс';
  if (/ягодич.*мост/.test(name)) return 'Ягодицы';
  if (/жим ног|сгибан.*ног|присед|отведен.*бедр/.test(name)) return 'Ноги';
  if (/тяга.*верхн.*блок|тяга.*гантел.*пояс/.test(name)) return 'Спина';
  if (/махи.*сторон.*гантел|махи.*гантел.*сторон/.test(name)) return 'Плечи';
  if (/жим.*наклонн.*скам/.test(name)) return 'Грудь';
  if (/гиперэкстенз.*скручив/.test(name)) return 'Кор';
  return '';
}

function localDateKeyFromTimestamp(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getWorkoutEntry(scheduledWorkoutId) {
  return withDeadline(readWorkoutEntry(scheduledWorkoutId), LOAD_DEADLINE_MS, 'Тренировка загружается слишком долго. Проверьте интернет и повторите.');
}

// Issue #168: what the program planned for the exercise besides its sets: the superset it is a
// member of, the rest after a round of it, and the execution settings (grip, stance, bench).
// The exercise this one was put in place of during the workout, the last one if there were several, or null (#279).
function replacedFrom(row, exerciseNames) {
  const original = row.replaced_from;
  if (!original || typeof original !== 'object') return null;
  const exerciseId = original.exercise_id ?? null;
  return { exerciseId, name: exerciseNames.get(exerciseId)?.name ?? original.exercise_name_snapshot ?? 'Упражнение' };
}

function plannedExecution(row) {
  return {
    supersetGroup: row.superset_group ?? null,
    supersetRestSeconds: Number.isInteger(row.superset_rest_seconds) ? row.superset_rest_seconds : null,
    plannedConfiguration: row.configuration && Object.keys(row.configuration).length ? row.configuration : null,
  };
}

async function readWorkoutEntry(scheduledWorkoutId) {
  const { data: workout, error: workoutError } = await supabase
    .from('scheduled_workouts')
    .select('id, workout_name, scheduled_date, status, sequence_number, week_number')
    .eq('id', scheduledWorkoutId)
    .single();
  if (workoutError || !workout) throw new Error(describeRequestError(workoutError, 'Не удалось открыть тренировку.'));

  const { data: sessionRows, error: sessionError } = await supabase
    .from('workout_sessions')
    .select('id, status, started_at, ended_at, active_duration_seconds')
    .eq('scheduled_workout_id', scheduledWorkoutId)
    .order('started_at', { ascending: false })
    .limit(1);
  if (sessionError) throw new Error(describeRequestError(sessionError, 'Не удалось проверить состояние тренировки.'));

  const latestSession = sessionRows?.[0] ?? null;
  if (['active', 'completed', 'abandoned'].includes(latestSession?.status)) return loadWorkoutSession(latestSession.id);

  const { data: exerciseRows, error: exercisesError } = await supabase
    .from('scheduled_workout_exercises')
    .select('id, exercise_id, exercise_name_snapshot, prescription_snapshot, position, superset_group, superset_rest_seconds, configuration')
    .eq('scheduled_workout_id', scheduledWorkoutId)
    .order('position', { ascending: true });
  if (exercisesError) throw new Error(describeRequestError(exercisesError, 'Не удалось загрузить упражнения тренировки.'));

  const ids = (exerciseRows ?? []).map((row) => row.id);
  const exerciseNames = await loadExerciseNames((exerciseRows ?? []).map((row) => row.exercise_id));
  let setRows = [];
  if (ids.length > 0) {
    const response = await supabase
      .from('scheduled_sets')
      .select('id, scheduled_workout_exercise_id, set_number, planned_reps')
      .in('scheduled_workout_exercise_id', ids)
      .order('set_number', { ascending: true });
    if (response.error) throw new Error(describeRequestError(response.error, 'Не удалось загрузить план подходов.'));
    setRows = response.data ?? [];
  }

  return {
    mode: 'planned',
    workout: {
      id: workout.id,
      name: workout.workout_name,
      scheduledDate: workout.scheduled_date,
      status: workout.status,
      exercises: (exerciseRows ?? []).map((row) => {
        const exercise = row.exercise_id ? exerciseNames.get(row.exercise_id) : null;
        const name = exercise?.name ?? row.exercise_name_snapshot ?? 'Упражнение';
        return {
          id: row.id,
          exerciseId: snapshotExerciseKey(row.exercise_id, row.exercise_name_snapshot),
          linkedExerciseId: row.exercise_id ?? null,
          metricContract: exercise?.measurement_type ? { measurement_type: exercise.measurement_type, load_mode: exercise.load_mode } : null,
          canonicalKey: exercise?.canonical_key ?? null,
          // What the captions over the fields of a set are told by (setCaptions.js).
          equipment: exercise?.equipment ?? null,
          movementType: exercise?.movement_filter_type ?? null,
          variationAxes: exercise?.variation_axes,
          owner_id: exercise?.owner_id ?? null,
          name,
          muscleGroup: exercise?.muscle_group ?? inferMuscleGroupFromName(name),
          prescription: row.prescription_snapshot ?? '',
          ...plannedExecution(row),
          sets: setRows
            .filter((set) => set.scheduled_workout_exercise_id === row.id)
            .map((set) => ({ id: set.id, setNumber: set.set_number, plannedReps: set.planned_reps })),
        };
      }),
    },
  };
}

export function loadWorkoutSession(sessionId) {
  return withDeadline(readWorkoutSession(sessionId), LOAD_DEADLINE_MS, 'Тренировка загружается слишком долго. Проверьте интернет и повторите.');
}

export async function getWorkoutSessionState(sessionId) {
  const { data, error } = await settled(supabase.from('workout_sessions').select('status, paused_at, started_at, active_duration_seconds').eq('id', sessionId).maybeSingle());
  if (error) throw new Error(describeRequestError(error, 'Не удалось проверить состояние тренировки.'));
  if (!data) return null;
  return { status: data.status, paused: Boolean(data.paused_at), startedAt: data.started_at, activeDurationSeconds: data.active_duration_seconds ?? 0 };
}

// How many sets of a session are marked ✓. Sets still being saved are waited for.
async function countRecordedSets(sessionId) {
  await Promise.allSettled([...performedSetWriteQueues.values()]);
  return settled(supabase.from('performed_sets').select('id, workout_session_exercises!inner(workout_session_id)', { count: 'exact', head: true })
    .eq('workout_session_exercises.workout_session_id', sessionId).eq('completed', true));
}

// The workout that is running or on pause now, or null; a person has one at most. `recordedSets` is the number
// of its sets marked ✓, null when it could not be read.
export async function findActiveSession() {
  const { data, error } = await settled(supabase.from('workout_sessions').select('id, scheduled_workout_id, scheduled_workouts(standalone_owner_id)').eq('status', 'active').limit(1));
  if (error) throw new Error(describeRequestError(error, 'Не удалось найти текущую тренировку.'));
  const session = data?.[0];
  if (!session) return null;
  const recorded = await countRecordedSets(session.id);
  return {
    scheduledWorkoutId: session.scheduled_workout_id,
    standalone: Boolean(session.scheduled_workouts?.standalone_owner_id),
    recordedSets: recorded.error ? null : Number(recorded.count),
  };
}

async function readWorkoutSession(sessionId) {
  const { data: session, error: sessionError } = await supabase
    .from('workout_sessions')
    .select('id, scheduled_workout_id, status, started_at, ended_at, completed_on, auto_completed, active_duration_seconds')
    .eq('id', sessionId)
    .single();
  if (sessionError || !session) throw new Error(describeRequestError(sessionError, 'Не удалось загрузить тренировку.'));

  const { data: workout, error: workoutError } = await supabase
    .from('scheduled_workouts')
    .select('id, workout_name, scheduled_date, status, standalone_owner_id, source_program_workout_id')
    .eq('id', session.scheduled_workout_id)
    .single();
  if (workoutError || !workout) throw new Error(describeRequestError(workoutError, 'Не удалось загрузить тренировку.'));

  const { data: exerciseRows, error: exerciseError } = await supabase
    .from('workout_session_exercises')
    .select('id, exercise_id, source_scheduled_workout_exercise_id, exercise_name_snapshot, prescription_snapshot, position, note, superset_group, superset_rest_seconds, configuration, replaced_from')
    .eq('workout_session_id', sessionId)
    .order('position', { ascending: true });
  if (exerciseError) throw new Error(describeRequestError(exerciseError, 'Не удалось загрузить упражнения тренировки.'));

  // The exercise a replaced one stood in for is named too: «Вернуть» says what comes back (#279).
  const exerciseNames = await loadExerciseNames((exerciseRows ?? []).flatMap((row) => [row.exercise_id, row.replaced_from?.exercise_id]));
  const exerciseIds = (exerciseRows ?? []).map((row) => row.id);
  let setRows = [];
  if (exerciseIds.length > 0) {
    const response = await supabase
      .from('performed_sets')
      .select(SET_COLUMNS)
      .in('workout_session_exercise_id', exerciseIds)
      .order('set_number', { ascending: true });
    if (response.error) throw new Error(describeRequestError(response.error, 'Не удалось загрузить подходы тренировки.'));
    setRows = response.data ?? [];
  }

  const mode = session.status === 'completed'
    ? 'completed'
    : (session.status === 'abandoned' ? 'abandoned' : 'active');

  return {
    mode,
    session: {
      id: session.id,
      scheduledWorkoutId: session.scheduled_workout_id,
      status: session.status,
      startedAt: session.started_at,
      endedAt: session.ended_at,
      activeDurationSeconds: session.active_duration_seconds ?? 0,
      autoCompleted: Boolean(session.auto_completed),
    },
    workout: {
      id: workout.id,
      name: workout.workout_name,
      scheduledDate: workout.scheduled_date,
      completedDate: mode === 'completed' ? (session.completed_on || localDateKeyFromTimestamp(session.ended_at) || workout.scheduled_date) : null,
      standalone: Boolean(workout.standalone_owner_id),
      // The program workout this one was made from: an added exercise can go into it too (#61).
      programWorkoutId: workout.source_program_workout_id ?? null,
      originalScheduledDate: workout.scheduled_date,
      status: workout.status,
      exercises: (exerciseRows ?? []).map((row) => {
        const exercise = row.exercise_id ? exerciseNames.get(row.exercise_id) : null;
        const name = exercise?.name ?? row.exercise_name_snapshot ?? 'Упражнение';
        return {
          id: row.id,
          exerciseId: snapshotExerciseKey(row.exercise_id, row.exercise_name_snapshot),
          linkedExerciseId: row.exercise_id ?? null,
          name,
          muscleGroup: exercise?.muscle_group ?? inferMuscleGroupFromName(name),
          prescription: row.prescription_snapshot ?? '',
          metricContract: exercise?.measurement_type ? { measurement_type: exercise.measurement_type, load_mode: exercise.load_mode } : null,
          canonicalKey: exercise?.canonical_key ?? null,
          // What the captions over the fields of a set are told by (setCaptions.js).
          equipment: exercise?.equipment ?? null,
          movementType: exercise?.movement_filter_type ?? null,
          variationAxes: exercise?.variation_axes,
          owner_id: exercise?.owner_id ?? null,
          note: row.note ?? '',
          ...plannedExecution(row),
          // Added during the workout: there is no program exercise behind it.
          addedInWorkout: !row.source_scheduled_workout_exercise_id,
          replacedFrom: replacedFrom(row, exerciseNames),
          sets: setRows.filter((set) => set.workout_session_exercise_id === row.id).map(mapSet),
        };
      }),
    },
  };
}

export async function startWorkout(scheduledWorkoutId) {
  const { data, error } = await settled(supabase.rpc('start_workout', { p_scheduled_workout_id: scheduledWorkoutId }));
  if (error || !data) {
    if (error?.message?.includes('Another workout is already active')) throw Object.assign(new Error('У вас уже есть другая активная тренировка. Сначала завершите её.'), { code: 'another-active' });
    if (error?.message?.includes('already completed')) throw new Error('Эта тренировка уже завершена.');
    if (error?.message?.includes('Skipped or cancelled')) throw new Error('Эта тренировка уже пропущена или отменена.');
    throw new Error(describeRequestError(error, 'Не удалось начать тренировку.'));
  }
  return loadWorkoutSession(data);
}

export async function startStandaloneWorkout() {
  const { data, error } = await supabase.rpc('start_standalone_workout', {
    p_local_date: localDateKeyFromTimestamp(new Date().toISOString()),
  });
  if (error || !data) {
    if (error?.code === '23505') throw new Error('У вас уже есть активная тренировка. Сначала завершите её или вернитесь к ней на главном экране.');
    throw new Error('Не удалось начать разовую тренировку. Попробуйте ещё раз.');
  }
  return data;
}

// Adds an exercise with one empty set to the end of any active workout, from a program or standalone.
// Scope 'program' also adds it to the program: the template workout and every such workout not started yet.
export async function addSessionExercise(sessionId, exerciseId, scope = 'session') {
  const { data, error } = await settled(supabase.rpc('add_session_exercise', {
    p_session_id: sessionId, p_exercise_id: exerciseId, p_scope: scope,
  }));
  if (error || !data) throw new Error(describeRequestError(error, 'Не удалось добавить упражнение.'));
  return data;
}

// Issue #248: adds a superset to the end of any active workout. Its exercises stand in the given
// order, each with `rounds` empty sets; `restSeconds` is the rest after a round. Scope 'program' also
// adds it to the program, as for one exercise. Returns the ids of the new session exercises.
export async function addSessionSuperset(sessionId, exerciseIds, { rounds, restSeconds, scope = 'session' } = {}) {
  const { data, error } = await settled(supabase.rpc('add_session_superset', {
    p_session_id: sessionId, p_exercise_ids: exerciseIds, p_rounds: rounds, p_rest_seconds: restSeconds, p_scope: scope,
  }));
  if (error || !Array.isArray(data) || !data.length) throw new Error(describeRequestError(error, 'Не удалось добавить суперсет.'));
  return data;
}

const performedSetWriteQueues = new Map();

const SET_SAVE_NETWORK_MESSAGE = 'Не удалось сохранить подход. Проверьте интернет и повторите.';

async function updatePerformedSetNow(setId, values) {
  const payload = {
    set_type: values.setType,
    weight: values.weight === '' ? null : Number(values.weight),
    reps: values.reps === '' ? null : Number(values.reps),
    completed: Boolean(values.completed),
    // A set of a finished workout keeps the time it was done when its numbers are corrected.
    completed_at: values.completed ? (values.completedAt || new Date().toISOString()) : null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('performed_sets').update(payload).eq('id', setId);
  if (error?.code === '23514') throw Object.assign(new Error('Проверьте вес и повторы: значение вне допустимого диапазона.'), { invalidValues: true });
  if (error) throw new Error(describeRequestError(error, 'Не удалось сохранить подход.'));
  if (payload.completed) void markRecentExerciseForSet(setId);
}

export function updatePerformedSet(setId, values) {
  const previous = performedSetWriteQueues.get(setId) || Promise.resolve();
  const task = previous.catch(() => {}).then(() => withDeadline(updatePerformedSetNow(setId, values), WRITE_DEADLINE_MS, SET_SAVE_NETWORK_MESSAGE));
  performedSetWriteQueues.set(setId, task);
  void task.then(
    () => { if (performedSetWriteQueues.get(setId) === task) performedSetWriteQueues.delete(setId); },
    () => { if (performedSetWriteQueues.get(setId) === task) performedSetWriteQueues.delete(setId); },
  );
  return task;
}

export async function addPerformedSet(sessionExerciseId, setNumber, setType = 'working') {
  const { data, error } = await settled(supabase
    .from('performed_sets')
    .insert({ workout_session_exercise_id: sessionExerciseId, set_number: setNumber, set_type: setType })
    .select(SET_COLUMNS)
    .single());
  if (error?.code === '23505') {
    // An earlier attempt reached the server but its response was lost: reuse that row.
    const existing = await settled(supabase.from('performed_sets').select(SET_COLUMNS)
      .eq('workout_session_exercise_id', sessionExerciseId).eq('set_number', setNumber).maybeSingle());
    if (existing.data) return mapSet(existing.data);
  }
  if (error || !data) throw new Error(describeRequestError(error, 'Не удалось добавить подход.'));
  return mapSet(data);
}

// Writes the whole order of an exercise's sets at once (warm-ups first), so it is never half-saved.
export async function reorderPerformedSets(sessionExerciseId, orderedSetIds) {
  const { error } = await settled(supabase.rpc('reorder_performed_sets', {
    p_workout_session_exercise_id: sessionExerciseId,
    p_ordered_set_ids: orderedSetIds,
  }));
  if (error) throw new Error(describeRequestError(error, 'Не удалось сохранить порядок подходов.'));
}

export async function deletePerformedSet(setId) {
  const { error } = await supabase.from('performed_sets').delete().eq('id', setId);
  if (error) throw new Error('Не удалось удалить подход.');
}

export async function deleteSessionExercise(sessionExerciseId) {
  const { data, error } = await supabase
    .from('workout_session_exercises')
    .delete()
    .eq('id', sessionExerciseId)
    .select('id')
    .single();
  if (error || !data) throw new Error('Не удалось удалить упражнение.');
}

export async function updateExerciseNote(sessionExerciseId, note) {
  const { error } = await supabase.from('workout_session_exercises').update({ note }).eq('id', sessionExerciseId);
  if (error) throw new Error('Не удалось сохранить заметку.');
}

// Issue #173: how the exercise is done in this workout (grip, stance, bench), kept on the workout's own
// exercise row, their only record. Every field the sheet reports is kept, the ones set to
// «Не выбрано» as null: the row is then the whole choice, and neither a reload nor the next workout
// brings an older value back into a field that was cleared (startingExecution, getPreviousWorkout).
// Issue #233: the same row keeps the chosen machine under MACHINE_CHOICE_KEY (exerciseConfiguration.js; null: «Без тренажёра»).
// A change of the machine alone adds only that key to what the row already says.
export async function updateExerciseConfiguration(sessionExerciseId, configuration) {
  const chosen = Object.fromEntries(Object.entries(configuration ?? {}).map(([field, value]) => [field, value == null || String(value).trim() === '' ? null : String(value).trim()]));
  const { error } = await settled(supabase.from('workout_session_exercises')
    .update({ configuration: Object.keys(chosen).length ? chosen : null }).eq('id', sessionExerciseId));
  if (error) throw new Error(describeRequestError(error, 'Не удалось сохранить настройки выполнения.'));
}

// «История» of an exercise: the best set of all its completed workouts and, since issue #160, those
// workouts themselves, newest first, each with its completed sets. The sets of every completed workout
// are loaded anyway, to find the best one, so the table of past workouts costs no extra request.
// Issue #222: the workouts done on the old cards of the same exercise are in it too (exercisePredecessors.js).
// Issue #206: `exercise` is the open card. It tells the kind of its results (setResult.js), and with it which best
// set is «Лучший подход»; `bests` holds the best set of every kind recorded, for the cup of a finished workout.
// Every set has its `result`, read by the card it was recorded on.
// Issue #178: `withKeys` adds the other cards of the same movement, one for each implement: the cup of
// a finished workout is given for the movement, whatever it was done with. «История» of a card does
// not pass it: its table and the hints of the last time are those of the implement in hand.
const noExerciseHistory = () => ({ workouts: [], best: null, bests: [] });
export async function getExerciseHistorySummary(exerciseKey, currentSessionId = null, exercise = null, withKeys = []) {
  if (!exerciseKey) return noExerciseHistory();

  let exerciseQuery = supabase
    .from('workout_session_exercises')
    .select(`id, exercise_id, workout_session_id, note, position, exercises(${EXERCISE_KIND_COLUMNS})`);

  if (String(exerciseKey).startsWith('snapshot:')) {
    const snapshotName = String(exerciseKey).slice('snapshot:'.length);
    exerciseQuery = exerciseQuery.is('exercise_id', null).eq('exercise_name_snapshot', snapshotName);
  } else {
    exerciseQuery = exerciseQuery.in('exercise_id', [...new Set([exerciseKey, ...withKeys].flatMap((key) => historyExerciseKeys(key)))]);
  }

  const { data: exerciseRows, error: exerciseError } = await exerciseQuery;
  if (exerciseError) throw new Error('Не удалось загрузить историю упражнения.');

  const rows = exerciseRows ?? [];
  if (rows.length === 0) return noExerciseHistory();

  const sessionIds = [...new Set(rows.map((row) => row.workout_session_id))];
  let sessionQuery = supabase
    .from('workout_sessions')
    .select('id, started_at, ended_at, status')
    .in('id', sessionIds)
    .eq('status', 'completed')
    .order('ended_at', { ascending: false });
  if (currentSessionId) sessionQuery = sessionQuery.neq('id', currentSessionId);

  const { data: sessions, error: sessionsError } = await sessionQuery;
  if (sessionsError) throw new Error('Не удалось загрузить историю упражнения.');
  const completedSessions = sessions ?? [];
  if (completedSessions.length === 0) return noExerciseHistory();

  const completedSessionIds = new Set(completedSessions.map((session) => session.id));
  const completedExerciseRows = rows.filter((row) => completedSessionIds.has(row.workout_session_id));
  const completedExerciseIds = completedExerciseRows.map((row) => row.id);
  if (completedExerciseIds.length === 0) return noExerciseHistory();

  const { data: setRows, error: setsError } = await supabase
    .from('performed_sets')
    .select(SET_COLUMNS)
    .in('workout_session_exercise_id', completedExerciseIds)
    .eq('completed', true)
    .order('set_number', { ascending: true });
  if (setsError) throw new Error('Не удалось загрузить подходы из истории.');

  const meaningByCard = new Map(completedExerciseRows.map((row) => [row.id, exerciseMeaning(exerciseFromRow(row.exercises), exercise)]));
  const sets = setRows ?? [];
  const readRow = (row) => { const set = mapSet(row); return { ...set, result: readSet(set, meaningByCard.get(row.workout_session_exercise_id)) }; };
  // Two cards of one workout: the one with recorded sets, of those the exercise's own rather than its old
  // one, and then the first in the workout, as getPreviousWorkout takes it.
  const recorded = new Set(sets.map((set) => set.workout_session_exercise_id));
  const standing = (row) => (recorded.has(row.id) ? 0 : 2000) + (String(row.exercise_id) === String(exerciseKey) ? 0 : 1000) + (row.position ?? 0);
  const rowBySession = new Map();
  for (const row of completedExerciseRows) {
    const kept = rowBySession.get(row.workout_session_id);
    if (!kept || standing(row) < standing(kept)) rowBySession.set(row.workout_session_id, row);
  }
  // The note of a workout stands in the table under its results; two cards of one workout give both notes.
  const notesOf = (sessionId) => completedExerciseRows.filter((row) => row.workout_session_id === sessionId)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((row) => String(row.note ?? '').trim()).filter(Boolean).join('\n');
  const workouts = completedSessions.map((session) => {
    const sessionExerciseId = rowBySession.get(session.id)?.id;
    return {
      note: notesOf(session.id),
      id: session.id,
      date: session.ended_at ?? session.started_at,
      sets: sets.filter((set) => set.workout_session_exercise_id === sessionExerciseId).map(readRow),
    };
  });

  const dateOf = (row) => {
    const ownerExercise = completedExerciseRows.find((item) => item.id === row.workout_session_exercise_id);
    const ownerSession = completedSessions.find((item) => item.id === ownerExercise?.workout_session_id);
    return ownerSession?.ended_at ?? ownerSession?.started_at ?? null;
  };
  // The working sets, by the weight as it was recorded (#222).
  const kinds = bestByKind(sets.map((row) => ({ row, set: readRow(row) })), (item) => item.set.result);
  const bests = [...kinds].map(([kind, { row, set }]) => ({ kind, set, result: set.result, date: dateOf(row) }));
  // Of several kinds: the one of the open card, else the latest recorded.
  const ownKind = exercise && resultKind(readSet(null, exercise));
  const best = bests.find((item) => item.kind === ownKind) ?? bests.sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0] ?? null;

  return { workouts, best, bests };
}

// Issue #100: for every exercise of the open workout at once, the completed sets of its last time.
// Resolves to Map(exercise key → sets).
// Issues #350, #356: the last time is the latest completed workout where a working set of the exercise
// was done, the top row with results of the «История» table. A workout closed without the exercise
// (finished after the other ones, or by the server three hours later) holds its card and no result: it
// was taken for the last time, and the cells stayed empty although «История» showed the workout before.
// Three requests in the usual case, however many exercises the workout has: the newest card of every
// exercise in the latest completed workouts. Only an exercise whose newest card holds no result asks
// for its older cards, and only one with no result in all those workouts is looked for before them.
const PREVIOUS_WORKOUTS_SEARCHED = 40;
// The cards of one request for sets: a longer list would not fit into the address of the request.
const SET_CARDS_PER_REQUEST = 80;
export async function getPreviousWorkoutSets(exerciseKeys, currentSessionId = null) {
  return (await getPreviousWorkout(exerciseKeys, currentSessionId)).sets;
}

// The completed sets of the given cards, kept by card in `setsByCard`: a card that was asked holds a
// list, an empty one too, and is not asked again.
async function loadCompletedSets(cardIds, setsByCard) {
  const wanted = [...new Set(cardIds)].filter((id) => !setsByCard.has(id));
  for (let start = 0; start < wanted.length; start += SET_CARDS_PER_REQUEST) {
    const ids = wanted.slice(start, start + SET_CARDS_PER_REQUEST);
    const { data, error } = await withDeadline(Promise.resolve(supabase
      .from('performed_sets')
      .select(SET_COLUMNS)
      .in('workout_session_exercise_id', ids)
      .eq('completed', true)
      .order('set_number', { ascending: true })), LOAD_DEADLINE_MS);
    if (error) throw new Error('Не удалось загрузить подходы прошлой тренировки.');
    for (const id of ids) setsByCard.set(id, []);
    for (const set of data ?? []) setsByCard.get(set.workout_session_exercise_id)?.push(set);
  }
}

// Of the cards of each exercise, newest first, the newest with a completed working set.
// `cardsByKey`: Map(exercise key → [{ row, fromPredecessor }]). The newest card of every exercise is
// read first; the older ones only for the exercises whose newest card holds no result.
async function latestCardsWithResult(cardsByKey, setsByCard) {
  const done = ({ row }) => setsByCard.get(row.id)?.some((set) => set.set_type !== 'warmup');
  await loadCompletedSets([...cardsByKey.values()].map((cards) => cards[0].row.id), setsByCard);
  await loadCompletedSets([...cardsByKey.values()].filter((cards) => !done(cards[0])).flatMap((cards) => cards.slice(1).map(({ row }) => row.id)), setsByCard);
  return new Map([...cardsByKey].map(([key, cards]) => [key, cards.find(done)]).filter(([, card]) => card));
}

// The newest workout first; in one workout the exercise's own card before its old one, then the first in it.
const newestCardFirst = (a, b) => a.age - b.age || Number(a.fromPredecessor) - Number(b.fromPredecessor) || (a.row.position ?? 0) - (b.row.position ?? 0);

// The cards of the given exercises in every completed workout but the searched ones, newest first.
// For an exercise that the latest workouts hold no result of. An exercise without a catalog id is
// found by its name.
async function cardsBefore(exerciseKeys, searchedSessionIds) {
  const names = exerciseKeys.filter((key) => key.startsWith('snapshot:')).map((key) => key.slice('snapshot:'.length));
  const ids = [...new Set(exerciseKeys.filter((key) => !key.startsWith('snapshot:')).flatMap((key) => historyExerciseKeys(key)))];
  const cardsOf = () => supabase
    .from('workout_session_exercises')
    .select('id, exercise_id, exercise_name_snapshot, workout_session_id, position, workout_sessions!inner(id, status, started_at, ended_at)')
    .eq('workout_sessions.status', 'completed');
  const answers = await withDeadline(Promise.all([
    ids.length ? Promise.resolve(cardsOf().in('exercise_id', ids)) : null,
    names.length ? Promise.resolve(cardsOf().is('exercise_id', null).in('exercise_name_snapshot', names)) : null,
  ].filter(Boolean)), LOAD_DEADLINE_MS);
  if (answers.some(({ error }) => error)) throw new Error('Не удалось загрузить прошлую тренировку.');

  const wanted = new Set(exerciseKeys);
  const searched = new Set(searchedSessionIds);
  const cardsByKey = new Map();
  for (const row of answers.flatMap(({ data }) => data ?? [])) {
    if (searched.has(row.workout_session_id)) continue;
    const ownKey = String(snapshotExerciseKey(row.exercise_id, row.exercise_name_snapshot));
    const age = -(Date.parse(row.workout_sessions?.ended_at ?? row.workout_sessions?.started_at) || 0);
    for (const key of exerciseKeysServedBy(ownKey)) {
      if (wanted.has(key)) cardsByKey.set(key, [...(cardsByKey.get(key) ?? []), { row, fromPredecessor: key !== ownKey, age }]);
    }
  }
  for (const cards of cardsByKey.values()) cards.sort(newestCardFirst);
  return cardsByKey;
}

// Issue #173: the same three requests also tell how each exercise was done before. `cards` is
// Map(exercise key → the cards of the exercise in those workouts, oldest first), each
// `{ configuration, plan, sameProgram, sameWorkout }`. A card written in a workout names every field
// (null: set to «Не выбрано»), a card planned by a program only its own fields, and a card nobody
// touched holds null. What a new workout takes from them is decided in `executionMemory.js`.
// Issue #222: an exercise of the rebuilt base also finds the workouts done on its old cards. Their sets
// are marked `fromPredecessor`: the numbers are shown, but the machine and the settings of the old card
// are not taken over, since the new card has its own of both.
// Issue #290: a workout of a program (`programScheduledWorkoutId`) also asks which of those workouts
// belong to its program and what the program planned for every card (`plan`), in the same three
// requests and one more beside the first. `plans` is Map(card id of the open workout → its plan).
// A one-off workout asks for none of it: it remembers the machine only.
const settingsOf = (configuration) => (configuration && typeof configuration === 'object' && !Array.isArray(configuration) ? configuration : null);
const programOf = (scheduled) => scheduled?.user_programs?.program_id ?? scheduled?.user_program_id ?? null;
export async function getPreviousWorkout(exerciseKeys, currentSessionId = null, programScheduledWorkoutId = null) {
  const keys = new Set((exerciseKeys ?? []).filter(Boolean).map(String));
  const found = new Map();
  const cards = new Map();
  const plans = new Map();
  const result = { sets: found, cards, plans };
  if (keys.size === 0) return result;
  const inProgram = Boolean(programScheduledWorkoutId);

  let sessionQuery = supabase
    .from('workout_sessions')
    .select(inProgram ? 'id, started_at, ended_at, scheduled_workouts(workout_name, user_program_id, user_programs(program_id))' : 'id, started_at, ended_at')
    .eq('status', 'completed')
    .order('ended_at', { ascending: false, nullsFirst: false })
    .limit(PREVIOUS_WORKOUTS_SEARCHED);
  if (currentSessionId) sessionQuery = sessionQuery.neq('id', currentSessionId);
  // The program of the open workout. Optional: without it the cards open as the program planned them.
  const openWorkoutQuery = inProgram
    ? Promise.resolve(supabase.from('scheduled_workouts').select('workout_name, user_program_id, user_programs(program_id)').eq('id', programScheduledWorkoutId).limit(1))
      .then(({ data }) => data?.[0] ?? null, () => null)
    : Promise.resolve(null);
  const [{ data: sessions, error: sessionsError }, openWorkout] = await withDeadline(Promise.all([Promise.resolve(sessionQuery), openWorkoutQuery]), LOAD_DEADLINE_MS);
  if (sessionsError) throw new Error('Не удалось загрузить прошлую тренировку.');
  const sessionOrder = new Map((sessions ?? []).map((session, index) => [session.id, index]));
  if (sessionOrder.size === 0) return result;
  const openProgram = programOf(openWorkout);
  const scheduledOf = new Map((sessions ?? []).map((session) => [session.id, session.scheduled_workouts ?? null]));
  const sameProgram = (sessionId) => Boolean(openProgram) && programOf(scheduledOf.get(sessionId)) === openProgram;
  const sameWorkout = (sessionId) => sameProgram(sessionId) && scheduledOf.get(sessionId)?.workout_name === openWorkout?.workout_name;

  const { data: exerciseRows, error: exercisesError } = await withDeadline(Promise.resolve(supabase
    .from('workout_session_exercises')
    .select(`id, exercise_id, exercise_name_snapshot, workout_session_id, position, configuration${inProgram ? ', scheduled_workout_exercises(configuration)' : ''}`)
    .in('workout_session_id', inProgram && currentSessionId ? [...sessionOrder.keys(), currentSessionId] : [...sessionOrder.keys()])), LOAD_DEADLINE_MS);
  if (exercisesError) throw new Error('Не удалось загрузить прошлую тренировку.');

  // The newest workout wins; inside one workout, the exercise's first card.
  const rank = (row) => sessionOrder.get(row.workout_session_id) * 1000 + (row.position ?? 0);
  const resultCardsByKey = new Map();
  const cardRowsByKey = new Map();
  for (const row of exerciseRows ?? []) {
    const plan = settingsOf(row.scheduled_workout_exercises?.configuration);
    if (!sessionOrder.has(row.workout_session_id)) { plans.set(row.id, plan); continue; }
    const ownKey = String(snapshotExerciseKey(row.exercise_id, row.exercise_name_snapshot));
    for (const key of exerciseKeysServedBy(ownKey)) {
      if (keys.has(key)) resultCardsByKey.set(key, [...(resultCardsByKey.get(key) ?? []), { row, fromPredecessor: key !== ownKey, age: sessionOrder.get(row.workout_session_id) }]);
    }
    if (keys.has(ownKey) && settingsOf(row.configuration)) cardRowsByKey.set(ownKey, [...(cardRowsByKey.get(ownKey) ?? []), row]);
  }
  for (const resultCards of resultCardsByKey.values()) resultCards.sort(newestCardFirst);
  for (const [key, rows] of cardRowsByKey) {
    cards.set(key, rows.sort((a, b) => rank(b) - rank(a)).map((row) => ({
      configuration: row.configuration,
      plan: settingsOf(row.scheduled_workout_exercises?.configuration),
      sameProgram: sameProgram(row.workout_session_id),
      sameWorkout: sameWorkout(row.workout_session_id),
    })));
  }

  const setsByCard = new Map();
  const lastTime = await latestCardsWithResult(resultCardsByKey, setsByCard);
  // No result in the latest workouts, and there are workouts before them.
  const unanswered = [...keys].filter((key) => !lastTime.has(key));
  if (unanswered.length > 0 && sessionOrder.size >= PREVIOUS_WORKOUTS_SEARCHED) {
    const earlier = await latestCardsWithResult(await cardsBefore(unanswered, [...sessionOrder.keys()]), setsByCard);
    for (const [key, card] of earlier) lastTime.set(key, card);
  }

  for (const [key, { row, fromPredecessor }] of lastTime) {
    const marks = fromPredecessor ? { fromPredecessor } : {};
    found.set(key, setsByCard.get(row.id).map((set) => ({ ...mapSet(set), ...marks })));
  }
  return result;
}

// Issue #124: for every exercise of the open workout at once, the notes left on it in completed
// workouts, newest first. One request however many exercises there are. A note is written rarely and
// is meant to be found again (a seat setting, «в следующий раз +2,5 кг»), so every completed workout
// is searched, not only the latest ones. Resolves to Map(exercise key → [{ id, date, note }]).
// Issue #222: the notes left on the old cards of the exercise are found as well.
export async function getPastExerciseNotes(exerciseKeys, currentSessionId = null) {
  const keys = new Set((exerciseKeys ?? []).filter(Boolean).map(String));
  const found = new Map();
  if (keys.size === 0) return found;

  let noteQuery = supabase
    .from('workout_session_exercises')
    .select('id, exercise_id, exercise_name_snapshot, position, note, workout_sessions!inner(id, status, started_at, ended_at)')
    .eq('workout_sessions.status', 'completed')
    .not('note', 'is', null)
    .neq('note', '');
  if (currentSessionId) noteQuery = noteQuery.neq('workout_session_id', currentSessionId);
  const { data: noteRows, error } = await withDeadline(Promise.resolve(noteQuery), LOAD_DEADLINE_MS);
  if (error) throw new Error('Не удалось загрузить прошлые заметки.');

  const rows = [];
  for (const row of noteRows ?? []) {
    const note = String(row.note ?? '').trim();
    if (!note) continue;
    const date = row.workout_sessions?.ended_at ?? row.workout_sessions?.started_at ?? null;
    for (const key of exerciseKeysServedBy(snapshotExerciseKey(row.exercise_id, row.exercise_name_snapshot))) {
      if (keys.has(key)) rows.push({ key, id: row.id, date, note, time: Date.parse(date) || 0, position: row.position ?? 0 });
    }
  }
  // The newest workout first; two cards of one workout keep their order in it.
  rows.sort((a, b) => b.time - a.time || a.position - b.position);
  for (const { key, id, date, note } of rows) {
    if (!found.has(key)) found.set(key, []);
    found.get(key).push({ id, date, note });
  }
  return found;
}

export async function listWorkoutExerciseCatalog() {
  const { data, error } = await supabase
    .from('exercises')
    .select('id, name, muscle_group')
    .order('name', { ascending: true });
  if (error) throw new Error('Не удалось загрузить каталог упражнений.');
  return data ?? [];
}

// Issue #233: the machine and the settings on the row were chosen for the exercise that leaves; the new
// one opens on its own machine of last time.
// Issue #279: a replacement keeps what stood there in `replaced_from`, so the exercise can come back with
// its plan, note and settings. «Вернуть» goes one step back (the owner's choice): the kept record carries
// the `replaced_from` the row had before, so after жим → присед → выпады the first «Вернуть» gives the
// squat and the next one the press.
const REPLACEABLE_COLUMNS = 'exercise_id, exercise_name_snapshot, prescription_snapshot, note, configuration, replaced_from';
// More steps back than anyone needs in one workout; older ones are dropped so the row cannot grow without end.
const REPLACEMENT_STEPS_KEPT = 10;
async function readReplaceableExercise(sessionExerciseId, message) {
  const { data, error } = await settled(supabase.from('workout_session_exercises')
    .select(REPLACEABLE_COLUMNS).eq('id', sessionExerciseId).single());
  if (error || !data) throw new Error(describeRequestError(error, message));
  return data;
}
function keptSteps(step, left = REPLACEMENT_STEPS_KEPT) {
  if (!step || typeof step !== 'object' || left <= 0) return null;
  return { ...step, replaced_from: keptSteps(step.replaced_from, left - 1) };
}
async function writeEarlierExercise(sessionExerciseId, earlier, message) {
  const { error } = await settled(supabase.from('workout_session_exercises').update({
    exercise_id: earlier.exercise_id ?? null,
    exercise_name_snapshot: earlier.exercise_name_snapshot ?? null,
    prescription_snapshot: earlier.prescription_snapshot ?? null,
    note: earlier.note ?? null,
    configuration: earlier.configuration ?? null,
    replaced_from: earlier.replaced_from ?? null,
  }).eq('id', sessionExerciseId));
  if (!error) return;
  // The person deleted their own exercise after replacing it: there is nothing to bring back.
  if (['23503', '23502'].includes(error.code)) throw new Error('Этого упражнения больше нет в базе.');
  throw new Error(describeRequestError(error, message));
}

export async function replaceSessionExercise(sessionExerciseId, exerciseId) {
  const message = 'Не удалось заменить упражнение.';
  const row = await readReplaceableExercise(sessionExerciseId, message);
  // Picking an exercise the card already had is the way back to it, as it was then.
  for (let earlier = row.replaced_from; earlier && typeof earlier === 'object'; earlier = earlier.replaced_from) {
    if (earlier.exercise_id && earlier.exercise_id === exerciseId) return writeEarlierExercise(sessionExerciseId, earlier, message);
  }
  const previous = keptSteps({
    exercise_id: row.exercise_id, exercise_name_snapshot: row.exercise_name_snapshot,
    prescription_snapshot: row.prescription_snapshot, note: row.note, configuration: row.configuration,
    replaced_from: row.replaced_from ?? null,
  });
  const { error } = await settled(supabase
    .from('workout_session_exercises')
    .update({ exercise_id: exerciseId, exercise_name_snapshot: null, prescription_snapshot: null, note: null, configuration: null, replaced_from: previous })
    .eq('id', sessionExerciseId));
  if (error) throw new Error(describeRequestError(error, message));
}

// «Вернуть» in «Заменить упражнение» (#279): the exercise that stood there just before comes back as it was.
export async function restoreSessionExercise(sessionExerciseId) {
  const message = 'Не удалось вернуть упражнение.';
  const row = await readReplaceableExercise(sessionExerciseId, message);
  if (!row.replaced_from) return;
  await writeEarlierExercise(sessionExerciseId, row.replaced_from, message);
}

// «Снаряд» in «Настройки выполнения» (#178): the row goes to the card of the same movement done with
// another implement. Its plan and note stay; the settings start from `configuration`. In a workout of a
// program the same exercise of the program and of its workouts not yet started follows.
export async function changeSessionExerciseImplement(sessionExerciseId, exerciseId, configuration = {}) {
  const { error } = await settled(supabase.rpc('change_session_exercise_implement', {
    p_session_exercise_id: sessionExerciseId, p_exercise_id: exerciseId, p_configuration: configuration ?? {},
  }));
  if (error) throw new Error(describeRequestError(error, 'Не удалось сменить снаряд.'));
}

// The exercises the person has a completed set of, for the order of the stand-ins (#202): what was
// done before stands higher, because the equipment for it is surely there.
export async function listPerformedExerciseIds() {
  // It only orders the list, so on a bad connection the sheet waits for it a few seconds, not the full deadline.
  const { data, error } = await settled(supabase.rpc('performed_exercise_ids'), PERFORMED_HINT_DEADLINE_MS);
  if (error) throw new Error(describeRequestError(error, 'Не удалось загрузить выполненные упражнения.'));
  return (data ?? []).map((row) => String(row?.exercise_id ?? row));
}

export async function completeWorkout(sessionId) {
  // A set saved after completion would be missing from the result the user is about to see.
  await Promise.allSettled([...performedSetWriteQueues.values()]);
  const { data, error } = await settled(supabase.rpc('complete_workout', { p_workout_session_id: sessionId }));
  if (data) return loadWorkoutSession(data);
  // The response may be lost after the server finished the session, or it may have been
  // auto-completed meanwhile. Retrying could never succeed, so trust the stored state.
  const current = await loadWorkoutSession(sessionId).catch(() => null);
  if (current && current.mode !== 'active') return current;
  throw new Error(describeRequestError(error, 'Не удалось завершить тренировку. Записанные подходы сохранены.'));
}

// Recovery path for when the regular active screen is unavailable: a paused or unreadable session.
export async function finishActiveWorkout(scheduledWorkoutId) {
  const { data, error } = await settled(supabase.from('workout_sessions').select('id, paused_at')
    .eq('scheduled_workout_id', scheduledWorkoutId).eq('status', 'active').limit(1));
  if (error) throw new Error(describeRequestError(error, 'Не удалось завершить тренировку.'));
  const session = data?.[0];
  if (!session) return getWorkoutEntry(scheduledWorkoutId);
  if (session.paused_at) {
    // Resuming first keeps pause time out of the workout duration.
    const resumed = await settled(supabase.rpc('resume_workout', { p_scheduled_workout_id: scheduledWorkoutId }));
    if (resumed.error) throw new Error(describeRequestError(resumed.error, 'Не удалось завершить тренировку.'));
  }
  return completeWorkout(session.id);
}

// #293: a workout of a program that was started, but has no set marked ✓, goes back to the plan as
// if it never began. Its session goes, with the planned sets start_workout copied into it; the
// scheduled workout was never changed by the start and stays where it is. Nothing is saved as done
// or skipped. Answers false when a set is recorded: such a workout is finished instead.
export async function discardUnrecordedWorkout(scheduledWorkoutId) {
  const failed = (error) => new Error(describeRequestError(error, 'Не удалось завершить тренировку.'));
  const sessions = await settled(supabase.from('workout_sessions').select('id, scheduled_workouts!inner(standalone_owner_id)')
    .eq('scheduled_workout_id', scheduledWorkoutId).eq('status', 'active').limit(1));
  if (sessions.error) throw failed(sessions.error);
  const session = sessions.data?.[0];
  // A one-off workout exists only through its session: it is never taken back like this.
  if (!session || session.scheduled_workouts?.standalone_owner_id) return false;
  const recorded = await countRecordedSets(session.id);
  if (recorded.error) throw failed(recorded.error);
  if (Number(recorded.count) > 0) return false;
  const removed = await settled(supabase.from('workout_sessions').delete().eq('id', session.id).eq('status', 'active'));
  if (removed.error) throw failed(removed.error);
  return true;
}

// The workout going on makes room for another one (#293): with a set marked ✓ it is finished as by «Завершить»,
// without one it goes back to the plan. A one-off workout has no plan to go back to and is always finished.
// Answers whether it went back.
export async function finishOrReturnToPlan(scheduledWorkoutId) {
  const returned = await discardUnrecordedWorkout(scheduledWorkoutId);
  if (!returned) await finishActiveWorkout(scheduledWorkoutId);
  return returned;
}

export async function abandonWorkout(sessionId) {
  const { data, error } = await supabase.rpc('abandon_workout', { p_workout_session_id: sessionId });
  if (error || !data) throw new Error('Не удалось прервать тренировку.');
  return loadWorkoutSession(data);
}

// The server starts and completes the workout in one transaction, so its refusals are start_workout's.
const MARK_COMPLETED_REFUSALS = [
  ['Another workout is already active', 'У вас уже есть другая активная тренировка. Сначала завершите её.', 'another-active'],
  ['already completed', 'Эта тренировка уже завершена.'],
  ['Skipped or cancelled', 'Эта тренировка уже пропущена или отменена.'],
  ['Future workout', 'Будущую тренировку нельзя отметить выполненной. Сначала перенесите её на сегодня.'],
  ['cannot be in the future', 'Дата выполнения не может быть позже сегодняшней.'],
  ['Program is not active', 'Программа сейчас не активна, поэтому тренировку нельзя отметить выполненной.'],
];

export async function markScheduledWorkoutCompleted(scheduledWorkoutId,date) {
  const {data,error}=await settled(supabase.rpc('mark_scheduled_workout_completed',{
    p_scheduled_workout_id:scheduledWorkoutId,p_completed_on:date
  }));
  if(error||!data) {
    const refusal=MARK_COMPLETED_REFUSALS.find(([serverText])=>error?.message?.includes(serverText));
    if(refusal) throw Object.assign(new Error(refusal[1]),{code:refusal[2]??'refused'});
    throw new Error(describeRequestError(error,'Не удалось отметить тренировку выполненной.'));
  }
  return loadWorkoutSession(data);
}
export async function changeCompletedWorkoutDate(sessionId,date) {
  const {data,error}=await supabase.rpc('change_completed_workout_date',{
    p_session_id:sessionId,p_new_date:date
  });
  if(error||!data)throw new Error(error?.message||'Не удалось изменить дату выполнения.');
  return loadWorkoutSession(data);
}

// Retrospective additions are persisted together, only into this completed session.
export async function addCompletedWorkoutExercises(sessionId, exercises) {
  const { error } = await settled(supabase.rpc('add_completed_workout_exercises', {
    p_session_id: sessionId, p_exercises: exercises,
  }));
  if (error) throw new Error(describeRequestError(error, 'Не удалось добавить упражнения в завершённую тренировку.'));
}

export async function resumeCompletedWorkout(sessionId) {
  const { data, error } = await settled(supabase.rpc('resume_completed_workout', { p_session_id: sessionId }));
  if (data) return data;
  if (error?.code === '23505') throw new Error('У вас уже есть активная тренировка или новый запуск этой программы.');
  if (error?.code === '22023') throw new Error('Возобновить тренировку можно только в течение часа после завершения.');
  // A response can be lost after the server reopened the session.
  const current = await loadWorkoutSession(sessionId).catch(() => null);
  if (current?.mode === 'active') return sessionId;
  throw new Error(describeRequestError(error, 'Не удалось возобновить тренировку.'));
}
