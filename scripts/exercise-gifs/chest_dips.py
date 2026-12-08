"""Dips (sheet rows 61-66): the hands on two bars, the body goes down between them as the elbows bend back; the same on
an assisted machine, over a straight bar, on rings; push-ups with the elbows at the sides and in a handstand."""
import math

from rig import add, sub, mul, norm, length, lerp, lerp3, rep, Body, swing, SIDES
from chest_kit import (fist, flat_palm, bent_reach, model_shoulder, cable, pulley, SHOULDER_UP, SHOULDER_SIDE, SHOULDER_FRONT,
                       SHOULDER_FRONT_BEND, spine_bend, REACH_FIST, REACH_PALM, CHEST_SKIN, NIPPLES)
from chest_pushup import plank, solve, LEG_LINE, CLEAR, PALM_Y, STRAIGHT, FOOT_PITCH, KNEECAP, straight_knees
from rig import BALL, ANKLE_HEIGHT
import kit

BARS = 1.22                  # the tops of the bars over the floor
HALF = 0.26                  # from the middle to each bar
LEANS = {'наклон вперёд': 26.0, 'вертикально': 6.0}
# where the elbows look: out a little with the trunk forward, back along the sides with it upright (the sheet)
ELBOWS_OUT = {'наклон вперёд': 0.2, 'вертикально': 0.05}


def trunk_from(shoulders, lean, spine=None):
    """The trunk whose model shoulders have their middle at `shoulders`."""
    probe = Body((0.0, 0.0, 0.0), lean)
    front = SHOULDER_FRONT - SHOULDER_FRONT_BEND * spine_bend(lean, spine)
    at = probe.at(SHOULDER_UP, front)
    return Body(sub(shoulders, at), lean)


def parallel_bars(s, x0=-0.45, x1=0.6):
    frame = s.fresh()
    for sign in (1.0, -1.0):
        z = sign * HALF
        s.tube((x0, BARS - 0.02, z), (x1, BARS - 0.02, z), 0.022, 'steel', obj=frame)
        for x in (x0 + 0.06, x1 - 0.06):
            s.beam((x, BARS - 0.04, z), (x, 0.03, z + sign * 0.05), 0.05, mat='frame', obj=frame)
        s.beam((x0 - 0.05, 0.03, z + sign * 0.05), (x1 + 0.05, 0.03, z + sign * 0.05), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((x0 + 0.06, 0.03, -HALF - 0.05), (x0 + 0.06, 0.03, HALF + 0.05), 0.06, depth=0.05, mat='frame', obj=frame)
    return frame


def dip_path(phase, grip, half, lean, top_bend=None, low_bend=92.0, ahead=(0.02, 0.06)):
    """Middle of the model's shoulders over hands at height `grip`, `half` out to each side: at the top the arms all but
    straight, at the bottom the elbows bent `low_bend`; the shoulders go forward of the hands as the trunk leans."""
    dz = half - SHOULDER_SIDE

    def shoulders_at(distance, forward):
        rise = math.sqrt(max(0.0, distance * distance - dz * dz - forward * forward))
        return (forward, grip + rise, 0.0)
    top = shoulders_at(1.01 * REACH_FIST if top_bend is None else bent_reach(top_bend), ahead[0] + 0.002 * lean)
    low = shoulders_at(bent_reach(low_bend), ahead[1] + 0.004 * lean)
    return (lerp(top[0], low[0], phase), lerp(top[1], low[1], phase), 0.0)


def belt_plate(s, body, phase):
    """A dipping belt: round the waist, a chain from its front, the plate hanging between the thighs, its face sideways."""
    ring = [(body.at(0.13, 0.012 + 0.128 * math.cos(i * math.pi / 8), 0.178 * math.sin(i * math.pi / 8)), 0.026) for i in range(16)]
    s.blob(ring, 'pad', 0.32)
    hook = body.at(0.1, 0.165)
    s.rod(body.at(0.13, 0.15, 0.03), body.at(0.13, 0.15, -0.03), 0.012, 'steel')
    plate = (hook[0] - 0.02, body.pelvis[1] - PLATE_DROP, 0.0)
    s.rod(hook, add(plate, (0.0, 0.03, 0.0)), 0.007, 'steel', 0.3)
    s.rod(add(plate, (0.0, 0.03, -0.04)), add(plate, (0.0, 0.03, 0.04)), 0.01, 'steel')
    s.disc(plate, (0.0, 0.0, 1.0), PLATE, bias=0.0, thick=0.04)


PLATE, PLATE_DROP = 0.15, 0.36        # plate radius; its middle under the hip joints


def dips(s, t, o):
    position = o.get('Положение корпуса', 'наклон вперёд')
    lean = LEANS[position]
    weighted = o.get('Нагрузка') == 'дополнительный вес'
    phase = rep(t)
    hands = {sign: (0.0, BARS - 0.02, sign * HALF) for _, sign in SIDES}
    body = trunk_from(dip_path(phase, BARS - 0.02, HALF, lean), lean + 6.0 * phase)
    out = ELBOWS_OUT[position]
    arms = {side: fist(hands[sign], (1.0, 0.0, 0.0), (0.0, 0.0, sign), (-1.0, -0.1, sign * out)) for side, sign in SIDES}
    # with the belt the thighs part to let the plate hang between them
    legs = {side: swing(body.hip(sign), -12.0 + 4.0 * phase, 55.0, sign, abduct=9.0 if weighted else 0.0, point=25.0)
            for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.5, 'legs': legs, 'arms': arms})
    parallel_bars(s)
    if weighted:
        belt_plate(s, body, phase)


# ---------------------------------------------------------------------------------------------- assisted dip machine
KNEE_PAD = 0.032             # from the line of the shin to the top of the knee pad under it


def gravitron(s, t, o):
    """Dips on the assisted machine: the knees on a pad that a counterweight pushes up; the pad rides with the body."""
    position = o.get('Положение корпуса', 'наклон вперёд')
    lean = LEANS[position]
    phase = rep(t)
    hands = {sign: (0.0, BARS - 0.02, sign * HALF) for _, sign in SIDES}
    body = trunk_from(dip_path(phase, BARS - 0.02, HALF, lean), lean + 6.0 * phase)
    out = ELBOWS_OUT[position]
    arms = {side: fist(hands[sign], (1.0, 0.0, 0.0), (0.0, 0.0, sign), (-1.0, -0.1, sign * out)) for side, sign in SIDES}
    # kneeling: the thighs down under the hips, the shins level behind on the pad
    legs = {side: swing(body.hip(sign), -6.0, 90.0, sign, point=30.0) for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.5, 'legs': legs, 'arms': arms})
    knee = max(legs[side]['knee'][0] for side in legs)
    ankle = min(legs[side]['ankle'][0] for side in legs)
    pad_top = min(legs['r']['knee'][1], legs['r']['ankle'][1]) - KNEE_PAD
    assist_machine(s, knee, ankle, pad_top, phase)


# Review 176: the athlete FACES the tower, as on a real assisted dip/chin machine and as the owner corrected it on the
# back sheet (back_pullup.grav_machine): the uprights and the stack in front of him, the dip handles on arms from the
# tower toward him, the knee-pad lever from a carriage on the uprights toward him. (It used to stand behind his back.)
DIP_TOWER = 0.66             # the uprights this far in front of the hands: clear of the head leaning forward
DIP_TOWER_HALF = 0.36
DIP_TOWER_TOP = 1.9


def assist_machine(s, knee_x, ankle_x, pad_top, phase):
    tower, half, high = DIP_TOWER, DIP_TOWER_HALF, DIP_TOWER_TOP
    frame = s.fresh()
    for sign in (1.0, -1.0):
        z = sign * half
        s.beam((tower, 0.03, z), (tower, high, z), 0.07, mat='frame', obj=frame)                        # upright
        s.beam((-0.62, 0.03, z), (tower + 0.42, 0.03, z), 0.08, depth=0.05, mat='frame', obj=frame)     # skid
        # the dip handle on an arm from the upright toward the athlete; he holds its back part
        s.beam((tower, BARS + 0.06, z), (0.24, BARS - 0.02, sign * HALF), 0.05, mat='frame', obj=frame)
        s.tube((-0.18, BARS - 0.02, sign * HALF), (0.26, BARS - 0.02, sign * HALF), 0.016, 'knurl', obj=frame)
    s.beam((tower, high + 0.01, -half), (tower, high + 0.01, half), 0.07, mat='frame', obj=frame)
    s.beam((tower, 0.03, -half), (tower, 0.03, half), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((-0.62, 0.03, -half), (-0.62, 0.03, half), 0.07, depth=0.05, mat='frame', obj=frame)
    # the knee pad: a carriage on the uprights, a lever from it toward the athlete, the pad under the knees and shins
    rail = s.fresh()
    s.beam((tower, pad_top - 0.07, -half), (tower, pad_top - 0.07, half), 0.06, mat='prop', obj=rail)
    s.beam((tower, pad_top - 0.07, 0.0), (knee_x + 0.02, pad_top - 0.07, 0.0), 0.06, mat='prop', obj=rail)
    s.pad((knee_x + 0.08, pad_top - 0.035, 0.0), (ankle_x - 0.04, pad_top - 0.035, 0.0), 0.2, 0.035)
    for sign in (1.0, -1.0):
        s.box((tower - 0.075, pad_top - 0.15, sign * half - 0.07), (tower + 0.05, pad_top - 0.03, sign * half + 0.07), 'prop')
    # the stack between the uprights, just behind them; its cable over a pulley under the top beam down to the carriage:
    # the pad going down lifts the stack
    stack = tower + 0.16
    kit.weight_stack(s, stack, 0.0, lift=0.04 + 0.18 * phase, height=1.6, wide=(0.0, 0.0, 1.0))
    wheel = (tower + 0.05, high - 0.08, 0.0)
    pulley(s, wheel, (0.0, 0.0, 1.0))
    s.beam((tower, high + 0.01, 0.0), (wheel[0], wheel[1] + 0.05, 0.0), 0.03, mat='frame')
    cable(s, (stack, 1.6, 0.0), (wheel[0] + 0.045, wheel[1], 0.0))
    cable(s, (wheel[0] - 0.045, wheel[1], 0.0), (wheel[0] - 0.045, pad_top - 0.04, 0.0))


# ---------------------------------------------------------------------------------------------- straight bar
BAR_Y = 1.2                  # a straight bar at about hip height of the support
BAR_HALF = 0.24              # the hands a little wider than the shoulders


# Review v3 (E4): at 52 / 0.32 the shoulders ended 1 cm BEHIND the bar and the bar sat at the upper belly (from the
# 30 deg camera: at the hips). Leaning further the chest comes over the bar, the shoulders ahead of it, the head well
# forward, the bar 2 cm higher up the trunk at the same elbow bend
BAR_LOW_LEAN = 39.0        # round 191: at the bottom the trunk leans this far (66 swung the hips back over the floor)
BAR_DROP = 0.17              # the pelvis goes this far straight down: elbows ~90, the bar just off the lower belly
BAR_BACK = 0.02              # and at most this far back
BAR_TOP_LIFT = 0.04          # the top over dip_path's: the over-bar fist reaches less, top_bend 24 gave elbows 44


def bar_pose(phase):
    """Review 176, rebuilt from the technique (straight bar dip: one bar in front of the hips, hands overhand about shoulder
    width; top: arms straight, the bar at the hips, the body leaning a little forward over it; down: the elbows bend back
    and a little out, the chest comes forward and down over the bar to the lower chest, the legs go a little forward to
    balance; up the same way). Round 176 moved the shoulders down to the bar on the lower chest; round 191 moves the
    whole body straight down instead (see below)."""
    lean = lerp(BAR_TOP_LEAN, BAR_LOW_LEAN, phase)
    top = dip_path(0.0, BAR_Y, BAR_HALF, 0.0, top_bend=24.0, ahead=(BAR_TOP_AHEAD, 0.0))
    top = add(top, (0.0, BAR_TOP_LIFT, 0.0))
    # Round 191 («таз не должен двигаться назад, таз и всё тело движется вниз и вверх»): the PELVIS is the mover now,
    # straight down from its top place (BAR_BACK at most behind it), the trunk leaning only a little more; the shoulders
    # go down and forward of the hands. (At 66 deg the hips swept 29 cm back and the bar came to the lower chest.)
    pelvis = trunk_from(top, BAR_TOP_LEAN).pelvis
    pelvis = add(pelvis, (-BAR_BACK * phase, -BAR_DROP * phase, 0.0))
    body = Body(pelvis, lean)
    legs = {side: swing(body.hip(sign), lerp(*BAR_THIGH, phase), lerp(*BAR_KNEE, phase), sign, point=25.0) for side, sign in SIDES}
    return body, legs, phase


BAR_TOP_LEAN = 25.0        # at the top the body leans a little forward over the bar (10 read upright from the side)
BAR_BOW = 0.03
BAR_TOP_AHEAD = 0.035        # the shoulders this far ahead of the hands at the top: the hips come to the bar (-0.02 left 9 cm)
BAR_THIGH = (2.0, 12.0)      # the thighs forward of straight down: a little at the top, a little more at the bottom
                             # (round 191: the legs go down with the pelvis, no swing; was 28 with the trunk at 66)
BAR_KNEE = (12.0, 28.0)      # the knees a little bent (was 45)


def straight_bar(s, t, o):
    body, legs, phase = bar_pose(rep(t))
    hands = {sign: (0.0, BAR_Y, sign * BAR_HALF) for _, sign in SIDES}
    # over the bar: the back of the hand forward and up, the elbows back and a little out
    arms = {side: fist(hands[sign], (0.0, 0.0, 1.0), (1.0, 0.4, 0.0), (-1.0, 0.0, sign * 0.3)) for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.5, 'legs': legs, 'arms': arms})
    frame = s.fresh()
    s.tube((0.0, BAR_Y, -0.62), (0.0, BAR_Y, 0.62), 0.0145, 'steel', obj=frame)
    for sign in (1.0, -1.0):
        s.beam((0.0, BAR_Y, sign * 0.62), (0.0, 0.03, sign * 0.62), 0.05, mat='frame', obj=frame)
        s.beam((-0.35, 0.03, sign * 0.62), (0.35, 0.03, sign * 0.62), 0.07, depth=0.05, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- rings
RINGS = 1.24                 # the hands in the rings
RING_HALF = 0.22             # close to the trunk (the sheet)
RING_R = 0.09                # the middle line of a ring
RING_TILT = 40.0             # the top of the ring leans out off the forearm, the strap runs outside the arm
FRAME_TOP = 2.4


def ring(s, hand, sign, obj):
    """A ring held at its lowest point, the rod of the fist along x; the strap from its top up to the frame."""
    a = math.radians(RING_TILT)
    up = (0.0, math.cos(a), sign * math.sin(a))
    centre = add(hand, mul(up, RING_R))
    points = [add(centre, add(mul((1.0, 0.0, 0.0), RING_R * math.sin(2 * math.pi * k / 16)), mul(up, -RING_R * math.cos(2 * math.pi * k / 16))))
              for k in range(17)]
    for a_, b_ in zip(points, points[1:]):
        s.tube(a_, b_, 0.014, 'prop', obj=obj)
    top = add(centre, mul(up, RING_R + 0.014))
    s.beam(top, (top[0], FRAME_TOP - 0.04, top[2]), 0.035, depth=0.004, mat='knurl', obj=obj)
    return top


def rings(s, t, o):
    phase = rep(t)
    lean = 12.0
    hands = {sign: (0.0, RINGS, sign * RING_HALF) for _, sign in SIDES}
    body = trunk_from(dip_path(phase, RINGS, RING_HALF, lean), lean + 8.0 * phase)
    arms = {side: fist(hands[sign], (1.0, 0.0, 0.0), (0.0, 0.0, sign), (-1.0, -0.1, sign * 0.1)) for side, sign in SIDES}
    legs = {side: swing(body.hip(sign), -12.0 + 4.0 * phase, 55.0, sign, point=25.0) for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.5, 'legs': legs, 'arms': arms})
    frame = s.fresh()
    tops = [ring(s, hands[sign], sign, frame) for _, sign in SIDES]
    wide = max(abs(top[2]) for top in tops) + 0.25
    for sign in (1.0, -1.0):
        s.beam((0.0, FRAME_TOP, sign * wide), (0.0, 0.03, sign * wide), 0.06, mat='frame', obj=frame)
        s.beam((-0.45, 0.03, sign * wide), (0.45, 0.03, sign * wide), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((0.0, FRAME_TOP, -wide), (0.0, FRAME_TOP, wide), 0.07, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- push-ups on the floor
ARMY_HALF = 0.2              # the palms under the shoulders (the sheet)
MAT = 0.012                  # an exercise mat under the whole body; it also keeps the heels off the picture's edge


def army_pushup(s, t, o):
    """Push-up with the palms under the shoulders and the elbows back along the sides (chest_pushup.pushup, other arms)."""
    phase = rep(t)
    pitch = math.radians(FOOT_PITCH)
    toe, sole = (math.cos(pitch), -math.sin(pitch), 0.0), (math.sin(pitch), math.cos(pitch), 0.0)
    legs, ankles = {}, {}
    for side, sign in SIDES:
        ball = (0.0, MAT, sign * 0.1)
        ankle = add(add(ball, mul(toe, -BALL)), mul(sole, ANKLE_HEIGHT))
        legs[side] = {'ankle': ankle, 'toe': toe, 'sole': sole, 'ground': (0.0, 1.0, 0.0), 'pole': KNEECAP}
        ankles[sign] = ankle
    ankle = (ankles[1.0][0], ankles[1.0][1], 0.0)
    chest = lambda rise: plank(ankle, rise).at(NIPPLES, CHEST_SKIN['prone'])[1] - MAT - CLEAR
    low_rise = solve(chest, -10.0, 40.0)
    hand_x = model_shoulder(plank(ankle, low_rise), 1.0)[0] - 0.04
    hands = {sign: (hand_x, MAT + PALM_Y, sign * ARMY_HALF) for _, sign in SIDES}
    reach = lambda rise: length(sub(model_shoulder(plank(ankle, rise), 1.0), hands[1.0])) - STRAIGHT * REACH_PALM
    top_rise = solve(reach, low_rise, 45.0)
    body = plank(ankle, lerp(top_rise, low_rise, phase))
    arms = {side: flat_palm(hands[sign], (1.0, 0.0, sign * 0.05), (-1.0, 0.35, sign * 0.3)) for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 1.0, 'legs': straight_knees(body, legs), 'arms': arms})
    s.pad((-0.55, MAT / 2, 0.0), (hand_x + 0.5, MAT / 2, 0.0), 0.32, MAT / 2)


# ---------------------------------------------------------------------------------------------- handstand push-up
# Upside down, facing out from a wall, the heels on it; the body is one straight line from the shoulders to the heels and
# slides down the wall as a rigid plank until the top of the head is on a mat between the hands, then back up.
from rig import HEAD_RADIUS
HS_HALF = 0.38               # the palms wide: ~2 widths of the shoulder joints (the reference: about 2 shoulders)
HS_WALL = 0.38               # the face of the wall, this far behind the line of the palms (the back's side): room for the head
HS_TOP = 0.94                # share of the palm reach from the model's real shoulder at the top: the arms straight
HS_BACK = 0.0                # at the top the shoulders this far behind the palms (toward the wall): over the hands
HS_FORWARD = -0.13           # at the bottom the shoulders this far in front of the palms (minus: behind, toward the wall):
                             # an overhead press upside down, the elbows over the palms and in front of the body, the head
                             # between the hands and a little behind their line
# Overhead the collarbone takes the model's shoulder toward the hands (debug TWISTS: 0.089 at the top, ~0.06 at the
# bottom). The shoulders are placed where the model really has them, the trunk that much further from the hands; the
# arms carry the amount as 'shrug' so that scan_miss measures the reach from the same shoulder.
HS_SHRUG = (0.089, 0.062)
HS_ELBOWS = (-1.0, 0.35, 1.0)  # elbows away from the wall (the chest's side) and out ~45 deg, as in the overhead press
HS_FINGERS = 0.5             # the fingers toward the wall (the wrist bent back 90 deg overhead), turned out this much
HS_FEET = 0.04               # the ankles this far off the middle: legs and feet together
MAT_TOP = 0.06               # a pad under the head: with it the elbows bend ~90 at the bottom
HEAD_DOWN = 0.002            # the model's crown sits this much lower than the pose's (REST: touch, not sunk)
HEEL_BACK = (0.04, 0.025)    # from the ankle to the back of the heel, top / bottom (the model's: REST shins ~0 on the wall)
HS_YAW, HS_TILT = -60.0, 14.0  # from the front, 30 deg off square and a little above: the elbows coming forward read (yaw 0: side-on, wall on the right; -90: square)


def hs_trunk(real, shrug, heel_back):
    """The trunk whose model shoulders are at `real`, leaning so that the heels of the straight legs touch the wall."""
    shoulders = sub(real, mul(norm(sub((0.0, PALM_Y, 0.0), real)), shrug))

    def heel(lean):
        body = trunk_from(shoulders, lean, spine=0.0)
        return add(body.pelvis, mul(body.spine, -(LEG_LINE + 0.05)))[0] + heel_back
    low, high = 150.0, 230.0
    for _ in range(40):
        middle = (low + high) / 2.0
        low, high = (middle, high) if heel(middle) < HS_WALL else (low, middle)
    return trunk_from(shoulders, (low + high) / 2.0, spine=0.0)


def hs_crown(body):
    """The top of the head ('head' 1.0: the head on the line of the spine)."""
    return add(body.neck, mul(body.spine, 0.058 + 2.0 * HEAD_RADIUS))


def hs_pose(phase):
    """Trunk, legs and the shoulders' shrug at a phase (0 top, 1 bottom)."""
    dz = HS_HALF - SHOULDER_SIDE
    reach = HS_TOP * REACH_PALM
    top = (HS_BACK, PALM_Y + math.sqrt(reach * reach - dz * dz - HS_BACK * HS_BACK), 0.0)
    # the bottom: the shoulders as low as lets the top of the head down onto the mat
    low, high = PALM_Y + 0.1, top[1]
    for _ in range(40):
        middle = (low + high) / 2.0
        y = hs_crown(hs_trunk((-HS_FORWARD, middle, 0.0), HS_SHRUG[1], HEEL_BACK[1]))[1] - HEAD_DOWN
        low, high = (low, middle) if y > MAT_TOP else (middle, high)
    real = lerp3(top, (-HS_FORWARD, (low + high) / 2.0, 0.0), phase)
    shrug = lerp(HS_SHRUG[0], HS_SHRUG[1], phase)
    body = hs_trunk(real, shrug, lerp(HEEL_BACK[0], HEEL_BACK[1], phase))
    # the legs straight on up from the hips and together, the toes pointed, the heels against the wall
    up = mul(body.spine, -1.0)
    legs = {}
    for side, sign in SIDES:
        hip = body.hip(sign)
        ankle = add(add(body.pelvis, mul(up, LEG_LINE + 0.05)), (0.0, 0.0, sign * HS_FEET))
        # the knee a little toward the front off the straight line: battery takes it as the pole, the kneecaps to the front
        # (on the line itself it falls back on the toe, which here points along the leg, and the thighs turn)
        knee = add(lerp3(hip, ankle, 0.44 / (LEG_LINE + 0.05)), mul(body.front, 0.06))
        legs[side] = {'knee': knee, 'ankle': ankle, 'toe': up,
                      'sole': body.front, 'pole': body.front}
    return body, legs, shrug


def handstand(s, t, o):
    body, legs, shrug = hs_pose(rep(t))
    arms = {}
    for side, sign in SIDES:
        arms[side] = flat_palm((0.0, PALM_Y, sign * HS_HALF), (1.0, 0.0, sign * HS_FINGERS),
                               (HS_ELBOWS[0], HS_ELBOWS[1], sign * HS_ELBOWS[2]))
        arms[side]['shrug'] = shrug
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 1.0, 'spine': 0.0, 'tight_arms': True, 'legs': legs,
              'arms': arms})
    # the wall the heels lean on: a panel a little taller than the feet at the top, a little wider than the hands
    feet = max(leg['ankle'][1] for leg in hs_pose(0.0)[1].values()) + 0.22
    s.box((HS_WALL, 0.0, -HS_HALF - 0.15), (HS_WALL + 0.05, feet, HS_HALF + 0.15), 'plate_face')   # dark: the light skin stands out from it
    # a small soft mat under the top of the head at the bottom, between the hands
    head = hs_crown(hs_pose(1.0)[0])[0]
    s.pad((head - 0.13, MAT_TOP / 2, 0.0), (head + 0.11, MAT_TOP / 2, 0.0), 0.15, MAT_TOP / 2)


CLIPS = {
    61: (dips, {}, 30.0),
    62: (gravitron, {}, 30.0),
    63: (straight_bar, {}, 30.0),
    64: (rings, {}, 30.0),
    65: (army_pushup, {}, (12.0, 20.0)),   # nearly side-on: the elbows go back along the ribs (from the head end they hid)
    66: (handstand, {}, (HS_YAW, HS_TILT)),   # from the front (see HS_YAW): the face, both arms, the wall behind
}
