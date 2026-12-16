// Issue #233: the exercises of the rebuilt base (canonical keys «rebuild_…») that are done on a machine.
// The base was rebuilt from the sheets without this link, so «Тренажёр» vanished from its cards.
// Each group: the ways of loading offered in the machine's form (codes of `machine_profiles`), the
// machine's own characteristics, and the exercises. The database holds the same links in
// `exercise_machine_profiles` (supabase/migrations/20261216120000_rebuilt_exercise_machines.sql);
// tests/rebuilt-exercise-machines-db.mjs keeps the two equal and finds a new machine exercise of the
// sheets that is missing here. What the card already offers as a variation («Рукоять», «Положение
// блока», «Положение спинки») is left out of the machine, so nothing is asked twice.
const SEAT='seat_setting',BACK='back_setting',FOOT='foot_support_setting',HANDLE='handle_setting',HANDLE_AT='handle_position_setting';
const ANY=['selectorized','plate_lever','stack_lever'],LEVER=['plate_lever','stack_lever'],STACK=['selectorized'];
const CABLE=['cable_stack'],GUIDED=['guided_plates'],ASSISTED=['assisted'],BENCH=['bodyweight_support'],LANDMINE=['landmine'];

const GROUPS = [
  // Legs and glutes
  [GUIDED,[],'legs',[7,22,24,28,32,36,38,40,54,58,64,67,71,75,84,87,93,94,100,101,113,114]], // Smith machine
  [GUIDED,[BACK],'legs',[8,9,10,11,25,26,29,30,81,85,88,41,42]], // hack machine, leg press at an angle
  [ANY,[BACK],'legs',[43,44,72,76]],
  [[...GUIDED,...ANY],[BACK],'legs',[82]], // calf raise in a leg press of either kind
  [ANY,[SEAT,BACK,FOOT],'legs',[46,48]],
  [LEVER,[SEAT,BACK,FOOT],'legs',[115]],
  [ANY,[FOOT],'legs',[47,49,51,78,79,80,91,92]],
  [ANY,[SEAT,BACK],'legs',[89,90]],
  [LEVER,[],'legs',[55,65,68,108]],
  [CABLE,[HANDLE_AT],'legs',[95,96,97]],
  [BENCH,[FOOT],'legs',[15,103,104,105,106]],
  // Back
  [ASSISTED,[],'back',[17,18,19,20]],
  [CABLE,[SEAT,FOOT,HANDLE,HANDLE_AT],'back',[21,22,29]],
  [CABLE,[SEAT,FOOT],'back',[26,27,28]],
  [CABLE,[HANDLE,HANDLE_AT],'back',[23,39,44,48,54]],
  [CABLE,[HANDLE_AT],'back',[46]],
  [LEVER,[SEAT,FOOT],'back',[24,25,30,31,40]],
  [LEVER,[SEAT],'back',[47]],
  [LEVER,[],'back',[55]],
  [LANDMINE,[],'back',[38]],
  [GUIDED,[],'back',[41,53]],
  [BENCH,[FOOT],'back',[56,57]],
  // Chest
  [GUIDED,[],'chest',[3,8,13,18,23]],
  [LEVER,[],'chest',[4,9,14,19]],
  [LEVER,[SEAT,BACK],'chest',[24,25]],
  [STACK,[SEAT,BACK],'chest',[70]],
  [CABLE,[HANDLE,HANDLE_AT],'chest',[5,10,15,20,26,27,28,29,31,33,35,39,40,41]],
  [CABLE,[HANDLE],'chest',[36]],
  [ANY,[SEAT],'chest',[37,38]],
  [ASSISTED,[],'chest',[65]],
  // Shoulders
  [GUIDED,[],'shoulders',[7,19,37]],
  [STACK,[SEAT,BACK],'shoulders',[20,27]],
  [STACK,[SEAT],'shoulders',[40]],
  [LEVER,[SEAT],'shoulders',[21,28]],
  [CABLE,[HANDLE,HANDLE_AT],'shoulders',[8,22,35,41,44,57]],
  [CABLE,[HANDLE_AT],'shoulders',[36,55]],
  [CABLE,[HANDLE],'shoulders',[48,51]],
  [ANY,[SEAT],'shoulders',[47,50]],
  // Arms
  [CABLE,[HANDLE,HANDLE_AT],'arms',[10,26,40,43,46,49]],
  [CABLE,[HANDLE_AT],'arms',[8,25]],
  [STACK,[SEAT],'arms',[17]],
  [LEVER,[SEAT],'arms',[18]],
  [ANY,[SEAT],'arms',[19,20]],
  [ANY,[SEAT,BACK],'arms',[31,32,33]],
  [ANY,[],'arms',[53]],
];

// `{ [canonicalKey]: { profiles, fields } }`
export const rebuiltExerciseMachines = Object.fromEntries(GROUPS.flatMap(([profiles,fields,sheet,rows])=>
  rows.map(row=>[`rebuild_${sheet}_${row}`,{profiles,fields}])));
