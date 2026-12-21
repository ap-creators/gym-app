import '../workout-settings-sheet.css';

// Issue #255: «Настройки тренировки», opened by the gear in the header of a running workout. It says
// which memo lines every exercise card shows under its name: the machine with its own settings, and
// how the exercise is done. A switch takes effect at once; there is nothing to confirm.
const LINES = [
  { key: 'machine', title: 'Тренажёр', hint: 'Название и настройки: сиденье, спинка' },
  { key: 'execution', title: 'Как выполняю', hint: 'Хват, постановка ног, угол скамьи' },
];

export default function WorkoutSettingsSheet({ lines, onChange, onClose }) {
  return <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label="Настройки тренировки">
    <button className="workout-modal-scrim" type="button" aria-label="Закрыть" onClick={onClose} />
    <section className="workout-modal-card workout-settings-sheet">
      <div className="workout-modal-head"><div><span>Для всех упражнений</span><h3>Настройки тренировки</h3></div><button type="button" aria-label="Закрыть" onClick={onClose}>×</button></div>
      <p className="workout-settings-caption" id="workout-settings-caption">Показывать в карточке упражнения</p>
      <div className="workout-settings-list" role="group" aria-labelledby="workout-settings-caption">
        {LINES.map(({ key, title, hint }) => <button key={key} type="button" role="switch" aria-checked={lines[key]} className={`workout-settings-row${lines[key] ? ' on' : ''}`} onClick={() => onChange({ ...lines, [key]: !lines[key] })}>
          <span className="workout-settings-text"><strong>{title}</strong><small>{hint}</small></span>
          <span className="workout-settings-switch" aria-hidden="true"><span /></span>
        </button>)}
      </div>
    </section>
  </div>;
}
