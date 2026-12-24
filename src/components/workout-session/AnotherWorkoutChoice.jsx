// What becomes of the running workout, as `finishOrReturnToPlan` does it: finished with its sets marked ✓, back in
// the plan without any. A one-off workout has no plan, so it is finished even when it is empty.
function outcome({ standalone, recordedSets }) {
  if (recordedSets > 0 || (standalone && recordedSets === null)) return 'Она завершится с тем, что уже записано.';
  if (standalone) return 'В ней нет отмеченных подходов, она сохранится как выполненная.';
  if (recordedSets === null) return 'Она завершится с тем, что уже записано. Без отмеченных подходов вернётся в план.';
  return 'В ней нет отмеченных подходов, она вернётся в план.';
}

// «Начать» was refused because another workout is running: go to it, or finish it and start this one.
// `choice` comes from `useWorkoutStart`.
export function AnotherWorkoutChoice({ choice, onOpenRunning }) {
  const { running, finishing, error, onFinish, onClose } = choice;
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Уже идёт другая тренировка">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section className="workout-modal-card workout-interrupt-confirm">
      <div className="workout-modal-head"><div><h3>Уже идёт другая тренировка</h3></div><button type="button" aria-label="Закрыть" onClick={onClose} disabled={finishing}>×</button></div>
      <p>{outcome(running)}</p>
      {error && <div className="workout-lifecycle-error" role="alert">{error}</div>}
      <div className="workout-interrupt-confirm-actions">
        <button className="primary" type="button" onClick={onOpenRunning} disabled={finishing}>Перейти к текущей тренировке</button>
        <button type="button" onClick={onFinish} disabled={finishing}>{finishing ? 'Завершаем…' : 'Завершить её и начать эту'}</button>
      </div>
    </section>
  </div>;
}
