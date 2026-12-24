import { bestByKind, compareResults, isRanked, readSet, resultKind, resultText, setTonnage } from './setResult.js';

/**
 * Completed workout summary. What the numbers of a set mean is told by setResult.js for both storage formats.
 * Tonnage sums the completed working sets with a lifted or an added weight, by repetitions or steps.
 */
export function workingTonnage(exercises) {
  return (exercises ?? []).reduce((sum, exercise) => sum + (exercise.sets ?? []).reduce((total, set) => total + setTonnage(readSet(set, exercise)), 0), 0);
}

function hasRecordedMetrics(set) {
  const result = set.resultV2;
  if (result) {
    const positive = field => field != null && field !== '' && Number.isFinite(Number(field)) && Number(field) > 0;
    switch (result.measurement_type) {
      case 'weight_reps': return positive(result.weight) && positive(result.reps);
      case 'bodyweight_reps': return positive(result.reps);
      case 'assisted_reps': return positive(result.reps) && result.assistance_weight != null;
      case 'duration':
      case 'cardio': return positive(result.duration_seconds);
      case 'carry': return positive(result.weight) && (positive(result.reps) || positive(result.duration_seconds) || positive(result.distance_meters));
      default: return false;
    }
  }
  // Planned repetitions are prefilled before the workout starts. Repetitions
  // alone are not proof of a saved performance; require entered weight too.
  return set.weight !== '' && set.weight != null && Number.isFinite(Number(set.weight))
    && Number(set.weight) >= 0 && set.reps !== '' && set.reps != null
    && Number.isFinite(Number(set.reps)) && Number(set.reps) > 0;
}

/**
 * The completed session is the source of truth, not the scheduled template.
 * Keep EVERY session exercise (including those added while training), even
 * when there is no completed working set with positive weight/repetitions.
 * Do not falsely present an unfinished set as a recorded result.
 * `best` is the result (setResult.js) of the best completed working set by the rule of its kind.
 */
export function completedWorkoutExerciseRows(exercises) {
  return (exercises ?? []).map(exercise => {
    const sets = exercise.sets ?? [];
    const working = sets.filter(set => set.completed && set.setType === 'working');
    const [best = null] = bestByKind(working.map(set => readSet(set, exercise))).values();
    const warmups = sets.filter(set => set.completed && set.setType === 'warmup');
    const completedFallback = working.at(-1) || warmups.at(-1);
    // A user can enter and persist weight/reps without pressing the set's
    // checkmark. After finishing the workout the values still exist, even
    // though "completed" is false. Show them rather than an incorrect dash;
    // do not silently turn them into completed sets or count them as tonnage.
    const savedUnmarked = !best && !completedFallback
      ? [...sets].reverse().find(set => !set.completed && hasRecordedMetrics(set))
      : null;
    const visibleSet = completedFallback || savedUnmarked;
    const warmupPrefix = visibleSet && visibleSet.setType === 'warmup' && !working.length ? 'Разминка: ' : '';
    return {
      exercise,
      best,
      summary: visibleSet
        ? warmupPrefix + (resultText(best ?? readSet(visibleSet, exercise)) || '—') + (savedUnmarked ? ' (не отмечен)' : '')
        : '—',
    };
  });
}

// The cup: the best set of the workout beats the best one of the same kind in the other completed workouts
// (`bests` of getExerciseHistorySummary). The first result of a kind is a record.
export function isPersonalRecord(best, bests) {
  if (!isRanked(best)) return false;
  const previous = (bests ?? []).find(item => resultKind(item.result) === resultKind(best));
  return !previous || compareResults(best, previous.result) > 0;
}
