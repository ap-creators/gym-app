"""Shrugs (sheet rows 49-55): standing upright with the arms straight down, only the shoulders go straight up toward
the ears and back down; the weight rises with them. On the parallel bars the hands stay and the body sinks between the
shoulders and is pushed back up.

The shoulders are raised by the model's collarbones (arm key 'lift', metres up the spine, battery.py); the hands are
placed that much higher from the model's shoulder, so the arms stay straight and the weight visibly goes up."""
import math

from rig import add, sub, mul, norm, lerp, rep, within_reach, Body, planted, swing, perpendicular, SIDES
from chest_kit import model_shoulder, reach_along, bent_reach, fist, d_handle, SHOULDER_SIDE
from chest_dips import parallel_bars, trunk_from, BARS, HALF
from back_kit import crossover as cable_crossover, smith_machine

# A full shrug (owner, round 188: the 7 cm lift did not read at phone size): from the shoulders pressed down, the neck
# long, up toward the ears, held, and all the way down again. The shoulder joints go from LIFT_LOW to LIFT_TOP metres up
# the spine off the model's rest (the collarbone key 'lift' of battery.py takes a negative value as well).
# Owner, 192: «в верхней точке плечи скачут, движение должно быть цельным и плавным, чуть уменьшить амплитуду». The loop
# solver warm-starts every frame from its neighbour, and at the far point (asked 0.144 up) the top frame came out 2 cm
# lower with the elbow 4.5 cm forward of the frame before (draft TRACK): the jump. Now every frame is placed from the
# rest pose with the pole as given (arm key 'rack' 0) and the collarbone raised after it ('rack_lift'): the loop equals
# the stills frame by frame; the top 0.095 (was 0.115) and a short stop there (was 4 frames held).
LIFT_LOW, LIFT_TOP = -0.01, 0.095    # lower than -0.01 and blender/scan_miss.py (no key "lift") reports the hands short
BEND = 6.0                  # the elbows all but straight
HAND_SHARE = 0.85           # the fists rise this share of the shoulders' lift: placed for the whole lift the elbows bent
                            # 12 -> 27 toward the top (the raised collarbone takes the joint in and forward a little)
KEY = 1.25                  # the key asks this much more: placing the arm takes part of the lift back (LIFT in debug)


def raised(lift):
    """Arm keys of a shrugging arm: from rest every frame, the collarbone raising the shoulder joint KEY * lift
    ('rack_lift'); 'lift' stays for scan_miss (battery resets the collarbone after it in the rack branch)."""
    return {'rack': 0.0, 'rack_lift': KEY * lift, 'lift': KEY * lift}


def phase_of(t):
    """Up in 11 frames, a short stop, down in 11, 4 at the bottom: one movement."""
    return rep(t, 11 / 28, 2 / 28, 11 / 28)


def lift_of(t):
    return lerp(LIFT_LOW, LIFT_TOP, phase_of(t))


def standing():
    legs = {side: {**planted(0.0, 0.13, sign, 8.0), 'pole': (1.0, 0.2, sign * 0.2)} for side, sign in SIDES}
    hips = within_reach((0.0, 0.95, 0.0), [(legs['l'], -1.0), (legs['r'], 1.0)])
    return legs, Body(hips, 1.0)


def hang_at(body, sign, x, z, lift):
    """Where a straight arm hanging from the model's shoulder (raised `lift`) has its fist, at world x and z."""
    shoulder = add(model_shoulder(body, sign), mul(body.spine, lift * HAND_SHARE))
    # a hanging arm reaches a little further than the kit's numbers (chest_fly.front_raise): the shoulder sinks
    distance = bent_reach(BEND, reach_along(body, (0.0, -1.0, 0.0)) + 0.005 + 0.024) * 0.985
    flat = (x - shoulder[0]) ** 2 + (z - shoulder[2]) ** 2
    return (x, shoulder[1] - math.sqrt(max(0.01, distance * distance - flat)), z)


def hanging_pole(sign):
    """The elbow points back, a little out: the back of the upper arm faces the camera behind as a triceps (the pole 45
    out turned the upper arm so the triceps was seen edge-on, bulging - «странный трицепс», round 188)."""
    return (-1.0, -0.2, sign * POLE_OUT)


POLE_OUT = 0.25
# bar behind (owner, 192: «трицепсы такими же, как в 49-0»): the elbows back as in front, only a little more out to
# pass the buttocks; (-0.6, -0.3, 0.8) turned the upper arms out and the triceps bulged sideways
# Second pass (review 192: the upper arms still off the trunk, elbows a little bent and pointing out): the elbows straight
# back, barely out
BEHIND_POLE = lambda sign: (-1.0, -0.1, sign * 0.08)


# ---------------------------------------------------------------------------------------------- bars and dumbbells
BAR_FRONT = 0.135           # the bar across the front of the thighs
BAR_BEHIND = -0.165         # behind the buttocks
BAR_SPREAD = 0.24
BEHIND_SPREAD = 0.21        # behind (review 192): at 0.24 the hands were wider than the elbows, the arm bent out at the
                            # elbow; at the shoulders' width it hangs straight down behind the hips


def barbell(s, t, o, machine=None):
    """A bar in both hands, overhand, in front of the thighs or behind the buttocks (palms back); `machine` 'smith': on
    its rails."""
    behind = o.get('Положение грифа') == 'за спиной'
    lift = lift_of(t)
    legs, body = standing()
    x = BAR_BEHIND if behind else BAR_FRONT
    spread = BEHIND_SPREAD if behind else BAR_SPREAD
    y = min(hang_at(body, sign, x, sign * spread, lift)[1] for _, sign in SIDES)
    arms = {}
    for side, sign in SIDES:
        pole = BEHIND_POLE(sign) if behind else hanging_pole(sign)
        arms[side] = fist((x, y, sign * spread), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), pole, **raised(lift))
    if machine == 'smith':
        smith_machine(s, (x, y))             # the real-size machine of back_kit (round 188: «прорисовать нормально смит»)
    else:
        s.barbell((x, y, 0.0))
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


DB_SPREAD = 0.27            # dumbbells and handles at the sides of the thighs


def side_hands(body, lift, spread=DB_SPREAD):
    return {side: hang_at(body, sign, model_shoulder(body, sign)[0] + 0.01, sign * spread, lift) for side, sign in SIDES}


def neutral(hand, sign, lift):
    """A fist round a handle that runs forward, the back of the hand out."""
    return fist(hand, (1.0, 0.0, 0.0), (0.0, 0.0, sign), hanging_pole(sign), **raised(lift))


def dumbbells(s, t, o):
    lift = lift_of(t)
    legs, body = standing()
    hands = side_hands(body, lift)
    arms = {}
    for side, sign in SIDES:
        s.dumbbell(hands[side], (1.0, 0.0, 0.0), bias=sign * 0.2)
        arms[side] = neutral(hands[side], sign, lift)
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


TRAP_SPREAD = 0.31


def trap_bar(s, t, o):
    """Standing inside a trap bar (the six-sided frame of kit.carry), the hands on its handles at the sides."""
    lift = lift_of(t)
    legs, body = standing()
    hands = side_hands(body, lift, TRAP_SPREAD)
    y = min(h[1] for h in hands.values())
    arms = {}
    for side, sign in SIDES:
        hands[side] = (hands[side][0], y, hands[side][2])
        arms[side] = neutral(hands[side], sign, lift)
    centre = (hands['r'][0], y, 0.0)
    deep, wide = 0.34, 0.25
    for sign in (1.0, -1.0):
        reach = deep * (0.5 - TRAP_SPREAD) / (0.5 - wide)
        s.rod(add(centre, (-reach, 0, sign * TRAP_SPREAD)), add(centre, (reach, 0, sign * TRAP_SPREAD)), 0.014, 'steel', sign * 0.2)
        for end in (-deep, deep):
            s.rod(add(centre, (end, 0, sign * wide)), add(centre, (0, 0, sign * 0.5)), 0.014, 'steel', sign * 0.2)
        s.rod(add(centre, (0, 0, sign * 0.5)), add(centre, (0, 0, sign * 0.86)), 0.018, 'steel', sign * 0.3)
        s.disc(add(centre, (0, 0, sign * 0.66)), (0, 0, 1), 0.225, sign * 0.3, thick=0.06)
    for end in (-deep, deep):
        s.rod(add(centre, (end, 0, -wide)), add(centre, (end, 0, wide)), 0.014, 'steel', 0.25 if end > 0 else -0.25)
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- the crossover
# Between the towers of the real-size crossover of back_kit (round 188: «прорисовать нормально кроссовер»), a D-handle in
# each hand at the sides on a cable from the LOW pulley of each tower; the picked plates rise with the shrug.


def crossover(s, t, o):
    """Between the low pulleys of a crossover, a D-handle in each hand at the sides on a cable from a low pulley."""
    lift = lift_of(t)
    legs, body = standing()
    hands = side_hands(body, lift)
    rests = side_hands(body, LIFT_LOW)
    arms, sides = {}, {}
    for side, sign in SIDES:
        wheel = cross_wheel(sign)
        pull = norm(sub(wheel, hands[side]))
        fore = norm(sub(hands[side], add(model_shoulder(body, sign), (0.0, 0.25 * -1.0, 0.0))))
        rod = perpendicular((1.0, 0.0, 0.0), fore)          # the handle forward, the back of the hand toward the cable
        ring = d_handle(s, hands[side], rod, pull)
        arms[side] = fist(hands[side], rod, perpendicular(pull, rod), hanging_pole(sign), **raised(lift))
        sides[sign] = {'height': 0.12, 'end': ring, 'rest': add(ring, sub(rests[side], hands[side]))}
    cable_crossover(s, sides, chin_bar=False)
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


def cross_wheel(sign):
    from back_kit import cross_pulley
    return cross_pulley(sign, 0.12)


# ---------------------------------------------------------------------------------------------- the lever machine
LEVER_AXLE = (-1.0, 0.32)   # the levers turn on an axle behind the athlete (the legs' lever deadlift machine)


def lever(s, t, o):
    """Standing between two levers hinged behind, a handle that runs forward at the end of each, at the sides."""
    lift = lift_of(t)
    legs, body = standing()
    hands = side_hands(body, lift, 0.3)
    frame = s.fresh()
    axle = LEVER_AXLE
    arms = {}
    for side, sign in SIDES:
        hand = hands[side]
        arms[side] = neutral(hand, sign, lift)
        z = sign * 0.3
        s.tube(add(hand, (-0.07, 0, 0)), add(hand, (0.07, 0, 0)), 0.015, 'knurl', obj=frame)
        s.beam((hand[0] - 0.07, hand[1], z), (axle[0], axle[1], z), 0.04, depth=0.05, mat='frame', obj=frame)
        s.tube((axle[0], axle[1], z - 0.04), (axle[0], axle[1], z + 0.04), 0.045, 'prop', obj=frame)
        s.beam((axle[0], axle[1], z), (axle[0], 0.03, z), 0.06, mat='frame', obj=frame)
        s.beam((axle[0] - 0.2, 0.03, z), (0.35, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)
        horn = (0.45 * (hand[0] - 0.07) + 0.55 * axle[0], 0.45 * hand[1] + 0.55 * axle[1], z)
        s.tube(horn, add(horn, (0.0, 0.0, sign * 0.24)), 0.024, 'steel', obj=frame)
        s.disc(add(horn, (0.0, 0.0, sign * 0.12)), (0, 0, 1), 0.2)
    s.tube((axle[0], axle[1], -0.34), (axle[0], axle[1], 0.34), 0.018, 'steel', obj=frame)
    s.beam((axle[0] - 0.2, 0.03, -0.3), (axle[0] - 0.2, 0.03, 0.3), 0.07, depth=0.06, mat='frame', obj=frame)
    s.box((-0.3, 0.0, -0.26), (0.35, 0.02, 0.26), 'prop')
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- on the parallel bars
DIP_LEAN = 6.0


def bars(s, t, o):
    """In the support of a dip on straight arms: the body sinks between the shoulders (they rise toward the ears) and is
    pushed back up by pressing the shoulders down; the arms stay straight, the hands and the shoulder joints stay."""
    sunk = lerp(LIFT_TOP, 0.0, phase_of(t))     # the loop starts sunk, the far point is pushed up (the arms reach no further)
    grip = BARS - 0.02
    dz = HALF - SHOULDER_SIDE
    distance = reach_along(Body((0.0, 0.0, 0.0), DIP_LEAN), (0.0, -1.0, 0.0)) + 0.024
    rise = math.sqrt(distance * distance - dz * dz - 0.02 ** 2)
    body = trunk_from((0.02, grip + rise - sunk, 0.0), DIP_LEAN)
    arms = {side: fist((0.0, grip, sign * HALF), (1.0, 0.0, 0.0), (0.0, 0.0, sign), (-1.0, -0.1, sign * 0.05), **raised(sunk))
            for side, sign in SIDES}
    legs = {side: swing(body.hip(sign), -12.0, 55.0, sign, point=25.0) for side, sign in SIDES}
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.5, 'legs': legs, 'arms': arms})
    parallel_bars(s)


REAR = (-40.0, 10.0)        # three-quarter from behind: the trapezius and the shoulders rising
FRONT = (40.0, 8.0)
# three-quarter from behind as the other shrugs (the owner's decision); the tops of the full machines run out of the frame
# (third number: fit_top, metres - equipment above it is not fitted), so the figure keeps 65 % of the frame height
CROSS_VIEW = (-40.0, 10.0, 1.2)
# Smith, a view per option (round 188, second pass; the near rear upright moves right, off the body, as the yaw grows):
# bar in front - over the right arm at -45, grazing it at -50, a clear gap at -55; bar behind - across the trunk or an arm
# at -30...-55 (also with the athlete 0.1 m along the bar), clean at -60 between the right arm and the plate (stills v5, v6)
SMITH_VIEW = lambda o: (-60.0, 10.0, 1.9) if o.get('Положение грифа') == 'за спиной' else (-55.0, 10.0, 1.9)

CLIPS = {
    49: (barbell, {}, REAR),
    50: (dumbbells, {}, REAR),
    51: (trap_bar, {}, REAR),
    52: (bars, {}, REAR),
    53: (barbell, {'machine': 'smith'}, SMITH_VIEW),
    54: (crossover, {}, CROSS_VIEW),
    55: (lever, {}, REAR),
}
