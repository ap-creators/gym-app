"""Presses lying on a bench (sheet rows 2-21): the back on the cushion, the weight goes from the chest up over the shoulders.
One family from parameters: the bench (flat, incline, decline), the implement (bar, dumbbells, Smith, Hammer levers,
low cables), the grip and its width, the legs (feet on the floor, held up bent, held up straight as in the Larsen press,
hooked on a decline bench)."""
import math

from rig import add, sub, mul, dot, norm, length, lerp, rep, Body, planted, swing, SIDES
from chest_kit import (model_shoulder, height_for, reach_along, fist, flat_bench, incline_bench, decline_bench, leg_hooks, lever_frame,
                       bench_rack, d_handle, cable, lever_arm, cable_crossover, cross_wheel, CHEST_SKIN, NIPPLES, BAR, TOP)

# Lying on a flat bench, on the model (REST lines of battery.py rest=1): the hip joints this far over the top of the
# cushion put the upper back and the buttocks on it within a few millimetres.
FLAT_HIPS = 0.069
# On a bench that is not flat the back cushion is this far behind the line from the hip joints to the neck, and the
# seat this far under the hip joints.
INCLINE_BACK = 0.072
INCLINE_SEAT = 0.10
# A weight that comes down onto the chest: the middle of the bar this far over the skin (the bar presses in a little).
ON_CHEST = BAR + 0.006
# The head lies back on the cushion: the neck turns back this far (REST head 0.05 over the cushion with the head in the
# line of the spine, 0 with this).
HEAD_BACK = 27.0
# Decline bench: the angle of the cushion, the hip joints over the floor, the cushion this far behind the spine line,
# the thighs rise from the hips at DECLINE_THIGH degrees over level to the knee roller.
DECLINE = -20.0
DECLINE_HIPS = 0.72
DECLINE_BACK = 0.072
DECLINE_THIGH = 35.0

ANGLES = {'15–30°': 22.0, '45°': 45.0, '60°': 60.0}


def head_on_bench(lean):
    """The 'head' share of a pose lying back on a cushion at `lean` (below zero) that lays the back of the head on it."""
    return 1.0 - HEAD_BACK / lean


GRIPS = {'средний': 0.29, 'широкий': 0.38, 'узкий': 0.2}
# Where the elbows go, in the frame of the trunk: toward the feet, toward the floor (behind the back), out to the side.
# Not straight out: the upper arm is 45-70 degrees off the trunk, wider grips further out.
ELBOWS = {'средний': (0.55, 0.6, 1.0), 'широкий': (0.32, 0.6, 1.0), 'узкий': (0.95, 0.6, 0.65)}
# A reverse (supinated) grip takes the elbows in toward the trunk
REVERSE_ELBOWS = (1.1, 0.6, 0.6)
# a reverse grip on a bar: the elbows close by the sides, the bar lower on the chest
BAR_REVERSE_ELBOWS = (1.7, 0.55, 0.4)
# Where the bar touches, up the spine line from the hip joints (NIPPLES 0.36): flat bench mid / lower chest, decline the
# lower chest, incline the upper chest; a reverse grip lower still. Below the incline point the skin falls TOUCH_DROP per 0.1
# (rest=1 CONTACT bar chest 0.005 at 0.29 and 0.011 at 0.25 without it).
TOUCH = {'flat': 0.29, 'decline': 0.28, 'incline': 0.34}
TOUCH_REVERSE = 0.04
TOUCH_DROP = 0.021
# Upright forearms (press(): bar, Smith, dumbbells). The hands on the bar this far from the middle; a reverse grip keeps
# its elbows this far out in one line beside the trunk, top to bottom.
UPRIGHT_GRIPS = {'средний': 0.29, 'широкий': 0.38, 'узкий': 0.2}
# (package E5: the widths step 20-25 % apart, as the overhand ones, or wide and narrow read as medium at phone size; the
# wide grip's elbows go out under its wrists, still in one line beside the trunk - out from the shoulder the forearm
# needs less supination, not more)
REVERSE_GRIPS = {'средний': 0.26, 'широкий': 0.33, 'узкий': 0.19}
REVERSE_ELBOW_OUT = {'средний': 0.22, 'широкий': 0.32, 'узкий': 0.21}
# a wide grip cannot stand its forearms upright at the top with the elbows all but straight: bent this far there
WIDE_TOP_BEND = 36.0
# dumbbells and cable handles: the elbows a little more bent at the top (at 25 the solved shoulder sat lower and the wrist
# stopped 2 cm short of the handle)
DB_TOP_BEND = 33.0
# Where the bar touches, up the spine line: where the forearm comes out upright at the bottom for this bench and grip
# (narrow lower, wide higher, as in the gym), kept inside this band by the bench's angle (degrees over level; below
# zero: decline). On a steep bench an upright forearm would put the bar at the collarbones: there the band ends lower
# and the forearm leans a little at the bottom.
TOUCH_BAND = ((-20.0, 0.16, 0.30), (0.0, 0.22, 0.33), (22.0, 0.30, 0.38), (45.0, 0.36, 0.41), (60.0, 0.38, 0.42))
# dumbbells: the fists at the bottom this far up the spine line and out from the middle; at the top this far out
DB_TOUCH = ((-20.0, 0.30), (0.0, 0.30), (22.0, 0.33), (45.0, 0.36), (60.0, 0.38))
DB_LOW_OUT = {'прямой': 0.30, 'параллельный': 0.27, 'обратный': 0.26}
DB_TOP_OUT = {'прямой': 0.17, 'параллельный': 0.17, 'обратный': 0.25}
# (issue 191) An overhand bar lands this far up the spine line, by the bench's angle: flat and decline a little under the
# nipples, where the wide grip's upright forearms put it (0.306; medium 0.238 and narrow 0.220 read as the belly); incline
# over the nipples, on the upper chest. A grip whose upright forearm lands lower comes up to it, the forearm leaning a
# little toward the feet at the bottom. Decline lower (the bar at 0.16 read as the middle of the belly; at 0.30 the
# forearm leaned 28 degrees); the narrow grip BAR_LAND_NARROW lower (at 0.30 its forearm leaned 21 degrees, 16 at 0.28).
BAR_LAND = ((-20.0, 0.26), (0.0, 0.30), (22.0, 0.42), (45.0, 0.44), (60.0, 0.44))
# (issue 191, second pass) the incline bar's upper arm this far out from the trunk all the way down (drawn out under the
# wrist it stood out at 80 half way, a guillotine, and fell to 27-37 at the bottom); narrow: 45 folded its forearm
INCLINE_BAR_ELBOW = {'средний': 45.0, 'широкий': 55.0, 'узкий': 28.0}
# (issue 194) the wide grip from 45 degrees and the medium one at 60: at the bottom the elbows hung 12 / 9 cm under the
# shoulder joints, behind the back pad. From this bench angle such a grip lands STEEP_LAND up the spine line, stops
# STEEP_LIFT off the chest and (wide) keeps its upper arm STEEP_WIDE_ELBOW out: the elbows 4-5 cm under them
STEEP_BAR = {'широкий': 45.0, 'средний': 55.0}
STEEP_LAND, STEEP_LIFT, STEEP_WIDE_ELBOW = 0.46, 0.025, 40.0
BAR_LAND_NARROW = 0.02
# a reverse grip on a bar bends more at the top (wide: the wrist asked 0.513 from the shoulder stopped 7 cm short, the
# hand off the bar for the first and last frames)
REVERSE_TOP_BEND = 10.0
# (issue 191) Dumbbells, and the bar on an incline: the upper arm this far out from the trunk (not along the ribs) from the
# top to the bottom, the weight on a straight line from over the shoulder (the arm upright) to the chest; the fists at
# the bottom this far up the spine line
ELBOW_OUT_ANGLE = 45.0
DB_LAND = ((-20.0, 0.22), (0.0, 0.30), (22.0, 0.34), (45.0, 0.38), (60.0, 0.40))
# (second pass) no higher up the spine at the bottom than this; on a decline the top this far toward the feet of the
# shoulders (from over the shoulders the dumbbells went 18-21 cm toward the feet on their way down)
DB_LAND_TOP = 0.48
DB_DECLINE_FEET = 0.07


def by_angle(table, angle, column=1):
    """Piecewise linear in the bench's angle."""
    if angle <= table[0][0]:
        return table[0][column]
    for a, b in zip(table, table[1:]):
        if angle <= b[0]:
            return lerp(a[column], b[column], (angle - a[0]) / (b[0] - a[0]))
    return table[-1][column]


def chest_point(body, touch):
    """The middle of a bar lying on the chest `touch` up the spine line."""
    return body.at(touch, CHEST_SKIN['lying'] + ON_CHEST - TOUCH_DROP * max(0.0, TOUCH['incline'] - touch) / 0.1)


_KEPT = {}


def kept(name, body, *args):
    """The same answer for the same trunk and arguments in every frame of a loop (the searches below are slow)."""
    key = (name, body.pelvis, body.lean) + tuple(tuple(a) if isinstance(a, (list, tuple)) else a for a in args)
    if key not in _KEPT:
        _KEPT[key] = {'touch_for': touch_for, 'smith_touch': smith_touch}[name](body, *args)
    return _KEPT[key]


def touch_for(body, angle, spread, palm, elbow_out=None):
    """Where the bar touches: the forearm upright at the bottom, inside TOUCH_BAND."""
    def lean(touch):
        low = chest_point(body, touch)
        return upright_low(loop_shoulder(body, 1.0, 0.0), 1.0, (low[0], low[1], spread), palm, elbow_out)[1][0]

    a, b = by_angle(TOUCH_BAND, angle, 1), by_angle(TOUCH_BAND, angle, 2)
    fa, fb = lean(a), lean(b)
    if fa * fb > 0.0:
        return a if abs(fa) < abs(fb) else b
    for _ in range(30):
        m = (a + b) / 2.0
        fm = lean(m)
        if (fm > 0.0) == (fa > 0.0):
            a, fa = m, fm
        else:
            b = m
    return (a + b) / 2.0


def smith_touch(body, angle, spread, palm, bend):
    """Smith machine: the bar goes straight up and down, so the forearm cannot stay upright all the way (the elbow swings
    round the shoulder); the touch point inside TOUCH_BAND where its largest lean over the rep is least."""
    a, b = by_angle(TOUCH_BAND, angle, 1), by_angle(TOUCH_BAND, angle, 2)

    def worst(touch):
        low = chest_point(body, touch)
        most = 0.0
        for i in range(12):
            _, _, elbow, wrist = rail_path(body, 1.0, i / 11.0, (low[0], low[1], spread), palm, bend)
            most = max(most, math.degrees(math.acos(max(-1.0, min(1.0, norm(sub(wrist, elbow))[1])))))
        return most

    count = max(1, int(round((b - a) / 0.01)))
    return min((a + (b - a) * i / count for i in range(count + 1)), key=worst)


def db_touch(angle):
    return by_angle(DB_TOUCH, angle)


def elbow_pole(body, sign, way):
    feet, down, out = way
    return add(add(mul(body.spine, -feet), mul(body.front, -down)), (0.0, 0.0, sign * out))


def lying(angle, hips=(0.0, TOP + FLAT_HIPS)):
    """The trunk on a bench `angle` degrees over level (head end up; below zero: head down). Returns the body and, for a
    bench that is not flat, where the back and the seat cushions meet."""
    lean = -(90.0 - angle)
    body = Body((hips[0], hips[1], 0.0), lean)
    if abs(angle) < 1e-6:
        return body, None
    fx, fy = body.front[0], body.front[1]
    # the back cushion: the line INCLINE_BACK behind the spine line; the seat: INCLINE_SEAT under the hip joints
    x = hips[0] + (-INCLINE_BACK + fy * INCLINE_SEAT) / fx
    return body, (x, hips[1] - INCLINE_SEAT)


def feet(body, o, hips):
    """Feet flat on the floor in front of the bench, or (Опора ногами: нет) held up with the knees bent."""
    if o.get('Опора ногами') == 'нет':
        return {side: swing(body.hip(sign), 160.0, 70.0, sign, abduct=8.0) for side, sign in SIDES}
    reach = 0.48 if abs(body.lean) > 80.0 else 0.4
    return {side: {**planted(hips[0] + reach, 0.27, sign, 18.0), 'pole': (0.3, 1.0, sign * 0.5)} for side, sign in SIDES}


def larsen_legs(body):
    """The Larsen press: the legs held up straight in front, a little over level, the feet off the floor."""
    return {side: {**swing(body.hip(sign), 98.0, 4.0, sign, abduct=5.0, point=10.0), 'pole': (0.0, 1.0, 0.0)} for side, sign in SIDES}


def hooked_legs(body):
    """On a decline bench: the thighs rise to the knee roller, the shins hang under it with the ankles under the roller
    on their front."""
    thigh = 90.0 + DECLINE_THIGH
    return {side: swing(body.hip(sign), thigh, thigh - DECLINE_SHIN, sign, abduct=3.0) for side, sign in SIDES}


# The shins of the decline leg hold this many degrees forward of straight down (round 194: 18 closed the fold of the knee
# on the model's calf and hamstrings, no room for the knee roller; 50 opens the knee to 105 deg).
DECLINE_SHIN = 50.0


# ---------------------------------------------------------------------------------------------- the press
def bench_of(o, angle):
    """(angle, body, hips, hinge) of the bench for these options."""
    angle = ANGLES.get(o.get('Угол скамьи'), angle)
    if angle < -1e-6:
        hips = (0.0, DECLINE_HIPS)
        body = Body((hips[0], hips[1], 0.0), -(90.0 - angle))
        return angle, body, hips, None
    hips = (0.0, TOP + FLAT_HIPS) if abs(angle) < 1e-6 else (0.0, 0.56)
    body, hinge = lying(angle, hips)
    return angle, body, hips, hinge


def bar_path(body, shoulders, spread, phase, upright=False, share=0.965, touch=NIPPLES - 0.02, drop=0.0):
    """The bar: the top over the shoulder joints, the arms all but straight; the bottom on the chest `touch` up the
    spine line (the skin `drop` under its height at the nipples). `upright`: straight up and down (the Smith machine)
    over the point where it touches the chest."""
    low = body.at(touch, CHEST_SKIN['lying'] + ON_CHEST - drop)
    top_x = low[0] if upright else shoulders[1.0][0] + 0.025 * body.spine[1] - 0.02 * body.spine[0]
    top = height_for(shoulders[1.0], top_x, spread, share, reach_along(body, (0.0, 1.0, 0.0)))
    bar = (lerp(top[0], low[0], 1.0 if upright else phase ** 1.3), lerp(top[1], low[1], phase), 0.0)
    return bar, top


def hand_path(body, shoulder, sign, phase, share=0.965, out=0.31):
    """A hand of its own (dumbbell, handle): from over the shoulder, a little in, down to the side of the chest (`out`
    from the middle)."""
    top = height_for(shoulder, shoulder[0] + 0.03, sign * 0.17, share, reach_along(body, (0.0, 1.0, 0.0)))
    low = body.at(0.4, CHEST_SKIN['lying'] + 0.035, sign * out)
    return lerp3(top, low, phase), top, low


def lerp3(a, b, t):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))


# ---------------------------------------------------------------------------------------------- upright forearms
# Under a pressed weight the forearm stands upright in the world (the elbow straight under the wrist, seen from the side
# and from the front), on a flat, an incline and a decline bench alike. The path of the hand is built from the model's
# own arm: the elbow on the sphere of the upper arm round the shoulder joint the loop solver gives, the wrist FORE
# straight over it, the middle of the fist `hand_off` from the wrist; the pole points at that elbow.
UPPER = 0.285            # the model's shoulder joint to elbow, and elbow to wrist (TRACK lines of the loop solver)
FORE = 0.239
# The model's shoulder joint in the loop, in the trunk's frame (TRACK lines of draft loops of flat, 60-degree and decline
# presses with these paths): up the spine with the elbows down at the chest / with the arms up, the latter plus a share
# of how far the spine points up (an arm upright over a steep bench points toward the head: the collarbone lifts); in
# front, down / up (the shoulder blade comes forward under the weight); out.
LOOP_SPINE = (0.482, 0.496, 0.055)
LOOP_FRONT = (0.036, 0.110)
LOOP_OUT = 0.19
# the elbow at the top of the press: bent this far (not locked), the upper arm leaning out or toward the feet by that
TOP_BEND = 25.0
# more bend at the top per unit of the spine pointing up (60-degree bench: +8.7; the wrist stopped 2.5 cm short)
STEEP_BEND = 10.0
# the Smith bar rides straight up over the touch point, in front of the shoulders: stopping it a little lower lets the
# elbow stay nearer under the wrist at the top
SMITH_EXTRA_BEND = 15.0
UP = (0.0, 1.0, 0.0)
# the middle of the fist from the wrist with the hand going on along an upright forearm: along it, toward the palm
# (level), toward the middle
HAND_ALONG, HAND_PALM, HAND_IN = 0.060, 0.035, 0.012


def loop_shoulder(body, sign, high):
    """The model's shoulder joint as the loop solver has it: `high` 0 with the elbows down at the chest, 1 at the top."""
    low, top, steep = LOOP_SPINE
    return body.at(lerp(low, top + steep * body.spine[1], high), lerp(LOOP_FRONT[0], LOOP_FRONT[1], high), sign * LOOP_OUT)


def hand_off(fore, palm, sign):
    """The middle of the fist from the wrist: along the forearm, toward the side the palm faces (level), a little in."""
    level = norm((palm[0], 0.0, palm[2])) if abs(palm[0]) + abs(palm[2]) > 1e-6 else (0.0, 0.0, 0.0)
    return add(add(mul(fore, HAND_ALONG), mul(level, HAND_PALM)), (0.0, 0.0, -sign * HAND_IN))


def elbow_on(shoulder, wrist, want):
    """The elbow of the model's arm for this wrist: on the circle its two bones allow, the point nearest `want`.
    Returns (elbow, the middle of that circle)."""
    d = sub(wrist, shoulder)
    n = norm(d)
    dist = max(abs(UPPER - FORE) + 0.004, min(length(d), UPPER + FORE - 0.003))
    close = (UPPER * UPPER - FORE * FORE + dist * dist) / (2.0 * dist)
    r = math.sqrt(max(0.0, UPPER * UPPER - close * close))
    centre = add(shoulder, mul(n, close))
    q = sub(want, centre)
    q = sub(q, mul(n, dot(q, n)))
    if length(q) < 1e-6:
        q = sub((0.0, -1.0, 0.0), mul(n, -n[1]))
    return add(centre, mul(norm(q), r)), centre


def slerp(a, b, t):
    a, b = norm(a), norm(b)
    angle = math.acos(max(-1.0, min(1.0, dot(a, b))))
    if angle < 1e-6:
        return a
    k = math.sin(angle)
    return norm(add(mul(a, math.sin((1.0 - t) * angle) / k), mul(b, math.sin(t * angle) / k)))


def upright_top(shoulder, sign, wrist_out, palm, bend=TOP_BEND, keep_out=None):
    """(elbow way, forearm way) at the top: the elbow bent `bend`, the upper arm leaning out to under the wrist (or as far
    as the bend lets it: a wide grip leans the forearm out) and the rest of the bend toward the feet. `keep_out`: the
    elbow this far out from the middle instead (elbows that go up and down in one line beside the trunk)."""
    side = UPPER * math.sin(math.radians(bend))
    want = (keep_out if keep_out is not None else wrist_out) - abs(shoulder[2])
    lat = max(-side, min(side, want))
    feet_way = math.sqrt(max(0.0, side * side - lat * lat))
    elbow_way = norm((feet_way, UPPER * math.cos(math.radians(bend)), sign * lat))
    lean = max(-0.8 * FORE, min(0.8 * FORE, wrist_out - abs(shoulder[2]) - lat))
    return elbow_way, norm((0.0, math.sqrt(FORE * FORE - lean * lean), sign * lean))


def upright_low(shoulder, sign, hand, palm, elbow_out=None):
    """(elbow way, forearm way) with the fist at `hand` (a bar on the chest): the forearm upright if the arm allows it,
    else as near upright as the elbow's circle comes. `elbow_out`: the elbow this far from the middle instead of under
    the wrist (a reverse grip: tucked beside the trunk)."""
    fore = UP
    for _ in range(3):
        wrist = sub(hand, hand_off(fore, palm, sign))
        want = sub(wrist, mul(UP, FORE))
        if elbow_out is not None:
            want = (want[0], want[1], sign * elbow_out)
        elbow, _ = elbow_on(shoulder, wrist, want)
        fore = norm(sub(wrist, elbow))
    return norm(sub(elbow, shoulder)), fore


def free_height(shoulder, sign, base, palm):
    """The point straight over or under `base` where the fist leaves the forearm upright with the elbow on its circle
    (dumbbells: their height at the chest is free)."""
    def gap(rise):
        wrist = sub(add(base, mul(UP, rise)), hand_off(UP, palm, sign))
        return length(sub(sub(wrist, mul(UP, FORE)), shoulder)) - UPPER
    lo, hi = -0.25, 0.25
    if gap(lo) * gap(hi) > 0.0:
        rise = min((lo + (hi - lo) * i / 50.0 for i in range(51)), key=lambda r: abs(gap(r)))
    else:
        for _ in range(40):
            mid_r = (lo + hi) / 2.0
            if (gap(lo) < 0.0) == (gap(mid_r) < 0.0):
                lo = mid_r
            else:
                hi = mid_r
        rise = (lo + hi) / 2.0
    return add(base, mul(UP, rise))


def upright_path(body, sign, phase, low, palm, top_out, keep_out=None, bend=TOP_BEND, lateral=None, straight=0.0):
    """The fist and the pole of one arm `phase` of the way from the top to `low` (the fist at the bottom). On the way the
    elbow swings evenly on its sphere and the forearm turns evenly from its top to its bottom way; the fist goes along
    its path at an even speed. `lateral`: the fist kept this far from the middle all the way (a hand on a bar).
    Returns (fist, pole, elbow, wrist)."""
    s_top, s_low = loop_shoulder(body, sign, 1.0), loop_shoulder(body, sign, 0.0)
    # on a steep bench the loop reaches the top from below and keeps the collarbone lower: a shorter reach there
    bend += STEEP_BEND * max(0.0, body.spine[1])
    u_top, f_top = upright_top(s_top, sign, top_out, palm, bend, keep_out)
    u_low, f_low = upright_low(s_low, sign, low, palm, keep_out)

    # the elbow goes out from the middle evenly and turns evenly about the shoulder in the upright plane along the bench
    out_top, out_low = s_top[2] + u_top[2] * UPPER, s_low[2] + u_low[2] * UPPER
    turn_top, turn_low = math.atan2(u_top[1], u_top[0]), math.atan2(u_low[1], u_low[0])

    def at(g):
        shoulder = loop_shoulder(body, sign, 1.0 - g)
        f = slerp(f_top, f_low, g)
        out = lerp(out_top, out_low, g) - shoulder[2]
        ring = math.sqrt(max(0.0, UPPER * UPPER - out * out))
        turn = lerp(turn_top, turn_low, g)
        elbow = add(shoulder, (ring * math.cos(turn), ring * math.sin(turn), out))
        hand = add(add(elbow, mul(f, FORE)), hand_off(f, palm, sign))
        if lateral is not None:
            hand = (hand[0], hand[1], sign * lateral)
        return hand, shoulder, f

    count = 40
    points = [at(i / count)[0] for i in range(count + 1)]
    run = [0.0]
    for a, b in zip(points, points[1:]):
        run.append(run[-1] + length(sub(b, a)))
    goal, g = phase * run[-1], 1.0
    for i in range(count):
        if run[i + 1] >= goal:
            g = (i + (goal - run[i]) / max(1e-9, run[i + 1] - run[i])) / count
            break
    hand, shoulder, f = at(g)
    if straight > 0.0:
        # the upright elbow swings the fist out toward the feet half way (most on a steep bench): `straight` of that
        # swing is taken back toward the line from the top to the bottom, at the same height
        top, bottom = points[0], points[-1]
        part = max(0.0, min(1.0, (top[1] - hand[1]) / max(1e-6, top[1] - bottom[1])))
        hand = (lerp(hand[0], lerp(top[0], bottom[0], part), straight), hand[1], hand[2])
    fore = f
    for _ in range(2):
        wrist = sub(hand, hand_off(fore, palm, sign))
        want = sub(wrist, mul(UP, FORE))
        if keep_out is not None:
            want = (want[0], want[1], sign * keep_out)
        elbow, centre = elbow_on(shoulder, wrist, want)
        fore = norm(sub(wrist, elbow))
    return hand, sub(elbow, centre), elbow, wrist


def rail_path(body, sign, phase, low, palm, bend=TOP_BEND):
    """The Smith machine: the fist straight up and down over `low`; the elbow as near under the wrist as its circle
    comes. Top: the elbow bent `bend`. Returns (fist, pole, elbow, wrist)."""
    s_top = loop_shoulder(body, sign, 1.0)
    bend += STEEP_BEND * max(0.0, body.spine[1])
    reach = math.sqrt(UPPER ** 2 + FORE ** 2 + 2.0 * UPPER * FORE * math.cos(math.radians(bend)))
    off = hand_off(UP, palm, sign)
    wrist_low = sub(low, off)
    flat = (wrist_low[0] - s_top[0]) ** 2 + (wrist_low[2] - s_top[2]) ** 2
    top_y = s_top[1] + math.sqrt(max(0.0, reach * reach - flat)) + off[1]
    hand = (low[0], lerp(top_y, low[1], phase), low[2])
    shoulder = loop_shoulder(body, sign, 1.0 - phase)
    fore = UP
    for _ in range(3):
        wrist = sub(hand, hand_off(fore, palm, sign))
        elbow, centre = elbow_on(shoulder, wrist, sub(wrist, mul(UP, FORE)))
        fore = norm(sub(wrist, elbow))
    return hand, sub(elbow, centre), elbow, wrist


def out_way(body, sign, degrees=ELBOW_OUT_ANGLE):
    """The way an upper arm `degrees` out from the trunk points, in the plane of the back: out and toward the feet."""
    a = math.radians(degrees)
    return norm(add(mul(body.spine, -math.cos(a)), (0.0, 0.0, sign * math.sin(a))))


def top_over(body, sign, out, palm, bend, feet=0.0):
    """(issue 191) The fist at the top with the wrist straight over the model's shoulder joint (the arm upright to the
    floor, seen from the side), `out` from the middle, the elbow bent `bend`; `feet`: that far toward the feet instead."""
    s = loop_shoulder(body, sign, 1.0)
    bend += STEEP_BEND * max(0.0, body.spine[1])
    reach = math.sqrt(UPPER ** 2 + FORE ** 2 + 2.0 * UPPER * FORE * math.cos(math.radians(bend)))
    off = hand_off(UP, palm, sign)
    wz = sign * out - off[2]
    return add((s[0] + feet, s[1] + math.sqrt(max(0.0, reach * reach - (wz - s[2]) ** 2 - feet * feet)), wz), off)


def out_low(body, sign, palm, touch, degrees=ELBOW_OUT_ANGLE):
    """(issue 191) A dumbbell at the bottom: the fist `touch` up the spine line, out from the middle as far as puts the
    upper arm `degrees` out from the trunk under an upright forearm, as high as the model's arm puts it."""
    s = loop_shoulder(body, sign, 0.0)

    def at(out):
        low = free_height(s, sign, body.at(touch, CHEST_SKIN['lying'], sign * out), palm)
        v = sub(sub(sub(low, hand_off(UP, palm, sign)), mul(UP, FORE)), s)
        if length(v) > UPPER + 0.005:            # out of the arm's reach
            return None, low
        return math.degrees(math.atan2(sign * v[2], -dot(v, body.spine))), low

    # outward step by step until the angle is met, or stops growing (on a decline the height then jumps to the other
    # root: the fist 10 cm lower on the trunk)
    best = at(0.15)
    for i in range(1, 81):
        here = at(0.15 + 0.005 * i)
        if here[0] is None or here[0] < best[0]:
            break
        best = here
        if here[0] >= degrees:
            break
    return best[1]


# (issue 191) An upright forearm takes the fist on an arc round the shoulder (14 cm off the straight line half way for
# dumbbells); kept on the line the forearm leaned 40-60 degrees half way. This share of the arc is kept.
ARC_KEEP = 0.5
# the elbow drawn this far out from under the wrist where it has a choice: dumbbells out and toward the feet (45 degrees),
# a bar on an incline straight out (toward the feet the elbows read as along the ribs)
ELBOW_DRAW = 0.06
# (second pass) share of the way down by which a kept elbow angle (straight_path `plane`) has taken over
PLANE_FROM = 0.4


def in_plane(body, sign, shoulder, wrist, degrees):
    """(issue 191, second pass) The elbow in the plane of the trunk's front and the way `degrees` out from the trunk
    (the upper arm seen from the front keeps that one angle to the trunk), FORE from the wrist: of the two such points
    the one further back (the elbow under the bar, not over it); the nearest if there is none."""
    w, front = out_way(body, sign, degrees), body.front

    def gap(phi):
        e = add(shoulder, mul(add(mul(front, math.cos(phi)), mul(w, math.sin(phi))), UPPER))
        return length(sub(e, wrist)) - FORE, e

    steps = [math.radians(i) for i in range(0, 201, 2)]
    gaps = [gap(p) for p in steps]
    best = min(gaps, key=lambda x: abs(x[0]))[1]
    for (a, (ga, _)), (b, (gb, _)) in zip(zip(steps, gaps), zip(steps[1:], gaps[1:])):
        if ga * gb <= 0.0:
            best = gap(a + (b - a) * ga / (ga - gb) if ga != gb else a)[1]
    return best


def elbow_at(shoulder, wrist, z, near):
    """(issue 196) The elbow of the model's arm for this wrist at the sideways place `z` (as near as the arm allows):
    of the two such points on the circle the one nearer `near`. Returns (elbow, the middle of that circle)."""
    d = sub(wrist, shoulder)
    n = norm(d)
    dist = max(abs(UPPER - FORE) + 0.004, min(length(d), UPPER + FORE - 0.003))
    close = (UPPER * UPPER - FORE * FORE + dist * dist) / (2.0 * dist)
    r = math.sqrt(max(0.0, UPPER * UPPER - close * close))
    centre = add(shoulder, mul(n, close))
    u = norm(sub((0.0, 0.0, 1.0), mul(n, n[2])))
    v = (n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0])
    a = math.acos(max(-1.0, min(1.0, (z - centre[2]) / max(1e-6, r * u[2]))))
    ways = [add(centre, mul(add(mul(u, math.cos(a)), mul(v, s * math.sin(a))), r)) for s in (1.0, -1.0)]
    return min(ways, key=lambda e: length(sub(e, near))), centre


def straight_path(body, sign, phase, top, low, palm, lateral=None, draw=None, keep=ARC_KEEP, plane=None, side=False):
    """(issue 191) The fist from `top` to `low`, `phase` of the way, near the straight line (no arc toward the head or
    the feet): `keep` of the upright forearm's arc is kept; the elbow as near under the wrist as the model's arm allows,
    drawn `draw` (a way; default 45 degrees out and toward the feet) where it has a choice. `plane`: the elbow kept
    that many degrees out from the trunk all the way (in_plane) instead. `lateral`: the fist kept this far from the
    middle (a hand on a bar). Returns (fist, pole, elbow, wrist)."""
    draw = mul(draw if draw is not None else out_way(body, sign), ELBOW_DRAW)

    def solve(shoulder, hand, g):
        fore = UP
        for _ in range(3):
            wrist = sub(hand, hand_off(fore, palm, sign))
            want = add(sub(wrist, mul(UP, FORE)), draw)
            if plane is not None and g > 0.0:
                # the arm all but straight at the top has no angle to keep (forced into the plane the forearm leaned
                # 25-40 degrees there): the plane takes over as the elbow bends, by PLANE_FROM of the way
                want = lerp3(want, in_plane(body, sign, shoulder, wrist, plane), min(1.0, g / PLANE_FROM))
            elbow, centre = elbow_on(shoulder, wrist, want)
            fore = norm(sub(wrist, elbow))
        return elbow, centre, wrist, fore

    ends = []
    for g, end in ((0.0, top), (1.0, low)):
        sh = loop_shoulder(body, sign, 1.0 - g)
        elbow, _, _, fore = solve(sh, end, g)
        ends.append((norm(sub(elbow, sh)), fore))
    shoulder = loop_shoulder(body, sign, 1.0 - phase)
    f = slerp(ends[0][1], ends[1][1], phase)
    arc = add(add(shoulder, mul(slerp(ends[0][0], ends[1][0], phase), UPPER)), add(mul(f, FORE), hand_off(f, palm, sign)))
    if plane is not None:
        # the elbow turns evenly in its plane and the forearm stays upright under the fist: half way the fist rides
        # over that elbow, not over the elbow of the even turn (which hung 40-60 degrees off under the kept angle)
        w, front = out_way(body, sign, plane), body.front
        turn = [math.atan2(dot(u, w), dot(u, front)) for u, _ in ends]
        t = lerp(turn[0], turn[1], phase)
        elbow = add(shoulder, mul(add(mul(front, math.cos(t)), mul(w, math.sin(t))), UPPER))
        arc = lerp3(arc, add(add(elbow, mul(UP, FORE)), hand_off(UP, palm, sign)), math.sin(math.pi * phase))
    hand = lerp3(lerp3(top, low, phase), arc, keep)
    if lateral is not None:
        hand = (hand[0], hand[1], sign * lateral)
    elbow, centre, wrist, _ = solve(shoulder, hand, phase)
    if side and 0.0 < phase < 1.0:
        # (issue 196) the plane through the trunk's front took the elbows of a steep wide/medium bar 7-10 cm in toward
        # the middle half way (forearms 17-29 degrees off upright from the front): instead the elbow's place beside
        # its wrist goes evenly from the top's to the bottom's (both ends as before)
        ends = [straight_path(body, sign, g, top, low, palm, lateral, draw, keep, plane) for g in (0.0, 1.0)]
        off = lerp(ends[0][2][2] - ends[0][3][2], ends[1][2][2] - ends[1][3][2], phase)
        for _ in range(4):
            elbow, centre = elbow_at(shoulder, wrist, wrist[2] + off, elbow)
            wrist = sub(hand, hand_off(norm(sub(wrist, elbow)), palm, sign))
        elbow, centre = elbow_at(shoulder, wrist, wrist[2] + off, elbow)
    return hand, sub(elbow, centre), elbow, wrist


def grip_of(o, body, sign):
    """(rod, back of the hand, elbow way) of a hand on its own handle for «Хват»."""
    grip = o.get('Хват', 'прямой')
    if grip == 'параллельный':
        # level along the bench: on an incline a handle along the trunk would lie along the upright forearm
        return (-1.0, 0.0, 0.0), (0.0, 0.0, sign), ELBOWS['узкий']
    if grip == 'обратный':
        return (0.0, 0.0, 1.0), mul(body.spine, -1.0), REVERSE_ELBOWS
    return (0.0, 0.0, 1.0), body.spine, ELBOWS['средний']


# Hammer levers (a plate-loaded machine): each lever hangs from an axle at the top of a frame behind the head and comes
# down and forward to its handle, so the handle goes up on an arc about the axle. The axle is LEVER_RISE degrees off the
# line of the trunk toward the front, LEVER from the handles; the levers run in the planes z = +-LEVER_PLANE, outside
# the elbows (just outside the hands, each lever its own handle); the handles are HAMMER_Z out from the middle.
LEVER = 1.1
LEVER_RISE = 15.0
LEVER_PLANE = 0.38
HAMMER_Z = 0.25
# (package E5) with forearms upright the handles go a little wider than the shoulders: at 0.25 the elbow under the
# wrist hung 15 cm under the cushion at the bottom
HAMMER_UPRIGHT_Z = 0.31
# (issue 191) the neutral handle this much nearer the middle at the bottom: the palm facing in puts the wrist ~5 cm
# outside the fist, and at 0.31 the elbow under it could only hang with the upper arm level out to the side, so the
# handle stopped high (decline: 13 cm of travel, the elbow over the shoulder)
HAMMER_PARALLEL_IN = 0.065
# the lever of that path, axle to handle: an upright forearm takes the hand on a J (out toward the feet half way); a
# shorter lever bends its arc more that way (1.1: the forearm 16 degrees off upright half way)
# (issue 191) 0.8 -> 1.25: the axle further behind the head, so a plate half way along the lever hangs behind and over
# the head, not over the face (the arc 1.5 cm flatter, the forearm 1-3 degrees further off upright)
HAMMER_UPRIGHT_LEVER = 1.25
# the handles at the bottom: beside the chest on the nipple line, up the spine line from the hip joints (at 0.4, the
# shoulder line, the near fist came down over the face)
HAMMER_LOW = {'flat': 0.31, 'decline': 0.31, 'incline': 0.33}
# the plate horn this share of the way from the axle (kit default 0.72, by the hands): seen from the side the near plate
# at 0.72 lay over the face at the bottom; on an incline the axle stands over the head and the lever runs down in front
# of the face, so the plate sits up by the axle there
HAMMER_HORN = {'flat': 0.55, 'decline': 0.55, 'incline': 0.3}
# (package E5) the axle now stands level with the middle of the handles' path: a plate half way along swept over the
# face (on an incline it lay on the head), so it sat by the axle on every bench
# (issue 191) by the axle the plate hardly moved: no load (the owner). Now 0.42 of the way to the handle on a bracket
# HAMMER_HORN_LIFT up off the lever: the plate rises 16-21 cm with the press and stays over and behind the head on
# every bench (on the lever line, without the bracket, the near plate covered the face at the bottom from the side)
# (issue 191, round 2) 0.42 -> 0.6 and the bracket 0.18 -> 0.28: the plate rises 0.6-0.7 of its diameter (at 0.42 a
# quarter to a half: still read as no load). On the incline the lever runs level at head height from behind it: there
# a plate 0.6 along lay on the back of the head from the side at the bottom, so that lever is a little longer (the axle
# further back on the same line, the handles' path kept: 1.75 left the figure a quarter smaller in the frame) and the
# plate 0.4 along it, on the flat machine's bracket, above and behind the head (on a 0.5 bracket half way the plates
# stood high over the levers like a snowman on a stick)
HAMMER_UPRIGHT_HORN = 0.6
HAMMER_HORN_LIFT = 0.28
HAMMER_INCLINE_LEVER = 1.4
HAMMER_INCLINE_HORN = 0.4
HAMMER_INCLINE_LIFT = 0.28


def hammer_path(body, shoulder, sign, share, low_up=0.4):
    """(low, top, pivot) of one handle: low at the side of the chest; the way up is square to the line from its middle to
    the axle, so it leans toward the feet; top where the hand is `share` of the reach from the shoulder."""
    r = math.radians(LEVER_RISE)
    low = body.at(low_up, CHEST_SKIN['lying'] + 0.035, sign * HAMMER_Z)
    up = add(mul(body.front, math.cos(r)), mul(body.spine, -math.sin(r)))            # the way of the press
    toward = add(mul(body.spine, math.cos(r)), mul(body.front, math.sin(r)))        # from the path to the axle
    d = sub(low, shoulder)
    top = low
    for _ in range(3):                                   # the reach depends on the direction: settle it
        want = share * reach_along(body, sub(top, shoulder))
        b, cc = dot(d, up), dot(d, d) - want * want
        top = add(low, mul(up, -b + math.sqrt(max(0.0, b * b - cc))))
    half = length(sub(top, low)) / 2.0
    pivot = add(lerp3(top, low, 0.5), mul(toward, math.sqrt(max(0.0, LEVER * LEVER - half * half))))
    return low, top, (pivot[0], pivot[1], sign * LEVER_PLANE)


# (package E5) The handles' path as the dumbbells' (forearms upright under the handle, top and bottom), the axle placed
# on it: the handle at the bottom beside the middle of the chest, this far up the spine line from the hip joints by the
# bench's angle (the old path came down to the lower chest and leaned 20-25 degrees toward the feet at the top).
# (on the model the lower edge of the chest muscle is about 0.215 up the spine line, the middle of the chest 0.27; NIPPLES
# 0.36 of chest_kit lies higher, by the upper chest - seen from above on stills of the bar press)
HAMMER_MID = ((-20.0, 0.26), (0.0, 0.28), (22.0, 0.33), (45.0, 0.39), (60.0, 0.41))


def hammer_low(body, sign, palm, target, out=HAMMER_UPRIGHT_Z):
    """The handle at the bottom: beside the chest `target` up the spine line, `out` from the middle, as high as an
    upright forearm puts it."""
    base, low = target, None
    for _ in range(5):
        low = free_height(loop_shoulder(body, sign, 0.0), sign, body.at(base, CHEST_SKIN['lying'], sign * out), palm)
        base += target - dot(sub(low, body.pelvis), body.spine)
    return low


def lever_axle(body, top, low, sign, lever=HAMMER_UPRIGHT_LEVER):
    """The axle of a lever whose handle runs from `low` to `top` on its arc: `lever` from both, toward the head (the path
    is all but upright, so the axle stands behind the head at about the height of the middle of the path)."""
    d = norm((top[0] - low[0], top[1] - low[1], 0.0))
    toward = (d[1], -d[0], 0.0)
    if dot(toward, body.spine) < 0.0:
        toward = mul(toward, -1.0)
    half = length(sub(top, low)) / 2.0
    pivot = add(lerp3(top, low, 0.5), mul(toward, math.sqrt(max(0.0, lever ** 2 - half * half))))
    return (pivot[0], pivot[1], sign * LEVER_PLANE)


def upright_pole(body, sign, phase, hand, palm):
    """The pole of an arm whose fist is at `hand` (`phase` of the way down): the elbow as near under the wrist as the
    model's arm allows (a handle on an arc: the dumbbells' pole, made for their own path, leaned the forearm 24 degrees
    half way down)."""
    shoulder = loop_shoulder(body, sign, 1.0 - phase)
    fore = UP
    for _ in range(3):
        wrist = sub(hand, hand_off(fore, palm, sign))
        elbow, centre = elbow_on(shoulder, wrist, sub(wrist, mul(UP, FORE)))
        fore = norm(sub(wrist, elbow))
    return sub(elbow, centre)


def on_circle(pivot, top, low, phase):
    """The handle `phase` of the way from top to low round the axle."""
    a = math.atan2(top[1] - pivot[1], top[0] - pivot[0])
    b = math.atan2(low[1] - pivot[1], low[0] - pivot[0])
    turn = a + (b - a) * phase
    r = math.hypot(top[0] - pivot[0], top[1] - pivot[1])
    return (pivot[0] + r * math.cos(turn), pivot[1] + r * math.sin(turn), lerp(top[2], low[2], phase))


def press(s, t, o, load='bar', angle=0.0, legs='feet', rack=True):
    """Bench press. load: 'bar', 'db' (dumbbells), 'smith', 'hammer' (plate-loaded levers), 'cable' (low pulleys of a
    crossover at the sides of the bench). angle: bench over level (below zero: decline). legs: 'feet' (on the floor, or
    held up bent for «Опора ногами: нет»), 'larsen' (held up straight); a decline bench always hooks them."""
    angle, body, hips, hinge = bench_of(o, angle)
    width = o.get('Ширина хвата', 'средний')
    phase = rep(t)
    shoulders = {sign: model_shoulder(body, sign) for _, sign in SIDES}
    if angle < -1e-6:
        leg_pose = hooked_legs(body)
    elif legs == 'larsen':
        leg_pose = larsen_legs(body)
    else:
        leg_pose = feet(body, o, hips)
    reverse = o.get('Хват') == 'обратный'
    # share of the reach at the top: elbows ~20-30 degrees; a wide or reverse grip straightens them, a steep bench bends them
    share = 0.965 - 0.012 * (width == 'широкий') - 0.012 * (reverse and load in ('bar', 'smith')) + 0.02 * (angle > 55.0)
    arms, top, machine = {}, None, None
    if load in ('bar', 'smith'):
        spread = UPRIGHT_GRIPS[width] if not reverse else REVERSE_GRIPS[width]
        palm = mul(body.spine, 1.0 if reverse else -1.0)
        back = (-1.0, 0.0, 0.0) if not reverse else (1.0, 0.0, 0.0)
        bend = WIDE_TOP_BEND if width == 'широкий' else TOP_BEND
        if load == 'smith':
            bend += SMITH_EXTRA_BEND
        if reverse:
            bend += REVERSE_TOP_BEND
        touch = kept('smith_touch', body, angle, spread, palm, bend) if load == 'smith' else kept('touch_for', body, angle, spread, palm, REVERSE_ELBOW_OUT[width] if reverse else None)
        land = by_angle(BAR_LAND, angle) - BAR_LAND_NARROW * (width == 'узкий')
        steep = load == 'bar' and not reverse and angle >= STEEP_BAR.get(width, 90.0) - 1e-6
        if steep or not reverse and (load == 'bar' or angle < 1e-6) and touch < land - 0.015:
            touch = STEEP_LAND if steep else land
        low = chest_point(body, touch)
        if steep:
            low = add(low, mul(body.front, STEEP_LIFT))

        def path(sign, at):
            low_hand = (low[0], low[1], sign * spread)
            if load == 'smith':
                return rail_path(body, sign, at, low_hand, palm, bend)
            if angle > 1e-6:
                # (issue 191) incline: from over the shoulders straight down to the upper chest and up, no arc
                return straight_path(body, sign, at, top_over(body, sign, spread, palm, bend), low_hand, palm, lateral=spread,
                                     draw=(0.0, 0.0, sign),
                                     plane=STEEP_WIDE_ELBOW if steep and width == 'широкий' else INCLINE_BAR_ELBOW[width], side=steep)
            return upright_path(body, sign, at, low_hand, palm, spread, lateral=spread, bend=bend,
                                keep_out=REVERSE_ELBOW_OUT[width] if reverse else None)

        paths = {side: path(sign, phase) for side, sign in SIDES}
        bar = (paths['r'][0][0], paths['r'][0][1], 0.0)
        top = path(1.0, 0.0)[0]
        if load == 'smith':
            s.smith(bar)
        else:
            s.barbell(bar)
        for side, sign in SIDES:
            # a reverse grip: the solver would turn the tucked elbow in toward the ribs to win the last 10-15 degrees of
            # supination at the chest; `rack` 0 keeps the pose's elbow (battery: pole only, nothing tried round it)
            arms[side] = fist((bar[0], bar[1], sign * spread), (0.0, 0.0, 1.0), back, paths[side][1], **({'rack': 0.0} if reverse else {}))
    elif load == 'db':
        # «прямой» across, the backs of the hands toward the head; «параллельный» along the bench; «обратный» across,
        # the palms toward the head, the elbows in one line beside the trunk
        grip = o.get('Хват', 'прямой')
        for side, sign in SIDES:
            rod, back, _ = grip_of(o, body, sign)
            # over an upright forearm the back of the hand faces level (toward the head, or the feet when reversed): the
            # trunk's tilt (body.spine on an incline) left the forearm short of pronation near the top
            back = norm((back[0], 0.0, back[2]))
            palm = mul(back, -1.0)
            out = DB_LOW_OUT[grip]
            if grip != 'обратный':
                # (issue 191) straight down from over the shoulder to the chest and up, the elbows 45 degrees out all the way
                low = out_low(body, sign, palm, by_angle(DB_LAND, angle))
                over = dot(sub(low, body.pelvis), body.spine) - DB_LAND_TOP
                if over > 0.0:
                    # (second pass) a steep bench: down the trunk to the line of the 45-degree bench, the elbows held
                    # at 45 there by the kept angle (at 0.525 up the spine the 60-degree press read as a shoulder press)
                    low = sub(low, mul(body.spine, over))
                top = top_over(body, sign, DB_TOP_OUT[grip], palm, DB_TOP_BEND, feet=DB_DECLINE_FEET * (angle < -1e-6))
                hand, pole, _, _ = straight_path(body, sign, phase, top, low, palm, plane=ELBOW_OUT_ANGLE if over > 0.0 else None)
            else:
                low = free_height(loop_shoulder(body, sign, 0.0), sign, body.at(db_touch(angle), CHEST_SKIN['lying'], sign * out), palm)
                hand, pole, _, _ = upright_path(body, sign, phase, low, palm, DB_TOP_OUT[grip], bend=DB_TOP_BEND,
                                             keep_out=REVERSE_ELBOW_OUT['средний'])
            s.dumbbell(hand, rod, bias=sign * 0.2)
            # `rack` 0: the pose's elbow for every grip. Left to try turns, the solver turned the elbows 20 degrees in on every
            # frame to win the last 1-7 degrees of pronation at the top (forearms 16 degrees off upright at the bottom)
            arms[side] = fist(hand, rod, back, pole, rack=0.0)
    elif load == 'hammer':
        pivots, bench = {}, 'decline' if angle < -1e-6 else 'flat' if angle < 1e-6 else 'incline'
        for side, sign in SIDES:
            rod, back, _ = grip_of(o, body, sign)
            back = norm((back[0], 0.0, back[2]))
            palm = mul(back, -1.0)
            low_h = hammer_low(body, sign, palm, by_angle(HAMMER_MID, angle),
                               HAMMER_UPRIGHT_Z - HAMMER_PARALLEL_IN * (o.get('Хват') == 'параллельный'))
            top_h = upright_path(body, sign, 0.0, low_h, palm, HAMMER_UPRIGHT_Z, bend=DB_TOP_BEND)[0]
            pivot = lever_axle(body, top_h, low_h, sign, HAMMER_INCLINE_LEVER if bench == 'incline' else HAMMER_UPRIGHT_LEVER)
            hand = on_circle(pivot, top_h, low_h, phase)
            pole = upright_pole(body, sign, phase, hand, palm)
            if o.get('Хват') == 'параллельный':
                # the neutral handle square to the way the handle goes (toward the axle), never along the forearm
                rod = norm(sub((pivot[0], pivot[1], hand[2]), hand))
            lever_arm(s, pivot, hand, rod, sign, horn=HAMMER_INCLINE_HORN if bench == 'incline' else HAMMER_UPRIGHT_HORN,
                      lift=HAMMER_INCLINE_LIFT if bench == 'incline' else HAMMER_HORN_LIFT)
            pivots[sign] = pivot
            arms[side] = fist(hand, rod, back, pole, rack=0.0)
        machine = lever_frame(s, pivots, front=False)        # open at the front: read as arms over the user, not a box
    elif load == 'cable':
        # the gym's cable crossover (chest_kit.cable_crossover, one machine for every crossover row) with both carriages
        # at the bottom; the bench between the stacks, the towers' line at the shoulders. The hands go as with
        # dumbbells (forearms upright); the D-handle straight = across, parallel = along the bench. The stacks rise
        # as the hands press up (the hands go away from the low pulleys) and sink as they come down.
        grip = o.get('Хват', 'прямой')
        line = loop_shoulder(body, 1.0, 0.0)[0]
        cables = {}
        for side, sign in SIDES:
            rod, back, _ = grip_of(o, body, sign)
            back = norm((back[0], 0.0, back[2]))
            palm = mul(back, -1.0)
            low = free_height(loop_shoulder(body, sign, 0.0), sign, body.at(by_angle(CABLE_TOUCH, angle), CHEST_SKIN['lying'],
                                                                             sign * CABLE_LOW_OUT[grip]), palm)
            hand, pole, _, _ = upright_path(body, sign, phase, low, palm, DB_TOP_OUT[grip], bend=DB_TOP_BEND)
            top = upright_path(body, sign, 0.0, low, palm, DB_TOP_OUT[grip], bend=DB_TOP_BEND)[0]
            wheel = cross_wheel(line, sign, CABLE_PULLEY)
            ring = d_handle(s, hand, rod, norm(sub(wheel, hand)), half=0.085, side=0.014, deep=0.1)
            arms[side] = fist(hand, rod, back, pole, rack=0.0)
            cables[sign] = {'height': CABLE_PULLEY, 'ring': ring, 'hand': hand, 'rest': [low, top]}
        cable_crossover(s, line, cables)
    joints = s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head_on_bench(body.lean), 'legs': leg_pose, 'arms': arms,
                       'tight_arms': True})
    foot_x = None
    if angle < -1e-6:
        under = body.at(-0.12, -DECLINE_BACK)
        _, foot_x = decline_bench(s, (under[0], under[1]), angle)
        leg_hooks(s, joints, foot_x)
    elif hinge is None:
        flat_bench(s, -1.05, 0.2)
    else:
        incline_bench(s, hinge, angle)
    if machine:
        hammer_bench(s, machine, angle, hinge, foot_x)
    if load == 'bar' and rack:
        bench_rack(s, top[0] - 0.33, TOP, hook=top[1] - 0.09)


# Cable press: the carriages of the crossover this high (its lowest pins are 0.12)
CABLE_PULLEY = 0.14
# (package E5) the handles at the bottom: wider than the dumbbells, beside the middle of the chest. On the dumbbells'
# point (0.30 out) the upright forearm hung the elbow 12 cm under the cushion and the handle sat low by the shoulder; out
# here the elbow stays about level with the cushion and the handle beside the middle of the chest
CABLE_LOW_OUT = {'прямой': 0.38, 'параллельный': 0.355}
CABLE_TOUCH = ((-20.0, 0.24), (0.0, 0.28), (22.0, 0.30), (45.0, 0.32), (60.0, 0.34))


def hammer_bench(s, machine, angle, hinge, foot_x):
    """The bench welded into the Hammer frame: a beam on the floor from the posts to the bench's front foot, and one from
    the posts' low crossbeam into the frame under the cushion."""
    frame, post = machine
    if angle < -1e-6:
        front, under = foot_x, None
    elif hinge is None:
        front, under = 0.1, (-0.97, TOP - 0.09)
    else:
        a = math.radians(angle)
        front = hinge[0] + 0.38 * 0.9
        under = (hinge[0] - 0.55 * 0.78 * math.cos(a) - 0.09 * math.sin(a), hinge[1] + 0.55 * 0.78 * math.sin(a) - 0.09 * math.cos(a))
    s.beam((post - 0.03, 0.03, 0.0), (front, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    if under and under[0] > post + 0.05:
        s.beam((post - 0.025, 0.42, 0.0), (under[0], under[1], 0.0), 0.06, mat='frame', obj=frame)



def bench_press(s, t, o, load='bar', angle=0.0, rack=True):
    """Bench press with a bar or dumbbells on a flat (angle 0) or inclined bench (kept for other families)."""
    press(s, t, o, load, angle, rack=rack)


# yaw 72: the near plates of a wide grip stay clear of the arms (62 put them over the right forearm);
# a decline bench and legs held up bent are seen from higher up, or the raised knees hide the chest
FEET_VIEW = (72.0, 32.0)


def VIEW(o):
    return DECLINE_VIEW if o.get('Опора ногами') == 'нет' else FEET_VIEW

# incline: from 45 the back pad of 22 and 45 degrees differ (from 72 they looked alike). Hammer (rows 5, 10, 15, 20): from
# low at the side the levers' arc reads and the near arm, lever and plate pass beside the head (from 45:20 the near fist
# lay over the face at the bottom, from 25:30 the near plate)
INCLINE_VIEW = (45.0, 20.0)
DECLINE_VIEW = (72.0, 45.0)
HAMMER_VIEW = (20.0, 10.0)
# incline Hammer: the axle stands over the head and the near lever comes down just in front of the face; straight from
# the side it stays clear of it (from 20 or 30 it crossed the face at 60 degrees; from the feet end, 55, the plates
# cleared the head but the far fist lay over the chin at the bottom)
HAMMER_INCLINE_VIEW = (0.0, 15.0)
# decline dumbbells, Smith, cables: from nearer the side the head-down slope of the cushion reads (from the feet end,
# 72:45, only the leg rollers said decline); the bar from a little further round and higher, or the near plate lies over
# the near arm at the bottom
# (package E5) dumbbells: from 30:20 the near forearm hid behind its dumbbell at the bottom; from 40:26 it shows under it
DECLINE_SIDE_VIEW = (40.0, 26.0)
# the bar and the Smith from further round and higher still: from 45:30 and 30:25 the near plate hid the head for most
# of the loop; from 65:42 the head shows between the arms and the cushion still slopes head-down
DECLINE_BAR_VIEW = (65.0, 42.0)
DECLINE_SMITH_VIEW = (65.0, 42.0)
# incline bar and Smith: from higher up the near plate passes under the near arm and clear of the chest at the bottom
INCLINE_BAR_VIEW = (52.0, 35.0)
# the cable crossover (3.4 m wide, 2.3 m tall, always whole in the frame): from three-quarters the frame is held by the
# machine's height, not its width, and the figure stays large (frontal views shrank it 15-25 %); legs held up: from
# higher up, or the raised knees hide the chest
# the real-size machine left the figure a third of the frame: the frame is fitted to what is below CABLE_FIT, the top of
# the towers runs out of it, the stacks and their travel stay in
CABLE_FIT = 1.35


def CABLE_VIEW(o):
    return (54.0, 40.0, CABLE_FIT) if o.get('Опора ногами') == 'нет' else (54.0, 25.0, CABLE_FIT)


def CABLE_INCLINE_VIEW(o):
    return CABLE_VIEW(o)[:2] + (1.6,)


CABLE_DECLINE_VIEW = (48.0, 25.0, CABLE_FIT)
CLIPS = {
    2: (press, {'load': 'bar'}, VIEW),
    3: (press, {'load': 'db'}, VIEW),
    4: (press, {'load': 'smith'}, VIEW),
    5: (press, {'load': 'hammer'}, HAMMER_VIEW),
    6: (press, {'load': 'cable'}, CABLE_VIEW),
    7: (press, {'load': 'bar', 'legs': 'larsen'}, VIEW),
    8: (press, {'load': 'db', 'legs': 'larsen'}, VIEW),
    9: (press, {'load': 'smith', 'legs': 'larsen'}, VIEW),
    10: (press, {'load': 'hammer', 'legs': 'larsen'}, HAMMER_VIEW),
    11: (press, {'load': 'cable', 'legs': 'larsen'}, CABLE_VIEW),
    12: (press, {'load': 'bar'}, INCLINE_BAR_VIEW),
    13: (press, {'load': 'db'}, INCLINE_VIEW),
    14: (press, {'load': 'smith'}, INCLINE_BAR_VIEW),
    15: (press, {'load': 'hammer'}, HAMMER_INCLINE_VIEW),
    16: (press, {'load': 'cable'}, CABLE_INCLINE_VIEW),
    17: (press, {'load': 'bar', 'angle': DECLINE}, DECLINE_BAR_VIEW),
    18: (press, {'load': 'db', 'angle': DECLINE}, DECLINE_SIDE_VIEW),
    19: (press, {'load': 'smith', 'angle': DECLINE}, DECLINE_SMITH_VIEW),
    20: (press, {'load': 'hammer', 'angle': DECLINE}, HAMMER_VIEW),
    21: (press, {'load': 'cable', 'angle': DECLINE}, CABLE_DECLINE_VIEW),
}
