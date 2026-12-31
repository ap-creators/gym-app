// Existing string options and authored option objects share the same contract:
// {label, description?, video_url?, video_path?}, without new exercise IDs.
import { axisRulesOf } from './catalogAxesNotAsked.js';
import { mixedGripRequirements } from './exerciseImplements.js';

function toOption(raw) {
  if (typeof raw === 'string') return { label:raw.trim() };
  if (!raw || typeof raw !== 'object') return { label:'' };
  return { ...raw, label:String(raw.label ?? raw.value ?? raw.name ?? '').trim() };
}

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
// Issue #283 (`catalogAxesNotAsked.js`): a card of the shared base is shown without an axis of one
// option; an axis under a wrong name gets `title`s to show (its labels stay the sheet's: the clips and
// the recorded settings are matched by them); and an axis can open with the option the name says.
export function normalizedVariationAxes(exercise) {
  const rule = axisRulesOf(exercise);
  return (Array.isArray(exercise?.variation_axes) ? exercise.variation_axes : [])
    .filter(axis => axis && typeof axis.label === 'string' && Array.isArray(axis.options))
    .filter(axis => !has(rule.always, axis.label))
    .map(axis => {
      const names = has(rule.shownAs, axis.label) ? rule.shownAs[axis.label] : null;
      let options = axis.options.map(toOption).filter(o => o.label);
      if (axis.label === 'Хват') {
        const requires = mixedGripRequirements(exercise);
        if (requires) options = options.map(o => o.label === 'Разнохват' ? { ...o, requires } : o);
      }
      // Issue #239: an option that is an exercise of its own now (one arm) is no choice of this card.
      if (has(rule.without, axis.label)) options = options.filter(o => !rule.without[axis.label].includes(o.label));
      if (names) options = options.map(o => has(names.options, o.label) ? { ...o, title:names.options[o.label] } : o);
      const first = has(rule.first, axis.label) ? options.find(o => o.label === rule.first[axis.label]) : null;
      if (first) options = [first, ...options.filter(o => o !== first)];
      return names ? { label:axis.label, title:names.title, options } : { label:axis.label, options };
    })
    .filter(axis => axis.options.length > 0);
}
// The options of the one-option axes the card is shown without: the way the exercise is always done.
function alwaysOptions(exercise) {
  const rule = axisRulesOf(exercise);
  return (Array.isArray(exercise?.variation_axes) ? exercise.variation_axes : []).flatMap(axis => {
    if (!axis || !has(rule.always, axis.label) || !Array.isArray(axis.options)) return [];
    const option = axis.options.map(toOption).find(o => o.label === rule.always[axis.label]);
    return option ? [option] : [];
  });
}
const alwaysOption = exercise => alwaysOptions(exercise)[0] ?? null;

// #366: an option may depend on another axis by its catalog label, even a later axis.
// In settings a person can leave the implement blank until it is chosen.
export function variationAllowed(requires, valueOf) {
  return !requires || Object.entries(requires).every(([label, allowed]) => {
    const value = valueOf(label);
    return !value || (Array.isArray(allowed) && allowed.includes(value));
  });
}

export function availableVariationAxes(exercise, selection) {
  const axes = normalizedVariationAxes(exercise);
  const valueOf = label => {
    const index = axes.findIndex(axis => axis.label === label);
    const options = axes[index]?.options;
    return options?.find(option => option.label === selection?.[index])?.label ?? options?.[0]?.label;
  };
  return axes.map(axis => {
    if (!axis.options.some(option => option.requires)) return axis;
    return { ...axis, options:axis.options.filter(option => variationAllowed(option.requires, valueOf)) };
  }).filter(axis => axis.options.length);
}

// Keep the equipment type from the source sheet; show a further tag when the
// selected resistance or apparatus variation specifies a different implement.
export function exerciseEquipmentTags(exercise, selection) {
  const main = String(exercise?.equipment_tag || exercise?.equipment || '').trim();
  const axes = availableVariationAxes(exercise, selection);
  const tags = main ? [main] : [];
  const add = option => {
    const specific = String(option?.equipment_tag || '').trim();
    if (specific && !tags.some(tag => tag.toLocaleLowerCase('ru') === specific.toLocaleLowerCase('ru'))) {
      tags.push(specific);
    }
  };
  // Issue #234: an axis without a switch still names what the card is always done with (a belt, a band).
  alwaysOptions(exercise).forEach(add);
  axes.forEach((axis, i) => add(axis.options.find(option => option.label === selection?.[i]) || axis.options[0]));
  return tags;
}

export function defaultVariationSelection(exercise) {
  return availableVariationAxes(exercise).map(axis => axis.options[0].label);
}

export function variationPresentation(exercise, selection) {
  const axes = availableVariationAxes(exercise, selection);
  const chosen = axes.map((axis, i) => axis.options.find(o => o.label === selection?.[i]) || axis.options[0]);
  const changed = chosen.some((option, i) => option !== axes[i].options[0]);
  const override = chosen.filter(option => option.resolvedVideoUrl || option.video_url).at(-1);
  const video = override ? (override.resolvedVideoUrl || override.video_url)
    : changed ? null : (exercise?.resolvedVideoUrl || exercise?.video_url || null);
  const notes = chosen.map(option => String(option.description || '').trim()).filter(Boolean);
  const techniqueChanges = chosen.flatMap((option, index) => {
    const text = String(option.technique_change || '').trim();
    return text ? [{ axis: axes[index].label, option: option.label, text }] : [];
  });
  return {
    axes,
    selection:chosen.map(o => o.label),
    summary:axes.map((axis, i) => (axis.title ?? axis.label) + ' — ' + (chosen[i].title ?? chosen[i].label)).join('; '),
    notes:[...new Set(notes)].join('\n\n'),
    techniqueChanges,
    hasVariation:axes.length > 0,
    isAlternate:changed,
    video,
    missingVideo:Boolean(changed && !video),
  };
}

// A private video can be signed at either catalog load or session-detail load.
// Unmodified strings are left as strings for the old imported sheet.
export async function signVariationMedia(axes, signVideoPath) {
  if (!Array.isArray(axes)) return axes;
  return Promise.all(axes.map(async axis => {
    if (!Array.isArray(axis?.options)) return axis;
    const options = await Promise.all(axis.options.map(async option => {
      if (!option || typeof option !== 'object' || !option.video_path) return option;
      const resolvedVideoUrl = await signVideoPath(option.video_path);
      return { ...option, resolvedVideoUrl };
    }));
    return { ...axis, options };
  }));
}


// Rebuilt sheets provide a complete technique in K for exercises without
// variations and an independent complete technique for every option.
// Legs/chest/shoulders/back use L:S for complete option techniques and T:AA for labels;
// arms use L:U and V:AE.
const REBUILT_TECHNIQUE_SHEETS = new Set([
  'Упражнения (Ноги) список',
  'Упражнения (Грудь) список',
  'Упражнения (Руки) список',
  'Упражнения (Плечи) список',
  'Упражнения (Спина) список',
]);

export function isRebuiltTechniqueExercise(exercise) {
  return REBUILT_TECHNIQUE_SHEETS.has(exercise?.source_sheet);
}

export function exerciseTechniqueText(exercise, variation, activeAxisIndex = 0) {
  if (isRebuiltTechniqueExercise(exercise)) {
    // Before any switch is tapped (`null`), a card shown without a one-option axis opens with the
    // technique of that option: its text stays on the screen though its switch does not (#283).
    if (activeAxisIndex == null) {
      const always = alwaysOption(exercise);
      if (always?.technique_full) return String(always.technique_full).trim();
      // #366: an exercise opened on a saved implement starts with that implement's own text.
      // The grip instructions for a barbell alone would misdescribe a kettlebell or dumbbells.
      const load = mixedGripRequirements(exercise) ? variation?.axes?.findIndex(axis => axis.label === 'Отягощение') : -1;
      activeAxisIndex = load >= 0 && variation.selection[load] !== variation.axes[load].options[0].label ? load : 0;
    }
    const axis = variation?.axes?.[activeAxisIndex] ?? variation?.axes?.[0];
    const selectedLabel = variation?.selection?.[activeAxisIndex] ?? axis?.options?.[0]?.label;
    const option = axis?.options?.find(item => item.label === selectedLabel);
    // The original stance texts describe a free-hanging load. In the lever machine keep its
    // setup and add only the authored stance cue, including when opening a saved workout.
    if (exercise.canonical_key === 'rebuild_legs_12' && axis?.label === 'Постановка ног'
        && variation.selection[1] === 'тренажёр') {
      const machine = variation.axes[1]?.options.find(item => item.label === 'тренажёр');
      if (machine?.technique_full) {
        const [setup, ...steps] = machine.technique_full.trim().split('\n');
        return [[setup, option?.technique_change].filter(Boolean).join(' '), ...steps].join('\n');
      }
    }
    // Each sheet variation holds its own complete text, not a delta to K.
    // Multiple variation axes are independent: show the full technique for
    // the most recently interacted-with axis, never concatenate instructions.
    const text = option?.technique_full || exercise.technique || exercise.description;
    return String(text || 'Техника выполнения пока не добавлена.').trim();
  }
  const base = exercise.short_description || exercise.description || exercise.technique
    || exercise.notes || 'Техника выполнения пока не добавлена.';
  return [
    variation?.summary ? 'Вариация: ' + variation.summary + '.' : '',
    variation?.notes,
    base,
  ].filter(Boolean).join('\n\n');
}
