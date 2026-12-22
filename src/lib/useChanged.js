import { useState } from 'react';

// True on the render in which one of the values is no longer what it was on the render before.
// For state that follows a prop or a request: reset it right there, while rendering,
//   const requestChanged = useChanged(programId, reloadKey);
//   if (requestChanged) { setLoading(true); setError(''); }
// so the screen never shows the old state for one frame, as it did when an effect reset it (#296).
// The first render answers false: the initial state is already the one a reset would give.
// Pass props and state only, never a value built anew on every render: that would never settle.
export function useChanged(...values) {
  const [seen, setSeen] = useState(values);
  if (seen.length === values.length && seen.every((value, index) => Object.is(value, values[index]))) return false;
  setSeen(values);
  return true;
}
