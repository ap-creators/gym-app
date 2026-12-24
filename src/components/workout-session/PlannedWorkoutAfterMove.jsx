import { formatExerciseCount } from '../../lib/formatRussianCount.js';
import { supersetLabels } from '../../lib/workoutSupersets.js';
import { WorkoutStartChoice } from '../WorkoutStartChoice.jsx';
import { formatDate } from './shared.js';

function plannedSetLabel(set, prescription = '') {
  const source = String(prescription || '').trim();
  // A numeric target loses important context in “12 на каждую ногу” or mixed prescriptions.
  if (source && (/(?:кажд|ног|рук|сторон|поочерёд|поочеред|секунд|минут|отказ)/i.test(source) || !set.plannedReps)) return source;
  return set.plannedReps ? `${set.plannedReps} повт.` : 'Повторы не заданы';
}

// A workout not started yet, read again after «Перенести на сегодня». The first look at it is `PlannedWorkout`:
// that one names the plan and the amount of each set differently, and brings its own header.
export function PlannedWorkoutAfterMove({ workout, onStart, onMarkedCompleted, starting, error }) {
  const marks = supersetLabels(workout.exercises);
  return <><main className="workout-session-content"><section className="workout-session-hero"><span>{formatDate(workout.scheduledDate)}</span><h1>{workout.name}</h1><p>{formatExerciseCount(workout.exercises.length)} · тренировка ещё не начата</p></section><section className="workout-plan-list">{workout.exercises.map((exercise, index) => <article className="workout-plan-card" key={exercise.id}><div className="workout-plan-number">{index + 1}</div><div className="workout-plan-main"><span>{marks.has(exercise.id) ? `Суперсет ${marks.get(exercise.id)} · ` : ''}{exercise.muscleGroup || 'Упражнение'}</span><h2>{exercise.name}</h2><div className="workout-plan-sets">{exercise.sets.map((set) => <span key={set.id}>{set.setNumber} · {plannedSetLabel(set, exercise.prescription)}</span>)}</div></div></article>)}</section>{error && <div className="workout-session-error">{error}</div>}</main><WorkoutStartChoice workout={workout} starting={starting} onStart={onStart} onMarkedCompleted={onMarkedCompleted} /></>;
}
