"""Shared pieces of the chest exercises: where the model's shoulders and hands are, benches, racks, cables, handles.

The arms are the movers here. The model that is drawn has its own shoulders (higher up the trunk, further out and, on a
trunk that leans back, further forward than the generator's figure has them) and shorter arms, so the hands are placed
from the model's shoulders with the model's reach, not from the figure's: then the model's arm gets to the bar with the
elbow bent as the pose means it, and nothing hangs off the hand. The numbers are measured on the model (see the guide)."""
import math

from rig import add, sub, mul, dot, norm, length, perpendicular, lerp, Body, SIDES

# The model's shoulder joint (head of upperarm01) on the trunk of a pose: this far up the spine from the hip joints, this
# far to the side; how far in front of the spine line depends on how much of the lean the spine itself takes.
SHOULDER_UP = 0.467
SHOULDER_SIDE = 0.189
SHOULDER_FRONT = 0.026          # with no bend along the spine; minus SHOULDER_FRONT_BEND for every degree of that bend
SHOULDER_FRONT_BEND = 0.0025
# From the shoulder joint to the middle of a closed fist (the axis of what it holds) with the arm straight, and to the
# middle of a palm laid flat; the generator's figure has 0.55 for both. Measured on the model in the pose (TWISTS
# 'elbow bent' of battery.py debug=1): the middle of a fist is 0.09 past the wrist, and a shoulder that reaches is drawn
# 3-4 cm toward the hand by the collarbone, so the reach is longer than the arm; most for an arm held out in front of the
# chest (REACH_FRONT more, see reach_along).
REACH_FIST = 0.595
REACH_FRONT = 0.05
REACH_PALM = 0.578
# The skin of the trunk off the line from the hip joints to the neck, on the side of the chest and of the back, at the
# height of the nipples (0.36 up the spine), for a trunk that lies (|lean| >= 45) or stands (lean 0).
CHEST_SKIN = {'lying': 0.178, 'standing': 0.157, 'prone': 0.128}
BACK_SKIN = {'lying': 0.054, 'standing': 0.074, 'prone': 0.104}
NIPPLES = 0.36
BAR = 0.0145                    # radius of a bar or a handle the model's fist closes round


def spine_bend(lean, spine=None):
    """How much of the lean the model's spine takes (battery.trunk): the rest is at the hips."""
    return max(-8.0, min(12.0, 0.2 * lean)) if spine is None else spine


def model_shoulder(body, sign, spine=None):
    front = SHOULDER_FRONT - SHOULDER_FRONT_BEND * spine_bend(body.lean, spine)
    return body.at(SHOULDER_UP, front, sign * SHOULDER_SIDE)


def toward(origin, direction, distance):
    return add(origin, mul(norm(direction), distance))


def reach_along(body, direction, reach=REACH_FIST):
    """The model's reach toward `direction` from the shoulder: the collarbone draws the shoulder out after an arm held
    in front of the chest (most), raised toward the head, or taken back behind the trunk. Fitted to the bends of the
    elbows the solver gives (battery.py debug=1, TWISTS 'elbow bent') in presses, flyes and the crossover."""
    way = norm(direction)
    ahead, up = dot(way, body.front), dot(way, body.spine)
    return reach + REACH_FRONT * (max(0.0, ahead) ** 2 + max(0.0, up) + max(0.0, -ahead))


def reach_to(shoulder, aim, share=0.96, reach=REACH_FIST):
    """The point `share` of the model's reach from the shoulder, in the direction of `aim` (a point)."""
    return toward(shoulder, sub(aim, shoulder), share * reach)


def height_for(shoulder, x, z, share=0.96, reach=REACH_FIST, up=(0.0, 1.0, 0.0)):
    """The point above (along `up`) the line at world x, z, that is `share` of the model's reach from the shoulder."""
    flat = (x - shoulder[0]) ** 2 + (z - shoulder[2]) ** 2
    rise = math.sqrt(max(0.0, (share * reach) ** 2 - flat))
    return (x, shoulder[1] + rise, z)


def arc(shoulder, start, end, part, distance):
    """A hand that keeps `distance` from the shoulder and turns evenly from direction `start` to `end` (a fly, a crossover:
    the elbow stays bent the same, the arm swings at the shoulder). `distance` may be a function of the direction."""
    a, b = norm(start), norm(end)
    angle = math.acos(max(-1.0, min(1.0, dot(a, b))))
    if angle < 1e-6:
        way = a
    else:
        k = math.sin(angle)
        way = norm(add(mul(a, math.sin((1.0 - part) * angle) / k), mul(b, math.sin(part * angle) / k)))
    return toward(shoulder, way, distance(way) if callable(distance) else distance)


def bent_reach(bend, reach=REACH_FIST):
    """Shoulder to fist of an arm whose elbow is bent `bend` degrees off straight (upper arm 0.275, forearm with fist the rest)."""
    upper = 0.275
    fore = reach - upper
    a = math.radians(180.0 - bend)
    return math.sqrt(upper * upper + fore * fore - 2.0 * upper * fore * math.cos(a))


def fist(hand, rod, back, pole, **keys):
    """An arm whose fist is closed round a rod through `hand`; `back`: where the back of the hand faces; `pole`: where the
    elbow looks. 'placed': the model's hand goes to `hand` itself (battery.py), not where the figure's own arm ends."""
    arm = {'hand': hand, 'grip': (norm(rod), norm(back)), 'pole': pole, 'placed': True}
    arm.update(keys)
    return arm


def flat_palm(hand, fingers, pole):
    """A hand that stands on the floor on its palm, at this point whether the generator's arm gets there or not."""
    return {'hand': hand, 'pole': pole, 'palm': (0.0, -1.0, 0.0), 'fingers': norm(fingers), 'planted': True, 'placed': True}


# ---------------------------------------------------------------------------------------------- benches and frames
PAD = 0.035          # half the thickness of a cushion
TOP = 0.44           # the top of a flat bench, metres over the floor


def legs_under(s, points, top, obj=None):
    """Posts from a cushion down to the floor, each on a foot across."""
    obj = obj if obj is not None else s.fresh()
    for x, z in points:
        s.beam((x, top - 0.02, z), (x, 0.03, z), 0.05, mat='frame', obj=obj)
        s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=obj)
    return obj


def flat_bench(s, x0, x1, top=TOP, half=0.15):
    """A flat bench from x0 to x1: the cushion, a beam under it, two legs."""
    s.pad((x0, top - PAD, 0.0), (x1, top - PAD, 0.0), half, PAD)
    frame = s.fresh()
    s.beam((x0 + 0.08, top - 0.09, 0.0), (x1 - 0.08, top - 0.09, 0.0), 0.06, depth=0.06, mat='frame', obj=frame)
    legs_under(s, [(x0 + 0.1, 0.0), (x1 - 0.1, 0.0)], top - 0.09, frame)
    return frame


def incline_bench(s, hinge, angle, back=0.78, seat=0.38, seat_angle=12.0, top=TOP, half=0.15):
    """An adjustable bench: the back cushion rises from `hinge` (x, y of the top of the cushions where back and seat meet)
    at `angle` degrees over level toward -x, the seat goes forward from it, its front a little higher."""
    a, b = math.radians(angle), math.radians(seat_angle)
    hx, hy = hinge
    up_back = (-math.cos(a), math.sin(a), 0.0)
    across_back = (math.sin(a), math.cos(a), 0.0)           # out of the face of the back cushion
    low = (hx - across_back[0] * PAD, hy - across_back[1] * PAD, 0.0)
    s.pad(low, add(low, mul(up_back, back)), half, PAD)
    seat_dir = (math.cos(b), math.sin(b), 0.0)
    seat_low = (hx, hy - PAD, 0.0)
    s.pad(seat_low, add(seat_low, mul(seat_dir, seat)), half, PAD)
    frame = s.fresh()
    foot_back, foot_front = hx - max(0.45, back * math.cos(a) * 0.8), hx + seat * 0.9
    s.beam((foot_back, 0.03, 0.0), (foot_front, 0.03, 0.0), 0.06, depth=0.05, mat='frame', obj=frame)
    for x in (foot_back, foot_front):
        s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=frame)
    s.beam((hx + 0.05, hy - 0.09, 0.0), (hx + 0.05, 0.03, 0.0), 0.06, mat='frame', obj=frame)       # post under the seat
    brace_at = add((hx, hy, 0.0), mul(up_back, back * 0.55))
    brace_at = add(brace_at, mul(across_back, -0.09))
    s.beam(brace_at, (brace_at[0] + 0.12, 0.03, 0.0), 0.05, mat='frame', obj=frame)                  # strut under the back
    return frame


def bench_rack(s, x, top, z=0.55, hook=None):
    """Two uprights at the head end of a flat bench with J-hooks at height `hook`, joined at the floor."""
    hook = hook if hook is not None else top + 0.55
    frame = s.fresh()
    for sign in (1.0, -1.0):
        s.beam((x, 0.03, sign * z), (x, hook + 0.18, sign * z), 0.06, mat='frame', obj=frame)
        s.beam((x - 0.25, 0.03, sign * z), (x + 0.25, 0.03, sign * z), 0.07, depth=0.05, mat='frame', obj=frame)
        s.beam((x, hook, sign * z), (x + 0.07, hook, sign * z), 0.04, mat='frame', obj=frame)          # the J-hook
        s.beam((x + 0.07, hook - 0.01, sign * z), (x + 0.07, hook + 0.05, sign * z), 0.03, mat='frame', obj=frame)
    s.beam((x, 0.03, -z), (x, 0.03, z), 0.07, depth=0.05, mat='frame', obj=frame)
    return frame


def decline_bench(s, end, angle, length=1.12, half=0.15):
    """A decline bench: one cushion whose top runs from `end` (x, y of its top at the high, foot end) down toward -x at
    `angle` degrees under level; a frame under it. Returns the frame and x of its front foot (for leg_hooks)."""
    a = math.radians(abs(angle))
    down = (-math.cos(a), -math.sin(a), 0.0)
    across = (-math.sin(a), math.cos(a), 0.0)              # out of the face of the cushion
    high = (end[0] - across[0] * PAD, end[1] - across[1] * PAD, 0.0)
    s.pad(high, add(high, mul(down, length)), half, PAD)
    frame = s.fresh()
    under = lambda share, drop: add(add((end[0], end[1], 0.0), mul(down, length * share)), mul(across, -drop))
    head, hips = under(0.85, 0.09), under(0.1, 0.09)
    foot_back, foot_front = head[0], hips[0] + 0.3
    s.beam((foot_back, 0.03, 0.0), (foot_front, 0.03, 0.0), 0.06, depth=0.05, mat='frame', obj=frame)
    for x in (foot_back, foot_front):
        s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=frame)
    s.beam(head, hips, 0.06, depth=0.06, mat='frame', obj=frame)                                    # beam under the cushion
    s.beam(head, (head[0], 0.03, 0.0), 0.05, mat='frame', obj=frame)                                 # post at the head end
    s.beam(hips, (hips[0], 0.03, 0.0), 0.06, mat='frame', obj=frame)                                 # post under the hips
    return frame, foot_front


# Rollers of the decline leg hold off the generator's joints: knee roller (along the thigh from the knee, along the back
# of the thigh), ankle roller (up the shin from the ankle, in front of the shin line).
KNEE_ROLL = (-0.146, 0.119)        # with chest_press.DECLINE_SHIN 50 (knee 105 deg); -0.212 with the shins at 18
ANKLE_ROLL = (0.075, 0.060)


def leg_hooks(s, joints, foot_x, sides=('r', 'l')):
    """The leg hold of a decline bench: a padded roller in the fold of the knees (under the ends of the thighs) and one
    on the front of the shins over the ankles, on a post from the bench's front foot at `foot_x`."""
    def roller(points):
        x = sum(p[0] for p in points) / len(points)
        y = sum(p[1] for p in points) / len(points)
        zs = [p[2] for p in points]
        s.blob([((x, y, max(zs) + 0.09), 0.05), ((x, y, min(zs) - 0.09), 0.05)], 'pad')
        return (x, y, 0.0)
    knees, ankles = [], []
    for side in sides:
        limb = joints[side]
        thigh = norm(sub(limb['knee'], limb['hip']))
        under = perpendicular((0.0, -1.0, 0.0), thigh)       # the back of the thigh
        # round 194: the model's hamstrings and calf fill the fold of the knee (0.1 / 0.105 left the roller 4.8 cm in the
        # skin); the roller lies deeper in the fold, on the skin of both (measured on the posed model, 1-3 mm off it)
        knees.append(add(add(limb['knee'], mul(thigh, KNEE_ROLL[0])), mul(under, KNEE_ROLL[1])))
        shin = norm(sub(limb['knee'], limb['ankle']))
        # on the front of the shin (0.092 left a 3.5 cm gap to the model's shin)
        ankles.append(add(add(limb['ankle'], mul(shin, ANKLE_ROLL[0])), mul(limb['shin_back'], -ANKLE_ROLL[1])))
    knee, ankle = roller(knees), roller(ankles)
    frame = s.fresh()
    s.beam((foot_x, 0.03, 0.0), knee, 0.05, mat='frame', obj=frame)
    s.beam(add(knee, mul(norm(sub(ankle, knee)), 0.05)), ankle, 0.035, mat='frame', obj=frame)
    return frame


def cable_tower(s, x, z, wheel, toward, lift=0.0, top=2.25):
    """One tower of a cable crossover standing at (x, z): the upright, its foot, the arm that carries the pulley `wheel`
    (turned so the cable leaves it toward the point `toward`), the weight stack behind it."""
    frame = s.fresh()
    s.beam((x, 0.03, z), (x, top, z), 0.08, mat='frame', obj=frame)
    s.beam((x - 0.35, 0.03, z), (x + 0.35, 0.03, z), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((x, wheel[1], z), wheel, 0.035, mat='frame', obj=frame)
    pull = sub(toward, wheel)
    flat = norm((pull[0], 0.0, pull[2])) if abs(pull[0]) + abs(pull[2]) > 1e-6 else (0.0, 0.0, 1.0)
    pulley(s, wheel, (-flat[2], 0.0, flat[0]), obj=frame)
    from kit import weight_stack
    weight_stack(s, x - 0.28, z, lift, height=1.6, wide=(1.0, 0.0, 0.0))
    return frame


def crossover_frame(s, x, half, pulls, lift=0.0, top=2.25):
    """A cable crossover: towers at z = +-half, `pulls` = {sign: (wheel, ring)}: each cable runs from the pulley wheel to
    the ring of its handle (d_handle); the top beam joins the towers."""
    for sign, (wheel, ring) in pulls.items():
        cable_tower(s, x, sign * half, wheel, ring, lift, top)
        cable(s, ring, wheel)
    s.beam((x, top, -half), (x, top, half), 0.07, mat='frame', obj=s.fresh())


# ---------------------------------------------------------------------------------------------- the cable crossover
# ONE machine for every crossover row (edit round 176): sized after commercial dual-stack crossovers (Body-Solid:
# 164" x 29" x 84" = 4.17 x 0.74 x 2.13 m; a 4.24 x 0.75 x 2.39 m unit; 2:1 cable ratio, 18-23 pulley heights). Two
# towers 2.3 m tall whose stacks stand CROSS_HALF to each side of the middle (3.0 m apart), joined by a top beam. Each
# tower: front and back posts round the weight stack on its guide rods, a cap with the crown pulley, a rail on its
# inner side with the pulley carriage that pins anywhere from CROSS_LOW to CROSS_HIGH. The cable runs from the top of
# the stack over the crown, along the cap to the rail, down the rail to the carriage and out to the handle; the picked
# plates rise by CROSS_RATIO of the cable's travel out of the carriage (2:1 machine), the rest stay down.
CROSS_HALF = 1.5            # the middle of each stack off the middle line
CROSS_TOP = 2.3
CROSS_RAIL = 0.24           # the carriage rail this far inside the stack's middle
CROSS_WHEEL = 0.075         # the carriage pulley this far inside the rail
CROSS_LOW, CROSS_HIGH = 0.12, 2.12
CROSS_RATIO = 0.5
CROSS_PLATES, CROSS_PICKED = 14, 5
CROSS_PLATE, CROSS_GAP = 0.031, 0.006


def cross_wheel(x, sign, height, half=CROSS_HALF):
    """The middle of the carriage pulley of the tower on side `sign`, the carriage pinned at `height` (clamped to the
    rail). The pulley swivels; its middle does not move with the pull."""
    y = max(CROSS_LOW, min(CROSS_HIGH, height))
    return (x, y, sign * (half - CROSS_RAIL - CROSS_WHEEL))


def cross_lift(wheel, hand, rest):
    """How high the picked plates stand: CROSS_RATIO of how much further the hand is from the pulley than at the rest
    point. `rest`: a point, a list of points (the nearest to the pulley counts: the ends of the path), or a number
    (the cable travel in metres, given directly)."""
    if isinstance(rest, (int, float)):
        return CROSS_RATIO * max(0.0, rest)
    points = [rest] if isinstance(rest[0], (int, float)) else list(rest)
    near = min(length(sub(p, wheel)) for p in points)
    return CROSS_RATIO * max(0.0, length(sub(hand, wheel)) - near)


def cross_stack(s, x, z, lift, obj, wide=(1.0, 0.0, 0.0)):
    """The weight stack of a crossover tower: plates on two guide rods, the top CROSS_PICKED of them lifted by `lift`
    with the selector rod and the pin; returns the point the cable leaves the top of the stack."""
    thin = (-wide[2], 0.0, wide[0])
    at = lambda along, y, out=0.0: (x + wide[0] * along + thin[0] * out, y, z + wide[2] * along + thin[2] * out)
    for off in (-0.075, 0.075):
        s.tube(at(off, 0.05), at(off, CROSS_TOP - 0.1), 0.009, 'steel', obj=obj)                    # guide rods
    count, picked = CROSS_PLATES, CROSS_PICKED
    for k in range(count):
        y = 0.08 + (CROSS_PLATE + CROSS_GAP) * k + CROSS_PLATE / 2 + (lift if k >= count - picked else 0.0)
        s.block(at(0.0, y), (mul(wide, 0.13), (0.0, CROSS_PLATE / 2, 0.0), mul(thin, 0.05)), 'stack', 0.004, obj=obj)
    top = 0.08 + (CROSS_PLATE + CROSS_GAP) * count + lift
    pin = 0.08 + (CROSS_PLATE + CROSS_GAP) * (count - picked) + CROSS_PLATE / 2 + lift
    s.tube(at(0.0, pin, 0.045), at(0.0, pin, 0.095), 0.006, 'steel', obj=obj)                         # selector pin
    s.tube(at(0.0, 0.09 + lift), at(0.0, top), 0.011, 'knurl', obj=obj)                              # selector rod
    s.block(at(0.0, top + 0.014), (mul(wide, 0.08), (0.0, 0.014, 0.0), mul(thin, 0.035)), 'prop', 0.003, obj=obj)
    return at(0.0, top + 0.028)


def cross_tower(s, x, sign, wheel, ring, lift, half=CROSS_HALF):
    """One tower: posts, base, cap, crown and rail pulleys, the stack, the rail with the carriage at the wheel's height,
    the swivel pulley turned to the handle, and the cable all the way from the stack to `ring` (None: the handle
    hangs from the pulley)."""
    frame = s.fresh()
    z, rail = sign * half, sign * (half - CROSS_RAIL)
    out = sign * (half + 0.13)
    for px in (x - 0.2, x + 0.2):                                                                     # stack posts
        s.beam((px, 0.05, z), (px, CROSS_TOP - 0.06, z), 0.07, mat='frame', obj=frame)
    s.beam((x - 0.42, 0.025, z), (x + 0.42, 0.025, z), 0.6, depth=0.05, mat='frame', obj=frame)        # base plate
    s.beam((x, 0.05, rail), (x, CROSS_TOP - 0.06, rail), 0.07, depth=0.07, mat='frame', obj=frame)    # carriage rail
    # the cap over stack and rail, the outer side closed by a post at the back
    s.beam((x, CROSS_TOP - 0.03, out), (x, CROSS_TOP - 0.03, rail - sign * 0.04), 0.46, depth=0.07, mat='frame', obj=frame)
    s.beam((x - 0.2, 0.05, out), (x - 0.2, CROSS_TOP - 0.06, out), 0.06, mat='frame', obj=frame)
    s.beam((x - 0.2, 0.9, out), (x - 0.2, 0.9, z), 0.04, mat='frame', obj=frame)
    top = cross_stack(s, x, z, lift, frame)
    crown, corner = (x, CROSS_TOP - 0.115, z), (x, CROSS_TOP - 0.115, rail - sign * 0.045)
    for at in (crown, corner):
        s.tube(add(at, (-0.014, 0.0, 0.0)), add(at, (0.014, 0.0, 0.0)), 0.045, 'prop', obj=frame)
    # the carriage on the rail: a sleeve, the pin knob, the bracket out to the swivel pulley
    y = wheel[1]
    s.block((x, y, rail), ((0.06, 0.0, 0.0), (0.0, 0.075, 0.0), (0.0, 0.0, 0.055)), 'prop', 0.01, obj=frame)
    s.tube((x + 0.06, y + 0.03, rail), (x + 0.1, y + 0.03, rail), 0.012, 'steel', obj=frame)
    s.tube((x + 0.1, y + 0.03, rail), (x + 0.11, y + 0.03, rail), 0.02, 'pad', obj=frame)
    s.beam((x, y, rail), (x, y, wheel[2] - sign * 0.03), 0.03, mat='prop', obj=frame)
    end = ring if ring is not None else (wheel[0], wheel[1] - 0.3, wheel[2])
    pull = sub(end, wheel)
    flat = (pull[0], 0.0, pull[2])
    axis = norm((-flat[2], 0.0, flat[0])) if length(flat) > 0.05 else (1.0, 0.0, 0.0)
    pulley(s, wheel, axis, obj=frame)
    s.block(wheel, (mul(axis, 0.024), (0.0, 0.055, 0.0), mul(norm(perpendicular((0.0, 0.0, 1.0) if abs(axis[2]) < 0.9 else (1.0, 0.0, 0.0), axis)), 0.05)),
            'prop', 0.01, obj=frame)                                                                 # pulley housing
    # the cable: stack -> crown -> along the cap -> down the rail -> into the carriage -> out to the handle
    down = (x + 0.055, CROSS_TOP - 0.115, rail - sign * 0.045)
    cable(s, top, add(crown, (0.0, -0.04, 0.0)))
    cable(s, add(crown, (0.0, 0.045, 0.0)), add(corner, (0.0, 0.045, 0.0)))
    cable(s, down, (x + 0.055, y + 0.08, rail - sign * 0.045))
    cable(s, (x + 0.055, y + 0.08, rail - sign * 0.045), wheel)
    cable(s, wheel, end)
    if ring is None:
        s.tube(add(end, (0.0, 0.0, -0.065)), add(end, (0.0, 0.0, 0.065)), 0.015, 'knurl', obj=frame)
        for k in (-1.0, 1.0):
            s.tube(add(end, (0.0, 0.0, k * 0.072)), add(end, (0.0, 0.075, k * 0.02)), 0.006, 'prop', obj=frame)
    return frame


def cable_crossover(s, x, cables, half=CROSS_HALF, bench=None):
    """The cable crossover (one look for every row). `x`: the line of the towers (generator x of the stacks, rails and
    pulleys). `cables` = {sign: {'height': carriage height, 'ring': the handle's ring this frame (d_handle) or None for
    a handle hanging unused, 'hand': the hand this frame, 'rest': where the hand is when the stack rests (a point,
    the path's end points, or the cable travel in metres)}}; a side missing from `cables` gets its carriage at
    CROSS_LOW with a hanging handle. `bench`: (x0, x1) draws a flat bench along the middle. Returns {sign: lift}."""
    lifts = {}
    for sign in (1.0, -1.0):
        c = cables.get(sign) or {'height': CROSS_LOW, 'ring': None}
        wheel = cross_wheel(x, sign, c['height'], half)
        lift = cross_lift(wheel, c['hand'], c['rest']) if c.get('ring') is not None and 'rest' in c else 0.0
        cross_tower(s, x, sign, wheel, c.get('ring'), lift, half)
        lifts[sign] = lift
    rail = half - CROSS_RAIL
    s.beam((x, CROSS_TOP - 0.03, -rail), (x, CROSS_TOP - 0.03, rail), 0.08, depth=0.1, mat='frame', obj=s.fresh())
    s.tube((x + 0.25, CROSS_TOP - 0.12, -rail + 0.3), (x + 0.25, CROSS_TOP - 0.12, rail - 0.3), 0.016, 'knurl')   # pull-up bar
    s.beam((x, CROSS_TOP - 0.06, -0.6), (x + 0.25, CROSS_TOP - 0.12, -0.6), 0.03, mat='frame')
    s.beam((x, CROSS_TOP - 0.06, 0.6), (x + 0.25, CROSS_TOP - 0.12, 0.6), 0.03, mat='frame')
    if bench is not None:
        flat_bench(s, bench[0], bench[1])
    return lifts


def lever_arm(s, pivot, hand, rod, sign, plane=None, horn=0.72, plate=0.19, lift=0.0):
    """The lever of a plate-loaded (Hammer, iso-lateral) machine, one per arm: it turns about an axle across at `pivot`
    in the plane z = `plane` (default the pivot's) just outside the hand, and ends in its own short handle through
    `hand` along `rod`. Across: the grip runs on outward and bends round toward the axle into the lever; along: a U
    from both ends of the grip. A plate horn `horn` of the way from the axle (on the hands' side) with one plate,
    outward (side `sign`), on a bracket `lift` up off the lever when given. The two handles never meet: each stops
    0.075 inside its hand."""
    plane = pivot[2] if plane is None else plane
    rod = norm(rod)
    obj = s.fresh()
    up = norm((pivot[0] - hand[0], pivot[1] - hand[1], 0.0))       # from the handle toward the axle
    ends = [add(hand, mul(rod, -0.075)), add(hand, mul(rod, 0.075))]
    s.tube(ends[0], ends[1], 0.017, 'knurl', obj=obj)
    if abs(rod[2]) > 0.7:                                   # across: a quarter round from the outer end to the lever
        outer = max(ends, key=lambda e: sign * e[2])
        bend, prev = 0.09, outer
        for k in range(1, 5):
            a = k * math.pi / 8.0
            p = add(add(outer, mul(up, bend * (1.0 - math.cos(a)))), (0.0, 0.0, (plane - outer[2]) * math.sin(a)))
            s.tube(prev, p, 0.019, 'prop', obj=obj)
            prev = p
        foot = prev
    else:                                                   # along: both ends out to a short bar in the lever's plane
        far = [(e[0], e[1], plane) for e in ends]
        for e, f in zip(ends, far):
            s.tube(e, f, 0.016, 'prop', obj=obj)
        s.beam(far[0], far[1], 0.045, mat='prop', obj=obj)
        foot = lerp3(far[0], far[1], 0.5)
    at = (pivot[0], pivot[1], plane)
    s.beam(foot, at, 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(at, (0.0, 0.0, -0.055)), add(at, (0.0, 0.0, 0.055)), 0.05, 'prop', obj=obj)
    peg = lerp3(at, foot, horn)
    if lift:                                                # the horn on a short bracket up off the lever (in its plane)
        along = norm(sub(foot, at))
        off = (-along[1], along[0], 0.0) if along[0] >= 0.0 else (along[1], -along[0], 0.0)
        top = add(peg, mul(off, lift))
        s.beam(peg, top, 0.05, depth=0.06, mat='prop', obj=obj)
        peg = top
    s.tube(add(peg, (0.0, 0.0, -sign * 0.03)), add(peg, (0.0, 0.0, sign * 0.25)), 0.026, 'steel', obj=obj)
    s.plate(add(peg, (0.0, 0.0, sign * 0.13)), (0.0, 0.0, 1.0), plate, 0.045)
    return obj


def lever_upright(s, pivot, sign, out=0.07):
    """The post that carries the axle of a lever (lever_arm) at `pivot`, just outside it, on a foot along x."""
    frame = s.fresh()
    z = pivot[2] + sign * out
    s.tube((pivot[0], pivot[1], pivot[2]), (pivot[0], pivot[1], z + sign * 0.03), 0.02, 'steel', obj=frame)
    s.beam((pivot[0], 0.03, z), (pivot[0], pivot[1] + 0.08, z), 0.08, mat='frame', obj=frame)
    s.beam((pivot[0] - 0.35, 0.03, z), (pivot[0] + 0.35, 0.03, z), 0.08, depth=0.05, mat='frame', obj=frame)
    return frame


def lever_frame(s, pivots, out=0.12, back=0.34, pegs=3, front=True):
    """The welded frame of a plate-loaded (Hammer) lever machine, the levers (lever_arm) on axles at its top: `pivots` =
    {sign: axle point}, the user's back toward -x. Each side: a tall rear post `back` behind the axles with
    plate-storage pegs on its back, a top arm from it forward over the axle (`out` outside the lever) with a gusset
    under it, a skid on the floor; crossbeams join the posts at the top, the arms at the front and the posts at the
    floor and low down (`front`: also the arms at the front). Returns the frame and x of the posts (to tie the bench or the seat to)."""
    frame = s.fresh()
    post = min(p[0] for p in pivots.values()) - back
    zs = {}
    for sign, p in pivots.items():
        z = p[2] + sign * out
        zs[sign] = (z, p[1])
        s.tube(p, (p[0], p[1], z + sign * 0.05), 0.024, 'steel', obj=frame)                            # the axle
        s.beam((post - 0.06, 0.03, z), (post, p[1] + 0.05, z), 0.1, mat='frame', obj=frame)            # rear post
        s.beam((post - 0.04, p[1], z), (p[0] + 0.16, p[1], z), 0.09, depth=0.11, mat='frame', obj=frame)  # top arm
        s.beam((post, p[1] - 0.42, z), (p[0] - 0.02, p[1] - 0.04, z), 0.06, mat='frame', obj=frame)    # gusset
        s.beam((post - 0.4, 0.03, z), (post + 0.6, 0.03, z), 0.1, depth=0.05, mat='frame', obj=frame)  # skid
        for k in range(pegs):
            y = 0.32 + 0.34 * k
            if y > p[1] - 0.3:
                break
            at = (post - 0.05 - 0.06 * (1.0 - y / (p[1] + 0.05)), y, z)                                # back face of the post
            s.tube(at, add(at, (-0.24, 0.0, 0.0)), 0.026, 'steel', obj=frame)
    (za, ya), (zb, yb) = zs[min(zs)], zs[max(zs)]
    y = min(ya, yb)
    x_front = max(p[0] for p in pivots.values()) + 0.16
    s.beam((post, y + 0.02, za), (post, y + 0.02, zb), 0.09, mat='frame', obj=frame)                    # top, back
    if front:
        s.beam((x_front - 0.04, y, za), (x_front - 0.04, y, zb), 0.08, mat='frame', obj=frame)           # top, front
    s.beam((post - 0.03, 0.03, za), (post - 0.03, 0.03, zb), 0.1, depth=0.05, mat='frame', obj=frame)   # floor
    s.beam((post - 0.025, 0.42, za), (post - 0.025, 0.42, zb), 0.07, mat='frame', obj=frame)             # low
    return frame, post


def lerp3(a, b, t):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))


def cable(s, pulley, end):
    """A cable as a thin line from the wheel of a pulley to the ring of a handle."""
    s.rod(pulley, end, 0.0035, 'knurl')


def d_handle(s, hand, rod, toward_cable, half=0.065, side=0.006, deep=0.075):
    """A D-handle: the grip through the hand along `rod` (`half` each way), two side plates (`side` thick) and the ring
    the cable is hooked to (`deep` off the grip)."""
    obj = s.fresh()
    rod = norm(rod)
    s.tube(add(hand, mul(rod, -half)), add(hand, mul(rod, half)), 0.015, 'knurl', obj=obj)
    pull = perpendicular(toward_cable, rod)
    ring = add(hand, mul(pull, deep))
    out = 0.072 if half == 0.065 else half + 0.007          # the plates just past the grip's ends
    for sign in (1.0, -1.0):
        end = add(hand, mul(rod, sign * out))
        s.tube(end, add(ring, mul(rod, sign * 0.02)), side, 'prop', obj=obj)
    return ring


def pulley(s, at, axis, obj=None):
    """The wheel of a pulley on its axle `axis`."""
    axis = norm(axis)
    return s.tube(add(at, mul(axis, -0.014)), add(at, mul(axis, 0.014)), 0.045, 'prop', obj=obj)
