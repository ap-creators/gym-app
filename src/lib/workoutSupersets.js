// Issue #168: supersets in a workout. Members of a superset are session exercises that stand next to
// each other and share `supersetGroup`. They are done in rounds: the first working set of each
// member in turn, then the rest after the round, then the second sets, and so on.
import { isWarmupSet, orderSets } from './setOrder.js';

// The workout's list as blocks: `{ exercise, index }` for an ordinary exercise, `{ group, members }`
// for a superset, where every member is `{ exercise, index }`. A member standing alone (its partner
// was removed or moved away in this workout) is an ordinary exercise.
export function groupSessionExercises(exercises = []) {
  const blocks = [];
  exercises.forEach((exercise, index) => {
    const last = blocks[blocks.length - 1];
    if (exercise.supersetGroup && last?.group === exercise.supersetGroup) last.members.push({ exercise, index });
    else blocks.push({ group: exercise.supersetGroup ?? null, members: [{ exercise, index }] });
  });
  return blocks.map((block) => block.group && block.members.length > 1 ? block : { exercise: block.members[0].exercise, index: block.members[0].index });
}

export const workingSets = (exercise) => orderSets(exercise.sets ?? []).filter((set) => !isWarmupSet(set));
export const warmupSets = (exercise) => orderSets(exercise.sets ?? []).filter(isWarmupSet);
export const supersetRoundCount = (members) => Math.max(0, ...members.map(({ exercise }) => workingSets(exercise).length));
export function supersetRestOf(members, fallback) {
  const value = members.map(({ exercise }) => exercise.supersetRestSeconds).find((seconds) => Number.isInteger(seconds));
  return value ?? fallback;
}

// The superset an exercise is a member of in this list, or null.
export function supersetOf(exercises, exerciseId) {
  return groupSessionExercises(exercises).find((block) => block.members?.some(({ exercise }) => exercise.id === exerciseId)) ?? null;
}

// Whether completing `set` of `exerciseId` closes its round: every member's set of that round is
// done. `set` counts as completed whatever the list still says about it.
export function closesSupersetRound(members, exerciseId, set) {
  const own = members.find(({ exercise }) => exercise.id === exerciseId);
  const round = own ? workingSets(own.exercise).findIndex((candidate) => candidate.id === set.id) : -1;
  if (round < 0) return false;
  return members.every(({ exercise }) => {
    const candidate = workingSets(exercise)[round];
    return !candidate || candidate.id === set.id || candidate.completed;
  });
}

// The next set to do: the first one not completed, round by round, member by member.
export function nextSupersetSet(members) {
  for (let round = 0; round < supersetRoundCount(members); round += 1) {
    for (const { exercise } of members) {
      const set = workingSets(exercise)[round];
      if (set && !set.completed) return set.id;
    }
  }
  return null;
}

// «A1», «A2»: the member's mark in its superset. The letter is the superset's place among supersets.
export const supersetMemberLabel = (supersetIndex, memberIndex) => `${String.fromCharCode(65 + (supersetIndex % 26))}${memberIndex + 1}`;

// The marks of every superset member in a workout's list: exercise id → «A1». For the screens that
// only list the exercises (the plan before the start, the report after it).
export function supersetLabels(exercises = []) {
  const labels = new Map();
  groupSessionExercises(exercises).filter((block) => block.members).forEach((block, supersetIndex) => {
    block.members.forEach(({ exercise }, memberIndex) => labels.set(exercise.id, supersetMemberLabel(supersetIndex, memberIndex)));
  });
  return labels;
}
