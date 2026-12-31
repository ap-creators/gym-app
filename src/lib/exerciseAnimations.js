// Generated technique animations. The render manifest describes immutable existing filenames.
// Resolve by permanent catalogue ID (or existing exercise UUID for older snapshots), never by sheet row.
// Uploaded exercise/variation video still takes precedence in ExerciseDetailsContent.
import { EXERCISE_ANIMATIONS, EXERCISE_ANIMATION_FORMAT, EXERCISE_ANIMATION_AVAILABLE } from './exerciseAnimationManifest.js';
import { EXERCISE_ANIMATION_BINDINGS } from './exerciseAnimationBindings.js';
import { availableVariationAxes, normalizedVariationAxes } from './exerciseVariationSelection.js';
import { axesAlwaysOf } from './catalogAxesNotAsked.js';
import { LIMB_SPLITS } from './exerciseLimbSplit.js';

export const EXERCISE_ANIMATION_DIR = 'assets/exercise-animations/';
// Version the gallery independently of the app shell so cached paths refresh on a media release.
const ANIMATION_REVISION = '1969bb152832';
const bindingByUuid = new Map(Object.entries(EXERCISE_ANIMATION_BINDINGS).map(([id, binding]) => [binding.uuid, id]));
const HEIGHT_ASSETS = new Set(['60', '61', '77']);

// Issue #239: the pair «… в одну руку» / «… на одной ноге» of a card is shown with the clips drawn for
// the card: the ones of its option of one arm or leg (`catalogAxesNotAsked.js` pins it).
const pairBinding = new Map(LIMB_SPLITS.flatMap(split => [[split.pair.id, String(split.number)], [split.pair.key, String(split.number)]]));
function bindingFor(exercise) {
  if (!exercise || exercise.owner_id) return null;
  const uuid = exercise.linkedExerciseId ?? exercise.exercise_id ?? exercise.exerciseId ?? exercise.id;
  const paired = pairBinding.get(String(uuid ?? '')) ?? pairBinding.get(exercise.canonical_key ?? exercise.canonicalKey);
  if (paired) return EXERCISE_ANIMATION_BINDINGS[paired] ?? null;
  const known = bindingByUuid.get(String(uuid ?? ""));
  const value = exercise.catalog_number ?? exercise.catalogNumber;
  const number = value == null ? known : String(value).trim();
  if (!number || (known && known !== number)) return null;
  return Object.prototype.hasOwnProperty.call(EXERCISE_ANIMATION_BINDINGS, number)
    ? EXERCISE_ANIMATION_BINDINGS[number] : null;
}

function axisFor(axes, label, assetKey) {
  // Filenames keep the historical render coordinates, while the catalog uses stable IDs.
  const current = label === "Направление стоп" ? "Положение стоп"
    : label === "Положение стоп" && HEIGHT_ASSETS.has(assetKey) ? "Высота опоры стоп"
    : label === "Работа руками" ? "Количество рук" : label;
  let index = axes.findIndex(axis => axis.label === current);
  if (index < 0 && current !== label) index = axes.findIndex(axis => axis.label === label);
  return index;
}

function optionIndex(options, chosen) {
  const exact = options.indexOf(chosen);
  if (exact >= 0) return exact;
  // The old combined squat clip renders a dumbbell (kit.py + single_leg_squat).
  // Never reuse it for the newly separated kettlebell option.
  return chosen === "гантели" ? options.indexOf("гиря или гантели") : -1;
}

// A card can use multiple originally drawn assets for distinct apparatus choices.
// They share a stable exercise ID, but each must match its exact axes before it can render.
export function exerciseAnimationFile(exercise, selection, theme) {
  const binding = bindingFor(exercise);
  if (!binding) return null;
  // These rows have one single-arm movement. The retained clip uses the
  // former medium grip coordinate, also used by the machine binding.
  if (['back-21','back-26','back-27','back-28'].includes(binding.assetKey)) {
    const axes = normalizedVariationAxes(exercise);
    // Issue #239: the pair «… в одну руку» of such a row is always done with one arm, at the medium
    // grip the clip was drawn with; its other axis stays a choice.
    if (axesAlwaysOf(exercise)['Руки и хват'] === 'одной рукой' && (exercise.variation_axes ?? []).some(axis => axis?.label === 'Руки и хват')) {
      if (axes.length !== 1 || selection?.length > 1) return null;
      exercise = { ...exercise, variation_axes: [
        { label:'Ширина хвата', options:['средний'] },
        { label:'Количество рук', options:['одна'] },
        axes[0],
      ] };
      selection = ['средний', 'одна', selection?.[0]];
    } else if (axes[0]?.label === 'Руки и хват') {
      const vertical = binding.assetKey === 'back-21';
      if (axes.length !== 2 || axes[1].label !== (vertical ? 'Хват' : 'Тренажер') || selection?.length > 2) return null;
      const variant = selection?.[0] ?? axes[0].options[0].label;
      if (!axes[0].options.some(option => option.label === variant)) return null;
      const one = variant === 'одной рукой';
      const width = one ? 'средний' : /^двумя руками · (узкий|средний|широкий)$/.exec(variant)?.[1];
      if (!width) return null;
      exercise = { ...exercise, variation_axes: [
        { label:'Ширина хвата', options:[width] },
        { label:'Количество рук', options:[one ? 'одна' : 'две'] },
        axes[1],
      ] };
      selection = [width, one ? 'одна' : 'две', selection?.[1]];
    }
  }
  for (const candidate of [binding, ...(binding.alternates ?? [])]) {
    const file = animationFileForBinding(exercise, selection, theme, candidate);
    if (file) return file;
  }
  return null;
}

function animationFileForBinding(exercise, selection, theme, binding) {
  const drawn = EXERCISE_ANIMATIONS[binding.assetKey];
  if (!drawn) return null;
  let axes = availableVariationAxes(exercise, selection);
  // The roller pec deck now offers three named pairs. Its shipped clips still
  // use the two original coordinates. Match the exact pair, including palm direction.
  if (binding.assetKey === 'chest-39' && axes.length === 1 && axes[0].label === 'Положение рук и ладоней') {
    const label = selection?.[0] ?? axes[0].options[0].label;
    if (!axes[0].options.some(option => option.label === label)) return null;
    const pair = label.split(' · ');
    if (pair.length !== 2 || (pair[0] === 'согнутые' && pair[1] === 'вниз')) return null;
    axes = drawn.map(([name, options]) => ({label:name, options:options.map(label => ({label}))}));
    selection = pair;
  }
  // A new/removed axis may change the movement; do not silently select the first old clip.
  // `fixed` names the one option of a later axis that the clip does depict: only that choice gets it.
  // `pinned` names the one drawn option the exercise still performs on a drawn axis the catalogue no longer offers
  // (its options were removed): the other options of that axis have no clip.
  // Issue #283: a one-option axis the card is shown without has no switch; the clip drawn for that
  // option stays bound to the exercise, as if the option were pinned.
  const pinned = { ...(binding.pinned ?? {}) };
  const always = axesAlwaysOf(exercise);
  // #366: an old explicit selection for the removed option must never return the retained clip.
  const retained = Object.values(always);
  if (!axes.length && selection?.length && retained.length === 1
      && (selection.length !== 1 || selection[0] !== retained[0])) return null;
  // Issue #234: when the one option a clip depicts belongs to such an axis, there is nothing to choose:
  // the clip is the card's own.
  const fixed = Object.entries(binding.fixed ?? {}).filter(([label, depicted]) => always[label] !== depicted);
  for (const [label] of drawn) {
    // The clips of the chest name the axis «Работа руками»; the catalog calls it «Количество рук».
    const current = Object.prototype.hasOwnProperty.call(always, label) ? label : label === 'Работа руками' ? 'Количество рук' : label;
    if (Object.prototype.hasOwnProperty.call(always, current) && !Object.prototype.hasOwnProperty.call(pinned, label)) pinned[label] = always[current];
  }
  if (axes.length !== drawn.length - Object.keys(pinned).length + fixed.length) return null;
  const used = new Set();
  for (const [label, depicted] of fixed) {
    const own = axes.findIndex(axis => axis.label === label);
    if (own < 0 || used.has(own)) return null;
    used.add(own);
    if ((selection?.[own] ?? axes[own].options[0].label) !== depicted) return null;
  }
  const indexes = [];
  for (const [label, options] of drawn) {
    if (Object.prototype.hasOwnProperty.call(pinned, label)) {
      const index = options.indexOf(pinned[label]);
      if (index < 0 || axisFor(axes, label, binding.assetKey) >= 0) return null;
      indexes.push(index);
      continue;
    }
    const own = axisFor(axes, label, binding.assetKey);
    if (own < 0 || used.has(own)) return null;
    used.add(own);
    const chosen = selection?.[own] ?? axes[own].options[0].label;
    if (!axes[own].options.some(option => option.label === chosen)) return null;
    const index = optionIndex(options, chosen);
    if (index < 0) return null;
    indexes.push(index);
  }
  const stem=[binding.assetKey,...indexes].join('-');
  if(!EXERCISE_ANIMATION_AVAILABLE.has(stem))return null;
  return [stem, theme === 'dark' ? 'dark' : 'light'].join('-') + '.' + EXERCISE_ANIMATION_FORMAT;
}

export function exerciseAnimationUrl(exercise, selection, theme, base = import.meta.env?.BASE_URL || '/') {
  const file = exerciseAnimationFile(exercise, selection, theme);
  return file ? base + EXERCISE_ANIMATION_DIR + file + '?v=' + ANIMATION_REVISION : null;
}
