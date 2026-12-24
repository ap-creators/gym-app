// Autosaving rows register here so that finishing, pausing or adding an exercise waits for what was just typed.
import { failedSetsError } from './setSaveFailures.js';

const setFlushers = new Map();
export function registerSetFlusher(id,flush) {
  setFlushers.set(id,flush);
  return () => { if(setFlushers.get(id)===flush)setFlushers.delete(id); };
}
export async function flushPendingSetEdits() {
  const results = await Promise.allSettled([...setFlushers.values()].map((flush) => flush()));
  const failed = results.filter((result) => result.status === 'rejected').map((result) => result.reason);
  if(!failed.length)return;
  // Issue #179: every set that did not reach the server is named, not only the first one.
  throw failed.every((reason) => reason?.failedSets) ? failedSetsError(failed.flatMap((reason) => reason.failedSets)) : failed[0];
}
