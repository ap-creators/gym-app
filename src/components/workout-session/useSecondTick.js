import { useEffect, useState } from 'react';
import { msUntilNextSecond } from '../../lib/workoutTimers.js';

// Ticks stay in these leaf components: re-rendering the whole exercise list every
// second kept the main thread busy, and a touch scroll has to wait for it to start.
export function useSecondTick(anchorMs) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer;
    const tick = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      // Aligned to the displayed second: a fixed interval drifts onto its boundary,
      // and the display then stalls for a second and skips the next one.
      timer = window.setTimeout(tick, msUntilNextSecond(current, anchorMs));
    };
    // A suspended page runs no timers, so show the real time as soon as it is back.
    const refresh = () => { if (document.visibilityState !== 'hidden') tick(); };
    tick();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [anchorMs]);
  return now;
}
