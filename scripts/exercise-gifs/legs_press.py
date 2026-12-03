"""Leg presses and glute bridges: the trunk rests on a support, the legs push."""
import math

from rig import (add, mul, dot, norm, perpendicular, lerp, rep, two_bone, Body, planted, swing,
                 BALL, ANKLE_HEIGHT, LEG, THIGH, SHIN, HIP_HALF, SIDES)
from kit import load_of, stance, grip, arms_of, weight_stack

BRIDGE_LOADS = {'bar': 'bar', 'kb': 'kb', 'db1': 'db', 'none': 'none'}


def leg_press(s, t, o, incline=True, one_leg=False, calf=False):
    toe_out = {'стопы параллельно': 0.0, 'носки развёрнуты наружу': 30.0}[o.get('Постановка стоп', 'стопы параллельно')]
    height = {'верх': 0.13, 'середина': 0.0, 'низ': -0.13}[o.get('Высота стоп на платформе', 'середина')]
    half = {'узкая': 0.07, 'средняя': 0.16, 'широкая': 0.3}[o.get('Ширина постановки стоп', 'средняя')]
    one_leg = one_leg or o.get('Рабочие ноги') == 'одна'
    phase = rep(t)
    lean, pelvis, push = (-52.0, (0.0, 0.36, 0.0), (0.71, 0.71, 0.0)) if incline else (-18.0, (0.0, 0.5, 0.0), (1.0, 0.0, 0.0))
    up = (-push[1], push[0], 0.0)                 # along the platform, heel to toe
    back = mul(push, -1.0)                        # from the platform toward the body
    travel = lerp(0.84, 0.59, phase)
    if calf:
        # The legs are straight and stay so: the balls of the feet keep their place on the platform, the feet turn at the
        # ankles from toes pulled back to toes pointed, and the platform goes away by as much as the feet push it.
        point = math.radians(lerp(-12.0, 30.0, phase))
        on_plate = 0.08                                         # the ball of the foot, up the platform from the line of the hips
        heel_up = on_plate - BALL * math.cos(point) + ANKLE_HEIGHT * math.sin(point)
        straight = math.sqrt((LEG * 0.978) ** 2 - heel_up ** 2 - (half - HIP_HALF) ** 2)
        travel = straight + BALL * math.sin(point) + ANKLE_HEIGHT * math.cos(point)
    centre = add(add(pelvis, mul(push, travel)), mul(up, 0.1))
    legs = {}
    for side, sign in SIDES:
        yaw = math.radians(toe_out)
        toe = add(mul(up, math.cos(yaw)), (0.0, 0.0, sign * math.sin(yaw)))
        spot = add(add(centre, mul(up, height)), (0.0, 0.0, sign * half))
        if calf:
            toe = add(mul(up, math.cos(point)), mul(push, math.sin(point)))
            sole = add(mul(back, math.cos(point)), mul(up, math.sin(point)))
            ball = add(spot, mul(up, -0.02))
            legs[side] = {'ankle': add(add(ball, mul(toe, -BALL)), mul(sole, ANKLE_HEIGHT)), 'toe': toe, 'sole': sole, 'ground': back}
        else:
            legs[side] = {'ankle': add(spot, mul(back, ANKLE_HEIGHT)), 'toe': toe, 'sole': back}
    if one_leg and incline:
        # The seat of the inclined press rises under the thighs. The free leg lies on it like the other one, a little to
        # the side, and from the front edge of the seat its shin hangs down, the foot loose above the floor: nothing of the
        # leg is inside the cushion.
        hip = add(pelvis, (0.0, 0.0, -HIP_HALF))
        knee = add(hip, mul(norm(add(push, (0.0, 0.0, -0.26))), THIGH))
        legs['l'] = {'knee': knee, 'ankle': add(knee, mul(norm((0.06, -1.0, -0.04)), SHIN)), 'toe': (0.8, -0.6, 0.0), 'sole': (0.6, 0.8, 0.0)}
    elif one_leg:
        legs['l'] = planted(0.46, 0.3, -1.0, 20.0)
    for side, sign in SIDES:
        if 'pole' not in legs[side] and not (one_leg and side == 'l'):
            legs[side]['pole'] = add(up, (0.0, 0.0, sign * 0.45))        # the knees come down beside the ribs, not into the belly
    body = Body(pelvis, lean)
    # handles by the seat, one for each hand
    grips = {side: add(add(pelvis, mul(push, 0.1)), add(mul(up, -0.03), (0.0, 0.0, sign * 0.31))) for side, sign in SIDES}
    hands = arms_of(grips, lambda sign: (-0.6, -0.3, sign), lambda sign: (push, (0.0, 0.0, sign)))
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 1.0, 'legs': legs, 'arms': hands})
    frame, sled = s.fresh(), s.fresh()
    # the seat: a back cushion and a seat cushion on a frame, handles on brackets
    s.pad(body.at(-0.06, -0.15), body.at(0.6, -0.15), 0.2, 0.04)
    s.pad(body.at(-0.06, -0.15), add(pelvis, add(mul(push, 0.3), mul(up, -0.13))), 0.2, 0.04)
    for at in (body.at(0.42, -0.2), body.at(0.02, -0.2)):
        s.beam(at, (at[0], 0.03, 0.0), 0.06, mat='frame', obj=frame)
    for side, sign in SIDES:
        grip = grips[side]
        s.tube(add(grip, mul(push, -0.07)), add(grip, mul(push, 0.07)), 0.014, 'knurl', obj=frame)
        s.beam(add(grip, mul(push, -0.07)), add(add(pelvis, mul(up, -0.16)), (0.0, 0.0, sign * 0.24)), 0.025, mat='frame', obj=frame)
    # the sled: the foot plate on a carriage with four sleeves that run on two rails
    plate_centre = add(centre, mul(push, 0.03))
    s.slab([add(add(plate_centre, mul(up, a)), (0.0, 0.0, z)) for a in (-0.28, 0.34) for z in (-0.4, 0.4)], 'prop', 0.02, bias=-0.3)
    for sign in (1.0, -1.0):
        z = sign * 0.5
        start = add(add(pelvis, mul(up, -0.2)), (0.0, 0.0, z))
        low, high = add(start, mul(push, -0.3)), add(start, mul(push, 1.6))
        s.tube(low, high, 0.022, 'steel', obj=frame)
        s.beam((low[0] - 0.7, 0.03, z), (max(high[0], 1.5) + 0.1, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)        # floor skid
        if incline:
            s.beam(high, (high[0], 0.03, z), 0.06, mat='frame', obj=frame)                                                 # the rails stand on a post at their high end
            s.beam(add(start, mul(push, 0.7)), (add(start, mul(push, 0.7))[0], 0.03, z), 0.05, mat='frame', obj=frame)
        else:
            for along in (-0.25, 1.55):
                at = add(start, mul(push, along))
                s.beam(at, (at[0], 0.03, z), 0.05, mat='frame', obj=frame)
        on_rail = add(start, mul(push, travel))
        for along in (-0.1, 0.16):
            s.tube(add(on_rail, mul(push, along - 0.06)), add(on_rail, mul(push, along + 0.06)), 0.04, 'prop', obj=sled)
        s.beam(add(on_rail, mul(push, -0.1)), add(on_rail, mul(push, 0.16)), 0.05, up=up, mat='prop', obj=sled)
        s.beam(add(on_rail, mul(push, 0.03)), add(add(plate_centre, mul(up, -0.26)), (0.0, 0.0, sign * 0.4)), 0.04, mat='prop', obj=sled)
        s.beam(add(on_rail, mul(push, 0.16)), add(add(plate_centre, add(mul(up, 0.3), mul(push, 0.02))), (0.0, 0.0, sign * 0.4)), 0.03, mat='prop', obj=sled)
        if incline:
            horn = add(add(plate_centre, add(mul(push, 0.13), mul(up, 0.05))), (0.0, 0.0, sign * 0.42))
            s.tube(horn, add(horn, (0.0, 0.0, sign * 0.3)), 0.024, 'steel', obj=sled)                                      # the horn the plates hang on
            s.disc(add(horn, (0.0, 0.0, sign * 0.14)), (0, 0, 1), 0.2, sign * 0.3 - 0.2)
            s.disc(add(horn, (0.0, 0.0, sign * 0.2)), (0, 0, 1), 0.2, sign * 0.3 - 0.2)
            s.beam(horn, add(on_rail, mul(push, 0.16)), 0.035, mat='prop', obj=sled)
    s.beam((add(pelvis, mul(up, -0.2))[0] - 0.3 * push[0] - 0.7, 0.03, -0.5), (add(pelvis, mul(up, -0.2))[0] - 0.3 * push[0] - 0.7, 0.03, 0.5), 0.07, depth=0.06, mat='frame', obj=frame)
    if not incline:
        # The weight stack in its tower at the far end. The cable runs from the sled to a pulley of the tower, up over
        # its top and down to the stack: the plates rise as the legs push the sled away.
        tower = 1.9
        weight_stack(s, tower, 0.0, 0.3 * (1.0 - phase), height=1.5, cable_to=add(plate_centre, mul(push, 0.04)), low=plate_centre[1] + 0.04)
        for z in (-0.5, 0.5):
            s.beam((1.55, 0.03, z), (tower + 0.3, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)                   # the base goes on under the tower
            s.beam((tower - 0.17, 1.2, z * 0.1), (1.6, 0.03, z), 0.04, mat='frame', obj=frame)                           # braces of the tower
        for x in (tower - 0.17, tower + 0.28):
            s.beam((x, 0.03, -0.5), (x, 0.03, 0.5), 0.07, depth=0.06, mat='frame', obj=frame)


PAD = 0.042            # a foam roll round a bar that lies on the hips
BACK = 0.052           # from the spine to the skin of the upper back of the model, less what the flesh gives on a bench


# A bridge on the floor, on the model (the numbers are from the FLOOR lines of battery.py rest=1: with them the upper
# back, the back of the head and, at the bottom, the buttocks lie on the floor within a centimetre).
# The path of the hips: they turn about a point at the base of the neck that sinks a little as they rise (its height
# flat, half way up, at the top); the hip joints with the buttocks on the floor; the slope of that line at the top, where
# the shoulders, the hips and the knees are in one line.
FLOOR_NECK = (0.079, 0.064, 0.05)
FLOOR_HIPS = 0.056
FLOOR_TOP = 30.0
# The shape of the trunk, flat and at the top, even between: the lean of the upper back; how much of the lean is along
# the spine (the upper back is rounded onto the floor as the hips go up; arched, as a leaning trunk is by itself, the
# head went 5 cm into the floor); the nod of the head, chin to the chest, that keeps the back of the head on the floor.
FLOOR_LEAN = (-86.0, -114.0)
FLOOR_SPINE = (0.0, 12.0)
FLOOR_NOD = (-34.0, 43.0)
KB_BACK = 30.0         # a bell held on the hips on the floor lies back toward the chest by this much


def through(values, part):
    """The curve through three values at part 0, 0.5 and 1."""
    a, b, c = values
    return a * (1.0 - part) * (1.0 - 2.0 * part) + b * 4.0 * part * (1.0 - part) + c * part * (2.0 * part - 1.0)


def floor_neck(part):
    return through(FLOOR_NECK, part)


def crease(body, knee, radius):
    """Where a roller of `radius` lies on the hips, as (up the trunk from the hip joints, out from the spine): on the belly
    just above the hip joints and, when the hips are bent, far enough up the trunk to rest on the thighs instead of
    passing through them."""
    out = 0.104 + radius                                            # it presses a little into the belly: it lies there, it does not hover
    hip = body.hip(1.0)
    thigh = norm((knee[0] - hip[0], knee[1] - hip[1], 0.0))
    toward = perpendicular(body.spine, thigh)                       # from the thighs to the trunk
    lift, up = dot(body.spine, toward), 0.03
    if lift > 0.1:
        up = max(up, (0.112 + radius - out * dot(body.front, toward)) / lift)
    return min(up, 0.2), out


def bridge(s, t, o, support='floor', load='none', one_leg=False, machine=None):
    """Glute bridge on the floor or with the shoulders on a bench. machine: 'smith' or 'lever'."""
    half, toe = stance(o)
    load = BRIDGE_LOADS[load_of(o, None)] if 'Отягощение' in o else load
    phase = rep(t, 11 / 28, 3 / 28, 11 / 28)                      # 0 low, 1 hips up
    foot_x = 0.34
    base = 0.02 if machine == 'lever' else 0.0                    # the foot plate of the machine

    def trunk(part, reach=0.3):
        """Pelvis and lean. On the floor the trunk turns about the shoulders. On a bench it turns about the edge of the bench
        under the shoulder blades, `reach` up the back from the hips: at the start the hips are low and the upper back,
        the neck and the head are clear of the bench."""
        if support == 'floor':
            # The upper back lies on the floor and carries the body, and at the bottom the buttocks lie on it too. (The
            # heights are those of the model, from the FLOOR lines of battery.py rest=1: with the neck a hand above the
            # floor, as it was, the whole body hung over it.)
            neck = (-0.56, floor_neck(part))
            a = math.radians(lerp(math.degrees(math.asin((FLOOR_HIPS - FLOOR_NECK[0]) / 0.5)), FLOOR_TOP, part))
            pelvis = (neck[0] + 0.5 * math.cos(a), neck[1] + 0.5 * math.sin(a), 0.0)
        else:
            a = math.radians(lerp(56.0, 3.0, part))                       # how steeply the trunk rises from the hips to the neck
            along, front = (-math.cos(a), math.sin(a)), (math.sin(a), math.cos(a))
            # the spine, where the back lies on the edge: the back of the model is pressed onto the bench, it does not hover over it
            touch = (-0.42 + BACK * front[0], 0.42 + BACK * front[1])
            pelvis = (touch[0] - along[0] * reach, touch[1] - along[1] * reach, 0.0)
            neck = (pelvis[0] + along[0] * 0.5, pelvis[1] + along[1] * 0.5)
        if support == 'floor':
            return pelvis, lerp(FLOOR_LEAN[0], FLOOR_LEAN[1], part)
        return pelvis, math.degrees(math.atan2(neck[0] - pelvis[0], neck[1] - pelvis[1]))

    def place(radius):
        """Where on the body a roller of `radius` lies. It is found where the hips are bent most (at the bottom, where it
        has to rest on the thighs) and kept for the whole loop: a weight does not travel along the body as the hips go up."""
        body = Body(*trunk(0.0))
        knee = two_bone(body.hip(1.0), (foot_x, base + ANKLE_HEIGHT, half), THIGH, SHIN, (0.0, 1.0, 0.0))
        up, out = crease(body, knee, radius)
        # no higher than the lower belly: at the top of the movement it lies on the hips, not on the stomach (at the bottom
        # the thighs close on it and press into it a little, as they do)
        return min(up, 0.11), out

    def rest(part, radius, reach=0.3):
        """The trunk, and the place of a roller of `radius` that lies on the hips."""
        body = Body(*trunk(part, reach))
        return body, body.at(*place(radius))

    radius = {'bar': PAD, 'kb': 0.088, 'db': 0.05}.get(load, PAD)
    if machine == 'lever':
        radius = 0.05
    if machine == 'smith':
        # The bar only rides up and down its rails, so the back slides over the edge of the bench as the hips move:
        # the bar lies on the hips in every phase and never hangs over them.
        line = rest(1.0, PAD, 0.34)[1][0]
        near, far = 0.08, 0.5
        for _ in range(24):
            reach = (near + far) / 2
            if rest(phase, PAD, reach)[1][0] < line:
                near = reach
            else:
                far = reach
        body, centre = rest(phase, PAD, (near + far) / 2)
    else:
        body, centre = rest(phase, radius)
    pelvis, lean = body.pelvis, body.lean
    legs = {side: {**planted(foot_x, half, sign, toe, 0.0, base), 'pole': (0.0, 1.0, 0.0)} for side, sign in SIDES}
    if one_leg:
        # the free leg is held up with a bent knee, clear of the bar, the plates and the frame, and its foot is clear of
        # the floor at the bottom too: there the hips are low, and the shin is held nearer to level
        legs['l'] = swing(body.hip(-1.0), lerp(132.0, 138.0, phase), lerp(60.0, 86.0, phase), -1.0)
    if support != 'floor' and machine != 'lever':
        s.box((-1.0, 0.0, -0.4), (-0.42, 0.42, 0.4))
    roll = lambda: s.tube(add(centre, (0.0, 0.0, -0.2)), add(centre, (0.0, 0.0, 0.2)), PAD, 'pad')
    def steady(spread, lift):
        """Open hands that lie on the weight from above and only steady it: the weight rests on the hips."""
        return {side: {'hand': add(centre, (0.0, lift, sign * spread)), 'pole': (-0.3, -0.5, sign), 'palm': (0.0, -1.0, 0.0),
                       'fingers': (1.0, -0.15, 0.0), 'curl': 0.75} for side, sign in SIDES}
    if machine == 'smith':
        s.smith(centre)
        roll()
        arms = steady(0.3, 0.03)
    elif machine == 'lever':
        # One machine: a base, a back cushion on its legs, a foot plate, and a lever that swings on an axle beyond the feet.
        # The lever carries the hip cushion, two grips and the plates.
        frame, moving = s.fresh(), s.fresh()
        low_at, high_at = rest(0.0, radius)[1], rest(1.0, radius)[1]
        axle_x = 1.12
        # the axle is as far from the cushion at the bottom as at the top: the cushion swings on it and does not stretch the lever
        axle_y = ((axle_x - high_at[0]) ** 2 + high_at[1] ** 2 - (axle_x - low_at[0]) ** 2 - low_at[1] ** 2) / (2.0 * (high_at[1] - low_at[1]))
        axle = (axle_x, axle_y)
        s.blob([(add(centre, (0, 0, 0.25)), radius), (add(centre, (0, 0, -0.25)), radius)], 'pad', 0.3)
        s.tube(add(centre, (0, 0, -0.39)), add(centre, (0, 0, 0.39)), 0.015, 'knurl', obj=moving)
        for sign in (1.0, -1.0):
            z = sign * 0.39
            s.beam((centre[0], centre[1], z), (axle[0], axle[1], z), 0.045, depth=0.06, mat='frame', obj=moving)        # lever arm
            s.tube((axle[0], axle[1], z - 0.045), (axle[0], axle[1], z + 0.045), 0.05, 'prop', obj=frame)                # its bearing
            s.beam((axle[0], axle[1], z), (axle[0], 0.03, z), 0.07, mat='frame', obj=frame)                             # post of the axle
            s.beam((axle[0], axle[1] * 0.7, z), (axle[0] - 0.36, 0.03, z), 0.045, mat='frame', obj=frame)               # and its brace
            s.beam((-1.04, 0.03, z), (axle[0] + 0.2, 0.03, z), 0.08, depth=0.06, mat='frame', obj=frame)                # base rail
            horn = (0.42 * centre[0] + 0.58 * axle[0], 0.42 * centre[1] + 0.58 * axle[1], z)
            s.tube(horn, add(horn, (0.0, 0.0, sign * 0.26)), 0.024, 'steel', obj=moving)
            s.disc(add(horn, (0.0, 0.0, sign * 0.1)), (0, 0, 1), 0.2, sign * 0.35)
            s.disc(add(horn, (0.0, 0.0, sign * 0.16)), (0, 0, 1), 0.2, sign * 0.35)
            for x in (-0.94, -0.5):                                                                                    # legs of the back cushion
                s.beam((x, 0.35, sign * 0.3), (x, 0.03, sign * 0.3), 0.055, mat='frame', obj=frame)
        s.tube((axle[0], axle[1], -0.44), (axle[0], axle[1], 0.44), 0.02, 'steel', obj=frame)
        tie = (0.2 * centre[0] + 0.8 * axle[0], 0.2 * centre[1] + 0.8 * axle[1])
        s.beam((tie[0], tie[1], -0.39), (tie[0], tie[1], 0.39), 0.04, mat='frame', obj=moving)                           # the two arms are one lever
        for x in (-1.02, -0.5, 0.1, axle[0] + 0.18):
            s.beam((x, 0.03, -0.39), (x, 0.03, 0.39), 0.08, depth=0.06, mat='frame', obj=frame)
        for x in (-0.94, -0.5):
            s.beam((x, 0.34, -0.3), (x, 0.34, 0.3), 0.05, mat='frame', obj=frame)
        s.pad((-0.98, 0.385, 0.0), (-0.455, 0.385, 0.0), 0.32, 0.035)                                                   # the back cushion
        s.box((0.12, 0.0, -0.34), (0.62, base - 0.008, 0.34), 'prop')                                                  # the foot plate
        arms = steady(0.19, radius + 0.014)
    elif load == 'bar':
        s.barbell(centre)
        roll()
        arms = steady(0.3, 0.03)
    elif load == 'kb':
        # The bell stands on the hips and the hands hold it by the two upright sides of its handle, as a bell is held: the
        # fists closed round them, the wrists straight, the elbows out to the sides. The same in every phase.
        if support == 'floor':
            # On the floor the shoulders are low, and the handle of a bell that stands upright on the hips is out of the
            # reach of the hands: on the model they stopped short of it with the fingers open. There the bell lies back
            # toward the chest, its ball on the lower belly, and keeps that place on the trunk for the whole loop: the
            # handle comes to where bent arms hold it, and the fists close round its two sides.
            back = math.radians(KB_BACK)
            up = norm(add(mul(body.front, math.cos(back)), mul(body.spine, math.sin(back))))
            pole = lambda sign: add(mul(body.front, -0.5), (0.0, 0.0, sign))
        else:
            up, pole = (0.0, 1.0, 0.0), lambda sign: (-0.3, -0.5, sign)
        handle = add(centre, mul(up, 0.17))
        s.kettlebell(handle, bias=0.4, up=up)
        arms = {side: {'hand': add(add(handle, mul(up, -0.045)), (0.0, 0.0, sign * 0.056)), 'pole': pole(sign),
                       'grip': (up, (0.0, 0.0, sign))} for side, sign in SIDES}
    elif load == 'db':
        s.dumbbell(centre, (0.0, 0.0, 1.0), bias=0.4)
        arms = steady(0.1, 0.064)
    elif support == 'floor':
        arms = arms_of({side: (-0.2, 0.022, sign * 0.36) for side, sign in SIDES}, lambda sign: (0.0, 0.2, sign))
        for side in arms:
            arms[side]['palm'], arms[side]['fingers'] = (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)        # the palms lie flat on the floor
    else:
        # The hands rest on the front of the hips, the elbows out to the sides. (They used to lie on the bench either side of
        # the shoulders: the bench is narrower than that, the hands hung beside it and the elbows went down into it.)
        arms = arms_of({side: body.at(0.07, 0.03, sign * 0.17) for side, sign in SIDES}, lambda sign: (-0.3, -0.3, sign))
    # on the floor the head rests on it (the share of the lean that gives the nod it takes); on a bench the neck goes on in
    # the line of the spine
    pose = {'pelvis': pelvis, 'lean': lean, 'head': 0.92, 'legs': legs, 'arms': arms}
    if support == 'floor':
        pose['head'], pose['spine'] = 1.0 + lerp(FLOOR_NOD[0], FLOOR_NOD[1], phase) / lean, lerp(FLOOR_SPINE[0], FLOOR_SPINE[1], phase)
    s.figure(pose)


def smith_donkey(s, t, o):
    """Обратный жим ногами в Смите: лёжа на скамье лицом вниз, стопы выжимают гриф вверх."""
    half, toe = stance(o)
    half = min(half, 0.24)
    phase = 1.0 - rep(t)                                          # the loop starts with the bar low
    pelvis, lean = (0.0, 0.6, 0.0), 90.0
    yaw = math.radians(toe)
    foot_x = -0.4
    legs = {}
    for side, sign in SIDES:
        legs[side] = {'ankle': (foot_x, lerp(0.98, 0.6, phase), sign * half), 'toe': (-math.cos(yaw), 0.0, sign * math.sin(yaw)),
                      'sole': (0.0, -1.0, 0.0), 'pole': (-0.3, -1.0, sign * 0.3)}
    hands = arms_of({side: (0.62, 0.4, sign * 0.2) for side, sign in SIDES}, lambda sign: (0.0, 0.3, sign),
                    lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign)))
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': 0.7, 'legs': legs, 'arms': hands})
    s.smith((foot_x - 0.07, joints['r']['ankle'][1] + 0.1, 0.0))
    # a flat bench under the trunk, the hips at its end
    s.pad((0.02, 0.44, 0.0), (0.74, 0.44, 0.0), 0.15, 0.035)
    for x in (0.12, 0.64):
        s.rod((x, 0.4, 0.0), (x, 0.03, 0.0), 0.03, 'frame')
        s.box((x - 0.03, 0.0, -0.24), (x + 0.03, 0.03, 0.24), 'frame')
    for sign in (1.0, -1.0):
        s.rod((0.62, 0.4, sign * 0.13), (0.62, 0.4, sign * 0.26), 0.014, 'steel')        # the handles the hands hold


def smith_vertical_press(s, t, o):
    """«Свечка»: лёжа на спине, стопы выжимают гриф Смита вверх."""
    half, toe = stance(o)
    phase = rep(t)
    pelvis, lean = (0.0, 0.13, 0.0), -90.0
    yaw = math.radians(toe)
    legs = {}
    for side, sign in SIDES:
        legs[side] = {'ankle': (0.1, lerp(0.92, 0.5, phase), sign * half), 'toe': (-math.cos(yaw), 0.0, sign * math.sin(yaw)),
                      'sole': (0.0, -1.0, 0.0), 'pole': (-1.0, 0.2, sign * math.sin(yaw))}
    hands = arms_of({side: (-0.2, 0.022, sign * 0.36) for side, sign in SIDES}, lambda sign: (0.0, 0.2, sign))
    for side in hands:
        hands[side]['palm'], hands[side]['fingers'] = (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)          # the palms lie flat on the floor
    s.figure({'pelvis': pelvis, 'lean': lean, 'head': 1.0, 'legs': legs, 'arms': hands})
    s.smith((0.03, lerp(0.92, 0.5, phase) + 0.1, 0.0))
    s.box((-0.85, 0.0, -0.3), (0.2, 0.03, 0.3), 'pad', bias=-0.9)
