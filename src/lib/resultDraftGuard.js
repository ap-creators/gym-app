import { failedSetsError, groupSetLabels, listWithAnd } from './setSaveFailures.js';

// Only mounted editors participate; no account data is retained after unmount.
// An editor may pass `{ describe, flag }` (#147): `describe()` returns `{ exerciseName, setLabel, order }` of its
// row and `flag(reveal)` marks the row on the screen. Without them the row still blocks, namelessly.
const dirtyEditors = new Map();
const setFlushers = new Map();
const messageListeners = new Set();
let lastMessage = '';
// Top to bottom as on the screen.
const describedRows = () => [...dirtyEditors.values()]
  .map((editor) => ({ editor, ...(editor?.describe?.() ?? {}) }))
  .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
export function markResultDraft(id,dirty,editor=null) {
  if(dirty){dirtyEditors.set(id,editor);return;}
  if(!dirtyEditors.delete(id)||!lastMessage)return;
  // A row named in the message is confirmed or cancelled: whoever still shows the message gets the rows
  // that remain, or '' after the last one.
  const shown=lastMessage;
  lastMessage=dirtyEditors.size?unsavedSetsMessage(describedRows()):'';
  for(const listener of [...messageListeners])listener(shown,lastMessage);
}
export function onUnsavedSetsMessageChange(listener) {
  messageListeners.add(listener);
  return () => { messageListeners.delete(listener); };
}

const FALLBACK = 'Есть несохранённые подходы. Подтвердите их галочкой или нажмите «Отменить», а затем повторите.';
const ACTION_ONE = 'Нажмите галочку в его строке или «Отменить» под ней, затем повторите.';
const ACTION_MANY = 'Нажмите галочку в строке каждого или «Отменить» под ней, затем повторите.';

// Issue #147: the message names the exercise and the sets by the labels their rows show («Р1», «2»).
export function unsavedSetsMessage(rows) {
  if (!rows.length || rows.some((row) => !row?.exerciseName || !row?.setLabel)) return FALLBACK;
  const groups = groupSetLabels(rows);
  if (groups.length > 1) return `Не записаны подходы: ${groups.map(([name, labels]) => `«${name}» — ${labels.join(', ')}`).join('; ')}. ${ACTION_MANY}`;
  const [[name, labels]] = groups;
  return labels.length === 1
    ? `Не записан подход ${labels[0]} в упражнении «${name}». ${ACTION_ONE}`
    : `Не записаны подходы ${listWithAnd(labels)} в упражнении «${name}». ${ACTION_MANY}`;
}

export function assertResultsSaved() {
  if(!dirtyEditors.size)return;
  // The first unsaved row is the one scrolled into view.
  const rows = describedRows();
  rows.forEach((row, index) => row.editor?.flag?.(index === 0));
  lastMessage = unsavedSetsMessage(rows);
  throw new Error(lastMessage);
}
// Autosaving rows register here so that finishing or pausing waits for what was just typed.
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
