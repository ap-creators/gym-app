"""Pulls from above (sheet rows 21-25): the high pulley to the chest and behind the head, kneeling at the crossover, the Hammer machines.

The arms are the movers (chest_kit): every hand is placed from the model's shoulder with the model's reach, the cable runs
straight from its pulley to the handle, a lever's handle is computed from the lever's turn about its axle."""
import math

from rig import (add, sub, mul, dot, norm, length, perpendicular, lerp, lerp3, rep, Body, planted, swing, SIDES, two_bone,
                 UPPER_ARM, FOREARM)
from chest_kit import (model_shoulder, height_for, reach_along, fist, flat_palm, cable, d_handle, pulley, lever_arm,
                       PAD)
from chest_press import elbow_pole
from chest_press_seated import turn
from kit import weight_stack
from back_kit import crossover, cross_pulley

# ---------------------------------------------------------------------------------------------- the lat pulldown machine
HIPS = (0.0, 0.56, 0.0)         # the hip joints of the sitter (chest_press_seated.SEAT_HIPS)
SEAT_UNDER = 0.06              # the seat this far under the hip joints (chest_press_seated: buttocks ~-0.02)
SEAT_TOP = HIPS[1] - SEAT_UNDER
SEAT_SPAN = (-0.19, 0.12)
FEET_X, FEET_Z = 0.44, 0.2
COLUMN = 0.82                   # the upright in front of the knees that carries the thigh pads and the top boom
BOOM = 2.15                     # the top boom; the high pulley hangs under it (the bar 15-30 cm under it at the top)
STACK = 1.25                    # the weight stack in front of the column, kept low
THIGH_PAD = (0.68, 0.205)       # the thigh pad: this share of the way hip -> knee, its middle this far over the thigh line
THIGH_PAD_R = 0.045
UPPER_CHEST = 0.45              # the bar comes to the top of the chest, just under the collarbones, this far up the spine
BAR_FRONT = 0.185               # its axis this far in front of the spine line there (skin ~0.15, bar 0.0145, a little air)
PALM_ON_THIGH = (0.22, 0.65, -0.15)
HEAD, HEAD_BEHIND = 0.3, 1.8    # the share of the lean the head follows (behind the neck: the head forward)
# arms overhead: the model's collarbones lift the shoulder joints, so its reach up is longer than the kit says (the
# elbows bent 53-62 at the top with reach_along alone)
OVERHEAD = 0.05            # scan_miss allows 0.03 past its own reach: 0.062 went 0.037-0.040 past
SOFT = 0.05                # clear_head: the width of the soft corner


def clear_head(point, body, head, behind=False, gap=0.18):
    """A bar (or a hand near the middle) on its way down passes the head in front of the face (behind the head for
    `behind`): pushed forward (back) along x until it is `gap` from the middle of the head (generator's head)."""
    if abs(point[2]) > 0.15:
        return point
    lean = math.radians(body.lean * head)
    centre = add(body.neck, mul((math.sin(lean), math.cos(lean), 0.0), 0.058 + 0.12))
    need = math.sqrt(max(0.0, gap * gap - (point[1] - centre[1]) ** 2))
    # a soft max (issue 188, «плавней»): the hard one put a corner in the bar's way where it met the head
    soft = lambda a, b: 0.5 * (a + b + math.sqrt((a - b) ** 2 + SOFT * SOFT))
    x = -soft(-point[0], -(centre[0] - need)) if behind else soft(point[0], centre[0] + need)
    return (x, point[1], point[2])


def seated_legs():
    return {side: {**planted(FEET_X, FEET_Z, sign, 12.0), 'pole': (0.3, 1.0, sign * 0.4)} for side, sign in SIDES}


def thigh_pads(s, joints, frame, column=COLUMN):
    """A padded roller across both thighs just behind the knees, on an arm from the column at x `column`."""
    hip, knee = joints['r']['hip'], joints['r']['knee']
    at = lerp3(hip, knee, THIGH_PAD[0])
    centre = (at[0], at[1] + THIGH_PAD[1], 0.0)
    s.pad((centre[0] - 0.01, centre[1] - THIGH_PAD_R, 0.0), (centre[0] + 0.01, centre[1] - THIGH_PAD_R, 0.0), 0.22, THIGH_PAD_R)
    s.beam((centre[0], centre[1] + 0.02, 0.0), (column, centre[1] + 0.02, 0.0), 0.05, mat='frame', obj=frame)
    return centre


def pulldown_machine(s, wheel, lift, joints, seat=True):
    """The lat pulldown: a seat on a post, the column in front with the thigh pads, the top boom back over the sitter
    with the high pulley at `wheel` (x, y), a pulley at the front end over the weight stack. Returns the frame."""
    frame = s.fresh()
    front = COLUMN + 0.16
    if seat:
        s.pad((SEAT_SPAN[0], SEAT_TOP - PAD, 0.0), (SEAT_SPAN[1], SEAT_TOP - PAD, 0.0), 0.18, PAD)
        s.beam((0.03, SEAT_TOP - 0.07, 0.0), (0.03, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((-0.25, 0.03, 0.0), (front + 0.2, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    for x in (-0.25, front + 0.2):
        s.beam((x, 0.03, -0.32), (x, 0.03, 0.32), 0.08, depth=0.05, mat='frame', obj=frame)
    s.beam((COLUMN, 0.03, 0.0), (COLUMN, BOOM + 0.05, 0.0), 0.09, mat='frame', obj=frame)
    s.beam((wheel[0] - 0.08, BOOM + 0.05, 0.0), (front + 0.06, BOOM + 0.05, 0.0), 0.07, mat='frame', obj=frame)
    s.beam((COLUMN, BOOM - 0.35, 0.0), (COLUMN - 0.3, BOOM + 0.03, 0.0), 0.05, mat='frame', obj=frame)       # gusset
    s.beam((wheel[0], BOOM + 0.03, 0.0), (wheel[0], wheel[1], 0.0), 0.03, mat='frame', obj=frame)             # pulley hanger
    s.beam((front, BOOM + 0.03, 0.0), (front, BOOM - 0.06, 0.0), 0.03, mat='frame', obj=frame)
    pulley(s, (wheel[0], wheel[1], 0.0), (0.0, 0.0, 1.0), obj=frame)
    pulley(s, (front, BOOM - 0.06, 0.0), (0.0, 0.0, 1.0), obj=frame)
    cable(s, (wheel[0], wheel[1] + 0.045, 0.0), (front, BOOM - 0.015, 0.0))
    cable(s, (front + 0.045, BOOM - 0.06, 0.0), (front + 0.045, STACK - 0.03, 0.0))
    weight_stack(s, front + 0.045, 0.0, lift, height=STACK, wide=(0.0, 0.0, 1.0))
    if joints is not None:
        thigh_pads(s, joints, frame)
    return frame


# ---------------------------------------------------------------------------------------------- handles
def lat_bar(s, centre, pull, half=0.62):
    """The long lat bar, its ends bent down a little, the cable hooked to its middle. Returns the hook point."""
    obj = s.fresh()
    for sign in (1.0, -1.0):
        bend = add(centre, (0.0, 0.0, sign * 0.44))
        s.tube(centre, bend, 0.0145, 'steel', obj=obj)
        s.tube(bend, add(add(centre, (0.0, 0.0, sign * half)), mul(pull, -0.05)), 0.0145, 'steel', obj=obj)
    hook = add(centre, mul(pull, 0.035))
    s.tube(centre, hook, 0.008, 'prop', obj=obj)
    return hook


def straight_bar(s, centre, pull, half=0.45):
    obj = s.fresh()
    s.tube(add(centre, (0.0, 0.0, -half)), add(centre, (0.0, 0.0, half)), 0.0145, 'steel', obj=obj)
    hook = add(centre, mul(pull, 0.035))
    s.tube(centre, hook, 0.008, 'prop', obj=obj)
    return hook


def neutral_bar(s, hands, rod, pull, rise=0.09):
    """Parallel grips (palms toward each other) through both hands, along `rod`, hung from two rails that run across over
    the fists; the cable hooked to a short bar between the rails. Returns the hook point."""
    obj = s.fresh()
    rails = []
    for end in (-0.075, 0.075):
        tops = []
        for hand in hands:
            grip = add(hand, mul(rod, end))
            top = add(grip, mul(pull, rise))
            s.tube(grip, top, 0.009, 'prop', obj=obj)
            tops.append(top)
        s.tube(tops[0], tops[1], 0.012, 'steel', obj=obj)
        rails.append(lerp3(tops[0], tops[1], 0.5))
    for hand in hands:
        s.tube(add(hand, mul(rod, -0.075)), add(hand, mul(rod, 0.075)), 0.0145, 'knurl', obj=obj)
    s.tube(rails[0], rails[1], 0.01, 'steel', obj=obj)
    middle = lerp3(rails[0], rails[1], 0.5)
    hook = add(middle, mul(pull, 0.03))
    s.tube(middle, hook, 0.008, 'prop', obj=obj)
    return hook


def v_handle(s, hands, rod, pull):
    """The close-grip V-handle: two grips side by side along `rod`, their frames meeting over them in the hook."""
    obj = s.fresh()
    centre = lerp3(hands[0], hands[1], 0.5)
    hook = add(centre, mul(pull, 0.14))
    for hand in hands:
        s.tube(add(hand, mul(rod, -0.07)), add(hand, mul(rod, 0.07)), 0.0145, 'knurl', obj=obj)
        out = norm(sub(hand, centre))
        for end in (-0.078, 0.078):
            grip_end = add(add(hand, mul(rod, end)), mul(out, 0.012))
            s.tube(grip_end, add(hook, mul(rod, end * 0.3)), 0.008, 'prop', obj=obj)
    return hook


# ---------------------------------------------------------------------------------------------- row 21, 22: the pulldown
WIDTH = {'узкий': 0.12, 'средний': 0.23, 'широкий': 0.36}
NEUTRAL_WIDTH = {'узкий': 0.065, 'средний': 0.23, 'широкий': 0.33}
# underhand wide: «шире плеч в доступной амплитуде» (references: the underhand grip is shoulder width or a little wider);
# at 0.36 the forearm could not turn the palm to the face at the chest from any elbow position (draft costs ~200)
UNDER_WIDTH = {'узкий': 0.12, 'средний': 0.23, 'широкий': 0.30}
# underhand far point a little lower and further out (references: the bar need not touch the chest, the elbow ~90-120°):
# with the bar under the collarbones the elbow folded 150° and the forearm had to turn the palm 100-170° (limit 95)
UNDER_LOW = (0.38, 0.215)
UNDER_LOW_WIDE = (0.33, 0.25)
# one arm: where the hand is across at the top (the cable from the middle pulley) and at the chest
ONE_WIDTH = {'узкий': (0.03, 0.12), 'средний': (0.12, 0.17), 'широкий': (0.27, 0.24)}


def grip_of(grip, body, sign, fore):
    """rod, back of the hand for «прямой» (palms from the face), «обратный» (palms to the face), «параллельный»."""
    if grip == 'параллельный':
        return perpendicular(body.front, fore), (0.0, 0.0, sign)
    return perpendicular((0.0, 0.0, 1.0), fore), mul(body.front, -1.0 if grip == 'прямой' else 1.0)


def pole_of(grip, wide, body, sign, one=False, behind=False):
    # issue 188: the elbows must not fall in to the middle: every pole more outward than before (out 0.9/0.3/0.45 ->
    # 1.1/0.5/0.65, one arm 0.6/0.35 -> 0.8/0.5); behind the neck less back (0.25 -> 0.1: the elbows bent back too far)
    if behind:
        return elbow_pole(body, sign, BEHIND_POLE)
    if one:
        return elbow_pole(body, sign, (1.0, 0.1, 0.8) if grip == 'прямой' else UNDER_POLE if grip == 'обратный' else (1.0, -0.2, 0.8))
    if grip == 'прямой':
        return elbow_pole(body, sign, (1.0, 0.25, 1.3) if wide else (1.0, 0.3, 1.1))
    if grip == 'обратный':
        return elbow_pole(body, sign, UNDER_POLE)
    return elbow_pole(body, sign, (1.0, -0.1, 1.4))


def fore_of(hand, shoulder):
    return norm(sub(hand, add(shoulder, mul(norm(sub(hand, shoulder)), 0.25))))


def forearm_of(hand, shoulder, pole):
    """The forearm with the elbow where `pole` puts it (rig.two_bone). fore_of guesses it along the shoulder-hand line:
    26-110° off once the elbow bends past ~90 (with the hand under 0.25 from the shoulder it even points back), so a
    handle squared to it lay along the fingers and a palm side asked from it flipped from frame to frame."""
    return norm(sub(hand, two_bone(shoulder, hand, UPPER_ARM, FOREARM, pole)))


def turned(pole, shoulder, hand, degrees):
    """`pole` turned `degrees` about the line from the shoulder to the hand (Rodrigues; back_pullup.turned)."""
    if not degrees:
        return pole
    k = norm(sub(hand, shoulder))
    a = math.radians(degrees)
    c, s_ = math.cos(a), math.sin(a)
    kxp = (k[1] * pole[2] - k[2] * pole[1], k[2] * pole[0] - k[0] * pole[2], k[0] * pole[1] - k[1] * pole[0])
    kp = dot(k, pole)
    return tuple(pole[i] * c + kxp[i] * s_ + k[i] * kp * (1.0 - c) for i in range(3))


def knots(table, phase):
    """Piecewise linear in the phase: table [(phase, value), ...] sorted by phase."""
    if phase <= table[0][0]:
        return table[0][1]
    for (p0, v0), (p1, v1) in zip(table, table[1:]):
        if phase <= p1:
            return v0 + (v1 - v0) * (phase - p0) / (p1 - p0)
    return table[-1][1]


# The loop solver forces on every frame the turn of the elbow (about the shoulder-hand line) that the hardest frame wants;
# underhand frames wanted 20-60 here and 0 there, so the far point got 40-60 (supination asked 130-170, the hand left off
# the bar) or the top got the far point's shoulder (the wrist 9 cm short of the bar). The pole is turned by what each frame
# wants on its own (draft logs, CHOICE first), so every frame chooses 0 and the loop is the stills. Right arm, mirrored.
# issue 188: re-tuned from zero for the new poles and the lift (w-R2 s-j, s-l)
POLE_TURN = {
    ('прямой', 'узкий', False): [(0, 0.0), (0.02, 0.0), (0.079, 40.0), (0.173, 20.0), (0.292, 0.0), (1, 0.0)],
    ('прямой', 'узкий', True): [(0, 80.0), (0.079, 80.0), (0.173, 40.0), (0.292, 0.0), (1, 0.0)],
    ('параллельный', 'узкий', False): [(0, 0.0), (0.02, 0.0), (0.079, 60.0), (0.173, 40.0), (0.292, 0.0), (1, 0.0)],
    ('параллельный', 'узкий', True): [(0, 60.0), (0.02, 60.0), (0.079, 80.0), (0.173, 20.0), (0.292, 0.0), (1, 0.0)],
    ('параллельный', 'средний', False): [(0, 0.0), (0.708, 0.0), (0.827, 20.0), (0.921, 40.0), (0.98, 60.0), (1, 60.0)],
    ('параллельный', 'средний', True): [(0, 0.0), (0.921, 0.0), (0.98, 40.0), (1, 0.0)],
    ('параллельный', 'широкий', False): [(0, 0.0), (0.429, 0.0), (0.571, 20.0), (0.708, 20.0), (0.827, 40.0), (0.921, 40.0), (0.98, 60.0), (1, 60.0)],
    ('параллельный', 'широкий', True): [(0, 0.0), (0.921, 0.0), (0.98, 60.0), (1, 60.0)],
}
# With every frame at 0 the loop is solved from the far point up, each frame from its neighbour, and the model keeps the far
# point's low shoulder (1.04 vs 1.18 posed alone): the hands stopped 5-12 cm under the bar, open (an arm key 'lift' at the
# top made the top the start instead and carried its high shoulder down: the far point turned 150). The bar starts lower.
TOP_DROP = 0.0     # issue 188: with the arm key 'lift' the wrist reaches the bar from the high shoulder (was 0.10: arms bent 70-90 at the top)
# underhand: the elbows down under the hands at the far point, not forward to the middle of the chest (issue 188: with
# (1.0, -0.4, 0.5) and the 60-80° turns of the old tables the elbow ended 14 cm inside the shoulder, in front of the chest)
UNDER_POLE = (1.0, -0.2, 0.6)   # out 1.0: supination asked 109-131 at the far point
# ... and the loop solver then wanted 20-60° turns on every frame (s-h: CHOICE), i.e. the elbow back in front: underhand
# arms get the arm key 'rack' 0 (every frame from rest, the elbow where the pole has it; 24 underhand, back_pullup)
UNDER_ARM = {'rack': 0.0}
# second fix pass: the collarbone lifted after battery's shrug (opt-in arm key 'rack_lift'): the underhand shoulder at the
# top is full and the wrist reaches the bar from the high shoulder (the hands were open, short of the bar, at p0)
UNDER_LIFT = 0.08


def under_keys(phase):
    return {'rack': 0.0, 'rack_lift': round(UNDER_LIFT * (1.0 - phase), 6)}
# (issue 188, tail: tried the collarbone 'lift' on the free top frames instead of rack (lift and rack cannot be on one
# frame: battery's rack resets the collarbone); the free frames then wanted 40-60° more turn on top of any table, the
# loop solver forced it on every frame: kept rack on every frame. The fuller shoulder needs 'lift' after battery's shrug.)
# 22 behind the neck, the far point (up the spine, behind the spine line): issue 188 «чуть уменьшить выгибание рук в
# локтях назад»: was (0.535, -0.105), the bar now stops a little higher and less far back (the nape, not the upper back)
BEHIND_LOW = (0.555, -0.08)
# second fix pass (review: the far point hardly differed from the old frame): the bar ends lower on the nape, where the
# head does not push it back (clear_head: 12.7 cm behind the shoulder joints before, 7 cm now), the trunk leans forward
# 12° at the far point (was 7), the elbows are led forward: they end beside the trunk, not behind it
BEHIND_LOW2 = (0.53, -0.03)
BEHIND_LEAN = 12.0
BEHIND_POLE = (1.0, -0.25, 1.3)
BEHIND_POLE2 = (1.0, 0.6, 1.3)
# second pass (review r2: at f06 the bar crossed the back of the head at the hairline; generator gap to the skull ~0):
# the bar passes the head this far from its middle (was 0.17)
BEHIND_GAP = 0.22
# Issue 195 (22 «руки локти плечи не должны выходить за плоскость спины, сейчас они выгибаются назад»): the bar went round
# the upright head 22 cm from its middle, so the hands passed 15-21 cm behind the plane of the shoulder joints and the
# elbows (pole back 0.6) 14 cm. References (NASM, Rep Fitness): the head juts forward to clear the bar's way to the nape,
# the trunk upright, the elbows straight down under the bar. Now: the trunk leans B22_LEAN (from the start), the head
# nods forward B22_NOD (degrees on the trunk, the rig allows 45) early in the way and keeps it, the bar passes the nodded
# head B22_GAP from its middle, starts over the shoulder joints and ends on the nape (B22_LOW); the pole forward-down,
# so the elbows stay in the plane of the back.
B22_LEAN = (4.0, 12.0)
B22_NOD = (15.0, 44.0, 0.3)     # nod at the top, nod from this share of the way on (smoothstep between)
B22_GAP = 0.175
B22_AHEAD = 0.07                # the top bar this far in front of the model's shoulder joints (the plane at the hands)
# (0.51, 0.02) put the bar's middle inside the trapezius (a camera straight behind saw no bar across the neck); 5 cm
# behind the spine line it lies on the base of the neck (w-195-B1 r22-a: elbows -0.3 cm, wrists -9.7 cm from the plane)
B22_LOW = (0.51, -0.05)
# (top, far point) poles: forward at the top and half way (the elbows were behind the plane), a little back at the end
# (forward there put the elbows 10 cm in front of the hands: the forearms leaning back)
B22_POLE = ((1.0, -0.4, 1.3), (1.0, 0.15, 1.3))


B22_POLE_FROM = 0.5             # (top pole, far pole): the far one blended in from this share of the way (smoothstep)


def pole22(phase):
    if not isinstance(B22_POLE[0], tuple):
        return B22_POLE
    k = max(0.0, (phase - B22_POLE_FROM) / (1.0 - B22_POLE_FROM))
    return lerp3(B22_POLE[0], B22_POLE[1], k * k * (3.0 - 2.0 * k))


def head22(lean, phase):
    """The head's share of the lean (pose key 'head') that nods it B22_NOD forward of the trunk."""
    k = min(1.0, phase / B22_NOD[2])
    nod = B22_NOD[0] + (B22_NOD[1] - B22_NOD[0]) * k * k * (3.0 - 2.0 * k)
    return 1.0 + nod / lean


# Issue 192 (row 21): every arm from rest on every frame (arm key 'rack' 0 + 'rack_lift'), the elbow where one pole,
# fixed in the trunk's frame, has it: no per-phase pole turns (their 0 -> 40 -> 20 -> 0 bumps were the jerky elbows at
# the top), the loop is the stills. Poles (feet, back, out) per (grip, width): the elbows go down and back toward the
# hips, not flaring out through the sides and not falling in to the middle (references: «pull the elbows down to the
# hips», a narrow / neutral grip keeps the arms close to the trunk).
POLE21 = {('прямой', 'узкий'): (1.0, -0.2, 0.4), ('прямой', 'средний'): (1.0, -0.3, 0.35), ('прямой', 'широкий'): (1.0, -0.1, 0.8),
          ('параллельный', 'узкий'): ((0.3, -1.0, 0.35), (1.0, -0.6, 0.05)), ('параллельный', 'средний'): (1.0, -0.3, 0.35),
          ('параллельный', 'широкий'): (1.0, -0.25, 0.5)}
POLE21_ONE = {'прямой': (1.0, -0.2, 0.4), 'параллельный': (1.0, -0.2, 0.4)}
ONE_SQUARE = True      # one-arm parallel D-handle square to the forearm (second pass, the wrist straight all the way)
# issue 192 («в верхнем положении трицепс сильно изменяется»): arms all but straight overhead (elbow 40-50°) stretched the
# model's upper arm into a thin tube; the hands start this much lower (elbow ~65-70°) and the triceps keeps its shape
# (w-192-P2/ba/tri-probe.jpg: 0.06 full, 0.12 already reads as half way down). 23 and 24 the same (TOP_SHORT).
TOP21_DROP = 0.06
TOP_SHORT = 0.07
LIFT21 = 0.08          # rack_lift at the top (the full shoulder of round 188), fading to 0 at the far point
# second pass (review r2: at f00 the upper arm still a long thin tube, the triceps only at f11): at the top the pole
# turned about the shoulder-hand line (right +, left mirrored), fading smoothly to 0 at TOP21_FADE of the way: the
# upper arm rolls its triceps toward the camera and keeps its bulk (w-192-P2/p2/tri-b.jpg, tri-c.jpg: +30 fuller,
# underhand +45 / +60 put the far arm across the head, wide overhand takes +40). Only the owner's named patterns
# (two arms: underhand, wide overhand); one arm none: there the turn made the elbow change direction (solved elbow
# turns 38-59° at phase .08-.43 against <= 34 without it, d-p2a-lin and d-p2a logs).
# issue 195 (21-2-1-0 «локти не должны выгибаться внутрь в верхней точке»): the wide overhand turn 40 -> 0, with the hands
# up (TOP21_DROP_TWO) the elbow stands under the hand, out along the line shoulder -> hand, not bent in
TOP21_TURN = {'обратный': 30.0, ('прямой', 'широкий'): 0.0}
TOP21_FADE = 0.5


def top_turn(pole, shoulder, hand, sign, degrees, phase):
    # a cosine fade (no corner where it starts or ends: the linear one gave elbow turns of 36-40° at 0.4)
    k = 0.5 * (1.0 + math.cos(math.pi * min(1.0, phase / TOP21_FADE)))
    return turned(pole, shoulder, hand, sign * degrees * k)
# 21 narrow parallel (V-handle) ends lower, at the bottom of the chest, so the elbows end along the trunk (issue 192:
# «локти в нижней точке должны идти вдоль тела»; at the upper chest they stood 20 cm in front of the shoulders)
V_LOW = (0.38, 0.20)
V_LEAN = -24.0         # ... and the trunk leans back further (close-grip pulldown), the handle clear of the face


# Issue 195 («в 3 фазе трицепс странной формы»): at the far point the hand was 0.16-0.23 from the model's shoulder joint
# (the bar level with the joint, 15-20 cm in front of it), the elbow folded 131-152° and the forearm lay on the upper arm:
# from behind one bulging tube with a lump at the elbow. References: at the bottom of a lat pulldown the elbows point
# down, beside / just behind the trunk, bent about 90-115°, the bar at the upper chest or just in front of it. The far
# point is now FAR21_UP up the spine and as far in front as puts the hand FAR21_REACH from the model's shoulder.
# (0.38, the old height: the bar ended at the chin in front of the face; 0.30 = mid / upper chest from the camera)
FAR21_UP = 0.30
# (grip, width[, one arm]) -> reach; the overhand fist folds the model's elbow ~15° more than the others at one reach
# (w-195-B1 probes s-f2..s-f4: elbow bend at 0.8-1.0 of the way 105-115 and the elbows not behind the shoulders' plane
# with these, 115-152 before; the wide and medium underhand / wide overhand longer: their elbows went 2-6 cm behind it)
FAR21_REACH = {'default': 0.325, ('параллельный', 'узкий'): 0.345,
               ('параллельный', 'средний'): 0.35, ('параллельный', 'широкий'): 0.35,
               ('обратный', 'средний'): 0.35, ('обратный', 'широкий'): 0.36, ('обратный', 'широкий', True): 0.36,
               ('прямой', 'узкий'): 0.395, ('прямой', 'средний'): 0.385, ('прямой', 'широкий'): 0.40,
               ('прямой', 'средний', True): 0.395,
               ('параллельный', 'узкий', True): 0.365, ('параллельный', 'средний', True): 0.365,
               ('параллельный', 'широкий', True): 0.365}


def far21(body, side, reach, up=None):
    """The point `up` the spine (FAR21_UP), `side` across, in front of the spine line as far as puts it `reach` from the
    model's right shoulder (bisection along the front)."""
    up = FAR21_UP if up is None else up
    shoulder = model_shoulder(body, 1.0)
    lo, hi = 0.0, 0.6
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if length(sub(body.at(up, mid, side), shoulder)) < reach:
            lo = mid
        else:
            hi = mid
    return body.at(up, 0.5 * (lo + hi), side)


# Issue 195 («при растяжении спины плечо не должно так сильно заворачиваться», 21-0-x-x, example 21-1-x-x): with the hands
# inside the shoulders the elbow overhead came in and forward (1-7 cm out of the shoulder against 12-17 for the medium
# grip): the shoulder wrapped round. The narrow arms' pole turned at the top by (grip, one arm) (top_turn, the same cosine
# fade to 0 half way), so the elbow stands out like the medium one (loop probes w-195-B1 s-n20, s-n35)
NARROW21_TURN = {('обратный', False): -30.0, ('обратный', True): -30.0, ('прямой', False): -20.0, ('прямой', True): -40.0,
                 ('параллельный', False): -15.0, ('параллельный', True): -35.0}
# Issue 195 (21-2-1-0 «локти не должны выгибаться внутрь в верхней точке»): two arms, (grip, width) -> the top's drop
# instead of TOP21_DROP (the wide overhand hands 6 cm lower bent the elbows ~70° out of the line shoulder -> hand)
TOP21_DROP_TWO = {('прямой', 'широкий'): 0.0}
FAR21_TURN = {}            # (grip, width[, one]) -> degrees the pole turns about shoulder-hand at the far point
FAR21_FROM = 0.4           # ... fading in (cosine) from this share of the way


def far_turn(pole, shoulder, hand, sign, key, phase):
    degrees = FAR21_TURN.get(key, FAR21_TURN.get(key[:2], 0.0))
    if not degrees or phase <= FAR21_FROM:
        return pole
    k = 0.5 * (1.0 - math.cos(math.pi * (phase - FAR21_FROM) / (1.0 - FAR21_FROM)))
    return turned(pole, shoulder, hand, sign * degrees * k)


def reach21(grip, width, one=False):
    return FAR21_REACH.get((grip, width, one), FAR21_REACH.get((grip, width), FAR21_REACH['default']))


# Issue 195, review r2 tried the bar 5-6 cm off the upper chest with the forearm along the cable: the elbow then folds
# 130-150° (the model's elbow-to-bar ~0.33 is longer than its upper arm 0.285) and the triceps lump came back (r3).
# The medium / wide / one-arm stems and the V-handle (accepted 21-0 stems and 21-2-0-0 keep FAR21_REACH): (grip, width,
# one arm) -> (up the spine, reach from the model's shoulder) of the far point. Higher than FAR21_UP (upper chest, the
# bar ~5 cm under the UPPER_CHEST point), the reach for an elbow bend of 112-117 at f11 (w-195-B1 probes a1-a3, met.py)
FAR21_UR = {('обратный', 'средний', False): (0.37, 0.31), ('обратный', 'средний', True): (0.37, 0.31),
            ('прямой', 'средний', False): (0.37, 0.36), ('прямой', 'средний', True): (0.37, 0.36),
            ('параллельный', 'средний', False): (0.37, 0.33), ('параллельный', 'средний', True): (0.37, 0.34),
            ('обратный', 'широкий', True): (0.37, 0.305),
            ('прямой', 'широкий', False): (0.37, 0.35), ('прямой', 'широкий', True): (0.37, 0.36),
            ('параллельный', 'широкий', False): (0.37, 0.32), ('параллельный', 'широкий', True): (0.37, 0.325),
            ('параллельный', 'узкий', False): (0.36, 0.34)}
# Issue 195 review r4 (21-1-0-0, 21-1-1-0, 21-2-1-0, 21-1-2-0, 21-2-2-0): from the app camera (behind and above) the bar /
# the handle's rail at 0.37 ended at mouth height and came out of the face at the lips. Their far point lower (upper chest
# direction, like the accepted 21-0-0-0 / 21-2-0-0 at FAR21_UP) and a little nearer (reach -0.015..-0.02, bend still
# <= 120): on screen the bar ends 12-17 cm under the chin, the parallel rail 6-8 cm (w-195-B1 screen.py, probes q-a..q-c)
FAR21_UR.update({('обратный', 'средний', False): (0.28, 0.29), ('прямой', 'средний', False): (0.27, 0.345),
                 ('прямой', 'широкий', False): (0.30, 0.33), ('параллельный', 'средний', False): (0.25, 0.31),
                 ('параллельный', 'широкий', False): (0.27, 0.30)})
# ... and their hand-shoulder distance (radial21) falling faster early, 1 - (1 - phase) ** k: half way the hand is not
# pushed so far forward, the cable leans 9-15° there instead of 15-17 (the old finals 2-5); medium overhand 1.6 (with 2
# its bend stood still from f8 and reopened 1°)
RADIAL21_EASE = {('обратный', 'средний', False): 2.0, ('прямой', 'средний', False): 1.6, ('прямой', 'широкий', False): 2.0,
                 ('параллельный', 'средний', False): 2.0, ('параллельный', 'широкий', False): 2.0}
# Issue 195 review r7 (the same five: the cable swung 7-12° off the plumb half way, old 2-4): the trunk leans back EARLY,
# as a lifter does so the bar comes down plumb past the face: (grip, width, one arm) -> (share of the way by which the far
# point's lean is reached (smoothstep), extra degrees half way (sine), fading out by the far point); HEAD21: the head's
# share of the lean (HEAD) for these, the head going back with the trunk.
# OFF: review r9 chose round 4 for all five (the plumb cable cost a trunk thrown back f3-f5 and the head tipped back);
# ROUND5_21 = True brings round 5 back (w-195-B1/round5.patch, STATE «Round 5»)
ROUND5_21 = False
FIVE21 = [('обратный', 'средний', False), ('прямой', 'средний', False), ('прямой', 'широкий', False),
          ('параллельный', 'средний', False), ('параллельный', 'широкий', False)] if ROUND5_21 else []
LEAN21_EARLY = {k: (0.4, 0.0) for k in FIVE21}
HEAD21 = dict(zip(FIVE21, (0.9, 0.6, 0.8, 0.3, 1.0)))   # <= 1: the look not raised past the trunk's lean
# ... their far point lower / nearer again so the bar, now plumb, still ends 6-16 cm under the chin on screen (w-195-B1
# grid5.py, r5.sh j); the lean at the far point in LEAN21_FAR below
FAR21_UR.update(zip(FIVE21, ((0.255, 0.29), (0.21, 0.33), (0.27, 0.33), (0.23, 0.30), (0.27, 0.29))))
# ... and the bar kept on the plumb line under the pulley: (grip, width, one arm) -> (most degrees off the plumb on the
# way, at the far point[, from, to: the share of the way over which the first turns into the second (smoothstep), 0.6 1.0]);
# the bar's middle is moved straight back
PLUMB21 = {k: (4.8, 2.8, 0.75, 0.93) for k in FIVE21}
# ... those whose bar is only moved back (not lowered to keep radial21's distance): the medium parallel handle, which
# else dropped 14 cm from f8 to f9 past the face and stopped there
PLUMB21_FREE = {('параллельный', 'средний', False)} if ROUND5_21 else set()


def plumb21(centre, wheel, phase, most, far, start=0.6, end=1.0, shoulder=None, reach=None, side=0.0):
    """... and, moved back under the shoulder, the hand (centre + side across) still `reach` from the model's `shoulder`
    (radial21's distance, so the bend keeps growing evenly): lowered."""
    k = max(0.0, min(1.0, (phase - start) / (end - start)))
    limit = math.tan(math.radians(most + (far - most) * k * k * (3.0 - 2.0 * k))) * (wheel[1] - centre[1])
    off = centre[0] - wheel[0]
    if abs(off) <= limit:
        return centre
    centre = (wheel[0] + math.copysign(limit, off), centre[1], centre[2])
    if shoulder is None:
        return centre
    d = (centre[0] - shoulder[0], centre[1] - shoulder[1], centre[2] + side - shoulder[2])
    if length(d) >= reach or d[1] >= 0.0:
        return centre
    dy = math.sqrt(max(reach * reach - d[0] * d[0] - d[2] * d[2], 0.0))
    return (centre[0], shoulder[1] - dy, centre[2])


def gap21(top, low, phase, top_body, low_body, off, ease):
    """radial21's hand-shoulder distance at `phase`."""
    def gap(p, b):
        return length(sub(add(p, off), model_shoulder(b, 1.0)))
    return lerp(gap(top, top_body), gap(low, low_body), phase if ease == 1.0 else 1.0 - (1.0 - phase) ** ease)


def lean21(lean_far, phase, full, extra=0.0):
    k = min(1.0, phase / full)
    return -5.0 + (lean_far + 5.0) * k * k * (3.0 - 2.0 * k) + extra * math.sin(math.pi * phase)


# ... the trunk leaning back further there (chest up to the bar; the V-handle keeps V_LEAN), so the cable hangs nearer
# vertical with the hand a forearm in front of the chest
LEAN21_FAR = {k: -20.0 for k in FAR21_UR if k[1] != 'узкий'}
LEAN21_FAR.update(zip(FIVE21, (-28.0, -34.0, -28.0, -27.0, -22.0)))   # issue 195 r7: the five, leaning back early
# ... and the hand's distance from the shoulder falling evenly from the top (radial21): the bend never reopens
RADIAL21 = set(FAR21_UR)
# ... and their elbows under the hands there (forearm along the cable): (grip, width, one arm) -> the pole (feet, back,
# out) at the far point, blended in from FAR21_FROM of the way (smoothstep)
POLE21_FAR = {}


def far_way(way, key, phase):
    if key not in POLE21_FAR:
        return way
    k = max(0.0, min(1.0, (phase - FAR21_FROM) / (1.0 - FAR21_FROM)))
    return lerp3(way, POLE21_FAR[key], k * k * (3.0 - 2.0 * k))


# (grip, width, one arm) whose pole turns, from FAR21_FROM of the way, to the plane of the shoulder, the hand and the cable
# below the hand: the elbow comes under the hand, the forearm along the cable at the far point
POLE21_CABLE = set(FAR21_UR)


def cable_pole(pole, shoulder, hand, pull, key, phase):
    if key not in POLE21_CABLE:
        return pole
    k = max(0.0, min(1.0, (phase - FAR21_FROM) / (1.0 - FAR21_FROM)))
    k = k * k * (3.0 - 2.0 * k)
    target = mul(perpendicular(mul(pull, -1.0), norm(sub(hand, shoulder))), length(pole))
    return lerp3(pole, target, k)


def radial21(point, top, low, phase, body, top_body, low_body, off, ease=1.0):
    """`point` (a way point; the hand is point + off) moved in the side plane along the line from the model's right
    shoulder so the hand is the top's and the far point's shoulder distances blended by the phase from it (`ease` k != 1:
    by 1 - (1 - phase) ** k, RADIAL21_EASE)."""
    def gap(p, b):
        return length(sub(add(p, off), model_shoulder(b, 1.0)))
    r = lerp(gap(top, top_body), gap(low, low_body), phase if ease == 1.0 else 1.0 - (1.0 - phase) ** ease)
    s = model_shoulder(body, 1.0)
    d = sub(add(point, off), s)
    xy = math.sqrt(d[0] * d[0] + d[1] * d[1])
    k = math.sqrt(max(r * r - d[2] * d[2], 1e-6)) / max(xy, 1e-6)
    return sub((s[0] + d[0] * k, s[1] + d[1] * k, s[2] + d[2]), off)


def low21(body, side, grip, width, one):
    if (grip, width, one) in FAR21_UR:
        up, reach = FAR21_UR[(grip, width, one)]
        return far21(body, side, reach, up)
    return far21(body, side, reach21(grip, width, one) if one else reach21(grip, width))


# the straight way from the top to the far point passes closer to the shoulder than its end (the elbow folded most at
# 0.8 of the way): the way bows this far forward (sine), so the hand nears the shoulder only as far as the far point
FAR21_BOW = 0.05


def way21(top, low, phase, body, bow=None):
    return add(lerp3(top, low, phase), mul(body.front, (FAR21_BOW if bow is None else bow) * math.sin(math.pi * phase)))


# Issue 195 review r2 (21-0-2-0 «локти сгибаются перед собой» still not cured): the elbows forward from the top (pole
# (0.3, -1.0, 0.35), not out to the sides), the pole blended over the whole way (0.45: the left forearm swung 20 cm in
# one frame), the way bowed 10 cm forward (the hands passed by the face), the end at the upper chest (FAR21_AT, cable pole)
V_BLEND = 1.0
V_GAP = 0.18               # the V-handle passes the face this far from the head's middle
V_BOW = 0.10               # ... its way bowing this far forward half way (FAR21_BOW for the others)
NEUTRAL21_SQUARE = True    # issue 195: two-arm parallel handles square to the forearms (see pulldown)


def pole21(way, phase):
    """A pole (feet, back, out), or a pair (top, far point) blended by the phase (V-handle: in front of the face the
    shoulder-hand line ran along a down-back pole and the elbow flipped from frame to frame)."""
    if isinstance(way[0], tuple):
        # issue 195 (21-0-2-0 «локти должны сгибаться спереди а не в бока»): the far point's pole (down and forward,
        # hardly out) reached by V_BLEND of the way (smoothstep), so the elbows bend in front, not out to the sides
        k = min(1.0, phase / V_BLEND)
        return lerp3(way[0], way[1], k * k * (3.0 - 2.0 * k))
    return way


def keys21(phase):
    return {'rack': 0.0, 'rack_lift': round(LIFT21 * (1.0 - phase), 6)}


# Issue 220 (row 21, all 18: «трицепс во 2 и 3 фазе должен быть такой же как и в 1, плечо в верхней фазе у нас не
# разворачивается»): between the top and the far point the elbow's bend plane turns 60-140° about the upper arm, and the
# battery put that whole turn on the lower half of the upper arm (upperarm02 102° at the top, -37° at the far point for
# 21-0-0-0): the triceps was wrung at the top and unwound at the far point. Each gripping arm now passes the arm key
# 'via' (battery VIA, ported from the arms sheet): upperarm01 swings through this direction before the short way to the
# elbow, so the upper arm turns as one piece at the shoulder and upperarm02 keeps one roll the whole loop (range 3-14°;
# 21-2-0-0 25°: at its far point the upper arm is near its rest line and no way through gives more turn). The joints,
# the elbow, the wrist and the hand do not move. The right arm's direction at the 12 loop frames (generator frame; the
# left arm mirrors z). Wanted: upperarm01's own turn = the whole turn - c, c = the middle of the loop's range less 15°
# (21-2-0-0: less 29°). Found by fixed-point runs of the battery itself, each frame on its own (the via acts in every
# round of the arm's settle, so it is not a formula): w-220-B probe4 / vias / twists / secant / best / mktable.py.
VIA21 = {
    ('обратный', 'узкий', False):  # back-21-0-0-0
        ((0.739, -0.560, -0.374), (0.681, -0.618, -0.394), (0.566, -0.718, -0.405), (0.529, -0.718, -0.453),
         (0.661, -0.616, -0.429), (0.917, -0.392, -0.069), (0.778, 0.167, 0.606), (0.092, 0.718, 0.690),
         (-0.366, 0.905, 0.216), (-0.466, 0.873, -0.143), (-0.456, 0.845, -0.281), (-0.440, 0.844, -0.307)),
    ('обратный', 'узкий', True):  # back-21-0-0-1
        ((0.835, -0.466, -0.291), (0.804, -0.501, -0.320), (0.705, -0.603, -0.374), (0.647, -0.654, -0.391),
         (0.776, -0.535, -0.333), (0.953, -0.301, -0.045), (0.839, 0.180, 0.514), (0.293, 0.651, 0.701),
         (-0.294, 0.914, 0.280), (-0.424, 0.902, -0.079), (-0.386, 0.903, -0.191), (-0.386, 0.890, -0.242)),
    ('прямой', 'узкий', False):  # back-21-0-1-0
        ((0.804, -0.485, -0.344), (0.759, -0.539, -0.366), (0.628, -0.668, -0.399), (0.560, -0.712, -0.424),
         (0.700, -0.616, -0.362), (0.920, -0.390, -0.040), (0.835, 0.130, 0.535), (0.385, 0.596, 0.705),
         (-0.029, 0.884, 0.467), (-0.237, 0.957, 0.168), (-0.282, 0.959, 0.027), (-0.293, 0.956, -0.016)),
    ('прямой', 'узкий', True):  # back-21-0-1-1
        ((0.858, -0.442, -0.263), (0.819, -0.498, -0.286), (0.735, -0.605, -0.305), (0.671, -0.678, -0.301),
         (0.844, -0.482, -0.237), (0.985, -0.154, 0.074), (0.787, 0.298, 0.541), (0.319, 0.679, 0.661),
         (-0.096, 0.905, 0.414), (-0.233, 0.957, 0.174), (-0.281, 0.959, 0.030), (-0.283, 0.959, -0.006)),
    ('параллельный', 'узкий', False):  # back-21-0-2-0
        ((0.798, -0.547, -0.254), (0.784, -0.570, -0.247), (0.765, -0.604, -0.224), (0.787, -0.594, -0.165),
         (0.887, -0.461, -0.038), (0.953, 0.164, 0.256), (0.791, 0.397, 0.466), (0.589, 0.580, 0.563),
         (0.429, 0.713, 0.555), (0.302, 0.818, 0.490), (0.225, 0.881, 0.417), (0.230, 0.891, 0.391)),
    ('параллельный', 'узкий', True):  # back-21-0-2-1
        ((0.850, -0.458, -0.260), (0.817, -0.508, -0.272), (0.736, -0.618, -0.275), (0.714, -0.651, -0.258),
         (0.867, -0.447, -0.219), (0.989, -0.131, 0.074), (0.810, 0.271, 0.520), (0.340, 0.665, 0.665),
         (-0.089, 0.911, 0.402), (-0.252, 0.962, 0.109), (-0.304, 0.951, -0.063), (-0.316, 0.942, -0.115)),
    ('обратный', 'средний', False):  # back-21-1-0-0
        ((0.777, -0.491, -0.394), (0.724, -0.573, -0.384), (0.629, -0.699, -0.341), (0.629, -0.672, -0.392),
         (0.843, -0.482, -0.239), (0.796, 0.013, 0.605), (0.031, 0.565, 0.825), (-0.257, 0.842, 0.473),
         (-0.075, 0.956, 0.284), (0.302, 0.934, 0.193), (0.554, 0.830, 0.058), (0.586, 0.810, -0.021)),
    ('обратный', 'средний', True):  # back-21-1-0-1
        ((0.864, -0.417, -0.283), (0.838, -0.459, -0.294), (0.785, -0.541, -0.302), (0.747, -0.609, -0.266),
         (0.808, -0.564, -0.171), (0.969, -0.052, 0.242), (0.640, 0.361, 0.678), (0.262, 0.602, 0.754),
         (0.040, 0.772, 0.635), (-0.129, 0.896, 0.424), (-0.202, 0.944, 0.262), (-0.231, 0.953, 0.196)),
    ('прямой', 'средний', False):  # back-21-1-1-0
        ((0.815, -0.440, -0.378), (0.765, -0.510, -0.393), (0.676, -0.625, -0.390), (0.601, -0.732, -0.321),
         (0.764, -0.586, -0.271), (0.923, -0.369, 0.106), (0.686, 0.176, 0.706), (0.271, 0.654, 0.706),
         (0.268, 0.820, 0.507), (0.413, 0.850, 0.328), (0.442, 0.885, 0.146), (0.495, 0.863, 0.100)),
    ('прямой', 'средний', True):  # back-21-1-1-1
        ((0.824, -0.484, -0.294), (0.802, -0.520, -0.294), (0.752, -0.596, -0.281), (0.691, -0.676, -0.254),
         (0.750, -0.648, -0.137), (0.974, -0.197, 0.111), (0.749, 0.311, 0.586), (0.292, 0.625, 0.723),
         (0.054, 0.776, 0.628), (-0.069, 0.874, 0.480), (-0.139, 0.926, 0.350), (-0.213, 0.942, 0.261)),
    ('параллельный', 'средний', False):  # back-21-1-2-0
        ((0.830, -0.423, -0.364), (0.765, -0.516, -0.386), (0.639, -0.661, -0.394), (0.613, -0.674, -0.413),
         (0.740, -0.575, -0.348), (0.911, -0.407, 0.063), (0.764, -0.008, 0.645), (0.367, 0.576, 0.731),
         (0.366, 0.823, 0.435), (0.572, 0.804, 0.160), (0.720, 0.693, -0.032), (0.759, 0.644, -0.101)),
    ('параллельный', 'средний', True):  # back-21-1-2-1
        ((0.859, -0.438, -0.265), (0.832, -0.485, -0.270), (0.774, -0.576, -0.262), (0.744, -0.635, -0.208),
         (0.772, -0.627, -0.103), (0.979, -0.120, 0.166), (0.727, 0.329, 0.603), (0.423, 0.536, 0.731),
         (0.109, 0.752, 0.650), (-0.115, 0.890, 0.442), (-0.180, 0.936, 0.302), (-0.218, 0.947, 0.235)),
    ('обратный', 'широкий', False):  # back-21-2-0-0
        ((0.668, -0.524, -0.529), (0.557, -0.617, -0.556), (0.410, -0.722, -0.557), (0.321, -0.677, -0.662),
         (0.429, -0.595, -0.680), (0.549, -0.592, -0.590), (0.763, -0.646, 0.015), (-0.001, 0.512, 0.859),
         (-0.426, 0.896, -0.126), (-0.227, 0.959, -0.172), (-0.171, 0.926, -0.337), (-0.157, 0.909, -0.385)),
    ('обратный', 'широкий', True):  # back-21-2-0-1
        ((0.869, -0.336, -0.363), (0.857, -0.360, -0.369), (0.788, -0.456, -0.413), (0.692, -0.574, -0.438),
         (0.765, -0.545, -0.345), (0.944, -0.317, 0.094), (0.648, 0.120, 0.752), (0.120, 0.504, 0.855),
         (-0.219, 0.783, 0.582), (-0.415, 0.899, 0.141), (-0.369, 0.929, 0.016), (-0.316, 0.949, 0.015)),
    ('прямой', 'широкий', False):  # back-21-2-1-0
        ((0.982, -0.090, -0.167), (0.974, -0.117, -0.193), (0.958, -0.163, -0.237), (0.881, -0.318, -0.349),
         (0.942, -0.282, -0.181), (0.888, -0.224, 0.402), (0.303, 0.032, 0.952), (-0.027, 0.436, 0.900),
         (0.078, 0.745, 0.662), (0.594, 0.538, 0.598), (0.833, 0.455, 0.316), (0.894, 0.402, 0.195)),
    ('прямой', 'широкий', True):  # back-21-2-1-1
        ((0.871, -0.335, -0.359), (0.842, -0.384, -0.378), (0.768, -0.493, -0.410), (0.688, -0.608, -0.396),
         (0.608, -0.719, -0.336), (0.901, -0.434, -0.015), (0.812, -0.010, 0.584), (0.287, 0.470, 0.835),
         (-0.085, 0.748, 0.659), (-0.266, 0.886, 0.379), (-0.377, 0.919, 0.115), (-0.372, 0.926, 0.070)),
    ('параллельный', 'широкий', False):  # back-21-2-2-0
        ((0.911, -0.254, -0.324), (0.880, -0.315, -0.356), (0.733, -0.495, -0.467), (0.722, -0.487, -0.491),
         (0.804, -0.464, -0.373), (0.892, -0.423, 0.158), (0.584, -0.129, 0.802), (0.230, 0.437, 0.869),
         (0.362, 0.787, 0.499), (0.838, 0.514, 0.183), (0.955, 0.269, -0.122), (0.960, 0.183, -0.210)),
    ('параллельный', 'широкий', True):  # back-21-2-2-1
        ((0.878, -0.326, -0.351), (0.846, -0.380, -0.374), (0.768, -0.494, -0.408), (0.669, -0.622, -0.407),
         (0.709, -0.628, -0.322), (0.894, -0.445, -0.056), (0.822, -0.051, 0.568), (0.338, 0.402, 0.851),
         (-0.089, 0.743, 0.663), (-0.364, 0.902, 0.231), (-0.448, 0.892, -0.059), (-0.372, 0.928, -0.013)),
}
VIA21_PH = tuple(round(0.5 - 0.5 * math.cos(math.pi * k / 11), 12) for k in range(12))     # rep() at the loop frames


def via21(key, phase, sign):
    """The arm key 'via' of row 21 at this phase (between loop frames the two directions blended; no frame falls there)."""
    ways = VIA21.get(key)
    if ways is None:
        return {}
    k = 0
    while k < 10 and phase > VIA21_PH[k + 1]:
        k += 1
    f = max(0.0, min(1.0, (phase - VIA21_PH[k]) / (VIA21_PH[k + 1] - VIA21_PH[k])))
    way = norm(lerp3(ways[k], ways[k + 1], f))
    return {'via': [(round(way[0], 6), round(way[1], 6), round(way[2] * sign, 6))]}


# Issue 220, pass 2 (all 18 sent back: «трицепс во 2 и 3 фазе должен быть такой же как и в 1»; lean and even at f0-f2, a
# thick bag under the upper arm with a crease at the elbow at f4-f7). Cause: the skin behind the armpit is weighted about
# half to the upper arm and half to the trunk; with the upper arm out to the side and turned back the plain blend hangs it
# under the root of the arm (1.3-1.6x the top's width there in the picture; w-220-B c2.py). Each gripping arm passes the
# arm key 'tri_lean' (battery TRI_LEAN): that skin follows the upper arm and the front of the elbow is filled. 0 at the top
# (f0-f2 stay as they are), full from f4 to f7, gone again by f9 (at the far point the root no longer hangs: 1.04-1.06).
TRI21 = (VIA21_PH[2], VIA21_PH[4], VIA21_PH[7], VIA21_PH[9])     # phase: in, full, full, out
# Issue 228 (all 18 sent back: «рука в районе трицепса сильно уменьшается во 2 фазе — она должна быть одного размера на
# протяжении всего движения»; the remark of 220 meant the same size as at the top, not leaner). Measured in the posed
# mesh (w-228-B size228.py: girth of the upper arm's own skin normal to the humerus, t .3 / .5 / .7): the plain blend
# and 'tri_lean' keep it within 2-5% of f0-f2 in every frame; the keys of round-220 passes 3-6b ('tri_slim', 'tri_vol',
# 'tri_end', 'tri_end_w', 'tri_pre') took 20% off at f5-f8 and gave it back by f10. Row 21 passes 'tri_lean' and, on
# every frame, 'tri_fold' 1: the front of the upper arm before the elbow, which the blend folds in as the elbow bends,
# is filled by the bend itself (battery TRI_FOLD), not by tri_lean's elbow move, which came and went with the phase.


def tri21(key, phase):
    """The arm keys 'tri_lean' (where not 0) and 'tri_fold' of row 21 at this phase (none outside the row's 18 stems)."""
    if key not in VIA21:
        return {}

    def step(x):
        x = max(0.0, min(1.0, x))
        return x * x * (3.0 - 2.0 * x)

    def level(a, b, c, d):
        return round(step((phase - a) / (b - a)) * (1.0 - step((phase - c) / (d - c))), 6)
    lean = level(*TRI21)
    return {**({'tri_lean': lean} if lean > 0.0 else {}), 'tri_fold': 1.0}


# ---------------------------------------------------------------------------------------------- GRIP21 (issue 228, package F)
# Issue 228 (all 18 sent back: «хват не должен меняться, пальцы должны быть всегда в одном положении»). The bar slid across
# the palm (its slant changed 9-38 deg over the loop), on the underhand stems it also tilted out of the palm (0-51 deg: the
# forearm stopped at PRONATION 95, asked 100-150), and the battery closed every finger and the thumb anew round the bar as
# it lay in each frame: finger joints up to 19-129 deg off their f0 pose (w-228-F hands.py / hstat.py). Each gripping arm
# passes the arm keys 'grip_hold' (battery GRIP_HOLD: the bar lies in the hand at this one slant across the palm, in the
# plane of the palm, and the fingers and the thumb close once round it: the same hold in every frame, the wrist bends for
# the rest) and 'turn_limit' GRIP21_TURN (battery TURN_LIMIT: the forearm turns the hand as far as the hold asks, so the
# bar never tilts out of the palm; underhand that is 117-149 deg from the middle position at the far point, the rest at
# most 95; a tilted bar ran into the thumb's root and set the thumb straight out). Slant per stem: the middle of the range
# the bar slid over, so the wrist's side bend stays within half of it (fixed-point probes w-228-F probe.sh / tune.py).
# Less slant, the wrist bent toward the little finger instead (w-228-F plates.py: fingers against the handle's other
# tubes): underhand narrow -50 -> -35 (the bar ran along the thumb's root, 18 mm into it, and on the D-handle the hand
# spanned the whole grip, the index 12 mm into the side plate; now 8 and 4.5 mm), 1-0-1 -22 -> -12 (thumb into the
# plate 7.6 -> 2.4 mm), 0-1-1 18 -> 8 (index into the plate 11.7 -> 7.2 mm).
# A closed grip, the bar at the base of the fingers, the thumb round the other side, for overhand, underhand and neutral
# alike (lat pulldown technique, barbend / NASM).
GRIP21_TURN = 155.0
GRIP21 = {
    ('обратный', 'узкий', False): -35.0,         # back-21-0-0-0
    ('обратный', 'узкий', True): -35.0,          # back-21-0-0-1
    ('прямой', 'узкий', False): 15.9,            # back-21-0-1-0
    ('прямой', 'узкий', True): 8.0,              # back-21-0-1-1
    ('параллельный', 'узкий', False): -0.2,      # back-21-0-2-0 (V-handle)
    ('параллельный', 'узкий', True): -5.8,       # back-21-0-2-1
    ('обратный', 'средний', False): -18.8,       # back-21-1-0-0
    ('обратный', 'средний', True): -12.0,        # back-21-1-0-1
    ('прямой', 'средний', False): -8.5,          # back-21-1-1-0
    ('прямой', 'средний', True): -6.0,           # back-21-1-1-1
    ('параллельный', 'средний', False): -5.8,    # back-21-1-2-0
    ('параллельный', 'средний', True): -2.0,     # back-21-1-2-1
    ('обратный', 'широкий', False): -20.6,       # back-21-2-0-0
    ('обратный', 'широкий', True): -4.3,         # back-21-2-0-1
    ('прямой', 'широкий', False): -18.8,         # back-21-2-1-0
    ('прямой', 'широкий', True): -22.5,          # back-21-2-1-1
    ('параллельный', 'широкий', False): -9.8,    # back-21-2-2-0
    ('параллельный', 'широкий', True): -7.5,     # back-21-2-2-1
}


def grip21(key):
    """The arm keys 'grip_hold' and 'turn_limit' of row 21 (none outside the row's 18 stems)."""
    slant = GRIP21.get(key)
    return {} if slant is None else {'grip_hold': slant, 'turn_limit': GRIP21_TURN}


# ---------------------------------------------------------------------------------------------- Issue 229 L
# Issue 229 («21-1-0-0, 21-1-0-1, 21-2-0-1 - во время движения меняется крепление широчайшей, так быть не должно»).
# Cause (w-229-L meas4.py / girth.py on the posed mesh): tri21 gives 'tri_lean' by the phase alone (TRI21: 0 at f0-f2, in
# f2->f4, out f7->f9) and battery TRI_LEAN moves by it the shared skin behind the armpit, where the lat and the teres go
# under the upper arm, up to 15-18 cm toward the arm. So the attachment slid 4.2-4.8 px a frame over f2->f4 while the
# joints moved it 0.9-3.3 px, and the root of the upper arm (rest t .2 / .3) changed its girth 5-7 % in one frame, 13-15 %
# over the loop. For these stems (grip, width, one arm) the level is the same in every phase: that skin follows the upper
# arm by one rule all the way, so the attachment moves only as the joints move (the helper's own share <= 2.2 px a frame,
# the root's girth within 4 % of f0-f2 in every frame; the bag of round 220 stays away as at f4-f7 of round 228).
LAT229 = {('обратный', 'средний', False): 1.0,      # back-21-1-0-0
          ('обратный', 'средний', True): 1.0,       # back-21-1-0-1
          ('обратный', 'широкий', True): 1.0}       # back-21-2-0-1
# ... and the other 15 of row 21 (the owner on issue 229: «Да, исправь все»; the same switch at f2 -> f4 in all 18)
LAT229.update({('обратный', 'узкий', False): 1.0,        # back-21-0-0-0
               ('обратный', 'узкий', True): 1.0,         # back-21-0-0-1
               ('прямой', 'узкий', False): 1.0,          # back-21-0-1-0
               ('прямой', 'узкий', True): 1.0,           # back-21-0-1-1
               ('параллельный', 'узкий', False): 1.0,    # back-21-0-2-0
               ('параллельный', 'узкий', True): 1.0,     # back-21-0-2-1
               ('прямой', 'средний', False): 1.0,        # back-21-1-1-0
               ('прямой', 'средний', True): 1.0,         # back-21-1-1-1
               ('параллельный', 'средний', False): 1.0,  # back-21-1-2-0
               ('параллельный', 'средний', True): 1.0,   # back-21-1-2-1
               ('обратный', 'широкий', False): 1.0,      # back-21-2-0-0
               ('прямой', 'широкий', False): 1.0,        # back-21-2-1-0
               ('прямой', 'широкий', True): 1.0,         # back-21-2-1-1
               ('параллельный', 'широкий', False): 1.0,  # back-21-2-2-0
               ('параллельный', 'широкий', True): 1.0})  # back-21-2-2-1
_tri21_before_229 = tri21


def tri21(key, phase):
    """tri21 of rounds 220-228; for the stems of LAT229 'tri_lean' at its one level in every phase."""
    keys = _tri21_before_229(key, phase)
    if key not in LAT229 or not keys:
        return keys
    return {'tri_lean': LAT229[key], **{k: v for k, v in keys.items() if k != 'tri_lean'}}


def pulldown(s, t, o, behind=False):
    """Sitting at the lat pulldown, the thighs under the pads, feet on the floor: from the arms straight up to the bar the
    bar comes down to the upper chest, the trunk leaning back a little more (10-20°), the chest up, the elbows down and
    back. `behind`: the trunk upright, leaning a little forward, the head forward, a wide bar down behind the head to the
    nape, the elbows straight out to the sides and down."""
    phase = rep(t)
    width = o.get('Ширина хвата', 'широкий' if behind else 'средний')
    grip = o.get('Хват', 'прямой')
    one = o.get('Количество рук') == 'одна'
    v_grip = not behind and not one and grip == 'параллельный' and width == 'узкий'
    key21 = (grip, width, one)
    lean_far = LEAN21_FAR.get(key21, V_LEAN if v_grip else -16.0)
    lean = lerp(B22_LEAN[0], B22_LEAN[1], phase) if behind else lerp(-5.0, lean_far, phase)
    if not behind and key21 in LEAN21_EARLY:
        lean = lean21(lean_far, phase, *LEAN21_EARLY[key21])
    body = Body(HIPS, lean)
    top_body = Body(HIPS, B22_LEAN[0] if behind else -5.0)
    up = reach_along(top_body, (0.0, 1.0, 0.0)) + OVERHEAD - (0.0 if behind else TOP21_DROP)
    top_x = model_shoulder(top_body, 1.0)[0] + (B22_AHEAD if behind else 0.06)
    head = head22(lean, phase) if behind else HEAD21.get(key21, HEAD)
    wheel = (top_x, BOOM - 0.08, 0.0)
    arms = {}
    if one:
        z_top, z_low = ONE_WIDTH[width]
        shoulder = model_shoulder(body, 1.0)
        top = height_for(model_shoulder(top_body, 1.0), top_x, z_top, 0.965, up)
        low = low21(body, z_low, grip, width, True)
        way = way21(top, low, phase, body)
        if key21 in RADIAL21:
            low_body = Body(HIPS, lean_far)
            way = radial21(way, top, low21(low_body, z_low, grip, width, True), phase, body, top_body, low_body, (0.0, 0.0, 0.0))
        hand = clear_head(way, body, HEAD)
        pull = norm(sub(wheel, hand))
        # issue 192 («кисть в одном положении»): the D-handle hangs square to its cable, the palm side fixed in the
        # trunk's frame (squared to a guessed forearm it turned from frame to frame)
        pole = elbow_pole(body, 1.0, far_way(UNDER_POLE if grip == 'обратный' else POLE21_ONE[grip], (grip, width, True), phase))
        if width == 'узкий' and NARROW21_TURN.get((grip, True)):
            pole = top_turn(pole, shoulder, hand, 1.0, NARROW21_TURN[(grip, True)], phase)
        pole = far_turn(pole, shoulder, hand, 1.0, (grip, width, True), phase)
        pole = cable_pole(pole, shoulder, hand, pull, (grip, width, True), phase)
        if grip == 'параллельный':
            rod, back = perpendicular(body.front, pull), (0.0, 0.0, 1.0)
            if ONE_SQUARE:
                # second pass (review r2: the wrist cocked at f00-f02, then held): the handle tilts on its swivel square
                # to the generator's forearm (two_bone with the pole, not the old shoulder-hand guess), the palm side
                # with it, so the wrist stays straight on every frame
                fore = forearm_of(hand, model_shoulder(body, 1.0), pole)
                rod = perpendicular(rod, fore)
                back = perpendicular(back, fore)
        else:
            rod, back = perpendicular((0.0, 0.0, 1.0), pull), mul(body.front, -1.0 if grip == 'прямой' else 1.0)
        ring = d_handle(s, hand, rod, pull)
        cable(s, ring, wheel)
        arms['r'] = fist(hand, rod, back, pole, **keys21(phase), **via21(key21, phase, 1.0), **tri21(key21, phase))
        arms['r'].update(grip21(key21))                                           # issue 228, see GRIP21
        free = flat_palm(PALM_ON_THIGH, (1.0, -0.35, 0.1), (-0.4, 0.2, -1.0))
        free['palm'] = norm((-0.35, -1.0, 0.0))
        arms['l'] = free
    else:
        neutral = grip == 'параллельный'
        spread = 0.40 if behind else (NEUTRAL_WIDTH if neutral else UNDER_WIDTH if grip == 'обратный' else WIDTH)[width]
        table = None if behind else POLE_TURN.get((grip, width, False))
        top = height_for(model_shoulder(top_body, 1.0), top_x, spread, 0.965, up - (TOP_DROP if table else 0.0) +
                         (0.0 if behind else TOP21_DROP - TOP21_DROP_TWO.get((grip, width), TOP21_DROP)))
        if behind:
            low = body.at(*B22_LOW)
        else:
            low = low21(body, spread, grip, width, False)
        way = lerp3((top[0], top[1], 0.0), (low[0], low[1], 0.0), phase) if behind else \
            way21((top[0], top[1], 0.0), (low[0], low[1], 0.0), phase, body, V_BOW if v_grip else None)
        if not behind and key21 in RADIAL21:
            low_body = Body(HIPS, lean_far)
            far = low21(low_body, spread, grip, width, False)
            way = radial21(way, (top[0], top[1], 0.0), (far[0], far[1], 0.0), phase, body, top_body, low_body, (0.0, 0.0, spread),
                           RADIAL21_EASE.get(key21, 1.0))
        centre = clear_head(way, body, head, behind, B22_GAP if behind else V_GAP if v_grip else 0.18)
        if not behind and key21 in PLUMB21:
            reach = gap21((top[0], top[1], 0.0), (far[0], far[1], 0.0), phase, top_body, low_body, (0.0, 0.0, spread),
                          RADIAL21_EASE.get(key21, 1.0))
            centre = plumb21(centre, wheel, phase, *PLUMB21[key21], shoulder=None if key21 in PLUMB21_FREE else
                             model_shoulder(body, 1.0), reach=reach, side=spread)
        pull = norm(sub(wheel, centre))
        hands = [add(centre, (0.0, 0.0, spread)), add(centre, (0.0, 0.0, -spread))]
        poles = []
        for (side, sign), hand in zip(SIDES, hands):
            shoulder = model_shoulder(body, sign)
            if behind:
                # issue 192 («локти не должны выгибаться назад, спина, плечи и предплечья в одной плоскости»): from
                # rest each frame, the pole a little BACK (it was forward: the elbow ended 9 cm in front of the hands'
                # plane, the forearm leaning back to the bar = the elbow «bent back»), so the elbow is under the hand
                pole = elbow_pole(body, sign, pole22(phase))
            else:
                pole = elbow_pole(body, sign, far_way(UNDER_POLE if grip == 'обратный' else pole21(POLE21[(grip, width)], phase),
                                                      (grip, width, False), phase))
                if not (neutral and width == 'узкий'):
                    pole = top_turn(pole, shoulder, hand, sign, TOP21_TURN.get((grip, width), TOP21_TURN.get(grip, 0.0)), phase)
                if width == 'узкий' and NARROW21_TURN.get((grip, False)):
                    pole = top_turn(pole, shoulder, hand, sign, NARROW21_TURN[(grip, False)], phase)
                pole = far_turn(pole, shoulder, hand, sign, (grip, width, False), phase)
                pole = cable_pole(pole, shoulder, hand, pull, (grip, width, False), phase)
            poles.append(pole)
        if neutral:
            rod = perpendicular(body.front, pull)
            if NEUTRAL21_SQUARE and not behind:
                # issue 195: with the far point further in front the forearms lean forward and a handle kept square to
                # the cable lay along them (wrist bent 35-55° to the side at f6-f11): the bar tilts on its hook square
                # to the forearms' line seen from the side, as the one-arm D-handle does (ONE_SQUARE)
                fore = forearm_of(hands[0], model_shoulder(body, SIDES[0][1]), poles[0])
                rod = perpendicular(rod, norm((fore[0], fore[1], 0.0)))
            hook = (v_handle if width == 'узкий' else neutral_bar)(s, hands, rod, pull)
        else:
            rod = (0.0, 0.0, 1.0)
            hook = lat_bar(s, centre, pull)
        cable(s, hook, wheel)
        for ((side, sign), hand), pole in zip(zip(SIDES, hands), poles):
            shoulder = model_shoulder(body, sign)
            _, back = grip_of(grip, body, sign, fore_of(hand, shoulder))
            arms[side] = fist(hand, rod, back, pole, **keys21(phase),
                              **({} if behind else {**via21(key21, phase, sign), **tri21(key21, phase)}))
            arms[side].update({} if behind else grip21(key21))                    # issue 228, see GRIP21
    joints = s.figure({'pelvis': HIPS, 'lean': lean, 'head': head, 'legs': seated_legs(), 'arms': arms})
    pulldown_machine(s, wheel, 0.22 * phase, joints)


# ---------------------------------------------------------------------------------------------- row 23: kneeling at the crossover
KNEEL_HIPS = 0.485              # chest_fly: the hip joints kneeling on a mat with the thighs upright
# Issue 188: the real-size crossover of back_kit, both high pulleys (the sheet: «установите верхние блоки», a handle in
# each hand). Kneeling in the middle between the towers: the arms start straight up and out along the cables (a wide V),
# the elbows come down to the sides, the hands end beside the upper chest a little wider than the shoulders.
KNEEL_PULLEY = 2.12
# the far point: (up the spine, in front of the spine line, to each side) by grip
# second pass (review p2: 23-0 p11 the right hand open): overhand ends lower, further forward and out, 0.30 from the
# shoulder (0.205: the elbow folded 130° and the palm turned off the D-handle)
KNEEL_END = {'прямой': (0.34, 0.18, 0.42), 'параллельный': (0.38, 0.12, 0.36)}   # issue 192: parallel 0.32 -> 0.36, the elbows clear of the trunk
KNEEL_POLE2 = {'прямой': (1.0, 0.4, 0.9), 'параллельный': (1.0, 0.35, 0.8)}
KNEEL_POLE = {'прямой': (1.0, 0.1, 1.0), 'параллельный': (1.0, 0.05, 1.0)}
# the pole turned by what the far point's frames want alone (POLE_TURN; s-e: 20-60 near the chest)
KNEEL_TURN = {'параллельный': [(0.571, 0.0), (0.708, 20.0), (0.827, 20.0), (0.921, 40.0), (0.98, 40.0), (1.0, 60.0)]}
# the arm overhead from a low shoulder thins to a neck where it meets the trunk (issue 188, 23-1): the collarbone lifted
# at the start as a reaching arm does (arm key 'lift', battery lift_shoulder; back_pullup HANG_LIFT)
ARM_LIFT = 0.08
# Issue 195 (23-0: «руки в плече не должны сгибаться в 3 фазе, плечо зафиксировано, локти не за плоскость спины»): the
# overhand far point further in front (0.18 left the elbows 12-13 cm behind the shoulders' plane, the upper arm still
# swinging back at the end), the pole without its back part, the hands' way eased out (ease195) and the lift gone early
KNEEL195_END = (0.38, 0.28, 0.40)          # rework: (0.34, 0.27, 0.40), pole (1, -0.6, 0.6): the far elbow in front, hidden
KNEEL195_POLE = (1.0, -0.3, 1.0)
# Issue 220 (23-0: «во время всего движения спина, плечи и руки находятся в одной плоскости»): the 195 far point 0.28
# in front of the spine line took the forearms and hands 14-17 cm in front of the shoulders' plane (a row, not a
# pulldown). Now the hand's way is set in the trunk's frame of each phase, from its start along the cable to a far
# point beside the shoulder (up the spine, ahead, out from the model's shoulder), the pole without a front / back part:
# the elbow comes down to the side in the shoulders' plane, the forearm upright over it (references: handles to the
# sides of the head / shoulders, elbows down toward the floor, not back)
PLANE220 = True
KNEEL220_END = (0.12, 0.0, 0.24)          # (0.08, 0.0, 0.22): the elbow folded 133° at the far point; now 127
KNEEL220_POLE = (1.0, 0.0, 1.0)


def kneeling_pulldown(s, t, o):
    """Kneeling on a mat between the towers of the crossover, the thighs upright: a D-handle in each hand from its high
    pulley, from the arms up and out along the cables down to beside the upper chest, the trunk leaning back a little,
    the elbows down along the trunk. «Прямой»: palms forward; «параллельный»: palms toward each other."""
    phase = rep(t)
    grip = 'параллельный' if o.get('Хват') == 'параллельный' else 'прямой'
    lean = lerp(-3.0, -10.0, phase)
    hips = (0.0, KNEEL_HIPS, 0.0)
    body = Body(hips, lean)
    top_body = Body(hips, -3.0)
    legs = {side: swing(Body(hips, 0.0).hip(sign), 0.0, 90.0, sign, point=90.0) for side, sign in SIDES}
    s.box((-0.62, 0.0, -0.4), (0.3, 0.012, 0.4), 'pad')
    up, ahead, side_ = KNEEL195_END if grip == 'прямой' else KNEEL_END[grip]
    over = grip == 'прямой'
    kpole = (KNEEL220_POLE if PLANE220 else KNEEL195_POLE) if over else KNEEL_POLE2[grip]
    arms, sides = {}, {}
    for side, sign in SIDES:
        wheel = cross_pulley(sign, KNEEL_PULLEY)
        shoulder_top = model_shoulder(top_body, sign)
        way = norm(sub(wheel, shoulder_top))
        start = add(shoulder_top, mul(way, 0.965 * (reach_along(top_body, way) + 0.7 * OVERHEAD) - TOP_SHORT))
        end = body.at(up, ahead, sign * side_)
        hand = lerp3(start, end, ease195(phase) if over else phase)
        if over and PLANE220:
            rel = sub(start, shoulder_top)
            a = (dot(rel, top_body.spine), dot(rel, top_body.front), rel[2])
            b = (KNEEL220_END[0], KNEEL220_END[1], sign * KNEEL220_END[2])
            k = ease195(phase)
            u, f, w = [p + k * (q - p) for p, q in zip(a, b)]
            hand = add(model_shoulder(body, sign), add(add(mul(body.spine, u), mul(body.front, f)), (0.0, 0.0, w)))
        pull = norm(sub(wheel, hand))
        if grip == 'параллельный':
            rod, back = perpendicular(body.front, pull), (0.0, 0.0, sign)
        else:
            # second pass (review p2: 23-0 p11 the hand open, the D-handle beside the palm): the handle turns on its cable
            # square to the forearm, palm forward (across the cable only: the forearm leaning out at the far point ran
            # along the handle and the palm turned off it)
            fore = forearm_of(hand, model_shoulder(body, sign), elbow_pole(body, sign, kpole))
            k = (fore[1] * body.front[2] - fore[2] * body.front[1], fore[2] * body.front[0] - fore[0] * body.front[2],
                 fore[0] * body.front[1] - fore[1] * body.front[0])
            rod, back = norm(k), mul(body.front, -1.0)
        ring = d_handle(s, hand, rod, pull)
        rest = add(start, mul(norm(sub(wheel, start)), length(sub(ring, hand))))
        sides[sign] = {'height': KNEEL_PULLEY, 'end': ring, 'rest': rest}
        shoulder = model_shoulder(body, sign)
        # issue 192: from rest each frame, one pole, no late turns (23-0 «мини-движение», 23-1 «плавней», the elbow
        # in the body at the far point)
        pole = elbow_pole(body, sign, kpole)
        if grip == 'параллельный':
            # a constant turn (no table): untwisted the neutral forearm asked 95+ of turn from 0.7 of the way on
            pole = turned(pole, shoulder, hand, sign * 20.0)
        lift = ARM_LIFT * 0.5 * (1.0 + math.cos(math.pi * min(1.0, phase / LIFT195_DONE))) if over else ARM_LIFT * (1.0 - phase)
        arms[side] = fist(hand, rod, back, pole, rack=0.0, rack_lift=round(lift, 6))
    crossover(s, sides)
    s.figure({'pelvis': hips, 'lean': lean, 'head': HEAD, 'legs': legs, 'arms': arms})


# ---------------------------------------------------------------------------------------------- rows 24, 25: the Hammer machines
# Sitting facing the machine, the chest on a pad, the thighs under the pads (the sheet), every arm on its own lever (the
# levers of chest_kit.lever_arm) on axles in a frame in front of the knees (seen from behind, a frame behind the back hid
# the athlete). 24: the handles come from overhead down beside the shoulders to the top of the chest. 25: the handles from high and forward down and back to the sides of the lower ribs.
# How a plate-loaded pulldown / high row lifts its load (issue 188: the plates sat on the handle side of the axle, so they
# went DOWN with the handles and the athlete was pushing, not pulling): every point of a lever rises or falls by the turn
# times its horizontal distance from the axle, so the plate horn stands on a counter-arm on the far side of the axle from
# the handle (a first-class lever, as the weight horns of the Hammer Strength iso-lateral pulldowns). The weight holds the
# handles up at the start; pulling them down lifts the plates. The axle is in front of the athlete, a little above the
# middle of the handle's way (24: chest height, the handles come straight down in front of the shoulders; 25: low, the
# lever rising back to the handles high in front, which come down and back to the ribs); far enough forward that the arc
# stays close to the straight line (a near axle bowed the way back past the head and bent the elbows up and out).
PAD_COLUMN = 0.64               # the post in front of the knees that carries the thigh pad and the chest pad
CHEST_PAD = (0.22, 0.42, 0.177 + PAD)   # the chest pad from / to this far up the spine, its middle this far in front
HAMMER_PLANE = 0.43             # the levers this far to each side
# second pass, underhand (24-1-x, 25-1-x; hands 0.21-0.23 to each side): the levers nearer, so the swivel grip's arm out
# to the lever is short and the fist reads on the middle of the grip, not on the tip of a long handle
UNDER_PLANE = 0.35
HORN = 0.36                     # the counter-arm with the plate horn, this share of the lever's length beyond the axle
# issue 192 (24): every arm from rest each frame (the elbow where one pole has it, no late turns), the elbows down and
# back all the way in one direction (references: Hammer pulldown — elbows drive down and back to the sides, the shoulder
# blades down and together, handles to about the upper chest)
POLE24 = {'прямой': (1.0, 0.45, 0.8), 'обратный': (1.0, 0.0, 0.45), 'параллельный': (1.0, 0.35, 0.6)}
LIFT24 = 0.06


def keys24(phase):
    return {'rack': 0.0, 'rack_lift': round(LIFT24 * (1.0 - phase), 6)}


# Issue 195 (24: «плечо должно быть зафиксировано, локти не должны уходить за плоскость спины», «ручки тренажера должны
# быть статичны»): the far point lower and further in front of the shoulder (the hand 0.07 under / 0.12 in front kept
# folding the upper arm back to the end: elbows 10-15 cm behind the shoulders' plane), the poles without their back part
# (elbows down beside the ribs), the shoulder's lift gone by LIFT195_DONE of the way (no shrug in the last third), and
# every handle rigid with its lever (no swivel: the hand closes on the handle where the lever has it).
END195_OVER = (0.40, 0.25, 0.04, 0.10)     # rework: (0.17, 0.13) -> (0.25, 0.04)
END195_PAR = (0.38, 0.00, -0.02, 0.10)     # pass 6: the hand beside the shoulder, the forearm upright over the elbow
END195_UNDER = (0.22, 0.27, 0.16, 0.30)
POLE195_OVER = (1.0, -0.3, 1.2)            # rework: out 0.5 -> 1.2 (elbows out beside the trunk)
POLE195_PAR = (1.0, 0.0, 0.6)              # pass 6: the elbow down under the hand at the flank
POLE195_UNDER = (1.0, 0.0, 0.45)
LIFT195_DONE = 0.75
PAR195_REF = 1.0
UNDER195_REF = 1.0             # 24 underhand: the rigid grip is the old swivel's at this share of the way
# rework (blind review r1: from the camera behind-right the far elbow in front of the back plane and close to the ribs
# hid the whole far arm): the far elbows IN the back plane, out beside the trunk; 24-1-1 keeps END195_UNDER/POLE195_UNDER
END195_UNDER2 = (0.22, 0.26, 0.16, 0.30)
POLE195_UNDER2 = (1.0, -0.6, 0.8)
PAR195_ROLL = 0.35             # rework: the rigid neutral handle turned this much (rad, about the axle) against the side bend
UNDER195_ROLL = 0.4            # rework, 24-1-0 only: the rigid underhand handle turned this much (rad, about the trunk's front)
PAR195_ROLL1 = 0.35            # pass 3, 24-2-1 only: its own roll (24-2-0 keeps PAR195_ROLL)
PAR6_DELTA = -0.15             # pass 6: the welded grip this far (rad, about the axle) off the hand-to-axle line
UNDER8_REF = 1.0               # pass 8, 24-1-0 only: the rigid grip is the swivel's at this share of the way
UNDER8_ROLL = 0.4              # pass 8, 24-1-0 only: its roll about the trunk's front (was UNDER195_ROLL)
UNDER8_TILT = 1.0              # pass 8, 24-1-0 only: the handle's angle (was UNDER_TILT)
UNDER8_WIDE = 0.0             # pass 8, 24-1-0 only: the elbow pole this much further out half way (0 at start and far point)
UNDER8_SPAN = (0.1, 0.8)       # ... over this share of the way (sine squared bump)
UNDER8_START = (0.0, -1.0, 0.4)  # pass 8, 24-1-0: the elbow pole at the start (None: POLE195_UNDER2 all the way) ...
UNDER8_START1 = (0.0, -1.0, -0.3)          # pass 8, 24-1-1: the same for the one-arm pole POLE195_UNDER
UNDER8_FADE = 0.75             # ... blended (cosine) into POLE195_UNDER2 by this share of the way


def pole_under8(phase, one=False):
    """Pass 8 (24-1-0, review r13: the hands open on the rigid handle f0-f2, the far elbow hidden behind the trunk f4-f5
    and out at the waist at f6): POLE195_UNDER2 at the far point; from UNDER8_START at the start (the upper arm's roll
    takes the forearm turn the rigid handle asks overhead), and its 'out' raised by UNDER8_WIDE in a sine-squared bump
    over UNDER8_SPAN of the way."""
    base, start, wide = (POLE195_UNDER, UNDER8_START1, 0.0) if one else (POLE195_UNDER2, UNDER8_START, UNDER8_WIDE)
    if not wide and start is None:
        return base
    feet, back, out = base
    if start is not None:
        k = 0.5 * (1.0 + math.cos(math.pi * min(1.0, phase / UNDER8_FADE)))
        feet, back, out = [v + k * (s - v) for v, s in zip((feet, back, out), start)]
    p = (phase - UNDER8_SPAN[0]) / (UNDER8_SPAN[1] - UNDER8_SPAN[0])
    if 0.0 < p < 1.0:
        out += wide * math.sin(math.pi * p) ** 2
    return (feet, back, out)


# Issue 220. 24-0-0, 24-0-1 («во время всего движения спина, плечи и руки находятся в одной плоскости»): the 195 far
# point 0.25 in front of the shoulder took the forearms and hands 16-17 cm in front of the shoulders' plane. Now the
# overhand handles come straight down beside the shoulders (the start over the shoulder, the far point beside it, both
# in the shoulders' plane; the lever's axle far in front keeps the arc within a few cm of that line), the pole down and
# out only (PLANE220, the same flag as row 23).
END220_OVER = (0.45, 0.0, -0.05, 0.0)      # spread, ahead, under, lead (as END195_*); under < 0: above the shoulder
# (0.43 / -0.08: the elbow folded 129-133° at the far point.) Finals check 220: at -0.12 the pull ended with the hands
# by the ears, a short range (references: the handles down to the sides of the shoulders, the elbows to the sides of
# the trunk). Now the handles come to the top of the shoulders: the wrist 6 cm lower (3 cm under the shoulder joint),
# the elbow 4.5 cm lower and 5.5 cm nearer the trunk, still in the shoulders' plane; elbow bend 126 (was 123), the
# forearm 23° out from upright at the far point (was 12; under -0.03 would make it 27)
POLE220_OVER = (1.0, 0.0, 1.2)
# 24-1-0 («улучшить хват за ручки, не должно быть движения предплечьем и не должно быть разведения локтей в стороны в
# последней фазе»): the elbows 21-22 cm out at the far point (POLE195_UNDER2 out 0.8) and the 45° angled rigid handle
# turned 33° with the lever while the forearm turned ~50° the other way: the fist slid round it (rod.across 0.99 ->
# 0.66), the forearm pinned at its 95° turn. Now (UNDER220): the way of 24-1-1 (accepted), the elbows down close to
# the sides, and a straight handle across, along the axle: the lever's turn leaves it where it is, so it is rigid with
# the lever and the fist rolls round it as on a bar, the forearm square to it all the way.
# The hands at shoulder width (0.22: the forearm leaned in to the hand and asked 111° of turn, the bar 33° off across
# the palm); the forearm then stays at its turn limit the whole way (no turn of it), the bar 13-24° off square at most.
# Raising the limit (arm key 'turn_limit' 115) only moved the forearm 99 -> 112 over the pull for 3° better.
# Review rC: the far point 27 cm in front of / 16 under the shoulder swung the forearm from upright to near level in the
# second half (the end of a row, the hand in front of the belly), and the fist sat against the lever's collar. Now
# (references: the reverse-grip pulldown ends with the bar at the upper chest / collar bones, the elbows down by the
# sides) the far point at the collar bones, the elbow down by the ribs and a little in front (pole back -0.8: at 0 the
# elbow stayed 2 cm behind the shoulder, the forearm 44° forward at the end and the bar 0.84 across the palm half way;
# -1.5 or hands 0.23-0.25 apart: the last frames jumped), the forearm upright to 30° forward all the way; the levers
# 0.40 out, so the fist holds the middle of its handle (now 0.35 with the hands 0.22, see below).
# Review rC pass 2: from f07 the near shoulder swelled into a smooth ball. Cause: the pose - the upper arm hanging with
# the elbow tucked 1-6 cm inside the shoulder joint and 5-11 cm in front of it; not the arm twist, the girdle's share of
# the swing, 'fill' / 'root', the joint smoothing or the dual-quaternion zone (each switched off or moved: the ball
# stays). Now in the second half the elbow pole goes out and the shoulders go down (as in the real pulldown), the hands
# 0.22 out (levers at the common 0.35): the elbow 10 cm outside the shoulder joint and 2.5 cm in front at the far point,
# the forearm upright from behind (pass 2: 30° out), and the far fist passes behind the head (0.27: beside the neck
# f05-f07; 0.20: the bar 0.87 across the palm). The turn limit 105 keeps the bar square across the palm (0.92+).
UNDER220 = True
END220_UNDER = (0.22, 0.17, 0.05, 0.30)
POLE220_UNDER = (1.0, -0.8, 0.2)
UNDER220_LIMIT = 105           # battery arm key 'turn_limit' for these arms (None: the default 95)
UNDER220_PLANE = 0.35          # the levers this far to each side (UNDER_PLANE 0.35 for the rest)
UNDER220_DEPRESS = 0.06        # the shoulders this far down at the far point (battery 'rack_lift' below keys195's)
UNDER220_POLE_OUT = 0.6        # the elbow pole this much more out at the far point
UNDER220_KEYS_FROM = 0.3       # both come in from this phase to the far point (smoothstep)


def late220(phase):
    k = max(0.0, min(1.0, (phase - UNDER220_KEYS_FROM) / (1.0 - UNDER220_KEYS_FROM)))
    return k * k * (3.0 - 2.0 * k)


def under220_keys(phase):
    """24-1-0: battery arm keys for the second half of the pull (see UNDER220_DEPRESS)."""
    k = late220(phase)
    if UNDER220_DEPRESS and k > 0.0:
        return {'rack_lift': round(keys195(phase)['rack_lift'] - UNDER220_DEPRESS * k, 6)}
    return {}


def pole_under220(phase):
    """24-1-0 (issue 220): POLE220_UNDER at the far point, from UNDER8_START at the start (the far arm clear of the face,
    review r19 variant B), cosine blend by UNDER8_FADE; UNDER220_POLE_OUT added late."""
    k = 0.5 * (1.0 + math.cos(math.pi * min(1.0, phase / UNDER8_FADE)))
    pole = tuple(v + k * (s - v) for v, s in zip(POLE220_UNDER, UNDER8_START))
    return pole[0], pole[1], pole[2] + UNDER220_POLE_OUT * late220(phase)


FRONT195_LEAD = 0.055          # 25: the start this much less forward: ~6.5 cm higher at full reach
FRONT195_END_UP = 0.05         # 25: the far point this much higher
EASE195 = 1.0                  # 24, 23-0: the share of a sine ease-out on the hand's way (the far point settles, no late swing)


def ease195(phase):
    return phase + EASE195 * (math.sin(0.5 * math.pi * phase) - phase)


PAR7_LINEAR = 0.2              # pass 7: 24 parallel, the share of the loop's own time mixed into rep's cosine ease


def ease_par7(phase):
    """Pass 7 (blind review r7: the pull finished at frame 8, frames 8-11 a hold): 24 parallel's lever no longer takes
    ease195's sine ease-out on top of rep's cosine one (the last three frames moved 0.8, 0.2, 0.0°); the cosine ease
    PAR7_LINEAR of the way back toward the loop's own time, so the lever moves every frame and eases softly into the
    same far point."""
    p = min(1.0, max(0.0, phase))
    return (1.0 - PAR7_LINEAR) * p + PAR7_LINEAR * math.acos(1.0 - 2.0 * p) / math.pi


def keys195(phase):
    k = min(1.0, phase / LIFT195_DONE)
    return {'rack': 0.0, 'rack_lift': round(LIFT24 * 0.5 * (1.0 + math.cos(math.pi * k)), 6)}


AXLE_AHEAD = {False: 1.1, True: 0.9}
POST_IN = 0.11                  # the posts that carry the axles this far inside the levers' planes
HAMMER_SPREAD = {False: 0.30, True: 0.26}
# underhand (references: shoulder width or a little narrower, the elbows close in front of the sides): 30 cm apart the
# forearm had to turn 30-80° past its limit half way and the solver threw the elbow forward (a front raise at the far point)
UNDER_SPREAD = 0.21
UNDER_SPREAD_FRONT = 0.22
UNDER_END = (0.14, 0.06)        # the far point of 24 underhand: this far in front of / under the shoulder joint
HAMMER_TURN = {(True, 'прямой'): [(0.98, 0.0), (1.0, 20.0)]}   # issue 188: re-tuned for the new hand paths (s-c, s-d)
# second pass: the new paths of 25 two arms (overhand) and 24 parallel (swivel handles), from their solves (s2-f..s2-k
# CHOICE); the one-arm overhand 25 keeps HAMMER_TURN. 24 parallel at 0.30 / 0.12 chased 40-100° at phases 9-11 however
# tabled; at 0.36 / 0.10 it wants 20 at the far point only
HAMMER_TURN2 = {(True, 'прямой'): [(0.909, 0.0), (1.0, 40.0)], (False, 'параллельный'): [(0.909, 0.0), (1.0, 20.0)]}
# (second pass: the 24 parallel table (0.708 0, 0.827 20, 0.921 -20, 0.98 0) dropped with its new hand path and handles)
UNDER_SWIVEL = True            # second pass: the underhand grip pivots on the lever end (see hammer_pull)
UNDER_TILT = 1.0                # underhand: the handle angled 45° (0.3 on the new paths: supination asked 100-130)
# underhand tables (F7): per frame of the solve the turn whose cold frame keeps the hand on the handle with the elbow down
# and back at the end and the forearm's turn smooth (w-F7 sweeps): 25 pr 59-91, 24 pr 52-86, no frame past the limit
# (front, grip): the pole turned per phase as POLE_TURN
# Underhand, the loop: solved out from the far point, each frame from its neighbour, the top kept the far point's low
# shoulder (model shoulder z 1.03-1.05 vs 1.14-1.19 cold) and the wrist stopped 0.10 short of the handle (open hand under
# it); the -20 forced on every frame (CHOICE evened) bent the hand 8-18° off the handle half way. Arm key 'rack' 0
# (back_pullup.FROM_REST): every frame's arm from rest, the elbow where the pole has it, nothing tried round it.
UNDER_REST = {'rack': 0.0}
# 25 overhand: the far point beside the ribs this far in front of the spine line (0.08: the hand so far back that no elbow
# position let the palm face down; the loop forced that elbow on every frame, the elbow flared out)
FRONT_END = {'прямой': 0.18, 'обратный': 0.16}
# Issue 188 (the elbow bent unnaturally): (front, grip) -> hands this far to each side, the far point this far in front
# of / under the shoulder joint, and the start (24: this far in front of the shoulder overhead; 25: the share of forward
# in the way up and forward). The far point ~0.30 from the shoulder: the elbow ~90-110 there, down and a little out
# (overhand / parallel wide like the diverging handles of these machines; underhand narrower, elbows in front).
# second fix pass (branches; 24-0-1, 24-1-x, 25-x-1 keep HAMMER_END): 24 overhand two arms and 24 parallel end at the
# upper chest, not at the belly (review: it read as a row); 25 two arms: the way starts lower and further forward and
# the overhand hands a little narrower (0.34 -> 0.32); underhand as before (a lower start, lead 0.76 / 0.85, put the far
# handle in front of the face at p0-p3): with the view FRONT_TWO_VIEW the far handle passes behind / above the head
HAMMER_END2 = {(False, 'other'): (0.40, 0.12, 0.07, 0.10),     # issue 192: under 0.09 -> 0.07, 0.10 -> 0.07 (the hand's
               (False, 'параллельный'): (0.29, 0.12, 0.07, 0.10),  # issue 192 weak spot: 0.36 -> 0.29, the neutral grips visibly narrower than 24-0 (0.40)  # way ends where it is nearest the shoulder: no re-extension)
               (True, 'other'): (0.32, 0.15, 0.28, 0.62),   # issue 192: 0.76 -> 0.62, the new lever's axle behind the head
               (True, 'обратный'): (0.23, 0.20, 0.25, 0.62)}
# 24 parallel (review p2: 24-2-x p11 the hand open beside its grip, and 24-2 read as 24-0): neutral swivel handles that
# stand square to the forearm, palms toward each other, the top end toward the athlete as the forearm leans forward (a
# grip fixed to the lever ran along the forearm near the far point: the forearm turns ~70° there, the lever 40°), the
# hands 0.36 to each side (0.30 kept the hand closed too but the solve chased the elbow; 0.40 with the elbows in leaned
# the forearm 30° out: the palm turned forward off the grip)
NEUTRAL_POLE = (1.0, -0.1, 0.8)
HAMMER_END = {(False, 'other'): (0.40, 0.12, 0.07, 0.10),       # issue 192: under 0.20 -> 0.12 (to the chest, the elbow folds to the end)
              (False, 'обратный'): (0.22, 0.18, 0.07, 0.30),    # issue 192: (0.26, 0.24) -> (0.20, 0.12): the hand went away from the shoulder at the end
              (True, 'other'): (0.34, 0.15, 0.28, 0.62),
              (True, 'обратный'): (0.23, 0.20, 0.25, 0.62)}


def bisector_pivot(start, end, x):
    """The axle (x, y) at world x on the perpendicular bisector of start-end (x-y plane): a lever about it carries a
    handle from start to end."""
    mx, my = 0.5 * (start[0] + end[0]), 0.5 * (start[1] + end[1])
    dx, dy = end[0] - start[0], end[1] - start[1]
    k = (mx - x) / dy
    return (x, my + k * dx)


def signed_turn(pivot, start, end):
    a = (start[0] - pivot[0], start[1] - pivot[1])
    b = (end[0] - pivot[0], end[1] - pivot[1])
    return math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])


def axle_frame(s, pivots):
    """The frame of the lever machine: under each axle a post just inside the lever's plane (the axle runs out from it
    through the lever's hub), the posts joined over the axles and on the floor, a skid under each post from behind the
    seat to in front of the plates, plate pegs on the front of the posts. Returns the frame and x of the posts."""
    frame = s.fresh()
    x = max(p[0] for p in pivots.values())
    zs = []
    for sign, p in pivots.items():
        z = p[2] - sign * POST_IN
        zs.append(z)
        s.tube((p[0], p[1], z), (p[0], p[1], p[2] + sign * 0.06), 0.024, 'steel', obj=frame)                # the axle
        s.beam((x, 0.03, z), (x, p[1] + 0.07, z), 0.09, depth=0.09, mat='frame', obj=frame)                    # post
        s.beam((x - 0.32, 0.03, z), (x, p[1] * 0.55, z), 0.05, mat='frame', obj=frame)                         # brace
        s.beam((-0.25, 0.03, z), (x + 0.55, 0.03, z), 0.1, depth=0.05, mat='frame', obj=frame)                # skid
        for y in (0.3, 0.52):
            if y < p[1] - 0.2:
                s.tube((x + 0.045, y, z), (x + 0.26, y, z), 0.026, 'steel', obj=frame)                        # plate peg
    top = max(p[1] for p in pivots.values()) + 0.04
    s.beam((x, top, min(zs)), (x, top, max(zs)), 0.08, depth=0.08, mat='frame', obj=frame)
    s.beam((x + 0.5, 0.03, min(zs)), (x + 0.5, 0.03, max(zs)), 0.1, depth=0.05, mat='frame', obj=frame)
    return frame, x


def counter_lever(s, pivot, hand, rod, sign):
    """chest_kit.lever_arm with its plate horn on a counter-arm beyond the axle (HORN of the lever's length), the
    counter-arm drawn from the hub to the horn. Returns the horn point."""
    lever_arm(s, pivot, hand, rod, sign, horn=-HORN)
    away = norm((pivot[0] - hand[0], pivot[1] - hand[1], 0.0))
    # lever_arm puts the peg HORN of the way from the axle to the lever's foot: 0.09 up from the hand for a grip across
    foot = 0.09 if abs(norm(rod)[2]) > 0.7 else 0.0
    reach = HORN * (length((pivot[0] - hand[0], pivot[1] - hand[1], 0.0)) - foot)
    peg = add(pivot, mul(away, reach))
    s.beam(pivot, add(peg, mul(away, 0.04)), 0.06, depth=0.075, mat='prop', obj=s.fresh())
    return peg


def hammer_hand(body, sign, front, grip, one=False):
    """Start and end of a handle: 24 overhead (arms all but straight) -> in front of the shoulder at the upper chest;
    25 high and forward -> beside the lower ribs. The end and the way between keep the hand HAMMER_END[1..] from the
    shoulder (issue 188: 9-15 cm from it at the shoulder's height folded the elbow 145-165, the underhand elbows came
    in to the middle of the chest)."""
    shoulder = model_shoulder(body, sign)
    key = (front, 'обратный' if grip == 'обратный' else 'other')
    second = (not front and (grip == 'параллельный' or (grip == 'прямой' and not one))) or (front and not one)
    if second and not front and grip == 'параллельный':
        key = (False, 'параллельный')
    spread, ahead, under, lead = (HAMMER_END2 if second else HAMMER_END)[key]
    if not front:
        spread, ahead, under, lead = {'прямой': END220_OVER if PLANE220 else END195_OVER, 'параллельный': END195_PAR,
                                      'обратный': END195_UNDER if one else END220_UNDER if UNDER220 else END195_UNDER2}[grip]
    else:
        # issue 195 (25: «точка хвата (ручки тренажера) должна быть чуть выше»): the handles' way higher, the start
        # steeper (less forward in the way up), the far point a little higher beside the ribs
        lead, under = lead - FRONT195_LEAD, under - FRONT195_END_UP
    if front:
        way = norm(add(mul(body.front, lead), mul(body.spine, 1.0 - lead)))
        reach = 0.965 * (reach_along(body, way) + OVERHEAD)
        dz = spread - abs(shoulder[2])
        start = add(add(shoulder, mul(way, math.sqrt(reach * reach - dz * dz))), (0.0, 0.0, sign * dz))
    else:
        start = height_for(shoulder, shoulder[0] + lead, sign * spread, 0.965, reach_along(body, (0.0, 1.0, 0.0)) + OVERHEAD - TOP_SHORT)
    end = (shoulder[0] + ahead, shoulder[1] - under, sign * spread)
    return shoulder, start, end


def hammer_pull(s, t, o, front=False):
    """Hammer pull from above (24) or diagonally from the front (25): sitting, the chest on the pad, the thighs under the
    pads; each handle on its own lever turns about the lever's axle (the hand is where the lever has it)."""
    phase = rep(t)
    grip = o.get('Хват', 'прямой')
    one = o.get('Количество рук') == 'одна'
    body = Body(HIPS, 5.0 if front else 0.0)
    z = (0.0, 0.0, 1.0)
    arms, pivots = {}, {}
    for side, sign in SIDES:
        shoulder, start, end = hammer_hand(body, sign, front, grip, one)
        flat = bisector_pivot(start, end, shoulder[0] + AXLE_AHEAD[front])
        pivot = (flat[0], flat[1], start[2])
        angle = signed_turn(pivot, start, end)
        moves = not one or sign > 0
        a = angle * (phase if front else ease_par7(phase) if grip == 'параллельный' else ease195(phase)) if moves else 0.0
        hand = add(pivot, turn(sub(start, pivot), z, a))
        # the handle is fixed to the lever: the grip asked for half way, turned with the lever
        middle = add(pivot, turn(sub(start, pivot), z, angle * 0.5))
        arm = norm(sub(middle, shoulder))
        if grip == 'параллельный':
            rod, back = perpendicular(body.front, arm), (0.0, 0.0, sign)
        else:
            rod, back = z, perpendicular(mul(body.front, -1.0 if grip == 'прямой' else 1.0), arm)
        rod_now, back_now = turn(rod, z, a - angle * 0.5), turn(back, z, a - angle * 0.5)
        if moves:
            if front:
                pole = elbow_pole(body, sign, (1.0, 0.3, 0.8) if grip == 'прямой' else (1.0, 0.25, 0.35))
            else:
                pole = elbow_pole(body, sign, {'прямой': POLE220_OVER if PLANE220 else POLE195_OVER, 'параллельный': POLE195_PAR,
                                               'обратный': pole_under220(phase) if UNDER220 and not one else pole_under8(phase, one)}[grip])
            base = pole     # 24 parallel: the swivel handle follows the untabled forearm (else the solve chased it)
            table = HAMMER_TURN.get((front, grip))
            if front and not one or grip == 'параллельный':
                table = HAMMER_TURN2.get((front, grip), table)
            if not front:
                table = None    # issue 192: the late turns (0 -> 20 at the far point) were the arms' «мини-движение»
            if table:
                pole = turned(pole, shoulder, hand, sign * knots(table, phase))
        if grip == 'обратный' and moves:
            # underhand: the palm side asked square to the forearm the pole gives (from fore_of, 26-110° off past half way,
            # the side lay nearly along the real forearm and the hand flipped round the handle from frame to frame).
            # 25: the back of the hand away from spine - front (palm up beside the ribs); 24: the palm toward the body all
            # the way (spine - front lay along the forearm half way down: the side flipped, pr +83 -> -79 in one frame)
            fore = forearm_of(hand, shoulder, pole)
            back_now = perpendicular(mul(sub(body.spine, body.front), -1.0) if front else body.front, fore)
            # an angled handle, its outer end UNDER_TILT back at the far point, fixed to the lever: on a straight one the
            # palm toward the chest asked the forearm 96-115° of turn there (limit 95), the hand off it
            rod_now = turn(norm(add(z, mul(body.front, -sign * UNDER_TILT))), z, a - angle)
            if not front:
                # issue 195 («ручки тренажера должны быть статичны»): the swivel's grip of UNDER195_REF of the way, then
                # rigid with the lever
                a_ref = angle * (UNDER195_REF if one else UNDER8_REF)
                hand_ref = add(pivot, turn(sub(start, pivot), z, a_ref))
                tilt = turn(norm(add(z, mul(body.front, -sign * (UNDER_TILT if one else UNDER8_TILT)))), z, a_ref - angle)
                rod_ref = perpendicular(tilt, forearm_of(hand_ref, shoulder, elbow_pole(body, sign, POLE195_UNDER if one else POLE195_UNDER2)))
                if not one:
                    rod_ref = turn(rod_ref, body.front, sign * UNDER8_ROLL)     # in the lever's frame: still rigid with it
                rod_now = turn(rod_ref, z, a - a_ref)
                if UNDER220 and not one:
                    rod_now = z         # issue 220: straight across, along the axle (rigid with the lever)
            # second pass (lead: 24-1-x, 25-1-x wrist 47-55° from phase 8 to the far point, the fist on the tip of the
            # handle: the rigid handle swung with the lever while the forearm turned the other way): a swivel grip on the
            # lever end, the angled handle turned each frame square to the forearm (its tilt kept), so it lies across the
            # palm all through the stroke
            if UNDER_SWIVEL and front:
                rod_now = perpendicular(rod_now, fore)
        elif grip == 'параллельный' and not front:
            # pass 6 (blind review r5: the 46° tilted, bent handle read as turning on the lever, the fist sat on its tip,
            # the forearm twisted at the far point): a straight grip welded to the lever IN its plane, PAR6_DELTA off the
            # line from the hand to the axle (collinear lines stay collinear on screen); the pose keeps the forearm near
            # upright at both ends (elbow under the hand at the far point), so the grip turns across the palm only by the
            # lever's own turn. The idle lever of 24-2-1 carries the same grip at rest.
            rod_now = turn(norm((pivot[0] - hand[0], pivot[1] - hand[1], 0.0)), z, PAR6_DELTA)
            back_now = (0.0, 0.0, sign)
        elif grip == 'прямой':
            # the hand turns freely round the handle (battery: along_forearm); `back` only says from which side the palm
            # comes, and the side turned with the lever went wrong half way (the palm asked on the far side of the handle:
            # the forearm 30-80° past its turn; 24 too on the new path, pr 105-115 at the far point). The back of the
            # hand: toward the head with the forearm up, upward with it forward (spine - front square to the forearm).
            back_now = perpendicular(sub(body.spine, body.front), fore_of(hand, shoulder))
        plane = (UNDER220_PLANE if UNDER220 and not one and not front else UNDER_PLANE) if grip == 'обратный' else HAMMER_PLANE
        counter_lever(s, (pivot[0], pivot[1], sign * plane), hand, rod_now, sign)
        if grip == 'обратный':
            # the swivel grip runs on 4 cm past the fist on the inner side (lever_arm stops 7.5 cm from the hand's middle,
            # inside the fist: the fist read as sitting on the tip of the handle)
            r = norm(rod_now)
            inner = min((add(hand, mul(r, -0.075)), add(hand, mul(r, 0.075))), key=lambda e: sign * e[2])
            s.tube(inner, add(inner, mul(sub(inner, hand), 0.04 / 0.075)), 0.017, 'knurl', obj=s.fresh())
        pivots[sign] = (pivot[0], pivot[1], sign * plane)
        if moves:
            arms[side] = fist(hand, rod_now, back_now, pole, **(keys195(phase) if not front else UNDER_REST if grip == 'обратный' else {}))
            if UNDER220 and UNDER220_LIMIT and grip == 'обратный' and not one and not front:
                arms[side]['turn_limit'] = UNDER220_LIMIT     # battery's opt-in arm key (see back_pullup)
            if UNDER220 and grip == 'обратный' and not one and not front:
                arms[side].update(under220_keys(phase))
        else:
            free = flat_palm(PALM_ON_THIGH, (1.0, -0.35, 0.1), (-0.4, 0.2, -1.0))
            free['palm'] = norm((-0.35, -1.0, 0.0))
            arms[side] = free
    joints = s.figure({'pelvis': HIPS, 'lean': body.lean, 'head': 0.3, 'legs': seated_legs(), 'arms': arms})
    frame, post = axle_frame(s, pivots)
    # the seat on its post, the post in front of the knees with the thigh pad and the chest pad, floor beams
    s.pad((SEAT_SPAN[0], SEAT_TOP - PAD, 0.0), (SEAT_SPAN[1], SEAT_TOP - PAD, 0.0), 0.18, PAD)
    s.beam((0.03, SEAT_TOP - 0.07, 0.0), (0.03, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    low, high = body.at(CHEST_PAD[0], CHEST_PAD[2]), body.at(CHEST_PAD[1], CHEST_PAD[2])
    s.pad(low, high, 0.12, PAD)
    middle = lerp3(low, high, 0.5)
    s.beam(add(middle, mul(body.front, PAD)), (PAD_COLUMN, middle[1], 0.0), 0.05, mat='frame', obj=frame)
    s.beam((PAD_COLUMN, 0.03, 0.0), (PAD_COLUMN, middle[1] + 0.04, 0.0), 0.07, mat='frame', obj=frame)
    thigh_pads(s, joints, frame, PAD_COLUMN)
    s.beam((post, 0.03, 0.0), (-0.25, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)
    for x in (-0.25, PAD_COLUMN):
        s.beam((x, 0.03, -0.3), (x, 0.03, 0.3), 0.08, depth=0.05, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- row 25 (issue 192): the front pulldown
# Rebuilt after the plate-loaded front / iso-lateral pulldowns (Hammer Strength Iso-Lateral Front Lat Pulldown, Life
# Fitness plate-loaded front pulldown): one lever per arm on an axle ABOVE the sitter's head height, wide outside the
# shoulders; each lever's handle hangs in front of and above the athlete; the plate horn sits on a counter-arm BEHIND
# the axle. Pulling the handles down and back turns the levers' front ends down, so the counter-arms with the plates
# RISE behind (a first-class lever).
# Third build (lead review r5, 2026-12-08: pass 2's wide side see-saw read wrong; the owner: «диски сверху, рычаг
# сверху, ручки спереди сверху, отягощение сзади»): the first-pass layout, the occlusion solved inside it. Each lever
# runs front-to-back over its shoulder line (FRONT_PLANE), its axle high above and a little behind the head
# (FRONT_AXLE_Y), the handle in front of and above the athlete; behind the axle the arm bends UP (a dog-leg,
# FRONT_HORN_ANGLE) to the plate horn, so even at the start the plates are well above the head from the camera and
# they rise from there. The axle runs across on two top beams carried by two uprights in FRONT of the athlete, wide
# outside the shoulders (FRONT_POST_X, FRONT_POST_Z): from three-quarter behind they stand beside / behind the figure,
# the beams and the axle above the head.
FRONT_AXLE_Y = 1.75             # the axle's height (head top ~1.40), on the bisector of the handle's way
FRONT_PLANE = 0.33              # the levers over the shoulder lines, beside the head
FRONT_POST_X = 0.55             # the uprights this far in front of the hips (in front of the start handles)
FRONT_POST_Z = 0.72             # ... and this far to each side
FRONT_HORN = 0.35               # the rear arm's length (axle -> plate horn)
FRONT_HORN_ANGLE = 145.0        # the rear arm's direction at the start (degrees from forward, up positive: back and up)
FRONT_PLATE_OUT = 0.14          # the plate this far outside its lever
FRONT_KNEE = 0.0                # the lever's knee: at the end of the pull straight above the handle, this far above the axle
# (the lever arched like a plate-loaded front pulldown's: up from the handle beside the arm and the head, then back to
# the axle above the head - straight from the handle to the axle it crossed the head / the far arm from behind)
FRONT_KEYS = 0.06               # rack_lift at the start (the arms up and forward), fading to 0
FRONT_POLE = {'прямой': (1.0, 0.3, 0.8), 'обратный': (1.0, 0.25, 0.35)}


def pivot_at_height(start, end, y):
    """The axle (x, y) at height y on the perpendicular bisector of start-end (x-y plane)."""
    mx, my = 0.5 * (start[0] + end[0]), 0.5 * (start[1] + end[1])
    dx, dy = end[0] - start[0], end[1] - start[1]
    # points p on the bisector: (p - m) . (dx, dy) = 0
    return (mx - (y - my) * dy / dx, y)


def front_lever(s, at, hand, rod, sign, turn_now, knee):
    """One lever of the front pulldown: the handle through `hand` along `rod` (across: bent round to the lever; along: a
    U), the lever from the handle to the axle hub at `at` (in the lever's plane), and the counter-arm behind the axle at
    FRONT_HORN_ANGLE turned with the lever by `turn_now` radians, with its horn and plate far out."""
    rod = norm(rod)
    obj = s.fresh()
    plane = at[2]
    up = norm((knee[0] - hand[0], knee[1] - hand[1], 0.0))
    ends = [add(hand, mul(rod, -0.075)), add(hand, mul(rod, 0.075))]
    s.tube(ends[0], ends[1], 0.017, 'knurl', obj=obj)
    if abs(rod[2]) > 0.7:
        outer = max(ends, key=lambda e: sign * e[2])
        bend, prev = 0.09, outer
        for k in range(1, 5):
            a = k * math.pi / 8.0
            p = add(add(outer, mul(up, bend * (1.0 - math.cos(a)))), (0.0, 0.0, (plane - outer[2]) * math.sin(a)))
            s.tube(prev, p, 0.019, 'prop', obj=obj)
            prev = p
        foot = prev
    else:
        far = [(e[0], e[1], plane) for e in ends]
        for e, f in zip(ends, far):
            s.tube(e, f, 0.016, 'prop', obj=obj)
        s.beam(far[0], far[1], 0.045, mat='prop', obj=obj)
        foot = lerp3(far[0], far[1], 0.5)
    s.beam(foot, knee, 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(knee, (0.0, 0.0, -0.045)), add(knee, (0.0, 0.0, 0.045)), 0.045, 'prop', obj=obj)
    s.beam(knee, at, 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(at, (0.0, 0.0, -0.055)), add(at, (0.0, 0.0, 0.055)), 0.05, 'prop', obj=obj)
    angle = math.radians(FRONT_HORN_ANGLE) + turn_now
    away = (math.cos(angle), math.sin(angle), 0.0)
    peg = add(at, mul(away, FRONT_HORN))
    s.beam(at, add(peg, mul(away, 0.04)), 0.06, depth=0.075, mat='prop', obj=obj)
    s.tube(add(peg, (0.0, 0.0, -sign * 0.03)), add(peg, (0.0, 0.0, sign * (FRONT_PLATE_OUT + 0.12))), 0.026, 'steel', obj=obj)
    s.plate(add(peg, (0.0, 0.0, sign * FRONT_PLATE_OUT)), (0.0, 0.0, 1.0), 0.19, 0.045)
    return obj


def front_pulldown(s, t, o):
    """Hammer pull diagonally from the front (25): sitting, the chest on the pad, the thighs under the pad; each handle
    hangs from its lever in front of and above the athlete and comes down and back to the side of the ribs, the elbows
    down and back, the shoulder blades together; every arm from rest each frame (the elbow where the pole has it: no
    per-phase pole turns, the loop is the stills)."""
    phase = rep(t)
    grip = o.get('Хват', 'прямой')
    one = o.get('Количество рук') == 'одна'
    body = Body(HIPS, 5.0)
    z = (0.0, 0.0, 1.0)
    arms, pivots = {}, {}
    for side, sign in SIDES:
        shoulder, start, end = hammer_hand(body, sign, True, grip, one)
        flat = pivot_at_height(start, end, FRONT_AXLE_Y)
        pivot = (flat[0], flat[1], start[2])
        angle = signed_turn(pivot, start, end)
        moves = not one or sign > 0
        a = angle * phase if moves else 0.0
        hand = add(pivot, turn(sub(start, pivot), z, a))
        pole = elbow_pole(body, sign, FRONT_POLE['обратный' if grip == 'обратный' else 'прямой'])
        fore = forearm_of(hand, shoulder, pole)
        if grip == 'обратный':
            # the swivel grip square to the forearm, angled (UNDER_TILT), the palm up beside the ribs
            back = perpendicular(mul(sub(body.spine, body.front), -1.0), fore)
            rod = perpendicular(norm(add(z, mul(body.front, -sign * UNDER_TILT))), fore)
        else:
            # the handle across, the hand turns freely round it: the back of the hand up / toward the head
            rod = perpendicular(z, fore)
            back = perpendicular(sub(body.spine, body.front), fore)
        hub = (pivot[0], pivot[1], sign * FRONT_PLANE)
        bent = (end[0] - pivot[0], FRONT_KNEE, 0.0)
        knee = add(hub, turn(bent, z, a - angle))
        front_lever(s, hub, hand, rod, sign, a, knee)
        pivots[sign] = (pivot[0], pivot[1], sign * FRONT_PLANE)
        if moves:
            arms[side] = fist(hand, rod, back, pole, rack=0.0, rack_lift=round(FRONT_KEYS * (1.0 - phase), 6))
        else:
            free = flat_palm(PALM_ON_THIGH, (1.0, -0.35, 0.1), (-0.4, 0.2, -1.0))
            free['palm'] = norm((-0.35, -1.0, 0.0))
            arms[side] = free
    joints = s.figure({'pelvis': HIPS, 'lean': body.lean, 'head': 0.3, 'legs': seated_legs(), 'arms': arms})
    frame = s.fresh()
    # two uprights in front, wide outside the shoulders; from each a top beam back to the axle line; the axle across
    # through both levers' hubs; skids from the uprights back past the seat, joined in front and behind
    ax, ay = pivots[1.0][0], pivots[1.0][1]
    top = ay + 0.1
    for sign in (1.0, -1.0):
        zp = sign * FRONT_POST_Z
        s.beam((FRONT_POST_X, 0.03, zp), (FRONT_POST_X, top + 0.05, zp), 0.09, depth=0.09, mat='frame', obj=frame)   # upright
        s.beam((FRONT_POST_X + 0.05, top, zp), (ax - 0.08, top, zp), 0.08, depth=0.08, mat='frame', obj=frame)      # top beam
        s.beam((ax, top, zp), (ax, ay, zp), 0.07, depth=0.07, mat='frame', obj=frame)                              # axle bracket
        s.beam((FRONT_POST_X + 0.3, 0.03, zp), (FRONT_POST_X, 0.6, zp), 0.05, mat='frame', obj=frame)             # front brace
        s.beam((FRONT_POST_X + 0.35, 0.03, zp), (SEAT_SPAN[0] - 0.25, 0.03, zp), 0.1, depth=0.05, mat='frame', obj=frame)  # skid
    s.tube((ax, ay, -FRONT_POST_Z - 0.04), (ax, ay, FRONT_POST_Z + 0.04), 0.03, 'steel', obj=frame)                # axle
    s.beam((FRONT_POST_X, top + 0.05, -FRONT_POST_Z), (FRONT_POST_X, top + 0.05, FRONT_POST_Z), 0.08, depth=0.08, mat='frame', obj=frame)
    for x in (FRONT_POST_X + 0.35, SEAT_SPAN[0] - 0.25):
        s.beam((x, 0.03, -FRONT_POST_Z), (x, 0.03, FRONT_POST_Z), 0.08, depth=0.05, mat='frame', obj=frame)
    s.pad((SEAT_SPAN[0], SEAT_TOP - PAD, 0.0), (SEAT_SPAN[1], SEAT_TOP - PAD, 0.0), 0.18, PAD)
    s.beam((0.03, SEAT_TOP - 0.07, 0.0), (0.03, 0.03, 0.0), 0.07, mat='frame', obj=frame)
    low, high = body.at(CHEST_PAD[0], CHEST_PAD[2]), body.at(CHEST_PAD[1], CHEST_PAD[2])
    s.pad(low, high, 0.12, PAD)
    middle = lerp3(low, high, 0.5)
    s.beam(add(middle, mul(body.front, PAD)), (PAD_COLUMN, middle[1], 0.0), 0.05, mat='frame', obj=frame)
    s.beam((PAD_COLUMN, 0.03, 0.0), (PAD_COLUMN, middle[1] + 0.04, 0.0), 0.07, mat='frame', obj=frame)
    thigh_pads(s, joints, frame, PAD_COLUMN)
    s.beam((PAD_COLUMN, 0.03, 0.0), (0.03, 0.03, 0.0), 0.08, depth=0.05, mat='frame', obj=frame)


# ---------------------------------------------------------------------------------------------- views
BEHIND = (-42.0, 12.0)          # three-quarter from behind: the back, the bar and the cable
FRONT = (50.0, 12.0)            # three-quarter from the front
# 23 in the real-size crossover (tail of issue 188): the top beam and the high pulleys may run out of the frame (fit_top,
# metres), the cables still leave toward the top, the stacks stay in
# second pass (review r2, 23 f09-f11: the far hand hid behind the trunk, the cable read as going into the left
# trapezius): no real intersection (the cable passes 0.34 m from the left shoulder joint). Kept: the far hand is ~0.20
# in front of the shoulder, so from three-quarter behind the trunk hides it up to yaw ~-70; far points beside the
# shoulders (ahead 0.02-0.08) showed it at -48..-55 but swung the elbows back at the end of the pull (solved turn
# angles 41-86 deg against <= 23 now, w-192-P2/p2/sk) = a second movement, so the accepted far point stays.
KNEEL_VIEW = (-42.0, 12.0, 1.6)
# 25, third build (review r5): three-quarter from behind for all four stems: the handles in front and above, the
# arched levers beside the head, the plates behind and above it; machine over the back / head 0 % in every frame
# (w-192-P2/occ.py), the figure ~52 % of the frame height
FRONT_TWO_VIEW = (-45.0, 12.0)
FRONT_ONE_VIEW = (-45.0, 12.0)


# issue 195 (23-0): with the elbows now down beside the ribs (not behind the back) the near hand ends in front of the left
# shoulder and from -42 its cable seemed to end in the deltoid: the overhand variation is seen more from behind
KNEEL195_VIEW = (-42.0, 12.0, 1.6)         # rework: back to KNEEL_VIEW (-60 read the far arm worse, the figure smaller)


def kneel_view(o):
    return KNEEL_VIEW if o.get('Хват') == 'параллельный' else KNEEL195_VIEW


def front_view(o):
    return FRONT_ONE_VIEW if o.get('Количество рук') == 'одна' else FRONT_TWO_VIEW


# Review rC pass 3, 24-1-0: from BEHIND the far fist and its handle stuck out 8-10 px (480 draft) past the neck at f06.
# Cause: passing the neck, the fist and the handle's ends span ~26 px, the neck ~20, so some shows at every lever share
# from .47 to .88 (3-10 px); a timing that skips that stretch jumps (probes, w-220-C). 6° more from behind they pass
# behind the head and the neck: f05 0, f06 3 px left of the neck + 5 px of handle under the chin, f07 3 px of handle
# under the chin, f08 0 (-38: f06 6 px left; -34: 6 px under the chin). The pose is the same.
UNDER220_VIEW = (-36.0, 12.0)


def hammer_view(o):
    two_under = UNDER220 and o.get('Хват') == 'обратный' and o.get('Количество рук') != 'одна'
    return UNDER220_VIEW if two_under else BEHIND


CLIPS = {
    21: (pulldown, {}, BEHIND),
    22: (pulldown, {'behind': True}, BEHIND),
    23: (kneeling_pulldown, {}, kneel_view),
    24: (hammer_pull, {}, hammer_view),
    25: (front_pulldown, {}, front_view),
}
