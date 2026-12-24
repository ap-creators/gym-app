import { useState } from 'react';
import { clockSkewMs, workoutElapsedSeconds } from '../../lib/workoutTimers.js';
import { formatTime } from './shared.js';
import { useSecondTick } from './useSecondTick.js';

export function WorkoutElapsedTime({ session }) {
  const startedAtMs = new Date(session.startedAt).getTime();
  // A phone clock behind the server would otherwise hold the display until it catches up.
  // Measured once: a start moved by a pause or a resume mounts the timer anew (its `key`).
  const [skewMs] = useState(() => clockSkewMs(startedAtMs, Date.now()));
  const now = useSecondTick(startedAtMs - skewMs);
  return <div className="workout-timer" role="timer">{formatTime(workoutElapsedSeconds(session, now, skewMs))}</div>;
}
