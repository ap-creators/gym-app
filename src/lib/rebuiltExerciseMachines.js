import {LIMB_SPLITS} from './exerciseLimbSplit.js';
// Issue #233: the exercises of the rebuilt base (canonical keys «rebuild_…») that are done on a machine.
// The base was rebuilt from the sheets without this link, so «Тренажёр» vanished from its cards.
// Each group: the ways of loading offered in the machine's form (codes of `machine_profiles`), the
// machine's own characteristics, and the exercises. The database holds the same links in
// `exercise_machine_profiles` (supabase/migrations/20261216120000_rebuilt_exercise_machines.sql);
// tests/rebuilt-exercise-machines-db.mjs keeps the two equal and finds a new machine exercise of the
// sheets that is missing here. What the card already offers as a variation («Положение спинки») is left
// out of the machine, so nothing is asked twice.
// Issue #187: a handle is not a machine's characteristic. It said the grip a second time («Рукоять
// Средняя параллельная» over «Средний параллельный хват»), so no machine asks for it or for where it hangs.
// Issue #285: an exercise at a crossover or a free cable has no machine to choose or to enter: the
// station is the same for everyone and has no seat or foot support to remember. These exercises are
// listed apart (`cableStationExercises`) and get no «Тренажёр» line at all.
// Issue #184: a seated hip machine also has foot supports that are set.
const SEAT='seat_setting',BACK='back_setting',FOOT='foot_support_setting';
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
  [ANY,[SEAT,BACK,FOOT],'legs',[89,90]],
  [LEVER,[],'legs',[55,65,68,108]],
  [BENCH,[FOOT],'legs',[15,103,104,105,106]],
  // Back
  [ASSISTED,[],'back',[17,18,19,20]],
  [CABLE,[SEAT,FOOT],'back',[21,22,29,26,27,28]], // a pulldown or a row machine: a seat and a support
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
  [ANY,[SEAT],'chest',[37,38]],
  [ASSISTED,[],'chest',[65]],
  // Shoulders
  [GUIDED,[],'shoulders',[7,19,37]],
  [STACK,[SEAT,BACK],'shoulders',[20,27]],
  [STACK,[SEAT],'shoulders',[40]],
  [LEVER,[SEAT],'shoulders',[21,28]],
  [ANY,[SEAT],'shoulders',[47,50]],
  // Arms
  [STACK,[SEAT],'arms',[17]],
  [LEVER,[SEAT],'arms',[18]],
  [ANY,[SEAT],'arms',[19,20]],
  [ANY,[SEAT,BACK],'arms',[31,32,33]],
  [ANY,[],'arms',[53]],
];

// Issue #285: done at a crossover or a free cable, so without a machine. By sheet, and the six cards of
// the base before the rebuild that are done the same way.
const STATIONS = {
  legs:[95,96,97],
  back:[23,39,44,46,48,54],
  chest:[5,10,15,20,26,27,28,29,31,33,35,36,39,40,41],
  shoulders:[8,22,35,36,41,44,48,51,55,57],
  arms:[8,10,25,26,40,43,46,49],
};
export const retiredCableStationKeys = ['standing_cable_fly','low_cable_curl','rope_pushdown','straight_bar_pushdown','single_arm_pushdown','kneeling_cable_crunch'];
const stationKeys=Object.entries(STATIONS).flatMap(([sheet,rows])=>rows.map(row=>`rebuild_${sheet}_${row}`));
// Issue #239: the pair «… в одну руку» / «… на одной ноге» of a card is done on the same machine, or
// at the same crossover, as the card.
const pairsOf=keys=>LIMB_SPLITS.filter(split=>keys.includes(split.key)).map(split=>split.pair.key);
export const cableStationExercises = new Set([
  ...stationKeys,
  ...pairsOf(stationKeys),
  ...retiredCableStationKeys,
]);
// The card of such an exercise has no «Тренажёр» line, whatever links the database still holds.
export const doneWithoutMachine = exercise => cableStationExercises.has(exercise?.canonicalKey ?? exercise?.canonical_key);

// `{ [canonicalKey]: { profiles, fields } }`
const listed=Object.fromEntries(GROUPS.flatMap(([profiles,fields,sheet,rows])=>
  rows.map(row=>[`rebuild_${sheet}_${row}`,{profiles,fields}])));
export const rebuiltExerciseMachines = {...listed,...Object.fromEntries(LIMB_SPLITS.filter(split=>listed[split.key]).map(split=>[split.pair.key,listed[split.key]]))};
