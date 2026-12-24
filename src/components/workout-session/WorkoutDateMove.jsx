function formatDate(value) { return value ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : ''; }

// The workout is planned for another day: it is moved to today first.
export function WorkoutDateMove({ scheduledDate, today, error, onMove, onBack }) {
  const future = scheduledDate > today;
  return <main className="workout-lifecycle-content"><section className="workout-lifecycle-card"><span>{future ? 'Тренировка запланирована на будущее' : 'Пропущенный день'}</span><h1>{future ? `Тренировка — ${formatDate(scheduledDate)}` : `Плановая дата была ${formatDate(scheduledDate)}`}</h1><p>{future ? 'Будущую тренировку нельзя начать раньше даты по расписанию. Если хотите выполнить её сейчас — сначала перенесите её на сегодня.' : 'Чтобы сохранить корректное расписание и статистику, сначала перенесите эту тренировку на сегодня.'}</p>{error && <div className="workout-lifecycle-error">{error}</div>}<button type="button" onClick={onMove}>Перенести на сегодня</button><button className="secondary" type="button" onClick={onBack}>Назад</button></section></main>;
}

// «Перенести на сегодня»: this workout alone or with everything after it.
export function WorkoutDateMoveDialog({ today, canShiftTail, loading, error, onMove, onClose }) {
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Перенести тренировку на сегодня"><button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={() => !loading && onClose()} /><section className="workout-modal-card workout-date-move-modal"><div className="workout-modal-head"><div><span>Сегодня · {formatDate(today)}</span><h3>Что именно перенести?</h3></div><button type="button" onClick={onClose} disabled={loading}>×</button></div><div className="workout-date-move-options"><button type="button" disabled={loading} onClick={() => onMove('single')}><strong>Только эту тренировку</strong><span>Остальные тренировки сохранят свои даты.</span></button>{canShiftTail && <button className="primary" type="button" disabled={loading} onClick={() => onMove('tail')}><strong>Эту и все оставшиеся</strong><span>Дальнейшее расписание перестроится с сохранением ритма программы.</span></button>}</div>{error && <div className="workout-lifecycle-error">{error}</div>}</section></div>;
}
