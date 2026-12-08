"""Presses sitting on an upright bench or in a machine, and standing between the towers of a crossover (sheet rows 22-30):
the weight goes from the shoulders up over the head, or from beside the chest forward (or forward and down)."""
import math

from rig import add, sub, mul, dot, norm, length, perpendicular, lerp, lerp3, rep, within_reach, Body, planted, SIDES
from chest_kit import (model_shoulder, height_for, reach_along, reach_to, fist, flat_palm, incline_bench, bench_rack,
                       cable, d_handle, pulley, lever_arm, lever_frame, cable_crossover, cross_wheel, PAD)
from chest_press import lying, elbow_pole
from kit import weight_stack

SEAT_ANGLE = 80.0               # the back of the bench, degrees over level
SEAT_HIPS = (0.0, 0.56)         # the hip joints of the sitter
# sitting upright, on the model (REST lines of battery.py rest=1): the back cushion this far behind the line from the hip
# joints to the neck, the seat this far under the hip joints (trunk on the back ~-0.008, buttocks on the seat ~-0.02)
SEAT_BACK = 0.084
SEAT_UNDER = 0.115
# the idle hand of a one-arm press lies on the thigh: the middle of the palm here (left side), fingers to the knee
THIGH_PALM = (0.33, 0.645, -0.15)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def turn(v, axis, angle):
    """`v` turned `angle` radians about the unit `axis` (right hand)."""
    c, s = math.cos(angle), math.sin(angle)
    return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1.0 - c)))


def seated(o):
    body, _ = lying(SEAT_ANGLE, SEAT_HIPS)
    fx, fy = body.front[0], body.front[1]
    hinge = (SEAT_HIPS[0] + (-SEAT_BACK + fy * SEAT_UNDER) / fx, SEAT_HIPS[1] - SEAT_UNDER)
    legs = {side: {**planted(SEAT_HIPS[0] + 0.42, 0.25, sign, 14.0), 'pole': (0.3, 1.0, sign * 0.4)} for side, sign in SIDES}
    return body, hinge, legs


def idle_on_thigh():
    arm = flat_palm(THIGH_PALM, (1.0, -0.35, 0.1), (-0.4, 0.2, -1.0))
    arm['palm'] = norm((-0.35, -1.0, 0.0))          # the fingers over the front of the thigh: the wrist not bent back
    return arm


def overhead(body, sign, phase, spread_low, spread_top):
    """A hand from beside the head at the height of the ears up over the shoulder, the arm all but straight."""
    shoulder = model_shoulder(body, sign)
    low = add(shoulder, add(add(mul(body.spine, 0.17), mul(body.front, 0.07)), (0.0, 0.0, sign * (spread_low - 0.189))))
    top = height_for(shoulder, shoulder[0] + 0.03, sign * spread_top, 0.965, reach_along(body, (0.0, 1.0, 0.0)))
    return lerp3(low, top, phase)


# Pressed up, the forearm stands upright under the load in every frame, seen from the front and from the side (edit
# round 176): the hand is placed straight over an elbow that moves on the upper arm's sphere round the model's shoulder.
# The model's arm in generator metres: shoulder joint to elbow, elbow to the middle of the fist. Overhead the collarbone
# lifts the shoulder (reach_along): UP_LIFT of the arm's share pointing up the spine.
UPPER_ARM, FORE = 0.275, 0.32
UP_LIFT = 0.075                 # 0.05 left the dumbbell top at elbow 45, wrists 12 deg inside the elbows
# a bar: the model's elbows came 11-14 deg in front of the wrists (TWISTS) where the generator put them under the fists
BAR_AHEAD = 0.05
# the fixed Smith line: draft 24 gives the wrist 4 deg in front of the elbow at the ends, 13 behind it half way (the
# price of a vertical bar path); 0.025 more forward made the loop force a 60 deg elbow turn (forearms 60 off): keep 0
SMITH_AHEAD = 0.0
UP = (0.0, 1.0, 0.0)


def lifted_shoulder(body, sign, way):
    return add(model_shoulder(body, sign), mul(UP, UP_LIFT * max(0.0, dot(norm(way), body.spine))))


def upright_press(body, sign, phase, low, top, plane=False):
    """An arm pressing up with the forearm upright: `low`, `top` = the elbow's direction off the shoulder at the bottom
    and at the top, as (forward, up, out); the elbow turns evenly between them on the great circle (dumbbells: up
    beside the head), or with `plane` at a constant out part, turning in the plane forward-up (a bar: the grip stays)."""
    a, b = norm(low), norm(top)
    if plane:
        out = lerp(a[2], b[2], phase)
        turn_ = lerp(math.atan2(a[1], a[0]), math.atan2(b[1], b[0]), phase)
        flat = math.sqrt(max(0.0, 1.0 - out * out))
        w = (flat * math.cos(turn_), flat * math.sin(turn_), out)
    else:
        angle = math.acos(max(-1.0, min(1.0, dot(a, b))))
        k = math.sin(angle)
        w = norm(add(mul(a, math.sin((1.0 - phase) * angle) / k), mul(b, math.sin(phase * angle) / k)))
    way = (w[0], w[1], sign * w[2])
    shoulder = model_shoulder(body, sign)
    for _ in range(3):
        elbow = add(shoulder, mul(way, UPPER_ARM))
        hand = add(elbow, mul(UP, FORE))
        shoulder = lifted_shoulder(body, sign, sub(hand, model_shoulder(body, sign)))
    elbow = add(shoulder, mul(way, UPPER_ARM))
    hand = add(elbow, mul(UP, FORE))
    return hand, sub(elbow, lerp3(shoulder, hand, 0.5))


def upright_elbow(shoulder, hand):
    """The elbow that leaves the forearm nearest to upright for a hand at `hand` (on the circle the elbow can take round
    the shoulder-hand line); the pole toward it and its tilt off vertical in degrees."""
    axis = sub(hand, shoulder)
    d = length(axis)
    axis = norm(axis)
    a = (UPPER_ARM ** 2 - FORE ** 2 + d * d) / (2.0 * d)
    r = math.sqrt(max(0.0, UPPER_ARM ** 2 - a * a))
    centre = add(shoulder, mul(axis, a))
    want = sub(sub(hand, mul(UP, FORE)), centre)
    off = norm(sub(want, mul(axis, dot(want, axis))))
    elbow = add(centre, mul(off, r))
    fore = norm(sub(hand, elbow))
    return elbow, sub(elbow, lerp3(shoulder, hand, 0.5)), math.degrees(math.acos(max(-1.0, min(1.0, fore[1]))))


def figure(s, body, legs, arms, head=1.0, tight=False):
    pose = {'pelvis': body.pelvis, 'lean': body.lean, 'head': head, 'legs': legs, 'arms': arms}
    if tight:
        # the presses up: the delts and triceps tints without the skin of the ribs under the raised arm (battery.py)
        pose['tight_arms'] = True
    s.figure(pose)


# ---------------------------------------------------------------------------------------------- free weights, 80° bench
def smith_carriages(s, bar, rail=0.8):
    """What shows the Smith bar runs on its guide rods: a sleeve round each rod over the floor-to-top height and a
    carriage on it that carries the bar, with the hook that locks it on the pegs."""
    obj = s.fresh()
    x, y = bar[0], bar[1]
    for sign in (1.0, -1.0):
        z = sign * rail
        s.tube((x, 0.06, z), (x, 2.05, z), 0.02, 'steel', obj=obj)
        s.block((x, y, z), ((0.055, 0.0, 0.0), (0.0, 0.1, 0.0), (0.0, 0.0, 0.05)), 'prop', 0.012, obj=obj)
        s.beam((x - 0.055, y + 0.03, z), (x - 0.15, y - 0.03, z), 0.03, mat='prop', obj=obj)
    return obj


# The elbow's way off the shoulder for the presses up (forward, up, out of the unit direction), bottom and top. Dumbbells:
# at the bottom the handle at the height of the ears over an elbow a little in front of the shoulders and just under
# them («параллельный»: elbows nearer the trunk and further forward); at the top the arm all but straight, the upper
# arm 20° (15°) out of the vertical. Bar: the elbow straight under the fist (out part 0.081/0.275 for the 0.27 grip),
# the bar from in front of the chin up over the head.
DB_ELBOWS = {False: ((0.08, -0.12, 0.234), (0.02, 0.94, 0.342)), True: ((0.17, -0.12, 0.17), (0.06, 0.96, 0.26))}
BAR_ELBOWS = ((0.181, -0.19, 0.081), (0.06, 0.256, 0.081))
SMITH = {}


def smith_line(body, spread):
    """The Smith bar's fixed x (the one that keeps both forearms the most upright over the whole way) and its bottom
    (in front of the chin) and top (0.965 of the reach) heights."""
    if 'line' not in SMITH:
        shoulder = model_shoulder(body, 1.0)
        low_y = shoulder[1] + 0.13
        best = None
        for k in range(0, 31):
            x = shoulder[0] + 0.01 * k
            top_y = height_for(shoulder, x, spread, 0.965, reach_along(body, (0.3, 1.0, 0.0)))[1]
            worst = 0.0
            for j in range(11):
                hand = (x, lerp(low_y, top_y, j / 10.0), spread)
                worst = max(worst, upright_elbow(lifted_shoulder(body, 1.0, sub(hand, shoulder)), hand)[2])
            if best is None or worst < best[0]:
                best = (worst, x, top_y)
        SMITH['line'] = (best[1], low_y, best[2])
    return SMITH['line']


def seated_press(s, t, o, load='db'):
    """Sitting on a bench with the back at 80°, feet on the floor: dumbbells, a bar or the bar of a Smith machine from the
    height of the shoulders up over the head and back."""
    phase = rep(t)
    body, hinge, legs = seated(o)
    arms = {}
    if load == 'db':
        neutral = o.get('Хват') == 'параллельный'
        for side, sign in SIDES:
            hand, pole = upright_press(body, sign, phase, *DB_ELBOWS[neutral])
            # «прямой»: the handle across, the palms forward; «параллельный»: the handle front to back, palms to each other
            rod = body.front if neutral else (0.0, 0.0, 1.0)
            back = (0.0, 0.0, sign) if neutral else mul(body.front, -1.0)
            s.dumbbell(hand, rod, bias=sign * 0.2)
            arms[side] = fist(hand, rod, back, pole)
    else:
        spread = 0.27
        if load == 'smith':
            # the bar runs straight up and down in front of the face, where the forearms stay the most upright
            x, low_y, top_y = smith_line(body, spread)
            x += BAR_AHEAD + SMITH_AHEAD
            bar = (x, lerp(low_y, top_y, phase), 0.0)
            s.smith(bar)
            smith_carriages(s, bar)
            top = bar
            poles = {sign: upright_elbow(lifted_shoulder(body, sign, sub(add(bar, (0.0, 0.0, sign * spread)), model_shoulder(body, sign))),
                                         add(bar, (0.0, 0.0, sign * spread)))[1] for _, sign in SIDES}
        else:
            hands = {sign: upright_press(body, sign, phase, *BAR_ELBOWS, plane=True) for _, sign in SIDES}
            bar = (hands[1.0][0][0] + BAR_AHEAD, hands[1.0][0][1], 0.0)
            top = add(upright_press(body, 1.0, 1.0, *BAR_ELBOWS, plane=True)[0], (BAR_AHEAD, 0.0, 0.0))
            s.barbell(bar)
            poles = {sign: hands[sign][1] for _, sign in SIDES}
        for side, sign in SIDES:
            arms[side] = fist(add(bar, (0.0, 0.0, sign * spread)), (0.0, 0.0, 1.0), mul(body.front, -1.0), poles[sign])
    figure(s, body, legs, arms, tight=True)
    incline_bench(s, hinge, SEAT_ANGLE, seat_angle=6.0)
    if load == 'bar':
        # the uprights just behind the bar's top, the J-hooks under it
        bench_rack(s, top[0] - 0.1, 0.44, hook=top[1] - 0.09)


# ---------------------------------------------------------------------------------------------- the Hammer machine
def machine_seat(s, hinge, frame, angle=SEAT_ANGLE, back=0.72, seat=0.4, half=0.16):
    """Seat and back cushion of a machine (the faces where incline_bench has them), carried by the machine's frame."""
    a = math.radians(angle)
    hx, hy = hinge
    up_back = (-math.cos(a), math.sin(a), 0.0)
    across = (math.sin(a), math.cos(a), 0.0)
    low = (hx - across[0] * PAD, hy - across[1] * PAD, 0.0)
    s.pad(low, add(low, mul(up_back, back)), half, PAD)
    s.pad((hx, hy - PAD, 0.0), (hx + seat, hy - PAD + seat * math.sin(math.radians(6.0)), 0.0), half, PAD)
    s.beam((hx + 0.2, hy - 0.08, 0.0), (hx + 0.2, 0.03, 0.0), 0.07, mat='frame', obj=frame)            # post under the seat
    s.beam((hx - 0.02, hy - 0.08, 0.0), (hx + 0.32, hy - 0.08, 0.0), 0.06, mat='frame', obj=frame)
    behind = add(add(low, mul(up_back, back * 0.6)), mul(across, -0.06))
    return behind


def lever_turn(pivot, start, shoulder, distance):
    """The turn (radians, about an axle across through `pivot`) that carries a handle from `start` out to `distance` from
    the shoulder: the first one on the way that gets there."""
    z = (0.0, 0.0, 1.0)
    at = lambda angle: add(pivot, turn(sub(start, pivot), z, angle))
    low, high = 0.0, None
    for k in range(1, 151):
        if length(sub(at(k * 0.01), shoulder)) >= distance:
            low, high = (k - 1) * 0.01, k * 0.01
            break
    if high is None:
        return 1.5
    for _ in range(30):
        mid = 0.5 * (low + high)
        low, high = (mid, high) if length(sub(at(mid), shoulder)) < distance else (low, mid)
    return 0.5 * (low + high)


# The levers of the Hammer machines turn about axles across in the top of the frame, just outside the hands (the arms
# never touch them): the forward press over and a little behind the shoulders, the upward press behind the back.
LEVER_PLANE = 0.4
# the upward press: the handles this much further forward of the shoulders than at first (the levers longer by it),
# and this much lower. The axle this far behind and below the first start: low enough that the arc starts in front and
# curls back to over the shoulder at the top (issue 191: 0.22 forward on the old axle ended 0.19 in front of the
# shoulder and the right arm crossed the face)
HAMMER_UP_REACH = 0.17
HAMMER_UP_DROP = 0.04
HAMMER_UP_AXLE = (0.7, 0.36)


def hammer(s, t, o, up=False):
    """A plate-loaded lever machine (Hammer), every arm on its own lever: sitting, the back on the cushion, the handles
    swing on an arc about the axle in the top of the frame, from beside the chest forward (or from the shoulders up over
    the head). A plate on a horn on every lever, plate pegs on the frame."""
    phase = rep(t)
    body, hinge, legs = seated(o)
    neutral = o.get('Хват') == 'параллельный'
    one = o.get('Работа руками') == 'одна'
    frame = s.fresh()
    behind = machine_seat(s, hinge, frame)
    z = (0.0, 0.0, 1.0)
    arms, pivots = {}, []
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        if up:
            start = add(shoulder, add(add(mul(body.spine, 0.15), mul(body.front, 0.08)), (0.0, 0.0, sign * 0.07)))
            pivot = (start[0] - HAMMER_UP_AXLE[0], start[1] - HAMMER_UP_AXLE[1], sign * LEVER_PLANE)
            # longer levers, the same axle: the hands take the handles a little in front of the shoulders (the owner,
            # issue 191: beside the head they swung up behind the shoulder line)
            start = add(start, add(mul(body.front, HAMMER_UP_REACH), mul(body.spine, -HAMMER_UP_DROP)))
            distance = 0.965 * reach_along(body, (0.0, 1.0, 0.0))
            rod = body.front if neutral else z
            back = (0.0, 0.0, sign) if neutral else mul(body.front, -1.0)
            pole = elbow_pole(body, sign, (1.0, -0.8, 0.55) if neutral else (1.0, -0.35, 1.0))
        else:
            start = body.at(0.36, 0.2, sign * 0.27)
            pivot = (shoulder[0] - 0.12, start[1] + 0.85, sign * LEVER_PLANE)
            distance = 0.965 * reach_along(body, body.front)
            rod = body.spine if neutral else z
            back = (0.0, 0.0, sign) if neutral else body.spine
            pole = elbow_pole(body, sign, (0.8, 0.8, 0.45) if neutral else (0.55, 0.8, 1.0))
        start = (start[0], start[1], start[2])
        angle = lever_turn((pivot[0], pivot[1], start[2]), start, shoulder, distance)
        moves = not one or sign > 0
        a = angle * phase if moves else 0.0
        hand = add((pivot[0], pivot[1], start[2]), turn(sub(start, (pivot[0], pivot[1], start[2])), z, a))
        # the handle is fixed to the lever and turns with it: square to the forearm half way
        rod_now, back_now = turn(rod, z, a - angle * 0.5), turn(back, z, a - angle * 0.5)
        lever_arm(s, pivot, hand, rod_now, sign)
        pivots.append((pivot, sign))
        arms[side] = fist(hand, rod_now, back_now, pole) if moves else idle_on_thigh()
    # the frame of the levers (uprights, top beam, struts, plate pegs), a beam across from it to the back cushion
    _, post = lever_frame(s, {sign: pivot for pivot, sign in pivots})
    side = LEVER_PLANE + 0.12
    s.beam((post - 0.03, behind[1], -side), (post - 0.03, behind[1], side), 0.06, mat='frame', obj=frame)
    s.beam(behind, (post - 0.03, behind[1], 0.0), 0.06, mat='frame', obj=frame)
    s.beam((post - 0.03, 0.03, 0.0), (hinge[0] + 0.55, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((hinge[0] + 0.55, 0.03, -0.35), (hinge[0] + 0.55, 0.03, 0.35), 0.08, depth=0.05, mat='frame', obj=frame)
    figure(s, body, legs, arms, tight=up)


# ---------------------------------------------------------------------------------------------- cables
# Every cable row stands in the one crossover of chest_kit (cable_crossover): towers 3.0 m apart, 2.3 m tall, the
# picked plates rising with the cable. The line of the towers per row:
# - seated up (28): just behind the seat, the low pulleys beside the hips; the forearms upright under the handles
#   (pressed up, as with dumbbells);
# - seated and standing forward (27, 29, 30): the athlete a step in front of the towers, so that the cables come from
#   behind the shoulders and the forearm can stay in line with the cable.
SEATED_TOWERS_X = -0.12
SEATED_FORWARD_X = -0.75
SEATED_FORWARD_VIEW = (25.0, 12.0)   # more along the tower line: the seat reads between the towers, the figure is larger (55 drew it beside the far tower)
STANDING_TOWERS_X = -0.45
FORWARD_TOWERS_X = -0.45


def press_grip(neutral, body, sign, fore, up_press):
    """The grip of a cable press, the SAME all the way (no turn of the hand: the sheet says keep the chosen grip).
    Pressed up: «прямой» the handle across, palms forward; «параллельный» the handle front to back, palms to each other.
    Pressed forward (the forearm all but level): «прямой» the handle level across the forearm, palms down;
    «параллельный» the handle upright, palms to each other. Returns rod, back."""
    if up_press:
        return (body.front, (0.0, 0.0, sign)) if neutral else ((0.0, 0.0, 1.0), mul(body.front, -1.0))
    if neutral:
        rod = perpendicular((0.0, 1.0, 0.0), fore)
        return rod, perpendicular((0.0, 0.0, sign), rod)
    rod = perpendicular((0.0, 0.0, 1.0), fore)
    return rod, perpendicular((0.0, 1.0, 0.0), rod)


def handle(s, hand, wheel, rod):
    """A D-handle at `hand` on the cable from `wheel`; returns its ring (cable_crossover draws the cable)."""
    return d_handle(s, hand, rod, norm(sub(wheel, hand)))


def cable_seated(s, t, o, up=False, x=SEATED_TOWERS_X):
    """On an upright bench between the towers of a crossover: the handles from beside the chest forward (pulleys at the
    height of the chest behind), or from the shoulders up (low pulleys)."""
    phase = rep(t)
    body, hinge, legs = seated(o)
    neutral = o.get('Хват') == 'параллельный'
    one = o.get('Работа руками') == 'одна'
    arms, cables = {}, {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        moves = not one or sign > 0
        if up:
            # the forearm upright under the handle from the shoulders to the top (elbow straight under the fist)
            start = upright_press(body, sign, 0.0, *DB_ELBOWS[neutral])[0]
            end = upright_press(body, sign, 1.0, *DB_ELBOWS[neutral])[0]
            height = 0.16
        else:
            start = body.at(0.36, 0.2, sign * 0.3)
            aim = add(shoulder, add(add(body.front, mul(body.spine, -0.1)), (0.0, 0.0, -sign * 0.25)))
            end = reach_to(shoulder, aim, 0.965, reach_along(body, sub(aim, shoulder)))
            height = start[1]
        wheel = cross_wheel(x, sign, height)
        if moves:
            hand = lerp3(start, end, phase)
            fore = norm(sub(hand, add(shoulder, mul(norm(sub(hand, shoulder)), 0.25))))
            if up:
                hand, pole = upright_press(body, sign, phase, *DB_ELBOWS[neutral])
            else:
                # the elbow behind the handle on the cable's line, a little down
                pole = add(norm(sub(wheel, hand)), (0.0, -0.35, 0.0))
            rod, back = press_grip(neutral, body, sign, fore, up)
            arms[side] = fist(hand, rod, back, pole)
            cables[sign] = {'height': height, 'ring': handle(s, hand, wheel, rod), 'hand': hand, 'rest': [start, end]}
        else:
            arms[side] = idle_on_thigh()
            cables[sign] = {'height': height, 'ring': None}
    cable_crossover(s, x, cables)
    figure(s, body, legs, arms, tight=up)
    incline_bench(s, hinge, SEAT_ANGLE, seat_angle=6.0)


def cable_standing(s, t, o, down=False, lean=12.0, x=STANDING_TOWERS_X):
    """Standing a step in front of the towers in a split stance, leaning a little forward: the handles from beside the
    chest straight forward (pulleys at chest height) or forward and down to the lower ribs (pulleys over the shoulders).
    `x`: the line of the towers."""
    phase = rep(t)
    one = o.get('Работа руками') == 'одна'
    ahead = 0.3
    legs = {'l': {**planted(ahead + 0.3, 0.14, -1.0, 8.0), 'pole': (1.0, 0.2, -0.2)},
            'r': {**planted(ahead - 0.28, 0.13, 1.0, 12.0, 0.06), 'pole': (1.0, 0.1, 0.2)}}
    hips = within_reach((ahead, 0.92, 0.0), [(legs['l'], -1.0), (legs['r'], 1.0)])
    body = Body(hips, lean)
    arms, cables = {}, {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        moves = not one or sign > 0
        start = body.at(0.37, 0.2, sign * 0.3)
        if down:
            aim = add(shoulder, add(add(body.front, mul(body.spine, -0.8)), (0.0, 0.0, -sign * 0.2)))
            height = 1.85
        else:
            aim = add(shoulder, add(add(body.front, mul(body.spine, -0.12)), (0.0, 0.0, -sign * 0.25)))
            height = start[1] + 0.05
        end = reach_to(shoulder, aim, 0.955, reach_along(body, sub(aim, shoulder)))
        wheel = cross_wheel(x, sign, height)
        if moves:
            hand = lerp3(start, end, phase)
            fore = norm(sub(hand, add(shoulder, mul(norm(sub(hand, shoulder)), 0.25))))
            rod, back = press_grip(True, body, sign, fore, False)
            pole = add(norm(sub(wheel, hand)), (0.0, -0.35, 0.0))
            arms[side] = fist(hand, rod, back, pole)
            cables[sign] = {'height': height, 'ring': handle(s, hand, wheel, rod), 'hand': hand, 'rest': [start, end]}
        else:
            # the idle arm hangs at the side
            arms[side] = {'hand': body.at(-0.05, 0.02, sign * 0.27)}
            cables[sign] = {'height': height, 'ring': None}
    cable_crossover(s, x, cables)
    s.figure({'pelvis': hips, 'lean': lean, 'head': 0.4, 'legs': legs, 'arms': arms})


def HAMMER_SEATED_VIEW(o):
    """One arm: seen from the side of the working arm (from the other side it pressed at the viewer, the fist over the chin)."""
    return (124.0, 14.0) if o.get('Работа руками') == 'одна' else (56.0, 14.0)


CLIPS = {
    22: (seated_press, {'load': 'db'}, (72.0, 12.0)),   # from the front: a dumbbell across and one front to back look alike at 42
    23: (seated_press, {'load': 'bar'}, (66.0, 12.0)),
    24: (seated_press, {'load': 'smith'}, (70.0, 12.0)),
    25: (hammer, {'up': False}, HAMMER_SEATED_VIEW),
    26: (hammer, {'up': True}, (40.0, 14.0)),
    27: (cable_seated, {'up': False, 'x': SEATED_FORWARD_X}, SEATED_FORWARD_VIEW),
    28: (cable_seated, {'up': True}, (50.0, 10.0)),     # round 176: the figure larger in the full-size crossover
    29: (cable_standing, {'down': True}, (72.0, 10.0)),
    # the sheet: split stance, a slight lean from the hips; from the front the towers stand either side of him
    30: (cable_standing, {'down': False, 'lean': 20.0, 'x': FORWARD_TOWERS_X}, (72.0, 10.0)),   # at 50 he stood by the near tower
}
