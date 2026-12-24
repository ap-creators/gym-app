import { ExerciseLibraryPicker } from '../ExerciseLibraryPicker.jsx';

export function ReplaceExerciseDialog({ exercise, loading, error, onSelect, onClose }) {
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Заменить упражнение">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section className="workout-modal-card replace-modal">
      <div className="workout-modal-head"><div><span>Текущая тренировка</span><h3>Заменить упражнение</h3></div><button type="button" onClick={onClose} disabled={loading}>×</button></div>
      {error && <div className="program-exercise-state error"><span>{error}</span></div>}
      <ExerciseLibraryPicker excludeId={exercise.linkedExerciseId || exercise.exerciseId} onSelect={onSelect} />
      {loading && <div className="program-exercise-state"><span>Заменяем упражнение…</span></div>}
    </section>
  </div>;
}
