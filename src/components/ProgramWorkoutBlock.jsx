import { useState } from 'react';
import { formatRussianCount } from '../lib/formatRussianCount.js';
import { formatProgramExerciseSummary } from '../lib/programExerciseSummary.js';
import { groupWorkoutExercises, supersetSummary } from '../lib/programSupersets.js';
import '../catalog-programs.css';

const EMPTY = 'Нет данных';

function ChevronIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>;
}

/** Shared, collapsed-by-default template workout for catalog and personal programs. */
export function ProgramWorkoutBlock({ workout, index }) {
  const [open, setOpen] = useState(false);
  const exercises = workout.exercises ?? [];
  // A catalog program keeps its exercises as they are in its payload (snake_case), a personal one as getProgram maps them.
  const blocks = groupWorkoutExercises(exercises.map((exercise) => ({ ...exercise, supersetGroup: exercise.supersetGroup ?? exercise.superset_group ?? null, supersetRestSeconds: exercise.supersetRestSeconds ?? exercise.superset_rest_seconds })));
  return <article className={`catalog-workout-card${open ? ' open' : ''}`}>
    <button className="catalog-workout-head" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>
      <span className="catalog-workout-index">{index + 1}</span>
      <span className="catalog-workout-title"><strong>{workout.name || `Тренировка ${index + 1}`}</strong><span className="catalog-workout-exercise-count">{formatRussianCount(exercises.length, ['упражнение','упражнения','упражнений'])}</span></span>
      <span className="catalog-workout-chevron"><ChevronIcon /></span>
    </button>
    {open && <div className="catalog-workout-exercises">
      {exercises.length === 0 ? <div className="catalog-no-data-row">{EMPTY}</div> : blocks.map((block, blockIndex) => block.supersetGroup
        ? <div className="catalog-workout-exercise catalog-workout-superset" key={block.supersetGroup}>
          <span className="catalog-exercise-number">{blockIndex + 1}</span>
          <span className="catalog-exercise-copy"><em>Суперсет · {supersetSummary(block.members)}</em>{block.members.map((member, memberIndex) =>
            <span className="catalog-superset-member" key={member.id || `${member.name}-${memberIndex}`}><strong>{member.name || EMPTY}</strong><span>{formatProgramExerciseSummary(member)}</span></span>)}</span>
        </div>
        : <div className="catalog-workout-exercise" key={block.exercise.id || `${block.exercise.name}-${blockIndex}`}>
          <span className="catalog-exercise-number">{blockIndex + 1}</span>
          <span className="catalog-exercise-copy"><strong>{block.exercise.name || EMPTY}</strong><span>{formatProgramExerciseSummary(block.exercise)}</span></span>
        </div>)}
    </div>}
  </article>;
}
