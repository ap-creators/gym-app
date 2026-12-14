"""Pullovers (sheet rows 45-48): the arms, their elbows bent a little and the same all the way, swing at the shoulders
in an arc. Lying along a flat bench with one dumbbell in both hands, from over the chest back behind the head; standing
at the high pulley of a crossover with a straight bar, a rope or a D-handle, from eye level down to the thighs; sitting
in the Hammer pullover machine, its levers turning about the line of the shoulders, from over the head down in front.

Lying «верхней частью спины на скамью» with the legs raised is only possible lengthwise on the bench, so both leg
options lie along it with the head at its end: the dumbbell goes past the end of the bench behind the head."""
import math

from rig import add, sub, mul, dot, norm, lerp, rep, within_reach, perpendicular, Body, planted, SIDES
from chest_kit import (model_shoulder, arc, bent_reach, reach_along, fist, flat_bench, cable, d_handle, pulley, lever_arm,
                       lever_frame, SHOULDER_UP, SHOULDER_FRONT, SHOULDER_SIDE, PAD, TOP, REACH_FIST, REACH_PALM)
from chest_press import lying, feet, head_on_bench, FLAT_HIPS
from chest_fly import cable_hand
from back_kit import crossover as cable_crossover, CROSS_HALF, CROSS_RAIL, CROSS_WHEEL
from back_pulldown import turned
from back_pullup import fill_arm, FILL_LEVEL
PULLOVER_BULGE = 0.0             # battery 'bulge' at the start (pass 8/9 1.0, W/w-195-S/STATE.md); pass 10: off
PULLOVER_WING = 0.0              # battery 'wing' at the start (pass 10 1.0); both 0 = pass 4. Round 220 (owner: «зона руки
                                 # расширяется максимально неестественно - убрать расширение руки и сделать все естественно»): off
PULLOVER_FILL = False            # pass 11: the pass-4 'fill' is dropped from the poses (True = keep, as pass 4-10)
PULLOVER_ROOT = 0.4              # round 220: battery 'root' on the right arm, every frame (the armpit side only)
BULGE_FADE = (0.003, 0.737)      # fill fade k: bulge 0 at or below, full at or above (f3 k = .737, f6 k = .0033)


# ---------------------------------------------------------------------------------------------- dumbbell on a bench
# Both fists side by side on the handle of the dumbbell, which lies across like a short bar (the owner: the open palms
# under the upper plate came out as wrung arms, wrists bent 104). The handle is longer than the kit's to take two fists.
DB_BEND = 25.0              # the elbows bent this much, kept
DB_HALF = 0.06              # the fists either side of the middle of the handle
DB_PLATE = 0.085            # a heavier dumbbell than the kit's: one is held in both hands
DB_INNER = 0.14             # the plates from here out along the handle: a bare stretch beside each fist (0.115 read short)
BENCH_END = -0.78           # the head end of the bench: the head lies on it, the dumbbell goes down past it
DB_SHRUG = (0.055, 0.08, 0.0)    # the collarbone takes the model's shoulder toward the hands, over the chest (debug: the
                                 # joint 0.10 up) and behind the head; and this much more half way (debug: 0.005 at the
                                 # top bent the elbows 51, a 0.045 bulge half way left them 12)
HOLD = 'across'            # 'cup': the classic hold under the upper plate; 'across': two fists on a long handle
CUP_TILT = 30.0             # over the chest the handle this far off the arms' line (the wrists bend back the rest of 90)
CUP_HALF = 0.045            # the palms either side of the handle
CUP_HANDLE = 0.15           # from the palms down the handle to the lower plate


def pullover_dumbbell(s, centre):
    """One dumbbell across: a long handle and a plate at each end."""
    across = (0.0, 0.0, 1.0)
    obj = s.tube(add(centre, mul(across, -DB_INNER - 0.01)), add(centre, mul(across, DB_INNER + 0.01)), 0.014, 'knurl')
    for sign in (1.0, -1.0):
        s.tube(add(centre, mul(across, sign * DB_INNER)), add(centre, mul(across, sign * (DB_INNER + 0.055))), DB_PLATE, 'plate', obj=obj)
        s.tube(add(centre, mul(across, sign * (DB_INNER + 0.055))), add(centre, mul(across, sign * (DB_INNER + 0.058))),
               DB_PLATE - 0.014, 'plate_face', obj=obj)
    return obj


def dumbbell(s, t, o):
    """Lying along a flat bench, the head at its end, one dumbbell across in both fists, overhand: from over the chest
    back in an arc behind the head until the upper arms are in line with the trunk (palms up there)."""
    phase = rep(t)
    hips = (0.0, TOP + FLAT_HIPS)
    body, _ = lying(0.0, hips)
    middle = body.at(SHOULDER_UP, SHOULDER_FRONT)
    shrug = lerp(DB_SHRUG[0], DB_SHRUG[1], phase) + DB_SHRUG[2] * math.sin(math.pi * phase)
    out = SHOULDER_SIDE - DB_HALF
    top = add(body.front, mul(body.spine, -0.15))          # over the chest
    # behind the head, the dumbbell level with the head, not lower (muscleandstrength, healthline): a little over the trunk line
    low = add(body.spine, mul(body.front, 0.2))
    reach = lambda way: bent_reach(DB_BEND, reach_along(body, way)) * 0.98 + shrug
    way = norm(add(mul(top, 1.0 - phase), mul(low, phase)))
    grip = arc(middle, top, low, phase, math.sqrt(reach(way) ** 2 - out * out))
    arm_way = norm(sub(grip, middle))
    back = overhand(arm_way)                                # toward the head over the chest, toward the floor behind it
    # the elbows look toward the feet over the chest and up at the ceiling behind the head, and a little out
    toward = norm(add(mul(body.spine, -(1.0 - phase)), mul(body.front, 0.3 + phase)))
    arms = {}
    if HOLD == 'cup':
        cupped(s, body, middle, top, low, phase, shrug, toward, arms)
        legs = feet(body, {'Опора ногами': 'нет'} if o.get('Положение ног') == 'подняты' else {}, hips)
        s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head_on_bench(body.lean), 'legs': legs, 'arms': arms})
        flat_bench(s, BENCH_END, 0.25)
        return
    for side, sign in SIDES:
        hand = (grip[0], grip[1], sign * DB_HALF)
        arms[side] = fist(hand, (0.0, 0.0, 1.0), back, add(toward, (0.0, 0.0, sign * 0.5)), shrug=shrug)
    pullover_dumbbell(s, (grip[0], grip[1], 0.0))
    legs = feet(body, {'Опора ногами': 'нет'} if o.get('Положение ног') == 'подняты' else {}, hips)
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': head_on_bench(body.lean), 'legs': legs, 'arms': arms})
    flat_bench(s, BENCH_END, 0.25)


def cupped(s, body, middle, top, low, phase, shrug, toward, arms):
    """The classic hold: the dumbbell upright, both palms flat under the inner face of its upper plate, side by side, the
    handle between the thumbs. Behind the head it hangs (the handle square to the arms, the wrists straight, palms up);
    over the chest it leans its upper plate toward the feet by CUP_TILT off the arms' line, so the wrists bend back only
    90 - CUP_TILT (upright, palms flat, they bent 104 and wrung the forearms)."""
    out = SHOULDER_SIDE - CUP_HALF
    reach = lambda way: bent_reach(DB_BEND, reach_along(body, way, REACH_PALM)) * 0.98 + shrug
    way = norm(add(mul(top, 1.0 - phase), mul(low, phase)))
    grip = arc(middle, top, low, phase, math.sqrt(reach(way) ** 2 - out * out))
    arm_way = norm(sub(grip, middle))
    perp = norm((arm_way[1], -arm_way[0], 0.0))             # square to the arms in their plane: up behind the head
    tilt = math.radians(lerp(CUP_TILT, 90.0, phase))
    axis = add(mul(arm_way, math.cos(tilt)), mul(perp, math.sin(tilt)))     # the handle, toward the upper plate
    fingers = add(mul(arm_way, math.sin(tilt)), mul(perp, -math.cos(tilt)))  # along the plate, on from the forearm
    for side, sign in SIDES:
        hand = add(grip, (0.0, 0.0, sign * CUP_HALF))
        arms[side] = {'hand': hand, 'palm': axis, 'fingers': fingers, 'curl': 0.4, 'placed': True, 'shrug': shrug,
                      'pole': add(toward, (0.0, 0.0, sign * 0.5))}
    obj = s.tube(add(grip, mul(axis, 0.005)), add(grip, mul(axis, -CUP_HANDLE)), 0.016, 'knurl')
    for start, end in ((0.005, 0.06), (-CUP_HANDLE, -CUP_HANDLE - 0.055)):
        s.tube(add(grip, mul(axis, start)), add(grip, mul(axis, end)), DB_PLATE, 'plate', obj=obj)


# ---------------------------------------------------------------------------------------------- at the high pulley
LEANS = {'в наклоне': 35.0, 'стоя': 7.0}
CABLE_BEND = 15.0
CABLE_MORE = 0.035          # debug: elbows 30-44 without it (the collarbone draws the shoulder after the arm)
# the way of the hands (world, in the plane of the arm): from about eye level in front down to the thighs
PATHS = {'в наклоне': ((0.92, 0.3), (-0.22, -1.0)), 'стоя': ((0.8, 0.5), (0.22, -1.0))}
WHEEL = {'в наклоне': (0.96, 2.0), 'стоя': (0.76, 2.05)}
TOWER_TOP = 2.25
ROPE = 0.0145               # the rope's radius: what battery.py closes a fist round
ROPE_TOP = 0.065            # the rope leaves the fist this far up from its middle, past the thumb
ROPE_SPREAD = (0.125, 0.125)    # the hands off the middle line, start and bottom: the rope ends 0.25 apart all the way, a
                                 # deep V (wider at the bottom the V went flat and read as the bar, round 188)
IDLE_HEIGHT = 1.6
# owner, 46 / 48: «крепление рук в 1 фазе слишком узкое» - with the arms up toward the pulley the collarbone stayed at
# 9 deg (debug TWISTS) while the arm rose ~105: the upper arm thinned where it meets the trunk. The collarbone raises the
# shoulder joint PULL_LIFT up the spine at the start (arm key 'lift', as the pull-up hang of R1), fading to 0 at the
# thighs; the arc of the hands is drawn from that raised shoulder, so the elbows keep their bend
PULL_LIFT = 0.04
LIFT_KEY = 1.0
ONE_TURN = 20.0
# Second pass (review 192: «крепление рук в 1 фазе слишком узкое», the trapezius bulging at the neck, 48-1 worst): at
# the start the arms stood 143 deg (leaning) / 129 (standing) off the trunk's down, the rope and D-handle hands 4-6 cm
# inside the shoulders: the arm left the body by the neck. Now the start is lower and at shoulder width - about 120 off
# the trunk for all - and the shoulder lift smaller (0.06 raised the joint toward the ears); the arc runs evenly from
# that start to the old bottom (the range ~20 / 9 deg shorter at the top).
START_DROP = {'в наклоне': 22.0, 'стоя': 9.0}    # degrees the start direction is turned down from the path's top
ROPE_START = 0.17           # the rope hands at the start, off the middle line (shoulder-wide), to ROPE_SPREAD at the bottom
ONE_START = 0.02            # the D-handle hand at the start, off the shoulder outward (the path's top had it 0.05 in)


def low_top(top, position, inward):
    """The start direction: the path's top turned down START_DROP in the side plane, `inward` across."""
    a = math.atan2(top[1], top[0]) - math.radians(START_DROP[position])
    size = math.hypot(top[0], top[1])
    return (size * math.cos(a), size * math.sin(a), inward)


def started(shoulder, top, bottom, phase, distance, start):
    """The hand on the arc from `start` (the lowered top) to `bottom`, evenly. (Joining the old arc by START_SPAN made
    the hands rise first and stall at the start: the old arc was above the new start until a fifth of the way.)"""
    return arc(shoulder, start, bottom, phase, distance)


def lift_toward(body, shoulder, hand, lift):
    """Arm key 'shrug' for blender/scan_miss.py (battery ignores it): how far the raised shoulder came toward the hand."""
    return max(0.0, lift * dot(body.spine, norm(sub(hand, shoulder))))


def one_tower(s, wheel, z, ring, rest):
    """The real-size crossover of back_kit (round 188), its tower +1 straight ahead with the carriage at the high pulley,
    the cable to `ring`; the picked plates rise as the hands go away from the pulley (`rest`: where they set down)."""
    at = (wheel[0] - (CROSS_HALF - CROSS_RAIL - CROSS_WHEEL), z)
    # the tower behind is idle with its carriage up and the handle hanging from it (left low, the kit's idle handle hung
    # under the floor, round 188)
    cable_crossover(s, {1.0: {'height': wheel[1], 'end': ring, 'rest': rest}, -1.0: {'height': IDLE_HEIGHT, 'end': None}},
                    at=at, turn=90.0, chin_bar=False)


def standing(lean):
    """Feet hip-width, the knees soft; leaning: the hips back, the back flat."""
    legs = {side: {**planted(0.04, 0.13, sign, 8.0), 'pole': (1.0, 0.2, sign * 0.2)} for side, sign in SIDES}
    hips = within_reach((-0.13 if lean > 20.0 else -0.02, 0.93, 0.0), [(legs['l'], -1.0), (legs['r'], 1.0)])
    return legs, Body(hips, lean)


def overhand(way):
    """The back of the hand square to the arm, up and forward: palms down in front, toward the thighs at the bottom."""
    return norm((-way[1], way[0], 0.0))


def crossover(s, t, o):
    """Facing the high pulley, both hands on a short straight bar (overhand, shoulder-wide) or on the ends of a rope
    (palms toward each other, pulled apart beside the hips at the bottom): from eye level down to the thighs."""
    position = o.get('Положение корпуса', 'в наклоне')
    rope = o.get('Рукоять') == 'канат'
    phase = rep(t)
    lift = PULL_LIFT * (1.0 - phase)
    legs, body = standing(LEANS[position])
    distance = lambda way: bent_reach(CABLE_BEND, reach_along(body, way)) * 0.98 + CABLE_MORE
    (tx, ty), (bx, by) = PATHS[position]
    wheel = (WHEEL[position][0], WHEEL[position][1], 0.0)
    arms, hands = {}, {}
    for side, sign in SIDES:
        shoulder = add(model_shoulder(body, sign), mul(body.spine, lift))
        # the rope ends well apart from the start and wider at the bottom (round 188: the rope read as the bar at phone size)
        spread = lerp(ROPE_SPREAD[0], ROPE_SPREAD[1], math.sin(0.5 * math.pi * phase)) if rope else 0.2
        if rope:
            spread = lerp(ROPE_START, ROPE_SPREAD[1], math.sin(0.5 * math.pi * phase))
        inward = (spread - SHOULDER_SIDE) * sign
        hand = started(shoulder, (tx, ty, inward), (bx, by, inward), phase, distance, low_top((tx, ty), position, inward))
        hand = (hand[0], hand[1], sign * spread)
        hands[side] = hand
        way = norm(sub(hand, shoulder))
        if rope:
            # the rope end upright in the fist, square to the forearm. Made square from the trunk's up, not the world's: with
            # the forearm hanging at the bottom the world's up turned from forward to back (the fist flipped over, forearm
            # turned 101 in the draft loop); the trunk's up keeps the rope forward-up there, toward the pulley
            fore = norm(sub(hand, add(shoulder, mul(way, 0.25))))
            rod = norm(sub(body.spine, mul(fore, dot(body.spine, fore))))
            arms[side] = fist(hand, rod, (0.0, 0.0, sign), (-0.4, -0.6, sign * 0.7), lift=LIFT_KEY * lift, shrug=lift_toward(body, shoulder, hand, lift))
        else:
            arms[side] = fist(hand, (0.0, 0.0, 1.0), overhand(way), (-0.4, -0.6, sign * 0.7), lift=LIFT_KEY * lift, shrug=lift_toward(body, shoulder, hand, lift))
    # issue 195 («крепление правой руки к телу очень маленькое», 46-1-0 and 46-1-1): the shoulder keeps its volume near the
    # start, where the arm is overhead-forward (battery.fill_shoulders; package S, W/w-195-S/STATE.md). Standing only
    if position == 'стоя':
        fill_arm(arms['r'], phase, FILL_LEVEL['pullover'])   # above 1: also swells the back of the armpit (review 195)
        # pass 8 (review r10: still a narrow waist between trap and lat): the shaped lat - teres - rear deltoid fan
        # (battery 'bulge'); pass 9: its own fade, full while the fill's fade k >= BULGE_FADE[1] (through f3), smoothstep
        # to 0 at BULGE_FADE[0] (frames 0..6: 1 1 1 1 .62 .10 0); the left arm is hidden from the app camera
        bulge_k = (arms['r'].get('fill') or 0.0) / FILL_LEVEL['pullover']
        bulge_s = min(1.0, max(0.0, (bulge_k - BULGE_FADE[0]) / (BULGE_FADE[1] - BULGE_FADE[0])))
        # pass 10 (review r12: the bulge only slid a grey roll over the lat, the outline did not move): battery 'wing' moves
        # the lower outline of the arm root out in the picture plane, same fade; the bulge is off (PULLOVER_BULGE 0)
        for key, level in (('bulge', PULLOVER_BULGE), ('wing', PULLOVER_WING)):
            if round(level * bulge_s * bulge_s * (3.0 - 2.0 * bulge_s), 4) > 0.0:
                arms['r'][key] = round(level * bulge_s * bulge_s * (3.0 - 2.0 * bulge_s), 4)
        # pass 11 (review r14): the pass-4 'fill' (volume-keeping blend) is what lays the flat grey band over the lat's top;
        # without it the lat's red rises into the armpit with the wing. The fill only drove the fade above.
        if not PULLOVER_FILL:
            arms['r'].pop('fill', None)
        # round 220 (owner: «крепление рук к телу ... только за счет крепления в подмышке (широчайшей)»; on 46-1 «убрать
        # расширение руки»): no wing; the same armpit-side blend as the pull-up hangs (battery root_asked), the same key in
        # every frame (0.4: as much as at the hang's 4-0 start; its effect fades by itself as the arm comes down)
        if PULLOVER_ROOT:
            arms['r']['root'] = PULLOVER_ROOT
    middle = mul(add(hands['r'], hands['l']), 0.5)
    pull = norm(sub(wheel, middle))
    if rope:
        strand = 0.32
        apart = abs(hands['r'][2])
        ring = add(middle, mul(pull, math.sqrt(max(0.01, strand * strand - apart * apart))))
        for side, sign in SIDES:
            # the rope as thick as what the hand closes round (0.011 left the fingers off it: they read as open), out of the
            # fist above the thumb and on to the ring; its knob right under the little finger (it hung 2 cm below the fist)
            # review 192: grey and rigid with grey ends the rope read as a V-handle; now a dark rope with black rubber
            # end knobs under the fists, from a steel clip on the cable
            rod = norm(arms[side]['grip'][0])
            top = add(hands[side], mul(rod, ROPE_TOP))
            s.rod(ring, top, ROPE + 0.002, 'pad')
            s.rod(top, add(hands[side], mul(rod, -0.05)), ROPE, 'pad')
            s.capsule(add(hands[side], mul(rod, -0.068)), add(hands[side], mul(rod, -0.076)), 0.025, 'pad')
        s.capsule(ring, add(ring, mul(pull, 0.035)), 0.011, 'steel')
    else:
        bar = s.fresh()
        s.tube(add(middle, (0.0, 0.0, -0.27)), add(middle, (0.0, 0.0, 0.27)), 0.0145, 'knurl', obj=bar)
        ring = add(middle, mul(pull, 0.05))
        s.tube(middle, ring, 0.012, 'prop', obj=bar)
    start = started(add(model_shoulder(body, 1.0), mul(body.spine, PULL_LIFT)), (tx, ty, 0.0), (bx, by, 0.0), 0.0, distance,
                    low_top((tx, ty), position, 0.0))
    one_tower(s, wheel, 0.0, ring, (start[0], start[1], 0.0))
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


def one_arm(s, t, o):
    """One D-handle in the right hand, overhand, the same arc down beside the hip; the left hand on the hip."""
    position = o.get('Положение корпуса', 'в наклоне')
    phase = rep(t)
    legs, body = standing(LEANS[position])
    distance = lambda way: bent_reach(CABLE_BEND, reach_along(body, way)) * 0.98 + CABLE_MORE
    (tx, ty), (bx, by) = PATHS[position]
    lift = PULL_LIFT * (1.0 - phase)
    base = model_shoulder(body, 1.0)
    shoulder = add(base, mul(body.spine, lift))
    hand = started(shoulder, (tx, ty, -0.05), (bx, by, 0.12), phase, distance, low_top((tx, ty), position, ONE_START))
    z = shoulder[2]
    wheel = (WHEEL[position][0], WHEEL[position][1], z)
    arms = {}
    pull = norm(sub(wheel, hand))
    fore = norm(sub(hand, add(shoulder, mul(norm(sub(hand, shoulder)), 0.25))))
    rod = perpendicular((0.0, 0.0, 1.0), fore)
    ring = d_handle(s, hand, rod, pull)
    # the start wanted the elbow turned 20 (draft CHOICE 20 at frame 0, evened over the loop): the pole turned that much
    # about the shoulder-hand line there, fading out over the first quarter of the way
    pole = turned((-0.4, -0.6, 0.7), shoulder, hand, ONE_TURN * max(0.0, 1.0 - phase / 0.25))
    arms['r'] = fist(hand, rod, perpendicular(pull, rod), pole, lift=LIFT_KEY * lift, shrug=lift_toward(body, shoulder, hand, lift))
    # the free hand rests on the side of the hip, the fingers forward and down
    arms['l'] = {'hand': body.at(0.1, 0.03, -0.215), 'palm': (0.0, 0.0, 1.0),
                 'fingers': add(mul(body.front, 0.6), mul(body.spine, -0.8)), 'pole': (-1.0, 0.0, -0.6), 'curl': 0.5,
                 'placed': True}
    one_tower(s, wheel, z, ring, started(add(base, mul(body.spine, PULL_LIFT)), (tx, ty, -0.05), (bx, by, 0.12), 0.0, distance,
                                         low_top((tx, ty), position, ONE_START)))
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 0.4, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- the Hammer machine
# The pullover machine (exrx.net «Lever Pullover»): the movement arm turns about an axle in line with the shoulder joints,
# the elbows lie on its pads, the hands rest on its crossbar behind the head; the upper arms swing from up beside the
# head down to the midsection, the elbows bent ~90 and kept.
SEAT_TOP = 0.48
SEAT_HIPS = 0.10            # the hip joints over the seat (the pec deck's)
BACK_PAD = 0.08             # the back cushion's face behind the spine line (rest=1: 0.13 of the pec deck left 8 cm)
HAMMER_LEAN = -8.0
LEVER_Z = 0.36              # the movement arm's side bars, outside the shoulders
UPPER = 0.285               # the model's upper arm (debug ARM lengths), and from the elbow to the middle of the fist
FORE = 0.32
BAR_HALF = 0.13             # the hands on the crossbar
ELBOW_PAD = 0.075           # from the line of the upper arm to the middle of its pad, on the side the arm pushes
# the start, the upper arm (along the spine, forward): straight up beside the head (0.97, 0.12) stretched the model's
# shoulders into a web of skin toward the pads and hid the arms behind the pads and the head
HAMMER_TOP = (0.7, 0.71)
HAMMER_LOW = (0.6, -0.8)    # the far point, (forward, along the spine): the bar at the upper belly
LIFT_UP = (0.10, 0.085)     # the model's shoulder joint over the kit's point, up the spine: a + b * (upper arm . spine)
LIFT_FWD = (0.025, -0.045)  # and forward
HAND_ROLL = 180.0           # the palms up on the crossbar (palms down: the forearm 35 past its turn at the start)
ELBOW_SHIFT = (-0.045, 0.027)
HORN = 0.36                 # the plate horn this far from the axle, away from the elbows (x the elbow's distance)
TOWER_Z = 0.52              # the frame's towers, outside the movement arm (LEVER_Z) and inside the horn arms
HORN_Z = 0.62               # the horn arms on the axle outside the towers
HORN_TURN = 50.0            # the horn this far round from straight away from the elbows, toward the floor: at the end
                            # of the pull the plate stands back and low, not up behind the head


def turn90(v, body):
    """`v` (in the plane of the trunk's front and spine) turned a quarter round toward the back: up -> back."""
    f, u = dot(v, body.front), dot(v, body.spine)
    return norm(add(mul(body.front, -u), mul(body.spine, f)))


def hammer_upper(body, phase):
    """The upper arm's direction: from up in front of the head down to the far point, evenly."""
    top = norm(add(mul(body.spine, HAMMER_TOP[0]), mul(body.front, HAMMER_TOP[1])))
    low = norm(add(mul(body.front, HAMMER_LOW[0]), mul(body.spine, HAMMER_LOW[1])))
    a = math.acos(max(-1.0, min(1.0, dot(top, low))))
    k = math.sin(a)
    return norm(add(mul(top, math.sin((1.0 - phase) * a) / k), mul(low, math.sin(phase * a) / k)))


def lifted_shoulder(body, sign, upper):
    """The model's shoulder joint with the elbow on the pad: up the spine and forward of the kit's point by what the
    collarbone takes, linear in how far up the upper arm points (debug ARM, upper arm 0.7 up: 0.16 up; 0.8 down: 0.03)."""
    u = dot(upper, body.spine)
    return add(add(model_shoulder(body, sign), mul(body.spine, LIFT_UP[0] + LIFT_UP[1] * u)),
               mul(body.front, LIFT_FWD[0] + LIFT_FWD[1] * u))


def elbow_centre(body, sign):
    """The centre of the circle through the elbow at the start, half way and the far point (the lever's axle)."""
    (ax, ay), (bx, by), (cx, cy) = [add(lifted_shoulder(body, sign, u), mul(u, UPPER))[:2]
                                    for u in (hammer_upper(body, p) for p in (0.0, 0.5, 1.0))]
    d = 2.0 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return (ux, uy, 0.0)


def hammer(s, t, o):
    """Sitting, the back on the cushion, the elbows on the pads of the movement arm, the hands on its crossbar: the upper
    arms swing at the shoulders from up beside the head down to the midsection; the elbows stay bent."""
    phase = rep(t)
    pelvis = (0.0, SEAT_TOP + SEAT_HIPS, 0.0)
    body = Body(pelvis, HAMMER_LEAN)
    upper = hammer_upper(body, phase)
    fore = turn90(upper, body)                              # the forearm toward the crossbar (behind the head at the top)
    push = mul(turn90(upper, body), -1.0)                   # the way the elbow pushes the pad
    arms, pivots, ends = {}, {}, {}
    lever = s.fresh()
    for side, sign in SIDES:
        # the elbow from where the model's shoulder joint really is (its collarbone lifts it as the arm goes up); the axle
        # where the elbows' path has its centre, so the pads stay on the elbows with a rigid lever (an axle at the kit's
        # shoulder point left the elbows 5-7 cm off the pads and folded them to 115 at the start)
        elbow = add(lifted_shoulder(body, sign, upper), mul(upper, UPPER))
        hand = add(add(elbow, mul(fore, FORE)), (0.0, 0.0, sign * BAR_HALF - elbow[2]))
        # the elbow off the shoulder-hand line: along the upper arm and against the forearm (the pole along the upper arm
        # alone turned its first bone 164 at the top)
        # the hand rolled on the bar off the upper arm's line toward the forearm: with the back of the hand along the upper
        # arm the forearm had to turn 35 past its limit with the elbow out (debug TRY 'left'), the solver swung the elbow
        # in over the face instead
        roll = math.radians(HAND_ROLL)
        back = add(mul(upper, math.cos(roll)), mul(fore, math.sin(roll)))
        arms[side] = fist(hand, (0.0, 0.0, 1.0), back, add(add(upper, push), (0.0, 0.0, sign * 0.4)))
        centre = elbow_centre(body, sign)
        pivot = (centre[0], centre[1], sign * LEVER_Z)
        pivots[sign] = pivot
        # the side bar of the movement arm: from the axle to beside the elbow, then along the forearm to the crossbar
        knee = (elbow[0], elbow[1], sign * LEVER_Z)
        end = add(knee, mul(fore, FORE))
        ends[sign] = end
        radius = norm(sub(knee, pivot))
        s.beam(add(pivot, mul(radius, -0.22)), knee, 0.05, depth=0.04, up=(0.0, 0.0, 1.0), mat='prop', obj=lever)
        s.beam(knee, end, 0.04, depth=0.035, up=(0.0, 0.0, 1.0), mat='prop', obj=lever)
        s.tube(add(pivot, (0.0, 0.0, -0.05)), add(pivot, (0.0, 0.0, 0.05)), 0.05, 'prop', obj=lever)
        # the elbow pad on the pushing side of the upper arm by the elbow, on a bracket in from the side bar
        # where the model's elbow comes to rest (debug ARM against the drawn elbow: 4-5 cm off the pad side, 2.5-3 cm out)
        rest = add(add(elbow, mul(push, ELBOW_SHIFT[0])), (0.0, 0.0, sign * ELBOW_SHIFT[1]))
        pad_low = add(add(rest, mul(upper, -0.1)), mul(push, ELBOW_PAD))
        pad_high = add(add(rest, mul(upper, 0.02)), mul(push, ELBOW_PAD))
        s.pad(pad_low, pad_high, 0.035, 0.025)
        holder = add(lerp3(pad_low, pad_high, 0.5), mul(push, 0.035))
        s.beam(holder, (holder[0], holder[1], sign * LEVER_Z), 0.03, mat='prop', obj=lever)
        # the load: outside the side tower the axle carries a horn arm that points away from the elbows; it swings up
        # behind as the elbows come down, so the plate rises on the pull (round 188: the horn inside the frame passed
        # through its post and top arm)
        out = sign * HORN_Z
        d = math.radians(HORN_TURN)
        away = (-radius[0] * math.cos(d) + radius[1] * math.sin(d), -radius[0] * math.sin(d) - radius[1] * math.cos(d), 0.0)
        horn = add((pivot[0], pivot[1], out), mul(away, HORN))
        s.beam(add((pivot[0], pivot[1], out), mul(away, -0.06)), horn, 0.05, depth=0.035, up=(0.0, 0.0, 1.0), mat='prop', obj=lever)
        s.tube(horn, add(horn, (0.0, 0.0, sign * 0.17)), 0.024, 'steel', obj=lever)
        s.plate(add(horn, (0.0, 0.0, sign * 0.075)), (0.0, 0.0, 1.0), 0.15, 0.045)
    s.tube(ends[-1.0], ends[1.0], 0.016, 'knurl', obj=lever)
    hammer_frame(s, body, pivots)
    legs = {side: {**planted(0.5, 0.2, sign, 10.0), 'pole': (1.0, 0.3, sign * 0.3)} for side, sign in SIDES}
    s.figure({'pelvis': pelvis, 'lean': body.lean, 'head': 0.8, 'legs': legs, 'arms': arms})


def hammer_frame(s, body, pivots):
    """The pullover machine's frame (after the Nautilus / Hammer Strength plate-loaded pullover): on each side, OUTSIDE the
    movement arm, an A-shaped tower whose apex carries the axle in line with the shoulder; skids and floor beams join the
    towers, the seat post and the back pad's brace stand on the middle line. Nothing of the frame is inside the circles the
    movement arm (inside the towers) and the horn arms (outside them) sweep; nothing rises in front of the face."""
    frame = s.fresh()
    cx, cy = pivots[1.0][0], pivots[1.0][1]
    back, ahead = cx - 0.55, cx + 0.22
    for sign in (1.0, -1.0):
        z = sign * TOWER_Z
        s.tube((cx, cy, sign * (LEVER_Z + 0.02)), (cx, cy, sign * (HORN_Z + 0.03)), 0.024, 'steel', obj=frame)    # axle
        s.tube((cx, cy, z - 0.05), (cx, cy, z + 0.05), 0.05, 'prop', obj=frame)                                  # bearing
        for foot in (back, ahead):         # the front leg steep: it does not cross the athlete's knees in the view
            s.beam((foot, 0.05, z), (cx, cy - 0.04, z), 0.08, depth=0.07, mat='frame', obj=frame)                 # A legs
        u = (0.48 - 0.05) / (cy - 0.09)
        s.beam((back + (cx - back) * u, 0.48, z), (ahead + (cx - ahead) * u, 0.48, z), 0.05, depth=0.05, mat='frame', obj=frame)
        s.beam((back - 0.15, 0.03, z), (ahead + 0.15, 0.03, z), 0.09, depth=0.05, mat='frame', obj=frame)        # skid
        for k in range(2):                                                    # plate storage on the outside of the rear leg
            y = 0.3 + 0.3 * k
            x = back + (cx - back) * (y - 0.05) / (cy - 0.09)
            s.tube((x, y, z + sign * 0.04), (x, y, z + sign * 0.2), 0.026, 'steel', obj=frame)
    for x in (back - 0.05, ahead + 0.1):
        s.beam((x, 0.03, -TOWER_Z), (x, 0.03, TOWER_Z), 0.09, depth=0.05, mat='frame', obj=frame)                # floor
    s.beam((back + 0.15, 0.48, -TOWER_Z), (back + 0.15, 0.48, TOWER_Z), 0.05, mat='frame', obj=frame)
    s.pad((-0.08, SEAT_TOP - PAD, 0.0), (0.36, SEAT_TOP - PAD, 0.0), 0.18, PAD)
    a, b = body.at(0.1, -BACK_PAD - PAD), body.at(0.6, -BACK_PAD - PAD)
    s.pad(a, b, 0.17, PAD)
    brace = body.at(0.4, -BACK_PAD - 0.08)
    s.beam((0.1, SEAT_TOP - 0.07, 0.0), (0.1, 0.03, 0.0), 0.06, mat='frame', obj=frame)                          # seat post
    s.beam((0.1, SEAT_TOP - 0.07, 0.0), (back + 0.15, SEAT_TOP - 0.07, 0.0), 0.06, mat='frame', obj=frame)
    s.beam(brace, (back + 0.15, 0.48, 0.0), 0.05, mat='frame', obj=frame)                                       # back brace
    s.beam((back - 0.05, 0.03, 0.0), (0.45, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    # the seat belt across the lap, buckled at the side of the seat
    lap = add(body.pelvis, (0.17, 0.115, 0.0))
    s.block(lap, ((0.02, 0.0, 0.0), (0.0, 0.006, 0.0), (0.0, 0.0, 0.2)), 'pad', 0.003)


def lerp3(a, b, t):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))


SIDE_VIEW = (20.0, 15.0)
DB_VIEW = (45.0, 30.0)      # from the feet side and above: both fists between the plates (side-on the near plate hid them)
CABLE_VIEW = (-35.0, 8.0)       # three-quarter from behind (round 188, full crossover): the working stack between its posts
                                 # and the lats in view; side-on the posts hid the stack
# three-quarter front: at the start both arms read overhead with the head between them (side-on the near forearm
# covered the face); the bar passes the face only half way down, for a few frames
HAMMER_VIEW = (30.0, 12.0)      # at 35 the far horn plate stood right behind the head at the end of the pull (round 188)

CLIPS = {
    45: (dumbbell, {}, DB_VIEW),
    46: (crossover, {}, CABLE_VIEW),
    47: (hammer, {}, HAMMER_VIEW),
    48: (one_arm, {}, CABLE_VIEW),
}
