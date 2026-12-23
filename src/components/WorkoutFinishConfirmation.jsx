export function WorkoutFinishConfirmation({ onCancel, onConfirm }) {
  const title = 'Точно ли вы хотите завершить тренировку?';
  return <div className="workout-modal-shell workout-finish-confirm" role="dialog" aria-modal="true" aria-label={title}>
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onCancel} />
    <section className="workout-modal-card workout-interrupt-confirm">
      <div className="workout-modal-head"><div><h3>{title}</h3></div><button type="button" aria-label="Закрыть" onClick={onCancel}>×</button></div>
      <div className="workout-interrupt-confirm-actions">
        <button type="button" onClick={onCancel}>Отмена</button>
        <button className="primary" type="button" onClick={onConfirm}>Завершить тренировку</button>
      </div>
    </section>
  </div>;
}
