"""Deadlifts, Romanian deadlifts, good mornings, the kettlebell swing and the clean."""
import math

from rig import (add, mul, norm, lerp, lerp3, rep, ease, way, part, within_reach, two_bone, Body, planted, swing,
                 LEG, THIGH, SHIN, HIP_HALF, SHOULDER_HALF, ARM, TRUNK, SIDES)
from kit import load_of, heel_rise, carry, grip, arms_of, shoulder_sled, bosu_top, rack as rack_hold, RACK_SPREAD

HANG_LOADS = {'bar': 'bar_hang', 'trap': 'trap', 'db': 'db', 'kb': 'kb_hang', 'band': 'band'}
BACK_LOADS = {'bar': 'bar_back', 'none': 'hips'}

# kind -> bottom (pelvis x, pelvis y, lean), stance (half width, toe-out), bar x at top and bottom.
KINDS = {
    'rdl':         ((-0.2, 0.87, 74.0), (0.12, 4.0), (0.14, 0.12)),
    'deadlift':    ((-0.37, 0.56, 67.0), (0.13, 8.0), (0.14, 0.1)),
    'sumo':        ((-0.16, 0.5, 40.0), (0.38, 40.0), (0.14, 0.08)),
    'goodmorning': ((-0.22, 0.87, 70.0), (0.14, 6.0), (0.14, 0.12)),
}
SMITH_BACK_X = 0.04


def leg_front(hip, knee, ankle, y):
    """World x of the front surface of the leg at height y."""
    if y >= knee[1]:
        a, b, ra, rb = hip, knee, 0.108, 0.07
    else:
        a, b, ra, rb = knee, ankle, 0.07, 0.045
    t = max(0.0, min(1.0, (a[1] - y) / max(1e-6, a[1] - b[1])))
    steep = abs(a[1] - b[1]) / max(1e-6, math.dist(a, b))
    return lerp(a[0], b[0], t) + lerp(ra, rb, t) / max(0.55, steep)


KNEELS = ('опирается на голень', 'опирается на колено')
KNEE_OVER_BENCH = 0.04         # the middle of a knee that rests on a bench, above its top


def free_leg(s, label, body, lean, knee=None):
    """The non-working leg of a single-leg hinge, by the sheet's option. `knee`: where the knee rests for a leg that lies on a bench."""
    hip = body.hip(-1.0)
    if label in ('на полу', None):
        return planted(body.pelvis[0] - 0.14, 0.1, -1.0, 0.0, 0.13)
    if label == 'отводится назад':
        # As the trunk leans the leg goes back in one line with it. While the trunk is still upright the leg cannot hang
        # straight down (the foot would be in the floor): there its knee is bent and the foot is held up behind.
        back = min(1.0, max(0.0, lean / 45.0))
        return swing(hip, -lean * 0.95 - 8.0 * (1.0 - back), lerp(58.0, 6.0, back), -1.0, point=25.0 * back)
    if label == 'опора на стену':
        # the wall is close behind: the free leg is bent square, its knee beside the standing knee and its sole flat on the wall
        s.box((-0.68, 0.0, -0.6), (-0.6, 1.5, 0.5), 'frame', bias=-0.8)          # a light wall: the dark shoe on it reads clearly
        return {'ankle': (-0.51, 0.47, -0.1), 'toe': (0.0, -1.0, 0.0), 'sole': (1.0, 0.0, 0.0), 'pole': (0.6, -1.0, 0.0)}
    # «опирается на голень» / «опирается на колено»: the shin lies on a bench beside the standing leg, the knee at its front
    # edge and the top of the foot on it. The knee and the shin keep their place for the whole loop; the thigh turns about the knee.
    top = knee[1] - KNEE_OVER_BENCH
    s.box((knee[0] - 0.72, 0.0, -0.37), (knee[0] + 0.03, top, -0.012))
    return {'knee': (knee[0], knee[1], -0.1), 'ankle': (knee[0] - SHIN, knee[1] - 0.012, -0.1), 'toe': (-1.0, 0.0, 0.0), 'sole': (0.0, -1.0, 0.0)}


def hinge(s, t, o, kind='rdl', load='bar_hang', loads=HANG_LOADS, one_leg=False, machine=None, surface=None):
    """machine: 'smith', 'lever' or 'hack' (shoulder pads on rails in front)."""
    (low_x, low_y, low_lean), (half, toe), (bar_top, bar_low) = KINDS[kind]
    if 'Отягощение' in o:
        load = loads[load_of(o, None)]
    if machine == 'smith':
        load = 'smith_back' if kind == 'goodmorning' else 'smith_hang'
    if machine == 'lever':
        load = 'lever'
    phase = rep(t)
    rise = heel_rise(o)
    if surface == 'bosu':
        half = min(half, 0.16)
    base = bosu_top(half) if surface == 'bosu' else 0.0
    if o.get('Положение стоп') == 'Стопы на возвышенности':
        base = 0.1
    if o.get('Опора') == 'возвышенность':
        base, low_y = 0.24, low_y - 0.1
    foot_x = 0.0
    if machine in ('smith', 'hack') and kind == 'goodmorning':
        low_lean, foot_x = 60.0, -0.12 if machine == 'hack' else -0.04      # the feet stand behind the bar or the pads, the hips go far back
    if machine == 'smith' and kind == 'deadlift':
        # On its rails the bar goes straight down, close to the legs all the way: the hips go back and stay high, the shins stay upright.
        low_x, low_y, low_lean = -0.36, 0.76, 68.0
    if one_leg:
        half = 0.1
    kneels = one_leg and o.get('Положение второй ноги') in KNEELS
    # where the feet stand under a bar or pads that have one line, the hips are not over the feet, and the legs of the model
    # do not reach the floor from the height of a straight leg: the hips are let down to where the feet stay on the floor
    careful = kneels or (machine in ('smith', 'hack') and kind == 'goodmorning')
    feet = {side: planted(foot_x, half, sign, toe, rise, base) for side, sign in SIDES}
    ankle = feet['r']['ankle']
    top_y = ankle[1] + math.sqrt((LEG * 0.992) ** 2 - (half - HIP_HALF) ** 2 - 0.02 ** 2)
    standing = [(feet['r'], 1.0)] if one_leg else [(feet[side], sign) for side, sign in SIDES]

    def stance_at(part):
        lean = lerp(3.0, low_lean, part ** 0.8 if kind == 'deadlift' else part)          # in a deadlift the trunk leans early
        pelvis = (lerp(-0.02, low_x, part), lerp(top_y, base + rise + low_y, part), 0.0)
        if load == 'smith_back':
            angle = math.radians(lean)
            pelvis = (SMITH_BACK_X - 0.47 * math.sin(angle) + 0.085 * math.cos(angle), pelvis[1], 0.0)
        if machine == 'hack':
            # the shoulders are under the cushions of a carriage on upright rails: they only go up and down
            pelvis = (0.02 - 0.455 * math.sin(math.radians(lean)), pelvis[1], 0.0)
        if careful:
            pelvis = within_reach(pelvis, standing)
        return pelvis, lean

    knee_rest = None
    if kneels:
        # The knee that rests on the bench is the middle of the arc the hip of that leg goes on: the thigh is as long at the
        # bottom as at the top. It is the point below the hips that is one thigh away from the hip at both ends of the movement.
        (ax, ay, _), (bx, by, _) = stance_at(0.0)[0], stance_at(1.0)[0]
        length = THIGH - 0.006
        chord = math.hypot(bx - ax, by - ay)
        drop = math.sqrt(max(0.0, length ** 2 - (chord / 2) ** 2))
        nx, ny = (by - ay) / max(chord, 1e-6), -(bx - ax) / max(chord, 1e-6)
        if ny > 0:
            nx, ny = -nx, -ny
        knee_rest = ((ax + bx) / 2 + nx * drop, (ay + by) / 2 + ny * drop)
        plain_stance = stance_at

        def stance_at(part):
            pelvis, lean = plain_stance(part)
            pelvis = (pelvis[0], knee_rest[1] + math.sqrt(max(0.0, length ** 2 - (pelvis[0] - knee_rest[0]) ** 2)), 0.0)
            return within_reach(pelvis, standing), lean                # and the standing foot stays on the floor

    def clear(part, reach=0.26):
        """World x at which a bar in straight arms passes in front of the thighs, the knees and the shins."""
        pelvis, lean = stance_at(part)
        trunk = Body(pelvis, lean)
        hip, shoulder = trunk.hip(1.0), trunk.shoulder(1.0)
        knee = two_bone(hip, ankle, THIGH, SHIN, add(feet['r']['toe'], (0.0, 0.25, 0.0)))
        x = lerp(bar_top, bar_low, part)
        for _ in range(4):
            y = shoulder[1] - math.sqrt(max(0.01, (ARM * 0.97) ** 2 - (x - shoulder[0]) ** 2 - (reach - SHOULDER_HALF) ** 2))
            x = max(x, leg_front(hip, knee, ankle, y) + 0.04)
        return x
    pelvis, lean = stance_at(phase)
    body = Body(pelvis, lean)
    if one_leg:
        feet['l'] = free_leg(s, o.get('Положение второй ноги'), body, lean, knee_rest)
    if machine == 'hack':
        arms = shoulder_sled(s, body, behind=False)
    elif load in ('bar_back', 'smith_back', 'hips'):
        arms = carry(s, body, load)
    else:
        x = lerp(bar_top, bar_low, phase)
        if load == 'bar_hang':
            x = clear(phase)                                    # the bar slides down the thighs and round the knees
        elif load == 'smith_hang':
            x = max(clear(k / 8) for k in range(9))              # on its rails the bar has one line: the one that clears the knees
        elif load == 'kb_hang' and kind != 'sumo':
            x = 0.2                                              # the bell hangs in front of the thighs and goes straight down past the knees
        elif load == 'trap':
            x = lerp(0.1, 0.07, phase)                           # the athlete stands inside the frame: its middle is over the feet
        arms = carry(s, body, load, x, 0.19 if kind == 'sumo' and load != 'kb_hang' else None, hands=o.get('Хват'))
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.55, 'legs': feet, 'arms': arms})
    if rise:
        s.box((-0.12, base, -half - 0.1), (0.04, base + rise, half + 0.1))
    if surface == 'bosu':
        s.bosu((0.04, 0.0, 0.0))
    elif base and o.get('Опора') == 'возвышенность':
        for sign in (1.0, -1.0):
            s.box((-0.16, 0.0, sign * (half - 0.14)), (0.28, base, sign * (half + 0.16)), bias=-0.5 + sign * 0.3)
    elif base:
        s.box((-0.2, 0.0, -half - 0.16), (0.32, base, half + 0.16))


def swing_kettlebell(s, t, o):
    one_hand = o.get('Количество рук') == 'одна'
    phase = rep(t, 10 / 28, 1 / 28, 10 / 28)              # 0: bell forward at chest height, 1: bell back between the legs
    feet = {side: planted(0.0, 0.24, sign, 16.0) for side, sign in SIDES}
    lean = lerp(2.0, 56.0, phase)
    pelvis = (lerp(-0.02, -0.22, phase), lerp(0.9, 0.8, phase), 0.0)
    body = Body(pelvis, lean)
    angle = math.radians(lerp(4.0, -118.0, phase))          # arm angle from horizontal-forward
    shoulder = body.shoulder(1.0)
    bell = (shoulder[0] + 0.53 * math.cos(angle), shoulder[1] + 0.53 * math.sin(angle), 0.0)
    arms = grip(bell, 0.045, lambda sign: (-0.3, -0.4, sign), (-math.sin(angle), math.cos(angle), 0.0))
    for side in arms:
        arms[side]['straight'] = True                       # the bell is swung on straight arms all the way, at the top too
    if one_hand:
        # the free arm hangs straight along the trunk, a little out from the hip
        along = TRUNK - 0.045 - ARM * 0.985
        arms['l'] = {'hand': body.at(along, 0.02, -(SHOULDER_HALF + 0.085)), 'pole': (-0.6, -0.2, -0.6)}
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.5, 'legs': feet, 'arms': arms})
    s.kettlebell(bell, bias=0.3 if phase < 0.5 else -0.05)


def hang_point(body, x, aside=0.07):
    """Where a bar hangs on straight arms at world x; `aside`: how far outside its shoulder every hand is."""
    shoulder = body.shoulder(1.0)
    drop = math.sqrt(max(0.01, (ARM * 0.97) ** 2 - (x - shoulder[0]) ** 2 - aside ** 2))
    return (x, shoulder[1] - drop, 0.0)


def curve(keys, t):
    """A smooth line through the keys (time, value) that never goes past them: it is level where the value turns back or
    waits, and runs through a key without a stop where the value goes on the same way."""
    xs, ys = [k[0] for k in keys], [k[1] for k in keys]
    if t <= xs[0]:
        return ys[0]
    if t >= xs[-1]:
        return ys[-1]
    count = len(xs)
    slope = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(count - 1)]
    at = [0.0] * count
    for i in range(1, count - 1):
        if slope[i - 1] * slope[i] > 0:
            before, after = xs[i] - xs[i - 1], xs[i + 1] - xs[i]
            first, second = 2.0 * after + before, after + 2.0 * before
            at[i] = (first + second) / (first / slope[i - 1] + second / slope[i])
    i = max(k for k in range(count - 1) if xs[k] <= t)
    wide = xs[i + 1] - xs[i]
    u = (t - xs[i]) / wide
    value = ((2 * u ** 3 - 3 * u ** 2 + 1) * ys[i] + (u ** 3 - 2 * u ** 2 + u) * wide * at[i]
             + (-2 * u ** 3 + 3 * u ** 2) * ys[i + 1] + (u ** 3 - u ** 2) * wide * at[i + 1])
    return round(value, 9)


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3.0 - 2.0 * u)


# The clean, frame by frame (the loop is CLEAN_FRAMES frames of 85 ms).
#  0- 2  the bar is on the floor
#  2- 8  the pull from the floor: the hips and the shoulders go up together, the back keeps its angle, the knees go back out
#        of the way of the bar
#  8-11  the trunk comes upright, the knees bend again and come forward under the bar, the bar slides up the thighs
# 11-13  the jump: the legs and the hips straighten in two frames, the heels leave the floor, the trunk goes a little back;
#        the arms are still straight
# 13-16  the bar flies up along the body; the elbows go up and out to the sides, the heels come down
# 16-23  the lifter drops under the bar, into a half squat: the knees bend, the elbows come down past the bar on the outside
#        and swing forward and up, the hands turn under the bar with them, and the bar lands on the shoulders
# 23-27  he stands up with the bar on the shoulders, 27-30 stands
# 30-36  the bar is let down along the body to the thighs, 36-43 and on to the floor, 43-48 it lies there
CLEAN_FRAMES = 48
CLEAN = {
    'x':    [(0, -0.33), (2, -0.33), (8, -0.30), (11, -0.09), (13, 0.0), (16, -0.01), (23, -0.12), (27, -0.02), (30, -0.02), (36, -0.03), (39, -0.30), (43, -0.33), (48, -0.33)],
    # how far the hips are below where straight legs have them
    'sag':  [(0, 0.36), (2, 0.36), (8, 0.09), (11, 0.075), (13, 0.0), (16, 0.02), (23, 0.19), (27, 0.0), (30, 0.0), (36, 0.006), (39, 0.09), (43, 0.36), (48, 0.36)],
    'lean': [(0, 56.0), (2, 56.0), (8, 52.0), (11, 15.0), (13, -7.0), (16, -3.0), (23, 9.0), (27, 2.0), (30, 2.0), (36, 4.0), (39, 52.0), (43, 56.0), (48, 56.0)],
    'heel': [(0, 0.0), (11, 0.0), (13, 0.065), (15, 0.02), (17, 0.0), (48, 0.0)],
    # the arms: 0 straight, the bar hangs in them; 1 the elbows up and out, the bar at the bottom of the chest; 2 the bar on the shoulders
    'arms': [(0, 0.0), (13, 0.0), (16, 1.0), (23, 2.0), (30, 2.0), (34, 1.0), (36, 0.0), (48, 0.0)],
}
RACK_AT = (0.535, 0.085)                                  # the bar on the shoulders: up the trunk, in front of it


def lifter(f):
    """The lifter of the clean at frame f: the values of the table, the feet, the pelvis, the lean, the trunk, and how far
    forward a bar in straight arms has to be to pass in front of the shins, the knees and the thighs."""
    value = {name: curve(keys, f) for name, keys in CLEAN.items()}
    feet = {side: planted(0.0, 0.16, sign, 12.0, value['heel']) for side, sign in SIDES}
    top = within_reach((value['x'], 2.0, 0.0), [(feet[side], sign) for side, sign in SIDES])[1]
    pelvis, lean = (value['x'], top - value['sag'], 0.0), value['lean']
    body = Body(pelvis, lean)
    hip, ankle = body.hip(1.0), feet['r']['ankle']
    knee = two_bone(hip, ankle, THIGH, SHIN, add(feet['r']['toe'], (0.0, 0.25, 0.0)))
    x = 0.1
    for _ in range(4):
        low = hang_point(body, x, RACK_SPREAD - SHOULDER_HALF)
        x = max(x, leg_front(hip, knee, ankle, low[1]) + 0.045)
    return value, feet, pelvis, lean, body, x


def clean(s, t, o):
    """Рывок штанги на грудь: the bar is pulled from the floor, thrown up by the jump of the legs and caught on the front of
    the shoulders in a half squat; then the lifter stands up, and lets it down the same way without the jump."""
    f = t * CLEAN_FRAMES
    value, feet, pelvis, lean, body, x = lifter(f)
    # the hands keep one place on the bar from the floor to the shoulders: as wide as they hold it on the shoulders
    aside = RACK_SPREAD - SHOULDER_HALF
    # (round the knees the bar goes out and comes back in over three frames, not in one)
    x = 0.25 * lifter((f - 1.0) % CLEAN_FRAMES)[5] + 0.5 * x + 0.25 * lifter((f + 1.0) % CLEAN_FRAMES)[5]
    low = hang_point(body, x, aside)
    bend, turn = min(1.0, value['arms']), max(0.0, value['arms'] - 1.0)
    chest = (0.27, 0.19)                                  # the bar at the bottom of the chest: up the trunk, in front of it
    if turn > 0.0:
        # from the chest to the shoulders the bar goes round the chest, not through it
        bar = body.at(lerp(chest[0], RACK_AT[0], turn), lerp(chest[1], RACK_AT[1], turn) + 0.045 * math.sin(math.pi * turn))
    else:
        high = body.at(*chest)
        bar = lerp3(low, high, bend)
        bar = (bar[0] + 0.03 * math.sin(math.pi * bend), bar[1], 0.0)             # and past the belly
    s.barbell(bar)
    if turn <= 0.0:
        # From above, in closed fists. As the bar passes the belly the elbows go up and out to the sides.
        arms = grip(bar, RACK_SPREAD, lambda sign: (lerp(-0.6, -0.15, bend), lerp(-0.2, 0.5, bend), sign * lerp(0.5, 1.0, bend)), (1.0, 0.0, 0.0))
    else:
        # The elbows come round under the bar: down past it on the outside, then forward and up, and the hands turn under
        # the bar with them: evenly, a little in every frame, so that the way they go shows. The fists stay closed round
        # the bar in the same place all the way; at the end the bar lies on the shoulders with the elbows up in front of it.
        arms = rack_hold(body, bar)
        for side, sign in SIDES:
            above, below, front = (-0.15, 0.5, sign), (-0.25, -1.0, sign * 0.5), arms[side]['pole']
            arms[side]['pole'] = tuple((1.0 - turn) ** 2 * a + 2.0 * turn * (1.0 - turn) * b + turn ** 2 * c for a, b, c in zip(above, below, front))
            arms[side]['grip'] = ((0.0, 0.0, 1.0), norm(lerp3((1.0, 0.0, 0.0), mul(body.spine, -1.0), turn)))
    for side in arms:
        # how much of the way onto the shoulders the bar has come, and where it lies when it is there: the script that poses
        # the model lays it on the model's own shoulders, and brings it over to them evenly as the elbows come round
        arms[side]['rack'], arms[side]['rest'] = round(turn, 9), body.at(*RACK_AT)
        # The arms of the model are longer than the arms here: while the bar hangs in straight arms it is where the model's
        # arms have it, and as the elbows bend it comes over, evenly, to where it is here.
        arms[side]['hang'] = round(1.0 - smooth(bend / 0.7), 9)
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.5, 'legs': feet, 'arms': arms})
