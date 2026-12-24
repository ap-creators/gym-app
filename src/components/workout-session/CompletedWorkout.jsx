import { useEffect, useMemo, useState } from 'react';
import { completedWorkoutExerciseRows, workingTonnage } from '../../lib/completedWorkoutTonnage.js';
import { getExerciseHistorySummary, resumeCompletedWorkout } from '../../lib/workoutSessions.js';
import { supersetLabels } from '../../lib/workoutSupersets.js';
import { CompletedWorkoutEditor } from '../CompletedWorkoutEditor.jsx';
import { formatTime } from './shared.js';

export function CompletedWorkout({ entry, onDone, onReload, onResume }) {
  const [recordExerciseIds, setRecordExerciseIds] = useState(() => new Set());
  const [shareState, setShareState] = useState('idle');
  const tonnage = workingTonnage(entry.workout.exercises.flatMap((exercise) => exercise.sets));

  function e1rm(set) {
    const weight = Number(set?.weight || 0);
    const reps = Number(set?.reps || 0);
    if (weight <= 0 || reps <= 0) return 0;
    return weight * (1 + reps / 30);
  }

  const rows = useMemo(() => completedWorkoutExerciseRows(entry.workout.exercises), [entry.workout.exercises]);
  const supersetMarks = useMemo(() => supersetLabels(entry.workout.exercises), [entry.workout.exercises]);

  useEffect(() => {
    let active = true;
    Promise.all(rows.map(async (row) => {
      // A results v2 set is not awarded a record: its machine or load may differ from last time's.
      // A weight × reps set is, and has to beat the results v2 sets of the exercise as well (#222).
      if (!row.best || !row.exercise.exerciseId || row.best.fromV2) return null;
      try {
        const history = await getExerciseHistorySummary(row.exercise.exerciseId, entry.session.id);
        const previousBest = history?.best?.set;
        const previousScore = previousBest ? e1rm(previousBest) : 0;
        return row.score > previousScore + 0.0001 ? row.exercise.id : null;
      } catch {
        return null;
      }
    })).then((ids) => {
      if (!active) return;
      setRecordExerciseIds(new Set(ids.filter(Boolean)));
    });
    return () => { active = false; };
  }, [entry.session.id, rows]);

  const completionDay = entry.workout.completedDate || entry.workout.scheduledDate;
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const resumeDeadline = Date.parse(entry.session.endedAt) + 3600000;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const delay = resumeDeadline - Date.now();
    if (!(delay > 0)) return undefined;
    const timeout = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timeout);
  }, [resumeDeadline]);
  const canResume = Number.isFinite(resumeDeadline) && now < resumeDeadline;

  async function resume() {
    if (resumeBusy || Date.now() >= resumeDeadline) { setNow(Date.now()); return; }
    setResumeBusy(true);
    setResumeError('');
    try {
      await resumeCompletedWorkout(entry.session.id);
      onResume();
    } catch (e) {
      setResumeError(e.message);
      setNow(Date.now());
    } finally { setResumeBusy(false); }
  }

  const completedDate = completionDay
    ? new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${completionDay}T12:00:00`))
    : '';
  const originallyScheduled = entry.workout.scheduledDate && entry.workout.scheduledDate !== completionDay
    ? new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${entry.workout.scheduledDate}T12:00:00`))
    : '';
  const durationSeconds = Number(entry.session.activeDurationSeconds || 0);
  const duration = durationSeconds < 3600
    ? `${String(Math.floor(durationSeconds / 60)).padStart(2, '0')}:${String(durationSeconds % 60).padStart(2, '0')}`
    : formatTime(durationSeconds);

  const shareText = [
    `Вы сделали это! ${entry.workout.name}`,
    completedDate,
    `Время: ${duration}`,
    `Тоннаж: ${Math.round(tonnage).toLocaleString('ru-RU')} кг`,
    ...rows.map((row) => (recordExerciseIds.has(row.exercise.id) ? '🏆 ' : '') + row.exercise.name + ': ' + row.summary),
  ].filter((line) => line !== undefined).join('\n');

  async function shareResult() {
    setShareState('idle');
    if (navigator.share) {
      try {
        await navigator.share({ title: `Тренировка · ${entry.workout.name}`, text: shareText });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 1800);
    } catch {
      setShareState('error');
    }
  }

  return <main className="completed-reference-screen">
    <header className="completed-reference-header">
      <h1>Вы сделали это!</h1>
      <button className="completed-reference-done" type="button" onClick={onDone}>Готово</button>
    </header>

    <section className="completed-result-card" aria-label="Итог тренировки">
      <div className="completed-result-card-top"><span>Результат тренировки</span><strong className="completed-result-brand">GYM</strong></div>
      <h2>{entry.workout.name}</h2>
      <p className="completed-result-date">{completedDate}</p>{entry.session.autoCompleted&&<p className="completed-editor-notice">Автоматически завершена через 3 часа</p>}{originallyScheduled && <p className="completed-result-original-date">По плану: {originallyScheduled}</p>}
      <div className="completed-result-meta">
        <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>{duration}</span>
        <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 9V7a4 4 0 0 1 8 0v2"/><path d="M6 9h12l2 11H4L6 9Z"/></svg>{Math.round(tonnage).toLocaleString('ru-RU')} кг</span>
      </div>

      <div className="completed-result-table">
        <div className="completed-result-table-head"><span>Упражнение</span><span>Результат</span></div>
        {rows.length ? rows.map((row) => <div className="completed-result-row" key={row.exercise.id}>
          <span className="completed-result-exercise">{supersetMarks.has(row.exercise.id) && <small className="completed-result-superset">Суперсет {supersetMarks.get(row.exercise.id)}</small>}{row.exercise.name}</span>
          <span className="completed-result-best">{recordExerciseIds.has(row.exercise.id) && <span className="completed-result-trophy" aria-label="Личный рекорд">🏆</span>}<span>{row.summary}</span></span>
        </div>) : <div className="completed-result-empty">В тренировке нет упражнений.</div>}
      </div>
    </section>

    <CompletedWorkoutEditor key={entry.session.id + entry.workout.completedDate} entry={entry} onReload={onReload} resumeBusy={resumeBusy} resumeAction={onResume && (canResume || resumeError) && <div className="completed-resume-action">
      {canResume && <button className="completed-results-edit-button" type="button" onClick={resume} disabled={resumeBusy}>{resumeBusy ? 'Возобновляем…' : 'Возобновить тренировку'}</button>}
      {resumeError && <p className="completed-editor-error" role="alert">{resumeError}</p>}
    </div>}/>
    <section className="completed-share-section">
      <h3>Поделитесь результатами тренировки со своими друзьями</h3>
      <button className="completed-share-button" type="button" onClick={shareResult}>
        <span className="completed-share-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 15V3"/><path d="m7.5 7.5 4.5-4.5 4.5 4.5"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg></span>
        <span>{shareState === 'copied' ? 'Скопировано' : shareState === 'error' ? 'Не удалось скопировать' : 'Поделиться'}</span>
      </button>
    </section>
  </main>;
}
