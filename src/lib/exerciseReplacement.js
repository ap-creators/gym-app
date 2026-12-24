// What to offer instead of an exercise (#202, #281). A replacement trains the same main muscle, and the
// closest ones stand first, in the order the owner chose: the same movement (a leg press for a leg press,
// not a chest press), then what the person has already done (so the equipment for it is there), then the
// classic exercises (#275), then the ones that share more of the other muscles. Nothing is hidden for
// lack of equipment: the app keeps no list of what a gym has.
import { exerciseMuscleTags, isClassicExercise, normalizeExerciseMuscleGroup } from './exerciseLibrary.js';
import { exerciseKeysServedBy } from './exercisePredecessors.js';

const lower = value => String(value ?? '').trim().toLocaleLowerCase('ru').replace(/ё/g, 'е');

// One name for one muscle: an own exercise says «Грудь», «Икры» or «Квадрицепсы» where the base says
// «Грудные», «Икроножные» and «ППБ».
const MUSCLE_SYNONYMS = [
  [/^груд/, 'грудные'], [/^икр|^голень$/, 'икроножные'], [/^трапец/, 'трапеция'], [/^квадрицеп/, 'ппб'],
  [/^бицепс бедр/, 'зпп'], [/^поясниц/, 'разгибатели спины'], [/^ягод/, 'ягодицы'],
];
function muscleKey(name) {
  const key = lower(name);
  return MUSCLE_SYNONYMS.find(([pattern]) => pattern.test(key))?.[1] ?? key;
}
// The movement in the words of the rebuilt base («Тип движения» of its sheets). An old or own exercise has
// no such record and tells the movement by its name.
const MOVEMENT_BY_NAME = [
  [/выпрыг|прыж/, 'Прыжок'], [/гиперэкстенз/, 'Гиперэкстензия'], [/присед/, 'Присед'], [/выпад|зашагив/, 'Выпад'],
  [/тяг|шраг|пуловер|рывок/, 'Тяга'], [/жим/, 'Жим'], [/разгибан|ягодичн.*мост|французск/, 'Разгибание'], [/сгибан/, 'Сгибание'],
  [/сведен/, 'Сведение'], [/отведен|разведен/, 'Отведение'], [/подъем/, 'Подъём'], [/мах/, 'Мах'], [/удержан|планк/, 'Удержание'],
];
function movementOf(exercise) {
  const recorded = String(exercise?.movement_filter_type ?? exercise?.movementType ?? '').trim();
  if (recorded && recorded !== 'Силовое' && recorded !== 'Пользовательское') return recorded;
  const name = lower(exercise?.name);
  return MOVEMENT_BY_NAME.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

// A whole body part instead of a muscle: all an old or own exercise may know about itself.
const BODY_PARTS = ['ноги', 'спина', 'плечи', 'руки'];
const bodyPart = exercise => lower(normalizeExerciseMuscleGroup(exercise?.muscle_group ?? exercise?.muscleGroup));

// The session keeps a short record of an exercise (`muscleGroup`, `movementType`); the base row of the same
// exercise, when the list has it, says more: the ordered muscle tags and the exact movement.
export function replacementProfile(target, exercises = []) {
  const id = target?.linkedExerciseId ?? target?.exerciseId ?? target?.id ?? null;
  const row = (exercises || []).find(exercise => id != null && exercise.id === id);
  if (row) return row;
  return {
    id,
    name: target?.name,
    muscle_group: target?.muscle_group ?? target?.muscleGroup,
    muscle_tags: target?.muscle_tags,
    movement_filter_type: target?.movement_filter_type ?? target?.movementType,
    equipment: target?.equipment,
  };
}

// How close the candidate's muscles are to the target's: 3 — the same main muscle (for a target that knows
// only its body part, the same body part), 2 — the candidate knows only its body part and it is the
// target's, 1 — the target's main muscle works as a secondary one, 0 — another muscle.
function muscleMatch(target, candidate) {
  const wanted = exerciseMuscleTags(target).map(muscleKey);
  const offered = exerciseMuscleTags(candidate).map(muscleKey);
  if (!wanted.length || !offered.length) return 0;
  if (BODY_PARTS.includes(wanted[0])) {
    return bodyPart(candidate) === wanted[0] || lower(normalizeExerciseMuscleGroup(offered[0])) === wanted[0] ? 3 : 0;
  }
  if (offered[0] === wanted[0]) return 3;
  if (BODY_PARTS.includes(offered[0]) && offered[0] === bodyPart(target)) return 2;
  if (offered.slice(1).includes(wanted[0])) return 1;
  return 0;
}

/**
 * The exercises of `exercises` that can stand in for `target`, the closest first.
 * Only the best muscle match present is offered: exercises of the same main muscle, and only when the
 * list has none of them, the looser matches.
 * `performedIds`: the exercises the person has recorded a set of. A card of the base before the rebuild
 * counts for the card that took its place (exercisePredecessors.js).
 */
export function replacementSuggestions(target, exercises = [], { performedIds = [] } = {}) {
  const performed = new Set([...(performedIds || [])].flatMap(id => exerciseKeysServedBy(id)));
  const profile = replacementProfile(target, exercises);
  const movement = movementOf(profile);
  const others = exerciseMuscleTags(profile).slice(1).map(muscleKey);
  const scored = (exercises || [])
    .filter(candidate => candidate && candidate.id !== profile.id)
    .map(candidate => ({
      candidate,
      muscle: muscleMatch(profile, candidate),
      sameMovement: movement !== null && movementOf(candidate) === movement,
      performed: performed.has(String(candidate.id)),
      classic: isClassicExercise(candidate),
      shared: exerciseMuscleTags(candidate).slice(1).filter(name => others.includes(muscleKey(name))).length,
    }))
    .filter(item => item.muscle > 0);
  const best = Math.max(0, ...scored.map(item => item.muscle));
  return scored.filter(item => item.muscle === best)
    .sort((a, b) => Number(b.sameMovement) - Number(a.sameMovement)
      || Number(b.performed) - Number(a.performed)
      || Number(b.classic) - Number(a.classic)
      || b.shared - a.shared
      || a.candidate.name.localeCompare(b.candidate.name, 'ru'))
    .map(item => item.candidate);
}
