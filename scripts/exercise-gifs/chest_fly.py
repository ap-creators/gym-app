"""Flyes (sheet rows 31-43): the arms swing at the shoulders with the elbows bent the same all the way, the hands meet in
front of the chest. Dumbbells on a bench, cables lying or seated between the towers of a crossover, the pec deck with
handles or with pads, the standing crossover from high, chest-level and low pulleys; the front raise with dumbbells."""
import math

from rig import add, sub, mul, dot, norm, perpendicular, lerp, lerp3, rep, within_reach, Body, planted, swing, SIDES
from chest_kit import (model_shoulder, arc, bent_reach, reach_along, fist, flat_bench, incline_bench, decline_bench, leg_hooks,
                       cable, d_handle, pulley, cable_crossover, cross_wheel, TOP, PAD, REACH_FIST, REACH_PALM)
from kit import weight_stack
from chest_press import bench_of, feet, hooked_legs, head_on_bench, DECLINE, DECLINE_BACK

BENDS = {'прямые': 8.0, 'слегка согнутые': 25.0, 'согнутые': 50.0}
# «Положение рук» asked: apart enough to read (8 / 25 came out 13-15 / 26-27 on the model, the two looked the same)
ARMS = {'прямые': 0.0, 'слегка согнутые': 45.0, 'согнутые': 50.0}
# review 4: 13-15 against 35 still looked alike in the loops; straight arms take a larger share of the reach (elbow ~10)
STRAIGHT_SHARE = 0.995


def share_of(bend, share):
    return STRAIGHT_SHARE if bend < 5.0 else share
ANGLES = {'15–20°': 18.0, '30–45°': 38.0}
KNEEL_HIPS = 0.485          # the hip joints over the floor kneeling on a mat with the thighs upright (legs_iso)


def bench_body(angle):
    """The body lying on a flat (0), inclined or declined (below 0) bench; its hips, and the hinge of an incline bench."""
    _, body, hips, hinge = bench_of({}, angle)
    return body, hips, hinge


def bench_legs(body, o, hips, angle):
    return hooked_legs(body) if angle < -1e-6 else feet(body, o, hips)


def bench_under(s, angle, hinge, body, joints):
    if angle < -1e-6:
        # the decline bench of the presses, the legs hooked under its rollers
        under = body.at(-0.12, -DECLINE_BACK)
        _, foot_x = decline_bench(s, (under[0], under[1]), angle)
        leg_hooks(s, joints, foot_x)
    elif hinge is None:
        flat_bench(s, -1.05, 0.2)
    else:
        incline_bench(s, hinge, angle)


def fly_hand(body, sign, phase, bend, deep=0.1):
    """A hand of a fly lying on a bench: from over the shoulder (the hands all but touch) out to the side and a little
    toward the feet, a little under the level of the shoulder joint (`deep`: less of a drop on a steep bench)."""
    shoulder = model_shoulder(body, sign)
    distance = lambda way: bent_reach(bend, reach_along(body, way)) * share_of(bend, 0.985)
    top = add(mul(body.front, 1.0), add(mul(body.spine, -0.06), (0.0, 0.0, -sign * 0.17)))
    low = add(mul(body.front, deep), add(mul(body.spine, -0.2), (0.0, 0.0, sign * 1.0)))
    return shoulder, arc(shoulder, top, low, phase, distance)


def fly_elbow(body, sign):
    """The elbows of a fly lying on a bench look out and down, never up."""
    return add(mul(body.front, -0.6), add(mul(body.spine, -0.25), (0.0, 0.0, sign * 0.7)))


def dumbbell_fly(s, t, o, angle=0.0):
    """Lying on a bench, a dumbbell in each hand, the palms toward each other: from over the chest out to the sides on a
    wide arc, the hands no lower than the bench."""
    bend = ARMS[o.get('Положение рук', 'слегка согнутые')]
    angle = ANGLES.get(o.get('Угол скамьи'), angle)
    phase = rep(t)
    body, hips, hinge = bench_body(angle)
    arms = {}
    for side, sign in SIDES:
        shoulder, hand = fly_hand(body, sign, phase, bend, 0.1 if angle < 30.0 else 0.2)
        rod = body.spine
        s.dumbbell(hand, rod, bias=sign * 0.2)
        arms[side] = fist(hand, rod, (0.0, 0.0, sign), fly_elbow(body, sign))
    joints = s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head_on_bench(body.lean),
                       'legs': bench_legs(body, o, hips, angle), 'arms': arms})
    bench_under(s, angle, hinge, body, joints)


# ---------------------------------------------------------------------------------------------- the crossover towers
TOWERS = 1.2                # the towers this far to each side of the middle
TOWER_TOP = 2.25


def tower(s, sign, x, wheel, pull, phase, top=TOWER_TOP, stack=1.6, behind=-0.28):
    """One tower of a crossover at x on the side `sign`: the column, its foot, the arm that carries the pulley at `wheel`
    (the cable leaves it along `pull`), the weight stack `behind` along x."""
    frame = s.fresh()
    z = sign * TOWERS
    s.beam((x, 0.03, z), (x, top, z), 0.08, mat='frame', obj=frame)
    s.beam((x - 0.35, 0.03, z), (x + 0.35, 0.03, z), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((x, wheel[1], z), wheel, 0.035, mat='frame', obj=frame)
    pulley(s, wheel, (-pull[2], 0.0, pull[0]) if abs(pull[2]) > 0.3 else (0.0, 0.0, 1.0), obj=frame)
    weight_stack(s, x + behind, z, 0.2 * phase, height=stack, wide=(1.0, 0.0, 0.0))


def towers_joined(s, x, top=TOWER_TOP):
    s.beam((x, top, -TOWERS), (x, top, TOWERS), 0.07, mat='frame', obj=s.fresh())


# Lying between low pulleys only: low towers (the figure is drawn larger), the pulley on a longer arm in from the column
# so that it stands clear of the stack; the far stack toward the feet (toward the head it stood behind the far arm and
# the far pulley), the near one toward the head (toward the feet it would stand before the figure).
LOW_TOP, LOW_STACK, LOW_ARM, LOW_BEHIND = 1.7, 1.3, 0.22, 0.3
LOW_PULLEY = 0.14           # the carriage at the bottom of the crossover rail (lying flyes)


def cable_hand(s, hand, shoulder, wheel, pole, rod=None, draw_cable=True, travel=None):
    """A D-handle in the hand on a cable from the pulley at `wheel`: the handle across the palm, as upright as it can be
    across the forearm (or square to the forearm along `rod`); the back of the hand toward the cable. Returns the arm,
    the pull and the handle's ring (`draw_cable` False: chest_kit.cable_crossover draws the cable)."""
    pull = norm(sub(wheel, hand))
    fore = norm(sub(hand, add(shoulder, mul(norm(sub(hand, shoulder)), 0.25))))
    rod = perpendicular(rod or (0.0, 1.0, 0.0), fore)
    # `travel`: the palm leads the hand along its arc (the back of the hand trails it): the grip stays the same on
    # the arm all the way (round 176: the back toward the cable rolled the hand 18-54 deg, up to 17 between frames)
    back = perpendicular(mul(travel, -1.0), rod) if travel is not None else perpendicular(pull, rod)
    ring = d_handle(s, hand, rod, pull)
    if draw_cable:
        cable(s, ring, wheel)
        return fist(hand, rod, back, pole), pull
    return fist(hand, rod, back, pole), pull, ring


def cable_fly(s, t, o, angle=0.0):
    """Lying on a bench between the towers of a crossover, a D-handle in each hand on a cable from a low pulley at the
    side: the same arc as the dumbbell fly, the palms toward each other, the cables pull out and down."""
    bend = ARMS[o.get('Положение рук', 'слегка согнутые')]
    angle = ANGLES.get(o.get('Угол скамьи'), angle)
    phase = rep(t)
    body, hips, hinge = bench_body(angle)
    x = model_shoulder(body, 1.0)[0]
    deep = 0.1 if angle < 30.0 else 0.2
    arms, cables = {}, {}
    for side, sign in SIDES:
        shoulder, hand = fly_hand(body, sign, phase, bend, deep)
        wheel = cross_wheel(x, sign, LOW_PULLEY)
        arms[side], pull, ring = cable_hand(s, hand, shoulder, wheel, fly_elbow(body, sign), body.spine, draw_cable=False)
        ends = [fly_hand(body, sign, p, bend, deep)[1] for p in (0.0, 1.0)]
        cables[sign] = {'height': LOW_PULLEY, 'ring': ring, 'hand': hand, 'rest': ends}
    cable_crossover(s, x, cables)
    joints = s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head_on_bench(body.lean),
                       'legs': bench_legs(body, o, hips, angle), 'arms': arms})
    bench_under(s, angle, hinge, body, joints)


SEAT_HIPS = 0.10            # sitting: the hip joints this far over the seat (pec deck, measured)
SEATED_FLY_X = 0.15


def seated_cable_fly(s, t, o):
    """Sitting upright on the end of a flat bench between the towers: from a high pulley the hands come down and together
    in front of the lower chest; from a low one forward and up to the upper chest."""
    bend = ARMS[o.get('Положение рук', 'слегка согнутые')]
    high = o.get('Положение блока', 'сверху') == 'сверху'
    phase = rep(t)
    hips = (0.0, TOP + SEAT_HIPS, 0.0)
    body = Body(hips, 3.0)
    distance = lambda way: bent_reach(bend, reach_along(body, way)) * share_of(bend, 0.98)
    # the towers in line with the middle of the sitter (knees included): at -0.05 the picture put him by the near tower
    x = SEATED_FLY_X
    arms, cables = {}, {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        if high:
            start, end, wheel_y = (0.25, 0.42, sign * 1.0), (0.95, -0.7, -sign * 0.1), 2.05
        else:
            start, end, wheel_y = (0.25, -0.5, sign * 1.0), (0.95, 0.4, -sign * 0.1), 0.14
        hand = arc(shoulder, start, end, phase, distance)
        wheel = cross_wheel(x, sign, wheel_y)
        travel = sub(arc(shoulder, start, end, min(1.0, phase + 0.01), distance), arc(shoulder, start, end, max(0.0, phase - 0.01), distance))
        arms[side], pull, ring = cable_hand(s, hand, shoulder, wheel, (-0.6, 0.1 if high else -0.4, sign * 0.8), draw_cable=False,
                                            travel=travel)
        ends = [arc(shoulder, start, end, p, distance) for p in (0.0, 1.0)]
        cables[sign] = {'height': wheel_y, 'ring': ring, 'hand': hand, 'rest': ends}
    cable_crossover(s, x, cables)
    flat_bench(s, -1.0, 0.22)
    s.figure({'pelvis': hips, 'lean': body.lean, 'head': 0.4,
              'legs': {side: {**planted(0.5, 0.2, sign, 10.0), 'pole': (1.0, 0.3, sign * 0.3)} for side, sign in SIDES},
              'arms': arms})


# ---------------------------------------------------------------------------------------------- the pec deck
# Sitting in a pec deck, on the model: the hip joints this far over the seat and in front of the back cushion.
DECK_SEAT = 0.10
DECK_BACK = 0.13            # rest=1: 0.14 left the back 8 mm off the cushion
DECK_AXIS = 0.6             # the axes of the levers this far over the shoulder joints


def pec_deck(s, t, o, pads=False):
    """Sitting upright, the back on the cushion, the hands on the handles at the height of the shoulders: the levers turn
    about axes over the shoulder joints and bring the handles together in front of the chest. Handles upright (palms
    toward each other) or level (palms down); `pads`: a padded roller on each lever lies against the front of the
    forearm and the forearm pushes it."""
    bend = ARMS[o.get('Положение рук', 'слегка согнутые')]
    down = o.get('Положение ладоней') == 'вниз'
    phase = rep(t)
    seat_top = 0.48
    pelvis = (0.0, seat_top + DECK_SEAT, 0.0)
    body = Body(pelvis, -4.0)
    # palms down the model's arm reaches further (the elbow bent 35-44 instead of 25 at 0.98)
    distance = lambda way: bent_reach(bend, reach_along(body, way)) * (1.0 if down else share_of(bend, 0.98))
    frame = s.fresh()
    arms = {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        # out to the side and a little back, then in front of the chest, the hands nearly together; a little under the shoulder
        start, end = (-0.25, -0.12, sign * 1.0), (1.0, -0.12, -sign * 0.2)
        hand = arc(shoulder, start, end, phase, distance)
        # the palm pushes the handle along its way round the axis: the back of the hand looks the other way
        radial = norm((hand[0] - shoulder[0], 0.0, hand[2] - shoulder[2]))
        ahead = (-radial[2] * sign, 0.0, radial[0] * sign)
        if dot(ahead, (1.0, 0.0, -sign)) < 0:
            ahead = mul(ahead, -1.0)
        pole = (-0.3, -1.0, sign * 0.5)
        # the top arm well over the head (at +0.42 it swept across the hair in the picture)
        axis = (shoulder[0], shoulder[1] + DECK_AXIS, shoulder[2])
        lever = s.fresh()
        if pads:
            arms[side] = pad_arm(s, body, sign, phase, axis, lever, o.get('Положение рук') == 'прямые', down)
        elif down:
            # a level handle along the way the hand goes, the back of the hand up; the lever comes down to its trailing end
            arms[side] = fist(hand, ahead, (0.0, 1.0, 0.0), pole)
            behind = add(hand, mul(ahead, -0.1))
            s.tube(behind, add(hand, mul(ahead, 0.06)), 0.016, 'knurl', obj=lever)
            corner = (behind[0], axis[1], behind[2])
            s.beam(behind, corner, 0.035, mat='prop', obj=lever)
        else:
            arms[side] = fist(hand, (0.0, 1.0, 0.0), mul(ahead, -1.0), pole)
            bottom, top = add(hand, (0.0, -0.075, 0.0)), add(hand, (0.0, 0.075, 0.0))
            s.tube(bottom, top, 0.016, 'knurl', obj=lever)
            corner = (hand[0], axis[1], hand[2])
            s.beam(top, corner, 0.035, mat='prop', obj=lever)
        if not pads:
            s.beam(corner, axis, 0.04, mat='prop', obj=lever)
        s.tube(add(axis, (0.0, -0.05, 0.0)), add(axis, (0.0, 0.06, 0.0)), 0.035, 'prop', obj=frame)
        s.beam(axis, (-0.33, axis[1], sign * 0.12), 0.05, mat='frame', obj=frame)
    # the seat and the back cushion on a column behind the athlete, the top beam that carries the axes
    s.pad((-0.05, seat_top - PAD, 0.0), (0.38, seat_top - PAD, 0.0), 0.19, PAD)
    back_x = body.at(0.3, -DECK_BACK)[0]
    s.pad((back_x - PAD, seat_top + 0.06, 0.0), (back_x - PAD + 0.04, seat_top + 0.72, 0.0), 0.16, PAD)
    column = -0.33
    s.beam((column, 0.03, 0.0), (column, 1.95, 0.0), 0.09, mat='frame', obj=frame)
    s.beam((column, 0.03, -0.35), (column, 0.03, 0.35), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((column - 0.45, 0.03, 0.0), (0.45, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((0.1, seat_top - 0.07, 0.0), (0.1, 0.03, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((0.1, seat_top - 0.07, 0.0), (column, seat_top - 0.07, 0.0), 0.06, mat='frame', obj=frame)
    s.beam((back_x - 0.08, seat_top + 0.4, 0.0), (column, seat_top + 0.4, 0.0), 0.05, mat='frame', obj=frame)
    weight_stack(s, column - 0.32, 0.0, 0.25 * phase, height=1.7, wide=(0.0, 0.0, 1.0))
    s.figure({'pelvis': pelvis, 'lean': body.lean, 'head': 1.0,
              'legs': {side: {**planted(0.5, 0.2, sign, 10.0), 'pole': (1.0, 0.3, sign * 0.3)} for side, sign in SIDES},
              'arms': arms})


PAD_R = 0.045               # the upright padded roller on a lever (row 39)
# the roller's face off the generator's forearm line: the model's forearm lies ~3 cm further back (measured from the
# solver's elbow and wrist: 0.04 left the roller's face 0.067-0.075 off the model's forearm line). Bent arms: at the
# elbow end and at the wrist end of the roller, which leans in with the forearm's taper (skin 0.052 -> 0.027 off the line)
PAD_FORE = (0.019, -0.005)
PAD_DOWN_BACK = 0.025       # the open hand over the roller pulled the wrist into it (1.7 cm): the hand that much back
PAD_DOWN_CURL = 3.0         # palms down (39-0-1): a fist (battery: 28 deg per joint; 1.5 read cupped, 2.4 a claw)
PAD_DOWN_SINK = 0.015       # the closed fist stood clear over the roller's top: it goes this much toward its palm, onto it
PAD_DOWN_THUMB = 30.0      # the thumb folded in over the fingers (battery: under 20 it lies straight along the forefinger)
PAD_WRIST = 0.025           # straight arms, the roller across the forearm by the wrist
PAD_DROP = 0.15             # the upper arm a little under level
# the arm's angle round the vertical through the shoulder, degrees from straight ahead out to its side: open (a little
# behind the side) and shut (the rollers all but touch in front of the chest)
PAD_SWING = {False: (95.0, -19.0), True: (90.0, -10.0)}
UPPER, FORE_WRIST, WRIST_FIST = 0.275, 0.231, 0.089   # the model's arm in generator metres: shoulder-elbow-wrist-fist


def pad_arm(s, body, sign, phase, axis, lever, straight, down):
    """The pec deck with pads: the lever turns about the upright axis over the shoulder and carries an upright roller that
    lies on the inner (pushing) side of the forearm. Bent: the upper arm out at the height of the shoulder, the forearm
    upright along the roller, «друг к другу» the fist round a short level grip at the top of the roller (palm toward the
    other hand), «вниз» the hand open over the top of the roller, palm turned down. Straight: the arm level, the roller
    across the forearm by the wrist, the hand open, palm toward the other hand or down."""
    shoulder = model_shoulder(body, sign)
    swing = math.radians(lerp(*PAD_SWING[straight], phase))
    radial = (math.cos(swing), 0.0, sign * math.sin(swing))
    travel = (math.sin(swing), 0.0, -sign * math.cos(swing))   # the way the roller goes as the arms close
    up = (0.0, 1.0, 0.0)
    if straight:
        way = norm(add(radial, (0.0, -0.05, 0.0)))
        # the open hand's reach (scan_miss holds a palm to REACH_PALM, without the collarbone's share in front)
        hand = add(shoulder, mul(way, min(STRAIGHT_SHARE * reach_along(body, way, REACH_PALM), REACH_PALM + 0.025)))
        palm = (0.0, -1.0, 0.0) if down else travel
        elbow = add(shoulder, mul(way, UPPER))
        wrist = sub(sub(hand, mul(way, 0.045)), mul(palm, 0.014))
        q = lerp3(elbow, wrist, 0.72)
        centre = add(q, mul(travel, PAD_WRIST + PAD_R))
        low, high = add(centre, (0.0, -0.12, 0.0)), add(centre, (0.0, 0.12, 0.0))
        arm = {'hand': hand, 'palm': palm, 'fingers': way, 'pole': (-0.3, -1.0, sign * 0.5), 'curl': 0.5, 'open': True,
               'placed': True}
        post = high
    else:
        elbow = add(shoulder, mul(norm(add(radial, (0.0, -PAD_DROP, 0.0))), UPPER))
        wrist = add(elbow, mul(up, FORE_WRIST))
        low = add(elbow, add(mul(travel, PAD_FORE[0] + PAD_R), (0.0, 0.05, 0.0)))
        high = add(elbow, add(mul(travel, PAD_FORE[1] + PAD_R), (0.0, FORE_WRIST - 0.02, 0.0)))
        if down:
            palm, fingers = norm(add(mul(up, -1.0), travel)), norm(add(up, travel))
            hand = add(add(add(wrist, mul(fingers, 0.045)), mul(palm, 0.014 + PAD_DOWN_SINK)), mul(travel, -PAD_DOWN_BACK))
            pole = sub(elbow, lerp3(shoulder, hand, 0.5))
            arm = {'hand': hand, 'palm': palm, 'fingers': fingers, 'pole': pole, 'curl': 0.6, 'open': True, 'placed': True}
            # round 194 (39-0-1, «пусть пальцы будут статичны и чуть сжаты в кулак»): a loose half-fist over the top of the
            # roller, the same in every frame; battery bends the right hand's fingers back for a positive curl
            arm.update({'curl': -sign * PAD_DOWN_CURL, 'thumb': PAD_DOWN_THUMB})
        else:
            hand = add(elbow, mul(up, FORE_WRIST + WRIST_FIST))
            pole = sub(elbow, lerp3(shoulder, hand, 0.5))
            arm = fist(hand, radial, mul(travel, -1.0), pole)
        # the upright of the lever stands just outside the roller, clear of the hand
        post = add(low, mul(radial, 0.08))
        s.beam(low, post, 0.03, mat='prop', obj=lever)
        s.beam(high, (post[0], high[1], post[2]), 0.03, mat='prop', obj=lever)
        if not down:
            # the grip through the fist out to the upright
            out = add(hand, mul(radial, 0.08))
            s.tube(add(hand, mul(radial, -0.055)), out, 0.016, 'knurl', obj=lever)
            s.beam(out, (post[0], out[1], post[2]), 0.025, mat='prop', obj=lever)
    s.tube(low, high, PAD_R, 'pad', obj=lever)
    corner = (post[0], axis[1], post[2])
    s.beam(post, corner, 0.035, mat='prop', obj=lever)
    s.beam(corner, axis, 0.04, mat='prop', obj=lever)
    return arm


# ---------------------------------------------------------------------------------------------- the standing crossover
# The way of the hands (from, to; out to the side for the right arm) and the height of the pulleys: from high pulleys down
# and together in front of the lower chest, at the height of the chest straight in, from low pulleys forward and up.
PATHS = {'high': ((0.25, 0.42, 1.0), (0.95, -0.75, -0.1), 2.05, 14.0),
         'mid': ((0.12, 0.02, 1.0), (1.0, -0.12, -0.12), None, 8.0),
         'low': ((0.25, -0.55, 1.0), (0.9, 0.45, -0.1), 0.14, 4.0)}


CROSS_X = -0.05             # the line of the crossover's towers for the standing rows


def crossover(s, t, o, high=True, path=None):
    """Standing between the two towers of a crossover in a split stance, or kneeling on a mat between them: the handles
    come from the pulleys out at the sides together in front of the chest (high: down to the lower chest)."""
    path = path or ('high' if high else 'low')
    start, end, wheel_y, lean = PATHS[path]
    bend = BENDS['слегка согнутые']
    phase = rep(t)
    kneel = o.get('Положение тела') == 'на коленях'
    if kneel:
        lean, hips = 8.0, (0.0, KNEEL_HIPS, 0.0)
        legs = {side: swing(Body(hips, lean).hip(sign), 0.0, 90.0, sign, point=90.0) for side, sign in SIDES}
        s.box((-0.62, 0.0, -0.4), (0.3, 0.012, 0.4), 'pad')
    else:
        legs = {'l': {**planted(0.3, 0.14, -1.0, 8.0), 'pole': (1.0, 0.2, -0.2)},
                'r': {**planted(-0.28, 0.13, 1.0, 12.0, 0.06), 'pole': (1.0, 0.1, 0.2)}}
        hips = within_reach((0.0, 0.92, 0.0), [(legs['l'], -1.0), (legs['r'], 1.0)])
    body = Body(hips, lean)
    distance = lambda way: bent_reach(bend, reach_along(body, way)) * 0.98
    x = CROSS_X
    if wheel_y is None:
        wheel_y = model_shoulder(body, 1.0)[1] - 0.05
    arms, cables = {}, {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        way = lambda p: arc(shoulder, (start[0], start[1], sign * start[2]), (end[0], end[1], sign * end[2]), p, distance)
        hand = way(phase)
        wheel = cross_wheel(x, sign, wheel_y)
        travel = sub(way(min(1.0, phase + 0.01)), way(max(0.0, phase - 0.01)))
        arms[side], pull, ring = cable_hand(s, hand, shoulder, wheel, (-0.6, 0.1, sign * 0.8), draw_cable=False, travel=travel)
        cables[sign] = {'height': wheel_y, 'ring': ring, 'hand': hand, 'rest': [way(0.0), way(1.0)]}
    cable_crossover(s, x, cables)
    s.figure({'pelvis': hips, 'lean': lean, 'head': 0.4, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- the front raise
FRONT_RAISE_IN = 0.15        # the hands come this much together on the way up (in front of the chest at the top)


def front_raise(s, t, o):
    """Standing, a dumbbell in each hand in front of the thighs, underhand (round 191: «выполняется на грудные мышцы, хват
    обратный»; the palms forward at the bottom, up at the top, the whole loop): both arms, the elbows soft and tucked,
    go up in front and a little together to the height of the shoulders and back down."""
    phase = rep(t)
    legs = {side: {**planted(0.0, 0.13, sign, 8.0), 'pole': (1.0, 0.2, sign * 0.2)} for side, sign in SIDES}
    hips = within_reach((0.0, 0.95, 0.0), [(legs['l'], -1.0), (legs['r'], 1.0)])
    body = Body(hips, 2.0)
    # a hanging arm reaches further than the kit says (elbow bent 43 at 0.98 of it, 30 held in front): the shoulder sinks
    distance = lambda way: bent_reach(15.0, reach_along(body, way) + 0.005 + 0.024 * max(0.0, -dot(way, body.spine)))
    arms = {}
    for side, sign in SIDES:
        shoulder = model_shoulder(body, sign)
        hand = arc(shoulder, (0.32, -1.0, 0.0), (1.0, 0.0, -sign * FRONT_RAISE_IN), phase, distance)
        way = norm(sub(hand, shoulder))
        rod = (0.0, 0.0, 1.0)
        back = norm((way[1], -way[0], 0.0))          # underhand: the back of the hand back, then down (the palm up)
        s.dumbbell(hand, rod, bias=sign * 0.2)
        arms[side] = fist(hand, rod, back, add(back, (0.0, 0.0, sign * 0.25)))   # the elbow down and back, a little out
    s.figure({'pelvis': hips, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms, 'tight_delts': True})


# The pec deck from nearer the side: at yaw 52 the near lever (the handle and the bar up to the axis) crossed the face
# and the chest at the end of the squeeze.
DECK_VIEW = (25.0, 20.0)
# the pads (39): more from the front, the upright rollers beside the forearms read in the open position
DECK_PAD_VIEW = (42.0, 15.0)

CLIPS = {
    31: (dumbbell_fly, {}, (56.0, 30.0)),
    32: (cable_fly, {}, (48.0, 20.0, 1.35)),       # third number: the frame fitted to what is below it (m), the tower tops run out; round 176: lower and more side-on, the figure larger in the full-size crossover
    33: (dumbbell_fly, {}, (38.0, 15.0)),          # more side-on: the bench angle reads true (at 56 the 18° back read ~30°)
    34: (cable_fly, {}, (45.0, 15.0, 1.6)),
    35: (dumbbell_fly, {'angle': DECLINE}, (50.0, 40.0)),   # higher, more from the feet: the near dumbbell clear of the head end of the bench
    36: (cable_fly, {'angle': DECLINE}, (55.0, 20.0, 1.35)),   # round 176: the full-size crossover made the figure tiny from 35:30
    37: (seated_cable_fly, {}, (54.0, 10.0)),
    38: (pec_deck, {}, DECK_VIEW),
    39: (pec_deck, {'pads': True}, DECK_PAD_VIEW),
    40: (crossover, {'high': True}, (54.0, 10.0)),
    41: (crossover, {'path': 'mid'}, (54.0, 10.0)),
    42: (crossover, {'path': 'low'}, (54.0, 10.0)),
    43: (front_raise, {}, (40.0, 8.0)),
}
