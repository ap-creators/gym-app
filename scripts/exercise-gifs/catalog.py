"""Which animation plays for each row of the sheet «Упражнения (Ноги) список».

Keys are sheet rows (the app's canonical_key is 'rebuild_legs_<row>').
Values: (function, keyword arguments, camera yaw in degrees[, frames in the loop]).
Yaw 0 looks at the figure's right side; larger values move the camera to the front.
"""
import legs_squat as sq
import legs_lunge as lu
import legs_hinge as hi
import legs_press as pr
import legs_iso as iso

SIDE = 38.0        # three-quarter view from the front and the side
PROFILE = 24.0     # closer to a side view, for movements along the body
FRONT = 64.0       # nearly from the front, for sideways movements
REAR = -26.0       # from behind the shoulder, to see the feet on a press platform
WIDE = 52.0        # for very wide stances
CROSS = 80.0       # from the front: a leg that crosses behind the other shows beside it
RACK = 50.0        # a bar on the front of the shoulders: both arms under it show, and the near plate does not hide the near one

CLIPS = {
    2: (sq.squat, {'load': 'bar_back'}, SIDE),
    3: (sq.squat, {'load': 'bar_front'}, RACK),
    4: (sq.squat, {'load': 'bar_behind'}, SIDE),
    5: (sq.squat, {'load': 'goblet_kb'}, SIDE),
    6: (sq.squat, {'load': 'reach'}, SIDE),
    7: (sq.squat, {'load': 'smith_back'}, SIDE),
    8: (sq.hack_squat, {}, SIDE),
    9: (sq.hack_squat, {'reverse': True}, SIDE),
    10: (sq.hack_squat, {'incline': True}, SIDE),
    11: (sq.hack_squat, {'incline': True, 'reverse': True}, SIDE),
    12: (sq.belt_squat, {}, lambda o: PROFILE if o.get('Оборудование') == 'тренажёр' else SIDE),   # the machine is long: more from the side (the owner's word)
    13: (sq.squat, {'load': 'bar_back', 'surface': 'bosu'}, SIDE),
    14: (sq.sissy, {}, SIDE),
    15: (sq.sissy, {'machine': True}, SIDE),
    16: (sq.plie, {}, WIDE),
    17: (sq.plie, {'surface': 'blocks'}, WIDE),
    18: (sq.single_leg_squat, {'kind': 'floor'}, SIDE),
    19: (sq.single_leg_squat, {'kind': 'box'}, SIDE),
    20: (sq.single_leg_squat, {'kind': 'seat'}, SIDE),
    21: (lu.lunge, {'kind': 'reverse'}, SIDE),
    22: (lu.lunge, {'kind': 'reverse', 'machine': 'smith'}, SIDE),
    23: (lu.lunge, {'kind': 'forward'}, SIDE),
    24: (lu.lunge, {'kind': 'forward', 'machine': 'smith'}, SIDE),
    25: (lu.lunge, {'kind': 'forward', 'machine': 'hack'}, SIDE),
    26: (lu.lunge, {'kind': 'forward', 'machine': 'hack_reverse'}, SIDE),
    27: (lu.lunge, {'kind': 'static'}, SIDE),
    28: (lu.lunge, {'kind': 'static', 'machine': 'smith'}, SIDE),
    29: (lu.lunge, {'kind': 'static', 'machine': 'hack'}, SIDE),
    30: (lu.lunge, {'kind': 'static', 'machine': 'hack_reverse'}, SIDE),
    31: (lu.bulgarian, {}, SIDE),
    32: (lu.bulgarian, {'machine': 'smith'}, SIDE),
    33: (lu.lunge, {'kind': 'forward', 'alternate': True}, SIDE, 56),
    34: (lu.lunge, {'kind': 'forward', 'alternate': True, 'knee_raise': True}, SIDE, 56),
    35: (lu.lunge, {'kind': 'diagonal'}, WIDE),
    36: (lu.lunge, {'kind': 'diagonal', 'machine': 'smith'}, WIDE),
    37: (lu.lunge, {'kind': 'side'}, FRONT),
    38: (lu.lunge, {'kind': 'side', 'machine': 'smith'}, FRONT),
    39: (lu.lunge, {'kind': 'cross'}, CROSS),
    40: (lu.lunge, {'kind': 'cross', 'machine': 'smith'}, CROSS),
    41: (pr.leg_press, {'incline': True}, REAR),
    42: (pr.leg_press, {'incline': True, 'one_leg': True}, REAR),
    43: (pr.leg_press, {'incline': False}, REAR),
    44: (pr.leg_press, {'incline': False, 'one_leg': True}, REAR),
    45: (lu.step_up, {}, SIDE),
    46: (iso.extension, {}, SIDE),
    47: (iso.standing_curl, {}, PROFILE),
    48: (iso.seated_curl, {}, SIDE),
    49: (iso.lying_curl, {}, PROFILE),
    50: (iso.lying_curl, {'dumbbell': True}, PROFILE),
    51: (iso.nordic, {}, PROFILE),
    52: (hi.clean, {}, RACK, hi.CLEAN_FRAMES),
    53: (hi.hinge, {'kind': 'deadlift'}, SIDE),
    54: (hi.hinge, {'kind': 'deadlift', 'machine': 'smith'}, SIDE),
    55: (hi.hinge, {'kind': 'deadlift', 'machine': 'lever'}, SIDE),
    56: (hi.hinge, {'kind': 'sumo'}, WIDE),
    57: (hi.hinge, {'kind': 'sumo', 'load': 'kb_hang'}, WIDE),
    58: (hi.hinge, {'kind': 'sumo', 'machine': 'smith'}, WIDE),
    59: (hi.hinge, {'kind': 'rdl'}, SIDE),
    60: (hi.hinge, {'kind': 'rdl', 'load': 'db'}, SIDE),
    61: (hi.hinge, {'kind': 'rdl', 'load': 'kb_hang'}, SIDE),
    62: (hi.hinge, {'kind': 'rdl', 'load': 'band'}, SIDE),
    63: (hi.hinge, {'kind': 'rdl', 'surface': 'bosu'}, SIDE),
    64: (hi.hinge, {'kind': 'rdl', 'machine': 'smith'}, SIDE),
    65: (hi.hinge, {'kind': 'rdl', 'machine': 'lever'}, SIDE),
    66: (hi.hinge, {'kind': 'rdl', 'one_leg': True}, SIDE),
    67: (hi.hinge, {'kind': 'rdl', 'one_leg': True, 'machine': 'smith'}, SIDE),
    68: (hi.hinge, {'kind': 'rdl', 'one_leg': True, 'machine': 'lever'}, SIDE),
    69: (pr.bridge, {'support': 'floor'}, PROFILE),
    70: (pr.bridge, {'support': 'bench'}, PROFILE),
    71: (pr.bridge, {'support': 'bench', 'machine': 'smith'}, PROFILE),
    72: (pr.bridge, {'support': 'bench', 'machine': 'lever'}, PROFILE),
    73: (pr.bridge, {'support': 'floor', 'one_leg': True}, PROFILE),
    74: (pr.bridge, {'support': 'bench', 'one_leg': True}, PROFILE),
    75: (pr.bridge, {'support': 'bench', 'one_leg': True, 'machine': 'smith'}, PROFILE),
    76: (pr.bridge, {'support': 'bench', 'one_leg': True, 'machine': 'lever'}, PROFILE),
    77: (iso.calf_raise, {}, SIDE),
    78: (iso.calf_raise, {'machine': 'sled'}, SIDE),
    79: (iso.calf_raise, {'machine': 'donkey'}, PROFILE),
    80: (iso.seated_calf, {}, SIDE),
    81: (iso.calf_raise, {'machine': 'hack'}, SIDE),
    82: (pr.leg_press, {'incline': True, 'calf': True}, REAR),
    83: (hi.hinge, {'kind': 'goodmorning', 'load': 'bar_back', 'loads': hi.BACK_LOADS}, SIDE),
    84: (hi.hinge, {'kind': 'goodmorning', 'machine': 'smith'}, SIDE),
    85: (hi.hinge, {'kind': 'goodmorning', 'machine': 'hack'}, SIDE),
    86: (hi.hinge, {'kind': 'goodmorning', 'load': 'bar_back', 'loads': hi.BACK_LOADS, 'one_leg': True}, SIDE),
    87: (hi.hinge, {'kind': 'goodmorning', 'one_leg': True, 'machine': 'smith'}, SIDE),
    88: (hi.hinge, {'kind': 'goodmorning', 'one_leg': True, 'machine': 'hack'}, SIDE),
    89: (iso.hip_machine, {'inward': True}, FRONT),
    90: (iso.hip_machine, {'inward': False}, FRONT),
    91: (iso.kickback, {'gear': 'machine', 'direction': 'back'}, PROFILE),
    92: (iso.kickback, {'gear': 'machine', 'direction': 'side'}, FRONT),
    93: (iso.smith_kick, {}, PROFILE),
    94: (iso.smith_kick, {'incline': True}, PROFILE),
    95: (iso.kickback, {'gear': 'cable', 'direction': 'back'}, PROFILE),
    96: (iso.kickback, {'gear': 'cable', 'direction': 'diagonal'}, SIDE),
    97: (iso.kickback, {'gear': 'cable', 'direction': 'side'}, FRONT),
    98: (iso.kickback, {'gear': 'free'}, lambda o: FRONT if o.get('Направление') == 'в сторону' else PROFILE),
    99: (iso.all_fours, {}, SIDE),
    100: (pr.smith_donkey, {}, SIDE),
    101: (pr.smith_vertical_press, {}, SIDE),
    102: (hi.swing_kettlebell, {}, SIDE),
    103: (iso.hyperextension, {}, PROFILE),
    104: (iso.hyperextension, {'incline': True}, PROFILE),
    105: (iso.hyperextension, {'incline': True, 'toes_out': True}, PROFILE),
    106: (iso.hyperextension, {'incline': True, 'one_leg': True}, PROFILE),
    107: (iso.hyperextension, {'reverse': True}, SIDE),
    108: (iso.power_runner, {}, PROFILE),
    109: (sq.wall_sit, {}, SIDE),
    110: (sq.plie_hold, {}, WIDE),
    111: (sq.squat, {'load': 'reach', 'jump': True, 'depth': 0.56,
                     'loads': {'none': 'reach', 'db': 'db', 'bar': 'bar_back'}}, SIDE),
    112: (sq.supported_jump, {}, SIDE),
    113: (pr.bridge, {'support': 'bench', 'machine': 'smith'}, PROFILE),
    114: (pr.bridge, {'support': 'bench', 'one_leg': True, 'machine': 'smith'}, PROFILE),
}

# The sheet «Упражнения (Грудь)»: every family of movements keeps its own rows in its module (CLIPS there, same form as
# above; the yaw may be (yaw, camera elevation) for a view from higher up), so they can be worked on apart.
import chest_press
import chest_fly
import chest_pushup
import chest_dips

CHEST = {}
for _family in (chest_press, chest_fly, chest_pushup, chest_dips):
    CHEST.update(_family.CLIPS)
CHEST.update(__import__('chest_press_seated').CLIPS)            # presses sitting and standing, rows 22-30

# The sheet «Упражнения (Спина)», the same way.
BACK = {}
for _name in ('back_pullup', 'back_pulldown', 'back_row', 'back_bent', 'back_pullover', 'back_shrug', 'back_hyper'):
    BACK.update(__import__(_name).CLIPS)

# Sheet -> its rows, and the prefix of its file stems (and of its keys in the app's manifest): '66-3-1' is a legs
# variation, 'chest-2-0-1-1' a chest one.
SHEETS = {'legs': CLIPS, 'chest': CHEST, 'back': BACK}
PREFIX = {'legs': '', 'chest': 'chest-', 'back': 'back-'}


# An axis that was added to a row after its files had been drawn and shipped: sheet -> row -> (number of the axis, a word for
# each of its options). The option goes into the stem as that word, right after the row, not as an index: '' is the option
# the shipped files show, and they keep their names. Row 12, «Оборудование»: «пояс» 12-0, 12-1; «тренажёр» 12-machine-0,
# 12-machine-1 (the index is that of «Постановка ног»).
WORDS = {'legs': {12: (1, ('', 'machine'))}}


def stem(sheet, row, indexes=()):
    parts = [str(i) for i in indexes]
    axis, words = WORDS.get(sheet, {}).get(row, (None, ()))
    if axis is not None and axis < len(parts):             # (a catalogue from before the axis has no such index)
        word = words[int(parts.pop(axis))]
        parts = [word] * bool(word) + parts
    return PREFIX[sheet] + '-'.join([str(row)] + parts)
