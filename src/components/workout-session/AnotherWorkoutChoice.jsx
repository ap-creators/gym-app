// «Начать» was refused because another workout is running: go to it, or interrupt it and start this one.
// `choice` comes from `useWorkoutStart`.
export function AnotherWorkoutChoice({ choice, onOpenRunning }) {
  const { interrupting, error, onInterrupt, onClose } = choice;
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Уже идёт другая тренировка">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section className="workout-modal-card workout-interrupt-confirm">
      <div className="workout-modal-head"><div><h3>Уже идёт другая тренировка</h3></div><button type="button" aria-label="Закрыть" onClick={onClose} disabled={interrupting}>×</button></div>
      <p>Если её прервать, она будет отмечена как пропущенная. Выполненные подходы сохранятся.</p>
      {error && <div className="workout-lifecycle-error" role="alert">{error}</div>}
      <div className="workout-interrupt-confirm-actions">
        <button className="primary" type="button" onClick={onOpenRunning} disabled={interrupting}>Перейти к текущей тренировке</button>
        <button type="button" onClick={onInterrupt} disabled={interrupting}>{interrupting ? 'Прерываем…' : 'Прервать её и начать эту'}</button>
      </div>
    </section>
  </div>;
}
