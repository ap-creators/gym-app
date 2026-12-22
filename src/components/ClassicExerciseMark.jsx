import { isClassicExercise } from '../lib/exerciseLibrary.js';
import '../classic-exercises.css';

function StarIcon() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.83 5.74 6.33.92-4.58 4.47 1.08 6.31L12 17.26l-5.66 2.98 1.08-6.31-4.58-4.47 6.33-.92z" /></svg>;
}

/** The star after the name of a classic exercise (#275); nothing for any other. */
export function ClassicExerciseMark({ exercise }) {
  if (!isClassicExercise(exercise)) return null;
  // The no-break space keeps the star on the line of the last word.
  return <>{'\u00A0'}<span className="classic-exercise-mark" role="img" aria-label="Классическое упражнение" title="Классическое упражнение"><StarIcon /></span></>;
}

/** «Классика»: leaves only the classic exercises in a list. */
export function ClassicExerciseToggle({ active, onChange }) {
  return <button type="button" className={`classic-exercise-toggle${active ? ' active' : ''}`} aria-pressed={active}
    aria-label="Только классические упражнения" onClick={() => onChange(!active)}><StarIcon /><span>Классика</span></button>;
}
