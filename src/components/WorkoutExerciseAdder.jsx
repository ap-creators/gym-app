import { useRef, useState } from 'react';
import { ExerciseLibraryPicker } from './ExerciseLibraryPicker.jsx';
import { SupersetRestField } from './ProgramSupersetEditor.jsx';
import { addSessionExercise, addSessionSuperset, loadWorkoutSession } from '../lib/workoutSessions.js';
import { DEFAULT_SUPERSET_REST_SECONDS, DEFAULT_SUPERSET_ROUNDS, MAX_SUPERSET_ROUNDS } from '../lib/programSupersets.js';
import { assertResultsSaved, flushPendingSetEdits } from '../lib/resultDraftGuard.js';
import { appBox, appHeight } from '../lib/portraitLock.js';
import '../exercise-library-picker.css';
import '../create-program-superset.css';
import '../workout-exercise-adder.css';

function PlusIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
}

function scrollParent(node) {
  for (let el = node.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return document.scrollingElement;
}

// The new card takes the buttons' place, partly under the fixed footer. Show all of it between
// the top bar and the footer, or at least its head when it is taller than that space.
// A member of a superset is a part of the superset's card: the whole card is shown.
function revealAddedCard(id, framesLeft = 10) {
  const added = document.querySelector(`[data-session-exercise-id="${id}"]`);
  // React may render the reloaded workout a frame or two later.
  if (!added) { if (framesLeft > 0) requestAnimationFrame(() => revealAddedCard(id, framesLeft - 1)); return; }
  const card = added.closest('.workout-superset-card') ?? added;
  // Measured as the user sees the app: the page is turned while the phone is on its side (#102).
  const header = document.querySelector('.workout-session-header');
  const footer = document.querySelector('.workout-session-footer');
  const top = (header ? appBox(header).bottom : 0) + 12;
  const bottom = (footer ? appBox(footer).top : appHeight()) - 12;
  const rect = appBox(card);
  const shift = rect.bottom > bottom ? Math.min(rect.bottom - bottom, rect.top - top) : Math.min(0, rect.top - top);
  if (shift) scrollParent(card).scrollBy({ top: shift, behavior: 'smooth' });
}

// Issue #61: any active workout, from a program or standalone, takes one more exercise at its end,
// with one empty set. In a program workout the user chooses: only this workout, or the program too.
// Issue #248: the same for a superset. Its exercises are ticked in the library in the order they are
// done, then one sheet asks the rounds and the rest after a round (and, in a program workout, where
// the superset goes; the owner wanted no explanation under the two answers there). It lands at the
// end of the workout as one card.
export function WorkoutExerciseAdder({ sessionId, empty, standalone, canAddToProgram, onEntryChange, onDraftAdd, disabled = false }) {
  // '' when closed, otherwise what the open library adds: 'exercise' or 'superset'.
  const [picker, setPicker] = useState('');
  // The picked exercise while the user chooses where it goes.
  const [choice, setChoice] = useState(null);
  // The ticked exercises of a new superset, and the library they were ticked in.
  const [selectedIds, setSelectedIds] = useState([]);
  const [catalog, setCatalog] = useState([]);
  // The new superset while its sheet is open: `{ members, rounds, restSeconds }`. The rounds and the
  // rest outlive the sheet, so «Назад» to the ticks does not reset them.
  const [superset, setSuperset] = useState(null);
  const [supersetPlan, setSupersetPlan] = useState(null);
  // '' when idle, otherwise the scope being saved: 'session' or 'program'.
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);

  function openPicker(kind) { setError(''); setSelectedIds([]); setCatalog([]); setSupersetPlan(null); setPicker(kind); }
  // A failed add belongs to the picker: closing it also dismisses the error.
  function closePicker() { if (!pending.current) { setPicker(''); setChoice(null); setSuperset(null); setError(''); } }
  function closeChoice() { if (!pending.current) setChoice(null); }
  // Back to the library: the ticks stay, so one more exercise or another order is a tap away.
  function closeSuperset() {
    if (pending.current) return;
    setSupersetPlan(superset && { rounds: superset.rounds, restSeconds: superset.restSeconds });
    setSuperset(null);
  }
  function pick(exercise) {
    if (pending.current) return;
    if (onDraftAdd) { onDraftAdd([exercise], 1, null); closePicker(); }
    else if (canAddToProgram) { setError(''); setChoice(exercise); } else add(exercise, 'session');
  }
  function openSuperset() {
    const known = new Map(catalog.map((exercise) => [exercise.id, exercise]));
    const members = selectedIds.map((id) => known.get(id)).filter(Boolean);
    if (members.length < 2) return;
    setError('');
    setSuperset({ rounds: supersetPlan?.rounds ?? DEFAULT_SUPERSET_ROUNDS, restSeconds: supersetPlan?.restSeconds ?? DEFAULT_SUPERSET_REST_SECONDS, members });
  }

  // `save` adds on the server and returns the id of the card to show.
  async function run(scope, save) {
    if (pending.current) return;
    pending.current = true; setBusy(scope); setError('');
    let addedId;
    try {
      assertResultsSaved();
      // The screen reloads after adding, so what was just typed must reach the server first.
      await flushPendingSetEdits();
      addedId = await save();
    } catch (e) {
      // Back to the picker, where the error shows and another try is one tap away.
      setChoice(null);
      setSuperset(null);
      setError(e.message);
      pending.current = false; setBusy('');
      return;
    }
    // Added on the server: a failed reload must not invite a second, duplicate add from the picker.
    const what = superset ? 'Суперсет добавлен' : 'Упражнение добавлено';
    setChoice(null);
    setSuperset(null);
    setPicker('');
    try {
      onEntryChange(await loadWorkoutSession(sessionId));
      requestAnimationFrame(() => revealAddedCard(addedId));
    } catch (e) {
      setError(`${what}, но экран не обновился. ${e.message}`);
    } finally {
      pending.current = false; setBusy('');
    }
  }
  const add = (exercise, scope) => run(scope, () => addSessionExercise(sessionId, exercise.id, scope));
  const addSuperset = (scope) => run(scope, async () => {
    const ids = await addSessionSuperset(sessionId, superset.members.map((member) => member.id), { rounds: superset.rounds, restSeconds: superset.restSeconds, scope });
    return ids[0];
  });

  function confirmSuperset() {
    if (onDraftAdd) { onDraftAdd(superset.members, superset.rounds, superset.restSeconds); closePicker(); }
    else addSuperset('session');
  }

  const forSuperset = picker === 'superset';
  const enough = selectedIds.length >= 2;
  return <section className="workout-exercise-adder">
    {empty && <p className="workout-exercise-adder-empty">Пока нет упражнений. Добавьте первое, затем укажите подходы и результаты.{standalone ? ' Ничего из программы не копируется.' : ''}</p>}
    <button className="workout-add-exercise" type="button" disabled={disabled || Boolean(busy)} onClick={() => openPicker('exercise')}><PlusIcon />Добавить упражнение</button>
    <button className="workout-add-exercise workout-add-superset" type="button" disabled={disabled || Boolean(busy)} onClick={() => openPicker('superset')}><PlusIcon />Добавить суперсет</button>
    {error && !picker && <p className="workout-exercise-adder-error" role="alert">{error}</p>}
    {picker && <div className="workout-modal-shell" role="dialog" aria-modal="true" aria-label={forSuperset ? 'Добавить суперсет' : 'Добавить упражнение'}>
      <button className="workout-modal-scrim" type="button" aria-label="Закрыть" disabled={Boolean(busy)} onClick={closePicker} />
      <section className={`workout-modal-card replace-modal${forSuperset ? ' workout-add-superset-modal' : ''}`}>
        <div className="workout-modal-head"><div><span>{onDraftAdd ? 'Завершённая тренировка' : 'Текущая тренировка'}</span><h3>{forSuperset ? 'Добавить суперсет' : 'Добавить упражнение'}</h3></div><button type="button" aria-label="Закрыть" disabled={Boolean(busy)} onClick={closePicker}>×</button></div>
        {error && <p className="workout-exercise-adder-error" role="alert">{error}</p>}
        {forSuperset
          ? <>
            <p className="superset-picker-hint">Выберите два или больше упражнений в том порядке, в каком их делать.</p>
            <ExerciseLibraryPicker hideTitle multi selectedIds={selectedIds} onChange={(ids, all) => { setSelectedIds(ids); setCatalog(all); }} />
            <footer className="workout-add-superset-footer"><button className="workout-add-superset-next" type="button" disabled={!enough || Boolean(busy)} onClick={openSuperset}>{enough ? `Дальше · ${selectedIds.length}` : 'Выберите 2 упражнения'}</button></footer>
          </>
          : busy && !choice ? <p className="workout-exercise-adder-busy">Добавляем упражнение…</p> : <ExerciseLibraryPicker onSelect={pick} />}
      </section>
    </div>}
    {choice && <div className="reorder-scope-shell workout-add-scope" role="dialog" aria-modal="true" aria-label="Куда добавить упражнение">
      <button className="exercise-actions-scrim" type="button" aria-label="Отмена" disabled={Boolean(busy)} onClick={closeChoice} />
      <section className="reorder-scope-card">
        <span>Куда добавить упражнение?</span>
        <h3>{choice.name}</h3>
        <p>Во всю программу — упражнение появится и в следующих таких же тренировках. Завершённые тренировки не изменятся.</p>
        <button className="primary" type="button" disabled={Boolean(busy)} onClick={() => add(choice, 'session')}>{busy === 'session' ? 'Добавляем…' : 'Только в эту тренировку'}</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => add(choice, 'program')}>{busy === 'program' ? 'Добавляем…' : 'Во всю программу'}</button>
        <button className="cancel" type="button" disabled={Boolean(busy)} onClick={closeChoice}>Отмена</button>
      </section>
    </div>}
    {superset && <div className="reorder-scope-shell workout-add-scope" role="dialog" aria-modal="true" aria-label="Новый суперсет">
      <button className="exercise-actions-scrim" type="button" aria-label="Назад к выбору упражнений" disabled={Boolean(busy)} onClick={closeSuperset} />
      <section className="reorder-scope-card workout-add-superset-card">
        <span>{onDraftAdd ? 'Завершённая тренировка' : 'Текущая тренировка'}</span>
        <h3>Новый суперсет</h3>
        <ol className="workout-add-superset-members">{superset.members.map((member) => <li key={member.id}>{member.name}</li>)}</ol>
        <div className="workout-add-superset-settings">
          <div className="superset-setting"><span>Кругов</span><div className="superset-stepper">
            <button className="superset-tile" type="button" aria-label="Меньше кругов" disabled={superset.rounds <= 1 || Boolean(busy)} onClick={() => setSuperset((current) => ({ ...current, rounds: current.rounds - 1 }))}>−</button>
            <strong aria-live="polite">{superset.rounds}</strong>
            <button className="superset-tile" type="button" aria-label="Больше кругов" disabled={superset.rounds >= MAX_SUPERSET_ROUNDS || Boolean(busy)} onClick={() => setSuperset((current) => ({ ...current, rounds: current.rounds + 1 }))}>+</button>
          </div></div>
          <div className="superset-setting"><span>Отдых после круга</span><SupersetRestField seconds={superset.restSeconds} onChange={(restSeconds) => setSuperset((current) => ({ ...current, restSeconds }))} /></div>
        </div>
        {canAddToProgram
          ? <>
            <button className="primary" type="button" disabled={Boolean(busy)} onClick={() => addSuperset('session')}>{busy === 'session' ? 'Добавляем…' : 'Только в эту тренировку'}</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => addSuperset('program')}>{busy === 'program' ? 'Добавляем…' : 'Во всю программу'}</button>
          </>
          : <button className="primary" type="button" disabled={Boolean(busy)} onClick={confirmSuperset}>{busy ? 'Добавляем…' : 'Добавить суперсет'}</button>}
        <button className="cancel" type="button" disabled={Boolean(busy)} onClick={closeSuperset}>Назад</button>
      </section>
    </div>}
  </section>;
}
