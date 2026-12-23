// Issue #290: what a workout remembers of how an exercise was done before.
// A workout of a program opens an exercise on the machine and with the settings («как выполняю»:
// grip, stance, bench angle) of the earlier workouts of that program. A one-off workout remembers the
// machine only: its settings start empty every time.
//
// The settings of a card live in `workout_session_exercises.configuration`. A program's card starts as
// a copy of what the program planned («Как выполнять»), so a card says something about the user only
// when it differs from its plan: then it was chosen in the workout, and names every field.
import { MACHINE_CHOICE_KEY } from './exerciseConfiguration.js';

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The settings of a card or of a plan without the machine; null when it holds none. */
export function ownSettings(configuration) {
  if (!isRecord(configuration)) return null;
  const { [MACHINE_CHOICE_KEY]: _machine, ...settings } = configuration;
  return Object.keys(settings).length ? settings : null;
}

/** The same fields with the same values. A field set to «Не выбрано» (null) is still a field. */
export function sameSettings(a, b) {
  const first = a ?? {};
  const second = b ?? {};
  const keys = Object.keys(first);
  return keys.length === Object.keys(second).length && keys.every((key) => key in second && sameValue(first[key], second[key]));
}

/** Whether the settings of a card were chosen in its workout: they are not the copy of its plan. */
export function chosenInWorkout(configuration, plan) {
  const settings = ownSettings(configuration);
  return Boolean(settings) && !sameSettings(settings, ownSettings(plan));
}

/** The machine of the newest card that names one (null: «Без тренажёра»); undefined when none does. */
export function rememberedMachine(cards) {
  for (let index = cards.length - 1; index >= 0; index -= 1) {
    const { configuration } = cards[index];
    if (isRecord(configuration) && MACHINE_CHOICE_KEY in configuration) return configuration[MACHINE_CHOICE_KEY] ?? null;
  }
  return undefined;
}

/**
 * What the earlier workouts of a program tell about an exercise. `cards`: `{ configuration, plan }`,
 * oldest first. A card left as planned is passed over. Resolves to null or
 * `{ values, plannedThen }`: each field as it was chosen last, and what the program planned for that
 * field in the workout it was chosen in.
 */
export function rememberedSettings(cards) {
  const values = {};
  const plannedThen = {};
  let found = false;
  for (const { configuration, plan } of cards) {
    if (!chosenInWorkout(configuration, plan)) continue;
    const planned = ownSettings(plan) ?? {};
    for (const [key, value] of Object.entries(ownSettings(configuration))) {
      values[key] = value;
      if (key in planned) plannedThen[key] = planned[key];
      else delete plannedThen[key];
    }
    found = true;
  }
  return found ? { values, plannedThen } : null;
}

/**
 * What a workout remembers of an exercise. `cards`: its cards in the earlier workouts, oldest first
 * (`getPreviousWorkout`). The machine is that of the last workout with the exercise, whatever the
 * workout was. The settings are remembered only by a workout of a program, and only from the
 * workouts of that program: the same workout of it («День А») has the last word, the other ones
 * serve until that workout has been done. Resolves to `{ equipmentInstanceId, settings }`:
 * undefined when no card names a machine, null when no settings are remembered.
 */
export function rememberedExecution(cards, { standalone }) {
  const list = cards ?? [];
  const ofProgram = [...list.filter((card) => card.sameProgram && !card.sameWorkout), ...list.filter((card) => card.sameWorkout)];
  return { equipmentInstanceId: rememberedMachine(list), settings: standalone ? null : rememberedSettings(ofProgram) };
}

/**
 * The settings an exercise card opens with.
 * `card`: the configuration of the card itself; `plan`: what the program planned for it (null: nothing,
 * undefined: not known yet); `remembered`: `rememberedSettings` of the earlier workouts, null in a
 * one-off workout.
 * - Chosen in this workout: the card decides.
 * - Left as planned: every field is as it was chosen last time. A planned field follows the program
 *   only until it is changed in a workout, and again once the program plans something else for it.
 */
export function startingSettings({ card, plan, remembered }) {
  const own = ownSettings(card);
  const last = remembered?.values ?? {};
  if (!own) return { ...last };
  if (plan === undefined || chosenInWorkout(card, plan)) return { ...last, ...own };
  const settings = { ...last };
  for (const [key, value] of Object.entries(own)) {
    const keptSincePlanned = key in last && key in remembered.plannedThen && sameValue(remembered.plannedThen[key], value);
    if (!keptSincePlanned) settings[key] = value;
  }
  return settings;
}
