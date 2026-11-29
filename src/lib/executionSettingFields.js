// Issue #149: which conditions an exercise shows, in two separate lists. `machine`: the characteristics
// of the machine it is done on (seat, back, foot support, handle and where it hangs), set in the
// machine's form. `exercise`: how the exercise itself is done (grip, stance, bench), set under
// «Настройки выполнения» whether or not there is a machine. A machine's characteristics depend on what
// the machine is for, not on how it is loaded: the same «блочный со стеком» serves a leg extension and a
// chest press. So the lists belong to the exercise, by its catalog `canonical_key`. They were agreed
// with the owner on 2026-11-29; the handle is for cables, where it is changed.
import {machineCharacteristics} from './exerciseConfiguration.js';

const SEAT='seat_setting',BACK='back_setting',FOOT='foot_support_setting';
// A handle is its kind and where it hangs; a grip is its width and its kind. They go together.
const HANDLE=['handle_setting','handle_position_setting'];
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
  seated_hip_adduction:[SEAT,BACK],
  seated_hip_abduction:[SEAT,BACK],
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
  lat_pulldown:[SEAT,FOOT,...HANDLE,...GRIP],
  seated_cable_row:[SEAT,FOOT,...HANDLE,...GRIP],
  unsupported_t_bar_row:[...GRIP,WIDTH],
  assisted_pull_up:[...GRIP],
  // Cables for arms, chest and abs
  low_cable_curl:[...HANDLE,...GRIP],
  rope_pushdown:[...HANDLE,...GRIP],
  straight_bar_pushdown:[...HANDLE,...GRIP],
  single_arm_pushdown:[...HANDLE,...GRIP],
  standing_cable_fly:[...HANDLE,...GRIP],
  kneeling_cable_crunch:[...HANDLE,...GRIP],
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
const split=fields=>({machine:fields.filter(field=>machineCharacteristics.includes(field)),exercise:fields.filter(field=>!machineCharacteristics.includes(field))});

// `onMachine`: the catalog ties the exercise to machine types. A machine exercise added to the catalog
// later gets every condition of its half of the body until it is given its own list above.
// Resolves to `{ machine, exercise }`: the fields of the machine's form and the fields of the exercise.
export function settingFieldsFor({canonicalKey=null,muscleGroup=null,onMachine=false}={}) {
  if(onMachine)return split(machineSettingFields[canonicalKey]??(LOWER_BODY.has(muscleGroup)?[SEAT,BACK,FOOT,WIDTH,TOES]:[SEAT,BACK,...GRIP]));
  if(!muscleGroup)return split(WITHOUT_MACHINE['Всё тело']);
  return split(WITHOUT_MACHINE[muscleGroup]??[...GRIP]);
}
