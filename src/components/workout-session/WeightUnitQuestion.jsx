import { weightUnitLabel } from '../../lib/weightUnits.js';
import '../../workout-unit-question.css';

// Issue #123: the unit of an exercise changes only after this question is answered. «Да» shows past
// workouts in the new unit, «Нет» leaves them in the one they were done in; «Отмена» keeps the old unit.
export function WeightUnitQuestion({ exercise, unit, onAnswer, onClose }) {
  const next = weightUnitLabel(unit);
  return <div className="reorder-scope-shell weight-unit-question" role="dialog" aria-modal="true" aria-label="Пересчитать прошлые тренировки">
    <button className="exercise-actions-scrim" type="button" aria-label="Отмена" onClick={onClose} />
    <section className="reorder-scope-card">
      <span>{exercise.name}</span>
      <h3>Пересчитать прошлые тренировки?</h3>
      <p>Новые подходы будут в {next}. Прошлые результаты этого упражнения можно пересчитать в {next} или оставить как есть: тогда рядом с ними будет указана их единица.</p>
      <button className="primary" type="button" onClick={() => onAnswer(true)}>Да, пересчитать в {next}</button>
      <button type="button" onClick={() => onAnswer(false)}>Нет, оставить как есть</button>
      <button className="cancel" type="button" onClick={onClose}>Отмена</button>
    </section>
  </div>;
}
