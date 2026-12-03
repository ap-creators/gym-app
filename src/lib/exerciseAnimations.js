// Generated technique animations of the legs catalogue (#116).
// scripts/exercise-gifs/build.py draws one file for every combination of the variation options
// and for both themes: public/assets/exercise-animations/<sheet row>-<option indexes>-<theme>.<format>.
// An uploaded video of the exercise or of the chosen option always comes first; the animation
// fills the place only where the catalogue has no video.
import { EXERCISE_ANIMATIONS, EXERCISE_ANIMATION_FORMAT } from './exerciseAnimationManifest.js';
import { normalizedVariationAxes } from './exerciseVariationSelection.js';

export const EXERCISE_ANIMATION_DIR = 'assets/exercise-animations/';

function sheetRow(exercise) {
  return /^rebuild_legs_(\d+)$/.exec(String(exercise?.canonical_key || ''))?.[1] || null;
}

// The file of the chosen combination, or null when the exercise has no generated animation.
// Options are matched by the labels of the sheet, not by their place in the database row,
// so a reordered or extended axis can never show the animation of another variation.
export function exerciseAnimationFile(exercise, selection, theme) {
  const row = sheetRow(exercise);
  const drawn = row ? EXERCISE_ANIMATIONS[row] : null;
  if (!drawn) return null;
  const axes = normalizedVariationAxes(exercise);
  const indexes = [];
  for (const [label, options] of drawn) {
    const own = axes.findIndex(axis => axis.label === label);
    const chosen = own < 0 ? options[0] : (selection?.[own] ?? axes[own].options[0].label);
    const index = options.indexOf(chosen);
    if (index < 0) return null;
    indexes.push(index);
  }
  return [row, ...indexes, theme === 'dark' ? 'dark' : 'light'].join('-') + '.' + EXERCISE_ANIMATION_FORMAT;
}

export function exerciseAnimationUrl(exercise, selection, theme, base = import.meta.env?.BASE_URL || '/') {
  const file = exerciseAnimationFile(exercise, selection, theme);
  return file ? base + EXERCISE_ANIMATION_DIR + file : null;
}
