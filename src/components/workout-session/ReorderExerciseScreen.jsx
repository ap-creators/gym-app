import { useEffect, useState } from 'react';
import { useChanged } from '../../lib/useChanged.js';
import { BackIcon, GripIcon } from './WorkoutIcons.jsx';

export function ReorderExerciseScreen({ exercises, sessionOnly, focusId, saving, onSave, onClose }) {
  const [draft, setDraft] = useState(() => [...exercises]);
  const [draggingId, setDraggingId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  // The list changed under the screen: the order being arranged starts from it again.
  const exercisesChanged = useChanged(exercises);
  if (exercisesChanged) setDraft([...exercises]);
  useEffect(() => {
    if (!draggingId) return undefined;
    function moveOver(targetId) { if (draggingId === targetId) return; setDraft((current) => { const from = current.findIndex((x) => x.id === draggingId); const to = current.findIndex((x) => x.id === targetId); if (from < 0 || to < 0 || from === to) return current; const next = [...current]; const [item] = next.splice(from, 1); next.splice(to, 0, item); return next; }); }
    function pointerMove(event) { const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-reorder-id]'); if (target?.dataset?.reorderId) moveOver(target.dataset.reorderId); }
    function stop() { setDraggingId(null); }
    // On the window: the dragged row moves in the DOM mid-gesture and the finger may leave the list.
    window.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [draggingId]);
  const changed = draft.some((item, i) => item.id !== exercises[i]?.id);
  return <div className="exercise-reorder-screen" role="dialog" aria-modal="true"><header><button type="button" data-swipe-back aria-label="Назад" onClick={onClose} disabled={saving}><BackIcon /></button><strong>Порядок упражнений</strong><span /></header><main><div className="exercise-reorder-intro"><span>Перетащите за значок справа</span><p>Новый порядок применится после подтверждения.</p></div><div className="exercise-reorder-list">{draft.map((exercise, index) => <div className={`exercise-reorder-row${draggingId === exercise.id ? ' dragging' : ''}${focusId === exercise.id ? ' focused' : ''}`} data-reorder-id={exercise.id} key={exercise.id}><span className="exercise-reorder-number">{index + 1}</span><strong>{exercise.name}</strong><span className="exercise-reorder-grip" onPointerDown={() => setDraggingId(exercise.id)}><GripIcon /></span></div>)}</div></main><footer><button type="button" disabled={!changed || saving} onClick={() => setConfirming(true)}>{saving ? 'Сохраняем…' : 'Подтвердить порядок'}</button></footer>{confirming && <div className="reorder-scope-shell"><button className="exercise-actions-scrim" type="button" onClick={() => !saving && setConfirming(false)} /><section className="reorder-scope-card"><span>Где изменить порядок?</span><h3>Применить новый порядок упражнений</h3><p>История завершённых тренировок не изменится.</p><button className="primary" type="button" disabled={saving} onClick={() => onSave(draft.map((x) => x.id), 'session')}>Только в этой тренировке</button>{!sessionOnly && <button type="button" disabled={saving} onClick={() => onSave(draft.map((x) => x.id), 'program')}>Во всех таких же будущих тренировках программы</button>}<button className="cancel" type="button" disabled={saving} onClick={() => setConfirming(false)}>Отмена</button></section></div>}</div>;
}
