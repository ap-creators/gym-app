"""Single-joint and machine exercises: extensions, curls, adduction, kickbacks,
hyperextensions, calf raises and the Power Runner."""
import math
import os

from rig import (add, sub, mul, norm, length, perpendicular, mid, lerp, lerp3, rep, hold, two_bone, within_reach, Body, planted, swing,
                 THIGH, SHIN, LEG, ARM, TRUNK, SHOULDER_HALF, SIDES, ANKLE_HEIGHT)
from kit import load_of, carry, grip, arms_of, shoulder_sled, weight_stack

FOOT_TURN = {'носки внутрь': -22.0, 'параллельно': 0.0, 'носки наружу': 24.0, 'с супинацией': 12.0}
CALF_LOADS = {'bar': 'bar_back', 'kb': 'kb_hang', 'db': 'db', 'none': 'hips'}


def turned(foot, sign, o, key='Положение стоп'):
    """Turn the toes in or out by the sheet's option."""
    degrees = FOOT_TURN.get(o.get(key), 0.0)
    if o.get(key) == 'наружу':
        degrees = 26.0
    if o.get(key) == 'внутрь':
        degrees = -22.0
    foot['toe'] = norm(add(foot['toe'], (0.0, 0.0, sign * math.tan(math.radians(degrees)))))
    return foot


def lever(s, pivot, end, spans, frame, stand=None, stand_at=None):
    """Arms of a lever on both sides (`spans`: the z of each arm) from the axle at `pivot` (x, y) to `end` (x, y),
    with the axle in its bearings. `stand`: x of the posts that carry the axle from the floor, at `stand_at` (all arms by default)."""
    for z in spans:
        s.beam((pivot[0], pivot[1], z), (end[0], end[1], z), 0.034, depth=0.045, mat='frame', obj=frame)
        s.tube((pivot[0], pivot[1], z - 0.03), (pivot[0], pivot[1], z + 0.03), 0.042, 'prop', obj=frame)
        s.tube((pivot[0], pivot[1], z - 0.035), (pivot[0], pivot[1], z + 0.035), 0.016, 'steel', obj=frame)
        if stand is not None and (stand_at is None or z in stand_at):
            s.beam((pivot[0], pivot[1], z), (stand, 0.03, z), 0.045, mat='frame', obj=frame)
    s.tube((end[0], end[1], min(spans) - 0.02), (end[0], end[1], max(spans) + 0.02), 0.013, 'steel', obj=frame)


def hand_grips(s, frame, x, y, post_x, spread=0.19, pole=None):
    """Two handles for the hands on a machine: a bar across the post, from it two rods toward the athlete, and at the
    end of each an upright grip, a dark rubber sleeve with a flange at either end, so that they read as handles from any
    side. Returns the arms that hold them, the palms toward each other. (The grips stand upright because the forearm
    comes to them level: a grip that points at the athlete lies along the forearm, and a hand cannot close round it.)"""
    low = y - 0.085
    s.tube((post_x, low, -spread - 0.04), (post_x, low, spread + 0.04), 0.016, 'steel', obj=frame)
    for sign in (1.0, -1.0):
        z = sign * spread
        s.tube((x, low, z), (post_x, low, z), 0.012, 'steel', obj=frame)
        s.tube((x, low - 0.012, z), (x, y + 0.08, z), 0.012, 'steel', obj=frame)
        s.tube((x, y - 0.062, z), (x, y + 0.062, z), 0.0165, 'pad', obj=frame)
        for end in (y - 0.069, y + 0.069):
            s.tube((x, end - 0.007, z), (x, end + 0.007, z), 0.027, 'pad', obj=frame)
    return arms_of({side: (x, y, sign * spread) for side, sign in SIDES}, pole or (lambda sign: (0.0, -1.0, sign * 0.4)),
                   lambda sign: ((0.0, 1.0, 0.0), (0.0, 0.0, sign)))


# A trial for the owner to choose from (issue 164): with PLATE_BEHIND=1 in the environment the plate of the standing
# leg raise to the side lies on the back of the thigh too, as it does when the leg goes back.
PLATE_BEHIND = bool(os.environ.get('PLATE_BEHIND'))
PLATE_DOWN = 0.15          # a plate on the back of a thigh: its middle this far down the thigh from the hip joint
KNEEL_HIPS = 0.485         # the hip joints of the model over the floor when it kneels on a mat with the thigh upright
SIDE_RAISE = 36.0          # how far out the standing leg goes with a plate on its thigh
STRAIGHT_REACH = float(os.environ.get('STRAIGHT_REACH', 0.55))      # from the shoulder to the palm of an arm that is straight on the model
KNEE_FOLD = float(os.environ.get('KNEE_FOLD', 118.0))               # the bend of a knee that holds a plate in its fold
# On all fours with straight arms: the lean of the trunk at which the shoulder joints of the model are a straight arm over
# the floor, and how far before the hips the hands stand then (under those joints).
ALL_FOURS_LEAN = float(os.environ.get('ALL_FOURS_LEAN', 77.6))
ALL_FOURS_HANDS = float(os.environ.get('ALL_FOURS_HANDS', 0.507))


def in_reach(shoulder, point, reach=0.54):
    """The point itself where the arm gets to it; where it does not, the nearest point to it that the arm does get to."""
    off = sub(point, shoulder)
    return point if length(off) <= reach else add(shoulder, mul(norm(off), reach))


def plate_place(shoulder, hip, axis, out, face=0.115, reach=0.535):
    """How far down a thigh (from the hip joint, along `axis`) a plate is held on its `out` side by an open hand on a
    straight arm: where the middle of the palm, flat on the plate, is `reach` from the shoulder."""
    near, far = 0.06, 0.3
    for _ in range(30):
        along = (near + far) / 2
        palm = add(add(hip, mul(axis, along)), mul(out, face + 0.026))
        if length(sub(palm, shoulder)) < reach:
            near = along
        else:
            far = along
    return (near + far) / 2


def roller(s, joints, sides, behind=False):
    """A padded roller on the shins of the given legs just above the feet: on their front, or `behind` on the calves' side.
    Returns its place (x, y) and the z it spans."""
    limb = joints[sides[0]]
    along = norm((limb['ankle'][0] - limb['knee'][0], limb['ankle'][1] - limb['knee'][1], limb['ankle'][2] - limb['knee'][2]))
    out = limb['shin_back'] if behind else mul(limb['shin_back'], -1.0)
    at = add(add(limb['ankle'], mul(along, -0.075)), mul(out, 0.092))
    zs = [joints[side]['ankle'][2] for side in sides]
    low, high = min(zs) - 0.09, max(zs) + 0.09
    s.blob([((at[0], at[1], high), 0.05), ((at[0], at[1], low), 0.05)], 'pad')
    return (at[0], at[1]), (low, high)


def seat(s, body, front_x=0.42, height=None):
    """A seat with a back, on a frame, and a handle for each hand beside it. Returns the arms that hold the handles."""
    height = body.pelvis[1] - 0.13 if height is None else height
    px = body.pelvis[0]
    s.pad((px - 0.1, height, 0.0), (front_x, height, 0.0), 0.2, 0.04)
    s.pad(body.at(0.02, -0.15), body.at(0.56, -0.15), 0.2, 0.04)
    frame = s.fresh()
    s.beam((px + 0.15, height - 0.04, 0.0), (px + 0.15, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    back = body.at(0.36, -0.2)
    s.beam(back, (px - 0.36, 0.03, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((px - 0.42, 0.03, 0.0), (px + 0.62, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
    for x in (px - 0.4, px + 0.6):
        s.beam((x, 0.03, -0.3), (x, 0.03, 0.3), 0.08, depth=0.06, mat='frame', obj=frame)
    grips = {}
    for side, sign in SIDES:
        grip = (px + 0.06, height + 0.1, sign * 0.3)
        s.tube(add(grip, (-0.07, 0.0, 0.0)), add(grip, (0.07, 0.0, 0.0)), 0.014, 'knurl', obj=frame)
        s.beam(add(grip, (-0.07, 0.0, 0.0)), (px - 0.02, height - 0.03, sign * 0.22), 0.025, mat='frame', obj=frame)
        grips[side] = grip
    return arms_of(grips, lambda sign: (-1.0, 0.0, sign), lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign)))


def extension(s, t, o):
    """Разгибания ног в тренажёре: the lever turns about the knees and its roller stays on the shins just above the feet."""
    phase = rep(t)
    pelvis, lean = (0.0, 0.62, 0.0), -14.0
    body = Body(pelvis, lean)
    one = o.get('Рабочие ноги') == 'одна'
    legs = {side: turned(swing(body.hip(sign), 90.0, lerp(88.0, 6.0, phase if (side == 'r' or not one) else 0.0), sign), sign, o)
            for side, sign in SIDES}
    arms = seat(s, body, front_x=0.3)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.0, 'legs': legs, 'arms': arms})
    at, (low, high) = roller(s, joints, ('r',) if one else ('r', 'l'))
    frame = s.fresh()
    knee = joints['r']['knee']
    lever(s, (knee[0], knee[1]), at, (-0.28, 0.28), frame, stand=knee[0] - 0.12)
    weight_stack(s, -0.2, -0.62, 0.2 * phase, cable_to=(0.5 * (knee[0] + at[0]), 0.5 * (knee[1] + at[1]), -0.3))
    s.beam((-0.2, 0.03, 0.0), (-0.2, 0.03, -0.62), 0.07, depth=0.05, mat='frame', obj=frame)


def seated_curl(s, t, o):
    """Сгибания ног сидя: a fixed cushion holds the thighs down, the roller behind the shins turns about the knees."""
    phase = rep(t)
    pelvis, lean = (0.0, 0.66, 0.0), -14.0
    body = Body(pelvis, lean)
    one = o.get('Рабочие ноги') == 'одна'
    legs = {side: turned(swing(body.hip(sign), 90.0, lerp(8.0, 104.0, phase if (side == 'r' or not one) else 0.0), sign), sign, o)
            for side, sign in SIDES}
    arms = seat(s, body, front_x=0.36)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.0, 'legs': legs, 'arms': arms})
    at, (low, high) = roller(s, joints, ('r',) if one else ('r', 'l'), behind=True)
    frame = s.fresh()
    knee = joints['r']['knee']
    lever(s, (knee[0], knee[1]), at, (-0.28, 0.28), frame, stand=knee[0] + 0.14, stand_at=(-0.28,))
    # the thigh cushion does not move: it hangs from a post in front of the knees
    hold = (knee[0] - 0.1, knee[1] + 0.125)
    s.blob([((hold[0], hold[1], 0.2), 0.045), ((hold[0], hold[1], -0.2), 0.045)], 'pad')
    s.tube((hold[0], hold[1], -0.25), (hold[0], hold[1], 0.25), 0.013, 'steel', obj=frame)
    s.beam((hold[0], hold[1], -0.25), (knee[0] + 0.2, hold[1] + 0.06, -0.32), 0.03, mat='frame', obj=frame)
    s.beam((knee[0] + 0.2, hold[1] + 0.06, -0.32), (knee[0] + 0.2, 0.03, -0.32), 0.045, mat='frame', obj=frame)
    weight_stack(s, -0.2, -0.62, 0.2 * phase, cable_to=(0.5 * (knee[0] + at[0]), 0.5 * (knee[1] + at[1]), -0.3))
    s.beam((-0.2, 0.03, 0.0), (-0.2, 0.03, -0.62), 0.07, depth=0.05, mat='frame', obj=frame)


def lying_curl(s, t, o, dumbbell=False):
    """Сгибания ног лёжа: в тренажёре или с гантелью между стоп."""
    phase = rep(t)
    incline = o.get('Тип скамьи') == 'наклонная'
    lean = 68.0 if incline else 90.0
    pelvis = (0.0, 0.62 if incline else 0.7, 0.0)
    body = Body(pelvis, lean)
    one = o.get('Рабочие ноги') == 'одна'
    legs = {side: turned(swing(body.hip(sign), -lean, lerp(6.0, 112.0, phase if (side == 'r' or not one) else 0.0), sign), sign, o)
            for side, sign in SIDES}
    if dumbbell:
        for side, sign in SIDES:                                    # the feet turn in and clamp the handle between their arches
            legs[side]['toe'] = norm(add(legs[side]['toe'], (0.0, 0.0, -sign * 0.47)))
    # the hands hold two handles under the head end of the bench
    grips = {side: body.at(0.5, 0.26, sign * 0.2) for side, sign in SIDES}
    hands = arms_of(grips, lambda sign: (0.3, 0.2, sign), lambda sign: ((0.0, 0.0, 1.0), (0.0, -1.0, 0.0)))
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.75, 'legs': legs, 'arms': hands})
    knees_on_pad = o.get('Положение колен') == 'прижаты' or dumbbell
    tail = add(pelvis, mul(body.spine, -0.42 if knees_on_pad else -0.2))
    s.pad(add(tail, mul(body.front, 0.14)), body.at(0.5, 0.14), 0.2, 0.04)
    frame = s.fresh()
    for up in (0.02, 0.4):
        post = body.at(up, 0.19)
        s.beam(post, (post[0], 0.03, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((-0.55, 0.03, 0.0), (0.6, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
    for x in (-0.5, 0.55):
        s.beam((x, 0.03, -0.3), (x, 0.03, 0.3), 0.08, depth=0.06, mat='frame', obj=frame)
    s.tube(add(grips['l'], (0.0, 0.0, -0.07)), add(grips['r'], (0.0, 0.0, 0.07)), 0.014, 'knurl', obj=frame)
    s.beam(mid(grips['r'], grips['l']), body.at(0.4, 0.19), 0.03, mat='frame', obj=frame)
    if dumbbell:
        # The dumbbell stands on end between the feet: the handle between the arches, one head against the soles, the other
        # on the insteps' side, in front of the shins.
        between = mid(joints['r']['ankle'], joints['l']['ankle'])
        ahead, sole = norm(add(joints['r']['toe'], joints['l']['toe'])), joints['r']['sole']
        s.dumbbell(add(between, add(mul(ahead, 0.075), mul(sole, -0.01))), sole, bias=0.3)
    else:
        at, (low, high) = roller(s, joints, ('r',) if one else ('r', 'l'), behind=True)
        knee = joints['r']['knee']
        lever(s, (knee[0], knee[1]), at, (-0.3, 0.3), frame, stand=knee[0] + 0.1)
        weight_stack(s, 0.1, -0.64, 0.2 * phase, cable_to=(0.5 * (knee[0] + at[0]), 0.5 * (knee[1] + at[1]), -0.32))
        s.beam((0.1, 0.03, 0.0), (0.1, 0.03, -0.64), 0.07, depth=0.05, mat='frame', obj=frame)


def standing_curl(s, t, o):
    """Сгибания ноги стоя: the thigh rests against a cushion, the roller behind the shin turns about the knee.
    The standing foot is on a step, so the working foot hangs clear of the base of the machine."""
    phase = rep(t)
    step = 0.06
    pelvis, lean = (0.0, 0.93 + step, 0.0), 14.0
    body = Body(pelvis, lean)
    legs = {'l': planted(0.0, 0.1, -1.0, 0.0, 0.0, step), 'r': turned(swing(body.hip(1.0), 3.0, lerp(5.0, 112.0, phase), 1.0), 1.0, o)}
    grab, pad = 1.12 + step, 0.68 + step
    frame = s.fresh()
    hands = hand_grips(s, frame, 0.4, grab, 0.5)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'legs': legs, 'arms': hands})
    at, (low, high) = roller(s, joints, ('r',), behind=True)
    knee = joints['r']['knee']
    lever(s, (knee[0], knee[1]), at, (0.27,), frame)
    s.beam((knee[0], knee[1], 0.27), (0.5, knee[1], 0.27), 0.04, mat='frame', obj=frame)        # the axle hangs on an arm of the post
    s.beam((0.5, knee[1], 0.27), (0.5, knee[1], 0.0), 0.04, mat='frame', obj=frame)
    s.blob([((0.115, pad, 0.2), 0.05), ((0.115, pad, 0.0), 0.05)], 'pad')                       # cushion in front of the thigh
    s.beam((0.115, pad, 0.1), (0.5, pad, 0.0), 0.035, mat='frame', obj=frame)
    s.beam((0.5, 0.0, 0.0), (0.5, grab + 0.08, 0.0), 0.07, mat='frame', obj=frame)
    s.box((-0.25, 0.0, -0.32), (0.3, 0.02, 0.32), 'prop')
    s.box((-0.2, 0.0, -0.28), (0.24, step - 0.008, -0.01), 'prop')                              # the step under the standing foot
    s.beam((-0.25, 0.03, 0.0), (0.72, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
    weight_stack(s, 0.78, 0.0, 0.2 * phase, wide=(0.0, 0.0, 1.0), cable_to=(0.5, knee[1], 0.27))


def nordic(s, t, o):
    """«Весёлый Роджер»: на коленях, стопы закреплены под валиком, корпус опускается вперёд; руки у груди."""
    phase = rep(t, 12 / 28, 1 / 28, 12 / 28)
    tilt = math.radians(lerp(4.0, 62.0, phase))
    rest = 0.105                                           # the knees and shins lie on a cushion of the bench
    legs = {}
    for side, sign in SIDES:
        legs[side] = {'knee': (0.0, rest, sign * 0.1), 'ankle': (-SHIN, rest, sign * 0.1), 'toe': (-1.0, 0.0, 0.0), 'sole': (0.0, -1.0, 0.0)}
    pelvis = (THIGH * math.sin(tilt), rest + THIGH * math.cos(tilt), 0.0)
    lean = math.degrees(tilt) + 4.0
    body = Body(pelvis, lean)
    # the hands wait in front of the chest, palms forward, ready to meet the floor; they lean on nothing
    hands = arms_of({side: body.at(0.36, 0.19, sign * 0.15) for side, sign in SIDES}, lambda sign: (-0.3, -0.7, sign))
    for side in hands:
        hands[side]['palm'], hands[side]['fingers'] = body.front, body.spine
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.6, 'legs': legs, 'arms': hands})
    frame = s.fresh()
    s.box((-0.62, 0.0, -0.3), (0.16, 0.045, 0.3), 'pad')                      # the kneeling cushion
    s.beam((-0.72, 0.03, -0.34), (0.26, 0.03, -0.34), 0.06, mat='frame', obj=frame)
    s.beam((-0.72, 0.03, 0.34), (0.26, 0.03, 0.34), 0.06, mat='frame', obj=frame)
    for x in (-0.72, 0.26):
        s.beam((x, 0.03, -0.34), (x, 0.03, 0.34), 0.06, mat='frame', obj=frame)
    # the roller lies over the ankles, the feet reach out behind it; it sits on two posts of the frame
    hold = (-SHIN + 0.07, rest + 0.1)
    s.blob([((hold[0], hold[1], 0.2), 0.048), ((hold[0], hold[1], -0.2), 0.048)], 'pad')
    s.tube((hold[0], hold[1], -0.3), (hold[0], hold[1], 0.3), 0.014, 'steel', obj=frame)
    for z in (-0.3, 0.3):
        s.beam((hold[0], hold[1] + 0.02, z), (hold[0], 0.03, z), 0.045, mat='frame', obj=frame)
        s.beam((hold[0], hold[1], z), (hold[0] - 0.2, 0.03, z), 0.035, mat='frame', obj=frame)


def hip_machine(s, t, o, inward=True):
    """Сведение / разведение ног сидя: бёдра двигаются в стороны, подушки на рычагах идут вместе с ними.
    The seat rises to the knees and the narrow back stands at 80 degrees to it."""
    phase = rep(t)
    tilt = math.radians(10.0)
    lean = {'вперёд': 22.0, 'прямо': 0.0, 'назад': -20.0}[o.get('Наклон корпуса', 'прямо')]
    pelvis = (0.0, 0.56, 0.0)
    body = Body(pelvis, lean)
    spread = math.radians(lerp(40.0, 11.0, phase) if inward else lerp(9.0, 40.0, phase))
    seat_height = pelvis[1] - 0.13
    legs, pads = {}, []
    for side, sign in SIDES:
        flat = (math.cos(spread), 0.0, sign * math.sin(spread))
        out = (flat[0] * math.cos(tilt), math.sin(tilt), flat[2] * math.cos(tilt))        # the thighs rise a little to the knees, as the seat does
        knee = add(body.hip(sign), mul(out, THIGH))
        legs[side] = {'knee': knee, 'ankle': add(knee, (0.04 * flat[0], -SHIN, 0.04 * flat[2])), 'toe': flat, 'sole': (0.0, 1.0, 0.0)}
        # The cushion lies flat against the thigh just above the knee: on its inner side to bring the legs together, on the outer side to part them.
        inner = (math.sin(spread), 0.0, -sign * math.cos(spread))
        pads.append((sign, add(add(knee, mul(out, -0.09)), mul(inner, 0.108 if inward else -0.115)), flat))
    frame = s.fresh()
    rise = lambda x: seat_height + x * math.tan(tilt)
    # the seat, and the back: fixed at 80 degrees to the seat, or let down when the athlete leans back
    s.pad((-0.1, rise(-0.1), 0.0), (0.3, rise(0.3), 0.0), 0.2, 0.04)
    back = Body(pelvis, min(lean, 0.0))
    s.pad(back.at(0.0, -0.165), back.at(0.5, -0.165), 0.14, 0.04)
    s.beam(back.at(0.3, -0.21), (-0.3, 0.03, 0.0), 0.06, mat='frame', obj=frame)
    s.beam(back.at(0.02, -0.21), (0.1, seat_height - 0.07, 0.0), 0.05, mat='frame', obj=frame)
    s.beam((0.12, seat_height - 0.05, 0.0), (0.12, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((-0.42, 0.03, 0.0), (0.62, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
    for x in (-0.4, 0.6):
        s.beam((x, 0.03, -0.3), (x, 0.03, 0.3), 0.08, depth=0.06, mat='frame', obj=frame)
    grips = {}
    for side, sign in SIDES:
        grip = (0.06, seat_height + 0.1, sign * 0.3)
        s.tube(add(grip, (-0.07, 0.0, 0.0)), add(grip, (0.07, 0.0, 0.0)), 0.014, 'knurl', obj=frame)
        s.beam(add(grip, (-0.07, 0.0, 0.0)), (-0.02, seat_height - 0.04, sign * 0.22), 0.025, mat='frame', obj=frame)
        grips[side] = grip
    arms = arms_of(grips, lambda sign: (-1.0, 0.0, sign), lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign)))
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.0, 'legs': legs, 'arms': arms})
    for sign, pad, flat in pads:
        s.blob([(add(pad, (0, 0.08, 0)), 0.038), (add(pad, (0, -0.07, 0)), 0.038)], 'pad')
        # each cushion is on an arm that swings about an upright axle under the hip
        axle = (0.02, seat_height - 0.11, sign * 0.1)
        elbow = (pad[0], seat_height - 0.11, pad[2])
        s.tube((axle[0], axle[1] - 0.05, axle[2]), (axle[0], axle[1] + 0.05, axle[2]), 0.04, 'prop', obj=frame)
        s.beam(axle, elbow, 0.035, mat='frame', obj=frame)
        s.beam(elbow, add(pad, (0.0, -0.07, 0.0)), 0.03, mat='frame', obj=frame)
        s.tube(add(pad, (0.0, -0.11, 0.0)), add(pad, (0.0, 0.11, 0.0)), 0.012, 'steel', obj=frame)
        # footrest on the same arm, under the sole
        ankle = legs['r' if sign > 0 else 'l']['ankle']
        rest = (ankle[0] + 0.02, ankle[1] - ANKLE_HEIGHT, ankle[2])
        s.beam(elbow, (elbow[0], rest[1] - 0.02, elbow[2]), 0.03, mat='frame', obj=frame)
        s.beam((elbow[0], rest[1] - 0.02, elbow[2]), (rest[0], rest[1] - 0.02, rest[2]), 0.03, mat='frame', obj=frame)
        s.box((rest[0] - 0.1, rest[1] - 0.03, rest[2] - 0.07), (rest[0] + 0.16, rest[1] - 0.008, rest[2] + 0.07), 'prop')
    weight_stack(s, -0.56, 0.0, 0.2 * phase, wide=(0.0, 0.0, 1.0), cable_to=(0.02, seat_height - 0.14, 0.0))


def cuff(s, joints, side='r'):
    ankle, sole = joints[side]['ankle'], joints[side]['sole']
    s.blob([(add(ankle, mul(sole, 0.05)), 0.058), (add(ankle, mul(sole, 0.1)), 0.056)], 'band', 0.35)


def kickback(s, t, o, gear='machine', direction='back'):
    """Отведение ноги стоя: назад, в сторону или по диагонали. gear: machine, cable, free."""
    if o.get('Направление') == 'в сторону':
        direction = 'side'
    if o.get('Направление') == 'назад':
        direction = 'back'
    phase = hold(t) if o.get('Режим') == 'статическое удержание' else rep(t)
    extend = o.get('Положение ноги') == 'с разгибанием'
    lean = 0.0 if direction == 'side' else 24.0
    step = 0.06 if gear == 'machine' else 0.0                   # a machine has a step for the standing foot
    grab = 1.14 + step
    pelvis = (0.0, (0.94 if direction == 'side' else 0.92) + step, 0.0)
    body = Body(pelvis, lean)
    # At the start the working foot hangs level just over the floor beside the standing one: it never sinks into what is under it.
    if direction == 'side':
        work = swing(body.hip(1.0), 0.0, lerp(14.0, 3.0, phase), 1.0, abduct=lerp(6.0, SIDE_RAISE if gear == 'free' else 40.0, phase), point=lerp(-14.0, 0.0, phase))
    else:
        thigh = lerp(34.0 if extend else 14.0, -40.0, phase)
        # (the knee is bent enough at the start, and the toes are kept up, for the foot to pass over the floor, not through it)
        work = swing(body.hip(1.0), thigh, lerp(78.0, 6.0, phase) if extend else lerp(42.0, 6.0, phase), 1.0,
                     abduct=lerp(2.0, 24.0, phase) if direction == 'diagonal' else 0.0, point=lerp(-30.0, 0.0, phase) if extend else lerp(-28.0, 0.0, phase))
    legs = {'r': work, 'l': planted(0.0, 0.1, -1.0, 0.0, 0.0, step)}
    if gear == 'machine' and direction == 'side':
        hands = arms_of({side: (0.3, grab - 0.06, sign * 0.31) for side, sign in SIDES}, lambda sign: (-1.0, -0.3, sign * 0.6),
                        lambda sign: ((0.0, 1.0, 0.0), (0.0, 0.0, sign)))
    elif gear == 'cable' and direction == 'side':
        hands = {'l': {'hand': (0.0, 1.1, -0.56), 'pole': (0.0, -1.0, -0.3), 'grip': ((0.0, 1.0, 0.0), (0.0, 0.0, 1.0))},
                 'r': {'hand': body.at(0.07, 0.03, 0.17), 'pole': (-0.8, 0.2, 1.0)}}
    elif gear == 'free':
        # A plate is held on the outer side of the thigh of the working leg, high on it, by the open hand of that side: the
        # arm hangs straight from the shoulder, the palm lies flat on the plate, the fingers down along the thigh. It is
        # where a straight arm reaches, and it keeps that place on the thigh for the whole loop.
        hip, knee = body.hip(1.0), work['knee']
        axis = norm(sub(knee, hip))
        if direction == 'side' and not PLATE_BEHIND:
            # The arm stays straight for the whole loop and moves in the shoulder with the leg (the elbow does not bend).
            # A hand on a straight arm goes on a circle about the shoulder and the thigh turns about the hip, so the
            # plate, which is under the hand, slides a little down the thigh as the leg goes up, and back.
            away = perpendicular((0.0, 0.0, 1.0), axis)
            plate = add(add(hip, mul(axis, plate_place(body.shoulder(1.0), hip, axis, away, reach=STRAIGHT_REACH))), mul(away, 0.115))
            hands = {'r': {'hand': add(plate, mul(away, 0.026)), 'pole': (-0.6, 0.0, 1.0), 'palm': mul(away, -1.0), 'fingers': axis, 'curl': 0.5, 'open': True}}
        else:
            # The leg goes back, and the plate lies on the back of its thigh, high on it. A flat hand does not get behind
            # the thigh; the hand of that side holds the plate by the rim that is nearest the hip, the fingers on its
            # outer face and the thumb under it, and the plate keeps its place on the thigh for the whole loop.
            away = perpendicular((-1.0, 0.0, 0.0), axis)
            plate = add(add(hip, mul(axis, PLATE_DOWN)), mul(away, 0.115))
            # The arm that holds it is straight and moves in the shoulder: the plate hangs from the hand, and is let
            # down the thigh as far as the straight arm has it ('straight' says so to the one who poses the model).
            hands = {'r': {'hand': in_reach(body.shoulder(1.0), add(add(plate, mul(axis, -0.13)), mul(away, 0.02))), 'pole': (-0.6, 0.0, 1.0), 'straight': True}}
        hands['l'] = {'hand': body.at(0.07, 0.03, -0.17), 'pole': (-0.8, 0.2, -1.0)}
    else:
        frame = s.fresh()
        hands = hand_grips(s, frame, 0.5, grab, 0.8 if gear == 'cable' else 0.62, 0.18)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'legs': legs, 'arms': hands})
    ankle = joints['r']['ankle']
    if gear == 'free':
        s.disc(plate, away, 0.13, thick=0.03)
    elif gear == 'cable':
        cuff(s, joints)
        # the tower of the crossover: a weight stack between two uprights, a low pulley on a bracket, a grab bar
        tower = (0.0, 0.0, -0.78) if direction == 'side' else (0.8, 0.0, 0.0)
        wide = (1.0, 0.0, 0.0) if direction == 'side' else (0.0, 0.0, 1.0)
        frame = weight_stack(s, tower[0], tower[2], 0.25 * phase, height=2.05, wide=wide)
        # The cable leaves the outer side of the cuff and runs to a low pulley on the viewer's side of the standing leg,
        # so it never passes through a leg or behind one.
        pulley = (0.1, 0.16, -0.66) if direction == 'side' else (0.64, 0.14, 0.17)
        hook = add(ankle, (0.07, 0.05, 0.0)) if direction == 'side' else add(ankle, (0.0, 0.04, 0.06))
        s.beam(add(tower, (0.0, pulley[1], 0.0)), pulley, 0.03, mat='frame', obj=frame)
        axis = (0.0, 0.0, 0.016) if direction == 'side' else (0.016, 0.0, 0.0)
        s.tube(add(pulley, mul(axis, -1.0)), add(pulley, axis), 0.045, 'prop', obj=frame)                    # the low pulley
        s.rod(hook, pulley, 0.004, 'knurl', -0.2)
        # from the low pulley the cable climbs the tower to the pulley on its top and comes down to the stack
        rise = add(tower, mul(wide, 0.21))
        s.tube(pulley, (rise[0], 0.16, rise[2]), 0.0035, 'knurl', obj=frame)
        s.tube((rise[0], 0.16, rise[2]), (rise[0], 2.0, rise[2]), 0.0035, 'knurl', obj=frame)
        s.tube((rise[0] - wide[0] * 0.016, 1.975, rise[2] - wide[2] * 0.016), (rise[0] + wide[0] * 0.016, 1.975, rise[2] + wide[2] * 0.016), 0.04, 'prop', obj=frame)
        s.tube((rise[0], 2.0, rise[2]), (tower[0], 2.0, tower[2]), 0.0035, 'knurl', obj=frame)
        if direction == 'side':
            s.tube((0.0, 1.02, -0.56), (0.0, 1.18, -0.56), 0.014, 'knurl', obj=frame)                           # a grip on the tower
            for y in (1.02, 1.18):
                s.beam((0.0, y, -0.56), (0.0, y, -0.76), 0.025, mat='frame', obj=frame)
    elif direction == 'side':
        # A lever hangs from a pivot in front of the hip joint and swings out with the leg;
        # its roller lies against the outer side of the shin, just above the ankle.
        hip = joints['r']['hip']
        leg = norm((ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]))
        out = norm((0.0, leg[2], -leg[1]))
        pad = add(add(ankle, mul(leg, -0.1)), mul(out, 0.095))
        s.blob([(add(pad, (-0.1, 0, 0)), 0.045), (add(pad, (0.1, 0, 0)), 0.045)], 'pad', 0.4)
        pivot = (0.34, hip[1], hip[2])
        end = (0.34, pad[1], pad[2])
        s.rod(pivot, end, 0.02, 'frame')
        s.rod(end, add(pad, (0.1, 0, 0)), 0.018, 'frame')
        s.rod((0.3, pivot[1], pivot[2]), (0.4, pivot[1], pivot[2]), 0.045, 'prop')
        s.rod(pivot, (0.6, pivot[1], 0.0), 0.028, 'frame')
        s.rod((0.6, 0.0, 0.0), (0.6, grab + 0.16, 0.0), 0.035, 'frame', -0.5)
        for sign in (1.0, -1.0):                                                                        # an upright grip on a bracket for each hand
            grip = (0.3, grab - 0.06, sign * 0.31)
            s.rod((0.6, grab - 0.14, 0.0), (0.6, grab - 0.14, sign * 0.31), 0.02, 'frame')
            s.rod((0.6, grab - 0.14, sign * 0.31), (0.3, grab - 0.14, sign * 0.31), 0.02, 'frame')
            s.rod(add(grip, (0.0, -0.08, 0.0)), add(grip, (0.0, 0.07, 0.0)), 0.014, 'knurl', 0.3)
        weight_stack(s, 0.84, 0.0, 0.2 * phase, wide=(0.0, 0.0, 1.0), cable_to=(0.34, hip[1] - 0.2, hip[2]))
        s.box((-0.3, 0.0, -0.34), (0.9, 0.02, 0.5), 'frame', bias=-0.9)
        s.box((-0.2, 0.0, -0.3), (0.24, step - 0.008, -0.01), 'prop')                                   # the step under the standing foot
    else:
        # A lever hangs from an axle beside the hip joint and swings back with the leg; its roller lies behind the shin, above the heel.
        at, (low, high) = roller(s, joints, ('r',), behind=True)
        hip = joints['r']['hip']
        lever(s, (hip[0], hip[1]), at, (0.3,), frame)
        s.tube((at[0], at[1], low), (at[0], at[1], 0.32), 0.013, 'steel', obj=frame)
        s.beam((hip[0], hip[1], 0.3), (0.62, hip[1], 0.3), 0.04, mat='frame', obj=frame)
        s.beam((0.62, hip[1], 0.3), (0.62, hip[1], 0.0), 0.04, mat='frame', obj=frame)
        s.beam((0.62, 0.0, 0.0), (0.62, grab + 0.16, 0.0), 0.07, mat='frame', obj=frame)
        s.box((-0.3, 0.0, -0.32), (0.3, 0.02, 0.32), 'prop')
        s.box((-0.2, 0.0, -0.3), (0.24, step - 0.008, -0.01), 'prop')                                   # the step under the standing foot
        s.beam((-0.3, 0.03, 0.0), (0.9, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
        weight_stack(s, 0.92, 0.0, 0.2 * phase, wide=(0.0, 0.0, 1.0), cable_to=(0.62, hip[1], 0.3))


def smith_kick(s, t, o, incline=False):
    """Отведение ноги в Смите: стопа выжимает гриф вверх. The bar only rides up and down its rails,
    so the foot under it goes straight up and the knee follows."""
    phase = rep(t)
    if incline:
        # the chest lies on a low inclined bench, the knee of the other leg rests on a mat
        lean, pelvis = 76.0, (0.0, KNEEL_HIPS, 0.0)
        body = Body(pelvis, lean)
        support = swing(body.hip(-1.0), 0.0, 90.0, -1.0, point=90.0)
        grips = {side: body.at(0.58, 0.3, sign * 0.22) for side, sign in SIDES}
        hands = arms_of(grips, lambda sign: (0.0, -1.0, sign), lambda sign: ((0.0, 0.0, 1.0), body.spine))
        foot_x, low, high = -0.33, 0.5, 0.88
        # a low inclined bench: a long cushion under the chest and the belly on a frame, a bar for the hands at its head
        frame = s.fresh()
        s.box((-0.62, 0.0, -0.32), (0.12, 0.012, 0.32), 'pad')
        s.pad(body.at(0.06, 0.2), body.at(0.6, 0.2), 0.17, 0.04)
        top, bottom = body.at(0.52, 0.25), body.at(0.14, 0.25)
        s.beam(top, (top[0], 0.03, 0.0), 0.07, mat='frame', obj=frame)
        s.beam(bottom, (bottom[0], 0.03, 0.0), 0.07, mat='frame', obj=frame)
        s.beam((bottom[0] - 0.15, 0.03, 0.0), (top[0] + 0.25, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
        for x in (bottom[0] - 0.13, top[0] + 0.23):
            s.beam((x, 0.03, -0.28), (x, 0.03, 0.28), 0.08, depth=0.06, mat='frame', obj=frame)
        s.tube(add(grips['l'], (0.0, 0.0, -0.06)), add(grips['r'], (0.0, 0.0, 0.06)), 0.014, 'knurl', obj=frame)
        s.beam(mid(grips['l'], grips['r']), body.at(0.6, 0.25), 0.035, mat='frame', obj=frame)
    else:
        # on all fours on a mat
        lean, pelvis = 90.0, (0.0, KNEEL_HIPS, 0.0)
        body = Body(pelvis, lean)
        support = swing(body.hip(-1.0), 0.0, 90.0, -1.0, point=90.0)
        # the near hand stands a little behind the shoulder and the far one ahead of it: in profile both arms show apart,
        # and the elbows are soft, not locked
        hands = arms_of({side: (0.47 - 0.085 * sign, 0.022, sign * 0.2) for side, sign in SIDES}, lambda sign: (-0.5, 0.3, sign))
        for side in hands:
            hands[side]['palm'], hands[side]['fingers'] = (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)          # the palms lie flat on the floor
        foot_x, low, high = -0.33, 0.5, 0.88
        s.box((-0.62, 0.0, -0.32), (0.7, 0.012, 0.32), 'pad')
    hip = body.hip(1.0)
    work = {'ankle': (foot_x, lerp(low, high, phase), hip[2]), 'toe': (-1.0, 0.0, 0.0), 'sole': (0.0, -1.0, 0.0), 'pole': (-0.3, -1.0, 0.0)}
    work = turned(work, 1.0, o, 'Направление носка')
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.7, 'legs': {'r': work, 'l': support}, 'arms': hands})
    ankle = joints['r']['ankle']
    s.smith((foot_x - 0.07, ankle[1] + 0.1, 0.0))


def all_fours(s, t, o):
    """Отведение ноги на четвереньках с блином: в сторону или назад. The plate is held in the fold of the knee of the
    working leg, between the back of the thigh and the calf: the knee stays bent as far as the plate lets it for the whole
    loop, and the leg moves in the hip. Both hands stand on the floor. The knee of the other leg stands on the mat."""
    phase = rep(t)
    lean, pelvis = ALL_FOURS_LEAN, (0.0, KNEEL_HIPS, 0.0)
    body = Body(pelvis, lean)
    support = swing(body.hip(-1.0), 0.0, 90.0, -1.0, point=90.0)
    hip = body.hip(1.0)
    # The arms are straight and upright, the hands under the shoulders, the fingers forward; the elbows look back.
    # 'planted': the hand stands at this point of the floor whether the arm of this figure gets there or not (its shoulder
    # is higher than the shoulder joint of the model, and its straight arm ends a centimetre over the floor).
    floor_hand = lambda sign: {'hand': (ALL_FOURS_HANDS, 0.022, sign * 0.19), 'pole': (-1.0, 0.0, sign * 0.4), 'palm': (0.0, -1.0, 0.0), 'fingers': (1.0, 0.0, 0.0),
                               'planted': True}
    hands = {'l': floor_hand(-1.0), 'r': floor_hand(1.0)}
    if o.get('Направление') == 'назад':
        # The thigh goes from straight down to level behind; the shin, folded on the plate, ends up pointing at the ceiling.
        work = swing(hip, lerp(-3.0, -88.0, phase), KNEE_FOLD, 1.0, point=lerp(45.0, 30.0, phase))
    else:
        # The whole leg, folded, turns out to the side about the hip, as one piece.
        lift = math.radians(lerp(0.0, 58.0, phase))
        c, k = math.cos(lift), math.sin(lift)
        turn = lambda v: (v[0], c * v[1] + k * v[2], -k * v[1] + c * v[2])
        rest = swing((0.0, 0.0, 0.0), -3.0, KNEE_FOLD, 1.0, point=45.0)
        work = {'knee': add(hip, turn(rest['knee'])), 'ankle': add(hip, turn(rest['ankle'])),
                'toe': turn(rest['toe']), 'sole': turn(rest['sole']), 'pole': turn(rest['pole'])}
    # Where the plate is here is only a first guess: on the model it is pushed into the fold of the knee as far as it goes.
    knee = work['knee']
    up, down = norm(sub(hip, knee)), norm(sub(work['ankle'], knee))
    out = norm(add(up, down))
    plate = add(knee, mul(out, 0.15 + 0.13))
    face = perpendicular(up, out)
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.7, 'legs': {'r': work, 'l': support}, 'arms': hands})
    s.disc(plate, face, 0.13, thick=0.03, clamp='r')
    s.box((-0.62, 0.0, -0.32), (0.72, 0.012, 0.32), 'pad')


def hyperextension(s, t, o, incline=False, one_leg=False, toes_out=False, reverse=False):
    """Гиперэкстензия: корпус поднимается, ноги закреплены. reverse: «Лягушка», поднимаются ноги."""
    phase = rep(t)
    bent = o.get('Положение колен') == 'согнутые'
    if reverse:
        lean, pelvis = 90.0, (0.0, 0.88, 0.0)
        body = Body(pelvis, lean)
        # «Лягушка»: the knees are apart and bent, the heels come together behind the hips. The two legs make a diamond:
        # each shin runs from its knee in to the middle, so from no side does one leg cross the other.
        legs = {}
        for side, sign in SIDES:
            leg = swing(body.hip(sign), lerp(-18.0, -98.0, phase), 62.0, sign, abduct=27.0)
            knee, shin = leg['knee'], math.radians(lerp(-18.0, -98.0, phase) - 62.0)
            inward = (sign * 0.055 - knee[2]) / SHIN                         # the heels meet 11 cm apart, not on one line
            flat = math.sqrt(max(0.0, 1.0 - inward * inward))
            leg['ankle'] = add(knee, mul((math.sin(shin) * flat, -math.cos(shin) * flat, inward), SHIN))
            legs[side] = leg
        grips = {side: (0.56, 0.69, sign * 0.24) for side, sign in SIDES}
        hands = arms_of(grips, lambda sign: (0.0, -0.2, sign), lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign)))
        s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.8, 'legs': legs, 'arms': hands})
        frame = s.fresh()
        # A reverse-hyperextension bench: a cushion on a plate and an upper frame, four legs with braces on a
        # rectangular base with rubber feet, and two grips on brackets at the head end.
        s.pad((0.03, 0.72, 0.0), (0.66, 0.72, 0.0), 0.2, 0.04)
        s.block((0.345, 0.672, 0.0), ((0.3, 0.0, 0.0), (0.0, 0.008, 0.0), (0.0, 0.0, 0.17)), 'prop', 0.006, obj=frame)       # the plate under the cushion
        for z in (-0.16, 0.16):
            s.beam((0.06, 0.65, z), (0.64, 0.65, z), 0.045, mat='frame', obj=frame)                                       # upper frame
            s.beam((0.02, 0.03, z * 1.75), (0.72, 0.03, z * 1.75), 0.07, depth=0.06, mat='frame', obj=frame)              # base rails
            for x in (0.1, 0.6):
                s.beam((x, 0.65, z), (x, 0.03, z * 1.75), 0.055, mat='frame', obj=frame)                                  # legs, splayed
                s.box((x - 0.06, 0.0, z * 1.75 - 0.05), (x + 0.06, 0.006, z * 1.75 + 0.05), 'pad')                        # rubber feet
            s.beam((0.1, 0.36, z * 1.38), (0.6, 0.36, z * 1.38), 0.035, mat='frame', obj=frame)                           # side ties
            s.beam((0.6, 0.6, z), (0.36, 0.36, z * 1.38), 0.035, mat='frame', obj=frame)                                  # braces
        for x in (0.04, 0.7):
            s.beam((x, 0.03, -0.28), (x, 0.03, 0.28), 0.07, depth=0.06, mat='frame', obj=frame)
        for x in (0.1, 0.6):
            s.beam((x, 0.65, -0.16), (x, 0.65, 0.16), 0.045, mat='frame', obj=frame)
        for side, sign in SIDES:
            grip = grips[side]
            s.tube(add(grip, (-0.07, 0.0, 0.0)), add(grip, (0.07, 0.0, 0.0)), 0.014, 'knurl', obj=frame)
            s.tube(add(grip, (-0.085, 0.0, 0.0)), add(grip, (-0.07, 0.0, 0.0)), 0.02, 'prop', obj=frame)                  # end cap
            s.beam(add(grip, (0.07, 0.0, 0.0)), (0.66, 0.69, sign * 0.24), 0.03, mat='frame', obj=frame)
            s.beam((0.66, 0.69, sign * 0.24), (0.62, 0.65, sign * 0.16), 0.03, mat='frame', obj=frame)
        return
    slope = 45.0 if incline else 90.0                  # the legs point this far back from straight down
    pelvis = (0.0, 0.8 if incline else 0.92, 0.0)
    lean = lerp(slope + 62.0, slope + 2.0, phase)
    body = Body(pelvis, lean)
    legs = {}
    for side, sign in SIDES:
        leg = swing(body.hip(sign), -slope + (8.0 if bent else 0.0), 20.0 if bent else 2.0, sign)
        if toes_out or o.get('Направление стоп') == 'носки наружу':
            leg['toe'] = norm(add(leg['toe'], (0.0, 0.0, sign * 0.55)))
        legs[side] = leg
    if one_leg:
        legs['l'] = swing(body.hip(-1.0), -slope + 30.0, 80.0, -1.0)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.9, 'legs': legs, 'arms': carry(s, body, 'none')})
    angle = math.radians(slope)
    under = (math.cos(angle), -math.sin(angle), 0.0)             # where the front of the thighs faces: the cushion is on that side
    along = (-math.sin(angle), -math.cos(angle), 0.0)            # from the hips to the feet
    hip, ankle = joints['r']['hip'], joints['r']['ankle']
    frame = s.fresh()
    # the cushion is under the top of the thighs and ends below the hip joints, so the trunk bends freely over its edge
    a = add(add((hip[0], hip[1], 0.0), mul(along, 0.05)), mul(under, 0.15))
    b = add(add((hip[0], hip[1], 0.0), mul(along, 0.3)), mul(under, 0.15))
    s.pad(a, b, 0.2, 0.04)
    post = add(mid(a, b), mul(under, 0.05))
    s.beam(post, (post[0] + 0.06, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    # the roller holds the legs from behind, just above the heels; the feet stand on a plate
    heel = (ankle[0], ankle[1], 0.0)
    hold = add(add(heel, mul(along, -0.09)), mul(under, -0.1))
    s.blob([(add(hold, (0, 0, 0.22)), 0.045), (add(hold, (0, 0, -0.22)), 0.045)], 'pad')
    s.tube(add(hold, (0, 0, -0.28)), add(hold, (0, 0, 0.28)), 0.013, 'steel', obj=frame)
    plate = add(heel, mul(along, 0.1))
    s.slab([add(add(plate, mul(under, across)), (0, 0, z)) for across in (-0.12, 0.2) for z in (-0.25, 0.25)], 'prop', 0.015)
    for z in (-0.28, 0.28):
        s.beam(add(hold, (0, 0, z)), add(add(plate, mul(under, -0.1)), (0, 0, z)), 0.035, mat='frame', obj=frame)
        s.beam(add(add(plate, mul(under, -0.1)), (0, 0, z)), (plate[0] - 0.1, 0.03, z), 0.045, mat='frame', obj=frame)
        s.beam((plate[0] - 0.2, 0.03, z), (post[0] + 0.3, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)
    s.beam((post[0] + 0.06, 0.03, -0.28), (post[0] + 0.06, 0.03, 0.28), 0.07, depth=0.06, mat='frame', obj=frame)
    s.beam(add(plate, mul(under, 0.05)), post, 0.05, mat='frame', obj=frame)


def calf_raise(s, t, o, load='bar_back', machine=None):
    """Подъёмы на носки стоя. machine: None, 'sled' (shoulder pads), 'hack' or 'donkey'."""
    load = CALF_LOADS[load_of(o, None)] if 'Отягощение' in o else load
    phase = rep(t, 11 / 28, 3 / 28, 11 / 28)
    one = o.get('Рабочие ноги') == 'одна'
    raised = o.get('Положение стоп') == 'на возвышении' or machine is not None
    base = 0.12 if raised else 0.0
    rise = lerp(-0.05 if raised else 0.0, 0.115, phase)
    legs = {side: planted(0.0, 0.1, sign, 0.0, rise, base) for side, sign in SIDES}
    # The balls of the feet keep their place and the heels go up and down. The hips stay on one upright line and only go up
    # and down, as high as the straight legs hold them: nothing of the body goes forward or back, and a machine that is
    # set by the body stands still.
    lean = 82.0 if machine == 'donkey' else 3.0
    standing = [(legs['r'], 1.0)] if one else [(legs[side], sign) for side, sign in SIDES]
    pelvis = within_reach((-0.07 if machine == 'donkey' else 0.035, 2.0, 0.0), standing, slack=0.008)
    body = Body(pelvis, lean)
    if one:
        legs['l'] = swing(body.hip(-1.0), 4.0, 78.0, -1.0)
    if machine == 'donkey':
        arms = arms_of({side: (0.5, 0.92, sign * 0.2) for side, sign in SIDES}, lambda sign: (0.0, -1.0, sign * 0.4),
                       lambda sign: ((0.0, 0.0, 1.0), (0.0, 1.0, 0.0)))
        # One machine: a base, two rear posts with the axle of a lever, two front posts with the bar for the hands, rails
        # that join them, and the toe block between the base rails. The lever carries the cushion that lies on the
        # small of the back and the plates.
        frame, moving = s.fresh(), s.fresh()
        back = body.at(0.06, -0.15)
        s.blob([(body.at(0.06, -0.15, 0.2), 0.05), (body.at(0.06, -0.15, -0.2), 0.05)], 'pad', 0.3)
        s.tube(body.at(0.06, -0.15, -0.34), body.at(0.06, -0.15, 0.34), 0.015, 'steel', obj=moving)
        axle, wide = (-0.78, 0.86), 0.34
        for sign in (1.0, -1.0):
            z = sign * wide
            s.beam((back[0], back[1], z), (axle[0], axle[1], z), 0.045, depth=0.06, mat='frame', obj=moving)             # lever arm
            s.tube((axle[0], axle[1], z - 0.045), (axle[0], axle[1], z + 0.045), 0.05, 'prop', obj=frame)                # its bearing
            s.beam((axle[0], 0.03, z), (axle[0], axle[1], z), 0.07, mat='frame', obj=frame)                             # rear post
            s.beam((axle[0], 0.56, z), (axle[0] + 0.36, 0.03, z), 0.045, mat='frame', obj=frame)                        # and its brace
            s.beam((axle[0] - 0.16, 0.03, z), (0.76, 0.03, z), 0.08, depth=0.06, mat='frame', obj=frame)                # base rail
            s.beam((0.58, 0.03, z), (0.58, 0.92, z), 0.07, mat='frame', obj=frame)                                      # front post
            s.beam((0.58, 0.6, z), (0.3, 0.03, z), 0.045, mat='frame', obj=frame)                                       # and its brace
            s.beam((0.58, 0.92, z), (0.5, 0.92, z), 0.035, mat='frame', obj=frame)
            horn = (0.45 * back[0] + 0.55 * axle[0], 0.45 * back[1] + 0.55 * axle[1], z)
            s.tube(horn, add(horn, (0.0, 0.0, sign * 0.26)), 0.024, 'steel', obj=moving)
            s.disc(add(horn, (0.0, 0.0, sign * 0.1)), (0, 0, 1), 0.19)
            s.disc(add(horn, (0.0, 0.0, sign * 0.16)), (0, 0, 1), 0.19)
        s.tube((axle[0], axle[1], -wide - 0.05), (axle[0], axle[1], wide + 0.05), 0.02, 'steel', obj=frame)
        tie = (0.25 * back[0] + 0.75 * axle[0], 0.25 * back[1] + 0.75 * axle[1])
        s.beam((tie[0], tie[1], -wide), (tie[0], tie[1], wide), 0.04, mat='frame', obj=moving)                           # the two arms are one lever
        for x in (axle[0] - 0.14, 0.05, 0.74):
            s.beam((x, 0.03, -wide), (x, 0.03, wide), 0.08, depth=0.06, mat='frame', obj=frame)
        s.beam((0.58, 0.62, -wide), (0.58, 0.62, wide), 0.05, mat='frame', obj=frame)
        s.rod((0.5, 0.92, wide), (0.5, 0.92, -wide), 0.015, 'knurl', 0.3)
    elif machine in ('sled', 'hack'):
        arms = shoulder_sled(s, body, behind=True)
        if machine == 'hack':
            s.pad(body.at(0.06, -0.15), body.at(0.5, -0.15), 0.2, 0.04)
    else:
        arms = carry(s, body, load, 0.2 if load == 'kb_hang' else 0.12)
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.35, 'legs': legs, 'arms': arms})
    if raised:
        s.box((0.07, 0.0, -0.3), (0.42, base, 0.3))


def seated_calf(s, t, o):
    """Подъёмы на носки сидя: a cushion on a lever lies on the knees, the plates hang on the lever."""
    phase = rep(t, 11 / 28, 3 / 28, 11 / 28)
    one = o.get('Рабочие ноги') == 'одна'
    rise = lerp(-0.05, 0.115, phase)
    legs = {side: planted(0.0, 0.1, sign, 0.0, rise, 0.1) for side, sign in SIDES}
    if one:
        legs['l'] = planted(0.3, 0.3, -1.0, 15.0)
    pelvis, lean = (-0.43, 0.56, 0.0), 2.0
    body = Body(pelvis, lean)
    hip, ankle = body.hip(1.0), legs['r']['ankle']
    knee = two_bone(hip, ankle, THIGH, SHIN, (1.0, 0.25, 0.0))
    pad = (knee[0] - 0.05, knee[1] + 0.115, 0.0)
    # The hands hold two handles that are part of the seat, one beside each hip, and do not move: only the lever with the
    # cushion goes up and down. (They used to hold a handle on the lever; it rose with the knees further than the arms
    # reach, and the hands came off it.)
    grip_x, grip_y, grip_z = (-0.52, -0.36), 0.58, 0.32
    grips = {side: (0.5 * (grip_x[0] + grip_x[1]), grip_y, sign * grip_z) for side, sign in SIDES}
    hands = arms_of(grips, lambda sign: (-1.0, -0.2, sign * 0.5), lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign)))
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.0, 'legs': legs, 'arms': hands})
    frame = s.fresh()
    s.blob([(add(pad, (0, 0, 0.2)), 0.05), (add(pad, (0, 0, -0.2)), 0.05)], 'pad')
    axle = (0.66, 0.36)
    lever(s, axle, (pad[0], pad[1]), (-0.27, 0.27), frame, stand=0.66)
    for sign in (1.0, -1.0):
        z = sign * 0.27
        horn = (0.6 * axle[0] + 0.4 * pad[0], 0.6 * axle[1] + 0.4 * pad[1], z)
        s.tube(horn, add(horn, (0.0, 0.0, sign * 0.22)), 0.024, 'steel', obj=frame)
        s.disc(add(horn, (0.0, 0.0, sign * 0.11)), (0, 0, 1), 0.17)
        # the handle of the seat: a rubber grip on a bar that stands on two brackets from under the cushion
        z = sign * grip_z
        s.tube((grip_x[0] - 0.02, grip_y, z), (grip_x[1] + 0.02, grip_y, z), 0.012, 'steel', obj=frame)
        s.tube((grip_x[0] + 0.015, grip_y, z), (grip_x[1] - 0.015, grip_y, z), 0.0165, 'pad', obj=frame)
        for x in (grip_x[0] - 0.02, grip_x[1] + 0.02):
            s.tube((x, grip_y, z), (x, 0.47, z), 0.012, 'steel', obj=frame)
            s.tube((x, 0.47, z), (x, 0.47, sign * 0.12), 0.012, 'steel', obj=frame)
    # the seat is right under the athlete: he sits on it (it used to be a hand lower, and he hung over it)
    s.pad((-0.66, 0.51, 0.0), (-0.33, 0.51, 0.0), 0.2, 0.035)
    s.beam((-0.46, 0.47, 0.0), (-0.46, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((-0.6, 0.03, 0.0), (0.8, 0.03, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)
    for x in (-0.58, 0.78):
        s.beam((x, 0.03, -0.3), (x, 0.03, 0.3), 0.08, depth=0.06, mat='frame', obj=frame)
    s.box((0.07, 0.0, -0.3), (0.42, 0.1, 0.3))


def power_runner(s, t, o):
    """Power Runner: the chest lies on a fixed inclined cushion, the hands hold two grips at its top, and the legs
    drive two pedals in turn, as in a sprint. Each pedal hangs on a lever from an axle behind the athlete, on an
    arch of the frame, and swings back and down under the foot; the weight is plates on horns of the levers. The sheet has
    two weight options for this row: both are drawn with this one machine."""
    lean, pelvis = 50.0, (-0.1, 0.9, 0.0)
    body = Body(pelvis, lean)
    axle, arm = (-0.78, 0.82), 0.62
    legs, pedals = {}, {}
    turn = math.cos(2 * math.pi * t)
    for side, sign, drive in (('r', 1.0, 0.5 - 0.5 * turn), ('l', -1.0, 0.5 + 0.5 * turn)):
        hang = math.radians(lerp(56.0, 9.0, drive))                 # the lever, from straight down toward the front
        radial = (math.sin(hang), -math.cos(hang), 0.0)
        face = (math.cos(hang), math.sin(hang), 0.0)                # the pedal faces the sole of the foot
        pedal = (axle[0] + arm * radial[0], axle[1] + arm * radial[1], sign * 0.11)
        legs[side] = {'ankle': add(add(pedal, mul(face, ANKLE_HEIGHT)), mul(radial, -0.06)), 'toe': radial, 'sole': face, 'pole': (1.0, 0.1, 0.0)}
        pedals[side] = (pedal, radial, face, drive)
    grips = {side: body.at(0.63, 0.27, sign * 0.15) for side, sign in SIDES}
    hands = arms_of(grips, lambda sign: (0.3, -1.0, sign), lambda sign: (body.front, (0.0, 0.0, sign)))
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.75, 'legs': legs, 'arms': hands})
    frame, moving = s.fresh(), s.fresh()
    # the cushion under the chest and the belly, on two struts; grips on a bracket at its top
    s.pad(body.at(0.07, 0.2), body.at(0.56, 0.2), 0.17, 0.04)
    for up in (0.16, 0.46):
        back = body.at(up, 0.25)
        s.beam(back, (back[0] + 0.12, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam(body.at(0.1, 0.25), body.at(0.52, 0.25), 0.09, depth=0.03, up=body.front, mat='prop', obj=frame)               # the plate the cushion is on
    low_strut, high_strut = body.at(0.16, 0.25), body.at(0.46, 0.25)
    s.beam((low_strut[0] + 0.06, low_strut[1] * 0.5, 0.0), (high_strut[0] + 0.08, high_strut[1] * 0.35, 0.0), 0.045, mat='frame', obj=frame)
    for side, sign in SIDES:
        grip = grips[side]
        s.tube(add(grip, mul(body.front, -0.07)), add(grip, mul(body.front, 0.07)), 0.014, 'knurl', obj=frame)
        s.beam(add(grip, mul(body.front, 0.07)), body.at(0.56, 0.25, sign * 0.1), 0.03, mat='frame', obj=frame)
        s.tube(add(grip, mul(body.front, -0.085)), add(grip, mul(body.front, -0.07)), 0.02, 'prop', obj=frame)             # the end cap of the grip
    # the base and the arch behind the athlete that carries the axle of the pedal levers
    s.beam((-1.2, 0.03, 0.0), (0.95, 0.03, 0.0), 0.09, depth=0.06, mat='frame', obj=frame)
    for x in (-1.18, 0.93):
        s.beam((x, 0.03, -0.42), (x, 0.03, 0.42), 0.09, depth=0.06, mat='frame', obj=frame)
    for z in (-0.42, 0.42):                                           # the base is a full rectangle on rubber feet
        s.beam((-1.18, 0.03, z), (0.93, 0.03, z), 0.08, depth=0.06, mat='frame', obj=frame)
        for x in (-1.14, 0.89):
            s.box((x - 0.07, 0.0, z - 0.05), (x + 0.07, 0.006, z + 0.05), 'pad')
    for z in (-0.3, 0.3):
        s.beam((-1.18, 0.0, z), (-1.18, 1.32, z), 0.07, mat='frame', obj=frame)
        s.beam((-1.18, 1.32, z), (axle[0], axle[1], z), 0.06, mat='frame', obj=frame)
        s.tube((axle[0], axle[1], z - 0.04), (axle[0], axle[1], z + 0.04), 0.05, 'prop', obj=frame)
        s.beam((-1.18, 0.78, z), (-0.74, 0.03, z), 0.05, mat='frame', obj=frame)                                          # brace of the arch
        s.block((-1.18, 1.32, z), ((0.07, 0.0, 0.0), (0.0, 0.07, 0.0), (0.0, 0.0, 0.012)), 'prop', 0.01, obj=frame)       # gusset at its corner
        s.beam((axle[0], axle[1], z), (axle[0], 0.03, z), 0.05, mat='frame', obj=frame)                                   # the axle stands on its own posts too
    s.beam((-1.18, 1.32, -0.3), (-1.18, 1.32, 0.3), 0.07, mat='frame', obj=frame)
    s.tube((axle[0], axle[1], -0.34), (axle[0], axle[1], 0.34), 0.02, 'steel', obj=frame)
    for side, sign in SIDES:
        pedal, radial, face, drive = pedals[side]
        z = sign * 0.24
        end = (pedal[0], pedal[1], z)
        s.beam((axle[0], axle[1], z), end, 0.045, depth=0.055, up=face, mat='frame', obj=moving)                   # the lever
        tail = (axle[0] - 0.16 * radial[0], axle[1] - 0.16 * radial[1], z)
        s.beam((axle[0], axle[1], z), tail, 0.045, depth=0.055, up=face, mat='frame', obj=moving)                  # it goes on past the axle
        s.tube(add(tail, (0.0, 0.0, -0.03)), add(tail, (0.0, 0.0, 0.03)), 0.034, 'pad', obj=moving)                # to a rubber stop
        s.slab([add(add(pedal, mul(radial, along)), (0.0, 0.0, sign * across)) for along in (-0.13, 0.11) for across in (-0.08, 0.13)], 'prop', 0.012)
        heel = add(add(pedal, mul(radial, -0.13)), mul(face, 0.03))
        s.beam(add(heel, (0.0, 0.0, -sign * 0.08)), add(heel, (0.0, 0.0, sign * 0.13)), 0.014, depth=0.06, up=face, mat='prop', obj=moving)   # the lip behind the heel
        s.tube(add(pedal, (0.0, 0.0, -sign * 0.08)), end, 0.014, 'steel', obj=moving)
        brace = (axle[0] + (arm - 0.2) * radial[0], axle[1] + (arm - 0.2) * radial[1], z)
        s.beam(brace, add(add(pedal, mul(radial, 0.1)), (0.0, 0.0, sign * 0.12)), 0.03, mat='frame', obj=moving)   # the bracket of the pedal
        half_way = (axle[0] + 0.5 * arm * radial[0], axle[1] + 0.5 * arm * radial[1], z)
        s.tube(half_way, add(half_way, (0.0, 0.0, sign * 0.27)), 0.024, 'steel', obj=moving)                        # the plates hang on a horn of the lever
        s.disc(add(half_way, (0.0, 0.0, sign * 0.11)), (0, 0, 1), 0.17)
        s.disc(add(half_way, (0.0, 0.0, sign * 0.165)), (0, 0, 1), 0.14, thick=0.04)
        s.tube(add(half_way, (0.0, 0.0, sign * 0.19)), add(half_way, (0.0, 0.0, sign * 0.215)), 0.036, 'steel', obj=moving)       # the collar
