// «Назад» asks how to leave (#103); «Пауза» asks only about the pause.
export function LeaveOrPauseDialog({ leaveAsked, pauseLoading, pauseError, pauseFailed, onPause, onLeaveWithoutPause, onClose }) {
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label={leaveAsked ? 'Выйти из тренировки' : 'Поставить тренировку на паузу'}>
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={() => !pauseLoading && onClose()} />
    <section className="workout-modal-card workout-interrupt-confirm">
      <div className="workout-modal-head"><div>{!leaveAsked && <span>Текущая тренировка</span>}<h3>{leaveAsked ? 'Выйти из тренировки?' : 'Поставить тренировку на паузу?'}</h3></div><button type="button" onClick={onClose} disabled={pauseLoading}>×</button></div>
      {!leaveAsked && <p>Все введённые подходы, веса, повторы, заметки и прошедшее время сохранятся. Вы сможете продолжить тренировку позже с того же места.</p>}
      {pauseError && <div className="workout-lifecycle-error">{pauseError}</div>}
      {leaveAsked
        ? <div className="workout-interrupt-confirm-actions">
          <button type="button" onClick={onClose} disabled={pauseLoading}>Остаться в тренировке</button>
          <button type="button" onClick={onPause} disabled={pauseLoading}>{pauseLoading ? 'Сохраняем…' : 'Поставить на паузу'}</button>
          <button className="primary" type="button" onClick={onLeaveWithoutPause} disabled={pauseLoading}>Выйти без паузы</button>
        </div>
        : <div className="workout-interrupt-confirm-actions">
          <button type="button" onClick={onClose} disabled={pauseLoading}>Продолжить сейчас</button>
          <button className="primary" type="button" onClick={onPause} disabled={pauseLoading}>{pauseLoading ? 'Сохраняем…' : 'Поставить на паузу'}</button>
          {pauseFailed && <button type="button" onClick={onLeaveWithoutPause} disabled={pauseLoading}>Выйти без паузы</button>}
        </div>}
    </section>
  </div>;
}
