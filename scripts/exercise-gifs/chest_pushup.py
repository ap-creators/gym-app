"""Push-ups (sheet rows 44-60): the body held straight from the heels (or the knees) to the head turns about the balls of
the feet, the hands stand on the floor, on a support or hold a bar or handles, and the elbows bend.

Everything on the floor stands on a mat: it gives the knees their cushion and keeps the picture's frame off the feet
and the head (the frame is fitted to the equipment with a margin)."""
import math

from rig import add, sub, mul, norm, length, lerp, lerp3, rep, ease, Body, BALL, ANKLE_HEIGHT, SIDES, planted, model_ankle, MODEL_HIP_HALF
from rig import two_bone, UPPER_ARM, FOREARM
from chest_kit import (model_shoulder, flat_palm, fist, d_handle, reach_along, bench_rack, CHEST_SKIN, BACK_SKIN, NIPPLES,
                       REACH_PALM, PAD, BAR, SHOULDER_UP, SHOULDER_FRONT, SHOULDER_SIDE)

# Review 176 (44-2, 45-2): at 0.13 the narrow hands stood inside the line of the trunk and the solved loop sank the
# forearm 4-5 cm and the lower upper arm ~10 cm into the chest, the elbow 7 cm inward of the trunk's side. Narrow is now
# the palms just inside the shoulder joints (0.189 out), under the chest, the elbows back along the ribs (row 65 keeps
# its own 0.2 and elbows: the same idea, measured clean).
HANDS = {'обычная': 0.25, 'широкая': 0.36, 'узкая': 0.17}
# The narrow palms 6 cm behind the shoulder line and the elbows aimed back along the ribs: with the palms under the
# shoulders and the pole (-1, .35, .4) the elbows flared out at the bottom («не заваливаться в центр» and «рядом с
# боками»); measured in the solved loop: elbow 6 cm off the ribs, forearm >= +0.7 cm, palms planted, CHOICE all 0.
NARROW_AHEAD = -0.06
# where the elbows look (to the feet, up, out): never straight out to the sides («локти не строго в стороны»)
ELBOWS = {'обычная': (-0.9, 0.3, 0.9), 'широкая': (-0.75, 0.3, 1.0), 'узкая': (-1.0, 0.4, 0.2)}
FOOT_PITCH = 68.0            # the feet stand on their toes this steep on the floor (chest_dips imports it)
FOOT_TO_LEG = 83.0           # on its toes the foot stands this far off the line of the leg
# Review 176 (row 49, feet on a bench): on a decline the rule above stood the foot at 91-92 deg, upright on its toes,
# and the shoe folded square at the toe joint. No steeper than this (the floor rows stand at 68-72); the ankle points
# more instead (25 deg more plantar flexion, well in its range).
FOOT_PITCH_MAX = 74.0
LEG_LINE = 0.815             # from the ankle to the hip joint along the straight leg
LEG_REACH = 0.9006 / 1.035  # the model's leg from the hip joint to its ankle (scan_reach)
CLEAR = 0.075                # at the bottom the chest is this far over the floor (or over the support)
PALM_Y = 0.022               # the middle of a palm laid on the floor
STRAIGHT = 0.975             # at the top the arm has this share of its reach: straight, the elbow not locked
MAT = 0.01                   # the top of the mat
MAT_PAST = 0.22              # the mat goes this far past the feet and the head
# On the knees: the knee joint over the mat, the thigh from the knee to the hip joint, the ankle of a foot lying on
# its instep over the mat, the shin along the mat.
# The model's own thigh and shin (generator units) put its knee there; the generator's 0.44 / 0.43 would not.
KNEE_UP = 0.045
THIGH_LINE = 0.429
INSTEP_UP = 0.045
SHIN_FLAT = 0.441
INSTEP_ANKLE = (0.024, 0.0066)   # the model's ankle of a foot on its instep, off the generator's (rig.model_ankle)
# A fist stands on its knuckles: the middle of the palm is this far over the floor; fingertips: the palm is lifted.
FIST_Y = 0.062
FIST_WRIST = 0.045          # battery: the wrist of a hand given by its palm is this far back along the fingers
FIST_CURL = 3.0
# Round 194 (59): the thumb of the curled hand lay straight out along the fingers; battery 'thumb' >= 20 folds it in
# over them (a closed fist). A grip round battery's rod was tried too: its 1.45 cm hole read as an "OK" ring.
FIST_THUMB = 30.0
# Round 194 (59): the fists 12 cm behind the shoulders (at the lower chest, as in the technique): with them under the
# shoulders the folded arm left the forearm leaning 66-68 deg at the bottom (now ~23-37), so a fist in line with it stays
# a fist standing on its knuckles. Second pass (review: forearm, wrist and fist stacked near upright at the bottom): the
# fists 18 cm back and the elbows less far out (pole z 0.6 -> 0.3; most of the lean was sideways), forearm ~10 / ~16 deg
FIST_AHEAD = -0.18
FIST_POLE = (-0.9, 0.3, 0.3)
# Round 194 (55): the old 10 deg / curl 1.4 / 0.10 left the fingertips 7-11 cm over the mat. Measured on the model
# (bone tips; w-C194 probe_hand.py): the wrist over 0.13 m and the thumb cannot reach the mat; at 22 deg it is 0.106.
TIPS_Y = 0.08
TIPS_PITCH = 22.0           # the hand (palm and fingers in one line) slants down to the fingertips this steep
TIPS_CURL = 0.5             # the fingers all but straight (battery: 28 deg per joint per unit)
TIPS_ROLL = 30.0            # rolled onto the little-finger side: the short fingers reach the mat
TIPS_TOGETHER = 0.4         # a little apart
TIPS_THUMB = (0.05, -0.01, 0.05)     # the thumb's tip: ahead of the hand's middle, on the mat, toward the body's middle
WIDE_PALM = 0.008           # a palm set wide lies tilted: it goes this much lower to touch (rest=1 FLOOR)
# Review 176 (measured on the solved finals, tools/measure_loop.py): palms on a bench cushion floated 1.5 cm (48) and
# 0.2-1.0 cm (58): they go this much lower; the archer's very wide palms (52) sat 2.1 cm in the mat with WIDE_PALM.
# Package E3 correction: the 48 "float" was a measuring error. battery scales the generator by S = 1.035, so a cushion
# top at 0.44 stands at 0.455 m; over that the baked palms of 48 lie at -0.001..0.000 (on it) with or without a drop.
# 48 keeps its palms at PALM_Y (a drop only sinks the posed hand deeper for the contact push to lift out); 58 keeps
# the 0.006 it was proven with (its fingers wrap the front edge: lowest point 1.2-1.9 cm under the top).
BENCH_PALM_DROP = 0.0
BENCH_DIP_DROP = 0.006
ARCHER_PALM_DROP = 0.0
REACH_FIST_DOWN = REACH_PALM + 0.03       # shoulder to the middle of the palm of a fist with the wrist straight
# Push-up into a side plank, frames of one side: down, bottom, up, turn, side plank, back (ends of each part)
SIDE_FRAMES = 32
SIDE_KEYS = (9, 10, 17, 23, 27)
# Review v3 (E4), «ковер не должен двигаться» (60): the mat itself stood still to the pixel, but the shadow of the head
# and the raised arm fell past the head end of the mat onto the white floor and grew and shrank there with the turn
# (old final: f14 a stub, f18-22 a long grey tongue, gone in the other side's plank) - it read as the end of the mat
# moving. The mat goes this far past the head instead, so that shadow lies on the dark mat
SIDE_MAT_PAST = 0.62
WALL_GAP = 0.30             # at the bottom of a wall push-up the chest is this far from the wall (0.24 put the face on it in the loop)
RINGS_TOP = 1.6             # the crossbar the straps hang from
STRAP_OUT = 0.04            # the straps hang straight down from it, this much outside the hands
RINGS_FRAME_HALF = 0.7      # its uprights this far to each side: clear of the elbows
RINGS_POLE = (-1.0, 0.3, 0.5)   # elbows back at ~45 deg, inside the straps
EDGE_UP = 0.032             # the ankle of a foot on its edge over the mat: 2-3 cm off by FLOOR, yet scan_floor's
                            # estimate (made for flat feet) reads -0.008; 0.029 sat at -0.011, a hair from its 0.012 limit
CLAP_HALF = 0.02            # the middle of each palm off the midline when they meet (palms touching)
CLAP_UNDER = 0.2            # the palms meet this far under the chest skin (in front of the chest, well off the mat)
CLAP_FINGERS_OUT = 0.3      # 54 on the mat: the middle finger this much out of straight ahead (the hand turned out a little)
CLAP_THROW = 0.4          # the clap push-up throws the body this share of the way over the top (0.25 clapped at the mat)
EXPLODE_LAND = 0.15         # 44 «с отрывом», 54: the palms are back on the mat at this share of the way down, and the
EXPLODE_DOWN0 = 0.58        # body goes on down at the same pace (frame 0 is on the way down, no second dip)
BACK_LOW = 0.085             # one-arm push-up: the back of the free hand on the small of the back, this far off the trunk line
DIP_AHEAD = (0.2, 0.25)     # bench dips: the shoulders this far ahead of the hands at the top and at the bottom
# Review 176: with the arm behind the trunk the model's palm reaches less; at STRAIGHT (0.975) the solved loop lifted
# the palms 1.3-4.1 cm off the bench in the top frames (elbow stuck at 12 deg). The top asks this share instead.
DIP_TOP_SHARE = 0.90
# Review v3 (E4): the whole palm on the top of the bench, the knuckles at its front edge, the fingers curled down over
# the edge against the front face (as people hold a bench in dips); the palm's middle this far behind the edge, and the
# finger curl (battery: 28 deg per joint per unit). On these hands, behind the body, the battery bends the fingers of
# the RIGHT hand down for a negative curl and those of the LEFT hand down for a positive one (draft w-E4/drafts/chest-58
# with -1.2 on both: right fingers over the edge, lowest point -2.1 cm, left ones level in the air, -1.2 cm), so each
# side gets its own sign. At 0.045-0.055 the knuckles were still over the cushion and curled fingers came up out of it
DIP_PALM_BACK = 0.02
DIP_CURL = 1.2
KOREAN_AHEAD = -0.30         # Korean push-up (57): the palms this far behind the shoulders, by the waist
# Review v3 (E4): at -0.44 with depth 0.7 the arms could not lift the chest off the mat (chest 0.23 -> 0.13 m over the
# floor, a static loop at phone size); the sheet says «несколько ближе к тазу». At -0.30 the palms stand 18 cm ahead
# of the hip joints (at the waist) and the chest travels 0.37 -> 0.13 m
KOREAN_DEPTH = 0.85
ROLL_UP = 0.04             # on its side the model's shoulder joints are this much higher than the trunk frame says (FLOOR)
# The kneecaps of a prone body look to the floor: the knee up (0, 1, 0) bent the model's knee backwards, which it can do
# only by rolling the thigh half a turn at the hip (review 4, scan_knee: the leg of the shorts wrung into a knot)
KNEECAP = (0.0, -1.0, 0.0)


def plank(pivot, rise, line=LEG_LINE):
    """The trunk of a body held straight from `pivot` (ankles, knees), `rise` degrees over level, head toward +x."""
    a = math.radians(rise)
    pelvis = add(pivot, (math.cos(a) * line, math.sin(a) * line, 0.0))
    return Body(pelvis, 90.0 - rise)


def leg_line(legs, pivot, rise, shift=0.0, slack=0.004, roll=0.0):
    """How far along the line of the body from `pivot` the hip joints can be with the MODEL's legs reaching their feet
    (its ankle is not the generator's, and wide or shifted feet make the legs slant): scan_reach's measure."""
    a = math.radians(rise)
    across = rolled(Body((0.0, 0.0, 0.0), 90.0 - rise), roll)[1]
    ankles = [(model_ankle(leg), 1.0 if side == 'r' else -1.0) for side, leg in legs.items()]

    def short(line):
        pelvis = add(pivot, (math.cos(a) * line, math.sin(a) * line, shift))
        worst = max(length(sub(add(pelvis, mul(across, sign * MODEL_HIP_HALF)), ankle)) for ankle, sign in ankles)
        return worst - (LEG_REACH - slack)
    return solve(short, 0.5, 0.95, 30)


def rolled(body, roll):
    """(front, right side) of a trunk turned `roll` degrees about its spine, the right side going up (pose key 'roll')."""
    r = math.radians(roll)
    side = (0.0, 0.0, 1.0)
    return add(mul(body.front, math.cos(r)), mul(side, math.sin(r))), sub(mul(side, math.cos(r)), mul(body.front, math.sin(r)))


def turn_about(v, axis, degrees):
    """v turned about the line `axis` (Rodrigues)."""
    k, a = norm(axis), math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    cross = (k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0])
    along = k[0] * v[0] + k[1] * v[1] + k[2] * v[2]
    return add(add(mul(v, c), mul(cross, s)), mul(k, along * (1.0 - c)))


def solve(test, low, high, rounds=40):
    """The value between low and high where test() turns from below zero to above it."""
    for _ in range(rounds):
        middle = 0.5 * (low + high)
        if test(middle) > 0.0:
            high = middle
        else:
            low = middle
    return 0.5 * (low + high)


def toes(base, pitch, z=0.1, x=0.0):
    """Both feet on their toes on a surface at height `base`; `pitch`: how steep the foot stands. Returns legs, pivot."""
    p = math.radians(pitch)
    toe, sole = (math.cos(p), -math.sin(p), 0.0), (math.sin(p), math.cos(p), 0.0)
    legs = {}
    for side, sign in SIDES:
        ball = (x, base, sign * z)
        ankle = add(add(ball, mul(toe, -BALL)), mul(sole, ANKLE_HEIGHT))
        legs[side] = {'ankle': ankle, 'toe': toe, 'sole': sole, 'ground': (0.0, 1.0, 0.0), 'pole': KNEECAP}
    return legs, (ankle[0], ankle[1], 0.0)


def knees(base, z=0.1):
    """Both knees on the mat, the shins along it, the feet on their insteps. Returns legs, pivot (the knee joints)."""
    knee = (0.0, base + KNEE_UP, 0.0)
    ankle = (-SHIN_FLAT - INSTEP_ANKLE[0], base + INSTEP_UP - INSTEP_ANKLE[1])
    legs = {}
    for side, sign in SIDES:
        # 'knee' only steers the generator's leg so that its ankle lands here (its shin is 0.43): the model's knee comes
        # from its own lengths, the hip joint and this ankle
        legs[side] = {'knee': (ankle[0] + 0.43, ankle[1], sign * z), 'ankle': (ankle[0], ankle[1], sign * z),
                      'toe': (-1.0, 0.0, 0.0), 'sole': (0.0, -1.0, 0.0), 'pole': (0.0, -1.0, 0.0)}
    return legs, knee


def chest_y(body):
    return body.at(NIPPLES, CHEST_SKIN['prone'])[1]


def floor_mat(s, x0, x1, half=0.45):
    s.box((x0, 0.0, -half), (x1, MAT, half), 'pad')


def vest(s, body):
    """A weighted vest: a loaded panel on the back and a thin one on the chest, strapped round the trunk."""
    s.pad(body.at(0.17, -BACK_SKIN['prone'] - 0.022), body.at(0.44, -BACK_SKIN['prone'] - 0.022), 0.13, 0.022)
    s.pad(body.at(0.3, CHEST_SKIN['prone'] + 0.008), body.at(0.42, CHEST_SKIN['prone'] + 0.008), 0.1, 0.008)


# ---------------------------------------------------------------------------------------------- hands
def palm(point, sign, fingers=(1.0, 0.0, 0.15), pole=(-0.9, 0.3, 0.9)):
    return flat_palm(point, (fingers[0], fingers[1], sign * fingers[2]), (pole[0], pole[1], sign * pole[2]))


def knuckles(point, sign, pole, body=None):
    """A fist that stands on its knuckles, the wrist straight, the palm toward the middle. Given the body (round 194, 59:
    «кулаки и предплечья должны быть на одной линии, запястья не гнутся сильно»): the fist goes on along the line of the
    forearm in every frame (it rocks forward over its knuckles as the forearm leans at the bottom) instead of standing
    upright while the wrist bent ~65 deg; `point` is then where the knuckles touch the floor."""
    pole = (pole[0], pole[1], sign * pole[2])
    along, hand = (0.0, -1.0, 0.0), point
    if body is None:
        return {'hand': point, 'pole': pole, 'palm': (0.0, 0.0, -sign), 'fingers': along, 'curl': FIST_CURL, 'planted': True, 'placed': True}
    shoulder = model_shoulder(body, sign)
    for _ in range(3):                      # the forearm's line from the elbow the pole gives (the model's arm lengths)
        wrist = sub(hand, mul(along, FIST_WRIST))
        along = norm(sub(wrist, two_bone(shoulder, wrist, UPPER_ARM, FOREARM, pole)))
        hand = sub(point, mul(along, FIST_Y))
    inward = (0.0, 0.0, -sign)
    palm = norm(sub(inward, mul(along, sum(a * b for a, b in zip(inward, along)))))
    return {'hand': hand, 'pole': pole, 'palm': palm, 'fingers': along, 'curl': FIST_CURL, 'thumb': FIST_THUMB,
            'planted': True, 'placed': True}


def fingertips(point, sign, pole):
    """A hand that stands on its spread fingertips, the palm lifted off the floor."""
    a = math.radians(TIPS_PITCH)
    arm = palm(point, sign, (math.cos(a), -math.sin(a), 0.2), pole)
    arm['palm'] = (-math.sin(a), -math.cos(a), 0.0)        # the hand tilted onto the tips of the fingers, the heel up
    # Round 194 («пальцы должны касаться пола и быть ровными»): the fingers all but straight, a little apart, the hand
    # rolled onto its little-finger side so that the short fingers reach the mat too, the thumb's tip laid on the mat
    # beside the forefinger ('thumb_at', battery). Battery bends the fingers of the right hand back for a positive curl
    # (the old 1.4 curled the left hand and bent the right one's fingers up off the mat): the side gets its own sign.
    arm['palm'] = norm(turn_about(arm['palm'], arm['fingers'], sign * TIPS_ROLL))
    arm['curl'] = -sign * TIPS_CURL
    arm['together'] = TIPS_TOGETHER
    arm['thumb_at'] = (point[0] + TIPS_THUMB[0], point[1] - TIPS_Y + TIPS_THUMB[1], point[2] - sign * TIPS_THUMB[2])
    return arm


# ---------------------------------------------------------------------------------------------- the push-up
def press_up(t, o, hand='palm', base=MAT, feet=MAT, kneel=False, half=None, ahead=0.0, level=None, clear=CLEAR,
             depth=1.0, fingers=(1.0, 0.0, 0.15), pole=None, phase=None, at_chest=False, hand_y=None, reach=None,
             palm_roll=0.0):
    """The body and arms of a push-up. base: what the hands stand on; feet: what the toes stand on; level: the height the
    chest comes down to (clear over it); at_chest: the hands beside the chest, not under the shoulders (a bar, rings);
    depth: share of the full way down. Returns body, legs, arms, hands, rises, phase."""
    width = o.get('Постановка рук', 'обычная')
    if width == 'узкая':
        ahead += NARROW_AHEAD                   # the narrow palms under the chest, a little behind the shoulders
    half = HANDS[width] if half is None else half
    pole = pole or ELBOWS.get(width, ELBOWS['обычная'])
    level = base if level is None else level
    hand_y = (base + {'palm': PALM_Y, 'fist': FIST_Y, 'tips': TIPS_Y}.get(hand, 0.0)) if hand_y is None else hand_y
    if hand == 'palm' and half >= 0.3:
        hand_y -= WIDE_PALM
    phase = rep(t) if phase is None else phase

    def setup(pitch):
        legs, pivot = knees(feet) if kneel else toes(feet, pitch)
        if kneel:
            body_of = lambda rise: plank(pivot, rise, THIGH_LINE)
        else:
            body_of = lambda rise: plank(pivot, rise, leg_line(legs, pivot, rise))
        low = solve(lambda rise: chest_y(body_of(rise)) - level - clear, -40.0, 60.0)
        if at_chest:
            x = body_of(low).at(NIPPLES, CHEST_SKIN['prone'])[0]
        else:
            x = model_shoulder(body_of(low), 1.0)[0] - 0.01
        hands = {sign: (x + ahead, hand_y, sign * half) for _, sign in SIDES}
        if reach is None:
            far = REACH_FIST_DOWN if hand == 'fist' else REACH_PALM
            reach_of = lambda body: STRAIGHT * far
        else:
            reach_of = reach
        def straight(rise):
            body = body_of(rise)
            shoulder = model_shoulder(body, 1.0)
            return length(sub(shoulder, hands[1.0])) - reach_of(body, sub(hands[1.0], shoulder)) if reach else \
                length(sub(shoulder, hands[1.0])) - reach_of(body)
        top = solve(straight, low, 70.0)
        return legs, body_of, low, top, hands

    legs, body_of, low, top, hands = setup(68.0)
    if not kneel:
        # the foot keeps its angle to the leg: steeper on a decline, flatter on an incline
        pitch = max(45.0, min(FOOT_PITCH_MAX, FOOT_TO_LEG - 0.5 * (low + top)))
        legs, body_of, low, top, hands = setup(pitch)
    low = lerp(top, low, depth)
    body = body_of(lerp(top, low, phase))
    if hand == 'fist':
        arms = {side: knuckles(sub(hands[sign], (0.0, FIST_Y, 0.0)), sign, pole, body) for side, sign in SIDES}
    elif hand == 'tips':
        arms = {side: fingertips(hands[sign], sign, pole) for side, sign in SIDES}
    elif hand == 'palm':
        arms = {side: palm(hands[sign], sign, fingers, pole) for side, sign in SIDES}
        if palm_roll:
            # the palm turned about its fingers (right +, left mirrored): a hand the forearm cannot turn flat at the bottom
            for side, sign in SIDES:
                arms[side]['palm'] = norm(turn_about(arms[side]['palm'], arms[side]['fingers'], sign * palm_roll))
    else:
        arms = None                       # the caller closes the hands round its own handles
    return body, legs, arms, hands, (top, low), phase


def mat_under(s, body_of_top, legs, hands, head_past=MAT_PAST):
    """A mat under the whole body, past the feet and the head. Give it the body at the TOP of the movement (the same in
    every frame): from the body of the frame its head end followed the head (review 176: the mat slid 3-14 cm)."""
    back = min(leg['ankle'][0] for leg in legs.values()) - 0.12
    head = max(body_of_top.at(0.75)[0], max(h[0] for h in hands.values()))
    floor_mat(s, back - MAT_PAST + 0.1, head + head_past)


def straight_knees(body, legs, every=False):
    """Legs held straight on the toes: the generator's leg (0.87) is longer than its hip-to-ankle here (~0.84), so left
    to itself its knee folds 10-18 cm off the line. Its knee goes KNEE_OFF off the line toward the kneecap's side, SHIN
    from the ankle (the ankle stays where it is): battery bends the model's own, all but straight, leg that way."""
    out = {}
    for side, sign in SIDES:
        leg = legs[side]
        if leg.get('knee') or not (every or leg.get('pole') == KNEECAP):
            out[side] = leg
            continue
        hip, ankle = body.hip(sign), leg['ankle']
        line = norm(sub(hip, ankle))
        pole = leg['pole']
        down = norm(sub(pole, mul(line, sum(pole[i] * line[i] for i in range(3)))))
        along = math.sqrt(SHIN_GEN ** 2 - KNEE_OFF ** 2)
        out[side] = {**leg, 'knee': add(add(ankle, mul(line, along)), mul(down, KNEE_OFF))}
    return out


SHIN_GEN = 0.43              # the generator's shin
KNEE_OFF = 0.045             # the generator's knee this far off the hip-ankle line (battery reads a bend over 0.04)


def figure(s, body, legs, arms, head=1.0):
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head, 'legs': straight_knees(body, legs), 'arms': arms})


def floor(s, t, o, kneel=False, load=None, **kw):
    """On the floor: rows 44, 45, 55, 56, 57, 59."""
    body, legs, arms, hands, (top, low), phase = press_up(t, o, kneel=kneel, feet=MAT, **kw)
    figure(s, body, legs, arms)
    mat_under(s, press_up(0.0, o, kneel=kneel, feet=MAT, **kw)[0], legs, hands)
    if (load or o.get('Нагрузка')) == 'дополнительный вес':
        vest(s, body)


def explosive(s, t, o, clap=False):
    """Row 44 «с отрывом ладоней» and row 54: down under control, then the push throws the body up and the palms leave the
    floor (for a clap they meet under the chest), and it lands on soft elbows."""
    # key frames of the loop: (time, share of the way down: below 0 above the top, palms lifted, clap)
    # Review v3 (E4): the landing used to sink to 0.38, rise back to the top in three frames and only then go down: a
    # bounce. Now the loop starts on the way down: the landing goes on, at one even pace, into the next descent.
    if clap:
        # a higher throw (0.4 of the way over the top) and the palms meet in front of the chest, held two frames
        keys = ((0.0, EXPLODE_DOWN0, 0.0, 0.0), (8 / 28, 1.0, 0.0, 0.0), (10 / 28, 1.0, 0.0, 0.0),
                (13.5 / 28, 0.0, 0.0, 0.0), (15.5 / 28, -CLAP_THROW, 0.07, 1.0), (17 / 28, -CLAP_THROW, 0.07, 1.0),
                (18.5 / 28, -0.15, 0.03, 0.0), (19.5 / 28, EXPLODE_LAND, 0.0, 0.0), (1.0, EXPLODE_DOWN0, 0.0, 0.0))
    else:
        keys = ((0.0, EXPLODE_DOWN0, 0.0, 0.0), (8 / 28, 1.0, 0.0, 0.0), (10 / 28, 1.0, 0.0, 0.0),
                (14 / 28, 0.0, 0.0, 0.0), (16 / 28, -0.25, 0.07, 0.0), (18 / 28, -0.12, 0.035, 0.0),
                (19.5 / 28, EXPLODE_LAND, 0.0, 0.0), (1.0, EXPLODE_DOWN0, 0.0, 0.0))
    down, lift, together = [smooth(keys, t, k) for k in (1, 2, 3)]
    lift = max(0.0, lift)
    together = max(0.0, min(1.0, together))
    body, legs, arms, hands, (top, low), _ = press_up(t, o, phase=down)
    # review 4: lifted 0.07 while the shoulders rose ~0.1 the arms could not reach and one palm stayed down; the
    # palms ride up with the shoulders (the arms as at the top) and a little more, so both leave the mat together
    rise = model_shoulder(body, 1.0)[1] - model_shoulder(press_up(t, o, phase=0.0)[0], 1.0)[1]
    lift = max(0.0, rise) + lift
    chest = body.at(NIPPLES, CHEST_SKIN['prone'])
    for side, sign in SIDES:
        x, y, z = hands[sign]
        # the clap: the palms come in and up to meet CLAP_UNDER under the chest (review v3: they met at the mat)
        clap_at = (chest[0], max(y + lift, chest[1] - CLAP_UNDER), sign * CLAP_HALF)
        point = lerp3((x, y + lift, z), clap_at, together)
        facing = norm((0.0, -1.0 + together, -sign * together))
        arm = palm(point, sign, (1.0, 0.0, 0.15 * (1.0 - together)), ELBOWS['обычная'])
        arm['palm'] = facing
        arm['curl'] = 0.3 * (1.0 - together)
        if clap:
            # round 191 (54, «пальцы должны быть расставлены и касаться пола»): on the mat the fingers lie flat (no curl)
            # and spread ('together' 0: the model's own rest spread; battery gathers them 0.85 unless told), pointing a
            # little out; on the way to the clap they close
            arm['fingers'] = norm((1.0, 0.0, sign * CLAP_FINGERS_OUT * (1.0 - together)))
            arm['curl'] = 0.0
            arm['together'] = 0.85 * together
        arms[side] = arm
    figure(s, body, legs, arms)
    mat_under(s, press_up(0.0, o, phase=0.0)[0], legs, hands)


def smooth(keys, t, k):
    """A value through the key frames of a loop, with no stop at the keys (a cubic through its neighbours)."""
    n = len(keys) - 1                       # the last key is the first one again
    for i in range(n):
        t0, t1 = keys[i][0], keys[i + 1][0]
        if t0 <= t <= t1:
            break
    p = lambda j: keys[j % n][k] if j >= 0 else keys[n + j][k]
    tt = lambda j: keys[j % n][0] + (j // n) if j >= 0 else keys[n + j][0] - 1.0
    v0, v1, vm, vp = p(i), p(i + 1), p(i - 1), p(i + 2)
    tm, tp = tt(i - 1), tt(i + 2)
    u = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
    m0 = (v1 - vm) / (t1 - tm) * (t1 - t0)
    m1 = (vp - v0) / (tp - t0) * (t1 - t0)
    if v0 == v1:
        m0 = m1 = 0.0                       # a hold stays a hold
    h00, h10, h01, h11 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
    return h00 * v0 + h10 * m0 + h01 * v1 + h11 * m1


# ---------------------------------------------------------------------------------------------- equipment
def cross_bench(s, x, top=0.44, half=0.55, deep=0.15):
    """A flat bench standing across the body: the cushion along z, a beam under it, two legs with feet along x."""
    s.box((x - deep, top - 2 * PAD, -half), (x + deep, top, half), 'pad')
    frame = s.fresh()
    s.beam((x, top - 0.09, -half + 0.08), (x, top - 0.09, half - 0.08), 0.06, depth=0.06, mat='frame', obj=frame)
    for z in (-half + 0.1, half - 0.1):
        s.beam((x, top - 0.09, z), (x, 0.03, z), 0.05, mat='frame', obj=frame)
        s.beam((x - 0.22, 0.03, z), (x + 0.22, 0.03, z), 0.06, depth=0.05, mat='frame', obj=frame)


def stand(s, centre):
    """A push-up stand (parallette): a handle along x on two slanted legs and a foot bar."""
    x, y, z = centre
    frame = s.fresh()
    s.tube((x - 0.075, y, z), (x + 0.075, y, z), BAR, 'knurl', obj=frame)
    for way in (1.0, -1.0):
        s.beam((x + way * 0.075, y, z), (x + way * 0.13, MAT + 0.02, z), 0.03, mat='frame', obj=frame)
    s.beam((x - 0.16, MAT + 0.015, z), (x + 0.16, MAT + 0.015, z), 0.035, depth=0.03, mat='frame', obj=frame)


def anchor_frame(s, x, top, half=0.55):
    """A strap frame beyond the head: two uprights on floor feet and the crossbar between their tops."""
    frame = s.fresh()
    for sign in (1.0, -1.0):
        s.beam((x, 0.03, sign * half), (x, top + 0.03, sign * half), 0.06, mat='frame', obj=frame)
        s.beam((x - 0.35, 0.03, sign * half), (x + 0.35, 0.03, sign * half), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((x, top, -half - 0.03), (x, top, half + 0.03), 0.06, mat='frame', obj=frame)


def strap(s, ring, anchor):
    s.beam(ring, anchor, 0.032, depth=0.004, up=(1.0, 0.0, 0.0), mat='pad')


# ---------------------------------------------------------------------------------------------- the rows
def raised_hands(s, t, o):
    """Row 48: the hands on a bench across the body."""
    top_of = 0.44
    body, legs, arms, hands, _, _ = press_up(t, o, base=top_of, feet=MAT, hand_y=top_of + PALM_Y - BENCH_PALM_DROP)
    figure(s, body, legs, arms)
    cross_bench(s, hands[1.0][0] + 0.02, top_of)
    floor_mat(s, min(leg['ankle'][0] for leg in legs.values()) - MAT_PAST, hands[1.0][0] - 0.25)


def wider(o):
    """Rows 47, 49 «широкая»: from their views 0.36 read as the usual width (review 6); further out, elbows flared."""
    return {'half': ROW_WIDE, 'pole': ROW_WIDE_POLE} if o.get('Постановка рук') == 'широкая' else {}


ROW_WIDE = 0.46
ROW_WIDE_POLE = (-0.55, 0.3, 1.0)


def raised_feet(s, t, o):
    """Row 49: the toes on a bench across the body, the hands on the floor."""
    top_of = 0.44
    body, legs, arms, hands, _, _ = press_up(t, o, base=MAT, feet=top_of, clear=CLEAR + 0.05, **wider(o))
    figure(s, body, legs, arms)
    cross_bench(s, -0.09, top_of)                    # the balls of the feet near its front edge, the shins clear of it
    floor_mat(s, legs['r']['ankle'][0] + 0.3, hands[1.0][0] + MAT_PAST + 0.1)


def bar_rack(s, t, o):
    """Row 47: the hands on a bar fixed in a rack, the body slanting up to it."""
    height = 0.9
    def reach(body, way):
        return 0.965 * reach_along(body, way)
    body, legs, _, hands, _, _ = press_up(t, o, hand='bar', base=height, level=height, clear=0.035, at_chest=True,
                                          hand_y=height, reach=reach, **wider(o))
    pole = wider(o).get('pole') or ELBOWS.get(o.get('Постановка рук', 'обычная'))
    arms = {side: fist(hands[sign], (0.0, 0.0, 1.0), (0.55, 1.0, 0.0), (pole[0], pole[1], sign * pole[2])) for side, sign in SIDES}
    figure(s, body, legs, arms)
    x = hands[1.0][0]
    s.barbell((x, height, 0.0), half=0.95, plate_at=0.8, radius=0.0)
    bench_rack(s, x - 0.035, height, z=0.75, hook=height - BAR - 0.02)      # posts wide: clear of the hips in view          # the bar lies in the J-hooks
    floor_mat(s, min(leg['ankle'][0] for leg in legs.values()) - MAT_PAST, x - 0.5)


# Round 191 (50, «локти и предплечья должны быть в одной плоскости и предплечья не должны сильно в стороны уходить»): the
# elbows looked out 0.6 and the handles stood 0.27 out, so at the bottom the forearms splayed out from the handles.
# Handles nearer shoulder width and the elbows straight back: seen from behind the elbow stays over the handle.
PARALLETTE_HALF = 0.24
# With the handles under the shoulders at the bottom the arm folded to 146 deg; with them under the lower chest the
# forearm stands about upright under the elbow
PARALLETTE_AHEAD = -0.12
# Where the elbow looks. Tried round it by battery, the elbow flipped 5-12 cm inside or outside the handle from frame to
# frame for any pole (0.15 / 0.4 / 0.5 out); 'rack' 0 makes battery put it exactly where the pole says (no search)
PARALLETTE_POLE = (-1.0, 0.5, 0.3)


def parallettes(s, t, o):
    """Row 50: neutral grip on two push-up stands; the deeper range takes the chest below the handles."""
    height = MAT + 0.13
    deep = o.get('Амплитуда') == 'увеличенная'
    def reach(body, way):
        return 0.965 * reach_along(body, way)
    kw = dict(hand='bar', base=height, level=height, clear=-0.02 if deep else 0.06, hand_y=height, reach=reach, half=PARALLETTE_HALF,
              ahead=PARALLETTE_AHEAD)
    body, legs, _, hands, _, _ = press_up(t, o, **kw)
    arms = {side: fist(hands[sign], (1.0, 0.0, 0.0), (0.0, 0.25, sign), PARALLETTE_POLE[:2] + (sign * PARALLETTE_POLE[2],),
                       rack=0.0) for side, sign in SIDES}
    figure(s, body, legs, arms)
    for sign in (1.0, -1.0):
        stand(s, hands[sign])
    mat_under(s, press_up(0.0, o, **kw)[0], legs, hands)


def rings(s, t, o):
    """Row 51: the hands on the handles of suspension straps; from the toes or from the knees."""
    kneel = o.get('Вариант') == 'с колен'
    height = 0.3 if kneel else 0.42
    def reach(body, way):
        return 0.965 * reach_along(body, way)
    kw = dict(hand='bar', base=height, level=height, clear=0.0, kneel=kneel, at_chest=True, hand_y=height, reach=reach,
              half=0.27)
    body, legs, _, hands, _, _ = press_up(t, o, **kw)
    arms = {side: fist(hands[sign], (0.0, 0.0, 1.0), (0.3, 1.0, 0.0), RINGS_POLE[:2] + (sign * RINGS_POLE[2],)) for side, sign in SIDES}
    figure(s, body, legs, arms)
    # review 176: the straps hang straight down from a crossbar right over the hands (a suspension trainer: the hands
    # under the anchor), a little outside the hands so that they pass outside the tucked elbows
    post = hands[1.0][0]
    for sign in (1.0, -1.0):
        top = (post, RINGS_TOP - 0.03, sign * (hands[1.0][2] + STRAP_OUT))
        ring = d_handle(s, hands[sign], (0.0, 0.0, 1.0), norm(sub(top, hands[sign])))
        strap(s, ring, top)
    anchor_frame(s, post, RINGS_TOP, half=RINGS_FRAME_HALF)
    mat_under(s, press_up(0.0, o, **kw)[0], legs, hands)


def wall(s, t, o):
    """Row 46: standing, the hands on a wall at the height of the chest, the body straight from the heels."""
    width = o.get('Постановка рук', 'обычная')
    half = HANDS[width]
    pole = ELBOWS[width]
    phase = rep(t)
    feet = {side: planted(0.0, 0.11, sign) for side, sign in SIDES}
    pivot = (0.0, feet['r']['ankle'][1], 0.0)
    line = 0.845
    body_of = lambda rise: plank(pivot, rise, line)
    low_rise = 62.0
    low = body_of(low_rise)
    skin = low.at(NIPPLES, CHEST_SKIN['standing'])
    wall_x = skin[0] + WALL_GAP
    hand_y = model_shoulder(low, 1.0)[1] - 0.03
    hands = {sign: (wall_x - PALM_Y, hand_y, sign * half) for _, sign in SIDES}
    top_rise = solve(lambda rise: length(sub(model_shoulder(body_of(rise), 1.0), hands[1.0])) - STRAIGHT * REACH_PALM, low_rise, 89.0)
    body = body_of(lerp(top_rise, low_rise, phase))
    arms = {side: {'hand': hands[sign], 'pole': (pole[0] * 0.4, -1.0, sign * pole[2]), 'palm': (1.0, 0.0, 0.0),
                   'fingers': norm((0.0, 1.0, -sign * 0.15)), 'planted': True, 'placed': True} for side, sign in SIDES}
    figure(s, body, feet, arms, head=0.6)          # the head a little up off the line of the trunk: the face clear of the wall
    s.box((wall_x, 0.0, -0.45), (wall_x + 0.1, 1.75, 0.45), 'frame', bias=-0.8)      # narrow: seen past its edge


def bench_dips(s, t, o):
    """Row 58 «Обратные отжимания»: the hands on the edge of a bench behind the pelvis, the feet on the floor, the
    pelvis goes down in front of the bench as the elbows bend back."""
    phase = rep(t)
    top_of, bench_x = 0.44, -0.3
    edge = bench_x + 0.15
    hands = {sign: (edge - DIP_PALM_BACK, top_of + PALM_Y - BENCH_DIP_DROP, sign * 0.21) for _, sign in SIDES}
    # the pelvis is off the edge, in front of the bench: the trunk upright, the shoulders well ahead of the hands
    lean_top, lean_low = 2.0, 6.0
    lean = lerp(lean_top, lean_low, phase)

    def trunk(ahead, distance, lean):
        """The trunk whose model shoulders are `ahead` of the hands and `distance` from them."""
        probe = Body((0.0, 0.0, 0.0), lean)
        at = model_shoulder(probe, 1.0)
        dz = at[2] - hands[1.0][2]
        rise = math.sqrt(max(0.0, distance * distance - ahead * ahead - dz * dz))
        shoulder = (hands[1.0][0] + ahead, hands[1.0][1] + rise, at[2])
        return Body(sub(shoulder, at), lean)

    top = trunk(DIP_AHEAD[0], DIP_TOP_SHARE * REACH_PALM, lean_top)
    low = trunk(DIP_AHEAD[1], 0.40, lean_low)
    body = Body(tuple(lerp(top.pelvis[k], low.pelvis[k], phase) for k in range(3)), lean)
    feet = {side: planted(0.62, 0.13, sign) for side, sign in SIDES}
    for side in feet:
        feet[side]['pole'] = (1.0, 0.6, 0.0)
    arms = {side: palm(hands[sign], sign, (1.0, 0.0, 0.0), (-1.0, 0.15, 0.2)) for side, sign in SIDES}
    for side, sign in SIDES:
        arms[side]['curl'] = -sign * DIP_CURL      # the fingers bend down over the front edge (review v3: they stuck out level)
    figure(s, body, feet, arms, head=0.6)
    cross_bench(s, bench_x, top_of)


def archer(s, t, o):
    """Row 52: wide hands; the body goes down toward one hand, that elbow bends and the other arm stays straight out to
    the side; then up to the middle and down toward the other hand (two repetitions in the loop)."""
    half = 0.5
    turn = 1.0 if t < 0.5 else -1.0
    phase = rep((2.0 * t) % 1.0)
    legs, pivot = toes(MAT, 70.0, z=0.17)
    body_of = lambda rise, shift=0.0: Body(add(plank(pivot, rise, leg_line(legs, pivot, rise, shift)).pelvis, (0.0, 0.0, shift)), 90.0 - rise)
    low = solve(lambda rise: chest_y(body_of(rise)) - MAT - CLEAR - 0.02, -20.0, 60.0)
    x = model_shoulder(body_of(low), 1.0)[0] - 0.01
    hands = {sign: (x, MAT + PALM_Y - ARCHER_PALM_DROP, sign * half) for _, sign in SIDES}
    straight = STRAIGHT * REACH_PALM
    top = solve(lambda rise: length(sub(model_shoulder(body_of(rise), 1.0), hands[1.0])) - straight, low, 70.0)
    rise = lerp(top, low, phase)
    # the far arm stays straight: the trunk goes toward the near hand as far as that arm lets it
    far = -turn
    shift = solve(lambda d: length(sub(model_shoulder(body_of(rise, turn * d), far), hands[far])) - straight, 0.0, 0.4)
    body = body_of(rise, turn * shift)
    arms = {side: palm(hands[sign], sign, (1.0, 0.0, 0.5), (-0.9, 0.3, 0.9)) for side, sign in SIDES}
    figure(s, body, legs, arms)
    mat_under(s, body_of(top), legs, hands)


def one_arm(s, t, o):
    """Row 53: the feet wide, the working hand under the chest near its middle, the other hand on the small of the back."""
    phase = rep(t)
    legs, pivot = toes(MAT, 68.0, z=0.36)
    shift = 0.04
    body_of = lambda rise: Body(add(plank(pivot, rise, leg_line(legs, pivot, rise, shift)).pelvis, (0.0, 0.0, shift)), 90.0 - rise)
    low = solve(lambda rise: chest_y(body_of(rise)) - MAT - CLEAR - 0.03, -20.0, 60.0)
    x = model_shoulder(body_of(low), 1.0)[0] - 0.03
    hand = (x, MAT + PALM_Y, 0.12)
    top = solve(lambda rise: length(sub(model_shoulder(body_of(rise), 1.0), hand)) - STRAIGHT * REACH_PALM, low, 70.0)
    body = body_of(lerp(top, low, 0.85 * phase))
    back = body.at(0.16, -BACK_LOW, 0.0)
    arms = {'r': palm(hand, 1.0, (1.0, 0.0, -0.2), (-1.0, 0.3, 0.6)),
            'l': {'hand': back, 'pole': (-0.3, 0.4, -1.0), 'palm': (0.0, 1.0, 0.0), 'fingers': (0.0, 0.0, 1.0), 'placed': True, 'curl': 0.5}}
    figure(s, body, legs, arms)
    mat_under(s, body_of(top), legs, {1.0: hand})


def side_plank(s, t, o):
    """Row 60: a push-up, then the body turns about its long axis onto one hand into a side plank with the other arm up to
    the ceiling, and back; the next repetition turns to the other side (two in the loop). The trunk turns as one piece
    (pose key 'roll', the spine not bent), the feet roll onto their edges where they stand."""
    half = SIDE_FRAMES
    turn = 1.0 if t < 0.5 else -1.0                    # +1: the left hand holds, the right side goes up
    u = ((2.0 * t) % 1.0) * half
    keys = SIDE_KEYS
    if u < keys[0]:
        phase, part = ease(u / keys[0]), 0.0
    elif u < keys[1]:
        phase, part = 1.0, 0.0
    elif u < keys[2]:
        phase, part = 1.0 - ease((u - keys[1]) / (keys[2] - keys[1])), 0.0
    elif u < keys[3]:
        phase, part = 0.0, ease((u - keys[2]) / (keys[3] - keys[2]))
    elif u < keys[4]:
        phase, part = 0.0, 1.0
    else:
        phase, part = 0.0, 1.0 - ease((u - keys[4]) / (half - keys[4]))
    roll = turn * 90.0 * part
    hold, free = -turn, turn                             # signs of the holding hand and of the free one
    width = 0.25
    legs0, pivot = toes(MAT, 70.0)
    axis = (1.0, 0.0, 0.0)
    legs = {}
    for side, sign in SIDES:
        leg = legs0[side]
        ball = add(add(leg['ankle'], mul(leg['toe'], BALL)), mul(leg['sole'], -ANKLE_HEIGHT))
        toe, sole = turn_about(leg['toe'], axis, -roll), turn_about(leg['sole'], axis, -roll)
        ankle = add(add(ball, mul(toe, -BALL)), mul(sole, ANKLE_HEIGHT))
        ankle = (ankle[0], max(ankle[1], MAT + EDGE_UP * abs(math.sin(math.radians(roll)))), ankle[2])
        legs[side] = {'ankle': ankle, 'toe': toe, 'sole': sole, 'ground': (0.0, 1.0, 0.0), 'pole': turn_about(KNEECAP, axis, -roll)}

    def body_of(rise, shift=0.0, roll=0.0, legs=legs):
        return Body(add(plank(pivot, rise, leg_line(legs, pivot, rise, shift, roll=roll)).pelvis, (0.0, 0.0, shift)), 90.0 - rise)

    def shoulder(body, sign, roll):
        front, across = rolled(body, roll)
        lift = ROLL_UP * math.sin(math.radians(roll))           # (along `across` that is up, whichever side turns up)
        return add(add(body.at(SHOULDER_UP), mul(front, SHOULDER_FRONT)), mul(across, sign * SHOULDER_SIDE + lift))

    # the hands, the top and the bottom from the feet as they stand flat: from the rolled feet of the frame the hands slid
    # under the turn (review 176) and the mat with them
    plain = lambda rise: body_of(rise, legs=legs0)
    low = solve(lambda rise: chest_y(plain(rise)) - MAT - CLEAR, -20.0, 60.0)
    x = shoulder(plain(low), 1.0, 0.0)[0] - 0.01
    hands = {sign: (x, MAT + PALM_Y, sign * width) for _, sign in SIDES}
    straight = STRAIGHT * REACH_PALM
    top = solve(lambda rise: length(sub(shoulder(plain(rise), 1.0, 0.0), hands[1.0])) - straight, low, 70.0)
    if part == 0.0:
        body = plain(lerp(top, low, phase))
    else:
        # the trunk comes over the holding hand as it turns; it rises until that arm is straight again
        shift = (hands[hold][2] - SHOULDER_FRONT * turn) * math.sin(math.radians(abs(roll)))
        rise = solve(lambda r: length(sub(shoulder(body_of(r, shift, roll), hold, roll), hands[hold])) - straight, top - 15.0, 75.0)
        body = body_of(rise, shift, roll)
    arms = {}
    for side, sign in SIDES:
        arm = palm(hands[sign], sign, (1.0, 0.0, 0.15), (-0.9, 0.3, 0.9))
        if sign == free and part > 0.0:
            # the free hand comes off the floor and swings out and up to straight over its shoulder, the palm to the front
            at = shoulder(body, sign, roll)
            start = sub(hands[sign], at)
            # swing in the trunk's own cross-section, from under the chest to straight out of the side that turns up
            # (a blend of down and up passes through zero and flips the arm in one frame)
            front, across = rolled(body, roll)
            across = mul(across, sign)
            dot = lambda a, b: a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
            start_angle = math.atan2(dot(start, across), dot(start, front))
            angle = lerp(start_angle, math.pi / 2.0, part)
            reach = max(length(start), 1e-6)
            along = sub(start, add(mul(front, dot(start, front)), mul(across, dot(start, across))))
            across_share = lerp(math.hypot(dot(start, front), dot(start, across)) / reach, 1.0, part)
            way = norm(add(mul(add(mul(front, math.cos(angle)), mul(across, math.sin(angle))), across_share), mul(along, (1.0 - part) / reach)))
            far = lerp(min(length(start), straight), 0.95 * REACH_PALM, part)
            arm = {'hand': add(at, mul(way, far)), 'pole': norm(lerp3((-0.9, 0.3, sign * 0.9), (-1.0, 0.0, 0.0), part)),
                   'palm': norm(lerp3((0.0, -1.0, 0.0), front, part)), 'fingers': norm(lerp3((1.0, 0.0, sign * 0.15), (0.2, 1.0, 0.0), part)),
                   'placed': True, 'curl': 0.3}
        elif sign == hold:
            arm['pole'] = norm(lerp3(arm['pole'], (-1.0, 0.3, 0.0), part))
        arms[side] = arm
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 1.0, 'spine': 0.0, 'roll': roll, 'legs': straight_knees(body, legs, True), 'arms': arms})
    mat_under(s, plain(top), legs0, hands, SIDE_MAT_PAST)


def straight_legs(s, t, o):
    """Row 44: from the toes; with extra weight in a vest, or explosive with the palms leaving the floor."""
    if o.get('Нагрузка') == 'с отрывом ладоней':
        explosive(s, t, o)
    else:
        floor(s, t, o)


# Diamond (56), review 176: the hands met at 0.06 (fingers of one over the other, pressed into the mat) and at the
# bottom the forearm went into the chest: the palms a little further apart (index fingers and thumbs touching), the
# elbows a little more out, the chest stops higher over the hands. Package E3: at the bottom the forearm could not turn
# a flat palm that far in (12-20 deg short of the pronation limit at every elbow turn; the loop forced a turn and the
# hands sank 2.8-4.5 cm into the mat): the palms rolled 20 deg about the fingers onto their thumb edge -> every frame
# costs ~0 at turn 0, CHOICE 0 (probes w-E3/probe/r1..r3)
DIAMOND = {'half': 0.09, 'at_chest': True, 'fingers': (1.0, 0.0, -0.5), 'pole': (-1.0, 0.3, 0.6), 'clear': CLEAR + 0.03,
           'palm_roll': 20.0}

# Rows 50, 51 (review 176, «кадр чуть сзади»): a side view turned 35 deg toward the feet and 20 above: the back, both
# working arms, the stands / the vertical straps (sheet w-E3/st-a.jpg: -20 / -35 / -50; -50 hides the far arm)
BEHIND_VIEW = (-35.0, 20.0)

CLIPS = {
    44: (straight_legs, {}, 38.0),
    45: (floor, {'kneel': True}, 38.0),
    46: (wall, {}, (8.0, 10.0)),                    # nearly side-on, a little from the front: chest, arms, the wall edge
    47: (bar_rack, {}, (38.0, 35.0)),             # from higher: the near upright stands below the legs, not over them
    48: (raised_hands, {}, 38.0),
    49: (raised_feet, {}, 38.0),
    50: (parallettes, {}, BEHIND_VIEW),
    51: (rings, {}, BEHIND_VIEW),
    52: (archer, {}, (45.0, 5.0), 56),             # low, from the head side: chest, the bent arm and the straight one (from 24 up the back hid them)
    53: (one_arm, {}, 38.0),
    54: (explosive, {'clap': True}, 38.0),
    55: (floor, {'hand': 'tips', 'depth': 0.7}, 38.0),
    56: (floor, DIAMOND, (30.0, 15.0)),                 # low and side-on: the hands together under the chest still show at the bottom
    57: (floor, {'ahead': KOREAN_AHEAD, 'fingers': (-1.0, 0.0, 0.45), 'pole': (-1.0, 0.2, 0.25), 'depth': KOREAN_DEPTH},
         (15.0, 10.0)),                                  # nearly side-on: the palms by the waist read
    58: (bench_dips, {}, (0.0, 10.0)),             # side-on: the pelvis reads in front of the edge
    59: (floor, {'hand': 'fist', 'level': MAT + FIST_Y - PALM_Y, 'pole': FIST_POLE, 'ahead': FIST_AHEAD}, 38.0),
    60: (side_plank, {}, (-10.0, 20.0), 2 * SIDE_FRAMES),  # side-on, a little from the feet: both planks full length (at 65 the figure was small, legs heaped)
}
