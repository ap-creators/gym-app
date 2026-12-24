import { formatRussianCount } from '../../lib/formatRussianCount.js';
import { amountCaption } from '../../lib/setCaptions.js';
import { supersetLabels } from '../../lib/workoutSupersets.js';
import { WorkoutStartChoice } from '../WorkoutStartChoice.jsx';
import { BackIcon } from './WorkoutIcons.jsx';
import { formatDate } from './shared.js';

// The amount is named as over the fields of a running set: «повт.», «сек» for a hold, «шаги» for a walk.
function plannedSetLabel(set, exercise) {
  const amount = amountCaption(exercise);
  return set.plannedReps ? `${set.plannedReps} ${amount}` : amount === 'повт.' ? 'Повторы не заданы' : `${amount}: не задано`;
}

// The first look at a workout not started yet, the whole screen with its header.
// After a move to today the workout is read again and shown by `PlannedWorkoutAfterMove`.
export function PlannedWorkout({ workout, onBack, onStart, onMarkedCompleted, onOpenActive, starting, error }) {
  const marks = supersetLabels(workout.exercises);
  return <div className="phone workout-session-phone">
    <header className="workout-session-header"><button type="button" aria-label="Назад" onClick={onBack}><BackIcon aria-hidden="true" /></button><strong>Тренировка</strong><span /></header>
    <main className="workout-session-content">
      <section className="workout-session-hero"><span>{formatDate(workout.scheduledDate)}</span><h1>{workout.name}</h1><p>{formatRussianCount(workout.exercises.length, ['упражнение', 'упражнения', 'упражнений'])} · тренировка ещё не начата</p></section>
      <section className="workout-plan-list">{workout.exercises.map((exercise, index) => <article className="workout-plan-card" key={exercise.id}><div className="workout-plan-number">{index + 1}</div><div className="workout-plan-main"><span>{marks.has(exercise.id) ? `Суперсет ${marks.get(exercise.id)} · ` : ''}{exercise.muscleGroup || 'Упражнение'}</span><h2>{exercise.name}</h2>{exercise.prescription && <div className="workout-plan-prescription"><span>План</span><strong>{exercise.prescription}</strong></div>}<div className="workout-plan-sets">{exercise.sets.map((set) => <span key={set.id}>{set.setNumber} · {plannedSetLabel(set, exercise)}</span>)}</div></div></article>)}</section>
      {error && <div className="workout-session-error" role="alert">{error}{onOpenActive && <div className="workout-session-recovery"><button type="button" onClick={onOpenActive}>Перейти к текущей тренировке</button></div>}</div>}
    </main>
    <WorkoutStartChoice workout={workout} starting={starting} onStart={onStart} onMarkedCompleted={onMarkedCompleted} />
  </div>;
}
