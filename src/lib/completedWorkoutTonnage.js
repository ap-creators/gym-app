import { bestByKind, compareResults, isRanked, readSet, resultKind, resultText, setTonnage } from './setResult.js';

/**
 * Completed workout summary. What the numbers of a set mean is told by setResult.js.
 * Tonnage sums the completed working sets with a lifted or an added weight, by repetitions or steps.
 */
export function workingTonnage(exercises) {
  return (exercises ?? []).reduce((sum, exercise) => sum + (exercise.sets ?? []).reduce((total, set) => total + setTonnage(readSet(set, exercise)), 0), 0);
}

// Typed but not marked done. Planned repetitions are prefilled before the workout starts: alone they are no
// proof of a saved performance, so an entered weight is required too. Own weight asks for none: there the
// amount counts once it is not the planned one.
function hasRecordedMetrics(set, exercise) {
  const { weightKind, weight, amount } = readSet(set, exercise);
  if (!(amount > 0)) return false;
  return weight !== null ? weight >= 0 : weightKind === 'added' && amount !== Number(set.plannedReps ?? 0);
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
      ? [...sets].reverse().find(set => !set.completed && hasRecordedMetrics(set, exercise))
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
