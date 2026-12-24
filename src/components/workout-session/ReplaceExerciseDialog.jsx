import { useEffect, useMemo, useState } from 'react';
import { listPerformedExerciseIds } from '../../lib/workoutSessions.js';
import { ExerciseLibraryPicker } from '../ExerciseLibraryPicker.jsx';
import '../../replace-exercise.css';

// «Заменить упражнение» (#202, #279, #281). The sheet names the exercise it replaces and opens on the
// exercises that train the same muscle. Once the exercise has been replaced, it offers one step back: the exercise that stood there just before.
export function ReplaceExerciseDialog({ exercise, loading, error, onSelect, onRestore, onClose }) {
  const previous = exercise.replacedFrom ?? null;
  // What the person has already done stands higher among the stand-ins. Without that answer the order
  // only lacks this step, so a failed request is no reason to stop the replacement.
  const [performedIds, setPerformedIds] = useState(null);
  useEffect(() => {
    let alive = true;
    listPerformedExerciseIds().catch(() => []).then((ids) => { if (alive) setPerformedIds(ids); });
    return () => { alive = false; };
  }, []);
  const replacing = useMemo(() => ({ exercise, performedIds: performedIds ?? [] }), [exercise, performedIds]);

  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Заменить упражнение">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section className="workout-modal-card replace-modal">
      <div className="workout-modal-head"><div><span>{exercise.name}</span><h3>Заменить упражнение</h3></div><button type="button" onClick={onClose} disabled={loading}>×</button></div>
      {error && <div className="program-exercise-state error"><span>{error}</span></div>}
      {previous && <div className="replace-previous">
        <div className="replace-previous-copy"><span>Предыдущее упражнение</span><strong>{previous.name}</strong></div>
        <button type="button" onClick={onRestore} disabled={loading}>Вернуть</button>
      </div>}
      {/* The list waits for the answer about past workouts, so its order does not jump under the finger. */}
      {performedIds === null
        ? <div className="program-exercise-state"><span>Загружаем упражнения…</span></div>
        : <ExerciseLibraryPicker excludeId={exercise.linkedExerciseId || exercise.exerciseId} replacing={replacing} onSelect={onSelect} />}
      {loading && <div className="program-exercise-state"><span>Заменяем упражнение…</span></div>}
    </section>
  </div>;
}
