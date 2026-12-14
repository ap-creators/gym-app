"""Level pulls sitting (sheet rows 26-31): at the low pulley of a crossover, at the low-pulley row machine, in the Hammer
row machines. A row is a press turned round: it starts with the arms straight forward and the trunk a little forward
from the hips, and ends with the trunk upright, the chest up, the elbows behind the trunk and the handle at the body.
The hands go along the cable (a straight, taut line from the pulley); on the Hammer machines along the arc of the lever.

Shared pieces other modules may import: `row_seat` (sitting on a bench, feet on a foot plate), `row_machine` (the
low-pulley row machine: long seat, foot plate, low pulley, a modest stack), `row_handle` (bar, V-handle, neutral bar
on the cable), `hammer_row_frame` (the plate-loaded row frame with a chest pad), `lever_hand`."""
import math

from rig import add, sub, mul, norm, length, perpendicular, lerp, lerp3, rep, two_bone, model_ankle, Body, planted, \
    ANKLE_HEIGHT, THIGH, SHIN, SIDES, UPPER_ARM, FOREARM
from chest_kit import model_shoulder, reach_along, fist, flat_palm, flat_bench, cable, d_handle, pulley, lever_arm, \
    lever_upright, PAD
from chest_press import elbow_pole
from chest_press_seated import turn, idle_on_thigh
from kit import weight_stack
from back_kit import crossover, cross_pulley, stack_lift

# ---------------------------------------------------------------------------------------------- sitting at a pulley
ROW_TOP = 0.44                  # the top of the seat
# the hip joints over it: sitting upright on a level seat the buttocks are lower under the joints than on the 80° bench
# of chest_press_seated (SEAT_UNDER there)
SIT_UNDER = 0.055
ROW_HIPS = ROW_TOP + SIT_UNDER
LEAN = (10.0, 0.0)              # the trunk at the start (forward from the hips) and at the end (upright)
FOOT_LEG = 0.83                 # hip joint to the model's ankle: the knees a little bent, not locked
FOOT_DROP = 14.0                # the line from the hips to the feet, degrees under level
FOOT_HALF = 0.14                # the feet this far to each side

# Where the handle ends at the body, by grip: (up the spine line, in front of it, the hands to each side, elbow pole
# (to the feet, back, out) in the trunk frame). «К поясу / к нижним рёбрам» names the direction of the pull, not the
# spot: technique sources put the end of a seated cable row at the navel / lower belly with the elbows close to the
# sides (V-handle, underhand), a wide overhand bar a little higher (lower ribs / upper belly) with the elbows flared.
ENDS = {
    ('прямой', 'средний'): (0.21, 0.175, 0.2, (0.6, 0.8, 0.6)),
    ('прямой', 'широкий'): (0.26, 0.18, 0.33, (0.15, 0.8, 1.0)),
    ('параллельный', 'узкий'): (0.15, 0.17, 0.065, (1.0, 0.7, 0.6)),
    ('параллельный', 'средний'): (0.18, 0.17, 0.2, (0.8, 0.8, 0.6)),
    ('параллельный', 'широкий'): (0.22, 0.175, 0.3, (0.5, 0.8, 0.7)),
    ('обратный', 'средний'): (0.15, 0.17, 0.18, (1.0, 0.7, 0.55)),
    ('обратный', 'широкий'): (0.17, 0.17, 0.27, (0.9, 0.7, 0.7)),
}
# Issue 192 («локти сквозь тело», 27-0-x, 28-x-x): the narrow / underhand poles had the elbow 0.13-0.21 to the side at the
# far point (with the old pole turns), inside the ribs; out further, the elbow passes close beside the ribs (~0.26-0.34)
# the row machine (29, no pole turns, elbow ~0.28 to the side there) keeps its pole
MACHINE_WAY = {('параллельный', 'средний'): (0.8, 0.8, 0.4)}
# review of round 192: two arms, medium underhand (28-0-0) flared 30-40° and the narrow V (27-0-0) a little wide for
# grips whose elbows go back along the ribs; brought in again, still beside the ribs (top views at phase 14)
TWO_ARM_WAY = {('обратный', 'средний'): (1.0, 0.7, 0.38), ('параллельный', 'узкий'): (1.0, 0.7, 0.48)}
ONE_SPREAD = {'узкий': 0.15, 'средний': 0.19, 'широкий': 0.27}


def row_seat():
    """Sitting on a bench with the legs forward, the feet on a foot plate: (legs, the plate's centre, its push
    direction). The plate faces the hips; the model's ankle FOOT_LEG from the hip joint."""
    drop = math.radians(FOOT_DROP)
    push = (math.cos(drop), -math.sin(drop), 0.0)
    up = (-push[1], push[0], 0.0)
    back = mul(push, -1.0)
    legs = {}
    for side, sign in SIDES:
        hip = (0.0, ROW_HIPS, sign * 0.1103)
        far = FOOT_LEG
        for _ in range(6):                   # the pose's ankle such that the model's ankle is FOOT_LEG from the hip
            ankle = add((0.0, ROW_HIPS, sign * FOOT_HALF), mul(push, far))
            foot = {'ankle': ankle, 'toe': up, 'sole': back}
            far += FOOT_LEG - length(sub(model_ankle(foot), hip))
        foot['pole'] = add(up, (0.0, 0.0, sign * 0.3))
        legs[side] = foot
    centre = add(legs['r']['ankle'], mul(back, -ANKLE_HEIGHT))
    return legs, (centre[0], centre[1], 0.0), push


def foot_plate(s, centre, push, frame):
    """The foot plate (a slab facing the hips) on a post to the floor."""
    up = (-push[1], push[0], 0.0)
    face = add(centre, mul(push, 0.03))
    s.slab([add(add(face, mul(up, a)), (0.0, 0.0, z)) for a in (-0.1, 0.2) for z in (-0.27, 0.27)], 'prop', 0.02, bias=-0.3)
    foot = add(face, mul(push, 0.05))
    s.beam(foot, (foot[0] + 0.04, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((foot[0] - 0.2, 0.03, 0.0), (foot[0] + 0.25, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((foot[0] + 0.02, 0.03, -0.25), (foot[0] + 0.02, 0.03, 0.25), 0.08, depth=0.05, mat='frame', obj=frame)


def idle_palm(legs, sign=-1.0):
    """The free hand of a one-arm row lies on its thigh half way to the knee, fingers toward the knee."""
    side = 'l' if sign < 0 else 'r'
    hip = (0.0, ROW_HIPS, sign * 0.0953)
    foot = legs[side]
    knee = two_bone(hip, foot['ankle'], THIGH, SHIN, foot['pole'])
    along = norm(sub(knee, hip))
    over = perpendicular((0.0, 1.0, 0.0), along)
    palm = add(add(hip, mul(along, 0.36)), add(mul(over, 0.085), (0.0, 0.0, sign * 0.01)))
    arm = flat_palm(palm, along, (-0.5, 0.2, sign * 1.0))
    # the fingers over the front of the thigh, as chest_press_seated.idle_on_thigh: the wrist not bent back (79° flat)
    arm['palm'] = norm(add(mul(over, -1.0), mul(along, -0.7)))
    return arm


def along_cable(shoulder, end, wheel, offset, distance):
    """The point of the line from `end` toward the pulley `wheel` whose hand (that point + `offset`) is `distance` from
    the shoulder: where the arm is straight at the start."""
    way = sub(wheel, end)
    low, high = 0.0, 1.0
    hand = lambda u: add(add(end, mul(way, u)), offset)
    for _ in range(40):
        mid = 0.5 * (low + high)
        low, high = (mid, high) if length(sub(hand(mid), shoulder)) < distance else (low, mid)
    return add(end, mul(way, 0.5 * (low + high)))


def row_handle(s, kind, centre, spread, pull):
    """What the hands hold on the cable, `centre` the middle between the hands, `pull` toward the pulley; returns the
    point the cable is hooked to. 'bar': a straight bar across; 'v': two upright grips close together joined in a V
    forward; 'neutral': upright grips at the ends of a bar in front of them."""
    obj = s.fresh()
    z = (0.0, 0.0, 1.0)
    if kind == 'bar':
        half = spread + 0.11
        s.tube(add(centre, (0.0, 0.0, -half)), add(centre, (0.0, 0.0, half)), 0.0145, 'knurl', obj=obj)
        ring = add(centre, mul(pull, 0.05))
        s.tube(centre, ring, 0.008, 'prop', obj=obj)
        return ring
    flat = perpendicular(pull, z)
    rod = perpendicular((0.0, 1.0, 0.0), flat)              # the grips upright across the forearm
    ahead = add(centre, mul(flat, 0.045 if kind == 'neutral' else 0.13))
    for sign in (1.0, -1.0):
        grip = add(centre, (0.0, 0.0, sign * spread))
        ends = [add(grip, mul(rod, -0.06)), add(grip, mul(rod, 0.06))]
        s.tube(ends[0], ends[1], 0.015, 'knurl', obj=obj)
        for k, e in zip((-1.0, 1.0), ends):
            if kind == 'v':
                s.tube(e, add(ahead, mul(rod, 0.02 * k)), 0.007, 'prop', obj=obj)
            else:
                s.tube(e, add(add(e, mul(flat, 0.045)), (0.0, 0.0, -sign * 0.015)), 0.008, 'prop', obj=obj)
    if kind == 'neutral':
        for k in (-0.06, 0.06):
            a = add(ahead, mul(rod, k))
            s.tube(add(a, (0.0, 0.0, -spread + 0.015)), add(a, (0.0, 0.0, spread - 0.015)), 0.01, 'prop', obj=obj)
        s.tube(add(ahead, mul(rod, -0.06)), add(ahead, mul(rod, 0.06)), 0.008, 'prop', obj=obj)
    else:                                                   # the V's two arms meet in a block the ring hangs on
        s.tube(add(ahead, mul(rod, -0.026)), add(ahead, mul(rod, 0.026)), 0.01, 'prop', obj=obj)
    ring = add(ahead, mul(flat, 0.03))
    s.tube(ahead, ring, 0.007, 'prop', obj=obj)
    return ring


def ring_eye(s, ring, rod, pull):
    """chest_kit.d_handle leaves its two side plates 4 cm apart at the ring: a block across them and an eye toward
    the cable, so the cable meets the handle. Returns the eye's end (where the cable starts)."""
    obj = s.fresh()
    s.tube(add(ring, mul(rod, -0.026)), add(ring, mul(rod, 0.026)), 0.01, 'prop', obj=obj)
    eye = add(ring, mul(perpendicular(pull, rod), 0.025))
    s.tube(ring, eye, 0.007, 'prop', obj=obj)
    return eye


# The loop solver forces on every frame the elbow turn the hardest frame wants (back_pulldown.POLE_TURN): the pole turned
# per phase by what the frames want alone (w-R2 run-k CHOICE), so the loop equals the stills. Right arm, left mirrored.
# Issue 192: the crossover tables turned the elbow 20-40° within one or two frames (26-1-x shoulders jumping at the far
# point, 27-2-0 a 40° spike at the start, 28-1-x elbows squeezing in near the far point): gone. The crossover arms (and
# the rebuilt Hammer chest row) take the key 'rack' 0 instead (battery: every frame's elbow where the pose's pole has it,
# nothing tried round it, nothing forced by the loop), so the elbow follows the smooth pole and the loop is the stills.
ROW_TURN = {}
CROSS_ARM = {'rack': 0.0}
# The arm's share of its reach at the start of the pull, per (place, grip, width); 0.965 for all others.
START_REACH = {}
# Issue 195 (owner, 28-1-x: «хват не должен меняться, кисти зафиксированы»; 28-1-1 «локоть скачет»): the wide underhand
# bar asks 117-124 deg of forearm supination (the model's limit is 95). On the nearly straight arm of the start (bend
# under ~32) battery.settle hid the excess in the upper arm's roll; from the frame the elbow bent past that it could not,
# so in one frame the upper arm rolled back 23-31 deg (the elbow jumped) and the hand was left 22-28 deg turned round the
# bar (the grip changed). Now the arms start bent ~38 deg (nothing is hidden in the roll at any frame) and the elbow pole
# is turned 15 deg in about the shoulder-hand line all the way (the forearm asks ~14 deg less): the hand keeps one hold
# on the bar through the loop. More turn brought the elbows into the ribs (meshpen: 100-200 arm vertices 3 cm in).
UNDER_WIDE_TURN = 15.0
START_REACH[('crossover', 'обратный', 'широкий')] = 0.90
ROW_TURN[('crossover', 'обратный', 'широкий', False)] = [(0.0, UNDER_WIDE_TURN)]
ROW_TURN[('crossover', 'обратный', 'широкий', True)] = [(0.0, UNDER_WIDE_TURN)]


def turned(pole, shoulder, hand, degrees):
    """`pole` turned `degrees` about the line from the shoulder to the hand (as back_pulldown.turned)."""
    if not degrees:
        return pole
    return turn(pole, norm(sub(hand, shoulder)), math.radians(degrees))


def knots(table, phase):
    """Piecewise linear in the phase: table [(phase, value), ...] sorted by phase."""
    if phase <= table[0][0]:
        return table[0][1]
    for (p0, v0), (p1, v1) in zip(table, table[1:]):
        if phase <= p1:
            return v0 + (v1 - v0) * (phase - p0) / (p1 - p0)
    return table[-1][1]


def row_turned(pole, body, sign, hand, key, phase):
    table = ROW_TURN.get(key)
    if not table:
        return pole
    return turned(pole, model_shoulder(body, sign), hand, sign * knots(table, phase))


def grip_of(o, default_grip):
    return o.get('Хват', default_grip), o.get('Ширина хвата', 'средний')


def pulley_row(s, t, o, grip='прямой', place='crossover'):
    """Sitting on a bench (crossover) or on the seat of the row machine, the feet on the foot plate: the handle from
    the arms straight forward along the cable to the body, the trunk from a little forward to upright."""
    phase = rep(t)
    grip, width = grip_of(o, grip)
    one = o.get('Количество рук') == 'одна'
    up_at, front, spread, way = ENDS[(grip, width)]
    if place != 'crossover':
        way = MACHINE_WAY.get((grip, width), way)
    elif o.get('Количество рук') != 'одна':
        way = TWO_ARM_WAY.get((grip, width), way)
    legs, plate, push = row_seat()
    lean_now = lerp(LEAN[0], LEAN[1], phase)
    hips = (0.0, ROW_HIPS, 0.0)
    body0, body1, body = Body(hips, LEAN[0]), Body(hips, LEAN[1]), Body(hips, lean_now)
    end = body1.at(up_at, front, 0.0)
    if place == 'crossover':
        wheel = cross_pulley(1.0, CROSS_WHEEL, at=CROSS_AT, turn=90.0)
    else:
        wheel = (MACHINE_X - 0.21, MACHINE_WHEEL, 0.0)
    shoulder0 = model_shoulder(body0, 1.0)
    reach = START_REACH.get((place, grip, width), 0.965) * reach_along(body0, sub(wheel, shoulder0))
    arms = {}
    if one:
        # one D-handle, the working elbow along the ribs, the free hand on the thigh
        end_hand = add(end, (0.0, 0.0, ONE_SPREAD[width]))
        if place != 'crossover':
            wheel = (wheel[0], wheel[1], 0.1)
        start_hand = along_cable(shoulder0, end_hand, wheel, (0.0, 0.0, 0.0), reach)
        hand = lerp3(start_hand, end_hand, phase)
        pull = norm(sub(wheel, hand))
        if grip == 'параллельный':
            rod, back = perpendicular((0.0, 1.0, 0.0), pull), (0.0, 0.0, 1.0)
        else:
            rod = perpendicular((0.0, 0.0, 1.0), pull)
            back = perpendicular((0.0, 1.0 if grip == 'прямой' else -1.0, 0.0), rod)
        ring = ring_eye(s, d_handle(s, hand, rod, pull), rod, pull)
        pole = row_turned(elbow_pole(body, 1.0, way), body, 1.0, hand, (place, grip, width, True), phase)
        arms['r'] = fist(hand, rod, back, pole, **(CROSS_ARM if place == 'crossover' else {}))
        arms['l'] = idle_palm(legs)
        start, centre = start_hand, hand
    else:
        start = along_cable(shoulder0, end, wheel, (0.0, 0.0, spread), reach)
        centre = lerp3(start, end, phase)
        pull = norm(sub(wheel, centre))
        kind = 'bar' if grip != 'параллельный' else ('v' if width == 'узкий' else 'neutral')
        ring = row_handle(s, kind, centre, spread, pull)
        for side, sign in SIDES:
            hand = add(centre, (0.0, 0.0, sign * spread))
            if kind == 'bar':
                # «прямой»: the back of the hand up; «обратный»: down, the palms up
                rod, back = (0.0, 0.0, 1.0), (0.0, 1.0 if grip == 'прямой' else -1.0, 0.0)
            else:
                rod, back = perpendicular((0.0, 1.0, 0.0), perpendicular(pull, (0.0, 0.0, 1.0))), (0.0, 0.0, sign)
            pole = row_turned(elbow_pole(body, sign, way), body, sign, hand, (place, grip, width, False), phase)
            arms[side] = fist(hand, rod, back, pole, **(CROSS_ARM if place == 'crossover' else {}))
    # the stack rests with the handle at the start (the ring as far from the hand as now) and rises with the cable's
    # travel out of the pulley (back_kit.stack_lift)
    rest = add(start, mul(norm(sub(wheel, start)), length(sub(ring, centre))))
    if place == 'crossover':
        crossover(s, {1.0: {'height': CROSS_WHEEL, 'end': ring, 'rest': rest}}, at=CROSS_AT, turn=90.0)
        flat_bench(s, -0.45, 0.2, ROW_TOP)
        foot_plate(s, plate, push, s.fresh())
    else:
        cable(s, ring, wheel)
        row_machine(s, stack_lift(wheel, ring, rest), plate, push, wheel)
    s.figure({'pelvis': body.pelvis, 'lean': lean_now, 'head': 0.6, 'legs': legs, 'arms': arms})


# Rows 26-28 sit facing one tower of the crossover, its pulley set low.
CROSS_X = 1.3
CROSS_WHEEL = 0.5
# Issue 188: the real-size crossover of back_kit (one tower straight ahead, turn 90), its low pulley where the old
# column's was (x 1.23)
CROSS_AT = (CROSS_X - 0.07 - 1.185, 0.0)


# The row machine: the stack tower in front of the feet, the low pulley at its foot toward the athlete.
MACHINE_X = 1.35
MACHINE_WHEEL = 0.55


def row_machine(s, lift, plate, push, wheel):
    """The low-pulley row machine: a long seat on a frame along the floor, the foot plate, the stack tower (modest)
    whose cable runs over its top and under the low pulley at `wheel` toward the athlete."""
    frame = s.fresh()
    s.pad((-0.55, ROW_TOP - PAD, 0.0), (0.22, ROW_TOP - PAD, 0.0), 0.15, PAD)
    s.beam((-0.5, ROW_TOP - 0.09, 0.0), (0.18, ROW_TOP - 0.09, 0.0), 0.06, depth=0.06, mat='frame', obj=frame)
    for x in (-0.42, 0.1):
        s.beam((x, ROW_TOP - 0.09, 0.0), (x, 0.03, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((-0.5, 0.03, 0.0), (MACHINE_X + 0.2, 0.03, 0.0), 0.1, depth=0.05, mat='frame', obj=frame)       # the spine on the floor
    s.beam((-0.42, 0.03, -0.25), (-0.42, 0.03, 0.25), 0.08, depth=0.05, mat='frame', obj=frame)
    foot_plate(s, plate, push, frame)
    # the stack draws its cable down to its own low pulley (at x - 0.21, the wheel) and on to `cable_to`: the wheel
    # itself here, the cable from the wheel to the handle is drawn by the caller
    weight_stack(s, MACHINE_X, 0.0, lift, height=1.35, wide=(1.0, 0.0, 0.0), cable_to=add(wheel, (-0.001, 0.0, 0.0)),
                 low=MACHINE_WHEEL)


# ---------------------------------------------------------------------------------------------- Hammer row machines
HAMMER_HIPS = (0.0, 0.56)       # as chest_press_seated.seated: the free hand lies on the thigh there (idle_on_thigh)
HAMMER_LEAN = 5.0
HAMMER_PLANE = 0.42             # the levers turn in these planes, just outside the hands
CHEST_PAD = 0.16                # the face of the chest pad, in front of the spine line
FOOT_REST = 0.03
BELT_NEAR = 0.28
HAMMER_NEAR = 0.18             # the chest row ends with the hands this far in front of the spine line
# A level overhand grip and the straight arm at the start ran the same way in the picture (the fist read as a flat paddle
# along the grip, review of the finals); grips angled down outward 30° cross the forearm and the palms stay down.
HAMMER_HORN_DROP = 30.0
HAMMER_GRIP_TILT = 20.0        # the chest row's grips: degrees forward from upright (neutral) / back of the hand
# Issue 188 («тренажер должен быть другой»): the axles stood over the middle of the handles' way, so the levers swung
# through the vertical and the plates on them first sank, then rose (no lift over the pull). On the plate-loaded seated
# rows (Hammer Strength Iso-Lateral Row) the levers hang from axles high in front: the whole way of the handle is behind
# the axle, so pulling the handle back swings the lever up and back and every point on it, the plate horn too, rises
# all the way; the weight swings the handles forward and down again. The axles: (x, y) by row.
ROW_PIVOT = {'chest': (0.8, 1.45), 'belt': (0.55, 1.62)}   # low enough that the frame does not shrink the figure (1.78: weak spot of 30)
ROW_POST_AHEAD = 0.32           # the front posts this far in front of the axles (clear of the hands at the start)
CHEST_UP = 0.36                 # the chest row ends at the chest this far up the spine (0.31 read as a pull to the belly)
# the plate horn this share of the way from the axle down the lever. The low row (31): at 0.55 the far plate stood at
# head height and covered the head at the far point (issue 188, tail); low on the lever near the handles, as on the
# iso-lateral low rows, it stays beside the hips and still rises all the way
ROW_HORN = {'chest': 0.7, 'belt': 0.8}
# second fix pass, row 30 (review: the plates hardly rose in the picture, the axles cut by the top edge, 30-1-1 far plate
# beside the head): the chest row's axles further forward and lower (0.67, 1.64 -> 0.8, 1.45; the frame top under the
# fit, the figure stays ~60 %) so the lever swings ~20-50° behind the
# vertical instead of 3-38°, and the horn further down the lever (0.55 -> 0.7): the plates rise 0.16 m, not 0.07


def hammer_legs():
    return {side: {**planted(HAMMER_HIPS[0] + 0.42, 0.25, sign, 14.0), 'pole': (0.3, 1.0, sign * 0.4)} for side, sign in SIDES}


def lever_hand(pivot, near, shoulder, distance, phase):
    """The handle on the arc of a lever about an axle across at `pivot`: from `near` (at the body, the end of the pull)
    the lever turns forward until the hand is `distance` from the shoulder; phase 0 there, 1 back at `near`.
    Returns the hand and the turn from the half way point (to turn the handle with the lever)."""
    z = (0.0, 0.0, 1.0)
    p = (pivot[0], pivot[1], near[2])
    at = lambda angle: add(p, turn(sub(near, p), z, angle))
    way = 1.0 if at(0.01)[0] > near[0] else -1.0
    low, high = 0.0, 1.5
    for _ in range(40):
        mid = 0.5 * (low + high)
        low, high = (mid, high) if length(sub(at(way * mid), shoulder)) < distance else (low, mid)
    full = way * 0.5 * (low + high)
    now = full * (1.0 - phase)
    return at(now), now - 0.5 * full


def hammer_row_frame(s, body, pivots):
    """The plate-loaded seated row (Hammer Strength Iso-Lateral Row type): a seat on a post, a foot rest, the chest pad
    on an arm to a crossbeam in front; two front posts (inside the levers' planes, ahead of the handles' whole way)
    carry top arms back to the axles, from which the levers hang down and back to the handles."""
    frame = s.fresh()
    top = HAMMER_HIPS[1] - SIT_UNDER - 0.012       # REST thighs -0.032 at SIT_UNDER: the seat of a machine is firmer
    s.pad((-0.3, top - PAD, 0.0), (0.12, top - PAD, 0.0), 0.17, PAD)
    s.beam((-0.08, top - 0.08, 0.0), (-0.08, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((-0.28, top - 0.08, 0.0), (0.1, top - 0.08, 0.0), 0.06, mat='frame', obj=frame)
    xs = [p[0] for p in pivots.values()]
    post = max(xs) + ROW_POST_AHEAD
    y = max(p[1] for p in pivots.values())
    inner = HAMMER_PLANE - 0.11
    s.beam((-0.3, 0.03, 0.0), (post, 0.03, 0.0), 0.1, depth=0.05, mat='frame', obj=frame)                  # floor spine
    s.beam((-0.08, 0.03, -0.3), (-0.08, 0.03, 0.3), 0.08, depth=0.05, mat='frame', obj=frame)
    # the foot rest under the feet (on the floor the model's soles stood 4 cm over it)
    s.box((0.25, 0.0, -0.4), (0.62, FOOT_REST, 0.4), 'prop', 0.006)
    # the chest pad: its face CHEST_PAD in front of the spine line from the lower ribs to over the nipples
    s.pad(body.at(0.2, CHEST_PAD + PAD), body.at(0.47, CHEST_PAD + PAD), 0.12, PAD)
    behind = body.at(0.33, CHEST_PAD + 2 * PAD + 0.02)
    s.beam(behind, (post, behind[1], 0.0), 0.07, mat='frame', obj=frame)
    for sign, p in pivots.items():
        z = sign * inner
        s.beam((post, 0.03, z), (post, y + 0.1, z), 0.09, depth=0.09, mat='frame', obj=frame)              # front post
        s.beam((post + 0.04, y + 0.06, z), (p[0] - 0.08, y + 0.06, z), 0.08, depth=0.09, mat='frame', obj=frame)   # top arm
        s.beam((post, y - 0.35, z), (post - 0.25, y + 0.03, z), 0.05, mat='frame', obj=frame)              # gusset
        s.beam((p[0], y + 0.03, z), (p[0], p[1], z), 0.05, mat='frame', obj=frame)                         # axle hanger
        s.tube((p[0], p[1], z), (p[0], p[1], p[2] + sign * 0.06), 0.024, 'steel', obj=frame)                # the axle
        s.beam((post - 0.3, 0.03, z), (post + 0.3, 0.03, z), 0.1, depth=0.05, mat='frame', obj=frame)      # skid
        for h in (0.3, 0.52):
            s.tube((post + 0.045, h, z), (post + 0.26, h, z), 0.026, 'steel', obj=frame)                   # plate pegs
    s.beam((post, y + 0.1, -inner), (post, y + 0.1, inner), 0.09, depth=0.09, mat='frame', obj=frame)
    s.beam((post, behind[1], -inner), (post, behind[1], inner), 0.07, mat='frame', obj=frame)
    s.beam((post + 0.03, 0.03, -inner), (post + 0.03, 0.03, inner), 0.1, depth=0.05, mat='frame', obj=frame)
    return frame


def hammer_row(s, t, o, to='chest'):
    """Sitting in a Hammer row machine, the chest on the upright pad, the feet on the floor: every hand on its own
    lever hanging from an axle high in front. To the chest: the handles high, the hands go level, the elbows out to the
    sides at the height of the shoulder blades, the hands end beside the chest. To the belt: a longer lever, the handles
    low, the hands from forward and down back to beside the waist, the elbows along the ribs."""
    phase = rep(t)
    neutral = o.get('Хват') == 'параллельный'
    one = o.get('Количество рук') == 'одна'
    body = Body((HAMMER_HIPS[0], HAMMER_HIPS[1], 0.0), HAMMER_LEAN)
    legs = hammer_legs()
    z = (0.0, 0.0, 1.0)
    arms, pivots = {}, {}
    high = to == 'chest'
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        if high:
            # beside the lower chest; 0.07 in front of the spine line folded the elbow 137 (hand 0.20 from the shoulder)
            near = body.at(CHEST_UP, HAMMER_NEAR, sign * 0.29)
            pivot = ROW_PIVOT[to] + (sign * HAMMER_PLANE,)
            aim = (1.0, -0.15, 0.0)
            # overhand: the elbows out at the height of the shoulder blades; neutral: lower, nearer the sides
            pole = elbow_pole(body, sign, (0.6, 0.7, 0.45) if neutral else (-0.1, 0.7, 1.0))
        else:
            # issue 192 («локти не должны так сильно уходить назад, движение чуть короче»): the far point 0.04 -> 0.12 in
            # front of the spine line: the elbows ~4 cm less far behind the back, the way ~6 cm shorter. Review: not enough
            # to see; BELT_NEAR further forward so that at the far point the elbow just reaches the plane of the back
            near = body.at(0.15, BELT_NEAR, sign * 0.25)
            pivot = ROW_PIVOT[to] + (sign * HAMMER_PLANE,)   # the low row: from forward and down, back and a little up
            aim = (1.0, -0.55, 0.0)
            pole = elbow_pole(body, sign, (0.9, 0.7, 0.25))
        pivots[sign] = pivot
        moves = not one or sign > 0
        hand, swing = lever_hand(pivot, near, shoulder, 0.965 * reach_along(body, aim), phase if moves else 0.0)
        if high:
            # the forearm keeps ~20° forward-down all the way while the lever swings ±19°: a grip turned with the lever
            # bent the wrist (overhand: back of the hand 37° back at the start, an open hand; neutral: wrist 28 in the
            # loop). The handle is held square to the forearm instead (an overhand grip may roll in the fist anyway).
            square = turn((0.0, 1.0, 0.0), z, -math.radians(HAMMER_GRIP_TILT))
            # overhand: the angled horn grips of these machines, the outer end HAMMER_HORN_DROP lower than the inner
            drop = math.radians(HAMMER_HORN_DROP)
            angled = (0.0, -sign * math.sin(drop), math.cos(drop))
            rod, back = (square, (0.0, 0.0, sign)) if neutral else (angled, square)
        elif neutral:
            rod, back = turn((0.0, 1.0, 0.0), z, swing), (0.0, 0.0, sign)
        else:
            rod, back = z, turn((0.0, 1.0, 0.0), z, swing)
        lever_arm(s, pivot, hand, rod, sign, horn=ROW_HORN[to])
        pole = row_turned(pole, body, sign, hand, ('hammer', to, neutral, one), phase)
        arms[side] = fist(hand, rod, back, pole) if moves else idle_on_thigh()
    hammer_row_frame(s, body, pivots)
    s.figure({'pelvis': body.pelvis, 'lean': HAMMER_LEAN, 'head': 0.6, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- row 30, rebuilt (issue 192)
# The owner: the machine «примерно как сейчас в упражнении 25» (the low-axle lever of row 25 as it was: a first-class
# lever on an axle low in front, the handle above it, the plate horn on an arm on the other side of the axle), the plates
# never through the floor, the handles at shoulder height, the pull straight back and forth, one whole movement (no
# small shoulder-blade movement at the end: the old elbow-turn table zig-zagged 40-20-40° over the last frames).
# Plate-loaded chest-supported rows (Life Fitness / Titan chest-supported row, RRC guide): the handles travel on the fixed
# arc of a long lever, the chest flush on the upright pad, the plates on horns of the lever arms. Here: each lever turns
# about an axle low in front, right under the middle of the handle's way, so the long lever carries the handle almost
# level (it rises ~4 cm in the middle) from arm's length in front of the shoulder back to beside the chest. The plate
# horn sits on a counter-arm pointing FORWARD from the axle (a bell crank): as the handle comes back the lever's top
# swings back and the counter-arm swings up, so the plate rises ~0.2 m and comes down again as the handle goes forward.
CHEST_AXLE_Y = 0.30             # the axles this high; the counter-arm level at the start keeps the plate 0.11 over the floor
CHEST_COUNTER = 0.35            # the counter-arm, axle -> plate horn
CHEST_PLATE_OUT = 0.17          # the plate this far outside the lever's plane (clear of the post outside it)
CHEST_ROW_END = (0.45, 0.20, 0.30)   # far point: up the spine (shoulder height), in front of the spine line, to each side
CHEST_ROW_PLANE = 0.43          # the levers' planes
CHEST_PAD_COLUMN = 0.74         # the post that carries the chest pad, in front of the knees, between the shins


def row_lever(s, pivot, hand, rod, sign, counter):
    """The lever of the chest row: the handle through `hand` along `rod` (as chest_kit.lever_arm: across, the grip bends
    round into the lever's plane; along, a U), the arm down to the hub at `pivot` (its z = the plane), and the counter-arm
    from the hub to the plate horn at `counter` with one plate outward (side `sign`)."""
    plane = pivot[2]
    rod = norm(rod)
    obj = s.fresh()
    up = norm((pivot[0] - hand[0], pivot[1] - hand[1], 0.0))
    ends = [add(hand, mul(rod, -0.075)), add(hand, mul(rod, 0.075))]
    s.tube(ends[0], ends[1], 0.017, 'knurl', obj=obj)
    if abs(rod[2]) > 0.7:
        outer = max(ends, key=lambda e: sign * e[2])
        bend, prev = 0.09, outer
        for k in range(1, 5):
            a = k * math.pi / 8.0
            p = add(add(outer, mul(up, bend * (1.0 - math.cos(a)))), (0.0, 0.0, (plane - outer[2]) * math.sin(a)))
            s.tube(prev, p, 0.019, 'prop', obj=obj)
            prev = p
        foot = prev
    else:
        far = [(e[0], e[1], plane) for e in ends]
        for e, f in zip(ends, far):
            s.tube(e, f, 0.016, 'prop', obj=obj)
        s.beam(far[0], far[1], 0.045, mat='prop', obj=obj)
        foot = lerp3(far[0], far[1], 0.5)
    s.beam(foot, pivot, 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(pivot, (0.0, 0.0, -0.055)), add(pivot, (0.0, 0.0, 0.055)), 0.05, 'prop', obj=obj)
    away = norm(sub(counter, pivot))
    s.beam(pivot, add(counter, mul(away, 0.04)), 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(counter, (0.0, 0.0, -sign * 0.03)), add(counter, (0.0, 0.0, sign * 0.27)), 0.026, 'steel', obj=obj)
    s.plate(add(counter, (0.0, 0.0, sign * CHEST_PLATE_OUT)), (0.0, 0.0, 1.0), 0.19, 0.045)
    return obj


def chest_row_frame(s, body, pivots):
    """Seat on a post, a floor spine from behind the seat to in front of the axles, under each axle a post just outside
    the lever (chest_kit.lever_upright), the posts joined on the floor; the chest pad on an arm forward to its own post
    between the shins."""
    frame = s.fresh()
    top = HAMMER_HIPS[1] - SIT_UNDER - 0.012
    s.pad((-0.3, top - PAD, 0.0), (0.12, top - PAD, 0.0), 0.17, PAD)
    s.beam((-0.08, top - 0.08, 0.0), (-0.08, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((-0.28, top - 0.08, 0.0), (0.1, top - 0.08, 0.0), 0.06, mat='frame', obj=frame)
    x = max(p[0] for p in pivots.values())
    s.beam((-0.3, 0.03, 0.0), (x + 0.45, 0.03, 0.0), 0.1, depth=0.05, mat='frame', obj=frame)
    s.beam((-0.08, 0.03, -0.3), (-0.08, 0.03, 0.3), 0.08, depth=0.05, mat='frame', obj=frame)
    s.box((0.25, 0.0, -0.4), (0.62, FOOT_REST, 0.4), 'prop', 0.006)
    for sign, p in pivots.items():
        lever_upright(s, p, sign)
    out = CHEST_ROW_PLANE + 0.07
    for dx in (-0.35, 0.35):
        s.beam((x + dx, 0.03, -out), (x + dx, 0.03, out), 0.08, depth=0.05, mat='frame', obj=frame)
    s.pad(body.at(0.2, CHEST_PAD + PAD), body.at(0.47, CHEST_PAD + PAD), 0.12, PAD)
    behind = body.at(0.33, CHEST_PAD + 2 * PAD + 0.02)
    s.beam(behind, (CHEST_PAD_COLUMN, behind[1], 0.0), 0.06, mat='frame', obj=frame)
    s.beam((CHEST_PAD_COLUMN, 0.03, 0.0), (CHEST_PAD_COLUMN, behind[1] + 0.04, 0.0), 0.07, mat='frame', obj=frame)
    return frame


def chest_row(s, t, o):
    """Hammer row to the chest (row 30): sitting, the chest on the pad, the feet on the foot rest; each handle at shoulder
    height on its own lever (axle low in front), from arm's length forward straight back to beside the chest, the elbows
    out (overhand) or lower nearer the sides (neutral); the plates on the forward counter-arms rise with the pull."""
    phase = rep(t)
    neutral = o.get('Хват') == 'параллельный'
    one = o.get('Количество рук') == 'одна'
    body = Body((HAMMER_HIPS[0], HAMMER_HIPS[1], 0.0), HAMMER_LEAN)
    z = (0.0, 0.0, 1.0)
    arms, pivots = {}, {}
    up_at, front, side_at = CHEST_ROW_END
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        near = body.at(up_at, front, sign * side_at)
        distance = 0.965 * reach_along(body, (1.0, 0.0, 0.0))
        start_x = shoulder[0] + distance
        for _ in range(4):                  # the axle under the middle of the way: start and far point at one height
            pivot = (0.5 * (start_x + near[0]), CHEST_AXLE_Y, sign * CHEST_ROW_PLANE)
            start, _ = lever_hand(pivot, near, shoulder, distance, 0.0)
            start_x = start[0]
        moves = not one or sign > 0
        hand, swing = lever_hand(pivot, near, shoulder, distance, phase if moves else 0.0)
        full = lever_hand(pivot, near, shoulder, distance, 0.0)[1] * 2.0      # the lever's turn from start to far point
        # the counter-arm level (forward) at the start, swung up by the lever's turn since then
        turned_by = (swing + 0.5 * full) - full
        counter = add(pivot, turn((CHEST_COUNTER, 0.0, 0.0), z, turned_by))
        square = turn((0.0, 1.0, 0.0), z, -math.radians(HAMMER_GRIP_TILT))
        drop = math.radians(HAMMER_HORN_DROP)
        angled = (0.0, -sign * math.sin(drop), math.cos(drop))
        rod, back = (square, (0.0, 0.0, sign)) if neutral else (angled, square)
        # overhand: the elbows out and a little under the hands (at (-0.1, 0.7, 1.0) the upper arm stood straight out to the
        # side at the far point, a rear-delt fly); neutral: lower, nearer the sides
        pole = elbow_pole(body, sign, (0.6, 0.7, 0.45) if neutral else (0.5, 0.7, 0.8))
        if neutral:
            # review of round 192: half way the forearm stands steep while the fixed upright grip leaned 20° forward,
            # nearly along it: the fist could not close and the fingers stuck through the handle's frame like a comb. A
            # swivel grip on the lever end, turned each frame square to the forearm: upright where the forearm is level, its
            # top leaning back toward the athlete as the forearm rises (up to ~30°), palms in
            elbow = two_bone(shoulder, hand, UPPER_ARM, FOREARM, pole)
            rod = perpendicular((0.0, 1.0, 0.0), norm(sub(hand, elbow)))
        row_lever(s, pivot, hand, rod, sign, counter)
        pivots[sign] = pivot
        arms[side] = fist(hand, rod, back, pole, **CROSS_ARM) if moves else idle_on_thigh()
    chest_row_frame(s, body, pivots)
    s.figure({'pelvis': body.pelvis, 'lean': HAMMER_LEAN, 'head': 0.6, 'legs': hammer_legs(), 'arms': arms})


CHEST_ROW_VIEW = (-62.0, 12.0)


ROW_VIEW = (-40.0, 12.0)        # three-quarter from behind, the figure's RIGHT side nearer: the pull, the elbows, the back
# to the chest from more behind: both elbows out wide read; to the belt the elbows going back read better at -40
# Elevation 28, not 14: at 14 the straight arm and the overhand grip at the start both ran to the right of the picture
# (projected slopes -12° and -7°), so the closed fist read as a flat paddle lying along the grip; from higher they part
# (+15° and -13°) and the knuckles show over the grip.
# second pass: lower (14 -> 8: from 14 the plates' swing back toward the camera ate their rise in the picture; lower,
# they rise ~50 px from p0 to p11) and more from behind (-58 -> -70: the far plate clear of the head); fit_top over the
# axles and the top arms (they stay in the frame); the figure ~70 % of the frame height (60 % at -58 / 14 with the axles)
HAMMER_CHEST_VIEW = (-70.0, 8.0, 1.62)      # (the old high-axle chest row; row 30 now uses CHEST_ROW_VIEW)
HAMMER_BELT_VIEW = (-40.0, 14.0)
# One arm (the right one works): these views already have the right side nearer. The old `180 - yaw` put the working
# arm behind the torso and the free hand on the knee on the cable's line. The cable rows go more side-on, so the
# hand on the handle at the waist stays clear of the trunk at the far point.
ONE_ROW_VIEW = (-30.0, 12.0)
ONE_BELT_VIEW = (-55.0, 14.0)   # at -40 the near plate covers the working hand from the quarter to the far point
# Issue 188, rows 26-28 in the real-size crossover: the camera fits the whole machine (3.8 m long, 2.3 m tall); from
# further behind along it (-62) the far tower stays clear behind the athlete's left and the figure is ~1.4x the size
# it has at -40 (v-try sheet vw.jpg); one arm a little more side-on so the working hand at the waist shows
# tail of issue 188: third number fit_top (metres; equipment above it is not fitted): the tops of the 2.3 m towers run out
# of the frame, the low pulley, the cable and the stack with its travel stay in, the figure ~60 % of the frame height
CROSS_ROW_VIEW = (-66.0, 10.0, 1.0)   # tail: -62 -> -72 (towers nearer in the picture, figure ~60 %; far tower still clear)
CROSS_ONE_VIEW = (-64.0, 10.0, 1.0)   # tail: -48 -> -64


def one_arm(view, one):
    """The view, another one for a one-arm option."""
    return lambda o: one if o.get('Количество рук') == 'одна' else view


# second fix pass: the wide two-arm rows 26-1-0, 27-2-0: at -66 the bar end / the elbow touched the far tower's pulley
# box in the picture at the far point; their own view a few degrees less side-on (the shared views stay)
CROSS_WIDE_VIEW = (-60.0, 10.0, 1.0)
# second pass, 28 underhand (review p2: the hands read flat and open at p0; they are closed, ba2/t8.jpg front view): from
# above and behind the fingers over the bar read as a flat palm under it; lower and a little more from the side the fist
# round the bar reads (ba2/t24.jpg)
# issue 192 (weak spot of 188: the figure small in the real-size crossover): -56 -> -66 (as 26/27), elevation kept low
# (4) for the underhand fist; the machine foreshortens, the figure ~1.3x taller (w-192-P3/t2.jpg)
CROSS_UNDER_VIEW = (-66.0, 4.0, 1.0)


def wide_apart(view, one):
    return lambda o: (one if o.get('Количество рук') == 'одна' else
                      CROSS_WIDE_VIEW if o.get('Ширина хвата') == 'широкий' else view)


CLIPS = {
    26: (pulley_row, {'grip': 'прямой', 'place': 'crossover'}, wide_apart(CROSS_ROW_VIEW, CROSS_ONE_VIEW)),
    27: (pulley_row, {'grip': 'параллельный', 'place': 'crossover'}, wide_apart(CROSS_ROW_VIEW, CROSS_ONE_VIEW)),
    28: (pulley_row, {'grip': 'обратный', 'place': 'crossover'}, lambda o: CROSS_UNDER_VIEW),
    29: (pulley_row, {'grip': 'прямой', 'place': 'machine'}, one_arm(ROW_VIEW, ONE_ROW_VIEW)),
    30: (chest_row, {}, CHEST_ROW_VIEW),
    31: (hammer_row, {'to': 'belt'}, one_arm(HAMMER_BELT_VIEW, ONE_BELT_VIEW)),
}
