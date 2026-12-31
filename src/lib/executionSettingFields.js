// Issue #149: which conditions an exercise shows, in two separate lists. `machine`: the characteristics
// of the machine it is done on (seat, back, foot support, handle and where it hangs), set in the
// machine's form. `exercise`: how the exercise itself is done (grip, stance, bench), set under
// «Настройки выполнения» whether or not there is a machine. A machine's characteristics depend on what
// the machine is for, not on how it is loaded: the same «блочный со стеком» serves a leg extension and a
// chest press. So the lists belong to the exercise, by its catalog `canonical_key`. They were agreed
// with the owner on 2026-11-29; the handle is for cables, where it is changed.
import {machineCharacteristics,variationField} from './exerciseConfiguration.js';
import {normalizedVariationAxes,variationAllowed} from './exerciseVariationSelection.js';
import {rebuiltExerciseMachines,cableStationExercises} from './rebuiltExerciseMachines.js';
import {droppedSettingsOf} from './retiredSettingExclusions.js';
import {AXES_NOT_ASKED,axisRulesOf} from './catalogAxesNotAsked.js';

const SEAT='seat_setting',BACK='back_setting',FOOT='foot_support_setting';
// A grip is its width and its kind. Issue #187: the handle said the same a second time, so no card
// asks for it; `handle_setting` and `handle_position_setting` stay in the list of fields only for the
// sets recorded with them.
const GRIP=['grip_width_setting','grip_type_setting'];
const WIDTH='stance_width_setting',TOES='toes_direction_setting',PITCH='toes_pitch_setting',PLATFORM='platform_height_setting',HEELS='heels_setting',BENCH='bench_angle_setting';

export const machineSettingFields = {
  // Legs
  seated_leg_extension:[SEAT,BACK,FOOT,TOES,PITCH],
  seated_leg_curl:[SEAT,BACK,FOOT,TOES,PITCH],
  prone_leg_curl:[FOOT,TOES,PITCH],
  horizontal_leg_press:[BACK,WIDTH,TOES,PLATFORM],
  sled_leg_press_45:[BACK,WIDTH,TOES,PLATFORM],
  hack_machine_squat:[BACK,WIDTH,TOES,PLATFORM],
  smith_squat:[WIDTH,TOES,HEELS],
  seated_hip_adduction:[SEAT,BACK,FOOT],
  seated_hip_abduction:[SEAT,BACK,FOOT],
  seated_machine_calf_raise:[FOOT],
  standing_machine_calf_raise:[FOOT],
  machine_hip_thrust:[BACK,WIDTH,TOES],
  // Presses and flyes
  seated_machine_chest_press:[SEAT,BACK,...GRIP],
  incline_machine_chest_press:[SEAT,BACK,...GRIP],
  seated_machine_overhead_press:[SEAT,BACK,...GRIP],
  pec_deck_fly:[SEAT,...GRIP],
  reverse_pec_deck:[SEAT,...GRIP],
  machine_lateral_raise:[SEAT,...GRIP],
  // Rows and pulls
  lever_machine_row:[SEAT,FOOT,...GRIP],
  chest_supported_t_bar_row:[SEAT,FOOT,...GRIP],
  lat_pulldown:[SEAT,FOOT,...GRIP],
  seated_cable_row:[SEAT,FOOT,...GRIP],
  // Issue #180: a row for the back does not ask how the feet stand.
  unsupported_t_bar_row:[...GRIP],
  assisted_pull_up:[...GRIP],
  // Cables for arms, chest and abs. Issue #285: done at a crossover, so without a machine
  // (`cableStationExercises`): only how the handle is held is asked, with or without the old links.
  low_cable_curl:[...GRIP],
  rope_pushdown:[...GRIP],
  straight_bar_pushdown:[...GRIP],
  single_arm_pushdown:[...GRIP],
  standing_cable_fly:[...GRIP],
  kneeling_cable_crunch:[...GRIP],
  // The rest
  machine_preacher_curl:[SEAT,...GRIP],
  machine_crunch:[SEAT,BACK],
  back_extension:[FOOT,TOES],
};

// Without a machine the list follows the muscle group: how the feet stand for the lower body, how
// the bar is held for the upper, and the bench where exercises are done on one.
const WITHOUT_MACHINE = {
  'Ноги':[WIDTH,TOES,HEELS],
  'Ягодицы':[WIDTH,TOES],
  'Икры':[TOES],
  'Грудь':[...GRIP,BENCH],
  'Плечи':[...GRIP,BENCH],
  'Бицепс':[...GRIP,BENCH],
  'Трицепс':[...GRIP,BENCH],
  'Руки':[...GRIP,BENCH],
  'Всё тело':[...GRIP,WIDTH,TOES],
};
const LOWER_BODY=new Set(['Ноги','Икры','Ягодицы']);
// Issue #283: a dumbbell is held one in each hand, so there is no width of the grip to choose: only its
// kind. What the exercise is done with is its `equipment` («Гантели»); a record without one (a workout
// row that lost its exercise) is told by its name.
export const doneWithDumbbells=({equipment=null,name=null}={})=>/гантел/i.test(String(equipment??'').trim()||String(name??''));
// A leg curl moves the weight with the legs, a dumbbell between the feet or the roller of a machine:
// the hands choose nothing, so there is no grip at all. Told by the name the exercise begins with.
export const isLegCurl=({name=null}={})=>/^\s*сгибани\S*\s+ног/i.test(String(name??''));
const split=fields=>({machine:fields.filter(field=>machineCharacteristics.includes(field)),exercise:fields.filter(field=>!machineCharacteristics.includes(field))});

// `onMachine`: the catalog ties the exercise to machine types. A machine exercise added to the catalog
// later gets every condition of its half of the body until it is given its own list above.
// Resolves to `{ machine, exercise }`: the fields of the machine's form and the fields of the exercise.
// Preserve the common historical configuration keys where the label is equivalent;
// every other axis has its own stable, descriptive key (not its position in the sheet).
const LEGACY_VARIATION_FIELD = {
  'Хват':'grip_type_setting','Ширина хвата':'grip_width_setting',
  'Угол скамьи':'bench_angle_setting','Пятки':'heels_setting','Постановка ног':'stance_width_setting',
};
export function catalogVariationFields(variationAxes, card={}) {
  return normalizedVariationAxes({...card,variation_axes:variationAxes}).map(axis=>{
    const restricted=axis.options.filter(option=>option.requires);
    return {
      field:LEGACY_VARIATION_FIELD[axis.label] ?? variationField(axis.label),
      label:axis.label, options:axis.options.map(option=>option.label),
      ...(restricted.length ? {requires:Object.fromEntries(restricted.map(option=>[option.label,option.requires]))} : {}),
    };
  });
}
// #366: «Снаряд» in the editor and «Отягощение» in the stored settings refer to the same axis.
export function availableSettingFields(definitions, value) {
  const valueOf=label=>value?.[definitions.find(d=>(d.sourceLabel??d.label)===label)?.field];
  return definitions.map(d=>!d.requires ? d : {
    ...d, options:d.options.filter(label=>variationAllowed(d.requires[label],valueOf)),
  });
}
// Only clear incompatible choices on the editable copy. A previous workout keeps its exact settings.
export function compatibleSettings(value, definitions) {
  if(!definitions?.some(d=>d.requires))return value;
  const next={...value};
  for(const {field,options,requires} of availableSettingFields(definitions,value)){
    if(requires && value?.[field] && !options.includes(value[field]))next[field]=null;
  }
  return next;
}
// Issue #283: six cards of the rebuilt base are shown without an axis of the sheet that is no choice of
// the person (`catalogAxesNotAsked.js`): it is not asked in «Настройки выполнения» either.
export {AXES_NOT_ASKED};
export function catalogVariationAxesOf(exercise) {
  // A rebuilt card with zero axes explicitly has no execution variations. A legacy/retired
  // card with no catalog data keeps its legacy controls, rather than inventing a catalog entry.
  const axes=exercise?.variationAxes ?? exercise?.variation_axes;
  const key=exercise?.canonicalKey ?? exercise?.canonical_key;
  return Array.isArray(axes) && (axes.length>0 || /^rebuild_/.test(key ?? '') || exercise?.owner_id)
    ? axes : undefined;
}
export function settingFieldsFor({canonicalKey=null,muscleGroup=null,onMachine=false,variationAxes,equipment=null,name=null,exerciseId=null}={}) {
  const dropped=isLegCurl({name}) ? GRIP : doneWithDumbbells({equipment,name}) ? ['grip_width_setting'] : [];
  const held=fields=>fields.filter(field=>!dropped.includes(field));
  const withoutMachine=()=>split(held(WITHOUT_MACHINE[muscleGroup]??(muscleGroup?[...GRIP]:WITHOUT_MACHINE['Всё тело'])));
  // Issue #233: a rebuilt card has its machine's characteristics listed; how it is done comes from its axes.
  const rebuilt=rebuiltExerciseMachines[canonicalKey];
  // Issue #285: a card at a crossover keeps its own list of settings, though it has no machine.
  const station=cableStationExercises.has(canonicalKey)&&machineSettingFields[canonicalKey];
  const fallback=onMachine&&rebuilt ? {machine:rebuilt.fields,exercise:withoutMachine().exercise} : station ? split(held(station)) : onMachine
    ? split(held(machineSettingFields[canonicalKey]??(LOWER_BODY.has(muscleGroup)?[SEAT,BACK,FOOT,WIDTH,TOES]:[SEAT,BACK,...GRIP])))
    : withoutMachine();
  if(!Array.isArray(variationAxes)){
    // Issue #283: an old card also loses the settings of its group's list that do not apply to it.
    const gone=droppedSettingsOf(exerciseId);
    return gone.length ? {...fallback,exercise:fallback.exercise.filter(field=>!gone.includes(field))} : fallback;
  }
  const notAsked=AXES_NOT_ASKED[canonicalKey]??[];
  // Issue #239: an axis that keeps a part of its options is asked under the name it is shown by
  // («Ширина хвата»), without the option that became an exercise of its own. The stored field and
  // values stay the catalog's: `titles` only says how an option reads.
  const card={canonical_key:canonicalKey,id:exerciseId};
  const rule=axisRulesOf(card);
  const definitions=catalogVariationFields(variationAxes,card).filter(d=>!notAsked.includes(d.label)).map(d=>{
    const names=rule.shownAs[d.label];
    return names?{...d,label:names.title,titles:names.options}:d;
  });
  return {machine:fallback.machine,exercise:definitions.map(d=>d.field),definitions};
}
// Do not present an invalid historical selection as a current catalog option. Preserve
// recorded data in history, while returning only actual choices for the editable card.
export function catalogSettingValues(value, definitions) {
  if(!definitions)return value ?? {};
  const canonical=Object.fromEntries(definitions.map(({field,options})=>{
    const raw=value?.[field];
    const normalized=String(raw??'').trim().toLocaleLowerCase('ru').replace(/ хват$/,'');
    const chosen=options.find(option=>option===raw) ?? options.find(option=>option.toLocaleLowerCase('ru').replace(/ хват$/,'')===normalized);
    return [field,chosen ?? null];
  }));
  return compatibleSettings(canonical,definitions);
}
