"""Pull-ups (sheet rows 2-20): hanging from a bar or rings, with a belt weight, with a band, with one arm, lying under a
low bar, on an assisted machine.

From a full hang (arms straight overhead, the shoulders not shrugged) the elbows bend until the chin is over the bar and
the chest near it, the trunk leaning back a little; the body is one quiet line, the knees bent, the shins back. The hands
are placed from the MODEL's shoulders (chest_kit): the shoulders are put under the hands, the trunk hangs from them.
Overhand: the elbows go down and out (in the plane of the body for the wide grip); underhand and parallel: down in front
of the body to the ribs, the trunk leaning back more. Shared piece: `station` (the bar on its frame) and `top_bars`."""
import math

from rig import add, sub, mul, norm, length, lerp, lerp3, rep, Body, swing, SIDES, two_bone, ANKLE_HEIGHT
from chest_kit import fist, model_shoulder, reach_along, bent_reach, cable, pulley, SHOULDER_SIDE, CHEST_SKIN, NIPPLES, BAR
from chest_dips import trunk_from, belt_plate, KNEE_PAD
from chest_pushup import straight_knees, LEG_LINE
import kit

# ---------------------------------------------------------------------------------------------- the hang
HANG_SHARE = 0.98            # Australian bottom: this share of the model's reach (straight, the elbow not locked)
# Overhead the collarbone lifts the model's shoulder joint ~0.09 toward the hand (debug TWISTS, as the handstand of
# chest_dips): at the bottom of the hang the rest-pose shoulder is HANG_REACH + HANG_SHRUG from the fist (elbow ~15 deg);
# the arms carry the lift as 'shrug' (scan_miss), none of it at the top.
HANG_REACH = 0.59
HANG_SHRUG = 0.09
# Top: the elbows bent TOP_BEND (from the model's shoulder joint to the fist bent_reach of it), the bar TOP_AHEAD in
# front of the shoulders. 153 put the chin over the bar but the model's arm folded into a shapeless lump (owner: «руки
# плывут»); at ~140 the forearm and the upper arm keep their shape, the chin comes up to the bar.
TOP_BEND = 140.0
TOP_AHEAD = {'over': 0.05, 'under': 0.14, 'neutral': 0.13}   # underhand / parallel: the bar at the upper chest, the elbows under it
# Narrow overhand: the hands inside the shoulders sit nearer the model's shoulder joints; with the medium top the elbows
# bent 152-156, came up level with the shoulders and forward (the forearm wanting 115 of pronation, limit 95): «flick».
# The top lower (generator bend NARROW_TOP[0] -> the model's ~142) and the bar further in front of the face.
NARROW_TOP = (132.0, 0.09)   # review p1: 125 left the narrow top elbows at shoulder height (pass 2: 132 with the bar
                             # 0.25 in front, OVER_TOP_AHEAD, the elbows come down in front, below the shoulders; w-R1/lf5)
LEANS = {'over': (-4.0, -15.0), 'under': (-6.0, -22.0), 'neutral': (-6.0, -20.0)}   # trunk lean bottom, top (minus: back)
BOTTOM_AHEAD = -0.01         # bottom: the shoulders this far in front of the hands (hanging straight under them)
WIDTH = {'узкий': 0.12, 'средний': 0.25, 'широкий': 0.36}     # hands off the middle: inside the shoulders / at them / 1.5x
NEUTRAL_WIDTH = {'узкий': 0.13, 'средний': 0.25}   # (192 r1: at 0.21 narrow and medium looked alike; 0.25 with the
                             # forward pole and the medium turn in keeps the elbows at shoulder width, w-192-P1/pass2)              # parallel handles (narrow: room for the head between them)
# Underhand (chin-up) at shoulder width, not the overhand 0.25: outside the shoulders the forearm cannot supinate far
# enough with the elbows in front (wanted 115-140, limit 95) unless the elbows come in across the chest. Mixed alike.
UNDER_WIDTH = {'узкий': 0.12, 'средний': 0.20}
MIXED_HALF = 0.21
# Mixed grip (owner: «подтягивание осуществляется немного боком»): the underhand arm brings its elbow down in front, the
# overhand one down at the side, so at the top the underhand shoulder sits further behind the bar (TOP_AHEAD 0.14 vs
# 0.05 over a shoulder span of ~0.38: ~13 deg). The body turns that way (pose key 'roll', degrees, hang -> top), slightly.
MIXED_ROLL = (5.0, 20.0)     # (seen in the renders: + takes the right shoulder forward, the left back; here the left,
                             # underhand shoulder goes back)
# Issue 195 (owner, 5 9 13: «в верхней точке левый локоть должен смотреть вниз, как правый»): the mixed table turned the
# underhand pole 40 -> 62 toward the middle, so at the top the left elbow came up in front of the face (f11: 0.034 ABOVE
# its shoulder, past the midline). Any table that takes it down made the loop forced: with the body turned 20 the
# underhand forearm wanted 105-125 of supination against the solver's 95. The underhand arm now gets battery's opt-in
# 'turn_limit' (130: forearm supination ~85-90 [AAOS 80-90] plus the hand sitting diagonal on the round bar and the
# wrist's deviation, ~30) and a table that turns the elbow OUT from the middle of the way: at f9-f11 the left elbow
# 0.064-0.117 below its shoulder, 0.15 out, as far forward as the right one +- 0.04 (probe c2, every frame chooses 0).
MIXED_UNDER_TABLE = ((0.0, 80.0), (0.02, 78.0), (0.079, 40.0), (0.173, 15.0), (0.292, 5.0), (0.429, 0.0), (1.0, -10.0))
MIXED_TURN_LIMIT = 130.0


def width_of(grip, width):
    if grip == 'mixed':
        return MIXED_HALF
    return {'neutral': NEUTRAL_WIDTH, 'under': UNDER_WIDTH}.get(grip, WIDTH)[width]
LEGS = (12.0, 70.0)          # the knees a little forward, the shins back (rig.swing: thigh, knee)
FEET_CLEAR = 0.10            # the lowest point of the legs over the floor at the bottom
HEAD = 0.4                   # share of the lean the head follows (looking ahead, not thrown back)
FRAME_HALF = 0.62            # the uprights of the station off the middle


def grip_of(kind, sign, rings_turn=None):
    """(rod, back of the hand) of a fist round a bar overhead: overhand palms away from the face, underhand to it;
    parallel: the handle along x, palms to each other."""
    if kind == 'over':
        return (0.0, 0.0, 1.0), (-1.0, 0.0, 0.0)
    if kind == 'under':
        return (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)
    a = math.radians(rings_turn or 0.0)        # rings: the palms turn from each other toward the face
    return (math.cos(a), 0.0, -sign * math.sin(a)), (math.sin(a), 0.0, sign * math.cos(a))


NARROW_POLE = (1.0, 0.0, 0.6)   # narrow overhand: down and out, not back (the one-arm pull-up keeps it)
# Issue 188 (owner: «локти не должны выходить сильно в стороны»): the medium overhand top had the elbows 0.28 out at
# shoulder height (debug TWISTS el-sh), the narrow one 0.17 out and 0.04 ABOVE the shoulder. With the bar only 0.05 in
# front of the shoulders and the hand 0.10 over them, the elbow's circle round the shoulder-hand line lies level with
# the shoulder whatever the pole. The top now has the bar further in front (OVER_TOP_AHEAD, the chest toward the bar,
# as the underhand top) and the poles down-forward, so the elbows come down in front of the sides at ~45 deg.
OVER_WAYS = {'narrow': (1.0, -0.4, 0.35), 'medium': (1.0, -0.3, 0.9), 'wide': (1.0, 0.25, 1.3)}
# Issue 192 (owner: «голова не должна проходить сквозь текстуры перекладины», 2-2 6-2 10-2 17-1): with the bar 0.05 in
# front of the shoulders at the wide top the head and the chin went through the bar. The sheet: «подтяните верх груди к
# перекладине» - the bar comes to the upper chest, the chin over it, the face behind it: 0.16 in front.
OVER_TOP_AHEAD = {'narrow': 0.25, 'medium': 0.20, 'wide': 0.16}
# (192 r1, every width: seen from the side on the draft loop the medium top 2-1 had the bar at the mouth, the chin not over
# it; 0.20 brings the bar to the throat with the chin over it and a gap, pass2/side-21.jpg)
UNDER_WAY = (1.0, -0.5, 0.3)
# Issue 192 (owner: «локти должны идти больше прямо, а не в стороны», 4 8 12 19): the parallel-grip pole was out 0.45 and
# turned 25 further out, the elbows went up and out as in a wide pull-up (0.30 off the middle half way). Sources (Nike,
# Bullbarfit, Wikipedia): the elbows close to the torso, pulled down to the sides. Now forward-down in front of the body,
# hardly out: the elbows stay at shoulder width (0.19-0.21 off the middle) and come down in front of the ribs.
NEUTRAL_WAY = (1.0, -0.6, 0.1)
RING_NEUTRAL_WAY = (1.0, -0.3, 0.45)   # parallel rings (14-0, not named) keep the old way


# Issue 192 review r1 (hang f00-f02 of 3 7 11 18 and 4 8 12 19: a curled deltoid flap beside the head, a pinched armpit).
# The loop starts in the middle of the way and solves out to the hang from the bent arm: with the elbows steered forward
# all the way the straight arm arrives overhead by the forward path and keeps that roll in shoulder01 / upperarm01 (debug
# TWISTS 32-35 / 38-40 at the hang; the wide overhand, whose hang reads broad, 4 / 5; the old parallel pole out 0.45 and
# turned 25 out read natural). HANG_WAYS: near the hang the pole goes back to that way (out), the forward way from
# HANG_BLEND[1] on, blended between: the arm turns out as it straightens, the elbow travel of the pull stays forward.
# Probes (pass2, ltw.py): the parallel grip with the old way near the hang and the forward way from 0.571 on: hang turns
# 37/40 -> 29/31 (medium), every frame chooses 0, the drafts hang as the old loop; the mid and top frames as round 192.
# The underhand cannot: any pole further out at the hang (or a lower hang turn, or more lift) makes the cold hang frames
# choose 20-60 round (the forearm past its supination limit) and the loop is forced (UA UB UD UE UF UG).
HANG_WAYS = {'neutral': RING_NEUTRAL_WAY}
HANG_BLEND = (0.292, 0.571)


def elbow_pole(kind, half, sign, body=None, phase=None):
    """Where the elbows look, in the trunk's frame as back_pulldown (its overhead arms read cleanly): (toward the feet,
    toward the back, out). Overhand: down, a little back and out (the fold of the elbow forward-in in the hang, the
    elbows down and out at the top); underhand and parallel: down and forward, in front of the body."""
    body = body or Body((0.0, 0.0, 0.0), 0.0)
    if kind == 'over':
        way = OVER_WAYS['wide' if half >= 0.3 else ('medium' if half >= 0.2 else 'narrow')]
    elif kind == 'under':
        way = UNDER_WAY
    else:
        way = NEUTRAL_WAY
    if phase is not None and kind in HANG_WAYS:
        a, b = HANG_BLEND
        k = min(1.0, max(0.0, (phase - a) / (b - a)))
        k = k * k * (3.0 - 2.0 * k)
        way = tuple(lerp(h, w, k) for h, w in zip(HANG_WAYS[kind], way))
    feet, back, out = way
    return add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, sign * out))


def turned(pole, shoulder, hand, degrees):
    """`pole` turned `degrees` about the line from the shoulder to the hand (Rodrigues)."""
    if not degrees:
        return pole
    k = norm(sub(hand, shoulder))
    a = math.radians(degrees)
    c, s_ = math.cos(a), math.sin(a)
    kxp = (k[1] * pole[2] - k[2] * pole[1], k[2] * pole[0] - k[0] * pole[2], k[0] * pole[1] - k[1] * pole[0])
    kp = sum(k[i] * pole[i] for i in range(3))
    return tuple(pole[i] * c + kxp[i] * s_ + k[i] * kp * (1.0 - c) for i in range(3))


# Loop != stills (finals review): the loop solver starts every frame's arm from the frame before, solving out from the top.
# The collarbone and the shoulder blade take only a share of each swing (battery arm_to), so swung up from the bent arm of
# the top they end ~0.17 lower and 0.08 nearer the middle than swung from rest: at the hang the wrist was left 0.10-0.17
# short of the bar, the fingers open under it. Arm key 'rack' 0 (a bar on its way to the shoulders, none of the way)
# starts each frame's arm from rest and keeps the elbow where the pose's pole has it, nothing tried round it: the loop
# then equals the stills frame by frame, and the pole alone decides the elbow.
FROM_REST = {'rack': 0.0}
# Issue 188 (owner: «мышцы на правой руке меняют свое крепление», «крепление правой руки к телу очень маленькое»).
# From rest every frame, battery two_bone swings upperarm01 the short way from rest and puts the whole roll of the arm
# on upperarm02: underhand 134 deg at the hang, 6 at the top (debug TWISTS) - the upper arm wrung like a sweet wrapper at
# the hang and untwisting on the way up. The warm loop (no 'rack', solved out from the top) carries the roll of the top
# down in upperarm01 (upperarm02 20-85 at the hang) but leaves the girdle low (collarbone 7 vs 15 deg), the arm going up
# from a low shoulder: a thin neck where it meets the trunk, the wrist 0.035 short of the bar. Arm key 'lift' (battery
# lift_shoulder, only without 'rack') raises the collarbone at the hang as a hanging body does (shoulders to the ears):
# the junction full, the wrist on the bar. So every two-arm hang is a warm loop with HANG_LIFT fading to 0 at the top.
HANG_LIFT = 0.08


def hang_keys(phase, kind=None, half=None):
    if kind == 'under' and half is not None and half < 0.15:
        kind = 'under-narrow'
    return {'lift': HANG_LIFTS.get(kind, HANG_LIFT) * (1.0 - phase)}


# Review p1: with 0.08 the underhand hang hunched the shoulders round a bowed head and the upper arms met in a V over it.
# Underhand lifts less and hangs a little lower instead (UNDER_DROP: the shoulders this much further under the bar, so
# the straight arm still reaches it from the lower shoulder). Gravitron parallel: the 0.08 left a round bump on the right
# shoulder.
# Pass 2 (2026-12-07): that was judged on COLD stills; the warm loop (what is rendered) hangs differently: arms parallel,
# neck upright, head between the arms, but with 0.03 + the drop the wrist stopped 0.09 short of the bar, hands open
# (w-R1/lf1). Lift as the other grips (narrow 0.10: hands inside the shoulders reach less), no drop, and the hang pole
# turned 30 less (TURNS): upper-arm twist at the hang 52 / 78 vs 10 / 54 at the top (was 175 cold), the shoulders not
# hunched (w-R1/lf3, s-p2).
HANG_LIFTS = {'under': 0.08, 'under-narrow': 0.10, 'grav-neutral': 0.08}
UNDER_DROP = 0.0


# The pole turned about the shoulder-hand line (degrees, right +, left mirrored; + takes the elbow toward the middle),
# piecewise linear in the phase: near the hang the forearm cannot supinate far enough with the elbow straight in front
# (wanted 108-118, limit 95: the hand left 13-23 deg off the bar), turned in it fits; at the top the elbow in front of
# the shoulder, a little in (the hands inside the shoulders).
# Warm loop (issue 188): near the hang the cold frames wanted the elbow 20 further round (CHOICE 20), which would start
# the loop from the hang and carry its roll up: +35 there, fading out by phase 0.35, makes every frame choose 0.
# Medium underhand and the mixed grip's underhand arm: the cold frame at phase 0.173 wanted the elbow 20 the other way
# (probes w-R1/s-f: per frame the turns that choose 0); the mixed top (the body turned, MIXED_ROLL) 20 more.
# Issue 192 (owner: «локти не должны сваливаться в центр», 3 7 11 14-1 18): turned in 28-60 from the middle of the way the
# elbows met in front of the chin (0.06 off the middle, 12 cm apart). Sources (ACE, NASM, Liftosaur): chin-up elbows
# driven down toward the floor in front of the body, close to it, about shoulder width. From phase ~0.2 the turn is
# 30-40 less (probe sweeps w-192-P1/s-b1, s-b2: the frames past the hang still choose 0, the hang needs its turn): the
# elbows at 0.20-0.25 off the middle (shoulder width), 0.25 in front of the shoulders, the forearm at 84-95 supination.
# The drop spread over 0.08-0.43 (a drop of 43 between two frames moved the elbow 0.10 in one step, 2x its neighbours).
UNDER_MEDIUM_TURNS = ((0.0, 80.0), (0.079, 72.0), (0.173, 52.0), (0.292, 36.0), (0.429, 28.0), (0.571, 18.0), (1.0, 14.0))
TURNS = {('under', 'узкий'): ((0.0, 68.0), (0.079, 62.0), (0.173, 40.0), (0.292, 20.0), (0.429, 8.0), (1.0, 5.0)),
         ('under', 'средний'): UNDER_MEDIUM_TURNS,
         ('mixed', 'средний'): ((0.0, 95.0), (0.08, 87.0), (0.173, 48.0), (0.292, 45.0), (0.43, 40.0), (0.827, 45.0), (0.921, 55.0), (0.98, 62.0), (1.0, 62.0)),
         ('over', 'узкий'): ((0.0, -15.0), (0.43, -15.0), (0.571, -35.0), (1.0, -35.0)),   # narrow overhand: the elbows a little out, not forward
         # parallel: the elbows 25 further out, so that from the camera behind the right upper arm is seen from the side,
         # not end-on (weak spot of 19: «локоть смотрит в камеру, плечо утолщённое»)
         ('neutral', 'узкий'): ((0.0, -25.0), (0.292, -25.0), (0.571, 0.0), (1.0, 0.0)),   # 192: -25 (out) at the hang as
         ('neutral', 'средний'): ((0.0, -25.0), (0.292, -25.0), (0.571, 20.0), (1.0, 20.0))}  # before, NEUTRAL_WAY from 0.571


def table(points, phase):
    for (a, x), (b, y) in zip(points, points[1:]):
        if phase <= b:
            return lerp(x, y, (phase - a) / (b - a)) if b > a else y
    return points[-1][1]


def hang_pole(kind, half, sign, body, phase, hand, width=None, key=None, smooth=False):
    if smooth:
        return smooth_pole(half, sign, body, phase, hand, width, smooth == 'far')
    points = MIXED_UNDER_TABLE if key == 'mixed' and MIXED_UNDER_TABLE else TURNS.get((key or kind, width))
    degrees = table(points, phase) if points else 0.0
    return turned(elbow_pole(kind, half, sign, body, None if key else phase), model_shoulder(body, sign), hand, sign * degrees)


# Issue 195 (owner, 4 8 12-0 19: «движение локтей должно быть плавным, сейчас левый локоть скачет»). The parallel-grip
# pole went from the hang way (out) to the forward way, and its turn from -25 to 0 / +20, both between phases 0.292 and
# 0.571: two frames. The baked loop: the elbow went 0.14 out, then 0.13 in and 0.15 forward in those two frames (speed
# 2.2x its neighbours, the path turning 84-98 deg) and stood still in the next one (speed 0.01x); from the camera behind
# on the right the far (left) elbow swings across behind the head and back out. Now the way and the turn change together
# over SMOOTH_BLEND, eased: the hang and the top as before, the elbow on one even arc (speed 0.6-1.9x its neighbour).
SMOOTH_BLEND = (0.02, 0.827)
SMOOTH_TURNS = {'узкий': (-25.0, 0.0), 'средний': (-25.0, 20.0)}
SMOOTH_FAR = None            # 195 pass 4: (phase, degrees) the LEFT (far) arm's pole turned further, - = out (4 8 19)
# Review r6 (4-1 8-1 19-1, «левый локоть скачет», still): the 3D path was even, the PICTURE jumped. From the camera behind
# and 45 deg to the right a left elbow going out AND forward moves straight away from the lens (out projects left,
# forward right): the far arm looked straight to f4, folded in one frame at f5 and went behind the shoulder at f6 (apparent
# elbow angle 168 -> 156 -> 105 -> 69). Its pole now turns further out (a little back) from the hang, so the camera sees it
# bend from f1 and it stays out beside the shoulder: apparent angle 161 156 145 131 118 106 94 86 61 38 27 23 (right arm
# 160 ... 58), every frame choosing 0 (screenarm.py, probe f7; -90 at the top forced the loop).
# Review r11: the -75 held to the top left the far elbow out beside / above the shoulder (hump, lump). The old top (elbow
# down by the trunk, a little in front) lies on the OTHER side of the shoulder-wrist line on screen, so the elbow must
# cross that line; crossing late is a jump (probe w1). Pass 5 turns the far pole FORWARD (+) from the hang instead, so it
# crosses while the arm is still straight (f0-f2) and then bends on the far side all the way, the turn easing to 0 by
# f8 (the old top). 4-1 apparent angle 180 177 160 141 127 104 81 63 48 35 28 24, 4-0 ... 45 (W/w-195-A/e5).
# Review r15 (pass 5 left elbow on the back of the head f2-f4): pass 6 measured the SOLVED loop (e6/mirror3.py): with
# SMOOTH_FAR None the left arm is the exact mirror of the right (0.0 deg), but on screen it folds through straight at
# f3-f5 (4-1 157 168 156 105, step 8.0). The smallest tried departure that removes that fold: swivel <= 42 deg ahead of
# the mirror at f0-f5, 0 from f7 (dS 4-1 27 31 41 41 30 15 5 0; flexion within 4 deg). Probes m0 m1 m2 in W/w-195-A/e6.
SMOOTH_FAR = ((0.0, 30.0), (0.02, 35.0), (0.079, 45.0), (0.173, 45.0), (0.292, 32.0), (0.429, 16.0), (0.571, 5.0),
              (0.708, 0.0), (1.0, 0.0))
SMOOTH_FAR_NARROW = None     # 195 review r21: the same for the narrow grip (None: the exact mirror of the right arm)


def smooth_pole(half, sign, body, phase, hand, width, far=False):
    a, b = SMOOTH_BLEND
    k = min(1.0, max(0.0, (phase - a) / (b - a)))
    k = k * k * (3.0 - 2.0 * k)
    feet, back, out = (lerp(h, w, k) for h, w in zip(HANG_WAYS['neutral'], NEUTRAL_WAY))
    pole = add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, sign * out))
    t0, t1 = SMOOTH_TURNS[width]
    # 195 review r21: with the narrow grip (4-0 8-0 19-0) the SMOOTH_FAR turn hides the left arm behind the head at f2-f5;
    # there the exact mirror keeps the elbow beside the head as in the old loop (screen steps 2.4 3.6 5.5 5.5 3.3, old 15)
    points = SMOOTH_FAR_NARROW if width == 'узкий' else SMOOTH_FAR
    extra = table(points, phase) if far and points and sign < 0 else 0.0
    return turned(pole, model_shoulder(body, sign), hand, sign * (lerp(t0, t1, k) + extra))


# Issue 195 (owner: «крепление руки к телу очень маленькое» near the hang; package S, W/w-195-S/STATE.md): the arm key
# 'fill' keeps the volume of the right shoulder (battery.fill_shoulders). It is a function of the pose: 1 while the first
# loop time with this phase is <= FILL[0], smoothstep to 0 at FILL[1] (frames 0..6: 1 1 .96 .74 .43 .15 0). Only the
# stems S names (SHOULDER_FILL True at the call); the rest of the package gets no key and stays as it was.
# 'on' is the level at the hang (True = 1): review 195 accepted 1 on the wide band grip (12-1) and found it a swollen
# sack where upperarm01 swings farther (narrow / underhand / one arm); there the level keeps the mesh move at the
# shoulder near 12-1's (FILL_LEVEL, W/w-195-S/STATE.md). Above 1 battery also swells the back of the armpit (46-1-x).
# Review 195 r4: any fill there still bowed the arm out as a sack, and the defect is a cleft between the neck and the arm
# (the girdle goes up with 'lift', the trapezius stays). A level (fill, trap) gives the arm key 'trap' too (battery
# girdle: the trapezius follows the raised girdle; both lifted shoulders), with the same fade; there fill is small.
FILL = (0.05, 0.22)
TRAP_LEVEL, HANG_FILL = 1.5, 0.25           # 0.25: just enough fill to take the corner under the arm out (f0-f2)
# Pass 6: the trapezius alone left a white hole between the neck and the arm; a third level 'lean' (battery girdle) leans
# the neck-side root of the raised upper arm toward the neck, same fade (3.0: the most moved vert ~0.9 of the joint's move).
LEAN_LEVEL = 3.0
FADE_FAST = 0.74                             # pass 7: the hang levels fade between f1 and f3 (fill_arm)
# Pass 8: a small gap by the ear stayed open in f0-f2. A fourth entry 'plug' = [along, rise, depth, across, up, deep] gives
# the arm keys 'plug' (min(1, k / 0.85): full through f2, gone with the others from f3) and 'plug_shape': battery plug()
# puts a hidden skin-coloured ellipsoid behind the gap (W/w-195-S/STATE.md PASS 8). The skin itself is not moved.
PLUG_SHAPE = [0.5, 0.8, 0.05, 0.06, 0.07, 0.03]
HANG =(HANG_FILL, TRAP_LEVEL, LEAN_LEVEL, PLUG_SHAPE)
FILL_LEVEL = {'under': HANG, 'neutral': HANG, 'supinated': HANG, 'one arm': HANG, 'pullover': 1.0}
# Pass 9 (W/w-195-S/STATE.md PASS 9): an opt-in fifth entry {'more': extra shapes, 'tone': [centre, edge, grain], 'fade':
# (lo, hi)} for the stems where the pass-8 plug left a hole or read as a flat dark slab. 'more' -> arm key 'plug_more'
# (battery: one more ellipsoid per shape); 'tone' -> 'plug_tone' (battery plug_soft: a shaded, grained surface, lighter
# than the 0.25 slab); 'fade' -> 'plug' from the unhurried fade (frames 0..6: 1 1 .96 .74 .43 ...). A plug kept at f3
# (fade (0.45, 0.9): 0.64 there) floated as two grey blobs in the open V of 3-1 (the skin keys are gone from f3), so the
# fade ends at f3 as before; the lighter surface makes the f2 -> f3 step softer. The stems with HANG above are not touched.
PLUG_LOW = [0.47, -0.07, 0.10, 0.04, 0.04, 0.04]   # neutral narrow / band (4-0 8-0 12-0 19-0): the hole sits lower
PLUG_SOFT = [0.62, 0.32, 0.15]
PLUG_FADE = (0.74, 0.9)
HANG_LOW = (HANG_FILL, TRAP_LEVEL, LEAN_LEVEL, PLUG_LOW, {'tone': PLUG_SOFT, 'fade': PLUG_FADE})
HANG_WIDE = (HANG_FILL, TRAP_LEVEL, LEAN_LEVEL, PLUG_SHAPE, {'more': [PLUG_LOW], 'tone': PLUG_SOFT, 'fade': PLUG_FADE})
FILL_LEVEL.update({'neutral': HANG_LOW, 'supinated': HANG_WIDE, 'under-mid': HANG_WIDE})   # 4-0 8-0 12-0 19-0 / 14-1 / 3-1 7-1 11-1 18-1
# Round 220 (owner: «крепление рук к телу нужно было увеличить только за счет крепления в подмышке (широчайшей), а не
# шеи, сейчас мышцы скачут по ходу упражнения ... (хорошо сделано в 4-1)»; W/w-220-A/STATE.md). The 195 levels above were
# keys of TIME (full to f1, gone from f3 while the arm moves evenly: the shape jumped) and three of them worked on the neck
# side (trapezius up, arm root leaned to the neck, a grey plug in the V). 4-1 has none: its arm goes up to the side, the
# shoulder blade and the upper arm stay 49-54 deg apart and the plain skin keeps the armpit. The 15 named hangs now carry
# only the arm key 'root' (battery root_asked: the volume-keeping blend BELOW the shoulder joint, the same level in every
# frame; its effect follows the arm: full in the hang, next to nothing at the top). The neutral narrow grip (4-0 8-0 12-0
# 19-0, glenohumeral 63-71 deg, nearer 4-1) takes less. The 195 constants are kept unused. ROOT_LEVEL 1.0 left a round
# mass 6-10 px (at 480) past the arm-to-lat line in the hang; 0.4 keeps that line straight like 4-1 (0 leaves a notch).
ROOT_LEVEL = 0.4
ROOT_NEUTRAL = 0.3
ROOT = {'root': ROOT_LEVEL}
FILL_LEVEL.update({key: ROOT for key in ('under', 'supinated', 'one arm', 'under-mid')})
FILL_LEVEL['neutral'] = {'root': ROOT_NEUTRAL}
# Round 228 (owner: «в районе правого плеча есть неровность в креплении мышц, нужно ее сгладить»; 3-0 7-0 11-0 18-0 =
# 'under', 15-1 20-1 = 'one arm'; W/w-228-A/STATE.md). From the app camera (45 deg behind-right) the right outline of the
# arm root at the hang was a lump, a dip and a knob under it: the dip = the arm/trunk seam of the armpit that the plain
# blend pulls in (0.4 of the volume-keeping blend fills it only partly), the knob = the lower edge of the chest that stays
# at its rest height while the arm is up. Now: the seam gets ROOT_SEAM_LEVEL, the skin away from it keeps ROOT_LEVEL
# (battery 'root_off'), and the lower edge of the chest under the arm is lifted (battery 'root_chest', a fixed shape).
# The outline runs from the arm into the flank in one line; the other 'root' stems keep ROOT as it was.
ROOT_SEAM_LEVEL = 0.6
ROOT_228 = {'root': ROOT_SEAM_LEVEL, 'root_off': ROOT_LEVEL, 'root_chest': 1.0}
FILL_LEVEL.update({key: ROOT_228 for key in ('under', 'one arm')})
# Issue 229 A (owner, the same six: «все еще неровность в плече в первой фазе - нужно убрать торчащий уголок»;
# W/w-229-A/STATE.md). The tooth on the INNER edge of the right upper arm (the gap between the head and the arm, f0-f5) is
# the crest of a skin fold at the FRONT of the armpit; battery 'front_fold' smooths that fold (a fixed rule, every
# frame). ROOT_228 itself stays as it was (15-0 20-0 take it through HELP_ARM_KEYS and must not change).
FRONT_FOLD_LEVEL = 1.0
ROOT_229 = dict(ROOT_228, front_fold=FRONT_FOLD_LEVEL)
FILL_LEVEL.update({key: ROOT_229 for key in ('under', 'one arm')})


def fill_arm(arm, phase, on=True):
    if not on:
        return arm
    if isinstance(on, dict):                  # round 220: plain arm keys, the same in every frame (see ROOT)
        arm.update(on)
        return arm
    level, trap, lean = (tuple(on) + (0.0,))[:3] if isinstance(on, tuple) else (float(on), 0.0, 0.0)
    lo, hi = 0.0, 11 / 28                 # the first loop time with this phase: rep() rises over [0, 11/28)
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        lo, hi = (mid, hi) if rep(mid) < phase else (lo, mid)
    d = hi if phase > 0.0 else 0.0
    s = min(1.0, max(0.0, (d - FILL[0]) / (FILL[1] - FILL[0])))
    k = 1.0 - s * s * (3.0 - 2.0 * s)
    slow = k
    if isinstance(on, tuple):
        # Pass 7: half-faded fill / trap / lean left white specks and a ragged edge at f3-f4 (review r10); the hang levels
        # are full through f1, fade over f2 and are gone from f3 (frames 0..6: 1 1 .85 0 0 0 0).
        k = min(1.0, max(0.0, (k - FADE_FAST) / (1.0 - FADE_FAST)))
    f, t = round(level * k, 4), round(trap * k, 4)
    if f > 0.0:
        arm['fill'] = f
    if t > 0.0:
        arm['trap'] = t
    if round(lean * k, 4) > 0.0:
        arm['lean'] = round(lean * k, 4)
    if isinstance(on, tuple) and len(on) > 3 and on[3] and k > 0.0:
        arm['plug'] = round(min(1.0, k / 0.85), 4)
        arm['plug_shape'] = list(on[3])
    if isinstance(on, tuple) and len(on) > 4:               # pass 9 (see HANG_LOW)
        lo, hi = on[4]['fade']
        p = round(min(1.0, max(0.0, (slow - lo) / (hi - lo))), 4)
        arm.pop('plug', None), arm.pop('plug_shape', None)
        if p > 0.0:
            arm['plug'], arm['plug_shape'] = p, list(on[3])
            if on[4].get('more'):
                arm['plug_more'] = [list(v) for v in on[4]['more']]
            arm['plug_tone'] = list(on[4]['tone'])
    return arm


def shoulders_at(phase, bar_y, half, kind, x=0.0, z=0.0):
    """Middle of the model's shoulders: at the bottom straight under the hands (the arms at HANG_SHARE of the reach),
    at the top the elbows bent TOP_BEND, the bar TOP_AHEAD in front."""
    dz = half - SHOULDER_SIDE
    dz = max(0.0, dz) if kind == 'neutral' else abs(dz)   # (hands inside the shoulders too: else a narrow top bent 152;
                                                         # the parallel loops were accepted as they were)
    reach = HANG_REACH + HANG_SHRUG + (UNDER_DROP if kind == 'under' else 0.0)
    low = (x + BOTTOM_AHEAD, bar_y - math.sqrt(reach * reach - dz * dz - BOTTOM_AHEAD ** 2), z)
    narrow = kind == 'over' and half < 0.2
    d, ahead = bent_reach(NARROW_TOP[0] if narrow else TOP_BEND), NARROW_TOP[1] if narrow else TOP_AHEAD[kind]
    if kind == 'over':
        ahead = OVER_TOP_AHEAD['narrow' if narrow else ('medium' if half < 0.3 else 'wide')]
    high = (x - ahead, bar_y - math.sqrt(max(0.01, d * d - dz * dz - ahead * ahead)), z)
    return lerp3(low, high, phase)


def hang_body(phase, bar_y, half, kinds, x=0.0, z=0.0):
    """The trunk hanging from hands at `half` off the middle; `kinds` per side ('over', 'under', 'neutral')."""
    main = kinds[0] if kinds[0] == kinds[1] else 'under'
    ahead = sum(TOP_AHEAD[k] for k in kinds) / 2.0
    lean0 = sum(LEANS[k][0] for k in kinds) / 2.0
    lean1 = sum(LEANS[k][1] for k in kinds) / 2.0
    shoulders = shoulders_at(phase, bar_y, half, main, x, z)
    shoulders = (shoulders[0] + phase * (TOP_AHEAD[main] - ahead), shoulders[1], shoulders[2])
    return trunk_from(shoulders, lerp(lean0, lean1, phase))


def hanging_legs(body, thigh=LEGS[0], knee=LEGS[1], abduct=0.0):
    return {side: swing(body.hip(sign), thigh, knee, sign, abduct=abduct, point=25.0) for side, sign in SIDES}


def lowest(legs):
    """The lowest point of hanging legs: the knee, or the tips of the pointed toes."""
    return min(min(leg['knee'][1] - 0.06, leg['ankle'][1] + 0.2 * leg['toe'][1] - 0.04) for leg in legs.values())


def _bar_height():
    body = hang_body(0.0, 0.0, WIDTH['узкий'], ('over', 'over'))      # the narrow grip hangs lowest
    return round(FEET_CLEAR - lowest(hanging_legs(body)), 2)


BAR_Y = _bar_height()        # the bar: as high as the hang needs


def _band_bar():
    body = hang_body(0.0, 0.0, WIDTH['узкий'], ('over', 'over'))
    soles = min(leg['ankle'][1] - ANKLE_HEIGHT - 0.03 for leg in band_legs(body).values())
    return round(BAND_CLEAR - soles, 2)


BAND_CLEAR = 0.25            # the soles ~0.28 over the floor at the hang (0.10: at phone size he seemed to stand; review p1)


# ---------------------------------------------------------------------------------------------- the station
# The bars across that carry the parallel handles, this far in front of and behind the hands (0.3: at the top the back of
# the head touched the rear one, 2 cm into it; issue 192 check)
LADDER = 0.36


def top_bars(s, x, y, ends, kind, half=None, obj=None, ladder=LADDER):
    """What the hands hold, between two supports at z = +-`ends` at height `y`: a straight bar across at x, or (kind
    'neutral') two parallel handles along x at +-`half`, carried by bars across `ladder` in front of and behind the hands."""
    obj = obj if obj is not None else s.fresh()
    if kind != 'neutral':
        s.tube((x, y, -ends), (x, y, ends), BAR, 'steel', obj=obj)
        return obj
    for k in (-1.0, 1.0):
        s.tube((x + k * ladder, y, -ends), (x + k * ladder, y, ends), 0.02, 'steel', obj=obj)
    for sign in (1.0, -1.0):
        s.tube((x - ladder, y, sign * half), (x + ladder, y, sign * half), BAR, 'knurl', obj=obj)
    return obj


def station(s, y=None, kind='over', half=None, x=0.0):
    """A free-standing pull-up bar: two uprights on feet, the bar across their tops (parallel handles: a short ladder
    on side rails). `y` defaults to BAR_Y. Other packages may use it for a low bar too."""
    y = BAR_Y if y is None else y
    frame = s.fresh()
    rail = LADDER if kind == 'neutral' else 0.0
    for sign in (1.0, -1.0):
        z = sign * FRAME_HALF
        s.beam((x, y + 0.04, z), (x, 0.03, z), 0.06, mat='frame', obj=frame)
        s.beam((x - 0.5, 0.03, z), (x + 0.5, 0.03, z), 0.07, depth=0.05, mat='frame', obj=frame)
        if rail:
            s.beam((x - rail - 0.03, y + 0.03, z), (x + rail + 0.03, y + 0.03, z), 0.05, mat='frame', obj=frame)
    top_bars(s, x, y, FRAME_HALF, kind, half, frame)
    return frame


# ---------------------------------------------------------------------------------------------- props on the body
BAND_SIDE = 0.05             # the strands of a band pass this far each side of the knee's middle (0.10: the outer one
                             # showed past the right shoulder and arm from behind; near the middle the trunk hides them)
BAND_UNDER = (0.08, 0.07)    # the band crosses the shin this far below the knee, this far in front of its line
BAND_LEG = (58.0, 100.0)     # the leg in the band: the thigh forward, the knee bent (rig.swing)


# Straight from the bar to the knee the strands ran through the head and the chest and showed on the back from behind
# (review: a blue line over the right shoulder blade and lat). They lie on the front of the body instead, on its middle
# line: off the trunk's spine line by these (up from the pelvis, forward) points — the face, the throat, the chest, the
# belly — then in front of the kneecap and round the shin. From the camera behind the head and the trunk cover them.
BAND_FRONT = ((0.64, 0.17), (0.55, 0.15), (0.47, 0.16), (0.36, 0.20), (0.20, 0.17), (0.05, 0.16))
BAND_KNEE = 0.08             # in front of the knee joint (the kneecap)
BAND_Z = -0.065               # the strands left of the middle, behind the head from the camera: at z 0 (-0.035) they
                             # showed past the right side of the neck down to the shoulders
# Review r5 (10-1): with the medium top 0.20 in front of the bar (OVER_TOP_AHEAD) the strands from the bar to the throat
# showed as two blue stubs right of the neck at f8-f11; further left they stay behind the head.
BAND_Z_MEDIUM = -0.17        # (-0.12 still left a blue edge at the jaw, pass2/u5-band.jpg)


def band(s, bar_y, leg, x=0.0, z=BAND_Z, body=None):
    """A rubber loop tied on the bar, hanging down in front of the body and stretched under the knee of `leg`."""
    knee, ankle = leg['knee'], leg['ankle']
    shin = norm(sub(ankle, knee))
    front = norm(mul(leg['pole'], 1.0))
    under = add(add(knee, mul(shin, BAND_UNDER[0])), mul(norm(sub(front, mul(shin, sum(front[i] * shin[i] for i in range(3))))), BAND_UNDER[1]))
    low = [(under[0], under[1], under[2] + k * BAND_SIDE) for k in (-1.0, 1.0)]
    cap = add(knee, mul(front, BAND_KNEE))
    s.rod((x, bar_y + 0.017, z - 0.022), (x, bar_y + 0.017, z + 0.022), 0.006, 'band')
    for k, end in zip((-1.0, 1.0), low):
        path = [(x + 0.016, bar_y - 0.01, z + k * 0.02)]
        for up, ahead in (BAND_FRONT if body else ()):
            p = body.at(up, ahead, z + k * 0.02)
            if p[1] < path[-1][1] - 0.03:
                path.append(p)
        path += [(cap[0], cap[1], cap[2] + k * BAND_SIDE), end]
        for a, b in zip(path, path[1:]):
            s.rod(a, b, 0.006, 'band')
    s.rod(low[0], low[1], 0.007, 'band')


# Band under BOTH soles, the legs straight (owner, issue 188: «резинка должна проходить по подошвам обеих ног, ноги
# прямые»). The loop is tied on the bar; its two strands hang down the front of the trunk (BAND_FRONT, hidden from behind),
# part in front of the knees to the outer sides of the ankles and pass under the soles, across both feet at the arches.
# From the camera behind the right strand shows along the right shin and foot and the loop under the soles, at every
# phase; it shortens as the feet rise.
BAND_LEGS = (14.0, 6.0, 8.0)  # thigh forward, knee bend, toes pointed (rig.swing): straight legs a little in front
BAND_WIDE = 0.065            # the strands this far outside the ankles' middle line
BAND_R = 0.008               # a strand (a flat band seen edge-on reads as a cord: 0.006 was lost at phone size)


def band_legs(body):
    return {side: swing(body.hip(sign), BAND_LEGS[0], BAND_LEGS[1], sign, abduct=-1.5, point=BAND_LEGS[2]) for side, sign in SIDES}


# Issue 195 (owner, 10-0 10-2: «резинка в верхней точке почему-то меняет направление в сторону атлета»; 10-1: «резинка
# должна крепиться по центру перекладины»). The strands always went through the points of BAND_FRONT (face, throat...):
# at the top those lie 0.13 BEHIND the bar, so the band ran from the bar back to the throat and then down. Sources (NASM,
# Bodybuilding.com): the band is looped over the middle of the bar and hangs straight down. With `straight` each strand
# is taut from the bar to the knee: it touches only the points of the body that stand out in front of that line (the
# face and chest near the hang) and never bends back toward the athlete. Row 10 (overhand) only; 10-1 tied at z 0.
BAND_Z_OVER = {'средний': 0.0}
BAND_TAUT_CLEAR = ((0.0, 0.0), (1.0, 0.0))   # 195 r3: by phase, straight strands this far further in front of the body points
BAND_TAUT_FRONT = None       # 195 r3: the body points of a straight strand (None: BAND_FRONT)
BAND_CREASE = None           # 195 r3: (up, forward[, side]) a straight strand runs taut to this point at the hip crease, then to the knee
# Review r3 (10-0 10-1 10-2: the band drawn over the back / neck): taut from the bar straight to the knee, the strands
# crossed the front of the waist far ahead of it (the belly lies back from the chest-knee line) and the camera behind and
# 45 deg to the right saw them past the right flank, over the back. Now each strand is taut from the bar over the front
# of the face and chest to the hip crease, all left of the middle (10-1 too: tied in the middle of the bar, then left: in the
# middle a sliver showed past the right flank at the hang), and
# only from there to the knee; 3-3.5 cm in front of the body points. Measured on the posed mesh (bandpen.py): the band
# 1.3-5.7 cm in front of the skin, none inside; seen from the camera only above the shoulders and below the hips (a few
# cm right under the shoulder line beside the neck at f2-f8).
BAND_CREASE = (-0.05, 0.17, -0.09)
BAND_CREASE_SIDE = -0.09     # the body points of a straight strand at this side too (None: the strand's own, z)
BAND_TAUT_CLEAR = ((0.0, 0.035), (0.3, 0.03), (1.0, 0.03))


def taut(path):
    """A stretched strand from path[0] to path[-1] over the points between: it keeps only the points that stand out in
    front (+x) of the line through their neighbours, so it never bends back toward the body."""
    chain = [path[0]]
    for p in path[1:]:
        while len(chain) > 1:
            a, q = chain[-2], chain[-1]
            k = (q[1] - a[1]) / (p[1] - a[1]) if p[1] != a[1] else 0.5
            if q[0] > a[0] + k * (p[0] - a[0]) + 1e-4:
                break
            chain.pop()
        chain.append(p)
    return chain


def band_feet(s, bar_y, legs, body, x=0.0, z=BAND_Z, straight=False, clear=0.0):
    """The loop from the bar down the front of the body to under both soles (straight: taut from the bar to the knee)."""
    s.rod((x, bar_y + 0.017, z - 0.022), (x, bar_y + 0.017, z + 0.022), BAND_R, 'band')
    under = {}
    for side, sign in SIDES:
        leg = legs[side]
        knee, ankle, up, toe = leg['knee'], leg['ankle'], norm(leg['sole']), norm(leg['toe'])
        front = norm(leg['pole'])
        cap = add(knee, mul(front, BAND_KNEE))
        arch = add(add(ankle, mul(up, -(ANKLE_HEIGHT + 0.012))), mul(toe, 0.04))
        outer = (arch[0], arch[1], arch[2] + sign * BAND_WIDE)
        side_of = add(add(ankle, mul(up, -0.035)), mul(toe, 0.04))
        side_of = (side_of[0], side_of[1], side_of[2] + sign * BAND_WIDE)
        path = [(x + 0.016, bar_y - 0.01, z + sign * 0.02)]
        for up_, ahead in ((BAND_TAUT_FRONT or BAND_FRONT) if straight else BAND_FRONT):
            p = body.at(up_, ahead + clear, (BAND_CREASE_SIDE if straight and BAND_CREASE_SIDE is not None else z) + sign * 0.02)
            if p[1] < path[-1][1] - 0.03:
                path.append(p)
        if straight and BAND_CREASE:
            path = taut(path + [body.at(BAND_CREASE[0], BAND_CREASE[1] + clear, (BAND_CREASE[2] if len(BAND_CREASE) > 2 else z) + sign * 0.02)])
        path += [(cap[0], cap[1], cap[2] + sign * 0.03)]
        if straight and not BAND_CREASE:
            path = taut(path)
        path += [side_of, outer]
        for a, b in zip(path, path[1:]):
            s.rod(a, b, BAND_R, 'band')
        under[sign] = outer
    s.rod(under[1.0], under[-1.0], BAND_R + 0.001, 'band')


# The belt weight was not noticed (issue 188, «дополнительное утяжеление незаметно»): a 20 kg plate (0.15 hid between
# the thighs), on a longer, thicker chain, so that it hangs at the knees where the camera from behind sees it between
# the legs; it swings a little behind the motion of the body (a pendulum lagging the rise), its face turning slightly.
BELT_PLATE = 0.215           # plate radius (a 20 kg plate is 0.225)
BELT_DROP = 0.58             # the plate's middle this far under the hook: below the knees, in front of the shins
BELT_SWAY = 5.0              # degrees forward / back
BELT_KNEES = 22.0            # the thighs apart for the plate (13: the chain ran through the thighs, hidden; pass 2)
BELT_FACE = -28.0            # its face turned this far from sideways toward the camera behind (edge-on it hid)


def belt_weight(s, body, t):
    ring = [(body.at(0.13, 0.012 + 0.13 * math.cos(i * math.pi / 8), 0.18 * math.sin(i * math.pi / 8)), 0.032) for i in range(16)]
    s.blob(ring, 'pad', 0.32)
    hook = body.at(0.1, 0.17)
    a = math.radians(BELT_SWAY * math.sin(2.0 * math.pi * t - 1.2))
    down = (math.sin(a), -math.cos(a), 0.0)
    plate = add(hook, mul(down, BELT_DROP))
    turn = math.radians(BELT_FACE + 6.0 * math.sin(2.0 * math.pi * t - 0.6))
    face = (math.sin(turn), 0.0, math.cos(turn))
    # review p1: «no chain is seen, the plate floats ... reads as a black ball». A dipping belt's chain runs from the D-rings
    # at the front of the hips (the right one in view from behind) down through the plate's hole: light steel links, drawn
    # as short rods so they read as a chain; the plate gets a light rim and hub.
    for k in (-1.0, 1.0):
        ring_at = body.at(0.12, 0.13, k * BELT_RINGS)
        s.rod(add(ring_at, (0.0, 0.025, 0.0)), add(ring_at, (0.0, -0.025, 0.0)), 0.012, 'steel')
        end = add(plate, mul(face, k * 0.03))
        n = 9
        for i in range(n):
            s.rod(lerp3(ring_at, end, i / n), lerp3(ring_at, end, (i + 0.8) / n), BELT_LINK, 'steel', 0.3)
    s.rod(add(plate, mul(face, -0.05)), add(plate, mul(face, 0.05)), 0.03, 'steel')          # the pin / hub
    s.disc(plate, face, BELT_PLATE, bias=0.0, thick=0.045)
    for radius, n, thick in ((BELT_PLATE * 0.97, 24, 0.011), (BELT_PLATE * 0.3, 12, 0.012)):   # the rim, the hub
        rim = [add(plate, circle_point(face, radius, 2.0 * math.pi * i / n)) for i in range(n + 1)]
        for k in (-1.0, 1.0):
            lip = mul(face, k * 0.026)
            for p0, p1 in zip(rim, rim[1:]):
                s.rod(add(p0, lip), add(p1, lip), thick, 'steel')


BELT_RINGS = 0.09            # the belt's D-rings this far each side of the middle (0.14: the strands touched the thighs)
BELT_LINK = 0.014            # a link of the chain (one 0.008 strand down the front: not seen at 720; 0.011 lost too)


def circle_point(normal, radius, angle):
    """A point on a circle of `radius` in the plane square to `normal` (a plate's rim)."""
    a = norm((normal[2], 0.0, -normal[0]))
    b = norm((normal[1] * a[2] - normal[2] * a[1], normal[2] * a[0] - normal[0] * a[2], normal[0] * a[1] - normal[1] * a[0]))
    return add(mul(a, radius * math.cos(angle)), mul(b, radius * math.sin(angle)))


BAND_BAR_Y = _band_bar()     # straight legs hang lower: a taller station for the band rows


# ---------------------------------------------------------------------------------------------- pull-ups on the bar
def pullup(s, t, o, grip='over', prop=None):
    """grip: 'over', 'under', 'neutral' or 'mixed' (right overhand, left underhand); prop: None, 'belt', 'band'."""
    phase = rep(t)
    kinds = {'mixed': ('over', 'under')}.get(grip, (grip, grip))
    width = o.get('Ширина хвата', 'средний')
    half = width_of(grip, width)
    bar_y = BAND_BAR_Y if prop == 'band' else BAR_Y
    body = hang_body(phase, bar_y, half, kinds)
    arms = {}
    smooth = grip == 'neutral' and not (prop == 'band' and width == 'средний')   # 195: 4, 8, 12-0 (12-1 not named)
    smooth = 'far' if smooth and prop != 'band' else smooth                         # 195 pass 4: SMOOTH_FAR on 4 8, not 12
    band_as_belt = grip == 'neutral' and prop == 'band' and width == 'средний'   # 220 (owner: «12-1 - должно быть точно
    smooth = 'far' if band_as_belt else smooth                                   # так же как и в 8-1 но с резинкой»)
    for (side, sign), kind in zip(SIDES, kinds):
        rod, back = grip_of(kind, sign)
        arms[side] = fist((0.0, bar_y, sign * half), rod, back, hang_pole(kind, half, sign, body, phase, (0.0, bar_y, sign * half), width, 'mixed' if grip == 'mixed' and kind == 'under' else None, smooth), shrug=lerp(HANG_SHRUG, 0.0, phase), **hang_keys(phase, kind, half))
    if grip == 'mixed' and MIXED_TURN_LIMIT is not None:   # 195: 5 9 13, the underhand (left) arm
        arms['l']['turn_limit'] = MIXED_TURN_LIMIT
    fill_arm(arms['r'], phase, FILL_LEVEL['under-mid' if width == 'средний' else 'under'] if grip == 'under' else (0 if band_as_belt else FILL_LEVEL['neutral']) if grip == 'neutral' and (prop == 'band' or width == 'узкий') else 0)  # 195: 3 7 11, 4-0 8-0 12-0; 220: 12-1 none (as 8-1)
    legs = band_legs(body) if prop == 'band' else hanging_legs(body, abduct=BELT_KNEES if prop == 'belt' else 0.0)
    pose = {'pelvis': body.pelvis, 'lean': body.lean, 'head': HEAD, 'legs': legs, 'arms': arms}
    if grip == 'mixed':
        pose['roll'] = lerp(*MIXED_ROLL, phase)
    s.figure(pose)
    station(s, bar_y, 'neutral' if grip == 'neutral' else 'over', half)
    if prop == 'belt':
        belt_weight(s, body, t)
    elif prop == 'band' and grip == 'over':   # 195: row 10 taut, 10-1 tied in the middle of the bar
        band_feet(s, bar_y, legs, body, z=BAND_Z_OVER.get(width, BAND_Z), straight=True, clear=table(BAND_TAUT_CLEAR, phase))
    elif prop == 'band':
        band_feet(s, bar_y, legs, body, z=BAND_Z_MEDIUM if kinds[0] == 'over' and 0.2 <= half < 0.3 else BAND_Z)


# ---------------------------------------------------------------------------------------------- rings
RING_HALF = 0.22             # the rings about shoulder width
RING_R = 0.09                # the middle line of a ring
RING_TURN = {'параллельный': (0.0, 0.0), 'супинированный': (80.0, 90.0)}   # rod turn from along x, bottom / top (55 at
                             # the hang hardly differed from the parallel grip at phone size)
RING_TWIST = {'параллельный': 0.0, 'супинированный': 25.0}   # the pole turned in (as TURNS): the palms fit all the way
RING_TWISTS = {'супинированный': ((0.0, 75.0), (0.04, 75.0), (0.12, 58.0), (0.173, 50.0), (0.292, 36.0), (0.429, 30.0), (1.0, 28.0))}
# (192: 45 from the middle of the way put the elbows 0.05 off the middle at the top, «в центр»)   # lifted, the hang wanted
                             # 106-111 of supination at 25 (limit 95): 55 there fits it (loop pr -93)
RING_LIFT = {'параллельный': 0.0, 'супинированный': 0.03}  # supinated: at the hang the wrist stopped 0.023 short of the
                             # ring (fist open round it, thumb and index splayed): the body this much higher there


RING_HANG = False            # True: the supinated rings take HANG_WAYS['under'] near the hang as the bar


def ring_pole(kind, sign, body, phase=None):
    if kind != 'neutral':
        return elbow_pole(kind, RING_HALF, sign, body, phase if RING_HANG else None)
    feet, back, out = RING_NEUTRAL_WAY
    return add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, sign * out))


def ring(s, hand, rod, top_y, obj):
    """A ring hanging from its strap, held at its lowest point with the rod of the fist along `rod`."""
    up = (0.0, 1.0, 0.0)
    centre = add(hand, mul(up, RING_R))
    points = [add(centre, add(mul(rod, RING_R * math.sin(2 * math.pi * k / 16)), mul(up, -RING_R * math.cos(2 * math.pi * k / 16))))
              for k in range(17)]
    for a_, b_ in zip(points, points[1:]):
        s.tube(a_, b_, 0.014, 'prop', obj=obj)
    top = add(centre, mul(up, RING_R + 0.014))
    s.beam(top, (top[0], top_y - 0.04, top[2]), 0.035, depth=0.004, up=(rod[2], 0.0, -rod[0]), mat='knurl', obj=obj)


def rings(s, t, o):
    phase = rep(t)
    grip = o.get('Хват', 'параллельный')
    turn = lerp(*RING_TURN[grip], phase)
    kind = 'neutral' if grip == 'параллельный' else 'under'
    body = hang_body(phase, BAR_Y + RING_LIFT[grip] * (1.0 - phase), RING_HALF, (kind, kind))
    arms, hands = {}, {}
    for side, sign in SIDES:
        rod, back = grip_of('neutral', sign, turn)
        hands[sign] = ((0.0, BAR_Y, sign * RING_HALF), rod)
        pole = turned(ring_pole(kind, sign, body, phase), model_shoulder(body, sign), hands[sign][0], sign * table(RING_TWISTS.get(grip, ((0.0, RING_TWIST[grip]), (1.0, RING_TWIST[grip]))), phase))
        arms[side] = fist(hands[sign][0], rod, back, pole, shrug=lerp(HANG_SHRUG, 0.0, phase), **hang_keys(phase, kind))
    fill_arm(arms['r'], phase, FILL_LEVEL['supinated'] if grip == 'супинированный' else 0)   # 195: 14-1
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': HEAD, 'legs': hanging_legs(body), 'arms': arms})
    frame = s.fresh()
    top = BAR_Y + 0.6
    for sign in (1.0, -1.0):
        ring(s, hands[sign][0], hands[sign][1], top, frame)
        s.beam((0.0, top, sign * FRAME_HALF), (0.0, 0.03, sign * FRAME_HALF), 0.06, mat='frame', obj=frame)
        s.beam((-0.5, 0.03, sign * FRAME_HALF), (0.5, 0.03, sign * FRAME_HALF), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((0.0, top, -FRAME_HALF), (0.0, top, FRAME_HALF), 0.07, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- one arm
ONE_HAND = 0.05              # the working hand this far to its side of the body's middle
ONE_TOP_AHEAD = 0.12
ONE_UNDER_TOP = (130.0, 0.12)
ONE_SHIFT = 0.13             # the body's middle this far from the hand (0.08: the face pressed into the working arm)
ONE_POLE = UNDER_WAY  # the working hand underhand, its elbow down and forward to the flank (sheet row 20: «локоть к
                             # боку»); overhand in front of the chest the solver turned the forearm ~95 deg over the rep


ONE_TURNS = UNDER_MEDIUM_TURNS   # the pole turned in (as TURNS): at 0 the
                             # hang wanted 115-135 of supination (limit 95); 60 all the way put the elbow across the chest


# The working hand OVERHAND, as the narrow overhand pull-up (the hand ~0.06 inside its shoulder): drawn underhand the
# hanging arm took 157 deg of upper-arm twist plus the forearm at its 95 limit (draft TWISTS), a wrung towel from the
# armpit to the wrist with the face in it; overhand the hang is the wide grip's 75 / 12, the elbow down and out to the
# side («локоть к боку»), the top that of the narrow grip (NARROW_TOP).
ONE_GRIP = 'under'           # 192, see ONE_REST below
ONE_TOP = (126.0, 0.11)       # (133 with the turned body bent the model 153: a lump)
ONE_OVER_TURNS = ((0.0, -35.0), (0.3, -35.0), (1.0, -20.0))


def one_pole(body, phase=1.0, shoulder=None, hand=None, top=None):
    if ONE_GRIP == 'over':
        feet, back, out = NARROW_POLE
        pole = add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, out))
        return pole if shoulder is None else turned(pole, shoulder, hand, table(ONE_OVER_TURNS, phase))
    way = ONE_POLE
    if top:                  # the free one-arm: ONE_POLE at the hang, `top` from ONE_FREE_BLEND[1] on
        a, b = ONE_FREE_BLEND
        k = min(1.0, max(0.0, (phase - a) / (b - a)))
        way = tuple(lerp(h, w, k * k * (3.0 - 2.0 * k)) for h, w in zip(ONE_POLE, top))
    elif ONE_HANG_WAY:
        a, b = HANG_BLEND
        k = min(1.0, max(0.0, (phase - a) / (b - a)))
        way = tuple(lerp(h, w, k * k * (3.0 - 2.0 * k)) for h, w in zip(ONE_HANG_WAY, ONE_POLE))
    feet, back, out = way
    pole = add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, out))
    if shoulder is None:
        return pole
    return turned(pole, shoulder, hand, table(ONE_TURNS if top else HELP_TURNS, phase))


def one_grip():
    return grip_of(ONE_GRIP, 1.0)


def one_arm_pose(phase, bar_y, x=0.0, shift=None, top=None):
    """The trunk under one hand (the right) at (x, bar_y, ONE_HAND); the right shoulder hangs under it."""
    hand = (x, bar_y, ONE_HAND)
    shift = ONE_SHIFT if shift is None else shift
    shoulder_z = ONE_HAND - shift + SHOULDER_SIDE   # the hand over the right side of the head
    dz = shoulder_z - ONE_HAND
    reach = HANG_REACH + HANG_SHRUG
    low = (x + BOTTOM_AHEAD, bar_y - math.sqrt(reach * reach - dz * dz), 0.0)
    bend, ahead = top or (ONE_TOP if ONE_GRIP == 'over' else ONE_UNDER_TOP)
    d = bent_reach(bend)
    high = (x - ahead, bar_y - math.sqrt(d * d - dz * dz - ahead ** 2), 0.0)
    right = lerp3(low, high, phase)
    middle = (right[0], right[1], ONE_HAND - shift)
    body = trunk_from(middle, lerp(-4.0, -15.0, phase))
    return body, hand


def helper_arm(body, hand, pole, phase=1.0, shoulder=None):
    """The free (left) hand round the working forearm below the wrist: an open hand, the palm on the forearm from the
    inside, the fingers up along it, curled round. The model's forearm is found from its shoulder and reach; overhead the
    collarbone lifts that shoulder toward the hand (HELP_LIFT at the hang, none at the top: draft TRACK)."""
    shoulder = shoulder or model_shoulder(body, 1.0)
    shoulder = add(shoulder, mul(norm(sub(hand, shoulder)), HELP_LIFT * (1.0 - phase)))
    elbow = two_bone(shoulder, hand, 0.275, 0.32, pole)
    along = norm(sub(hand, elbow))
    wrist = sub(hand, mul(along, 0.09))
    down = lerp(HELP_DOWN_HANG, HELP_DOWN, min(1.0, phase / 0.3))
    on = sub(wrist, mul(along, down))
    off = HELP_OFF
    if down > 0.23:           # 195 pass 5: the spot past the elbow (forearm 0.23 wrist-elbow), on the working upper arm
        along = norm(sub(elbow, shoulder))
        on = sub(elbow, mul(along, down - 0.23))
        off = HELP_OFF_UPPER
    if HELP_FINGERS_BACK:     # 195 pass 5: the fingers along the working arm away from its wrist (down it at the top)
        along = mul(along, -1.0)
    inside = norm(sub((0.0, 0.0, -1.0), mul(along, -along[2])))
    turn = HELP_GRIP_TURN
    if HELP_GRIP_TURN_TOP is not None:   # 195 pass 6: the palm rolls on to the far side toward the top (smoothstep)
        k = min(1.0, max(0.0, (phase - HELP_GRIP_BLEND[0]) / (HELP_GRIP_BLEND[1] - HELP_GRIP_BLEND[0])))
        turn = lerp(HELP_GRIP_TURN, HELP_GRIP_TURN_TOP, k * k * (3.0 - 2.0 * k))
    if turn:                  # 195 pass 4: the palm turned round the working forearm toward its front (degrees)
        ahead = norm(sub((1.0, 0.0, 0.0), mul(along, along[0])))
        r = math.radians(turn)
        inside = norm(add(mul(inside, math.cos(r)), mul(ahead, math.sin(r))))
    contact = add(on, mul(inside, off))
    return {'hand': contact, 'palm': mul(inside, -1.0), 'fingers': along, 'curl': 2.2,
            'pole': HELP_POLE, 'placed': True, **({'fixed_elbow': True} if HELP_FIXED else {})}


HELP_POLE = (0.3, -1.0, -0.6)  # the helping elbow down and out; with the fingers along the working forearm the solver
                             # keeps the elbow where the pose has it (fingers forward: wrist bent 135 in the loop)
HELP_DOWN = 0.08             # the helping hand this far below the wrist of the working arm (0.22, near the elbow: the
                             # helping arm went round behind the neck; 0.13: on the slanting forearm out of reach of
                             # the helping shoulder, the hand stopped at the chest - pass 2: at the wrist)
HELP_DOWN_HANG = 0.08         # near the hang lower on the forearm: at the wrist it was 0.07 past the helping arm's reach
HELP_OFF = 0.035             # its palm this far off the forearm's line (the forearm's half thickness there)
HELP_LIFT = 0.125            # (without it the hand was put 0.08 behind the forearm at the hang: open beside it)
HELP_GRIP_TURN = 0.0         # 195 pass 4: the helping palm this far (degrees) round from the forearm's inside to its front
HELP_OFF_UPPER = 0.05        # 195 pass 5: the palm's distance off the working upper arm's line (a spot past the elbow)
HELP_FINGERS_BACK = False    # 195 pass 5: True turns the helping fingers to point down the working arm (from its wrist)
HELP_GRIP_TURN_TOP = None    # 195 pass 6: the grip turn at the top (None: HELP_GRIP_TURN all the way)
HELP_GRIP_BLEND = (0.3, 0.6)  # 195 pass 6: phases between which the turn goes from HELP_GRIP_TURN to HELP_GRIP_TURN_TOP


def free_arm(body, phase=0.0, roll=0.0):
    """The left arm out to the side and a little forward for balance, reaching further out in the hard middle."""
    shoulder = rolled(model_shoulder(body, -1.0), body, roll)
    if FREE_HANG:
        return {'hand': add(shoulder, rolled_way(FREE_HANG, roll)), 'pole': rolled_way(FREE_HANG_POLE, roll)}
    out = 0.30 + 0.1 * math.sin(math.pi * phase)      # (0.2 and forward: hidden behind the turned trunk)
    return {'hand': add(shoulder, rolled_way((-0.04, -0.40 + 0.08 * math.sin(math.pi * phase), -out), roll)),
            'pole': rolled_way((-0.3, -0.4, -1.0), roll)}


# One arm, issue 188 (owner: «нельзя так ровно подтягиваться на 1 руке», «сделать движение естественнее», «вторая рука
# должна быть заметнее»). Sources (masterclass, fitnessvolt, gornation one-arm pull-up guides): the body hangs under the
# working hand and turns, some rotation is unavoidable, the chest comes to the working hand (many bring the bar toward
# the opposite shoulder), the free arm out to the side or down, the legs kept from swinging but a little kip at the hard
# part. Here: the body turns toward the working arm about its long axis (pose key 'roll') round the working shoulder,
# more as it rises; the legs uneven (the working side knee bent more, the free leg a little out and forward, kicking a
# little in the middle); the pull slower in the middle than at the ends (ONE_SLOW); the free arm reaching out there.
ONE_ROLL = (-4.0, -8.0)     # (192 r1: -8/-16 turned the forward elbow to the camera's side) degrees, hang -> top (- takes the right, working shoulder back: the chest to the right)
# Helped (15-0, 20-0), review p1: turned 14-30 the helping arm ran behind the head, its shoulder caved in mid-pull and
# it vanished at the top. Turned less, the helping elbow out to the side (and a little back): its upper arm is seen from
# behind beside the head, the forearm goes up in front of the face to the working forearm.
HELP_ROLL = (-4.0, -8.0)
HELP_ROLL_EASE = None        # 195 pass 4: phase by which the helped turn reaches its top value (None: linear all the way)
HELP_POLE_OUT = (0.0, 0.0, -1.0)
# Pass 2 (probes w-R1/s-p4..p6): near the hang the 'out' pole made the cold frames choose the elbow 100 deg round (the loop
# forced); down and a little forward there all frames choose 0. From the middle on the elbow goes out to the side, raised
# beside the head, so the helping arm stays in view to the top.
HELP_POLE_LOW = (0.3, -1.0, -0.3)
HELP_POLE_TURN = (0.173, 0.292)   # phases between which the pole goes from low to out
# Issue 192 (owner: «вторая рука должна всегда держаться за один и тот же участок кисти и сгибаться только в локте»): the
# grip slid from 0.12 to 0.03 below the wrist and the pole changed from low to out half way: the helping forearm turned
# 180 (pronation -93 -> +88 in one frame) and the shoulder swung. Now one spot (HELP_DOWN 0.08 all the way) and one pole
# (low): the helping elbow only bends, 12 -> 98, the forearm turns evenly (w-192-P1/s-b5 H2).
HELP_POLE_OUT = HELP_POLE_LOW
ONE_SLOW = 0.45              # phase + ONE_SLOW sin(2 pi phase) / 2 pi: quick off the hang, slow through the middle


def rolled(point, body, roll):
    """`point` turned with the body by pose key 'roll' (+ brings the right shoulder forward, as rendered)."""
    if not roll:
        return point
    d = sub(point, body.pelvis)
    return add(body.pelvis, rolled_way(d, roll))


def rolled_way(d, roll):
    r = math.radians(roll)
    c, s_ = math.cos(r), math.sin(r)
    return (d[0] * c + d[2] * s_, d[1], d[2] * c - d[0] * s_)


def one_arm_figure(t, bar_y, kneeling=False, helped=False):
    """The pose of a one-arm pull-up (the right hand on the bar): (pose, body)."""
    phase = rep(t)
    slow = phase + ONE_SLOW * math.sin(2.0 * math.pi * phase) / (2.0 * math.pi)
    roll = lerp(*(HELP_ROLL if helped else ONE_ROLL), slow)
    if helped and HELP_ROLL_EASE:     # 195 pass 4: the hang's turn given back by this phase (smoothstep), then the top's
        k = min(1.0, slow / HELP_ROLL_EASE)
        roll = lerp(*HELP_ROLL, k * k * (3.0 - 2.0 * k))
    body, hand = one_arm_pose(slow, bar_y, shift=HELP_SHIFT if helped else None, top=None if helped else ONE_FREE_TOP)
    # the body turns about a line half way between its middle and the working shoulder: that shoulder goes a little
    # behind the hand, the free side swings forward
    at = model_shoulder(body, 1.0)
    body = Body(add(body.pelvis, mul(sub(at, rolled(at, body, roll)), 0.5)), body.lean)
    at = rolled(model_shoulder(body, 1.0), body, roll)
    pole = rolled_way(one_pole(body, slow, at, hand, None if helped else ONE_FREE_WAY), roll)
    keys = FROM_REST if ONE_REST else {'lift': ONE_LIFT * (1.0 - slow)}
    arms = {'r': fill_arm(fist(hand, *one_grip(), pole, shrug=lerp(HANG_SHRUG, 0.0, slow), **keys), phase, 0 if helped else FILL_LEVEL['one arm'])}   # 195: 15-1 20-1
    arms['l'] = helper_arm(body, hand, pole, slow, at) if helped else free_arm(body, slow, roll)
    if helped and HELP_FIST:
        arms['l'] = helper_fist(body, hand, pole, slow, at, roll)
    elif helped:
        k = max(0.0, min(1.0, (slow - HELP_POLE_TURN[0]) / (HELP_POLE_TURN[1] - HELP_POLE_TURN[0])))
        arms['l']['pole'] = rolled_way(lerp3(HELP_POLE_LOW, HELP_POLE_OUT, k * k * (3.0 - 2.0 * k)), roll)
    if kneeling:
        legs = kneel(body)
    else:
        kick = ONE_KICK * math.sin(math.pi * slow)
        legs = {'r': swing(body.hip(1.0), 16.0 + 6.0 * kick, 80.0, 1.0, point=25.0),
                'l': swing(body.hip(-1.0), 2.0 + 14.0 * kick, 40.0 + 15.0 * kick, -1.0, abduct=7.0, point=20.0)}
    pose = {'pelvis': body.pelvis, 'lean': body.lean, 'head': HEAD, 'roll': roll, 'legs': legs, 'arms': arms}
    return (mirrored(pose) if helped and HELP_MIRROR else pose), body


# Pass 2 (owner: «вторая рука должна быть более видна»): with the right hand working the helping left arm is on the far
# side from the camera behind on the right, and reaching across the head to the working forearm it was hidden by the
# head and the trunk in every phase (w-R1/lf3-help.jpg). The helped variants are drawn mirrored: the LEFT hand works,
# the RIGHT arm helps, on the camera's side, its upper arm raised beside the head, the forearm across to the working one.
HELP_MIRROR = True
# Issue 192 (owner, 15-1 20-1: «локоть рабочей руки должен сгибаться вперёд, движение атлета идёт строго вверх, сделать
# естественно»; 15-0 20-0: «рука на перекладине - чёткая ровная траектория»). Overhand the working elbow went down and
# out to the side and the turned body swung. Sources (FitnessVolt, Bodybuilding.com, Bullbarfit: one-arm pull-up / chin-up):
# the upper arm close to the body, the shoulder pulled down first, the body kept straight, a little rotation only. Now the
# working hand underhand (one-arm chin-up), the elbow down in FRONT of the body as the two-arm underhand (UNDER_WAY, the
# medium underhand turns), the arm as a warm loop lifted at the hang as the two-arm hang (the wrung hang of 'rack' gone:
# upper-arm twist as the two-arm chin-up); the turn of the body and the kick of the legs much smaller.
ONE_REST = False             # True: the working arm from rest every frame (FROM_REST, the overhand of round 188)
# Review r1 (15-1 20-1: the free arm lifted out by f3-f6 and held there, a bent wing; in 15-1 its hand reached the left
# post): FREE_HANG puts the free hand at one place off its shoulder (front, up, out; the body's frame turned with it),
# the arm hanging relaxed by the side, the elbow a little bent and back. None: the old reach out to the side.
FREE_HANG = (0.04, -0.52, -0.10)
FREE_HANG_POLE = (-1.0, -0.2, -0.3)
ONE_HANG_WAY = None          # as HANG_WAYS for the working arm (None: ONE_POLE all the way)
ONE_LIFT = 0.08
ONE_KICK = 0.3
HELP_FIST = False
# Review r5 (15-1 20-1: at f6-f11 the working elbow went out to the side, the upper arm level at the top, «локоть рабочей
# руки должен сгибаться вперёд»): the top was 0.12 behind the bar with the wrist 0.15 over the shoulder, so the elbow
# could only come level with the shoulder. Now the shoulder comes up to the hand (bar 0.21 in front, wrist 0.05 over
# the shoulder) and the pole goes down from 0.173 on: at the top the elbow is 0.19 under the shoulder, 0.21 in front,
# 0.035 inside its width, the forearm near vertical (probe P1, pass2/u6-z.jpg; every frame chooses 0).
ONE_FREE_WAY = (1.0, -0.2, 0.15)   # free one-arm: the pole way toward the top (None: ONE_POLE all the way)
ONE_FREE_BLEND = (0.173, 0.429)
ONE_FREE_TOP = (130.0, 0.21)          # free one-arm (15-1 20-1): (bend, bar ahead) of the top, None: ONE_UNDER_TOP
HELP_SHIFT = None             # helped: the body's middle this far from the hand (None: ONE_SHIFT)
HELP_SPOT = 0.06             # the helping fist this far below the working wrist, the same spot in every frame
HELP_FIST_POLE = (0.3, -1.0, -0.6)
HELP_ROD = 1.0
# Issue 195 (owner, 15-0 20-0: «правая рука не должна проходить сквозь тело и голову, правое плечо странное»): the helping
# arm (right, mirrored) went up across the face: at f0-f3 its upper arm 4.3 cm inside the head, from f6 on its forearm and
# elbow up to 7.4 cm inside the chest (w-195-A meshpen, 0.15 off the shoulder joint). Cause: the body hung only 0.13 off
# the working hand and the helping elbow was steered straight down (pole LOW), so the helping arm had to cross the head
# and fold its elbow into the chest. Now the body 0.18 off the hand, the helping elbow forward and down (out of the
# chest), the hand one spot 0.16 below the working wrist (as 192: the same spot all the way), and the working arm's own
# turn table (HELP_TURNS, helped only; 15-1 20-1 keep ONE_TURNS): head <= 1.3 cm at f0-f2, chest <= 1.6 cm (probe h25).
HELP_SHIFT = 0.18
HELP_POLE_LOW = HELP_POLE_OUT = (1.0, -0.6, -0.15)
HELP_DOWN = HELP_DOWN_HANG = 0.16
HELP_TURNS = ((0.0, 100.0), (0.079, 92.0), (0.173, 72.0), (0.292, 56.0), (0.429, 48.0), (0.571, 38.0), (1.0, 34.0))
# 195 pass 2 (lead: the head still covered the helping upper arm at f0-f2, 1.2 cm inside): the helping elbow comes UP and
# forward at the hang (LOW), in front of the face, and forward, level and a little out from the middle of the way (OUT:
# up 0.6 put the elbow high beside the face at the top, a wing); the elbow kept where the pole says (battery opt-in
# 'fixed_elbow': the solver's own turns of this arm forced the loop). Grip spot unchanged (0.16, one spot). Head 0
# vertices in every frame, chest <= 1.5 cm at f9-f11 (probes k2, m2; meshpen 0.10 off the shoulder joint).
HELP_POLE_LOW, HELP_POLE_OUT = (0.4, 1.0, 0.0), (1.0, 0.2, -0.3)
HELP_FIXED = True            # 195: battery arm key 'fixed_elbow' on the helping arm (the elbow where its pole says)
# Lead's review of pass 2 (15-0 20-0 f9-f11): the elbow out to the side at shoulder height (pole (1, 0.2, -0.3)) read as a
# wide blob with a hand sticking out right of the trunk. Out pole forward, a little down and in: the helping elbow in
# front of the chest below the hand, the forearm rising across the chest to the working wrist, the arm inside the
# trunk's outline from the camera behind (draft dh8). Elbow 10-14 cm off the chest skin; only the upper arm's root at
# the armpit (0.12 from the shoulder joint) lies in the chest mesh, as in the old finals; head 0 from f3 (f0-f2 <= 1.7 cm).
HELP_POLE_OUT = (1.0, -0.5, 0.1)
# Review r6 (15-0 20-0, NOT CURED): at f0-f4 the helping arm ran over the back of the head and the jaw (the straight arm from
# the right shoulder to the hand over the head, the pole cannot bend it there); at f8-f11 its elbow stuck out right of the
# trunk, the arm across the upper back. Now the palm goes round to the FRONT of the working forearm (60 deg from its
# inside): the hand 4-5 cm further forward, so the arm rises in front of the face, behind the head from the camera; the
# elbow forward and in (LOW), then forward, a little down and in front of the sternum (OUT): 3-6 cm off the chest skin
# at f7-f11, hidden by the trunk (helpvis.py, probe r1: outside the silhouette 223-456 vertices at f7-f10, 22 at f11,
# was 739-316; over the head 59/44/14 at f0-f2, was 250/177/0; forearm and hand 0 inside the trunk in every frame).
HELP_POLE_LOW, HELP_POLE_OUT = (1.0, 0.2, 0.5), (1.0, -0.3, 0.62)
HELP_GRIP_TURN = 60.0
# Review r11 (15-0 20-0 f8-f11: pink fingers on the chin, a blob at the jaw): at the top the working wrist is 6-7 cm over
# the chin and its elbow 11 cm under it, so every spot on the working forearm is at the jaw (w-195-A/h5/grip.py). Pass 5:
# spot 0.21 with the palm at 60 still showed in the gap between chin and working forearm (0.9 cm in the chest at f10); past
# the elbow (0.27) the hand slid 31 -> 40 -> 13 cm; fingers down the arm (HELP_FINGERS_BACK) slid 24 -> 32. Pass 6: ONE
# spot 0.21 below the wrist (17.8-19.3 cm along the working forearm) and the palm on the forearm's FAR side (150 round
# from its inside): from the app camera 0 helping-hand vertices seen from f5 to f11 (turn 90: 9-11k, 120: 0.3-1.1k), hand
# and forearm 0 inside the trunk, over the head f0/f1/f2 7/2/0 vertices (pass 4 59/44/14), CHOICE 0.
HELP_DOWN = HELP_DOWN_HANG = 0.21
HELP_GRIP_TURN = 150.0
# Issue 220 (owner, 15-0 20-0: «правая рука выглядит крайне неестественно, правое плечо исчезает в первой фазе ... кистью
# правой руки атлет держится за запястье левой руки»; sources: hybridcalisthenics one-hand pull-ups, fitnessvolt one-arm
# pull-up: the free hand ON the working wrist, both arms pull). The open palm 21 cm down the working forearm (195) folded
# the helping arm across the face at the hang, its shoulder turned away from the camera. Now the helping hand is a FIST
# closed round the working wrist (helper_fist): its middle HELP_SPOT below the wrist joint of the working forearm AS THE
# MODEL DRAWS IT (HELP_WRIST_ARM: that forearm's line per phase, measured on the solved loop, w-220-D/cmpwrist.py; the
# generator's own estimate was 3.5-6.4 cm off), HELP_WRIST_OFF toward the helping hand (the palm on the skin), the back
# of the hand forward (HELP_WRIST_TURN 90: the other side bent the wrist 43-62 to the side and flipped twice); the elbow
# by HELP_WRIST_POLES: up and out at the hang (the arm raised beside the head, its shoulder seen), forward and out on the
# way, down and forward at the top; the collarbone lifts that shoulder HELP_WRIST_LIFT at the hang (none at the top).
# Probe d1 (w-220-D): palm 4.1-5.5 cm below the working wrist joint, 3.3-4.6 off its line, fingertips -1.6..+0.8 cm
# of its skin, wrist straight (side <= 6), head <= 0.4 cm (upper arm by the ear at f0), forearm/hand 0 in the trunk.
# At the hang the helping forearm stood at the battery's turn limit (95, f0-f3): the hand could not face the wrist and
# its fingers closed round a line 57 deg off its knuckles, a claw beside the wrist (close-ups, w-220-D/look/zd1-hand6);
# turning the hand 60 instead of 90 changed nothing (e2). HELP_WRIST_LIMIT: battery's opt-in 'turn_limit' (as 16-1
# 115, the mixed grip 130) 120 at the hang, back to 95 by phase 0.35: knuckles 33-36 deg off the wrist f0-f3, the
# fingers round its front (e1).
HELP_WRIST_LIMIT = (120.0, 0.35)
HELP_FIST = True
HELP_SPOT = 0.04
HELP_WRIST_OFF = 0.015
HELP_WRIST_TURN = 90.0
HELP_WRIST_POLES = ((0.0, (0.0, 0.25, -1.0)), (0.3, (0.7, 0.05, -0.7)), (0.6, (0.8, -0.5, -0.3)), (1.0, (0.6, -0.75, -0.2)))
HELP_WRIST_LIFT = 0.10
HELP_WRIST_ARM = ((0.0, (-0.0712, 0.9795, 0.1884)), (0.0293, (-0.1046, 0.9578, 0.2677)), (0.1136, (-0.2178, 0.9088, 0.3560)),
                  (0.2359, (-0.3900, 0.8639, 0.3187)), (0.3614, (-0.5007, 0.8220, 0.2712)), (0.4598, (-0.5611, 0.7913, 0.2428)),
                  (0.5402, (-0.6023, 0.7737, 0.1966)), (0.6386, (-0.6317, 0.7530, 0.1841)), (0.7641, (-0.6480, 0.7358, 0.1965)),
                  (0.8864, (-0.6406, 0.7411, 0.2010)), (0.9707, (-0.6246, 0.7546, 0.2012)), (1.0, (-0.6658, 0.7161, 0.2094)))
# Issue 228 (owner, 15-0 20-0: «правое плечо не должно выгибаться и изгибаться, хват правой руки нужно проработать
# детальнее»; W/w-228-D/STATE.md). The fist was closed round a BAR 1.45 cm thick put 1.5 cm off the axis of a wrist that
# is 1.7-3.4 cm from axis to skin: the fingers went 1-2 cm into the skin, splayed, the forefinger stood out at the top
# and the thumb lay along the forearm. Now the battery closes it round the wrist itself (opt-in arm keys, battery
# GRIP_RADIUS): round a rod HELP_GRIP_RADIUS thick on the wrist's axis (the palm on the skin: HELP_WRIST_OFF 0), the thumb
# straight round it (HELP_THUMB_LEAN 0, a bar's 0.6 leans it along) onto a thinner rod (HELP_THUMB_RADIUS: the wrist is
# flat on the thumb's side), and the same fist in every frame (battery 'grip_hold': the rod HELP_GRIP_HOLD across the palm).
# Probe h3 (loop solve, w-228-D/d228.py): pads -1.1..+0.6 cm of the working skin (f3-f11 -0.4..+0.5), palm -0.1..-0.8,
# thumb tip +0.2..+0.9 across the back of the wrist (base: pads -1.0..-2.0, thumb along); the app camera sees the thumb
# round the wrist at f0-f6 (base: no hand). The shoulder: its corner at the arm/lat junction at the hang (f0-f3) is the
# armpit seam that round 228 A fills on the hangs; the helping arm takes the same keys (ROOT_228), the corner softens.
# (HELP_WRIST_TURN does not act any more: with the palm on the axis the hand turns round the wrist with its forearm.)
HELP_GRIP_RADIUS = 0.030
HELP_THUMB_LEAN = 0.0
HELP_THUMB_RADIUS = 0.020
HELP_GRIP_HOLD = 20.0
HELP_WRIST_OFF = 0.0
HELP_ARM_KEYS = ROOT_228
# Round 228, second pass (coordinator: the outline still arched over the top at f0-f2 and kinked where the elbow knob
# meets the deltoid at f4-f6; the upper arm twisted +91 -> -52 deg over the loop and that twist pulled the deltoid and
# shoulder skin). HELP_VIA: the battery's 'via' (row 21, W/w-220-B) per phase, found by fixed-point iteration on the
# loop solve (W/w-228-D/loop.sh with B's want_twist experiment, not in G): upperarm01 (the shoulder) takes the turn,
# upperarm02 stays at 19-21 deg in every frame (range 2, step 1; was 90 -> -51, range 143, step 30). HELP_WRIST_LIFT
# 0.05: the collarbone 33 deg at the hang (was 46), the shoulder still clear of the head (round 220's fix kept).
# The hang elbow out and back (first HELP_WRIST_POLES entry): the forearm reaches the hand's turn, the fist no longer
# tilts at f0-f2 (turn excess 3/2/0 deg, was 23/19/12). HELP_THUMB_TURN: battery opt-in 'thumb_turn', the thumb's
# metacarpal turned about the rod before the thumb closes, the thumb opposite the fingers round the wrist.
HELP_VIA = (
            (0.0, (0.9553, -0.2571, -0.1460)),
            (0.0293, (0.9574, -0.2424, -0.1571)),
            (0.1136, (0.9689, -0.1602, -0.1888)),
            (0.2359, (0.9703, 0.0773, -0.2294)),
            (0.3614, (0.9043, 0.3538, -0.2387)),
            (0.4598, (0.8396, 0.5220, -0.1506)),
            (0.5402, (0.7833, 0.6205, -0.0381)),
            (0.6386, (0.6929, 0.6944, 0.1940)),
            (0.7641, (0.5291, 0.6923, 0.4907)),
            (0.8864, (0.4285, 0.6506, 0.6270)),
            (0.9707, (0.3668, 0.6542, 0.6614)),
            (1.0, (0.3401, 0.6596, 0.6703)))
HELP_WRIST_LIFT = 0.05
HELP_WRIST_POLES = ((0.0, (0.8, -0.2, -1.0)),) + HELP_WRIST_POLES[1:]
HELP_THUMB_TURN = -50.0
# Round 228, the hand sent back (coordinator: the four fingers a finger-width apart, a comb of 3-4 tips 2-3 draft px past
# the far edge of the working forearm at f0-f5, the pads 1 cm in at f0-f2). Battery opt-in 'grip_skin' (GRIP_SKIN): the
# fingers side by side, each closed as a whole onto the real skin of the working wrist in every frame (its three joints
# turn together: the fist's shape stays). 'hold_flex' (HELP_HOLD_FLEX, per phase): the fist turned round the working
# wrist toward the helping arm's side (the helping wrist bends for it) at the hang and on the way up, where the tips
# reached the far edge (none from phase 0.76 on). HELP_GRIP_RADII (per phase, in place of HELP_GRIP_RADIUS): the palm
# further out of the wrist's axis where the turned hand lies on its wide side (f3-f6). Probe n6b/n6c (W/w-228-D/d228.py,
# loop solve): pads -0.2..-0.4 cm (three-ray inside test), tips past the outline 0.0-0.1 draft px, neighbouring fingers
# 0.0-0.2 cm apart, thumb 133-165 deg, upperarm02 19-25 deg (range 6, step 3).
HELP_GRIP_SKIN = {'fist': (0.9, 1.0, 0.67), 'width': 0.017, 'little': 0.0155, 'turn': 45.0}
HELP_ARM_KEYS = dict(ROOT_228, grip_skin=HELP_GRIP_SKIN)
HELP_HOLD_FLEX = ((0.0, -80.0), (0.0293, -76.0), (0.1136, -58.0), (0.2359, -48.0), (0.3614, -40.0), (0.4598, -30.0),
                  (0.5402, -16.0), (0.6386, -4.0), (0.7641, 0.0), (1.0, 0.0))
HELP_GRIP_RADII = ((0.0, 0.035), (0.1136, 0.036), (0.2359, 0.042), (0.3614, 0.046), (0.4598, 0.046), (0.5402, 0.040),
                   (0.6386, 0.035), (1.0, 0.035))


def helper_fist(body, hand, pole, phase, shoulder, roll):
    """The free hand closed round the working wrist HELP_SPOT below its joint (the same spot all the way): the fingers
    round it, the thumb the other way; the elbow where HELP_WRIST_POLES says, from rest every frame (nothing tried round
    it)."""
    shoulder = add(shoulder, mul(norm(sub(hand, shoulder)), HELP_LIFT * (1.0 - phase)))
    elbow = two_bone(shoulder, hand, 0.275, 0.32, pole)
    along = norm(sub(hand, elbow))
    on = sub(hand, mul(along, 0.09 + HELP_SPOT))
    if HELP_WRIST_ARM:
        # the working forearm as the model draws it (its line per phase, measured on the solved loop): the wrist joint
        # 0.086 below the middle of the bar along it and 0.035 toward the back of that fist
        along = norm(tuple(table([(p, w[k]) for p, w in HELP_WRIST_ARM], phase) for k in range(3)))
        back = one_grip()[1]
        back = norm(sub(back, mul(along, sum(a * b for a, b in zip(back, along)))))
        on = sub(add(hand, mul(back, 0.035)), mul(along, 0.086 + HELP_SPOT))
    inside = norm(sub((0.0, 0.0, -1.0), mul(along, -along[2])))
    if HELP_WRIST_TURN:
        ahead = norm(sub((1.0, 0.0, 0.0), mul(along, along[0])))
        r = math.radians(HELP_WRIST_TURN)
        inside = norm(add(mul(inside, math.cos(r)), mul(ahead, math.sin(r))))
    way = tuple(table([(p, w[k]) for p, w in HELP_WRIST_POLES], phase) for k in range(3))
    keys = dict(FROM_REST, rack_lift=HELP_WRIST_LIFT * (1.0 - phase)) if HELP_WRIST_LIFT else FROM_REST
    if HELP_WRIST_LIMIT:
        k = min(1.0, phase / HELP_WRIST_LIMIT[1])
        keys = dict(keys, turn_limit=lerp(HELP_WRIST_LIMIT[0], 95.0, k * k * (3.0 - 2.0 * k)))
    # mirrored() keeps a fist's grip as it is (both hands on one bar): the rod and the back of this hand are given
    # mirrored already, so that they come out along the mirrored working wrist
    flip = (lambda v: (v[0], v[1], -v[2])) if HELP_MIRROR else (lambda v: v)
    if HELP_VIA:                                            # issue 228, see HELP_VIA
        keys = dict(keys, via=[norm(tuple(table([(p, w[k]) for p, w in HELP_VIA], phase) for k in range(3)))])
    if HELP_GRIP_RADIUS:                                    # issue 228, see HELP_GRIP_RADIUS
        keys = dict(keys, grip_radius=HELP_GRIP_RADIUS, thumb_lean=HELP_THUMB_LEAN, thumb_radius=HELP_THUMB_RADIUS,
                    grip_hold=HELP_GRIP_HOLD, thumb_turn=HELP_THUMB_TURN, **(HELP_ARM_KEYS or {}))
    if HELP_HOLD_FLEX:                                      # issue 228, see HELP_HOLD_FLEX
        keys = dict(keys, hold_flex=table(HELP_HOLD_FLEX, phase))
    if HELP_GRIP_RADII:                                     # issue 228, see HELP_GRIP_RADII
        keys = dict(keys, grip_radius=table(HELP_GRIP_RADII, phase))
    return fist(add(on, mul(inside, HELP_WRIST_OFF)), flip(mul(along, HELP_ROD)), flip(inside), rolled_way(way, roll), **keys)


def mirrored(pose):
    """The pose mirrored left for right (z -> -z, the sides swapped, the turn reversed). A fist's grip stays: both hands
    on a bar hold it with the same rod (grip_of)."""
    def flip(v):
        return (v[0], v[1], -v[2])
    def side(d):
        return {k: (flip(v) if isinstance(v, (tuple, list)) and len(v) == 3 and k != 'grip' else v) for k, v in d.items()}
    out = dict(pose, pelvis=flip(pose['pelvis']), roll=-pose.get('roll', 0.0))
    out['legs'] = {'r': side(pose['legs']['l']), 'l': side(pose['legs']['r'])}
    out['arms'] = {'r': side(pose['arms']['l']), 'l': side(pose['arms']['r'])}
    return out


def one_arm(s, t, o):
    pose, body = one_arm_figure(t, BAR_Y, helped=o.get('Поддержка') == 'со второй рукой')
    s.figure(pose)
    station(s, BAR_Y)


# ---------------------------------------------------------------------------------------------- Australian pull-ups
LOW_BAR = 1.0                # the bar at about hip height
AUS_HALF = {'обратный': 0.22, 'прямой': 0.27}
AUS_TOUCH = 0.006            # at the top the bar this far off the chest skin
# Issue 192 (owner, 16-1: «локти не должны резко менять положение в 3 фазе ... плавно, вдоль тела»): the round-188 table
# turned the elbows 80 -> 110 -> 80 over the last 0.2 of the way: they swung in under the back and out again (0.15 ->
# 0.02 -> 0.13 off the middle in two frames). Sources (inverted row: elbows by the sides, pulled toward the hips, chest to
# the bar): the pole a little toward the feet and a table that rises evenly and eases off at the top; every frame
# chooses 0, the elbow moves 0.02-0.05 per frame all the way (probes w-192-P1/s-b3..s-b8, B6).
AUS_OVER_TURNS = ((0.0, 50.0), (0.3, 75.0), (0.75, 92.0), (1.0, 82.0))
AUS_OVER_FEET = 0.3
AUS_OVER_OUT = 0.6
# Issue 195 (owner, 16-1: «локти не должны входить в корпус и сваливаться к центру»): the table above turned the elbows
# 50 -> 92 toward the middle: 0.05 off the midline at f8, the elbow 0.058 inside the trunk. Sources (inverted row, overhand:
# elbows 45-70 deg from the trunk, out and back, never into the ribs). Turned evenly 45 the elbows stay 0.21-0.24 off the
# midline all the way, but the forearm then wants up to 111 of pronation (solver limit 95; forearm ~80-90 [AAOS 80] plus
# the hand a little diagonal on the bar): battery's opt-in 'turn_limit' 115 for these arms, every frame chooses 0 (b5).
AUS_OVER_TURNS = ((0.0, 45.0), (1.0, 45.0))
AUS_TURN_LIMIT = 115.0
AUS_REST = False             # (from rest the overhand forearm wanted 120-135 of pronation: the hand 25-40 deg off the bar)
HEEL = (0.07, 0.06)         # from the ankle along the sole and back along the foot to the back of the heel


def supine(heel, rise):
    """The body straight from the heels on the floor, `rise` degrees over level, face up, head toward -x."""
    a = math.radians(rise)
    u = (-math.cos(a), math.sin(a), 0.0)              # toward the head
    toe = (math.sin(a), math.cos(a), 0.0)             # the toes up, square to the leg
    # 'sole' is the foot's own up (from the sole to the instep, rig.planted): toward the head here. Toward the feet it
    # turned the shoe over, the laces away from the body and the sole against the shin (owner: «кроссовки одеты неправильно»).
    sole = u
    ankle = add(add(heel, mul(sole, HEEL[0])), mul(toe, HEEL[1]))
    pelvis = add((ankle[0], ankle[1], 0.0), mul(u, LEG_LINE))
    return Body(pelvis, -(90.0 - rise)), ankle, toe, sole


def solve_for(test, low, high):
    for _ in range(40):
        middle = 0.5 * (low + high)
        low, high = (middle, high) if test(middle) < 0.0 else (low, middle)
    return 0.5 * (low + high)


def australian(s, t, o):
    phase = rep(t)
    grip = o.get('Хват', 'обратный')
    kind = 'under' if grip == 'обратный' else 'over'
    half = AUS_HALF[grip]
    heel = (0.0, 0.0, 0.0)
    skin = CHEST_SKIN['lying'] + BAR + AUS_TOUCH
    chest = lambda rise: supine(heel, rise)[0].at(NIPPLES, skin)
    top_rise = solve_for(lambda r: chest(r)[1] - LOW_BAR, 5.0, 60.0)
    bar_x = chest(top_rise)[0]
    hands = {sign: (bar_x, LOW_BAR, sign * half) for _, sign in SIDES}

    def short(rise):
        body = supine(heel, rise)[0]
        shoulder = model_shoulder(body, 1.0)
        way = sub(hands[1.0], shoulder)
        return HANG_SHARE * reach_along(body, way) - length(way)
    low_rise = solve_for(short, top_rise - 40.0, top_rise)
    body, ankle, toe, sole = supine(heel, lerp(low_rise, top_rise, phase))
    legs = {side: {'ankle': (ankle[0], ankle[1], sign * 0.09), 'toe': toe, 'sole': sole, 'pole': body.front}
            for side, sign in SIDES}
    arms = {}
    for side, sign in SIDES:
        rod, back = grip_of(kind, sign)
        # the back of the hand toward the feet (overhand) or the head (underhand), square to the forearm
        back = (1.0, 0.0, 0.0) if kind == 'over' else (-1.0, 0.0, 0.0)
        out = AUS_OVER_OUT if kind == 'over' else 0.4      # the elbows back at ~45 deg, not flared (sources)
        # (no FROM_REST: from rest the overhand forearm wanted 142-148 of pronation, the hand 50 deg off the bar; the loop's
        # forced turn 60 keeps it on the bar, and the r6 review found every frame of 16-1 clean)
        pole = add(mul(body.front, -1.0), (0.0, 0.0, sign * out))
        if kind == 'over':
            pole = add(pole, mul(body.spine, -AUS_OVER_FEET))
            # review p1 (16-1): the cold low frame left the hands open past the bar; the pole turned per phase as the
            # warm loop's choices wanted (probes w-R1/s-u1), so every frame chooses 0 and the fist closes on the bar
            pole = turned(pole, model_shoulder(body, sign), hands[sign], sign * table(AUS_OVER_TURNS, phase))
        arms[side] = fist(hands[sign], rod, back, pole, **(FROM_REST if AUS_REST and kind == 'over' else {}))
        if kind == 'over' and AUS_TURN_LIMIT is not None:   # 195: 16-1, battery arm key 'turn_limit'
            arms[side]['turn_limit'] = AUS_TURN_LIMIT
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': 1.0, 'legs': straight_knees(body, legs, every=True), 'arms': arms})
    station(s, LOW_BAR, 'over', x=bar_x)


# ---------------------------------------------------------------------------------------------- assisted machine
GRAV_PAD_LOW = 0.5           # the knee pad's top at the bottom of the movement
GRAV_TOWER = 0.58           # the tower in front of the athlete: he kneels facing it, its stack before his face and chest
GRAV_HALF = 0.36
GRAV_ENDS = 0.5              # the top arms that carry the handles, off the middle


def kneel(body):
    return {side: swing(body.hip(sign), -6.0, 90.0, sign, point=30.0) for side, sign in SIDES}


def pad_top(legs):
    return min(legs['r']['knee'][1], legs['r']['ankle'][1]) - KNEE_PAD


def _grav_bar():
    body = hang_body(0.0, 0.0, WIDTH['средний'], ('over', 'over'))
    return round(GRAV_PAD_LOW - pad_top(kneel(body)), 2)


GRAV_BAR = _grav_bar()


# Review p1 (19-0, 19-1): at the top the near elbow pointed out and forward, the upper arm end-on to the camera and
# thick. On the machine the parallel-grip elbows go down and back along the sides (trunk frame: toward the feet, the
# back, out), less out at the top.
GRAV_NEUTRAL_WAYS = ((1.0, 0.0, 0.45), (1.0, 0.2, 0.3))   # hang, top (pass 2: with (1, .35, .2) at the top and lift 0.05
# the warm loop carried a dark fold into the left shoulder at the hang of 19-0, w-R1/ba2/p8-19var*.jpg)


GRAV_NEUTRAL_OWN = False     # 192: the machine's parallel grip goes as the bar's (NEUTRAL_WAY, TURNS): elbows forward


def grav_neutral_pole(body, sign, phase):
    feet, back, out = (lerp(a, b, phase) for a, b in zip(*GRAV_NEUTRAL_WAYS))
    return add(add(mul(body.spine, -feet), mul(body.front, -back)), (0.0, 0.0, sign * out))


def grav_machine(s, legs, top, phase, kind, half):
    """The assisted pull-up machine, the athlete kneeling on its pad FACING the tower: the tower in front of him (two
    uprights, the weight stack between them), the two handle arms from its top toward him, ending over his head with
    the bar (or the parallel handles); the knee-pad lever from a carriage on the uprights toward him at knee height, the
    pad under his knees and shins; side steps low by the tower. The pad going down lifts the stack."""
    tower = GRAV_TOWER
    frame = s.fresh()
    high = GRAV_BAR + 0.1
    for sign in (1.0, -1.0):
        z = sign * GRAV_HALF
        s.beam((tower, 0.03, z), (tower, high, z), 0.07, mat='frame', obj=frame)                       # upright
        s.beam((-0.62, 0.03, z), (tower + 0.42, 0.03, z), 0.08, depth=0.05, mat='frame', obj=frame)    # skid
        s.beam((tower + 0.03, high, sign * GRAV_ENDS), (-0.36, high, sign * GRAV_ENDS), 0.06, mat='frame', obj=frame)  # handle arm
        s.beam((0.0, high, sign * GRAV_ENDS), (0.0, GRAV_BAR, sign * GRAV_ENDS), 0.04, mat='frame', obj=frame)
        if kind == 'neutral':
            for k in (-1.0, 1.0):
                s.beam((k * LADDER, high, sign * GRAV_ENDS), (k * LADDER, GRAV_BAR, sign * GRAV_ENDS), 0.04, mat='frame', obj=frame)
        # a side step on each side by the tower, clear of the pad and the kneeling legs
        s.box((tower - 0.3, 0.27, sign * 0.2), (tower - 0.06, 0.31, sign * (GRAV_HALF - 0.04)), 'prop')
        s.beam((tower - 0.06, 0.29, sign * 0.27), (tower, 0.29, sign * 0.27), 0.04, mat='frame', obj=frame)
    s.beam((tower, high + 0.01, -GRAV_ENDS), (tower, high + 0.01, GRAV_ENDS), 0.07, mat='frame', obj=frame)
    s.beam((tower, 0.03, -GRAV_HALF), (tower, 0.03, GRAV_HALF), 0.07, depth=0.05, mat='frame', obj=frame)
    s.beam((-0.62, 0.03, -GRAV_HALF), (-0.62, 0.03, GRAV_HALF), 0.07, depth=0.05, mat='frame', obj=frame)
    top_bars(s, 0.0, GRAV_BAR, GRAV_ENDS, kind, half, frame)
    # the knee pad: a carriage on the uprights, a lever from it toward the athlete, the pad under the knees and shins
    knee = max(legs[side]['knee'][0] for side in legs)
    ankle = min(legs[side]['ankle'][0] for side in legs)
    rail = s.fresh()
    s.beam((tower, top - 0.07, -GRAV_HALF), (tower, top - 0.07, GRAV_HALF), 0.06, mat='prop', obj=rail)
    s.beam((tower, top - 0.07, 0.0), (knee + 0.02, top - 0.07, 0.0), 0.06, mat='prop', obj=rail)
    s.pad((knee + 0.08, top - 0.035, 0.0), (ankle - 0.04, top - 0.035, 0.0), 0.2, 0.035)
    for sign in (1.0, -1.0):
        s.box((tower - 0.075, top - 0.15, sign * GRAV_HALF - 0.07), (tower + 0.05, top - 0.03, sign * GRAV_HALF + 0.07), 'prop')
    # the stack between the uprights, just behind them; its cable over a pulley under the top beam down to the carriage
    stack = tower + 0.16
    kit.weight_stack(s, stack, 0.0, lift=0.04 + 0.18 * (1.0 - phase), height=1.6, wide=(0.0, 0.0, 1.0))
    wheel = (tower + 0.05, high - 0.08, 0.0)
    pulley(s, wheel, (0.0, 0.0, 1.0))
    s.beam((tower, high + 0.01, 0.0), (wheel[0], wheel[1] + 0.05, 0.0), 0.03, mat='frame')
    cable(s, (stack, 1.6, 0.0), (wheel[0] + 0.045, wheel[1], 0.0))
    cable(s, (wheel[0] - 0.045, wheel[1], 0.0), (wheel[0] - 0.045, top - 0.04, 0.0))


def gravitron(s, t, o, grip='over', one=False):
    phase = rep(t)
    if one:
        pose, body = one_arm_figure(t, GRAV_BAR, kneeling=True, helped=o.get('Поддержка') == 'со второй рукой')
        s.figure(pose)
        grav_machine(s, pose['legs'], pad_top(pose['legs']), phase, 'under', None)
        return
    else:
        kinds = (grip, grip)
        half = width_of(grip, o.get('Ширина хвата', 'средний'))
        body = hang_body(phase, GRAV_BAR, half, kinds)
        arms = {}
        for side, sign in SIDES:
            rod, back = grip_of(grip, sign)
            pole = hang_pole(grip, half, sign, body, phase, (0.0, GRAV_BAR, sign * half), o.get('Ширина хвата', 'средний'), smooth='far' if grip == 'neutral' else False)
            if grip == 'neutral' and GRAV_NEUTRAL_OWN:
                pole = grav_neutral_pole(body, sign, phase)
            arms[side] = fist((0.0, GRAV_BAR, sign * half), rod, back, pole, shrug=lerp(HANG_SHRUG, 0.0, phase), **hang_keys(phase, 'grav-neutral' if grip == 'neutral' else grip, half))
        kind = grip
        fill_arm(arms['r'], phase, FILL_LEVEL['under-mid' if o.get('Ширина хвата', 'средний') == 'средний' else 'under'] if grip == 'under' else FILL_LEVEL['neutral'] if grip == 'neutral' and o.get('Ширина хвата', 'средний') == 'узкий' else 0)  # 195: 18, 19-0
    legs = kneel(body)
    s.figure({'pelvis': body.pelvis, 'lean': body.lean, 'head': HEAD, 'legs': legs, 'arms': arms})
    grav_machine(s, legs, pad_top(legs), phase, kind, half)


# ---------------------------------------------------------------------------------------------- the catalogue
BEHIND = (-45.0, 8.0)        # three-quarter from behind: the back and its muscles (yaw 0 = the right side, 90 = the front)
FRONT = (45.0, 8.0)          # three-quarter from the front: the face
VIEW = BEHIND                # the whole package; switching to FRONT is this one constant
LOW_VIEW = (20.0, 8.0)       # Australian: nearly side-on from the feet' side, the arms and the bar to the chest

CLIPS = {
    2: (pullup, {'grip': 'over'}, VIEW),
    3: (pullup, {'grip': 'under'}, VIEW),
    4: (pullup, {'grip': 'neutral'}, VIEW),
    5: (pullup, {'grip': 'mixed'}, VIEW),
    6: (pullup, {'grip': 'over', 'prop': 'belt'}, VIEW),
    7: (pullup, {'grip': 'under', 'prop': 'belt'}, VIEW),
    8: (pullup, {'grip': 'neutral', 'prop': 'belt'}, VIEW),
    9: (pullup, {'grip': 'mixed', 'prop': 'belt'}, VIEW),
    10: (pullup, {'grip': 'over', 'prop': 'band'}, VIEW),
    11: (pullup, {'grip': 'under', 'prop': 'band'}, VIEW),
    12: (pullup, {'grip': 'neutral', 'prop': 'band'}, VIEW),
    13: (pullup, {'grip': 'mixed', 'prop': 'band'}, VIEW),
    14: (rings, {}, VIEW),
    15: (one_arm, {}, VIEW),
    16: (australian, {}, LOW_VIEW),
    17: (gravitron, {'grip': 'over'}, VIEW),
    18: (gravitron, {'grip': 'under'}, VIEW),
    19: (gravitron, {'grip': 'neutral'}, VIEW),
    20: (gravitron, {'one': True}, VIEW),
}
