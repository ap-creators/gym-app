// Issue #168: supersets in a program workout. A superset is two or more exercises that stand next
// to each other in the workout's list and share `supersetGroup`. They are done in rounds: one set of
// each in turn, then the rest. So every member has the same number of sets (= rounds), each with its
// own reps, and the group has one `supersetRestSeconds`. These helpers are pure: the editor, the
// program screen and the save payload all read the list through them.
import { formatRussianCount } from './formatRussianCount.js';

export const DEFAULT_SUPERSET_ROUNDS = 3;
export const DEFAULT_SUPERSET_REST_SECONDS = 90;
export const MAX_SUPERSET_ROUNDS = 20;
export const MAX_SUPERSET_REST_SECONDS = 3600;
export const SUPERSET_REST_PRESETS = [0, 30, 60, 90, 120, 180];

const newId = () => globalThis.crypto.randomUUID();
const newSet = (reps = '') => ({ id: newId(), reps });

// The list as it is shown: ordinary exercises one by one, the members of a superset as one block.
export function groupWorkoutExercises(exercises = []) {
  const blocks = [];
  for (const exercise of exercises) {
    const last = blocks[blocks.length - 1];
    if (exercise.supersetGroup && last?.supersetGroup === exercise.supersetGroup) last.members.push(exercise);
    else if (exercise.supersetGroup) blocks.push({ supersetGroup: exercise.supersetGroup, members: [exercise] });
    else blocks.push({ supersetGroup: null, exercise });
  }
  return blocks;
}

export const supersetMembers = (exercises, group) => exercises.filter((exercise) => exercise.supersetGroup === group);
export const supersetRounds = (members) => Math.max(1, ...members.map((member) => member.sets?.length ?? 0));
export function supersetRestSeconds(members) {
  const value = Number(members[0]?.supersetRestSeconds);
  return Number.isInteger(value) && value >= 0 && value <= MAX_SUPERSET_REST_SECONDS ? value : DEFAULT_SUPERSET_REST_SECONDS;
}

// «1 мин 30 с», «45 с», «2 мин», «Без отдыха».
export function formatSupersetRest(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  if (!value) return 'Без отдыха';
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  return [minutes ? `${minutes} мин` : '', rest ? `${rest} с` : ''].filter(Boolean).join(' ');
}

// A time typed by hand: «1:45», «1.45», «105» (seconds). Null when it is not a time up to an hour.
export function parseSupersetRest(text) {
  const raw = String(text ?? '').trim();
  let seconds = null;
  const clock = raw.match(/^(\d{1,2})[:.,](\d{1,2})$/);
  if (clock && Number(clock[2]) < 60) seconds = Number(clock[1]) * 60 + Number(clock[2]);
  else if (/^\d{1,4}$/.test(raw)) seconds = Number(raw);
  return seconds !== null && seconds <= MAX_SUPERSET_REST_SECONDS ? seconds : null;
}
export function formatSupersetClock(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

export const formatRounds = (count) => formatRussianCount(count, ['круг', 'круга', 'кругов']);
// «3 круга · отдых 1 мин 30 с» for the folded card and the program screen.
export function supersetSummary(members) {
  const rest = supersetRestSeconds(members);
  return `${formatRounds(supersetRounds(members))} · ${rest ? `отдых ${formatSupersetRest(rest)}` : 'без отдыха'}`;
}

// The same number of sets for a member: new rounds repeat its last reps, extra ones are dropped.
function withRounds(exercise, rounds) {
  const sets = (exercise.sets ?? []).slice(0, rounds);
  const lastReps = sets[sets.length - 1]?.reps ?? '';
  while (sets.length < rounds) sets.push(newSet(lastReps));
  return { ...exercise, sets };
}

const mapGroup = (exercises, group, change) => exercises.map((exercise) => exercise.supersetGroup === group ? change(exercise) : exercise);

// New members of a new superset, made from library exercises in the order they were picked.
export function createSupersetMembers(sources, { group = newId(), rounds = DEFAULT_SUPERSET_ROUNDS, restSeconds = DEFAULT_SUPERSET_REST_SECONDS } = {}) {
  return sources.map((source) => withRounds({ ...source, uid: newId(), linkedExerciseId: source.linkedExerciseId ?? source.id, sets: [], supersetGroup: group, supersetRestSeconds: restSeconds }, rounds));
}

export function setSupersetRounds(exercises, group, rounds) {
  const count = Math.min(MAX_SUPERSET_ROUNDS, Math.max(1, Math.round(Number(rounds) || 1)));
  return mapGroup(exercises, group, (exercise) => withRounds(exercise, count));
}

export function setSupersetRest(exercises, group, seconds) {
  return mapGroup(exercises, group, (exercise) => ({ ...exercise, supersetRestSeconds: seconds }));
}

// Moves a member one place up (-1) or down (+1) inside its superset.
export function moveSupersetMember(exercises, key, direction, keyOf) {
  const index = exercises.findIndex((exercise) => keyOf(exercise) === key);
  const target = index + direction;
  if (index < 0 || !exercises[target] || exercises[target].supersetGroup !== exercises[index].supersetGroup) return exercises;
  const next = [...exercises];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

const ungroup = ({ supersetGroup, supersetRestSeconds: rest, ...exercise }) => exercise;
// A superset needs two exercises: a group left with one becomes that ordinary exercise.
export function dissolveSmallSupersets(exercises) {
  const sizes = new Map();
  for (const exercise of exercises) if (exercise.supersetGroup) sizes.set(exercise.supersetGroup, (sizes.get(exercise.supersetGroup) ?? 0) + 1);
  return exercises.map((exercise) => exercise.supersetGroup && sizes.get(exercise.supersetGroup) < 2 ? ungroup(exercise) : exercise);
}

export function removeSupersetMember(exercises, key, keyOf) {
  return dissolveSmallSupersets(exercises.filter((exercise) => keyOf(exercise) !== key));
}

export const removeSuperset = (exercises, group) => exercises.filter((exercise) => exercise.supersetGroup !== group);

// The members of a superset after its picker closes: kept ones stay in their order with their reps
// and settings, new ones follow in the order they were picked, with the superset's rounds and rest.
export function replaceSupersetMembers(exercises, group, sources) {
  const current = supersetMembers(exercises, group);
  const first = exercises.findIndex((exercise) => exercise.supersetGroup === group);
  const idOf = (exercise) => exercise.linkedExerciseId ?? exercise.id;
  const picked = new Set(sources.map(idOf));
  const kept = current.filter((member) => picked.has(idOf(member)) || !member.linkedExerciseId);
  const known = new Set(kept.map(idOf));
  const added = createSupersetMembers(sources.filter((source) => !known.has(idOf(source))), { group, rounds: supersetRounds(current), restSeconds: supersetRestSeconds(current) });
  const rest = exercises.filter((exercise) => exercise.supersetGroup !== group);
  const at = first < 0 ? rest.length : exercises.slice(0, first).filter((exercise) => exercise.supersetGroup !== group).length;
  return dissolveSmallSupersets([...rest.slice(0, at), ...kept, ...added, ...rest.slice(at)]);
}

// What is saved: members of one superset stand together and have the same number of sets; a group of
// one is an ordinary exercise. The editor keeps this already; a restored draft may not.
export function normalizeSupersetsForSave(exercises = []) {
  const order = [];
  const byGroup = new Map();
  for (const exercise of dissolveSmallSupersets(exercises)) {
    if (!exercise.supersetGroup) { order.push([exercise]); continue; }
    if (!byGroup.has(exercise.supersetGroup)) { byGroup.set(exercise.supersetGroup, []); order.push(byGroup.get(exercise.supersetGroup)); }
    byGroup.get(exercise.supersetGroup).push(exercise);
  }
  return order.flatMap((block) => {
    if (!block[0].supersetGroup) return block;
    const rounds = supersetRounds(block);
    const rest = supersetRestSeconds(block);
    return block.map((member) => ({ ...withRounds(member, rounds), supersetRestSeconds: rest }));
  });
}
