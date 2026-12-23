"""Squats, machine squats, single-leg squats, holds and jumps."""
import math

from rig import (add, sub, mul, norm, perpendicular, two_bone, lerp, lerp3, rep, hold, ease, within_reach, Body, planted, swing,
                 LEG, THIGH, SHIN, HIP_HALF, SIDES, TRUNK, ANKLE_HEIGHT)
from kit import load_of, stance, heel_rise, carry, grip, arms_of, hack_machine, bosu_top, belt_squat_machine, BELT_BASE, BELT_HANDLE
from chest_kit import fist, model_shoulder

# How the trunk sits at the bottom for each way of holding the weight: (pelvis x, lean).
POSTURE = {
    'bar_back': (-0.29, 41.0), 'smith_back': (-0.24, 30.0), 'bar_front': (-0.23, 26.0),
    'goblet_kb': (-0.24, 28.0), 'goblet_db': (-0.24, 28.0), 'plate': (-0.24, 28.0),
    'reach': (-0.27, 38.0), 'none': (-0.27, 36.0), 'db': (-0.27, 36.0), 'belt': (-0.22, 22.0),
    'kb_hang': (-0.25, 30.0), 'bar_behind': (-0.2, 24.0), 'bar_hang': (-0.3, 44.0),
}
SQUAT_LOADS = {'bar': 'bar_back', 'kb': 'goblet_kb', 'db': 'db', 'db1': 'goblet_db', 'none': 'reach',
               'belt': 'belt', 'plate': 'plate'}
SMITH_BAR_X = 0.04


def jump_curve(t):
    """(squat depth 0..1, height in the air) over one jump."""
    if t < 0.28:
        return ease(t / 0.28), 0.0
    if t < 0.4:
        return 1.0 - ease((t - 0.28) / 0.12), 0.0
    if t < 0.66:
        u = (t - 0.4) / 0.26
        return 0.0, 0.26 * 4 * u * (1 - u)
    if t < 0.8:
        return 0.55 * math.sin(math.pi * (t - 0.66) / 0.14), 0.0
    return 0.0, 0.0


def squat(s, t, o, load='bar_back', half=None, toe=None, depth=0.44, surface=None, timing=rep, jump=False, loads=SQUAT_LOADS):
    width, toe_out = stance(o)
    half = width if half is None else half
    toe = toe_out if toe is None else toe
    load = loads[load_of(o, None)] if 'Отягощение' in o else load
    rise = heel_rise(o)
    if surface == 'bosu':
        half = min(half, 0.16)
    base = {'bosu': bosu_top(half), 'blocks': 0.3}.get(surface, 0.0)
    phase, air = jump_curve(t) if jump else (timing(t), 0.0)
    feet = {side: planted(0.0, half, sign, toe, rise + air * 0.5, base + air) for side, sign in SIDES}
    ankle = feet['r']['ankle']
    spread = half - HIP_HALF
    low_x, low_lean = POSTURE[load]
    if rise:
        low_x, low_lean = low_x + 0.04, low_lean - 7.0
    lean = lerp(4.0, low_lean, phase)
    top = ankle[1] + math.sqrt((LEG * 0.992) ** 2 - spread ** 2 - 0.03 ** 2)
    pelvis = (ankle[0] + lerp(-0.03, low_x, phase), lerp(top, base + depth + rise, phase), 0.0)
    if load == 'smith_back':
        angle = math.radians(lean)
        pelvis = (SMITH_BAR_X - 0.47 * math.sin(angle) + 0.085 * math.cos(angle), pelvis[1], 0.0)
        pelvis = within_reach(pelvis, [(feet[side], sign) for side, sign in SIDES])
    body = Body(pelvis, lean)
    x = pelvis[0] - 0.16 if load == 'bar_behind' else 0.14 if load == 'bar_hang' else None
    if load == 'kb_hang':
        x = lerp(0.1, 0.05, phase)
    arms = carry(s, body, load, x)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': feet, 'arms': arms})
    if rise:
        s.box((-0.12, base, -half - 0.1), (0.04, base + rise, half + 0.1))
    if surface == 'bosu':
        s.bosu((0.04, 0.0, 0.0))
    if surface == 'blocks':
        for sign in (1.0, -1.0):
            s.box((-0.16, 0.0, sign * (half - 0.14)), (0.28, base, sign * (half + 0.16)), bias=-0.5 + sign * 0.3)


def plie(s, t, o, **kw):
    kw.setdefault('loads', {**SQUAT_LOADS, 'kb': 'kb_hang'})
    return squat(s, t, o, half=0.4, toe=44.0, depth=0.5, **kw)


def belt_squat(s, t, o, **kw):
    """«Приседания из ямы»: a weight on a belt round the hips. «пояс»: from two boxes, a plate on the chain (squat());
    «тренажёр»: on a lever belt squat machine."""
    if o.get('Оборудование') == 'тренажёр':
        return belt_squat_lever(s, t, o)
    return squat(s, t, o, load='belt', surface='blocks', **kw)


def belt_squat_lever(s, t, o, depth=0.44, low_x=-0.15, low_lean=14.0):
    """The athlete stands on the foot plates facing the tower and holds the upper crossbar of the frame, which does not
    move; the trunk stays more upright than under a bar. The lever follows the belt on its chain (kit.belt_squat_machine)."""
    half, toe = stance(o)
    phase = rep(t)
    feet = {side: planted(0.0, half, sign, toe, 0.0, BELT_BASE) for side, sign in SIDES}
    ankle = feet['r']['ankle']
    top = ankle[1] + math.sqrt((LEG * 0.992) ** 2 - (half - HIP_HALF) ** 2 - 0.03 ** 2)
    pelvis = (lerp(-0.03, low_x, phase), lerp(top, BELT_BASE + depth, phase), 0.0)
    pelvis = within_reach(pelvis, [(feet[side], sign) for side, sign in SIDES])
    lean = lerp(2.0, low_lean, phase)
    body = Body(pelvis, lean)
    arms = {}
    for side, sign in SIDES:
        # the fist stays where it is on the bar and turns about it with the forearm, so that the wrist stays straight
        hand = (BELT_HANDLE[0], BELT_HANDLE[1], sign * 0.24)
        pole = (-0.3, -1.0, sign * 0.55)
        fore = norm(sub(hand, two_bone(model_shoulder(body, sign), hand, 0.275, 0.32, pole)))
        arms[side] = fist(hand, (0.0, 0.0, 1.0), perpendicular((0.0, 1.0, 0.0), (fore[0], fore[1], 0.0)), pole)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': feet, 'arms': arms})
    belt_squat_machine(s, body)


def hack_squat(s, t, o, incline=False, reverse=False):
    """Hack machine: the shoulders ride a carriage on two rails, upright or inclined. Classic: the back lies on the
    cushion and the rails lean back; reverse: the athlete faces the machine and the rails lean forward."""
    half, toe = stance(o)
    phase = rep(t)
    tilt = math.radians((38.0 if incline else 6.0) * (1.0 if reverse else -1.0))
    rail = (math.sin(tilt), math.cos(tilt), 0.0)
    across = (math.cos(tilt), -math.sin(tilt), 0.0)             # where the chest faces when the trunk lies along the rails
    yaw = math.radians(toe)
    ahead = -0.2 if reverse else 0.36                           # the feet stand this far in front of the line the carriage slides on
    feet = {}
    for side, sign in SIDES:
        if incline:                                             # a foot plate square to the rails
            spot = add(mul(across, ahead), mul(rail, 0.12))
            toe_dir = add(mul(across, math.cos(yaw)), (0.0, 0.0, sign * math.sin(yaw)))
            feet[side] = {'ankle': add(add(spot, mul(rail, ANKLE_HEIGHT)), (0.0, 0.0, sign * half)), 'toe': toe_dir, 'sole': rail}
        else:
            feet[side] = planted(ahead, half, sign, toe, 0.0, 0.03)
        # the knees go out over the toes, never in toward each other
        feet[side]['pole'] = add(add(across, mul(rail, 1.2 if reverse else 0.3)), (0.0, 0.0, sign * 0.75))
    ankle = feet['r']['ankle']
    spread = half - HIP_HALF
    straight, bent = math.sqrt((LEG * 0.985) ** 2 - spread ** 2), 0.56

    def pose(leg):
        """The lowest place of the carriage at which the hips are `leg` away from the ankles."""
        lean = math.degrees(tilt) + (26.0 * phase if reverse else 0.0)
        hang = math.radians(lean)
        for step in range(900):
            up = 2.2 - 0.002 * step
            hips = mul(rail, up)
            if reverse:                                         # the shoulders stay on the line, the hips hang back from them
                hips = (hips[0] - math.sin(hang) * (TRUNK - 0.045), hips[1] - math.cos(hang) * (TRUNK - 0.045), 0.0)
            if math.hypot(hips[0] - ankle[0], hips[1] - ankle[1]) <= leg:
                break
        return hips, lean
    high, low = pose(straight), pose(bent)
    pelvis, lean = lerp3(high[0], low[0], phase), lerp(high[1], low[1], phase)
    body = Body(pelvis, lean)
    # the rails end a little above the carriage at its highest: the machine is no longer than it has to be
    reach = Body(high[0], high[1]).at(TRUNK - 0.045)[1] + (0.36 if incline else 0.42)
    arms = hack_machine(s, body, rail, behind=not reverse, top=reach)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': feet, 'arms': arms})
    if incline:
        spot = add(mul(across, ahead), mul(rail, 0.12))
        s.slab([add(add(spot, mul(across, a)), (0.0, 0.0, z)) for a in ((-0.2, 0.13) if reverse else (-0.2, 0.24)) for z in (-0.4, 0.4)], 'prop', 0.02)
        for sign in (1.0, -1.0):
            s.rod(add(spot, (0.0, 0.0, sign * 0.3)), (spot[0], 0.03, sign * 0.3), 0.025, 'frame')
    else:
        s.box((ahead - 0.2, 0.0, -0.42), (ahead + 0.3, 0.022, 0.42), 'prop')


def sissy(s, t, o, machine=False):
    phase = rep(t)
    if machine:
        feet = {side: planted(0.0, 0.1, sign) for side, sign in SIDES}
        # The shins are locked between the cushion and the roller: they stand still, and the knees with them. The thighs
        # turn about the knees, from upright to all but level, and the hips go back and down on that arc.
        knee_at = (0.03, ANKLE_HEIGHT + SHIN - 0.002)
        turn = math.radians(lerp(86.0, 8.0, phase))                # the thigh above the level
        pelvis = (knee_at[0] - (THIGH - 0.004) * math.cos(turn), knee_at[1] + (THIGH - 0.004) * math.sin(turn), 0.0)
        lean = lerp(2.0, -24.0, phase)
        for side, sign in SIDES:
            feet[side]['knee'] = (knee_at[0], knee_at[1], sign * 0.1)
        # A sissy squat bench: a base frame with a foot plate, a cushion behind the calves on an adjustable post
        # and a roller over the insteps on two side posts. The feet are locked between the plate and the roller.
        frame = s.fresh()
        s.blob([((-0.1, 0.33, 0.2), 0.055), ((-0.1, 0.33, -0.2), 0.055)], 'pad', -0.4)                 # calf cushion
        s.tube((-0.1, 0.33, -0.25), (-0.1, 0.33, 0.25), 0.014, 'steel', obj=frame)
        s.blob([((0.1, 0.17, 0.2), 0.04), ((0.1, 0.17, -0.2), 0.04)], 'pad', 0.4)                      # foot roller
        s.tube((0.1, 0.17, -0.27), (0.1, 0.17, 0.27), 0.012, 'steel', obj=frame)
        for z in (-0.27, 0.27):
            s.beam((0.1, 0.17, z), (0.2, 0.03, z), 0.035, mat='frame', obj=frame)                      # posts of the roller
            s.beam((-0.5, 0.03, z), (0.42, 0.03, z), 0.06, depth=0.05, mat='frame', obj=frame)         # base rails
            for x in (-0.46, 0.38):
                s.box((x - 0.06, 0.0, z - 0.045), (x + 0.06, 0.006, z + 0.045), 'pad')                 # rubber feet
        for x in (-0.48, 0.4):
            s.beam((x, 0.03, -0.27), (x, 0.03, 0.27), 0.06, depth=0.05, mat='frame', obj=frame)
        s.beam((-0.34, 0.03, -0.27), (-0.34, 0.03, 0.27), 0.06, depth=0.05, mat='frame', obj=frame)
        s.beam((-0.34, 0.03, 0.0), (-0.24, 0.2, 0.0), 0.06, mat='frame', obj=frame)                    # the post of the cushion
        s.beam((-0.26, 0.17, 0.0), (-0.12, 0.33, 0.0), 0.045, mat='prop', obj=frame)                   # its sliding part
        s.tube((-0.25, 0.19, -0.05), (-0.25, 0.19, 0.05), 0.012, 'steel', obj=frame)                   # the pin that sets the height
        s.beam((-0.34, 0.03, 0.0), (-0.16, 0.03, 0.0), 0.05, depth=0.05, mat='frame', obj=frame)
        s.box((-0.16, 0.0, -0.24), (0.3, 0.012, 0.24), 'prop')                                         # the foot plate
    else:
        feet = {side: planted(0.0, 0.1, sign, 0.0, lerp(0.02, 0.17, phase)) for side, sign in SIDES}
        pelvis = (lerp(-0.02, 0.1, phase), lerp(0.94, 0.56, phase), 0.0)
        lean = lerp(0.0, -42.0, phase)
    body = Body(pelvis, lean)
    for side in feet:
        feet[side]['pole'] = (1.0, 0.1, 0.0)
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.6, 'legs': feet, 'arms': carry(s, body, 'reach')})


def held_out(hip, thigh, knee, clear=0.14, **kw):
    """A free leg that is held out in front of the body: its thigh is as far forward as is asked, and further where it has
    to be for the ankle to stay `clear` above the floor. The foot never goes into the floor on the way down or up."""
    for extra in range(0, 90):
        angle = thigh + extra
        if hip[1] - THIGH * math.cos(math.radians(angle)) - SHIN * math.cos(math.radians(angle - knee)) >= clear:
            break
    return swing(hip, angle, knee, -1.0, **kw)


SEAT_HIPS = 0.505          # the hip joints of the model when it sits on a box 0.42 high


def single_leg_squat(s, t, o, kind='floor'):
    """One working leg (the near one). kind: floor (pistol), box (free leg hangs), seat (stands up from a bench)."""
    load = {'none': 'reach', 'db': 'goblet_db', 'bar': 'bar_back'}[load_of(o, 'none')]
    phase = rep(t)
    base = 0.4 if kind == 'box' else 0.0
    work = planted(0.0, 0.09, 1.0, 6.0, 0.0, base)
    top = base + 0.08 + LEG * 0.992
    if kind == 'floor':
        pelvis, lean = (lerp(-0.02, -0.24, phase), lerp(top, 0.36, phase), 0.0), lerp(4.0, 46.0, phase)
        free = held_out(Body(pelvis, lean).hip(-1.0), lerp(12.0, 86.0, phase), 0.0, 0.13, point=-10.0)
    elif kind == 'box':
        pelvis, lean = (lerp(-0.02, -0.2, phase), lerp(top, base + 0.56, phase), 0.0), lerp(4.0, 34.0, phase)
        free = swing(Body(pelvis, lean).hip(-1.0), lerp(-2.0, 6.0, phase), lerp(4.0, 30.0, phase), -1.0, abduct=4.0, point=lerp(0.0, -20.0, phase))
        s.box((-0.2, 0.0, 0.0), (0.3, base, 0.42))
    else:
        # at the bottom he sits on the box: the hips come down until the buttocks press on its top (the REST lines of
        # battery.py rest=1: with the hips at 0.56 the body hung 4 cm over the box)
        pelvis, lean = (lerp(-0.02, -0.34, phase), lerp(top, SEAT_HIPS, phase), 0.0), lerp(4.0, 24.0 * math.sin(math.pi * phase) + 6.0 * phase, phase)
        free = held_out(Body(pelvis, lean).hip(-1.0), lerp(14.0, 78.0, phase), 20.0, 0.15, point=lerp(0.0, 18.0, phase))
        s.box((-0.62, 0.0, -0.3), (-0.2, 0.42, 0.3))
    body = Body(pelvis, lean)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': {'r': work, 'l': free}, 'arms': carry(s, body, load)})


def wall_sit(s, t, o):
    load = {'none': 'hips', 'db1': 'goblet_db', 'kb': 'goblet_kb', 'plate': 'plate'}[load_of(o, 'none')]
    phase = 1.0                                                   # a hold: the picture does not move
    feet = {side: planted(lerp(0.0, 0.14, phase), 0.12, sign) for side, sign in SIDES}
    pelvis = (-0.3, lerp(0.92, 0.53, phase), 0.0)
    body = Body(pelvis, 0.0)
    s.figure({'pelvis': pelvis, 'lean': 0.0, 'head': 0.0, 'legs': feet, 'arms': carry(s, body, load)})
    s.box((-0.52, 0.0, -0.6), (-0.43, 1.9, 0.6), 'frame', bias=-0.8)


def plie_hold(s, t, o):
    loads = {'none': 'reach', 'db1': 'goblet_db', 'kb': 'goblet_kb', 'plate': 'plate'}
    return squat(s, t, o, load='reach', half=0.4, toe=44.0, depth=0.52, timing=lambda t: 1.0, loads=loads)      # a hold: no movement


def supported_jump(s, t, o):
    """Jump off one leg; the other foot rests on a bench behind."""
    load = {'none': 'hips', 'db': 'db', 'bar': 'bar_back'}[load_of(o, 'none')]
    phase, air = jump_curve(t)
    # The rear foot stays on the bench, so the jump is a low one: the hips rise no further than the rear leg lets them
    # with its knee still bent the right way, and they stay over the bench side of the front foot.
    air *= 0.5
    work = planted(0.0, 0.1, 1.0, 4.0, air * 0.5, air)
    pelvis = (lerp(-0.2, -0.3, phase), lerp(0.9, 0.56, phase) + air, 0.0)
    lean = lerp(8.0, 30.0, phase)
    # the top of the rear foot lies on the edge of the bench; the shin comes to it from in front, clear of the bench
    rear = {'ankle': (-0.74, 0.455, -0.1), 'toe': (-0.985, -0.17, 0.0), 'sole': (0.17, -0.985, 0.0), 'pole': (0.6, -1.0, 0.0)}
    body = Body(pelvis, lean)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': {'r': work, 'l': rear}, 'arms': carry(s, body, load)})
    s.box((-1.16, 0.0, -0.3), (-0.8, 0.42, 0.3))
