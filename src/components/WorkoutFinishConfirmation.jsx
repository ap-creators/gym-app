// The question before a workout is finished by hand. One way to say no: «Отмена» (the scrim does the same).
export function WorkoutFinishConfirmation({ onCancel, onConfirm }) {
  const title = 'Завершить?';
  return <div className="workout-modal-shell workout-finish-confirm" role="dialog" aria-modal="true" aria-label={title}>
    <button className="workout-modal-scrim" type="button" aria-label="Отмена" onClick={onCancel} />
    <section className="workout-modal-card workout-interrupt-confirm">
      <div className="workout-modal-head"><div><h3>{title}</h3></div></div>
      <div className="workout-interrupt-confirm-actions">
        <button type="button" onClick={onCancel}>Отмена</button>
        <button className="primary" type="button" onClick={onConfirm}>Завершить тренировку</button>
      </div>
    </section>
  </div>;
}
