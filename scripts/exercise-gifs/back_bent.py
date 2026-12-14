"""Rows leaning forward (sheet rows 32-44): bar, dumbbells, kettlebell, T-bar, landmine, Smith bar, low cable; chest on a bench or free.

The trunk keeps its angle through the rep; the arms are the movers, placed from the model's shoulders (chest_kit). Bottom:
the arms hang from the shoulders; top: the weight at the lower ribs / belly, the elbows driven up past the back."""
import math

from rig import add, sub, mul, dot, norm, length, lerp, lerp3, rep, Body, planted, within_reach, two_bone, perpendicular, SIDES, THIGH, SHIN
from chest_kit import (model_shoulder, reach_along, fist, flat_palm, PAD, BAR, cable, d_handle, cable_tower, legs_under)
from legs_hinge import leg_front
from back_kit import crossover, cross_pulley, stack_lift, smith_machine, CROSS_LOW

# ---------------------------------------------------------------------------------------------- shared measures
# The skin of the belly / lower ribs off the spine line of a trunk leaning forward, where the weight comes up to it.
BELLY_SKIN = 0.15
# Where the weight touches, up the spine line from the hip joints: an overhand bar to the lower ribs, an underhand one to the belly.
TOUCH = {'прямой': 0.30, 'обратный': 0.22, 'параллельный': 0.26}
# A row «к поясу» (owner, pilot review): the bar comes to the belt line, the lowest belly by the hip crease, not the ribs;
# the bar's path slants from under the shoulders back toward the hips. Up the spine line from the hip joints, and the
# skin there off the line.
BELT = {'прямой': 0.12, 'обратный': 0.09}
BELT_SKIN = 0.14


def hang_reach(body, way, share):
    """Shoulder to fist of an arm that hangs (the shoulder sinks a little: front_raise in chest_fly)."""
    way = norm(way)
    return share * (reach_along(body, way) + 0.005 + 0.024 * max(0.0, -dot(way, body.spine)))


def hang_at(body, shoulder, x, z, share=0.99):
    """The fist of a hanging arm at world x, z, `share` of the reach under the shoulder."""
    r = hang_reach(body, (x - shoulder[0], -0.6, z - shoulder[2]), share)
    drop = math.sqrt(max(0.01, r * r - (x - shoulder[0]) ** 2 - (z - shoulder[2]) ** 2))
    return (x, shoulder[1] - drop, z)


def legs_front(body, feet, y, sides=SIDES):
    """World x of the front of the generator's legs at height y (both legs)."""
    out = -9.0
    for side, sign in sides:
        foot = feet[side]
        hip, ankle = body.hip(sign), foot['ankle']
        pole = foot.get('pole', add(foot.get('toe', (1.0, 0.0, 0.0)), (0.0, 0.25, 0.0)))
        knee = foot.get('knee') or two_bone(hip, ankle, THIGH, SHIN, pole)
        out = max(out, leg_front(hip, knee, ankle, y))
    return out


def row_pole(body, sign, way):
    """Where the elbow looks, in the trunk frame: toward the hips, behind the back (up), out to the side."""
    hips, back, out = way
    return add(add(mul(body.spine, -hips), mul(body.front, -back)), (0.0, 0.0, sign * out))


# elbows: overhand ~45 deg off the trunk, underhand close by the ribs, parallel brushing them. Underhand / parallel:
# out enough that seen from behind the elbows stay over the sides at the far point, not falling in over the spine (owner, 32-1)
ELBOWS = {'прямой': (0.25, 1.0, 0.75), 'обратный': (0.55, 0.8, 0.75), 'параллельный': (0.45, 1.0, 0.3)}
# to the belt: the elbows travel back along the sides, the upper arms ~30 deg off the trunk (underhand closer still)
BELT_ELBOWS = {'прямой': (0.6, 1.0, 0.8), 'обратный': (0.9, 1.0, 0.1), 'параллельный': (1.0, 0.8, 0.65)}
# bent-over dumbbells (36), second pass: overhand = the elbows flared out, the handles across; parallel = the elbows close
# along the ribs, the handles along; underhand = close, the palms forward. The top (up the spine, out, elbow bend): at the
# waist, not only at the hip crease (95 deg left the load at the hip crease)
DB_ELBOWS = {'прямой': (0.5, 1.0, 0.9), 'обратный': (0.9, 1.0, 0.25), 'параллельный': (1.0, 0.9, 0.2)}
DB_TOP = {'прямой': (0.17, 0.36, 84.0), 'обратный': (0.13, 0.3, 84.0), 'параллельный': (0.15, 0.24, 84.0)}

# the top of a dumbbell / kettlebell row: the elbow bent about this much, upper arm 0.3 / forearm to the fist 0.31
TOP_BEND = 95.0


def natural_top(body, shoulder, u, side, bend=TOP_BEND, upper=0.3, lower=0.31):
    """The fist `u` up the spine line and `side` out, as far in front of the spine as puts it the shoulder-to-fist
    distance of an elbow bent `bend` deg: the natural end of a row, the elbow just past the back, not driven far up."""
    want = math.sqrt(upper * upper + lower * lower - 2.0 * upper * lower * math.cos(math.radians(bend)))
    lo, hi = -0.05, 0.45
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if length(sub(body.at(u, mid, side), shoulder)) < want:
            lo = mid
        else:
            hi = mid
    return body.at(u, 0.5 * (lo + hi), side)


def grip_of(o, body, sign, default='прямой'):
    """(grip, rod, back of the hand) for «Хват»: overhand = palms back toward the legs, underhand = palms forward."""
    grip = o.get('Хват', default)
    if grip == 'параллельный':
        return grip, (1.0, 0.0, 0.0), (0.0, 0.0, sign)
    if grip == 'обратный':
        return grip, (0.0, 0.0, 1.0), mul(body.spine, -1.0)
    return grip, (0.0, 0.0, 1.0), body.spine


def bent_body(lean, hips, half=0.13, toe=8.0, foot_x=0.0):
    feet = {side: planted(foot_x, half, sign, toe) for side, sign in SIDES}
    pelvis = within_reach((hips[0], hips[1], 0.0), [(feet[s], sg) for s, sg in SIDES])
    return Body(pelvis, lean), feet


def ease_path(a, b, phase, lead=1.0):
    """From a to b; `lead` > 1 lets y go first (the weight rises before it comes back)."""
    k = phase ** (1.0 / lead) if lead != 1.0 else phase
    return (lerp(a[0], b[0], phase ** lead), lerp(a[1], b[1], k), lerp(a[2], b[2], phase))


# ---------------------------------------------------------------------------------------------- bent-over rows, free
BENT_LEAN, BENT_HIPS = 52.0, (-0.18, 0.88)
# per load: the start lean (owner, 36: «наклон чуть сильнее»; 41: «увеличить наклон»), how far the trunk comes up with
# the pull, the hips, the share of the reach the arms hang at (0.99 hung them dead straight: the shoulder rose first and
# the elbow then bent at once, a jerk at the 4th frame), how far the bar's rise leads its way back (ease_path)
BENT_LEANS = {'bar': 52.0, 'smith': 70.0, 'db': 60.0, 'cable': 52.0}
BENT_RISE = {'bar': 3.0, 'smith': 3.0, 'db': 3.0}
BENT_HIPS_AT = {'smith': (-0.22, 0.86), 'db': (-0.2, 0.87)}
BENT_HANG = {'bar': 0.955, 'smith': 0.955, 'db': 0.955}
BENT_LEAD = {'bar': 1.15, 'smith': 1.15, 'db': 1.15}
PENDLAY_LEAN, PENDLAY_FEET = 86.0, -0.1
PENDLAY_BAR_X = 0.1
SPREAD = {'прямой': 0.26, 'обратный': 0.23}    # underhand a little wider than the shoulders: the elbows over the wrists (owner, 32-1); 0.25-0.27 turned the elbows (CHOICE 20-60)
PLATE_R = 0.225
# the Smith bar rides its rails in front of the belly; elbow poles with no outward share: with one the solver turned the
# elbows round (CHOICE 20-40) at the top and the loop carried that turn into every frame
SMITH_SHORT = 0.22              # the bar stops this short of the belly (owner, 41: less elbow bend; 0.10 bent it 123)
SMITH_ELBOWS = {'прямой': (0.85, 1.0, 0.0), 'обратный': (0.9, 1.0, 0.0)}
SMITH_TOP = 1.4
SMITH_SPREAD = {'прямой': 0.26, 'обратный': 0.19}   # the Smith's underhand stays at 0.19: wider, the solver turned the elbows (CHOICE -20)


def bent_row(s, t, o, load='bar'):
    """Bent-over row: bar, dumbbells, Smith bar or two low cables of a crossover in front. The back flat, 52 deg forward."""
    phase = rep(t)
    foot_x = -0.05 if load == 'smith' else 0.0
    lean0, rise = BENT_LEANS.get(load, BENT_LEAN), BENT_RISE.get(load, 0.0)
    hips = BENT_HIPS_AT.get(load, BENT_HIPS)
    body, feet = bent_body(lean0, (hips[0] + foot_x, hips[1]), foot_x=foot_x)
    # the trunk is not a plank (owner, 32 / 35: «плавней»): it comes up `rise` deg with the pull and settles back; the
    # bottom is placed from the start lean, the top from the end lean
    up_body = Body(body.pelvis, lean0 - rise)
    pose_body = Body(body.pelvis, lean0 - rise * phase)
    share = BENT_HANG.get(load, 0.99)
    arms = {}
    grip = o.get('Хват', 'прямой')
    if load in ('bar', 'smith', 'cable'):
        spread = (SMITH_SPREAD if load == 'smith' else SPREAD).get(grip, 0.26)
        top = up_body.at(BELT[grip], BELT_SKIN + BAR + 0.006)
        sh = model_shoulder(body, 1.0)
        x = sh[0] + 0.02
        for _ in range(4):
            low = hang_at(body, sh, x, spread, share)
            x = max(x, legs_front(body, feet, low[1]) + 0.06)
        if load == 'smith':
            # the rails are straight: the bar between under the shoulders and the belt, clear of the knees; it meets
            # the front of the belly where the rail line crosses it
            x = max(top[0] + 0.05, legs_front(body, feet, low[1]) + 0.06)
            u = (x - up_body.pelvis[0] - (BELT_SKIN + BAR + 0.006) * up_body.front[0]) / up_body.spine[0]
            top = up_body.at(u, BELT_SKIN + BAR + 0.006 + SMITH_SHORT)
            top = (x, top[1], 0.0)
            low = hang_at(body, sh, x, spread, share)
        bar = ease_path((x, low[1], 0.0), top, phase, lead=BENT_LEAD.get(load, 1.4))
        if load == 'bar':
            s.barbell(bar)
        elif load == 'smith':
            smith_machine(s, (bar[0], bar[1]))
        for side, sign in SIDES:
            _, rod, back = grip_of(o, body, sign)
            hand = add(bar, (0.0, 0.0, sign * spread))
            arms[side] = fist(hand, rod, back, row_pole(pose_body, sign, (SMITH_ELBOWS if load == 'smith' else BELT_ELBOWS)[grip]))
        if load == 'cable':
            # a straight cable bar on the low pulley of the crossover tower straight ahead (back_kit, real size): the
            # stack rests with the bar at the bottom of the rep and rises as it is rowed back to the belt
            at = (x + CROW_AHEAD - 1.185, 0.0)
            low_bar = (x, low[1], 0.0)
            ring = cable_bar(s, bar, CROW_HALF)
            crossover(s, {1.0: {'height': CROSS_LOW, 'end': ring, 'rest': low_bar}}, at=at, turn=90.0)
    else:                                                   # dumbbells
        for side, sign in SIDES:
            g, rod, back = grip_of(o, body, sign)
            sh = model_shoulder(body, sign)
            out = {'прямой': 0.24, 'обратный': 0.25, 'параллельный': 0.21}[g]
            if g == 'обратный':
                # palms forward: the wrists turn out a little, the outer heads ahead; out past the hips (0.28 put the
                # inner head into the hip at the top)
                rod = norm((0.27, 0.0, sign))
            x = sh[0] + 0.03
            for _ in range(4):
                low = hang_at(body, sh, x, sign * out, share)
                x = max(x, legs_front(body, feet, low[1] - 0.05) + 0.09)
            # beside the waist / hip bones, the elbow bent ~95 deg at the top: not driven far past the back (owner, 36)
            u, side_out, bend = DB_TOP[g]
            top = natural_top(up_body, model_shoulder(up_body, sign), u, sign * side_out, bend=bend)
            hand = ease_path(low, top, phase, lead=BENT_LEAD.get(load, 1.3))
            s.dumbbell(hand, rod, bias=sign * 0.2)
            arms[side] = fist(hand, rod, back, row_pole(pose_body, sign, DB_ELBOWS[g]))
    s.figure({'pelvis': body.pelvis, 'lean': pose_body.lean, 'head': 0.85, 'legs': feet, 'arms': arms})


def pendlay(s, t, o):
    """Pendlay row: the back all but level, the bar starts every rep at rest on the floor in front of the feet, is pulled
    sharply to the lower chest and put back down; a short stop on the floor."""
    # owner, 35: «плавней». Was 7 frames up (a snatch: 9 cm a frame), the arms dead straight on the floor (the elbows
    # popped out at the 2nd frame) and a forced elbow turn in the loop. Now a firm but even pull, the arms slightly
    # bent from the floor, the flat back coming up a touch with the pull; the stop on the floor stays (its character).
    phase = rep(t, *PENDLAY_TIMING)
    lean = PENDLAY_LEAN
    feet = {side: planted(PENDLAY_FEET, 0.15, sign, 8.0) for side, sign in SIDES}
    grip_y = PLATE_R + 0.001
    # shoulders over the bar: the pelvis put where the hanging arms reach the bar on the floor
    probe = Body((0.0, 0.0, 0.0), lean)
    off = model_shoulder(probe, 1.0)
    spread = SPREAD['прямой']
    r = hang_reach(probe, (0.0, -1.0, 0.0), PENDLAY_HANG)
    sh_y = grip_y + math.sqrt(r * r - (spread - 0.189) ** 2)
    pelvis = (PENDLAY_BAR_X - off[0], sh_y - off[1], 0.0)
    body = Body(pelvis, lean)
    up_body = Body(pelvis, lean - PENDLAY_RISE)
    pose_body = Body(pelvis, lean - PENDLAY_RISE * phase)
    low = (PENDLAY_BAR_X, grip_y, 0.0)
    top = up_body.at(PENDLAY_TOP_U, BELLY_SKIN + 0.01 + BAR + 0.006)   # lower ribs / upper belly (references)
    bar = ease_path(low, (top[0], top[1], 0.0), phase, lead=PENDLAY_LEAD)
    s.barbell(bar)
    arms = {side: fist(add(bar, (0.0, 0.0, sign * spread)), (0.0, 0.0, 1.0), pose_body.spine,
                       row_pole(pose_body, sign, PENDLAY_POLE)) for side, sign in SIDES}
    s.figure({'pelvis': pelvis, 'lean': pose_body.lean, 'head': 0.8, 'legs': feet, 'arms': arms})


PENDLAY_TIMING = (9 / 28, 2 / 28, 10 / 28)      # up, at the top, down; the rest of the loop on the floor
PENDLAY_HANG, PENDLAY_RISE, PENDLAY_LEAD = 0.955, 1.0, 1.15   # the torso stays flat (sources): a touch only
PENDLAY_TOP_U = 0.24
PENDLAY_POLE = (0.4, 1.0, 0.75)


# Issue 195 (owner, 41: «штанга должна проходить ближе к ногам атлета, мышцы спины должны сводиться»): the rails' line
# was set 6 cm in front of the shins at the bottom and the bar stopped at mid-thigh, 0.19 m under the belly (travel 23
# cm). Now the line runs SMITH_CLEAR in front of the legs at their most forward point on the bar's way (the knee), and
# the bar comes up past the thighs toward the belly; the trunk stays at 70 deg (owner, 192). Row 41 only.
SMITH_CLEAR = 0.012             # bar surface to the front of the legs where they come nearest (the knee)
# pass 4 (review r5): pass 3 took the bar to the belly by standing the figure up (hips (-0.13, 0.96), knees ~165, gap
# 0.02): from behind nothing nearer showed, the head went behind the upright and the elbows rose to the shoulders. Back
# to a bent-over row: hips 2 cm over the old final's and 3 cm further back (knees ~150 as there, lean 70), the bar
# along the shins and knee 2 cm off, ending on the upper thigh where a top elbow bend under the old final's puts it.
# pass 5 = variant B (A above: GAP 0.18, HIPS (-0.25, 0.88), REAR 0.6): the bar to the lower belly again (pass 3's
# idea), knees ~155 not locked, and the near rear upright 0.6 -> 0.45 behind the rods so the head stays clear of it.
# pass 6 = variant C (B: GAP 0.10, HIPS (-0.08, 0.925), REAR 0.45; review r8: B's long pull cured both remarks but its
# knees read locked and its machine differed): A's stance and the old machine, B's long pull, the bar up from the
# shins to the hip line. GAP 0.11 is the top elbow bend's limit (0.08: 117/109 deg; 0.05: 123/117 and an elbow flip).
# pass 7 = variant D (C: GAP 0.11, HIPS (-0.25, 0.88), REAR 0.6, LEAN 70; review r8: C's bar hung at mid-shin in front
# of the legs): B's bar path (from knee height, the thigh near it all the way) in the old machine and camera; the trunk
# at 62 deg (28 above horizontal) so the head stays clear of the near rear upright without moving it.
SMITH_GAP = 0.10                # the bar stops this short of the belly skin along the trunk's front
SMITH_HIPS = (-0.12, 0.91)      # from the feet; the old final's hips were (-0.22, 0.86)
SMITH_REAR = 0.6                # the Smith's rear uprights behind the rods (back_kit's default; B: 0.45)
SMITH_LEAN = 62.0               # the trunk from vertical at the bottom (A, B, C: 70 = BENT_LEANS['smith'])
SMITH_HEAD = 0.85               # the head's share of the trunk's lean (A, B, C: 0.85)
SMITH_RISE = 3.0
# «мышцы спины должны сводиться»: the shoulder blades stretch out a little at the bottom and squeeze toward the spine
# from about the middle of the pull to the top (arm key 'retract' of battery.py: metres the blade slides toward the
# spine, a third of that back off the chest, none toward the head); eased over the rep, no step. (Second pass: a turn
# of the collarbone only, 6.5 cm back, read as a shrug with a lumpy far shoulder.)
SMITH_STRETCH, SMITH_SQUEEZE, SMITH_SQUEEZE_FROM = -0.008, 0.018, 0.2   # 0.025: a crease between deltoid and trapezius


def smith_retract(phase):
    k = max(0.0, min(1.0, (phase - SMITH_SQUEEZE_FROM) / (1.0 - SMITH_SQUEEZE_FROM)))
    return round(SMITH_STRETCH + (SMITH_SQUEEZE - SMITH_STRETCH) * k * k * (3.0 - 2.0 * k), 6)


def smith_row(s, t, o):
    """Bent-over row in the Smith machine (41): the bar rides vertical rails close in front of the shins and knees, up
    along the thighs toward the belly; the back flat at 70 deg, the arms hanging at the bottom."""
    phase = rep(t)
    foot_x = -0.05
    lean0 = SMITH_LEAN
    body, feet = bent_body(lean0, (SMITH_HIPS[0] + foot_x, SMITH_HIPS[1]), foot_x=foot_x)
    up_body = Body(body.pelvis, lean0 - SMITH_RISE)
    pose_body = Body(body.pelvis, lean0 - SMITH_RISE * phase)
    grip = o.get('Хват', 'прямой')
    spread = SMITH_SPREAD.get(grip, 0.26)
    sh = model_shoulder(body, 1.0)
    skin = BELT_SKIN + BAR + 0.006
    x = sh[0]
    for _ in range(8):
        low = hang_at(body, sh, x, spread, BENT_HANG['smith'])
        # where the rail line meets the belly's skin (+ the gap) of the end lean: the top of the way
        u = (x - up_body.pelvis[0] - (skin + SMITH_GAP) * up_body.front[0]) / up_body.spine[0]
        top = up_body.at(u, skin + SMITH_GAP)
        ys = [lerp(low[1], top[1], k / 10.0) for k in range(11)]
        x = max(legs_front(body, feet, y) for y in ys) + BAR + SMITH_CLEAR
    top = (x, top[1], 0.0)
    bar = ease_path((x, low[1], 0.0), top, phase, lead=BENT_LEAD['smith'])
    smith_machine(s, (bar[0], bar[1]), rear=SMITH_REAR)
    arms = {}
    for side, sign in SIDES:
        _, rod, back = grip_of(o, body, sign)
        arms[side] = fist(add(bar, (0.0, 0.0, sign * spread)), rod, back, row_pole(pose_body, sign, SMITH_ELBOWS[grip]),
                           retract=smith_retract(phase))
    s.figure({'pelvis': body.pelvis, 'lean': pose_body.lean, 'head': SMITH_HEAD, 'legs': feet, 'arms': arms})


def smith_rails(s, bar, top=SMITH_TOP, rod=0.6):
    """A Smith machine pared down to what it needs (render3d's smith is a whole cage that hid a bent-over figure): the
    bar with its plates riding two guide rods, the carriages on them, one post behind each rod, floor skids. No top beam:
    seen from behind it crossed the head."""
    x, y = bar[0], bar[1]
    s.barbell((x, y, 0.0), half=0.95, plate_at=0.7, radius=0.2)      # narrow as row 32's bar: the camera fits closer
    frame, steel = s.fresh(), s.fresh()
    post = x - 0.1
    for sign in (1.0, -1.0):
        z = sign * rod
        s.tube((x, 0.06, z), (x, top - 0.03, z), 0.014, 'steel', obj=steel)                                   # guide rod
        s.beam((post, 0.0, z), (post, top, z), 0.06, mat='frame', obj=frame)
        s.beam((x - 0.45, 0.03, z), (x + 0.4, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)            # floor skid
        s.beam((post, top, z), (x + 0.03, top, z), 0.06, mat='frame', obj=frame)                             # rod holder
        s.beam((post, 0.06, z), (x + 0.03, 0.06, z), 0.04, mat='frame', obj=frame)
        s.block((x, y, z), ((0.04, 0.0, 0.0), (0.0, 0.085, 0.0), (0.0, 0.0, 0.034)), 'prop', 0.01, obj=frame)  # carriage
        s.beam((x - 0.04, y + 0.02, z), (x - 0.13, y - 0.035, z), 0.022, mat='prop', obj=frame)              # its hook
        s.tube((x, y, z - sign * 0.034), (x, y, z + sign * 0.07), 0.03, 'steel', obj=steel)
        for k in range(6):                                                                                     # pegs
            s.tube((post + 0.03, 0.45 + 0.16 * k, z), (post + 0.085, 0.45 + 0.16 * k, z), 0.011, 'steel', obj=steel)
    s.beam((x - 0.45, 0.03, -rod), (x - 0.45, 0.03, rod), 0.07, depth=0.06, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- crossover (39, 44)
# The real-size crossover of back_kit (owner, 39 / 44: the shortened one was too small), turned so that tower +1 stands
# straight ahead of the athlete; its low pulley CROW_AHEAD in front of the hands at the bottom of the rep (the rear
# tower stands 3 m behind it).
CROW_AHEAD = 1.0
CROW_HALF = 0.36                # the straight cable bar: knurled grips to its ends


def cable_bar(s, middle, half):
    """A straight cable bar along z through `middle`: the knurled bar and the swivel eye hooked to the cable, a little
    toward the pulley ahead. Returns the eye (where the cable runs from)."""
    obj = s.fresh()
    s.tube(add(middle, (0.0, 0.0, -half)), add(middle, (0.0, 0.0, half)), 0.015, 'knurl', obj=obj)
    for sign in (1.0, -1.0):
        s.tube(add(middle, (0.0, 0.0, sign * half)), add(middle, (0.0, 0.0, sign * (half + 0.012))), 0.021, 'prop', obj=obj)
    eye = add(middle, (0.045, 0.0, 0.0))
    s.tube(middle, eye, 0.011, 'prop', obj=obj)
    s.tube(add(eye, (0.0, 0.0, -0.012)), add(eye, (0.0, 0.0, 0.012)), 0.016, 'steel', obj=obj)
    return eye


def idle_on_thigh(body, foot, sign):
    """The free hand laid on the front of the thigh just over the knee, fingers toward the knee."""
    hip = body.hip(sign)
    pole = foot.get('pole', add(foot.get('toe', (1.0, 0.0, 0.0)), (0.0, 0.25, 0.0)))
    knee = foot.get('knee') or two_bone(hip, foot['ankle'], THIGH, SHIN, pole)
    along = norm(sub(knee, hip))
    up = perpendicular((0.0, 1.0, 0.0), along)
    palm = add(add(knee, mul(along, -0.1)), mul(up, 0.085))
    arm = flat_palm(palm, add(along, (0.0, -0.3, 0.0)), (-0.4, 0.3, sign * 1.0))
    arm['palm'] = norm(mul(up, -1.0))
    return arm


def one_cable(s, t, o):
    """One arm at a low pulley in front: split stance, the free hand on the front knee, the D-handle pulled to the waist."""
    phase = rep(t)
    feet = {'l': {**planted(0.32, 0.13, -1.0, 8.0), 'pole': (1.0, 0.3, -0.1)},
            'r': {**planted(-0.36, 0.15, 1.0, 10.0, 0.05), 'pole': (1.0, 0.1, 0.15)}}
    pelvis = within_reach((-0.08, 0.84, 0.0), [(feet['l'], -1.0), (feet['r'], 1.0)])
    body = Body(pelvis, 48.0)
    sh = model_shoulder(body, 1.0)
    # the real-size crossover, tower +1 straight ahead with its low pulley in line with the working hand (z 0.26)
    at = (CABLE_ONE_X - 1.185, 0.26)
    wheel = cross_pulley(1.0, CROSS_LOW, at=at, turn=90.0)
    way = norm(add(norm(sub(wheel, sh)), (0.0, -0.9, 0.0)))
    low = add(sh, mul(way, hang_reach(body, way, 0.985)))
    top = body.at(0.1, 0.07, 0.26)            # to the waist
    hand = ease_path(low, top, phase)
    pull = norm(sub(wheel, hand))
    # neutral grip: the handle square to the forearm in the body's plane, the palm toward the body, the back of the hand
    # out. (The back used to face the cable: at the bottom the cable runs along the forearm, the wrist could not turn
    # that far and the solver let go of the handle; the handle turned with every frame.)
    pole = row_pole(body, 1.0, (0.4, 1.0, 0.15))
    rod = across_forearm(forearm_of(body, 1.0, hand, pole))
    back = (0.0, 0.0, 1.0)
    ring = d_handle(s, hand, rod, pull)
    crossover(s, {1.0: {'height': CROSS_LOW, 'end': ring, 'rest': low}}, at=at, turn=90.0)
    arms = {'r': fist(hand, rod, back, pole), 'l': idle_on_thigh(body, feet['l'], -1.0)}
    s.figure({'pelvis': pelvis, 'lean': body.lean, 'head': 0.8, 'legs': feet, 'arms': arms})


CABLE_ONE_X = 1.3                # the low pulley ~0.9 ahead of the hand at the bottom


# ---------------------------------------------------------------------------------------------- chest on a 60 deg bench (33, 37)
SUP_LEAN = 50.0                 # lying: the pad at 40 deg over level (owner, 33 / 37: at 60 the arms lifted the bar
                                # instead of the back pulling it); the trunk 50 deg forward, the arms hang straight down
SIT_LEAN = 54.0                 # seated: the pad at 36 deg (owner: more inclined), on a higher seat the belly clears the thighs
SUP_PAD = 0.15                  # the face of the pad off the spine line (the chest skin rests on it)
SUP_TOP = 0.42                  # the top edge of the pad up the spine line: the arms pass over and beside it
SUP_HALF = 0.14
SUP_BAR_POLE = (0.25, 1.0, 0.3)  # the overhand bar's elbows (less outward than ELBOWS: no turn of the elbow at the top)
SUP_TOP_U = 0.1                 # the dumbbells' top up the spine line (lying)
SUP_BAR_SHORT = 0.01            # the bar comes up to the underside of the pad
SUP_BAR_U = 0.2                 # ... at the belly: the elbows rise clearly past the trunk (0.28 + 0.04 short: the pull read short)
SIT_TOP_BEND = 88.0             # seated dumbbells: the top at the belly, the elbow past the back (95 left them behind the knee)


def sup_pad(s, body, u0, u1, half=SUP_HALF):
    """The chest pad: its face SUP_PAD in front of the spine line, from u0 to u1 up it."""
    a = body.at(u0, SUP_PAD + PAD)
    b = body.at(u1, SUP_PAD + PAD)
    s.pad(a, b, half, PAD)
    return a, b


def forearm_of(body, sign, hand, pole, upper=0.3, lower=0.31):
    """Rough line of the model's forearm, elbow to fist (the elbow where `pole` sends it)."""
    elbow = two_bone(model_shoulder(body, sign), hand, upper, lower, pole)
    return norm(sub(hand, elbow))


def across_forearm(fore):
    """A neutral handle (palms facing each other): in the body's plane, square to the forearm, pointing forward. Along x
    it lay along the forearm whenever the forearm came level at the top of a pull: the fingers drawn straight along it."""
    rod = norm((fore[1], -fore[0], 0.0))
    return rod if rod[0] >= 0.0 else mul(rod, -1.0)


def supported(s, t, o, load='bar'):
    """Row with the chest on a 60 deg bench: «лёжа» standing astride the seat on the toes, chest and belly on the long back
    pad; «сидя» sitting on the seat of an incline bench facing its back pad (set at 60 deg), the chest on the pad, the
    thighs either side of its rail, the feet on the floor; the weight hangs beside the bench and comes up along it."""
    phase = rep(t)
    lying = o.get('Положение тела', 'лёжа на скамье 60°').startswith('лёжа')
    if lying:
        feet = {side: {**planted(-0.42, 0.36, sign, 10.0, 0.09), 'pole': (1.0, 0.0, sign * 0.4)} for side, sign in SIDES}
        pelvis = within_reach((0.0, 0.95, 0.0), [(feet[s_], sg) for s_, sg in SIDES])
    else:
        # a high seat, the thighs slanting down and the shins tucked back a little: the knees stay under the chest, so a
        # hanging bar clears them in front and hanging dumbbells clear them beside
        feet = {side: {**planted(SIT_FEET, SIT_HALF, sign, 12.0), 'pole': (1.0, 0.1, sign * SIT_KNEES)} for side, sign in SIDES}
        pelvis = (0.0, SIT_SEAT + 0.10, 0.0)
    lean = SUP_LEAN if lying else SIT_LEAN
    body = Body(pelvis, lean)
    arms = {}
    grip = o.get('Хват', 'прямой')
    # the weight's top: just short of the back of the pad, at the lower chest
    back_face = SUP_PAD + 2 * PAD + 0.02
    if load == 'bar':
        spread = 0.27
        sh = model_shoulder(body, 1.0)
        top = body.at(SUP_BAR_U, back_face + BAR + SUP_BAR_SHORT)
        x = sh[0] + (0.02 if lying else 0.0)
        if not lying:
            for _ in range(4):
                low = hang_at(body, sh, x, spread, 0.99)
                x = max(sh[0], legs_front(body, feet, low[1]) + SIT_CLEAR)
        low = hang_at(body, sh, x, spread, 0.99)
        if not lying:
            # issue 220: off a knee-high seat the hanging bar's plates would stand in the floor, and the bar's top is
            # this much further up the spine line (clear over the thighs)
            low = (low[0], max(low[1], SIT_BAR_LOW), low[2])
            top = body.at(SUP_BAR_U + SIT_BAR_U, back_face + BAR + SUP_BAR_SHORT)
        bar = ease_path((x, low[1], 0.0), (top[0], top[1], 0.0), phase, lead=1.0 if lying else 1.5)
        s.barbell(bar, radius=0.17)          # smaller plates: the full ones hid the near hand at the top
        for side, sign in SIDES:
            arms[side] = fist(add(bar, (0.0, 0.0, sign * spread)), (0.0, 0.0, 1.0), body.spine, row_pole(body, sign, SUP_BAR_POLE))
    else:
        for side, sign in SIDES:
            g, rod, back = grip_of(o, body, sign)
            sh = model_shoulder(body, sign)
            out = (0.26 if g == 'параллельный' else 0.24) + (0.0 if lying else SIT_OUT[g == 'параллельный'])
            x = sh[0] + 0.02
            low = hang_at(body, sh, x, sign * out, 0.99)
            if lying:
                # beside the belly: up at the chest (0.22-0.3) a 95 deg elbow put the fist out in front of the shoulder,
                # a front raise rather than a row
                top = natural_top(body, sh, SUP_TOP_U, sign * (0.34 if g == 'прямой' else 0.27))
            else:
                # seated: a row, not a curl: the dumbbells end beside the lower ribs, the elbows just past the back
                top = natural_top(body, sh, SIT_TOP_U, sign * SIT_TOP_OUT[g == 'параллельный'], bend=SIT_TOP_BEND)
            hand = ease_path(low, top, phase)
            pole = row_pole(body, sign, ELBOWS[g])
            if g == 'параллельный':
                rod = across_forearm(forearm_of(body, sign, hand, pole))
            s.dumbbell(hand, rod, bias=sign * 0.2)
            arms[side] = fist(hand, rod, back, pole)
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.4, 'legs': feet, 'arms': arms})
    if lying:
        # an adjustable bench turned round: the back pad at 60 deg from its hinge over the seat, the seat behind
        hinge_u = (HINGE_Y - pelvis[1] + (SUP_PAD) * math.sin(math.radians(lean))) / math.cos(math.radians(lean))
        a, b = sup_pad(s, body, hinge_u, SUP_TOP)
        hinge = body.at(hinge_u, SUP_PAD)
        reverse_bench(s, hinge, a, b)
    else:
        # issue 195 (owner, 33-1 / 37-1-x: «ноги не должны проходить сквозь скамейку»): the adjustable bench turned round
        # had its seat's front edge (the hinge) 0.12 in front of the hip joints, 0.1 m deep in the thighs that slope down
        # from the high seat, and the narrow neck of the back pad between the thighs 4 cm in them. Now a chest-supported
        # row bench: a short seat that ends under the hip joints, the chest pad on its own strut, nothing between the legs
        a, b = sup_pad(s, body, SIT_PAD_START, SUP_TOP + 0.04, half=SIT_PAD_HALF)
        sit_bench(s, pelvis[0] + SIT_SEAT_FRONT, a, b, column=load != 'bar')


HINGE_Y = 0.48
SEAT_TOP = 0.5
# seated: seat top, feet (x, half width), how far the bar hangs in front of the knees, extra width of the dumbbells
# (overhand / parallel), where the chest pad starts up the spine and its half width
SIT_SEAT, SIT_FEET, SIT_HALF = 0.70, 0.2, 0.17
SIT_CLEAR = 0.07
SIT_OUT = {False: 0.19, True: 0.07}  # overhand: the inner head clear of the spread thighs (0.12 left it 4 cm in)
SIT_PAD_FROM, SIT_PAD_HALF, SIT_PAD_LOW = 0.12, 0.13, -0.02
# seated dumbbells' top up the spine line and how far out: overhand elbows wide, parallel along the ribs
SIT_TOP_U = 0.12
SIT_TOP_OUT = {False: 0.34, True: 0.25}
SIT_BRACE = 0.3                 # where the bench's strut meets the back pad (the bar comes up to the pad higher)
# issue 195: the seat's front edge this far in front of the hip joints (the thighs leave it there), where the chest pad
# starts up the spine line (its low end clear over the thighs)
SIT_SEAT_FRONT, SIT_PAD_START = -0.04, 0.18
SIT_SEAT_UP = 0.028             # the short seat this much over SIT_SEAT: REST thighs on it ~0 (1.6 cm over it at SIT_SEAT)
# Issue 220 (owner, 33-1 / 37-1-x: «скамейка должна быть ниже, а текстуры таза атлета не должны находиться внутри
# текстур скамейки»): the seat top was at 0.73 (a bar stool: the legs all but straight) and its front edge, 4 cm behind
# the hip joints, ran into the legs of the shorts, which hang round the thighs 2-3 cm below the skin (the flesh gives
# way to a seat, but not within 4 cm of its edge). Now the hips 15 cm lower, the seat top 11 cm (lower still, the
# thighs rise toward the bar: 0.50 left it 6 mm off them at the top); the feet drawn back under the hips, the knees bent
# about square. The thighs still slope ~40 deg off the seat, so the seat ends 5 cm further back and higher: its front
# corner meets the round of the shorts (front -0.07 / -0.05 with the top 1 / 3 cm lower: the corner in them again).
# The knees closer (pole out 0.22, feet 0.17 apart: the overhand dumbbell's inner head 3 cm in the thigh at the top).
# Review: that seat still read high (a crouch on a stool, the feet drawn back under, the thighs 40 deg down). Now an
# ordinary seat: the hips at shin height, the seat top at the knees, the feet forward under them (thighs ~10 deg), the
# knees well apart, the seat's front edge back under the hips. The thighs then rise into the pull: the bar's top 5 cm
# further up the trunk and its low point held over the floor; the dumbbells' top higher by the ribs with the elbows
# bent a little more (seat 0.46 / 0.48, knees 0.8 out, or the old top: a dumbbell 1-5 cm in the thigh at the top;
# bend 75: the overhand forearm's turn jumped 15 deg on the way down).
SIT_SEAT, SIT_FEET, SIT_HALF = 0.44, 0.25, 0.32
SIT_SEAT_FRONT = -0.02
SIT_SEAT_UP = 0.03
SIT_KNEES = 1.4                 # how far out the knees look
SIT_BAR_LOW = 0.20              # the seated bar's lowest height (its plates' radius 0.17 and a little)
SIT_BAR_U = 0.05                # the seated bar's top this much further up the spine line than SUP_BAR_U
SIT_TOP_U, SIT_TOP_BEND = 0.28, 82.0


SIT_COLUMN_AT = 0.95            # column=True: the front column meets the chest pad's back this far up it
SIT_COLUMN_LEAN = 0.40          # and stands on the front foot this far ahead (upright or 0.26: the parallel dumbbell crossed it)


def sit_bench(s, front, a, b, column=False):
    """Chest-supported row bench (issue 195): a short level seat at SIT_SEAT ending at x `front`, on a post; the chest pad
    (drawn by the caller, a..b) on a strut from its back down to the floor beam between the feet; floor beam and feet as
    reverse_bench. `column` (row 37, third pass: the strut stood free between the knee and the dumbbell, the seat looked
    carried by one post at its far end): the pad stands on a column slanting to the front foot, in front of the knees
    and the dumbbells' way, and the seat on two posts, one under each end."""
    top = SIT_SEAT + SIT_SEAT_UP
    s.pad((front, top - PAD, 0.0), (front - 0.36, top - PAD + 0.03, 0.0), 0.15, PAD)
    frame = s.fresh()
    up = norm(sub(b, a))
    across = (up[1], -up[0], 0.0)                                                                       # into the back of the pad
    if column:
        brace = add(add(a, mul(sub(b, a), SIT_COLUMN_AT)), mul(across, PAD + 0.02))
        foot_front, foot_back = brace[0] + SIT_COLUMN_LEAN, front - 0.36 * 0.9
        s.beam((foot_back, 0.03, 0.0), (foot_front, 0.03, 0.0), 0.06, depth=0.05, mat='frame', obj=frame)
        for x in (foot_back, foot_front):
            s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=frame)
        for x in (front - 0.05, front - 0.31):
            s.beam((x, top - 0.09, 0.0), (x, 0.03, 0.0), 0.05, mat='frame', obj=frame)                # posts under the seat
        s.beam(brace, (foot_front, 0.03, 0.0), 0.06, mat='frame', obj=frame)                          # column under the pad
        return
    brace = add(add(a, mul(sub(b, a), SIT_BRACE)), mul(across, 0.09 + PAD))
    foot = (brace[0] - 0.12, 0.03, 0.0)
    foot_front, foot_back = max(foot[0] + 0.12, front + 0.62), front - 0.36 * 0.9     # the front foot past the toes
    s.beam((foot_back, 0.03, 0.0), (foot_front, 0.03, 0.0), 0.06, depth=0.05, mat='frame', obj=frame)
    for x in (foot_back, foot_front):
        s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=frame)
    s.beam((front - 0.18, top - 0.09, 0.0), (front - 0.18, 0.03, 0.0), 0.06, mat='frame', obj=frame)   # post under the seat
    s.beam(brace, foot, 0.05, mat='frame', obj=frame)                                                 # strut under the pad


def reverse_bench(s, hinge, a, b, brace=0.55):
    """An adjustable bench turned round: the back pad (drawn by the caller, a..b) rises toward +x from the hinge, the
    seat goes back toward -x from it; the frame of chest_kit.incline_bench; the strut meets the pad `brace` of its way up."""
    hx, hy = hinge[0], hinge[1]
    s.pad((hx, hy - PAD, 0.0), (hx - 0.36, hy - PAD + 0.03, 0.0), 0.15, PAD)
    frame = s.fresh()
    up = norm(sub(b, a))
    foot_front, foot_back = hx + max(0.45, length(sub(b, a)) * up[0] * 0.8), hx - 0.36 * 0.9
    s.beam((foot_back, 0.03, 0.0), (foot_front, 0.03, 0.0), 0.06, depth=0.05, mat='frame', obj=frame)
    for x in (foot_back, foot_front):
        s.beam((x, 0.03, -0.22), (x, 0.03, 0.22), 0.06, depth=0.05, mat='frame', obj=frame)
    s.beam((hx - 0.05, hy - 0.09, 0.0), (hx - 0.05, 0.03, 0.0), 0.06, mat='frame', obj=frame)        # post under the seat
    across = (up[1], -up[0], 0.0)                                                                       # into the back of the pad
    brace = add(add(a, mul(sub(b, a), brace)), mul(across, 0.09 + PAD))
    s.beam(brace, (brace[0] - 0.12, 0.03, 0.0), 0.05, mat='frame', obj=frame)                        # strut under the back


# ---------------------------------------------------------------------------------------------- lever on a floor pivot (34, 38, 40)
def on_lever(pivot, radius, angle):
    return (pivot[0] + radius * math.cos(angle), pivot[1] + radius * math.sin(angle))


def lever_angles(pivot, top, shoulder, reach):
    """The bar turns about `pivot` (x, y); the point that comes to `top` (x, y) is `radius` out. Bottom: the angle at
    which that point is `reach` from the shoulder (x, y), below the top."""
    radius = math.hypot(top[0] - pivot[0], top[1] - pivot[1])
    a_top = math.atan2(top[1] - pivot[1], top[0] - pivot[0])
    lo, hi = a_top - 0.9, a_top
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        p = on_lever(pivot, radius, mid)
        if math.hypot(p[0] - shoulder[0], p[1] - shoulder[1]) > reach:
            lo = mid
        else:
            hi = mid
    return radius, 0.5 * (lo + hi), a_top


LM_LEAN, LM_HIPS, LM_HALF = 52.0, (-0.22, 0.87), 0.2
LM_PIVOT = (-1.25, 0.07)        # owner, 34: the bar a little shorter (-1.55), the athlete nearer the middle of the frame
LM_PLATE = 0.15
LM_TOP_U = 0.22                 # the handle arrives at the upper belly, under the lower ribs
LM_PLATE_PAST = 0.12            # the plates' middle past the grips: close to the handle, as on the gym bar (0.27 put them in the face)
LM_TWO_PAST = 0.2               # two arms (34-0): the plates a little further up the bar, the fists on the V-handle show under them


def landmine(s, t, o, tbar=False):
    """Landmine (34) / T-bar on its platform (38): the far end of the bar in a floor pivot behind, the loaded end in front;
    astride the bar, the handle pulled to the lower chest; the bar swings on its arc about the pivot."""
    phase = rep(t)
    one = o.get('Количество рук') == 'одна' and not tbar
    base = TBAR_STEP if tbar else 0.0
    half = 0.12 if one else LM_HALF
    if one:
        # one arm (owner, 34-1): standing PARALLEL to the bar, beside it, facing along it toward the loaded end; the
        # left foot (opposite the working arm) a little forward
        feet = {'l': {**planted(0.1, 0.14, -1.0, 10.0), 'pole': (1.0, 0.25, -0.1)},
                'r': {**planted(-0.08, 0.11, 1.0, 10.0), 'pole': (1.0, 0.2, 0.05)}}
    else:
        feet = {side: planted(0.0, half, sign, 10.0, 0.0, base) for side, sign in SIDES}
    pelvis = within_reach((LM_HIPS[0], LM_HIPS[1] + base, 0.0), [(feet[s_], sg) for s_, sg in SIDES])
    body = Body(pelvis, LM_LEAN)
    grip = o.get('Хват', 'параллельный')
    lane = 0.32 if one else 0.0                                 # z of the bar
    pivot = (LM_PIVOT[0], LM_PIVOT[1] + 0.0)
    sh = model_shoulder(body, 1.0)
    if one:
        top = natural_top(body, sh, 0.12, lane)          # «к поясу», the elbow just past the back
        drop = 0.0
    else:
        # the handle sits ON the bar, its grips over it (owner, 38 / 34-0: «ручку Т-грифа над грифом, а не под»;
        # landmine / T-bar row handles slide over the sleeve and the plates hold them): the bar runs `HANDLE_RISE`
        # under the fists; the fists keep the path of round 188 (CHOICE 0 for 38-1 / 34-0; brought up to the belly itself the
        # elbows folded 120 and the overhand loop turned the elbows -40)
        drop = -HANDLE_RISE
        chest = body.at(LM_TOP_U, BELLY_SKIN + BAR + 0.01)        # lower ribs / upper belly
        top = (chest[0], chest[1] - FIST_DROP)
    spread = 0.0 if one else (TBAR_WIDE if grip == 'прямой' else (TBAR_NEUTRAL if tbar else 0.06))
    reach = hang_reach(body, (0.0, -1.0, 0.0), 0.985 - 0.05 * (tbar and grip == "прямой"))
    reach = math.sqrt(max(0.01, reach ** 2 - (spread + lane - 0.189) ** 2 if one else reach ** 2 - (spread - 0.189) ** 2))
    radius, a_low, a_top = lever_angles(pivot, top, sh, reach)
    angle = lerp(a_low, a_top, phase)
    hx, hy = on_lever(pivot, radius, angle)
    # the bar: through the pivot, `drop` over the hands
    bar_r = math.sqrt(max(0.0, radius ** 2 - drop ** 2))
    bar_a = angle + math.atan2(drop, bar_r)
    along = (math.cos(bar_a), math.sin(bar_a), 0.0)
    normal = (-along[1], along[0], 0.0)
    grip_pt = (hx, hy, lane)
    over = add(grip_pt, mul(normal, drop))
    past = LM_TWO_PAST if not (one or tbar) else LM_PLATE_PAST
    end = add((pivot[0], pivot[1], lane), mul(along, bar_r + past + 0.25))
    plate_at = add((pivot[0], pivot[1], lane), mul(along, bar_r + past))
    s.tube((pivot[0], pivot[1], lane), end, 0.014, 'steel')
    s.tube(add(plate_at, mul(along, -0.03)), end, 0.025, 'steel')
    for k in range(2):
        s.plate(add(plate_at, mul(along, 0.03 + 0.05 * k)), along, LM_PLATE, 0.045)
    arms = {}
    if tbar:
        tbar_handle(s, over, along, normal, grip)
        tbar_frame(s, pivot, base, half)
    else:
        landmine_base(s, pivot, lane)
        if not one:
            v_handle(s, over, along, normal)
    for side, sign in SIDES:
        if one and sign < 0:
            arms[side] = idle_on_thigh(body, feet[side], sign)
            continue
        hand = (hx, hy, lane + sign * spread)
        if one:
            arms[side] = fist(hand, along, (0.0, 0.0, 1.0), row_pole(body, sign, (0.4, 1.0, 0.25)))
        elif tbar and grip == 'прямой':
            # overhand: the back of the hand up along the trunk the whole rep (owner, 38: the grip must not change; the
            # lever's normal tipped back as the bar rose and turned the fist toward an underhand grip)
            arms[side] = fist(hand, (0.0, 0.0, 1.0), body.spine, row_pole(body, sign, TBAR_OVER_POLE))
        else:
            arms[side] = fist(hand, along, (0.0, 0.0, sign), row_pole(body, sign, ELBOWS['параллельный']))
    s.figure({'pelvis': pelvis, 'lean': LM_LEAN, 'head': 0.85, 'legs': feet, 'arms': arms})


TBAR_STEP = 0.1                 # the foot platforms of the T-bar
TBAR_OVER_POLE = (0.48, 1.0, 0.8)  # T-bar overhand, handle on the bar: 0.25 (ELBOWS) gave CHOICE -40 at the top, 0.6 gave +20
HANDLE_RISE = 0.085             # the grips' middle over the bar's axis (the handle on top of the bar)
FIST_DROP = 0.09                # the fists' top under the point of the belly (round 188's handle drop)


def handle_sleeve(s, obj, on_bar, along):
    """The tube of a row handle slid over the bar's sleeve at `on_bar` (the plates in front of it hold it there)."""
    s.tube(add(on_bar, mul(along, -0.09)), add(on_bar, mul(along, 0.09)), 0.026, 'prop', obj=obj)


def v_handle(s, on_bar, along, normal):
    """A close-grip handle on top of the bar at `on_bar`: two grips side by side along the bar, HANDLE_RISE over it, each
    on two short risers from the sleeve."""
    obj = s.fresh()
    handle_sleeve(s, obj, on_bar, along)
    up = add(on_bar, mul(normal, HANDLE_RISE))
    for sign in (1.0, -1.0):
        g = add(up, (0.0, 0.0, sign * 0.06))
        s.tube(add(g, mul(along, -0.065)), add(g, mul(along, 0.065)), 0.015, 'knurl', obj=obj)
        for e in (-0.075, 0.075):
            s.tube(add(g, mul(along, e)), add(on_bar, mul(along, e)), 0.008, 'prop', obj=obj)


TBAR_WIDE = 0.24                # overhand: the hands on the wide bar across, its ends just past them
TBAR_NEUTRAL = 0.11             # parallel: two grips along the bar, palms facing each other


def tbar_handle(s, over, along, normal, grip, wide=None):
    """The T-bar's handle on top of the end of the bar (`over`: on the bar's axis), on a short post from its sleeve:
    overhand, a wide bar across with knurled ends; parallel, two grips along the bar either side of the post, joined at
    both ends by cross pieces; each fist closes round the middle of its own grip."""
    obj = s.fresh()
    handle_sleeve(s, obj, over, along)
    low = add(over, mul(normal, HANDLE_RISE))
    s.tube(over, low, 0.02, 'prop', obj=obj)
    neutral = TBAR_NEUTRAL if wide is None else wide
    if grip == 'прямой':
        s.tube(add(low, (0.0, 0.0, -0.16)), add(low, (0.0, 0.0, 0.16)), 0.016, 'prop', obj=obj)
        for sign in (1.0, -1.0):
            s.tube(add(low, (0.0, 0.0, sign * 0.16)), add(low, (0.0, 0.0, sign * (TBAR_WIDE + 0.07))), 0.015, 'knurl', obj=obj)
            s.tube(add(low, (0.0, 0.0, sign * (TBAR_WIDE + 0.07))), add(low, (0.0, 0.0, sign * (TBAR_WIDE + 0.085))), 0.022, 'prop', obj=obj)
        return
    for e in (-0.085, 0.085):                                                                       # the cross pieces
        c = add(low, mul(along, e))
        s.tube(add(c, (0.0, 0.0, -neutral)), add(c, (0.0, 0.0, neutral)), 0.012, 'prop', obj=obj)
    for sign in (1.0, -1.0):
        g = add(low, (0.0, 0.0, sign * neutral))
        s.tube(add(g, mul(along, -0.085)), add(g, mul(along, 0.085)), 0.015, 'knurl', obj=obj)      # the parallel grips


def landmine_base(s, pivot, lane):
    """The landmine: a base plate on the floor, a short post with the swivel sleeve the end of the bar sits in."""
    frame = s.fresh()
    x, y = pivot
    s.box((x - 0.2, 0.0, lane - 0.2), (x + 0.2, 0.015, lane + 0.2), 'frame')
    s.tube((x, 0.015, lane), (x, y, lane), 0.035, 'frame', obj=frame)
    s.tube((x - 0.04, y, lane), (x + 0.12, y + 0.012, lane), 0.03, 'prop', obj=frame)


def tbar_frame(s, pivot, step, half):
    """The T-bar platform: a beam on the floor from the pivot bracket forward, two angled foot plates either side."""
    frame = s.fresh()
    x, y = pivot
    s.beam((x - 0.1, 0.03, 0.0), (0.25, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((x, 0.03, -0.08), (x, y + 0.03, -0.08), 0.03, mat='frame', obj=frame)
    s.beam((x, 0.03, 0.08), (x, y + 0.03, 0.08), 0.03, mat='frame', obj=frame)
    s.tube((x, y, -0.09), (x, y, 0.09), 0.015, 'steel', obj=frame)
    for sign in (1.0, -1.0):
        s.box((-0.22, 0.0, sign * (half - 0.13)), (0.25, step, sign * (half + 0.13)), 'frame')
        s.beam((-0.2, 0.03, 0.0), (-0.2, 0.03, sign * (half + 0.1)), 0.06, depth=0.05, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- T-bar row with a chest pad (40)
# Owner, 40: «это должен быть Т-гриф»: the lying T-bar row machine (Titan chest-supported T-bar row: 2.1 m long, 1.27 m
# high, inclined chest pad, diamond foot plate; Body-Solid STBR500; Hammer Strength plate-loaded T-bar row: the plates on
# a horn at the lever's free end): a straight bar pivots in a bracket low at the REAR, under the foot plates, and runs
# forward between the feet, under the chest pad, to the T-handle under the shoulders; the plates sit on the sleeve at its
# front end just past the handle (as on the free T-bar, row 38). The handle's two parallel grips stand on risers over the
# bar, wide, so that the fists come up beside the pad while the bar stays under it. The pad on a forked post between the
# knees, two raised foot plates either side of the bar. Pulling swings the bar up about the rear pivot: the handle and the
# plates rise, a little back toward the athlete.
TM_LEAN = 52.0                  # the pad 38 deg over level
TM_STEP = 0.22                  # the top of the foot plates
TM_FEET, TM_HIPS, TM_HALF = -0.22, -0.2, 0.17
TM_PIVOT = (-0.75, 0.1)         # the bar's pivot under the rear of the foot plates
TM_SPREAD = 0.27                # the grips 0.54 apart: the fists pass outside the pad (half width 0.13)
TM_RISE = 0.17                  # the grips over the bar on risers
TM_PAD = 0.15                   # the face of the chest pad off the spine line
TM_PAD_SPAN = (0.08, 0.38)      # the pad up the spine line: from the belly to the upper chest
TM_TOP_U = 0.3                  # the fists at the top: beside the pad at the lower chest
TM_PLATE, TM_PAST = 0.13, 0.28  # plate radius; the plates' middle past the handle along the bar
TM_POLE = (0.45, 1.0, 0.1)      # the elbows back along the sides past the pad
TM_POST_X = 0.02                # the pad's post, between the knees


def tm_handle_at(pivot, radius, angle):
    """The bar's end (the handle's middle) and its direction at `angle` about the pivot; the grips TM_RISE over it."""
    along = (math.cos(angle), math.sin(angle), 0.0)
    end = (pivot[0] + radius * along[0], pivot[1] + radius * along[1], 0.0)
    return end, along, (-along[1], along[0], 0.0)


def tbar_machine(s, t, o):
    """Lying T-bar row: chest on the inclined pad, feet on the raised foot plates, the parallel grips of the T-handle
    pulled from straight arms up beside the pad; the bar swings about its rear floor pivot."""
    phase = rep(t)
    feet = {side: {**planted(TM_FEET, TM_HALF, sign, 8.0, 0.0, TM_STEP), 'pole': (1.0, 0.3, sign * 0.1)} for side, sign in SIDES}
    pelvis = within_reach((TM_HIPS, TM_STEP + 0.86, 0.0), [(feet[s_], sg) for s_, sg in SIDES])
    body = Body(pelvis, TM_LEAN)
    sh = model_shoulder(body, 1.0)
    px, py = TM_PIVOT
    grip_top = body.at(TM_TOP_U, TM_PAD + 2 * PAD + 0.05)
    end = grip_top
    for _ in range(8):                                  # the bar's end TM_RISE under the grips, square to the bar
        along = norm((end[0] - px, end[1] - py, 0.0))
        end = add(grip_top, mul((along[1], -along[0], 0.0), TM_RISE))
    radius = math.hypot(end[0] - px, end[1] - py)
    a_top = math.atan2(end[1] - py, end[0] - px)
    reach = hang_reach(body, (0.0, -1.0, 0.0), 0.985)
    lo, hi = a_top - 1.2, a_top
    for _ in range(50):                                 # the bottom: the arms hang straight to the grips
        mid = 0.5 * (lo + hi)
        e, _, n = tm_handle_at(TM_PIVOT, radius, mid)
        g = add(add(e, mul(n, TM_RISE)), (0.0, 0.0, TM_SPREAD))
        if length(sub(g, sh)) > reach:
            lo = mid
        else:
            hi = mid
    a_low = 0.5 * (lo + hi)
    end, along, normal = tm_handle_at(TM_PIVOT, radius, lerp(a_low, a_top, phase))
    root = (px, py, 0.0)
    plate_at = add(end, mul(along, TM_PAST))
    tip = add(plate_at, mul(along, 0.22))
    bar = s.fresh()
    s.tube(root, tip, 0.018, 'steel', obj=bar)
    s.tube(add(plate_at, mul(along, -0.03)), tip, 0.025, 'steel', obj=bar)                           # the sleeve
    s.tube(add(plate_at, mul(along, -0.045)), add(plate_at, mul(along, -0.03)), 0.04, 'steel', obj=bar)   # its collar
    for k in range(2):
        s.plate(add(plate_at, mul(along, 0.025 + 0.045 * k)), along, TM_PLATE, 0.04)
    grip = add(end, mul(normal, TM_RISE))
    handle = s.fresh()
    s.tube(add(end, (0.0, 0.0, -TM_SPREAD)), add(end, (0.0, 0.0, TM_SPREAD)), 0.017, 'prop', obj=handle)   # the crossbar
    s.tube(add(end, mul(along, -0.04)), add(end, mul(along, 0.04)), 0.03, 'prop', obj=handle)               # its clamp
    arms = {}
    for side, sign in SIDES:
        foot = add(end, (0.0, 0.0, sign * TM_SPREAD))
        g = add(grip, (0.0, 0.0, sign * TM_SPREAD))
        s.tube(foot, add(g, mul(along, 0.08)), 0.014, 'prop', obj=handle)                                # the riser
        s.tube(add(g, mul(along, -0.07)), add(g, mul(along, 0.09)), 0.015, 'knurl', obj=handle)          # the grip
        arms[side] = fist(g, along, (0.0, 0.0, sign), row_pole(body, sign, TM_POLE))
    s.figure({'pelvis': pelvis, 'lean': TM_LEAN, 'head': 0.5, 'legs': feet, 'arms': arms})
    tm_frame(s, body, radius, a_low)


def tm_frame(s, body, radius, a_low):
    """The frame: a floor beam from the pivot bracket forward, the pivot bracket (cheeks either side of the bar, the axle),
    the raised foot plates either side of the bar, the chest pad on a post that forks round the bar between the knees,
    the catch the bar rests on at the bottom."""
    frame = s.fresh()
    px, py = TM_PIVOT
    s.beam((px - 0.12, 0.03, 0.0), (TM_POST_X + 0.25, 0.03, 0.0), 0.09, depth=0.05, mat='frame', obj=frame)
    for x in (px - 0.08, TM_POST_X + 0.2):
        s.beam((x, 0.03, -0.32), (x, 0.03, 0.32), 0.08, depth=0.05, mat='frame', obj=frame)
    for z in (-0.045, 0.045):                                                                         # pivot cheeks
        s.beam((px, 0.03, z), (px, py + 0.05, z), 0.1, depth=0.012, up=(0.0, 0.0, 1.0), mat='frame', obj=frame)
    s.tube((px, py, -0.07), (px, py, 0.07), 0.022, 'steel', obj=frame)                              # the axle
    for sign in (1.0, -1.0):                                                                          # foot plates
        s.box((TM_FEET - 0.2, TM_STEP - 0.03, sign * 0.06), (TM_FEET + 0.2, TM_STEP, sign * 0.33), 'frame')
        for x in (TM_FEET - 0.17, TM_FEET + 0.17):
            s.beam((x, 0.03, sign * 0.25), (x, TM_STEP - 0.03, sign * 0.25), 0.05, mat='frame', obj=frame)
            s.beam((x, 0.03, sign * 0.25), (x, 0.03, sign * 0.05), 0.05, depth=0.04, mat='frame', obj=frame)
    a = body.at(TM_PAD_SPAN[0], TM_PAD + PAD)
    b = body.at(TM_PAD_SPAN[1], TM_PAD + PAD)
    s.pad(a, b, 0.13, PAD)
    up = norm(sub(b, a))
    across = (up[1], -up[0], 0.0)                                   # from the face of the pad into its back
    s.beam(add(a, mul(across, PAD + 0.008)), add(b, mul(across, PAD + 0.008)), 0.08, depth=0.012, up=across,
           mat='frame', obj=frame)                                                                   # plate under the pad
    low_end = tm_handle_at(TM_PIVOT, radius, a_low)[0]
    fork = py + (TM_POST_X - px) * (low_end[1] - py) / (low_end[0] - px) - 0.08                     # under the bar's lowest pass
    s.beam((TM_POST_X, 0.03, 0.0), (TM_POST_X, fork, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((TM_POST_X, fork, -0.075), (TM_POST_X, fork, 0.075), 0.04, mat='frame', obj=frame)
    hold = add(lerp3(a, b, 0.15), mul(across, PAD + 0.02))
    for z in (-0.075, 0.075):
        s.beam((TM_POST_X, fork, z), (TM_POST_X, hold[1], z), 0.035, mat='frame', obj=frame)
        s.beam((TM_POST_X, hold[1], z), (hold[0], hold[1], z), 0.035, mat='frame', obj=frame)
    cx = px + 0.4
    cy = py + 0.4 * (low_end[1] - py) / (low_end[0] - px) - 0.035
    s.beam((cx, 0.03, 0.0), (cx, cy - 0.02, 0.0), 0.05, mat='frame', obj=frame)                     # the catch
    s.beam((cx, cy - 0.02, -0.05), (cx, cy - 0.02, 0.05), 0.04, mat='pad', obj=frame)


# ---------------------------------------------------------------------------------------------- one arm at a flat bench (42, 43)
OA_LEAN = 80.0
BENCH_Z = -0.14                 # the bench under the left knee and the left hand
# the dumbbell beside the bench, its near edge 0.25 off the bench (z 0.22 / bench -0.14 drew it on the bench top, seen from
# above); the kettlebell hangs in front of the bench's face and keeps its place
OA_OUT, OA_BENCH = {'db': 0.27, 'kb': 0.28}, {'db': -0.18, 'kb': -0.2}
KNEE_OVER = 0.06
OA_TOP = {'db': (0.12, 84.0), 'kb': (0.08, 95.0)}   # 42: up to the waist (0.08 / 95 stopped at the hip)
PALM_Y = 0.022


def one_arm(s, t, o, load='db'):
    """The classic one-arm row: the left knee and the left hand on a flat bench, the right foot on the floor out to the
    side, the back about level; the weight hangs under the shoulder and is pulled to the hip, the elbow up past the back."""
    phase = rep(t)
    kx = -0.05
    knee = (kx, 0.44 + KNEE_OVER, -0.11)
    pelvis = (kx + 0.02, knee[1] + THIGH - 0.006, 0.0)
    feet = {'l': {'knee': knee, 'ankle': (kx - SHIN, knee[1] - 0.012, -0.11), 'toe': (-1.0, 0.0, 0.0), 'sole': (0.0, -1.0, 0.0)},
            'r': {**planted(kx - 0.1, 0.36, 1.0, 12.0), 'pole': (1.0, 0.2, 0.4)}}
    pelvis = within_reach(pelvis, [(feet['r'], 1.0)])
    body = Body(pelvis, OA_LEAN)
    lsh = model_shoulder(body, -1.0)
    palm = (lsh[0] + 0.22, 0.44 + PALM_Y, -0.2)
    sh = model_shoulder(body, 1.0)
    out = OA_OUT[load]
    low = hang_at(body, sh, sh[0] + 0.02, out, 0.99)
    u, bend = OA_TOP[load]
    top = natural_top(body, sh, u, 0.27, bend=bend)   # to the waist, the elbow just past the back (owner, 36: not so far back)
    hand = ease_path(low, top, phase)
    rod = (1.0, 0.0, 0.0)
    if load == 'kb':
        kettlebell_along(s, hand, rod)
    else:
        s.dumbbell(hand, rod, bias=0.2)
    arms = {'r': fist(hand, rod, (0.0, 0.0, 1.0), row_pole(body, 1.0, (0.4, 1.0, 0.15))),
            'l': flat_palm(palm, (1.0, 0.0, 0.05), (-0.6, 0.3, -1.0))}
    s.figure({'pelvis': pelvis, 'lean': OA_LEAN, 'head': 0.9, 'legs': feet, 'arms': arms})
    side_bench(s, knee[0] - 0.55, palm[0] + 0.25, OA_BENCH[load])


def side_bench(s, x0, x1, z, top=0.44, half=0.15):
    """chest_kit.flat_bench off the middle line."""
    s.pad((x0, top - PAD, z), (x1, top - PAD, z), half, PAD)
    frame = s.fresh()
    s.beam((x0 + 0.08, top - 0.09, z), (x1 - 0.08, top - 0.09, z), 0.06, depth=0.06, mat='frame', obj=frame)
    for x in (x0 + 0.1, x1 - 0.1):
        s.beam((x, top - 0.11, z), (x, 0.03, z), 0.05, mat='frame', obj=frame)
        s.beam((x, 0.03, z - 0.22), (x, 0.03, z + 0.22), 0.06, depth=0.05, mat='frame', obj=frame)


def kettlebell_along(s, handle, axis):
    """render3d's kettlebell with its handle along `axis` (level) instead of across: held in a parallel grip."""
    from render3d import Chain
    side = norm(axis)
    up = (0.0, 1.0, 0.0)
    along = lambda point, far, k=0.0: add(add(point, mul(up, far)), mul(side, k))
    body = along(handle, -0.15)
    obj = s.fresh()
    s.ball(body, 0.092, 'plate', obj)
    s.shapes.append(Chain([(add(handle, mul(side, 0.045)), 0.016), (add(handle, mul(side, -0.045)), 0.016)], 'plate', obj))
    for sign in (1.0, -1.0):
        s.shapes.append(Chain([(add(handle, mul(side, sign * 0.045)), 0.016), (along(handle, -0.045, sign * 0.05), 0.018),
                               (along(body, 0.07, sign * 0.04), 0.028)], 'plate', obj))
    s.tube(along(body, -0.085), along(body, -0.07), 0.05, 'plate', obj=obj)
    return obj


# ---------------------------------------------------------------------------------------------- views
BENT_VIEW = (-50.0, 22.0)
# rows with an overhand / underhand pair: front three-quarter, so that the palms read at phone size (from behind they
# hid behind the forearms: weak spot named at delivery); the trunk's lean and the bar's path still show
GRIP_VIEW = (50.0, 22.0)


def SUP_VIEW(o, bar=False):
    """Chest on a 60 deg bench: lying, from behind; seated, three-quarter from behind on the working side: the long back
    pad at 60 deg shows past the trunk and the elbows travel back past the red back (from the front, 30, the rig read as a
    preacher bench and the back was hidden). The barbell from more behind: at -20 its near plate covered the hands."""
    if o.get('Положение тела', 'лёжа').startswith('лёжа'):
        return (-25.0, 10.0)
    return (-35.0, 20.0) if bar else (-20.0, 12.0)     # seated bar: at -45 the pad edge-on, at -25 the plate hid the hands


CLIPS = {
    32: (bent_row, {'load': 'bar'}, BENT_VIEW),        # from behind: the red back; the grips differ by the pose
    33: (supported, {'load': 'bar'}, lambda o: SUP_VIEW(o, bar=True)),
    34: (landmine, {}, lambda o: (-45.0, 15.0) if o.get('Количество рук') == 'одна' else (-28.0, 15.0)),   # one arm: lean, diagonal bar, fist, plate and back read; two arms: the fists show under the plate
    35: (pendlay, {}, BENT_VIEW),
    36: (bent_row, {'load': 'db'}, (-45.0, 18.0)),       # from behind: the red back; the grips differ by the pose
    37: (supported, {'load': 'db'}, SUP_VIEW),
    38: (landmine, {'tbar': True}, (-30.0, 15.0)),
    39: (bent_row, {'load': 'cable'}, (-62.0, 12.0, 1.9)),   # from behind past the near tower, the tops cropped: the figure ~65 % of the frame
    40: (tbar_machine, {}, (-5.0, 12.0)),     # near side-on: the chest pad and the T-bar read at once, the bar behind the near shin
    41: (smith_row, {}, (-58.0, 20.0, 1.4)),   # from behind between the uprights (none across the trunk or arms), the cage cropped
    # issue 195 (owner, 42 / 43: «сделать ракурс ещё сильнее сбоку»): -65 -> -15, almost side-on from the working arm's
    # side (stills -30 / -15 / 0, w-195-C/t-view.jpg): the arm, the weight's path and the flat back read, the bench is behind
    # the arm, the hand on the bench still shows; the red back still shows a little (at 0 it is edge-on)
    42: (one_arm, {}, (-15.0, 14.0)),
    43: (one_arm, {'load': 'kb'}, (-15.0, 16.0)),
    44: (one_cable, {}, (-60.0, 10.0, 1.9)),       # the full crossover: from behind the machine is narrower, the figure larger
}

