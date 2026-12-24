import { ExerciseDetailsContent } from '../ExerciseDetailsContent.jsx';
import { BackIcon } from './WorkoutIcons.jsx';
import '../../workout-exercise-info-screen.css';

export function ExerciseInfoScreen({ exercise, details, configuration, loading, onClose }) {
  // The workout shares exactly the same content as Training → Exercises.
  // Keep this in the workout's scroll flow so its running rest timer remains usable.
  const resolved = {
    ...(details || {}),
    id: details?.id || exercise.linkedExerciseId || exercise.id,
    name: details?.name || exercise.name,
    display_muscle_group: details?.display_muscle_group || details?.muscle_group || exercise.muscleGroup || 'Упражнение',
    equipment: details?.equipment || exercise.equipment || '',
    variation_axes: details?.variation_axes ?? exercise.variationAxes,
    executionConfiguration: configuration,
  };
  return <section className="exercise-info-screen" aria-label="Упражнение"><header><button type="button" data-swipe-back aria-label="Назад" onClick={onClose}><BackIcon /></button><strong>Информация</strong><span /></header><main className="training-exercise-page-content">
    <ExerciseDetailsContent exercise={resolved} />
    {loading && <div className="exercise-info-loading">Загружаем информацию…</div>}
  </main></section>;
}
