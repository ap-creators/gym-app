// Issue #255: which memo lines an exercise card of a running workout shows under its name. Both are on
// until the user turns one off in «Настройки тренировки» (the gear in the workout header), for every
// exercise at once. A line turned off is only hidden: the machine and the grip of the last workout are
// still carried into this one and recorded with its sets. The choice stays on this device, like «Авто»
// of the rest timer.
const STORAGE_KEY = 'gym-workout-card-lines-v1';

export const WORKOUT_CARD_LINES = Object.freeze({ machine: true, execution: true });

export function readWorkoutCardLines() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return { machine: stored?.machine !== false, execution: stored?.execution !== false };
  } catch {
    return { ...WORKOUT_CARD_LINES };
  }
}

export function writeWorkoutCardLines(lines) {
  const next = { machine: lines?.machine !== false, execution: lines?.execution !== false };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  return next;
}
