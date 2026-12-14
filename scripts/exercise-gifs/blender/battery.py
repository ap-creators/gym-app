"""Put the athlete into the poses of the exercise generator and render them.
blender -b --disable-autoexec athlete.blend --python battery.py -- <poses.json> <out dir> [numbers 1-20 or 1,5,9] [phases 0,1,2] [res=720x540] [view=az,el,scale,x,y,z]

Spaces. The generator: x forward, y up, z to the figure's right. Blender: +x is the figure's left, -y forward, +z up."""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
poses_path, out_dir = args[0], args[1]
options = dict(a.split('=') for a in args[2:] if '=' in a)
plain = [a for a in args[2:] if '=' not in a]
S = 1.035                                    # the model's legs are this much longer than the generator's
rig = bpy.data.objects['Athlete Rig']
body = bpy.data.objects['Athlete Body']
scene = bpy.context.scene
PB, BONES = rig.pose.bones, rig.data.bones
X, Y, Z = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))
SIDES = (('r', 'R', -1.0), ('l', 'L', 1.0))
PARTS = ('Athlete Body', 'Shorts', 'Shorts_Hems', 'Shorts_Outseams', 'Waistband')


# While the bones are being turned only the skeleton is worked out: the meshes are left out of the viewport (they are still
# rendered), or every turn of a bone would deform a quarter of a million vertices.
for ob in bpy.data.objects:
    if ob.type == 'MESH':
        ob.hide_viewport = True


def B(v):
    return Vector((-v[2], -v[0], v[1]))


def P(v):
    return B(v) * S


def update():
    bpy.context.view_layer.update()


def head(name):
    return PB[name].head.copy()


def tail(name):
    return PB[name].tail.copy()


def turn(name, axis, degrees, pivot=None):
    if abs(degrees) < 1e-6 or axis.length < 1e-9:
        return
    update()
    pb = PB[name]
    m = pb.matrix.copy()
    at = (m.translation if pivot is None else pivot).copy()
    pb.matrix = Matrix.Translation(at) @ Matrix.Rotation(math.radians(degrees), 4, axis.normalized()) @ Matrix.Translation(-at) @ m
    update()


def swing(a, b):
    """Axis and angle (degrees) of the shortest turn from direction a to direction b."""
    a, b = a.normalized(), b.normalized()
    axis = a.cross(b)
    if axis.length < 1e-7:
        return X, 0.0
    return axis.normalized(), math.degrees(math.atan2(axis.length, a.dot(b)))


def aim(name, pivot, now, want, limit=None, share=1.0):
    axis, angle = swing(now, want)
    if limit is not None:
        angle = min(angle, limit)
    turn(name, axis, angle * share, pivot)


def signed(a, b, axis):
    a, b = a - axis * a.dot(axis), b - axis * b.dot(axis)
    if a.length < 1e-5 or b.length < 1e-5:
        return 0.0
    return math.degrees(math.atan2(a.cross(b).dot(axis), a.dot(b)))


def reset():
    for pb in PB:
        pb.matrix_basis = Matrix.Identity(4)
    update()


# ---------------------------------------------------------------------------------------------- trunk and head
REST_HIPS = (Vector(BONES['upperleg01.L'].head_local) + Vector(BONES['upperleg01.R'].head_local)) * 0.5


def trunk(pelvis, lean, head_share, bend=None, roll=0.0):
    """The hips at `pelvis`; the trunk leans forward by `lean` degrees, most of it at the hips and a little along the spine.
    `bend`: how much of it is along the spine, where the pose says (a body that lies on its upper back with the hips up
    has its back rounded onto the floor, not arched off it)."""
    along = max(-8.0, min(12.0, 0.2 * lean)) if bend is None else bend
    pitch = lean - along
    PB['root'].matrix = Matrix.Translation(pelvis) @ Matrix.Rotation(math.radians(pitch), 4, X) @ Matrix.Translation(-REST_HIPS) @ BONES['root'].matrix_local
    if roll:
        # pose key 'roll': the whole body turned about its own long axis through the hips, the right side up (a side plank)
        PB['root'].matrix = Matrix.Translation(pelvis) @ Matrix.Rotation(math.radians(pitch), 4, X) @ Matrix.Rotation(math.radians(-roll), 4, Z) @ Matrix.Translation(-REST_HIPS) @ BONES['root'].matrix_local
    update()
    for name, share in (('spine05', 0.25), ('spine04', 0.2), ('spine03', 0.25), ('spine02', 0.2), ('spine01', 0.1)):
        turn(name, X, along * share)
    nod = max(-60.0, min(45.0, lean * head_share - lean))
    for name, share in (('neck01', 0.2), ('neck02', 0.2), ('neck03', 0.2), ('head', 0.4)):
        turn(name, X, nod * share)


# ---------------------------------------------------------------------------------------------- limbs
def two_bone(first, twist, second, end, target, pole):
    """The end of a limb goes to `target`, its middle joint toward `pole`. `first` swings the short way, `twist` (the second
    bone of the same segment) takes the turn about the segment's own line, `second` bends."""
    a, b, c = head(first), head(second), head(end)
    upper, lower = (b - a).length, (c - b).length
    reach = target - a
    distance = max(abs(upper - lower) + 0.004, min(reach.length, upper + lower - 0.003))
    direction = reach.normalized()
    close = (upper * upper - lower * lower + distance * distance) / (2 * distance)
    high = math.sqrt(max(0.0, upper * upper - close * close))
    side = pole - direction * pole.dot(direction)
    side = side.normalized() if side.length > 1e-6 else Vector((0.0, -1.0, 0.0))
    middle, goal = a + direction * close + side * high, a + direction * distance
    aim(first, a, b - a, middle - a)
    axis = (middle - a).normalized()
    roll = signed(head(end) - head(second), goal - middle, axis)
    turn(twist, axis, roll, head(twist))
    aim(second, head(second), head(end) - head(second), goal - head(second))


def frame(forward, up):
    up = up.normalized()
    forward = (forward - up * forward.dot(up)).normalized()
    side = up.cross(forward)
    return Matrix((forward, side, up)).transposed()               # columns: forward, side, up


FOOT = {}
for _, tag, sign in SIDES:
    ankle0, ball0 = Vector(BONES['foot.' + tag].head_local), Vector(BONES['toe3-1.' + tag].head_local)
    forward0 = Vector((ball0.x - ankle0.x, ball0.y - ankle0.y, 0.0))
    FOOT[tag] = {'frame': frame(forward0, Z), 'back': ankle0 - ball0, 'rise': ball0.z}


def leg(tag, rig_leg, rig_joints):
    toe, sole = B(rig_joints['toe']), B(rig_joints['sole'])
    ground = B(rig_leg['ground']) if rig_leg.get('ground') else None
    if ground is not None and toe.normalized().dot(ground.normalized()) > -0.03:
        ground = None
    info = FOOT[tag]
    q = frame(toe, sole) @ info['frame'].transposed()                # the turn of the foot from where it rests
    front = frame(toe, ground) @ info['frame'].transposed() if ground is not None else q
    # the joint of the toes stands over the ball of the foot of the generator, at the model's own height above the sole
    rig_ankle = Vector(rig_joints['ankle'])
    ball = P(rig_ankle) + toe.normalized() * (0.118 * S) - sole.normalized() * (0.08 * S)
    over = (ground if ground is not None else sole).normalized()
    toe_joint = ball + over * info['rise']
    ankle = toe_joint + q @ info['back']
    hip, knee = P(rig_joints['hip']), P(rig_joints['knee'])
    pole = knee - (hip + P(rig_ankle)) * 0.5
    if pole.length < 0.04:
        pole = toe
    two_bone('upperleg01.' + tag, 'upperleg02.' + tag, 'lowerleg01.' + tag, 'foot.' + tag, ankle, pole)
    update()
    PB['foot.' + tag].matrix = Matrix.Translation(head('foot.' + tag)) @ (q @ BONES['foot.' + tag].matrix_local.to_3x3()).to_4x4()
    update()
    name = 'toe3-1.' + tag
    PB[name].matrix = Matrix.Translation(head(name)) @ (front @ BONES[name].matrix_local.to_3x3()).to_4x4()
    update()


PALM_SIGN = {}
reset()
for _, tag, sign in SIDES:
    fingers_dir = (head('finger3-1.' + tag) - head('wrist.' + tag)).normalized()
    across = (head('finger5-1.' + tag) - head('finger2-1.' + tag)).normalized()
    drift = tail('finger3-3.' + tag) - head('finger3-1.' + tag)
    drift = drift - fingers_dir * drift.dot(fingers_dir)
    PALM_SIGN[tag] = 1.0 if fingers_dir.cross(across).dot(drift) >= 0 else -1.0


def hand_frame(tag):
    fingers_dir = (head('finger3-1.' + tag) - head('wrist.' + tag)).normalized()
    across = (head('finger5-1.' + tag) - head('finger2-1.' + tag)).normalized()
    return fingers_dir.cross(across).normalized() * PALM_SIGN[tag], fingers_dir, across


def arm_to(tag, wrist, pole):
    """The wrist goes to a point. The collarbone and the shoulder blade take their part of the swing first."""
    for _ in range(2):
        a, b, c = head('upperarm01.' + tag), head('lowerarm01.' + tag), head('wrist.' + tag)
        upper, lower = (b - a).length, (c - b).length
        reach = wrist - a
        distance = max(abs(upper - lower) + 0.004, min(reach.length, upper + lower - 0.003))
        direction = reach.normalized()
        close = (upper * upper - lower * lower + distance * distance) / (2 * distance)
        high = math.sqrt(max(0.0, upper * upper - close * close))
        side = pole - direction * pole.dot(direction)
        side = side.normalized() if side.length > 1e-6 else Vector((0.0, 0.0, -1.0))
        middle = a + direction * close + side * high
        if _ == 0:
            axis, angle = swing(b - a, middle - a)
            turn('clavicle.' + tag, axis, angle * 0.12)
            turn('shoulder01.' + tag, axis, angle * 0.30)
    for way in VIA.get(tag, ()):                                  # opt-in, see VIA
        a = head('upperarm01.' + tag)
        aim('upperarm01.' + tag, a, head('lowerarm01.' + tag) - a, way)
    two_bone('upperarm01.' + tag, 'upperarm02.' + tag, 'lowerarm01.' + tag, 'wrist.' + tag, wrist, pole)


# The forearm turns the palm about its own line, and only so far: from the middle position (the thumb up when the elbow is
# bent in front of the body) about a quarter of a turn each way. The middle position is fixed to the hinge of the elbow.
HINGE, PALM_OF_FOREARM = {}, {}
for _, tag, sign in SIDES:
    up0 = Vector(BONES['lowerarm01.' + tag].head_local) - Vector(BONES['upperarm01.' + tag].head_local)
    fore0 = Vector(BONES['wrist.' + tag].head_local) - Vector(BONES['lowerarm01.' + tag].head_local)
    HINGE[tag] = BONES['lowerarm01.' + tag].matrix_local.to_3x3().inverted() @ up0.cross(fore0).normalized()
    PALM_OF_FOREARM[tag] = BONES['lowerarm02.' + tag].matrix_local.to_3x3().inverted() @ hand_frame(tag)[0]
PRONATION = 95.0
# Opt-in arm key 'turn_limit' (issue 195, package A): this arm's hand may turn this far from the middle position instead of
# PRONATION. The forearm itself turns ~80-90 each way (AAOS norms: pronation 80, supination 80-90); a hand closed round a
# round bar also sits a little diagonal on it and the wrist gives a few degrees, which the solver has no other way to take.
# Set per arm by arm() from the pose; absent key = PRONATION, as before.
TURN_LIMIT = {}
# Opt-in arm key 'via' (ported from the arms sheet T1, overhead extensions; here issue 220 row 21): directions the upper
# arm is swung through, in order, before the short way to its elbow. The short way from rest puts the whole turn of the
# upper arm about its own line on upperarm02 (a wrung band: at the lat pulldown 60-140 deg that changed over the rep);
# swung through a chosen direction the turn is taken by upperarm01 at the shoulder instead. The joints, the elbow, the
# wrist and the hand stay where they were. Set per arm by arm(); absent key = the short way, as before.
VIA = {}
# Opt-in arm key 'tri_lean' (0..1, per arm and per phase; issue 220 row 21, pass 2: «трицепс во 2 и 3 фазе должен быть такой
# же как и в 1»). The skin behind the armpit is weighted about half to the upper arm and half to the trunk. With the arm
# overhead (the top of the pulldown) that does no harm, but with the upper arm out to the side and turned back (the middle
# of the pull) the plain blend puts that skin halfway between where the trunk and where the arm would carry it: it hangs
# under the root of the upper arm as a bag (the arm 1.3-1.6x as wide there in the picture as at the top). The front of the
# bent elbow also folds in (a crease). A shape key 'Triceps lean <tag>' (made the first time that arm asks) corrects both
# in every frame: the shared skin behind the armpit goes TRI_LEAN_CARRY * tri_lean of the way from where the blend puts it
# to where the upper arm alone would carry it (the change found in the posed frame and carried back to rest through the
# vertex's own blend, as girdle's 'lean' does), and the front of the elbow goes TRI_LEAN_ELBOW * tri_lean (m) out. The
# change is smoothed over the skin (TRI_LEAN_EVEN passes) so that no edge shows. The joints and the bones do not move.
# Without the key nothing is made; made and not asked in a frame, its value is 0 and the body is its rest shape.
TRI_LEAN_CARRY = float(options.get('tricarry', 1.0))
TRI_LEAN_ELBOW = float(options.get('trielbow', 0.02))
TRI_LEAN_EVEN = int(options.get('trieven', 12))
# where (rest): the arm's share of the weight a / (a + rest of the body) in, full, full, out; along the upper arm (0 the
# shoulder joint, 1 the elbow) in, full, full, out; round it (deg; 0 back, 90 toward the body, 180 front) centre, half width
TRI_LEAN_SHARE = (0.05, 0.25, 0.75, 0.95)
TRI_LEAN_T = (-0.3, -0.1, 0.4, 0.6)
TRI_LEAN_ROUND = (60.0, 110.0)
TRI_LEAN_ELBOW_T = (0.7, 0.85, 0.98, 1.08)
TRI_LEAN_ELBOW_ROUND = (180.0, 70.0)
# Pass 3, opt-in arm key 'tri_slim' (0..1, per arm and per phase; the same key 'Triceps lean <tag>' carries it). With the
# upper arm out to the side and the elbow bent past 90 deg (the middle of the pull, camera behind) the back of the upper
# arm is the LOWER edge of the arm in the picture, and the model's own triceps there (the same skin and the same reach
# from the bone as at the top of the pull, where it is the arm's side edge; no blend, twist or joint correction adds to
# it) hangs below the line from the armpit to the elbow as a belly just before the elbow. That skin goes TRI_SLIM *
# tri_slim (m) in toward the bone line, along the upper arm by TRI_SLIM_ALONG (rest t: share of TRI_SLIM; the skin found
# beyond that line in the camera at f4-f8 of all 18, mapped back to the rest arm: two humps, the far one before the
# elbow point, which stays); round it centre, half width (deg, as above); only skin of the arm itself (upper + lower arm
# weight, TRI_SLIM_LIMB in, full) within TRI_SLIM_R of the bone.
TRI_SLIM = float(options.get('trislim', 0.025))
TRI_SLIM_ALONG = ((0.30, 0.0), (0.40, 0.3), (0.50, 0.4), (0.60, 0.35), (0.68, 0.3), (0.76, 0.6), (0.85, 0.95),
                  (0.90, 1.0), (0.98, 0.95), (1.01, 0.8), (1.035, 0.45), (1.06, 0.12), (1.08, 0.0))
TRI_SLIM_ROUND = (20.0, 105.0)
TRI_SLIM_LIMB = (0.5, 0.9)
TRI_SLIM_R = 0.09
# Pass 5, opt-in arm key 'tri_vol' (0..1, per arm and per phase; the same key 'Triceps lean <tag>' carries it). Review 3:
# at f5-f7 the bag is the triceps' VOLUME (a light rounded mass in the lower half of the upper arm, under its lengthwise
# groove, from mid-arm into the elbow corner), not its edge. In rest the back of the upper arm (the triceps) reaches
# 8-9.7 cm from the bone line at mid-length, the front 5.5-6.6 cm. That skin goes in toward the bone line by
# TRI_SLIM_VOL * tri_vol of its reach beyond the floor TRI_SLIM_VOL_F (m: about the arm's own front reach at mid-length,
# lower toward the elbow so that the elbow corner tightens too), so the most protruding part moves most and the bulge
# flattens across its whole width, not only at the edge; skin already near the floor stays. Along the upper arm by
# TRI_SLIM_VOL_T / _W (rest t: share; 0 at the armpit root, which keeps its rounding, and at the elbow point, which
# stays); round it TRI_SLIM_VOL_ROUND (centre, half width, deg as above); arm skin only (TRI_SLIM_LIMB), out to
# TRI_SLIM_VOL_R (m: in, out) from the bone line. (w-220-B pass 5, shape 'e100'.)
TRI_SLIM_VOL = float(options.get('trivol', 1.0))
TRI_SLIM_VOL_T = (0.25, 0.38, 0.48, 0.56, 0.72, 0.82, 0.92, 1.0, 1.06)
TRI_SLIM_VOL_W = (0.0, 0.45, 0.9, 1.0, 1.0, 1.0, 0.9, 0.5, 0.0)
TRI_SLIM_VOL_F = (0.055, 0.053, 0.052, 0.050, 0.045, 0.038, 0.030, 0.025, 0.024)
TRI_SLIM_VOL_ROUND = (25.0, 135.0)
TRI_SLIM_VOL_R = (0.11, 0.14)
# Pass 6, opt-in arm key 'tri_end' (0..1, per arm and per phase; the same key 'Triceps lean <tag>' carries it). Review 4:
# at f7-f8 the arm still ends in a round, heavy elbow end. That end is the skin on the body side of the elbow (rest t
# 1.00-1.08, round it +20..+100 deg, 3-5 cm from the bone line), past where 'tri_vol' fades out; the elbow point itself
# is the back of the elbow (t 1.05-1.12, +5..+40 deg, 2.1-3.4 cm). That skin goes in toward the bone line by
# TRI_SLIM_END * tri_end * a share of its reach beyond the floor TRI_SLIM_END_F (m); the share (TRI_SLIM_END_T / _W,
# rest t) rises where 'tri_vol' fades. TRI_SLIM_END is 2 because the smoothing over the skin (TRI_LEAN_EVEN) takes
# back about half: the outline before the elbow point comes up 1-2 px (480 draft) at f7-f8. Round it
# TRI_SLIM_END_ROUND (centre, half width, deg as above), arm skin only (TRI_SLIM_LIMB), out to TRI_SLIM_END_R (m: in,
# out; the front of the forearm stays). The elbow point's skin lies near the floor and off the centre: it moves 0.5 px
# at most. (w-220-B pass 6, shape 'c20'.)
TRI_SLIM_END = float(options.get('triend', 2.0))
TRI_SLIM_END_T = (0.88, 0.92, 0.96, 1.00, 1.03, 1.06, 1.09, 1.12)
TRI_SLIM_END_W = (0.0, 0.1, 0.3, 0.5, 0.75, 0.9, 0.6, 0.0)
TRI_SLIM_END_F = (0.024, 0.024, 0.024, 0.024, 0.024, 0.026, 0.028, 0.030)
TRI_SLIM_END_ROUND = (70.0, 65.0)
TRI_SLIM_END_R = (0.06, 0.07)
# Pass 6b, two more opt-in arm keys (0..1, per arm and per phase; the same key 'Triceps lean <tag>' carries them).
# 'tri_end_w' is 'tri_end' with the round TRI_SLIM_ENDW_ROUND, which reaches round to the back of the elbow: on a stem
# whose elbow end at f7-f8 is the back / outer skin (-55..+40 deg) the body-side round alone moves it 0.3-1 px.
# 'tri_pre' takes in the back of the upper arm just before the elbow (rest t .85-.97, TRI_SLIM_PRE_T / _W), the
# bright mass before the elbow end, by TRI_SLIM_PRE * tri_pre * a share of its reach beyond TRI_SLIM_PRE_F (m), round
# TRI_SLIM_PRE_ROUND; it is 0 from t 1.03 on, so the elbow point stays. Where an arm asks for either key, the pulls of
# 'tri_end', 'tri_end_w' and 'tri_pre' are summed and the sum is held at the skin's reach beyond the lower of the two
# floors (no skin nearer the bone line than the floor before the smoothing). (w-220-B pass 6b.)
TRI_SLIM_ENDW = float(options.get('triendw', 2.0))
TRI_SLIM_ENDW_ROUND = (40.0, 95.0)
TRI_SLIM_PRE = float(options.get('tripre', 3.0))
TRI_SLIM_PRE_T = (0.80, 0.85, 0.90, 0.95, 1.00, 1.03, 1.06, 1.12)
TRI_SLIM_PRE_W = (0.0, 0.5, 1.0, 0.8, 0.2, 0.0, 0.0, 0.0)
TRI_SLIM_PRE_F = (0.035, 0.034, 0.032, 0.028, 0.026, 0.026, 0.026, 0.026)
TRI_SLIM_PRE_ROUND = (40.0, 95.0)
# Issue 228, opt-in arm key 'tri_fold' (0..1, per arm and per phase; the same key 'Triceps lean <tag>' carries it).
# «рука в районе трицепса ... должна быть одного размера на протяжении всего движения». The plain blend folds the
# front of the upper arm in before the elbow as the elbow bends (measured in the posed mesh, w-228-B sect228.py: only
# the skin round it 120-240 deg, rest t .6-1; the girth at t .8 about 0 % up to a bend of 75 deg, then -1 % per 10 deg,
# -4..-7 % at 115-118 deg). 'tri_lean' filled it with its elbow move (TRI_LEAN_ELBOW) only while 'tri_lean' was asked
# (f2-f9), so the elbow end grew and then fell back. 'tri_fold' fills it by the bend itself: that skin goes TRI_FOLD *
# tri_fold * ramp(bend) (m) out from the bone line, ramp 0 at TRI_FOLD_BEND[0] deg up to 1 at TRI_FOLD_BEND[1] (straight
# in between, then held), along the upper arm by TRI_FOLD_T (rest t: in, full, full, out), round it TRI_FOLD_ROUND
# (centre, half width, deg as above). Where an arm asks for 'tri_fold', 'tri_lean' makes no elbow move of its own.
TRI_FOLD = float(options.get('trifold', 0.008))
TRI_FOLD_T = (0.45, 0.75, 0.92, 1.04)
TRI_FOLD_ROUND = (180.0, 80.0)
TRI_FOLD_BEND = (75.0, 117.0)
TRI_ZONE = {}                        # tag: the zone's verts, their bones and weights, the carry mask, the elbow move


def tri_zone(tag):
    rest = np.empty(len(body.data.vertices) * 3)
    body.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', rest)
    rest = rest.reshape(-1, 3)
    names = {g.index: g.name for g in body.vertex_groups}
    bones = set(b.name for b in rig.data.bones if b.use_deform)
    arm = ('upperarm01.' + tag, 'upperarm02.' + tag)
    limb_bones = arm + ('lowerarm01.' + tag, 'lowerarm02.' + tag)
    s, e = np.array(BONES['upperarm01.' + tag].head_local), np.array(BONES['lowerarm01.' + tag].head_local)
    length = float(np.linalg.norm(e - s))
    axis = (e - s) / length
    t = (rest - s) @ axis / length
    rad = rest - s - np.outer(t * length, axis)
    r = np.linalg.norm(rad, axis=1) + 1e-9
    back = np.array([0.0, 1.0, 0.0]) - axis * axis[1]
    back /= np.linalg.norm(back)
    middle = np.cross(axis, back)
    if middle[0] * s[0] > 0.0:                                         # toward the body's middle (x = 0)
        middle = -middle
    angle = np.degrees(np.arctan2(rad @ middle, rad @ back))

    def step(x, a, b):
        x = np.clip((x - a) / (b - a), 0.0, 1.0)
        return x * x * (3.0 - 2.0 * x)

    def bell(x, a):
        return step(x, a[0], a[1]) * (1.0 - step(x, a[2], a[3]))

    def round_(c, w):
        off = np.abs((angle - c + 180.0) % 360.0 - 180.0)
        return step(w - off, 0.0, w * 0.6)
    near = np.flatnonzero((t > TRI_LEAN_T[0] - 0.3) & (t < 1.25) & (r < 0.2))
    share = np.zeros(len(rest))
    limb = np.zeros(len(rest))
    weights = {}
    for i in near.tolist():
        a = o = lw = 0.0
        own = []
        for g in body.data.vertices[i].groups:
            n = names[g.group]
            if n in bones and g.weight > 0.0:
                own.append((n, g.weight))
                if n in arm:
                    a += g.weight
                else:
                    o += g.weight
                if n in limb_bones:
                    lw += g.weight
        weights[i] = own
        share[i] = a / (a + o) if a + o > 0.0 else 0.0
        limb[i] = lw / (a + o) if a + o > 0.0 else 0.0
    carry = bell(share, TRI_LEAN_SHARE) * bell(t, TRI_LEAN_T) * round_(*TRI_LEAN_ROUND)
    zone = np.flatnonzero(carry > 0.001)
    used = sorted(set(n for i in zone.tolist() for n, w in weights[i]))
    col = {n: k for k, n in enumerate(used)}
    W = np.zeros((len(zone), len(used)))
    for row, i in enumerate(zone.tolist()):
        for n, w in weights[i]:
            W[row, col[n]] += w
    W /= W.sum(axis=1, keepdims=True)
    A = np.zeros((len(zone), len(arm)))
    for k, n in enumerate(arm):
        if n in col:
            A[:, k] = W[:, col[n]]
    A /= np.maximum(A.sum(axis=1, keepdims=True), 1e-9)
    elbow = TRI_LEAN_ELBOW * bell(t, TRI_LEAN_ELBOW_T) * round_(*TRI_LEAN_ELBOW_ROUND)
    elbow = (elbow / r)[:, None] * rad
    fold = TRI_FOLD * bell(t, TRI_FOLD_T) * round_(*TRI_FOLD_ROUND)
    fold = (fold / r)[:, None] * rad
    along = np.interp(t, [a for a, _ in TRI_SLIM_ALONG], [b for _, b in TRI_SLIM_ALONG])
    slim = TRI_SLIM * along * round_(*TRI_SLIM_ROUND) * step(limb, *TRI_SLIM_LIMB) * (r < TRI_SLIM_R)
    slim = -(slim / r)[:, None] * rad
    vol = np.maximum(r - np.interp(t, TRI_SLIM_VOL_T, TRI_SLIM_VOL_F), 0.0) * np.interp(t, TRI_SLIM_VOL_T, TRI_SLIM_VOL_W)
    vol = TRI_SLIM_VOL * vol * round_(*TRI_SLIM_VOL_ROUND) * step(limb, *TRI_SLIM_LIMB) * (1.0 - step(r, *TRI_SLIM_VOL_R))
    vol = -(vol / r)[:, None] * rad
    end = np.maximum(r - np.interp(t, TRI_SLIM_END_T, TRI_SLIM_END_F), 0.0) * np.interp(t, TRI_SLIM_END_T, TRI_SLIM_END_W)
    end = TRI_SLIM_END * end * round_(*TRI_SLIM_END_ROUND) * step(limb, *TRI_SLIM_LIMB) * (1.0 - step(r, *TRI_SLIM_END_R))
    end = -(end / r)[:, None] * rad
    endw = np.maximum(r - np.interp(t, TRI_SLIM_END_T, TRI_SLIM_END_F), 0.0) * np.interp(t, TRI_SLIM_END_T, TRI_SLIM_END_W)
    endw = TRI_SLIM_ENDW * endw * round_(*TRI_SLIM_ENDW_ROUND) * step(limb, *TRI_SLIM_LIMB) * (1.0 - step(r, *TRI_SLIM_END_R))
    pre = np.maximum(r - np.interp(t, TRI_SLIM_PRE_T, TRI_SLIM_PRE_F), 0.0) * np.interp(t, TRI_SLIM_PRE_T, TRI_SLIM_PRE_W)
    pre = TRI_SLIM_PRE * pre * round_(*TRI_SLIM_PRE_ROUND) * step(limb, *TRI_SLIM_LIMB) * (1.0 - step(r, *TRI_SLIM_END_R))
    deep = np.minimum(np.interp(t, TRI_SLIM_END_T, TRI_SLIM_END_F), np.interp(t, TRI_SLIM_PRE_T, TRI_SLIM_PRE_F))
    deep = np.maximum(r - deep, 0.0)                                   # how far in the summed pull may go (m)
    inward = -rad / r[:, None]
    # the skin round the upper arm, its edges: where the change is smoothed
    local = np.zeros(len(rest), dtype=bool)
    local[near] = True
    edges = np.empty(len(body.data.edges) * 2, dtype=np.int64)
    body.data.edges.foreach_get('vertices', edges)
    edges = edges.reshape(-1, 2)
    edges = edges[local[edges[:, 0]] & local[edges[:, 1]]]
    TRI_ZONE[tag] = (rest, zone, used, W, A, carry[zone], elbow, edges, slim, vol, end, endw, pre, deep, inward, fold)


def tri_even(move, edges):
    count = np.bincount(edges.ravel(), minlength=len(move)).astype(float)
    some = count > 0.0
    for _ in range(TRI_LEAN_EVEN):
        total = np.zeros_like(move)
        np.add.at(total, edges[:, 0], move[edges[:, 1]])
        np.add.at(total, edges[:, 1], move[edges[:, 0]])
        move[some] = 0.5 * move[some] + 0.5 * total[some] / count[some][:, None]
    return move


def tri_lean(pose):
    arms = pose.get('arms') or {}
    for side, tag, sign in SIDES:
        asked = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_lean') or 0.0)))
        thin = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_slim') or 0.0)))
        bulk = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_vol') or 0.0)))
        tip = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_end') or 0.0)))
        wide = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_end_w') or 0.0)))
        before = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_pre') or 0.0)))
        fill = max(0.0, min(1.0, float(arms.get(side, {}).get('tri_fold') or 0.0)))
        name = 'Triceps lean ' + tag
        keys = body.data.shape_keys
        key = keys.key_blocks.get(name) if keys else None
        if key is None:
            if not (asked or thin or bulk or tip or wide or before or fill):
                continue
            if keys is None:
                body.shape_key_add(name='Basis', from_mix=False)
            key = body.shape_key_add(name=name, from_mix=False)
        if tag not in TRI_ZONE:
            tri_zone(tag)
        rest, zone, used, W, A, carry, elbow, edges, slim, vol, end, endw, pre, deep, inward, fold = TRI_ZONE[tag]
        move = np.zeros_like(rest)
        if asked:
            mats = [np.array(PB[n].matrix @ PB[n].bone.matrix_local.inverted()) for n in used]
            R = np.stack([m[:3, :3] for m in mats])                 # bones, 3, 3
            T = np.stack([m[:3, 3] for m in mats])
            p = rest[zone]
            each = np.einsum('bij,nj->nbi', R, p) + T[None, :, :]  # verts, bones, 3: each bone's carry
            blend = np.einsum('nb,nbi->ni', W, each)
            arm = np.zeros_like(blend)
            for k, n in enumerate(('upperarm01.' + tag, 'upperarm02.' + tag)):
                if n in used:
                    arm += A[:, k:k + 1] * each[:, used.index(n), :]
            want = (TRI_LEAN_CARRY * asked * carry)[:, None] * (arm - blend)
            turn = np.einsum('nb,bij->nij', W, R)                 # the blend's own turn of each vert
            sound = np.abs(np.linalg.det(turn)) > 0.05             # (bones turned far apart: carried as it is)
            back_ = want.copy()
            back_[sound] = np.linalg.solve(turn[sound], want[sound][:, :, None])[:, :, 0]
            size, cap = np.linalg.norm(back_, axis=1), 2.0 * np.linalg.norm(want, axis=1)
            back_ *= np.minimum(1.0, cap / np.maximum(size, 1e-9))[:, None]   # never more than twice the posed change
            move[zone] = back_
            if not fill:
                move += asked * elbow
        if fill:
            bend = math.degrees((head('lowerarm01.' + tag) - head('upperarm01.' + tag)).angle(
                head('wrist.' + tag) - head('lowerarm01.' + tag)))
            ramp = max(0.0, min(1.0, (bend - TRI_FOLD_BEND[0]) / (TRI_FOLD_BEND[1] - TRI_FOLD_BEND[0])))
            move += fill * ramp * fold
        if thin:
            move += thin * slim
        if bulk:
            move += bulk * vol
        if wide or before:
            pull = tip * np.linalg.norm(end, axis=1) + wide * endw + before * pre
            move += np.minimum(pull, deep)[:, None] * inward
        elif tip:
            move += tip * end
        if asked or thin or bulk or tip or wide or before or fill:
            move = tri_even(move, edges)
        key.data.foreach_set('co', (rest + move).ravel())
        key.value = 1.0 if (asked or thin or bulk or tip or wide or before or fill) else 0.0
        if options.get('debug') and (asked or thin or bulk or tip or wide or before or fill):
            size = np.linalg.norm(move, axis=1)
            print('TRI_LEAN', tag, '%.2f' % asked, 'slim %.2f' % thin, 'fold %.2f' % fill, 'zone %d' % len(zone), 'moved max %.3f m' % float(size.max()), flush=True)
    if body.data.shape_keys:
        body.data.update()


def wrap(degrees):
    return (degrees + 180.0) % 360.0 - 180.0


def forearm_line(tag):
    return (head('wrist.' + tag) - head('lowerarm01.' + tag)).normalized()


def pronation(tag, sign):
    """How far the forearm has turned the palm from the middle position, degrees about the line of the forearm."""
    line = forearm_line(tag)
    neutral = (PB['lowerarm01.' + tag].matrix.to_3x3() @ HINGE[tag]) * sign
    palm = PB['lowerarm02.' + tag].matrix.to_3x3() @ PALM_OF_FOREARM[tag]
    return signed(neutral, palm, line)


def ortho(along, palm):
    along = along.normalized()
    palm = (palm - along * palm.dot(along)).normalized()
    return Matrix((along, palm.cross(along), palm)).transposed()


def swing_twist(q, axis):
    """q = swing @ twist, the twist about `axis` (it is done first). Returns the swing and the angle of the twist."""
    v = Vector((q.x, q.y, q.z))
    along = v.dot(axis)
    twist = Quaternion((q.w, axis.x * along, axis.y * along, axis.z * along))
    if twist.magnitude < 1e-9:
        return q, 180.0
    twist.normalize()
    return q @ twist.inverted(), wrap(math.degrees(2.0 * math.atan2(along, q.w)))


SIDEWAYS = 24.0                  # a wrist bends this far toward the thumb or the little finger


def hand_to(tag, sign, want_fingers, want_palm, bend=70.0):
    """Turn the hand so that the fingers point along `want_fingers` and the palm faces `want_palm`. The turn about the line
    of the forearm is the forearm's (bone lowerarm02) as far as a forearm turns; the rest is the bend of the wrist: forward
    and back as far as `bend`, to the sides much less. Returns the part of the forearm's turn that did not fit (it has to come
    from the shoulder) and how far the hand is left from what was wanted, degrees."""
    want = ortho(want_fingers, want_palm)
    palm, along, _ = hand_frame(tag)
    q = (want @ ortho(along, palm).transposed()).to_quaternion()
    line = forearm_line(tag)
    _, theta = swing_twist(q, line)
    now = pronation(tag, sign)
    goal = wrap(now + theta)
    limit = TURN_LIMIT.get(tag, PRONATION)
    fit = max(-limit, min(limit, goal))
    LAST[tag] = (round(goal, 1), round(fit, 1))
    turn('lowerarm02.' + tag, line, wrap(fit - now), head('lowerarm02.' + tag))
    palm, along, across = hand_frame(tag)
    q = (want @ ortho(along, palm).transposed()).to_quaternion()
    swung, _ = swing_twist(q, forearm_line(tag))
    axis, angle = swung.to_axis_angle()
    turn_by = Vector(axis) * wrap(math.degrees(angle))
    across = (across - along * across.dot(along)).normalized()
    normal = along.cross(across)
    parts = [max(-bend, min(bend, turn_by.dot(across))), max(-SIDEWAYS, min(SIDEWAYS, turn_by.dot(normal))),
             max(-15.0, min(15.0, turn_by.dot(along)))]
    turn_by = across * parts[0] + normal * parts[1] + along * parts[2]
    if turn_by.length > 1e-4:
        turn('wrist.' + tag, turn_by.normalized(), turn_by.length, head('wrist.' + tag))
    palm, along, _ = hand_frame(tag)
    left = (want @ ortho(along, palm).transposed()).to_quaternion()
    return wrap(goal - fit), abs(wrap(math.degrees(left.angle))), turn_by.length


def swivel(tag, pole, wrist, degrees):
    """The elbow goes round the line from the shoulder to the wrist."""
    axis = (wrist - head('upperarm01.' + tag)).normalized()
    return Matrix.Rotation(math.radians(degrees), 3, axis) @ pole


ARM_BONES = ('clavicle.', 'shoulder01.', 'upperarm01.', 'upperarm02.', 'lowerarm01.', 'lowerarm02.', 'wrist.')
# In the loop of an exercise the choices of the solver are set from outside, so that they change evenly from frame to frame:
# FORCED says what to take ('R', 'L': how far round the elbow goes; 'rim', 'tip': for a plate), CHOSEN is what was taken.
FORCED, CHOSEN, LAST = {}, {}, {}
COLD = {}                        # in a loop: the arms as they were before they were set to the frame before (name: basis)


def settle(tag, sign, wrist_of, pole, frame_of, bend, rounds=3, search=(), elbow_height=None, strain_costs=0.5, miss_costs=0.0, hold=False,
           fixed=False):
    """Place the wrist and turn the hand. The generator gives the elbow of a figure with tubes for arms; a real arm has a
    forearm that turns only so far and a wrist that bends only so far, so the elbow is tried in several places round the line
    from the shoulder to the wrist, and the one that leaves the hand nearest to what is wanted, with the least strain, is kept.
    `miss_costs`: for a hand that must be at a thing to hold it, what a metre between the wrist and its place costs (an arm
    that goes behind the body does not always get its wrist there with the elbow where it is first tried)."""
    start = [PB[name + tag].matrix_basis.copy() for name in ARM_BONES]

    def attempt(degrees):
        for name, basis in zip(ARM_BONES, start):
            PB[name + tag].matrix_basis = basis
        update()
        excess = left = strain = 0.0
        for _ in range(rounds):
            wrist = wrist_of()
            toward = pole(wrist) if callable(pole) else pole    # (a pole that depends on where the wrist is)
            arm_to(tag, wrist, swivel(tag, toward, wrist, degrees) if degrees else toward)
            excess, left, strain = hand_to(tag, sign, *frame_of(), bend=bend)
        if abs(excess) > 2.0:
            # a straight arm turns as a whole about its own line (the second bone of the upper arm)
            up = (head('lowerarm01.' + tag) - head('upperarm01.' + tag)).normalized()
            if up.dot(forearm_line(tag)) > 0.85:
                if hold:
                    # An arm held straight with a thing in its hand is never quite straight: turned about the line of the
                    # upper arm its wrist would swing away from the thing. The elbow goes round the line from the shoulder
                    # to the wrist instead, and the wrist stays. The upper arm only swings; the turn about its own line is
                    # its second bone's, half way down, so the shoulder and the chest where it meets the arm are not wrung.
                    at = head('upperarm01.' + tag)
                    line = (wrist - at).normalized()
                    out = head('lowerarm01.' + tag) - at
                    out = out - line * out.dot(line)
                    if out.length > 1e-4:
                        arm_to(tag, wrist, Matrix.Rotation(math.radians(excess), 3, line) @ out)
                else:
                    turn('upperarm02.' + tag, up, excess, head('upperarm02.' + tag))
                excess, left, strain = hand_to(tag, sign, *frame_of(), bend=bend)
        if strain_costs > 0.5:
            strain = math.hypot(*wrist_bend(tag))               # a hand that holds: how far its wrist is bent in the end
        low = max(0.0, 0.03 - head('lowerarm01.' + tag).z)
        # an elbow that has gone up above where the generator has it is the unnatural way out (a chicken wing)
        high = max(0.0, head('lowerarm01.' + tag).z - elbow_height - 0.05) if elbow_height is not None else 0.0
        if options.get('debug'):
            print('TRY', tag, degrees, 'left %.1f excess %.1f strain %.1f elbow z %.2f' % (left, excess, strain, head('lowerarm01.' + tag).z),
                  'wrist asked %.3f from the shoulder, is %.3f from where it was asked; shoulder %s' % ((wrist - head('upperarm01.' + tag)).length, (wrist - head('wrist.' + tag)).length,
                  ' '.join('%.3f' % v for v in head('upperarm01.' + tag))), flush=True)
        miss = (wrist - head('wrist.' + tag)).length if miss_costs else 0.0
        return 3.0 * left + 2.0 * abs(excess) + strain_costs * strain + 0.3 * abs(degrees) + 4000.0 * low + 600.0 * high + miss_costs * miss

    if fixed:
        best = (attempt(0.0), 0.0)                  # the elbow is where the pose has it: nothing to choose
    elif tag in FORCED:
        best = (attempt(FORCED[tag]), FORCED[tag])
        if miss_costs and search and best[0] > 100.0:
            # A hand that must be at a thing and does not get there with the elbow where the loop has it: the elbow gives
            # way. (An arm at the end of its reach is all but straight, so its elbow hardly moves when it goes round.)
            for degrees in (0.0,) + tuple(search):
                if degrees != FORCED[tag]:
                    cost = attempt(degrees)
                    if cost < best[0] - 1.0:
                        best = (cost, degrees)
            attempt(best[1])
    else:
        best = (attempt(0.0), 0.0)
        if best[0] > 12.0:
            for degrees in search:
                cost = attempt(degrees)
                if cost < best[0] - 1.0:
                    best = (cost, degrees)
        if search:
            attempt(best[1])
    CHOSEN[tag] = best[1]
    return best[0]


def gather(tag, share=0.85):
    """The model rests with its fingers spread; a hand at work holds them side by side."""
    normal = hand_frame(tag)[0]
    for finger in (2, 4, 5):
        name = 'finger%d-1.%s' % (finger, tag)
        middle = tail('finger3-1.' + tag) - head('finger3-1.' + tag)
        turn(name, normal, signed(tail(name) - head(name), middle, normal) * share, head(name))


def thumb_in(tag, share=0.7):
    """The thumb of an open hand: along the forefinger, a little toward the palm."""
    palm, along, across = hand_frame(tag)
    name = 'finger1-1.' + tag
    aim(name, head(name), tail('finger1-3.' + tag) - head(name), along * 0.8 - across * 0.5 + palm * 0.25, share=share)


def fingers(tag, sign, degrees, thumb, together=0.85):
    if together:
        gather(tag, together)
    if thumb < 20.0:
        thumb_in(tag)
    for finger in (2, 3, 4, 5):
        for joint in (1, 2, 3):
            name = 'finger%d-%d.%s' % (finger, joint, tag)
            turn(name, PB[name].matrix.to_3x3() @ X, -degrees * sign)
    if not thumb:
        return
    goal = grip_centre(tag) if thumb >= 20.0 else (head('finger3-1.' + tag) + tail('finger3-3.' + tag)) * 0.5
    for joint in (1, 2, 3) if thumb >= 20.0 else (2, 3):
        name = 'finger1-%d.%s' % (joint, tag)
        best = None
        for axis in (X, Z):
            for way in (1.0, -1.0):
                keep = PB[name].matrix.copy()
                turn(name, keep.to_3x3() @ axis, way * thumb)
                gap = (tail('finger1-3.' + tag) - goal).length
                PB[name].matrix = keep
                update()
                if best is None or gap < best[0]:
                    best = (gap, axis, way)
        turn(name, PB[name].matrix.to_3x3() @ best[1], best[2] * thumb)


def thumb_to(tag, goal, most=90.0, step=5.0):
    """Lay the tip of the thumb at `goal` (a hand on its fingertips: the thumb's tip on the floor too). Each joint in turn
    goes a few degrees at a time the way that brings the tip nearer, no joint further than `most`."""
    for name in ('finger1-1.' + tag, 'finger1-2.' + tag, 'finger1-3.' + tag):
        for _ in range(int(most / step)):
            now, best = (tail('finger1-3.' + tag) - goal).length, None
            for axis in (X, Z):
                for way in (1.0, -1.0):
                    keep = PB[name].matrix.copy()
                    turn(name, keep.to_3x3() @ axis, way * step)
                    gap = (tail('finger1-3.' + tag) - goal).length
                    PB[name].matrix = keep
                    update()
                    if best is None or gap < best[0]:
                        best = (gap, axis, way)
            if best[0] > now - 0.0005:
                break
            turn(name, PB[name].matrix.to_3x3() @ best[1], best[2] * step)


def grip_centre(tag):
    """The middle of what a closed hand holds: inside the ring of the fingers, not at its mouth."""
    points = []
    for finger in (3, 4):
        points += [head('finger%d-1.%s' % (finger, tag)), head('finger%d-2.%s' % (finger, tag)),
                   head('finger%d-3.%s' % (finger, tag)), tail('finger%d-3.%s' % (finger, tag))]
    return sum(points, Vector()) / len(points)


# ---------------------------------------------------------------------------------------------- the grip
BAR_RADIUS = 0.0145
# how far the flesh of every phalanx stands off its bone on the side of the palm (the bones run along the back of the fingers)
FLESH = {1: (0.0170, 0.0103, 0.0087), 2: (0.0156, 0.0126, 0.0089), 3: (0.0212, 0.0130, 0.0091),
         4: (0.0191, 0.0118, 0.0089), 5: (0.0127, 0.0089, 0.0073)}
SQUEEZE = 0.8                      # flesh that holds something is pressed flat by this much
BAR_UNDER_KNUCKLES = 0.031         # the middle of the bar from the line of the knuckles, out of the palm
BAR_BEHIND_KNUCKLES = 0.012        # and toward the wrist: a bar lies in the fold of the palm, not under the fingers
FLEX_LIMIT = (95.0, 110.0, 80.0)


def grip_frame(tag):
    """Out of the palm; along the fingers; along the knuckles; across the knuckles in the plane of the palm; the handedness."""
    palm, fingers_dir, across = hand_frame(tag)
    square, handed = across.cross(palm).normalized(), 1.0
    if square.dot(fingers_dir) < 0:
        square, handed = -square, -1.0
    return palm, fingers_dir, across, square, handed


def bar_in_hand(tag):
    """The point of an open hand where the middle of a held bar is."""
    palm, _, _, square, _ = grip_frame(tag)
    middle = (head('finger2-1.' + tag) + head('finger5-1.' + tag)) * 0.5
    return middle + palm * BAR_UNDER_KNUCKLES - square * BAR_BEHIND_KNUCKLES


def off_axis(point, centre, rod):
    v = point - centre
    return v - rod * v.dot(rod)


def gap_to_bar(a, b, centre, rod):
    """From the axis of the bar to the nearest point of a stretch of bone."""
    p, q = off_axis(a, centre, rod), off_axis(b, centre, rod)
    d = q - p
    t = 0.0 if d.length_squared < 1e-12 else max(0.0, min(1.0, -p.dot(d) / d.length_squared))
    return (p + d * t).length


def gap_between(a, b, c, d):
    """Between two stretches of bone."""
    u, v, w = b - a, d - c, a - c
    uu, uv, vv, uw, vw = u.dot(u), u.dot(v), v.dot(v), u.dot(w), v.dot(w)
    den = uu * vv - uv * uv
    s_ = 0.0 if den < 1e-12 else max(0.0, min(1.0, (uv * vw - vv * uw) / den))
    t_ = 0.0 if vv < 1e-12 else max(0.0, min(1.0, (uv * s_ + vw) / vv))
    s_ = 0.0 if uu < 1e-12 else max(0.0, min(1.0, (uv * t_ - uw) / uu))
    return (a + u * s_ - c - v * t_).length


def close_hand(tag, centre, rod, radius=BAR_RADIUS, thumb_lean=0.6, thumb_radius=None, thumb_turn=0.0):
    """Close the hand round a bar whose axis goes through `centre` along `rod`. A finger bends about its own hinge, in its
    own plane; where the bar lies across the palm at a slant, the finger meets it as an oval, wider along the finger."""
    palm, _, across, square, _ = grip_frame(tag)
    hinge = square.cross(palm).normalized()                     # a finger bends about this line: from straight toward the palm
    slant = max(0.5, abs(rod.dot(hinge)))
    wide = radius / math.sqrt(slant)

    def to_bar(at):
        # from a joint to the middle of the bar, in the plane the finger bends in
        middle = centre + rod * ((at - centre).dot(hinge) / (rod.dot(hinge) if abs(rod.dot(hinge)) > 0.5 else (0.5 if rod.dot(hinge) >= 0 else -0.5)))
        to = middle - at
        return to - hinge * to.dot(hinge)

    bones_of_fingers = []
    for finger in (2, 3, 4, 5):
        for joint in (1, 2, 3):
            name = 'finger%d-%d.%s' % (finger, joint, tag)
            at = head(name)
            to = to_bar(at)
            reach = wide + FLESH[finger][joint - 1] * SQUEEZE
            angle = 90.0 if to.length <= reach else math.degrees(math.asin(reach / to.length))
            # the phalanx is laid along the line from its joint that touches the bar, on the side the fingers go round it
            want = Matrix.Rotation(math.radians(-angle), 3, hinge) @ to.normalized()
            turn(name, hinge, max(-8.0, min(FLEX_LIMIT[joint - 1], signed(tail(name) - at, want, hinge))), at)
            bones_of_fingers.append(name)
    # The thumb goes round the bar the other way, beside the forefinger. Its first free bone is laid along the line that
    # touches the bar; the last one bends round it, its pad pressed onto the steel.
    second, third = 'finger1-2.' + tag, 'finger1-3.' + tag
    thumb = wide if thumb_radius is None else thumb_radius / math.sqrt(slant)   # opt-in, see GRIP_RADIUS
    if thumb_turn:                                              # opt-in, see GRIP_RADIUS ('thumb_turn')
        turn('finger1-1.' + tag, rod, thumb_turn, head('finger1-1.' + tag))
    for name, reach, lean in ((second, thumb + FLESH[1][1] * SQUEEZE, thumb_lean), (third, thumb + 0.004, 0.0)):
        at = head(name)
        to = to_bar(at)
        angle = 90.0 if to.length <= reach else math.degrees(math.asin(reach / to.length))
        want = Matrix.Rotation(math.radians(angle), 3, hinge) @ to.normalized() - across * lean
        if name == second:
            aim(name, at, tail(name) - at, want)
        else:
            turn(name, hinge, max(-70.0, min(10.0, signed(tail(name) - at, want, hinge))), at)
    others = [(head(name), tail(name)) for name in bones_of_fingers]
    for _ in range(20):                                         # it does not go through a finger
        a, b = head(third), tail(third)
        if all(gap_between(a, b, c, d) >= 0.0105 for c, d in others):
            break
        turn(third, hinge, 3.0, a)


def show_hand(tag, centre, rod):
    palm, _, across, square, _ = grip_frame(tag)
    where = lambda p: '(%.3f %.3f %.3f)' % ((p - centre).dot(square), (p - centre).dot(across), (p - centre).dot(palm))
    print('GRIP', tag, 'rod.across %.3f' % rod.dot(across), 'wrist', where(head('wrist.' + tag)), 'elbow', where(head('lowerarm01.' + tag)), flush=True)
    for finger in (1, 2, 3, 5):
        print('GRIP  finger', finger, ' '.join(where(head('finger%d-%d.%s' % (finger, j, tag))) for j in (1, 2, 3)), where(tail('finger%d-3.%s' % (finger, tag))),
              'gaps', ' '.join('%.3f' % gap_to_bar(head('finger%d-%d.%s' % (finger, j, tag)), tail('finger%d-%d.%s' % (finger, j, tag)), centre, rod) for j in (1, 2, 3)), flush=True)


# ---------------------------------------------------------------------------------------------- a plate held by its rim
KNUCKLES_PAST_RIM = 0.004          # the roots of the fingers are this far outside the rim: the rim lies in the fold under them
OVER_THE_RIM = (-15.0, float(options.get('over', 80.0)))        # the palm comes over the rim at an angle to the face between these; the fingers bend down onto the face
THUMB_BEHIND = 0.022               # a thumb between the plate and the body takes this much room
TREES = []                         # the body as it was when the plate of this pose was laid on it
STRAIGHT = 0.992                   # an arm that is held straight: this share of its full length from the shoulder to the wrist


def body_trees():
    """The posed trunk and legs (the arms are not posed yet and are left out), and the shorts over them."""
    for name in PARTS:
        bpy.data.objects[name].hide_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    trees = []
    for name in ('Athlete Body', 'Shorts'):
        source = bpy.data.objects[name]
        mesh = bpy.data.meshes.new_from_object(source.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
        points = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', points)
        world = np.array(source.matrix_world)
        points = points.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
        faces = [p.vertices[:] for p in mesh.polygons]
        if name == 'Athlete Body':
            table = shares(name, mesh)
            arms = table[:, [SEGMENTS.index(part + side) for part in ('upperarm', 'lowerarm', 'hand') for side in ('.L', '.R')]].sum(1) > 0.5
            faces = [f for f in faces if not any(arms[i] for i in f)]
        trees.append(BVHTree.FromPolygons(points.tolist(), faces))
        bpy.data.meshes.remove(mesh)
    for name in PARTS:
        bpy.data.objects[name].hide_viewport = True
    return trees


def room(point, skin, cloth):
    """How far a point is outside the body and its shorts; below zero it is inside."""
    near, normal, _, gap = skin.find_nearest(point)
    out = gap if (point - near).dot(normal) >= 0 else -gap
    hit = cloth.ray_cast(near + normal * 0.06, -normal, 0.06)
    return out - (0.06 - hit[3] if hit[0] is not None else 0.0)


def onto_body(c, m, u, radius, thick, skin, cloth):
    """The middle of a plate, slid along `m` (from the face of the fingers through the plate) until the other face touches the body."""
    w = m.cross(u)
    for _ in range(5):
        face = c + m * thick * 0.5
        least = min(room(face + (u * math.cos(a) + w * math.sin(a)) * radius * part, skin, cloth)
                    for part in (0.0, 0.35, 0.7, 0.97) for a in [math.radians(k * 24.0) for k in range(15)])
        c = c + m * max(-0.06, min(0.06, least))
        if abs(least) < 0.001:
            break
    return c


CLAMP_SQUEEZE = 0.008              # a plate held in the fold of a knee presses this far into the back of the thigh
CLAMP_CALF = 0.014                 # and the calf this far into the plate


def clamp_plate(item, tag):
    """A plate held in the fold of a knee without a hand: it lies flat on the back of the thigh, as near to the knee as the
    calf lets it, and the calf presses on its other face. Returns it as a seat."""
    knee = head('lowerleg01.' + tag)
    up, down = (head('upperleg01.' + tag) - knee).normalized(), (head('foot.' + tag) - knee).normalized()
    hinge = up.cross(down).normalized()
    off = (down - up * down.dot(up)).normalized()           # off the back of the thigh, the way the calf is
    radius, thick = item['radius'] * S, item['thick']
    points, faces, table = posed('Athlete Body')
    calf, arms = columns(table, ('lowerleg', 'foot'), ('.' + tag,)), columns(table, ('upperarm', 'lowerarm', 'hand'))
    lower = BVHTree.FromPolygons(points, [f for f in faces if all(calf[i] for i in f)])
    kept = [f for f in faces if not all(calf[i] for i in f) and not any(arms[i] for i in f)]
    rest = BVHTree.FromPolygons(points, kept)
    cloth = BVHTree.FromPolygons(*posed('Shorts')[:2])
    every = [f for f in faces if not any(arms[i] for i in f)]
    whole = BVHTree.FromPolygons(points, every)

    def sides(p):
        """Is the point in the body, and is the skin nearest to it the calf of this leg. (Asked of the whole body: of a body
        with the calf cut away the answer next to the cut is wrong.)"""
        near, normal, index, _ = whole.find_nearest(p)
        return (p - near).dot(normal) < 0, all(calf[i] for i in every[index])

    def off_rest(p):
        """How far a point is outside the body without that calf, and its shorts; below zero it is inside."""
        inside, mine = sides(p)
        near, normal, _, gap = rest.find_nearest(p)
        hit = cloth.ray_cast(near + normal * 0.06, -normal, 0.06)
        return (-gap if inside and not mine else gap) - (0.06 - hit[3] if hit[0] is not None else 0.0)

    def off_calf(p):
        inside, mine = sides(p)
        gap = lower.find_nearest(p)[3]
        return -gap if inside and mine else gap
    ring = [(math.cos(math.radians(k * 20.0)), math.sin(math.radians(k * 20.0))) for k in range(18)]

    def lie(far, tilt, at=None):
        """The plate with its middle `far` up the thigh from the knee, let down onto the back of the thigh (or held `at`
        that far off the line of the thigh: in a loop, see below). Every spot of its lower face comes down along the normal
        from well off the thigh until it meets the skin or the shorts: the plate stops where the first of them does. (Asking
        of every spot whether it is in the body went wrong beside the hip, where the nearest skin looks another way: in a
        frame or two of a loop the plate was thrown 5 cm off the thigh.)"""
        normal = Matrix.Rotation(math.radians(tilt), 3, hinge) @ off
        along = (up - normal * up.dot(normal)).normalized()
        under = []
        for part in (0.0, 0.45, 0.8, 1.0):
            for x, y in ring:
                start = knee + up * far + (along * x + hinge * y) * radius * part + normal * 0.45
                met = [hit for hit in (tree.ray_cast(start, -normal, 0.55)[3] for tree in (rest, cloth)) if hit is not None]
                under.append(0.45 - min(met) if met else None)           # how far off the line of the thigh the skin is there
        skin = [value for value in under if value is not None]
        free = (max(skin) - CLAMP_SQUEEZE + thick * 0.5 if skin else 0.10) if at is None else at
        gaps = [min(0.05, free - thick * 0.5 - value) if value is not None else 0.05 for value in under]
        LAST['clamp_off'] = free
        return knee + up * far + normal * free, normal, along, sum(gaps) / len(gaps)

    def held(far, tilt):
        """How far the calf is from that plate (below zero: in it)."""
        centre, normal, along, _ = lie(far, tilt)
        return min(off_calf(centre + normal * thick * side + (along * x + hinge * y) * radius * part)
                   for side in (0.5, 0.0) for part in (0.5, 0.8, 1.0) for x, y in ring)

    # it lies the way the back of the thigh goes: the tilt at which it is nearest to the thigh all over
    # In a loop the plate keeps one place on the thigh: the knee is bent the same in every frame, and a plate that is
    # seated anew in every frame shakes (the flesh under it and the shorts are a little different every time). The tilt
    # and how far it is from the knee are the same for the whole loop; how far it is off the line of the thigh changes
    # evenly (FORCED: millimetres and degrees, as CHOSEN gives them).
    if 'clamp_tilt' in FORCED:
        tilt = FORCED['clamp_tilt']
    else:
        tilt = min((-18.0, -12.0, -6.0, 0.0, 6.0, 12.0, 18.0, 24.0), key=lambda t: lie(radius + 0.12, t)[3])
    if 'clamp_far' in FORCED:
        free = FORCED['clamp_far'] * 0.001
    else:
        free, tight = radius + 0.40, radius * 0.4
        for _ in range(14):
            middle = (free + tight) * 0.5
            if held(middle, tilt) >= -CLAMP_CALF:
                free = middle
            else:
                tight = middle
    centre, normal, along, gap = lie(free, tilt, FORCED['clamp_off'] * 0.001 if 'clamp_off' in FORCED else None)
    CHOSEN.update(clamp_tilt=tilt, clamp_far=free * 1000.0, clamp_off=LAST['clamp_off'] * 1000.0)
    if options.get('debug'):
        for t in (-18.0, -6.0, 6.0, 18.0, 24.0):
            c, n, a, g = lie(radius + 0.12, t)
            print('CLAMP tilted %.0f its middle is %.3f off the line of the thigh, on average %.3f off the thigh' % (t, (c - knee - up * (radius + 0.12)).dot(n), g), flush=True)
        worst = None
        for part in (0.0, 0.45, 0.8, 1.0):
            for x, y in ring:
                p = centre + normal * (-thick * 0.5 - 0.012) + (along * x + hinge * y) * radius * part
                index = rest.find_nearest(p)[2]
                value = off_rest(p)
                if worst is None or value < worst[0]:
                    worst = (value, off_skin(rest, p), part * x * radius, part * y * radius, SEGMENTS[int(np.argmax(table[kept[index][0]]))])
        print('CLAMP what stops it 12 mm lower: %s; there it is %.3f in the body and the shorts (%.3f off the skin), %.3f up the thigh and %.3f across from the middle of the plate'
              % (worst[4], worst[0], worst[1], worst[2], worst[3]), flush=True)
        fold = math.degrees(math.acos(max(-1.0, min(1.0, up.dot(down)))))
        print('CLAMP', tag, 'the knee is open %.0f; the plate lies on the back of the thigh tilted %.0f, its middle %.3f up the thigh from the knee, its rim %.3f;'
              % (fold, tilt, free, free - radius), 'on average %.3f off the thigh, the calf %.3f off it' % (gap, held(free, tilt)), flush=True)
    return (0.0, centre, normal, -along, 0.0, 0.0)


def seat_plate(centre, normal, radius, thick, hand, elbow, both=False, key='rim'):
    """A plate that a hand holds against the body lies on the body: it is slid along its own normal until the face that
    looks at the body touches it. The hand takes the rim on the side the forearm comes from, or a little round the rim from
    there; where the thumb would be inside the body behind the plate, the plate is tipped off the body at that edge, as a
    plate held by its edge is. Returns, for every place on the rim: how far round the rim it is, the middle of the plate,
    the direction from the fingers' face through the plate, the direction from the middle to the grip, the room behind."""
    skin, cloth = TREES[:] = body_trees()
    # The body is on the side where it is nearer, looking along the normal from the plate. (Not "the side the hand is not on":
    # two hands that hold a plate before the chest are behind its middle, and a hand that does not reach is anywhere.)
    side = 1.0 if (hand - centre).dot(normal) >= 0 else -1.0
    across = normal.orthogonal().normalized()
    starts = [centre] + [centre + (Matrix.Rotation(math.radians(turn_by), 3, normal) @ across) * radius * 0.5 for turn_by in (0.0, 90.0, 180.0, 270.0)]
    reach = {way: min((skin.ray_cast(start, normal * way, 0.6)[3] or 9.0) for start in starts) for way in (1.0, -1.0)}
    if min(reach.values()) < 9.0:
        side = -1.0 if reach[1.0] < reach[-1.0] else 1.0
    through = -normal * side
    first = elbow - centre
    first = (first - through * first.dot(through)).normalized()
    seats = []
    for round_the_rim in ((FORCED[key],) if key in FORCED else (0.0, -25.0, 25.0, -50.0, 50.0, -75.0, 75.0)):
        rim = Matrix.Rotation(math.radians(round_the_rim), 3, through) @ first
        far = centre - rim * radius
        # two hands on the rim: the plate is not tipped toward either, it is held a thumb off the body
        for degrees in ((0.0,) if both else (FORCED['tip'],) if 'tip' in FORCED else (0.0, 3.0, 6.0, 9.0, 12.0, 15.0, 18.0)):
            tip = Matrix.Rotation(math.radians(degrees), 3, through.cross(rim))
            m, u = tip @ through, tip @ rim
            c, w = far + tip @ (centre - far), m.cross(u)
            c = onto_body(c, m, u, radius, thick, skin, cloth)
            if both:
                c = c - m * (THUMB_BEHIND + 0.004)
            behind = min(room(c + u * (radius + out) + w * aside + m * (thick * 0.5 + THUMB_BEHIND), skin, cloth)
                         for out in (0.012, 0.0, -0.015, -0.03, -0.045) for aside in (-0.02, 0.0, 0.02))
            if behind >= 0.0:
                break
        if options.get('debug'):
            print('PLATE round the rim %.0f tipped %.0f moved %.3f room behind %.3f' % (round_the_rim, degrees, (c - centre).dot(through), behind), flush=True)
        seats.append((round_the_rim, c, m, u, behind, degrees))
    return seats


def lay_on_rim(tag, sign, pole, seat, radius, thick, elbow_height, hold=False):
    """The hand comes over the rim: the wrist is above the edge of the plate, the roots of the fingers at the rim on one face."""
    _, centre, m, u = seat[:4]
    flesh = sum(FLESH[finger][0] for finger in (2, 3, 4, 5)) * 0.25 * SQUEEZE
    knuckles = centre + u * (radius + KNUCKLES_PAST_RIM) - m * (thick * 0.5 + flesh)
    middle = lambda: (head('finger2-1.' + tag) + head('finger5-1.' + tag)) * 0.5

    def frame_of():
        # the wrist stays straight: the palm comes over the rim at the angle the forearm comes at, as far as the fingers
        # can still lie on the face, and the fingers point across the plate the way the forearm goes
        line = forearm_line(tag)
        tilt = math.radians(max(OVER_THE_RIM[0], min(OVER_THE_RIM[1], -math.degrees(math.asin(max(-1.0, min(1.0, line.dot(m))))))))
        flat = line - m * line.dot(m)
        turned = max(-45.0, min(45.0, signed(-u, flat, m))) if flat.length > 0.05 else 0.0
        LAST.update(tilt=-math.degrees(math.asin(max(-1.0, min(1.0, line.dot(m))))), turned=signed(-u, flat, m) if flat.length > 0.05 else 0.0)
        flat = Matrix.Rotation(math.radians(turned), 3, m) @ -u
        return flat * math.cos(tilt) - m * math.sin(tilt), m * math.cos(tilt) + flat * math.sin(tilt)

    return settle(tag, sign, lambda: knuckles - (middle() - head('wrist.' + tag)), pole, frame_of, bend=45.0, rounds=4,
                  search=(-20.0, 20.0, -40.0, 40.0, -60.0, 60.0), elbow_height=elbow_height, strain_costs=2.0, miss_costs=300.0, hold=hold)


def bend_to(name, parent, want, flex, low, high):
    """Bend a joint of a finger about its hinge toward a direction, as far as the joint goes (angles from its parent bone)."""
    at = head(name)
    goal = max(low, min(high, signed(parent, want, flex)))
    turn(name, flex, goal - signed(parent, tail(name) - at, flex), at)


def pinch(tag, sign, pole, plate, elbow_height, straight=False):
    """Hold a plate by its rim: the four fingers lie flat on one face, the thumb on the other, the rim is in the fork
    between them. The palm does not lie on the plate: it comes over the rim, and the fingers bend down at the knuckles.
    `straight`: the arm is held straight and the plate hangs from the hand; it is let down along the body, in its own
    plane, to where the straight arm has it (or comes up, where the arm does not reach it)."""
    item, radius, thick = plate
    gather(tag)
    start = [PB[name + tag].matrix_basis.copy() for name in ARM_BONES]

    def back():
        for name, basis in zip(ARM_BONES, start):
            PB[name + tag].matrix_basis = basis
        update()

    # every hand at the plate takes its own place on the rim; the plate itself lies as the first hand found it
    both = len(item['_seats']) > 1
    if tag not in item.setdefault('_grip', {}):
        best = None
        for seat in item['_seats'][tag]:
            back()
            cost = lay_on_rim(tag, sign, pole, seat, radius, thick, elbow_height, straight) + 0.2 * abs(seat[0]) + 3000.0 * max(0.0, -seat[4])
            if options.get('debug'):
                print('RIM', tag, seat[0], 'cost %.1f' % cost, flush=True)
            if best is None or cost < best[0] - 1.0:
                best = (cost, seat)
        item['_grip'][tag] = best[1]
        item.setdefault('_seat', best[1])
        back()
    seat = item['_grip'][tag]
    cost = lay_on_rim(tag, sign, pole, seat, radius, thick, elbow_height, straight)
    if straight and TREES:
        whole = (head('lowerarm01.' + tag) - head('upperarm01.' + tag)).length + (head('wrist.' + tag) - head('lowerarm01.' + tag)).length
        middle = lambda: (head('finger2-1.' + tag) + head('finger5-1.' + tag)) * 0.5
        flesh = sum(FLESH[finger][0] for finger in (2, 3, 4, 5)) * 0.25 * SQUEEZE
        slid = 0.0
        for _ in range(5):
            number, c, m, u = seat[:4]
            asked = c + u * (radius + KNUCKLES_PAST_RIM) - m * (thick * 0.5 + flesh) - (middle() - head('wrist.' + tag))
            line = asked - head('upperarm01.' + tag)
            more = STRAIGHT * whole - line.length
            if abs(more) < 0.002:
                break
            way = line - m * line.dot(m)                        # away from the shoulder, in the plane of the plate
            if way.length < 0.05:
                break
            way = way.normalized()
            step = max(-0.08, min(0.08, more / max(0.4, way.dot(line.normalized()))))
            slid += step
            seat = (number, onto_body(c + way * step, m, u, radius, thick, *TREES), m, u) + tuple(seat[4:])
            back()
            cost = lay_on_rim(tag, sign, pole, seat, radius, thick, elbow_height, straight)
        if item.get('_seat') is item['_grip'][tag]:
            item['_seat'] = seat
        item['_grip'][tag] = seat
        if options.get('debug'):
            print('PINCH', tag, 'the plate let down %.3f for a straight arm' % slid, flush=True)
    if COLD:
        # An arm at the very end of its reach, started from the frame before, can settle with its wrist broken and the
        # hand beside the rim. Started afresh it is tried too, and the better of the two is kept.
        settled = [PB[name + tag].matrix_basis.copy() for name in ARM_BONES]
        for name in ARM_BONES:
            PB[name + tag].matrix_basis = COLD[name + tag]
        update()
        afresh = lay_on_rim(tag, sign, pole, seat, radius, thick, elbow_height, straight)
        print('PINCH', tag, 'from the frame before %.1f afresh %.1f' % (cost, afresh), flush=True)
        if afresh >= cost - 1.0:
            for name, basis in zip(ARM_BONES, settled):
                PB[name + tag].matrix_basis = basis
            update()
    _, centre, m, u = seat[:4]
    if both:
        CHOSEN['rim' + tag] = seat[0]
    else:
        CHOSEN['rim'], CHOSEN['tip'] = seat[0], seat[5]
    hand_palm, hand_along, across, square, _ = grip_frame(tag)
    flex = square.cross(hand_palm).normalized()
    over = lambda p: -(p - centre).dot(m) - thick * 0.5          # how far a point is off the face of the fingers
    under = lambda p: (p - centre).dot(m) - thick * 0.5          # and off the face of the thumb
    for finger in (2, 3, 4, 5):
        parent = hand_along
        for joint in (1, 2, 3):
            name = 'finger%d-%d.%s' % (finger, joint, tag)
            at = head(name)
            now = tail(name) - at
            lie = FLESH[finger][joint] * SQUEEZE if joint < 3 else FLESH[finger][2] * SQUEEZE * 0.75
            drop = max(-0.9, min(0.9, (over(at) - lie) / now.length))
            flat = (now - m * now.dot(m)).normalized()
            bend_to(name, parent, flat * math.sqrt(1.0 - drop * drop) + m * drop, flex, *((-15.0, 95.0), (-3.0, 110.0), (-15.0, 80.0))[joint - 1])
            parent = tail(name) - head(name)
    # the thumb goes round the rim: its knuckle just outside the rim, its two free bones flat on the other face
    first, second, third = 'finger1-1.' + tag, 'finger1-2.' + tag, 'finger1-3.' + tag
    aside = (across - u * across.dot(u) - m * across.dot(m)).normalized()        # along the rim, toward the little finger
    where = lambda p: (p - centre).dot(aside)
    fore = where(head('finger2-1.' + tag))
    knuckle = centre + u * (radius + 0.010) + m * (thick * 0.5 + 0.010) + aside * (where(head(first)) * 0.5 + fore * 0.5)
    was = tail(first) - head(first)
    aim(first, head(first), was, knuckle - head(first))
    for name, lie, lean in ((second, FLESH[1][1] * SQUEEZE, 0.15), (third, FLESH[1][2] * SQUEEZE * 0.8, 0.3)):
        at = head(name)
        now = tail(name) - at
        drop = max(-0.9, min(0.9, (under(at) - lie) / now.length))
        flat = -u + aside * lean
        flat = (flat - m * flat.dot(m)).normalized()
        aim(name, at, now, flat * math.sqrt(1.0 - drop * drop) - m * drop)
    print('WRIST', tag, 'plate', 'bend %.0f side %.0f' % wrist_bend(tag), flush=True)
    if options.get('debug'):
        for finger in (2, 3, 4, 5):
            print('PINCH', tag, 'finger', finger, 'off the face', ' '.join('%.3f' % over(p) for p in [head('finger%d-%d.%s' % (finger, j, tag)) for j in (1, 2, 3)] + [tail('finger%d-3.%s' % (finger, tag))]),
                  'in from the rim', ' '.join('%.3f' % (radius - (p - centre).dot(u)) for p in [head('finger%d-%d.%s' % (finger, j, tag)) for j in (1, 2, 3)] + [tail('finger%d-3.%s' % (finger, tag))]), flush=True)
        print('PINCH', tag, 'thumb swung %.0f' % swing(was, tail(first) - head(first))[1], 'off the face', ' '.join('%.3f' % under(p) for p in (head(first), head(second), head(third), tail(third))),
              'in from the rim', ' '.join('%.3f' % (radius - (p - centre).dot(u)) for p in (head(first), head(second), head(third), tail(third))),
              'along the rim', ' '.join('%.3f' % (where(p) - fore) for p in (head(first), head(second), head(third), tail(third))),
              'wrist off the faces %.3f %.3f' % (over(head('wrist.' + tag)), radius - (head('wrist.' + tag) - centre).dot(u)), flush=True)


BAR_ACROSS_PALM = (24.0, 45.0)     # a bar may lie this far off the line of the knuckles before the wrist bends to the side:
                                   # less with its little-finger end toward the fingertips, more with that end toward the wrist
                                   # (from the heel of the hand to the root of the forefinger, the way a hand takes a handle)


CARRIED_ACROSS_PALM = float(options.get('carried', 50.0))


def along_forearm(tag, rod, side, carried=False):
    """A hand that holds a bar is free to turn round it, and it turns to where the wrist is straight: the hand goes on
    along the forearm. `side` only says from which side of the bar the palm comes (a grip from above or from below).
    The bar does not have to lie exactly along the knuckles; only past BAR_ACROSS_PALM does the wrist bend to the side."""
    palm_of_hand, fingers_of_hand, across_of_hand = hand_frame(tag)
    line = forearm_line(tag)
    normal = rod.cross(line)
    if normal.length < 0.25:
        normal = side - line * side.dot(line)                   # the forearm goes along the bar: nothing to choose from
    normal = normal.normalized()
    if normal.dot(side) < 0:
        normal = -normal
    axis = (line - normal * line.dot(normal)).normalized()
    spread = signed(fingers_of_hand, across_of_hand, palm_of_hand)
    knuckles = Matrix.Rotation(math.radians(spread), 3, normal) @ axis
    yaw = signed(knuckles, rod if rod.dot(knuckles) >= 0 else -rod, normal)
    low, high = (-BAR_ACROSS_PALM[0], BAR_ACROSS_PALM[1]) if spread > 0 else (-BAR_ACROSS_PALM[1], BAR_ACROSS_PALM[0])
    if carried:
        # A bar carried on the shoulders: the hands only steady it, and it lies across the palm at whatever slant the forearm
        # comes at. Without this the solver kept the wrist straight by bringing the elbow round to the front.
        low, high = -CARRIED_ACROSS_PALM, CARRIED_ACROSS_PALM
    over = yaw - max(low, min(high, yaw))
    return Matrix.Rotation(math.radians(over), 3, normal) @ axis, normal


# ---------------------------------------------------------------------------------------------- GRIP_HOLD (opt-in, issue 228)
# Issue 228 (row 21, all 18: «хват не должен меняться, пальцы должны быть всегда в одном положении»). Without this key the
# bar lies in the hand differently in every frame: along_forearm lets it slide across the palm (its slant changed 9-38 deg
# over a loop) so that the wrist stays straight; where the forearm cannot turn the palm as far as asked (underhand: 100-150
# deg, PRONATION 95) the bar is left tilted out of the palm (0-50 deg); and close_hand fits every finger and the thumb to
# the bar as it lies in that frame: they bent up to 150 deg differently from frame to frame, the thumb flipped round.
# Arm key 'grip_hold' (degrees): the bar lies in the hand at this one slant across the palm (BAR_ACROSS_PALM's sense: + = its
# little-finger end toward the wrist), in the plane of the palm, in every frame: the hand turns round the bar with the
# forearm in the plane of the palm (as along_forearm) and the wrist bends to the side for the rest. The fingers and the
# thumb close once round that bar as the hand holds it (close_hand on the hand's own bar, worked out from the hand alone,
# not on the frame's bar), so they take the very same pose in every frame. Give the arm a 'turn_limit' its forearm never
# reaches, or the bar stops short of the hand's own place. Debug: HOLD lines (the frame's bar against the hand's own bar;
# 'free' = the slant along_forearm would take). Used only with 'rack' (row 21).
HOLD_NOTE = {}


def hold_bar(tag, slant):
    """The middle and the line of the bar as the hand of 'grip_hold' holds it, from the posed hand alone."""
    palm, fingers_dir, across = hand_frame(tag)
    knuckles = (across - palm * across.dot(palm)).normalized()
    slant = slant if signed(fingers_dir, across, palm) > 0 else -slant
    return bar_in_hand(tag), (Matrix.Rotation(math.radians(slant), 3, palm) @ knuckles).normalized()


def hold_forearm(tag, rod, side, slant, centre):
    """along_forearm for 'grip_hold': where the fingers point and the palm faces so that the bar lies in the hand as
    hold_bar has it."""
    palm_of_hand, fingers_of_hand, across_of_hand = hand_frame(tag)
    spread = signed(fingers_of_hand, across_of_hand, palm_of_hand)
    line = forearm_line(tag)
    normal = rod.cross(line)
    if normal.length < 0.25:
        normal = side - line * side.dot(line)                   # the forearm goes along the bar: nothing to choose from
    normal = normal.normalized()
    # Which way the palm faces: as `side` says, judged on the line from the elbow to the bar (where the forearm comes from),
    # not on the forearm of the round before. With the forearm all but level (underhand far point) the palm facing down,
    # the wrist on the other side of the bar, was a second way to settle (21-2-0-0 f11).
    toward = rod.cross(centre - head('lowerarm01.' + tag))
    toward = toward if toward.length > 0.25 * (centre - head('lowerarm01.' + tag)).length else normal.copy()
    if toward.dot(side) < 0:
        toward = -toward
    if normal.dot(toward) < 0:
        normal = -normal
    knuckles = Matrix.Rotation(math.radians(spread), 3, normal) @ (line - normal * line.dot(normal)).normalized()
    if rod.dot(knuckles) < 0:
        rod = -rod                                              # from the forefinger toward the little finger
    slant = slant if spread > 0 else -slant
    if options.get('debug'):
        HOLD_NOTE[tag] = signed(knuckles, rod, normal) * (1.0 if spread > 0 else -1.0)
    knuckles = Matrix.Rotation(math.radians(-slant), 3, normal) @ (rod - normal * rod.dot(normal)).normalized()
    return Matrix.Rotation(math.radians(-spread), 3, normal) @ knuckles, normal


def hold_close(tag, slant, centre, rod):
    """close_hand round the hand's own bar (hold_bar), not round the frame's."""
    own, line = hold_bar(tag, slant)
    if options.get('debug'):
        print('HOLD', tag, 'bar off the hand\'s own %.1f mm %.1f deg | free slant %.1f | turn asked %s | wrist bend %.0f side %.0f' % (
              off_axis(own, centre, rod).length * 1000.0, math.degrees(rod.angle(line if line.dot(rod) >= 0 else -line)),
              HOLD_NOTE.get(tag, 0.0), LAST.get(tag), *wrist_bend(tag)), flush=True)
    close_hand(tag, own, line)


# ---------------------------------------------------------------------------------------------- GRIP_RADIUS (opt-in, issue 228)
# Issue 228 (back 15-0 20-0, the free hand closed round the working wrist: «хват правой руки нужно проработать детальнее»).
# close_hand closes every fist round a bar of BAR_RADIUS; round a wrist (1.7-3.4 cm from its axis to the skin) the fingers
# went 1-2 cm into the skin and the thumb lay along the forearm. Arm key 'grip_radius' (m): the hand is placed and closed
# round a rod this thick (with 'rack' only): its palm that much further out of the rod's axis, the fingers and the thumb
# laid round it; 'thumb_lean' (default 0.6 = as on a bar, the thumb's tip leaning along the rod; 0 = straight round it,
# opposite the fingers). With 'grip_hold' the rod is the hand's own one (hold_bar), so the fist is the same in every frame.


def thick_close(tag, rig_arm, centre, rod):
    thick, lean = float(rig_arm['grip_radius']), float(rig_arm.get('thumb_lean', 0.6))
    thumb = float(rig_arm['thumb_radius']) if rig_arm.get('thumb_radius') else None
    if rig_arm.get('grip_hold') is not None:
        centre, rod = hold_bar(tag, rig_arm['grip_hold'])
        centre = centre + grip_frame(tag)[0] * (thick - BAR_RADIUS)
    close_hand(tag, centre, rod, thick, lean, thumb, float(rig_arm.get('thumb_turn') or 0.0))


# ---------------------------------------------------------------------------------------------- GRIP_SKIN (opt-in, issue 228)
# Issue 228, second return (back 15-0 20-0, the free hand closed round the working wrist): the fist closed round a ROD of
# 'grip_radius' stood its four fingers a finger-width apart, their tips a comb past the far edge of the wrist (the wrist
# is not round: 1.8-3.4 cm from its axis to the skin). Arm key 'grip_skin' {'fist': (w1, w2, w3), 'width': m,
# 'little': m, 'turn': deg, 'squeeze': m}: after both arms are posed (this one first, the other after it), fingers 2, 4
# and 5 tilt at the knuckle until the middles of their middle phalanges are 'width' ('little' for the ring to the little
# finger) from the next one's along the line the fingers bend about (a fist's fingers lie side by side, finger 3 stays);
# then each finger closes AS A WHOLE (its three joints together, w1 w2 w3 of the turn each: the shape of the fist stays)
# from open until its flesh (the real vertices: the outer 60% of the root phalanx and the two last) first touches the
# OTHER arm's posed skin 'squeeze' deep; then its middle joint alone and its last joint alone close until their phalanges
# touch too (the tip on the skin). The curl follows the real section of the wrist in every frame; every joint stays
# within 'turn' (SKIN_TURN) of the fist round the rod and within -5 .. FLEX_LIMIT. Debug: SKIN lines (per finger the
# whole turn, the middle joint's, the last joint's). Arm key 'hold_flex' (degrees, with 'grip_hold' and 'rack'): the hand
# turned this far round the bar it holds (the wrist bends for it): round a wrist it moves the fist round that wrist.
SKIN_TURN = 30.0
SKIN_NOTE = {}
FINGER_POINTS = {}


def finger_points(name, mesh, tag):
    """Vertex indices of each phalanx of fingers 2-5 of `tag` (the bone weighing most, over half), cached."""
    key = (name, len(mesh.vertices), tag)
    if key not in FINGER_POINTS:
        groups = bpy.data.objects[name].vertex_groups
        want = {}
        for f in (2, 3, 4, 5):
            for j in (1, 2, 3):
                g = groups.get('finger%d-%d.%s' % (f, j, tag))
                if g is not None:
                    want[g.index] = (f, j)
        bones = {g.index for g in groups if g.name in BONES}
        found = {}
        for v in mesh.vertices:
            best = max((e for e in v.groups if e.group in bones), key=lambda e: e.weight, default=None)
            if best is not None and best.group in want and best.weight > 0.5:
                found.setdefault(want[best.group], []).append(v.index)
        FINGER_POINTS[key] = {k: np.array(v) for k, v in found.items()}
    return FINGER_POINTS[key]


def other_arm_skin(tag):
    """Signed distance (m, below zero inside) to the posed skin of the other forearm and hand; its .fingers: the world
    points of every phalanx of this hand's fingers 2-5 in this pose."""
    other = 'L' if tag == 'R' else 'R'
    hidden = {name: bpy.data.objects[name].hide_viewport for name in PARTS}
    for name in PARTS:
        bpy.data.objects[name].hide_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    source = bpy.data.objects['Athlete Body']
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    points = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', points)
    world = np.array(source.matrix_world)
    points = points.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
    table = shares('Athlete Body', mesh)
    mine = table[:, [SEGMENTS.index('lowerarm.' + other), SEGMENTS.index('hand.' + other)]].sum(1) > 0.5
    faces = [f.vertices[:] for f in mesh.polygons if all(mine[i] for i in f.vertices)]
    tree = BVHTree.FromPolygons(points.tolist(), faces)
    fingers = {k: points[v] for k, v in finger_points('Athlete Body', mesh, tag).items()}
    bpy.data.meshes.remove(mesh)
    for name, was in hidden.items():
        bpy.data.objects[name].hide_viewport = was

    def distance(point):
        hit, normal, _, gap = tree.find_nearest(point, 0.2)
        if hit is None:
            return 0.2
        return gap if (point - hit).dot(normal) >= 0.0 else -gap
    distance.fingers = fingers
    return distance


def side_by_side(tag, hinge, width, little):
    """Fingers 2, 4, 5 tilt at the knuckle (about the line square to the root phalanx and the hinge) until the middle of
    their middle phalanx is `width` from finger 3's (5 from 4's: `little`) along the hinge, on the side where it is."""
    middle = lambda f: (head('finger%d-2.%s' % (f, tag)) + tail('finger%d-2.%s' % (f, tag))) * 0.5
    for finger, nextone, want in ((2, 3, width), (4, 3, width), (5, 4, little)):
        name = 'finger%d-1.%s' % (finger, tag)
        knuckle = head(name)
        axis = (tail(name) - knuckle).cross(hinge)
        if axis.length < 1e-6:
            continue
        axis.normalize()
        point, ref = middle(finger) - knuckle, middle(nextone)
        now = hinge.dot(point + knuckle - ref)
        target = want if now >= 0.0 else -want
        theta = 0.0
        for _ in range(6):
            r = Matrix.Rotation(math.radians(theta), 3, axis)
            got = hinge.dot(r @ point + knuckle - ref)
            slope = hinge.dot(axis.cross(r @ point)) * math.pi / 180.0
            if abs(slope) < 1e-7:
                break
            theta = max(-25.0, min(25.0, theta + (target - got) / slope))
        turn(name, axis, theta, knuckle)


def curl_fist(tag, distance, hinge, limit, weights, squeeze):
    """Each finger closes as a whole from open until it first touches the skin, then its middle and its last joint alone
    (see GRIP_SKIN)."""
    pts = distance.fingers
    notes = []
    for finger in (2, 3, 4, 5):
        names = ['finger%d-%d.%s' % (finger, j, tag) for j in (1, 2, 3)]
        heads = [np.array(head(n)) for n in names]
        parent, flexes = hand_frame(tag)[1], []
        for n in names:
            bone = tail(n) - head(n)
            flexes.append(signed(parent, bone, hinge))
            parent = bone
        groups = []
        for j in (1, 2, 3):
            p = pts.get((finger, j), np.zeros((0, 3)))
            if j == 1 and len(p):
                axis = heads[1] - heads[0]
                p = p[(p - heads[0]) @ axis / max(1e-12, axis @ axis) > 0.4]   # its knuckle end lies in the palm
            if len(p) > 60:
                p = p[np.linspace(0, len(p) - 1, 60).astype(int)]
            groups.append(p)

        def placed(s, ws, cur=None, moved=None):
            cur = [g.copy() for g in (cur or groups)]
            moved = [h.copy() for h in (moved or heads)]
            for j in range(3):
                if not ws[j]:
                    continue
                r = np.array(Matrix.Rotation(math.radians(ws[j] * s), 3, hinge))
                c = moved[j].copy()
                for k in range(j, 3):
                    cur[k] = (cur[k] - c) @ r.T + c
                for k in range(j + 1, 3):
                    moved[k] = r @ (moved[k] - c) + c
            return cur, moved

        def close(ws, low, high, which, base):
            def gap(s):
                cur = placed(s, ws, *base)[0]
                return min((distance(Vector(p)) for k in which for p in cur[k]), default=1.0) + squeeze
            if low > high:
                return 0.0
            if gap(low) < 0.0:
                return max((low + k * (high - low) / 20.0 for k in range(21)), key=gap)
            good, bad, s = low, None, low
            while s < high:
                s = min(high, s + 2.0)
                if gap(s) < 0.0:
                    bad = s
                    break
                good = s
            if bad is not None:
                for _ in range(5):
                    mid = (good + bad) * 0.5
                    good, bad = (mid, bad) if gap(mid) >= 0.0 else (good, mid)
            return good
        ws = list(weights)
        low = max([-limit] + [(-5.0 - f) / w for f, w in zip(flexes, ws)])
        high = min([limit] + [(FLEX_LIMIT[j] - f) / w for j, (f, w) in enumerate(zip(flexes, ws))])
        s1 = close(ws, low, high, (0, 1, 2), (None, None))
        cur, moved = placed(s1, ws)
        s2 = close((0.0, 1.0, 0.0), 0.0, min(limit, FLEX_LIMIT[1] - flexes[1] - ws[1] * s1), (1, 2), (cur, moved))
        cur, moved = placed(s2, (0.0, 1.0, 0.0), cur, moved)
        s3 = close((0.0, 0.0, 1.0), 0.0, min(limit, FLEX_LIMIT[2] - flexes[2] - ws[2] * s1), (2,), (cur, moved))
        for j, n in enumerate(names):
            turn(n, hinge, ws[j] * s1 + (s2 if j == 1 else s3 if j == 2 else 0.0), head(n))
        notes.append('%d %+.0f %+.0f %+.0f' % (finger, s1, s2, s3))
    SKIN_NOTE[tag] = ' '.join(notes)


def skin_close(tag, keys):
    palm, _, _, square, _ = grip_frame(tag)
    hinge = square.cross(palm).normalized()
    side_by_side(tag, hinge, float(keys.get('width', 0.017)), float(keys.get('little', 0.0155)))
    curl_fist(tag, other_arm_skin(tag), hinge, float(keys.get('turn', SKIN_TURN)), keys.get('fist', (0.9, 1.0, 0.67)),
              float(keys.get('squeeze', 0.0015)))
    if options.get('debug'):
        print('SKIN', tag, SKIN_NOTE.get(tag, ''), flush=True)


RACK_FORWARD = float(options.get('rackfwd', 14.0))     # under a bar on the shoulders the collarbones turn this far forward
RACK_UP = float(options.get('rackup', 8.0))            # and this far up
RACK_WRIST = float(options.get('rackwrist', 86.0))     # the wrist of a hand under a bar on the shoulders bends back this far
RACK_TILT = float(options.get('racktilt', -20.0))      # its fingers point back and this far up (below zero: down), if the wrist lets them
RACK_ANGLE = float(options.get('rackangle', 65.0))     # the bar comes onto the shoulders from this far above straight ahead
RACK_PRESS = 0.003                                     # and presses this far into them
RACK_ELBOW = float(options.get('rackelbow', 0.06))      # the elbow is this far nearer the middle than the wrist
TRUNK = {}                                             # the trunk of this pose: 'front', level; 'spine'


def shrug(tag, part):
    """The arm starts from rest, and its shoulder comes forward and up under the bar: `part` of the whole way."""
    for name in ARM_BONES:
        PB[name + tag].matrix_basis = Matrix.Identity(4)
    update()
    if part <= 0.0:
        return
    at, was = head('clavicle.' + tag), head('upperarm01.' + tag)
    turn('clavicle.' + tag, (was - at).cross(TRUNK['front']), RACK_FORWARD * part)
    turn('clavicle.' + tag, (head('upperarm01.' + tag) - at).cross(TRUNK['spine']), RACK_UP * part)
    if options.get('debug'):
        gone = head('upperarm01.' + tag) - was
        print('SHRUG', tag, 'the collarbone is %.3f long; the shoulder joint went %.3f forward, %.3f up, %.3f to the middle'
              % ((was - at).length, gone.dot(TRUNK['front']), gone.dot(TRUNK['spine']), -gone.x * (1.0 if was.x > 0 else -1.0)), flush=True)


def lift_shoulder(tag, lift):
    """Opt-in arm key 'lift' (shrugs): the collarbone raises the shoulder joint `lift` metres up the spine before the arm is
    placed. Set from the collarbone's rest every time: in a loop the arm starts from the frame before."""
    PB['clavicle.' + tag].matrix_basis = Matrix.Identity(4)
    update()
    at, was = head('clavicle.' + tag), head('upperarm01.' + tag)
    bone = was - at
    rise = max(-1.0, min(1.0, bone.dot(TRUNK['spine']) / bone.length))
    angle = math.asin(max(-1.0, min(1.0, rise + lift / bone.length))) - math.asin(rise)
    turn('clavicle.' + tag, bone.cross(TRUNK['spine']), math.degrees(angle))
    if options.get('debug'):
        print('LIFT', tag, 'asked %.3f, the shoulder joint went %.3f up the spine' % (lift, (head('upperarm01.' + tag) - was).dot(TRUNK['spine'])), flush=True)


RETRACT_BACK = 0.35             # 'retract': share of the move that goes back off the chest (the rest: toward the spine)


def retract_shoulder(tag, retract, fresh):
    """Opt-in arm key 'retract' (issue 195, rows): the shoulder blade slides `retract` metres toward the spine (squeezed at
    the top of a row; negative: out and forward, stretched at the bottom). The shoulder01 bone (the blade: it carries the
    arm) is moved straight across the trunk toward the middle, and the collarbone turns about the line of the spine
    through its inner end so the joint also goes RETRACT_BACK of that off the chest; nothing goes up toward the head. Set
    from rest every time (`fresh`; after 'lift' the collarbone turns from there). Absent: nothing changes."""
    if fresh:
        PB['clavicle.' + tag].matrix_basis = Matrix.Identity(4)
    blade = PB['shoulder01.' + tag]
    basis = blade.matrix_basis.copy()
    basis.translation = Vector((0.0, 0.0, 0.0))     # in a loop the arm starts from the frame before: its slide is not kept
    blade.matrix_basis = basis
    update()
    spine = TRUNK['spine']
    chest = TRUNK['front'] - spine * TRUNK['front'].dot(spine)
    if chest.length < 1e-6:
        return
    chest = chest.normalized()
    at, was = head('clavicle.' + tag), head('upperarm01.' + tag)
    flat = (was - at) - spine * (was - at).dot(spine)
    ahead = max(-1.0, min(1.0, flat.dot(chest) / flat.length))
    angle = math.asin(max(-1.0, min(1.0, ahead - RETRACT_BACK * retract / flat.length))) - math.asin(ahead)
    turn('clavicle.' + tag, flat.cross(chest), math.degrees(angle))
    across = spine.cross(chest).normalized()
    inward = across * (-1.0 if head('upperarm01.' + tag).dot(across) > 0.0 else 1.0)
    blade.matrix = Matrix.Translation(inward * retract) @ blade.matrix
    update()
    if options.get('debug'):
        gone = head('upperarm01.' + tag) - was
        print('RETRACT', tag, 'asked %.3f, the shoulder joint went %.3f back, %.3f to the spine, %.3f toward the head' % (retract, -gone.dot(chest), -gone.x * (1.0 if was.x > 0 else -1.0), gone.dot(spine)), flush=True)


def under_bar(tag, rod, side):
    """A hand under a bar that lies on the front of the shoulders: the palm up, the fingers back over the shoulder, as flat as
    the wrist bends back (the forearm comes up to it from the elbow, which is in front)."""
    line = forearm_line(tag)
    line = line - rod * line.dot(rod)
    flat = -TRUNK['front'] * math.cos(math.radians(RACK_TILT)) + Z * math.sin(math.radians(RACK_TILT))
    flat = (flat - rod * flat.dot(rod)).normalized()
    normal = rod.cross(flat).normalized()
    if normal.dot(side) < 0:
        normal = -normal
    return flat, normal


def level_elbow(tag, wrist):
    """Where the elbow of an arm under a bar on the shoulders points: forward, and so that the elbow is as far to the side
    as the wrist is. The forearm then goes straight back from the elbow to the hand; it does not lean out or in."""
    at = head('upperarm01.' + tag)
    upper, lower = (head('lowerarm01.' + tag) - at).length, (head('wrist.' + tag) - head('lowerarm01.' + tag)).length
    reach = wrist - at
    distance = max(abs(upper - lower) + 0.004, min(reach.length, upper + lower - 0.003))
    d = reach.normalized()
    close = (upper * upper - lower * lower + distance * distance) / (2 * distance)
    high = math.sqrt(max(0.0, upper * upper - close * close))
    front = TRUNK['front']
    first = front * d.dot(Z) - Z * d.dot(front)                 # square to the reach, in the upright plane that goes forward
    if first.length < 1e-3:
        first = front.copy()
    first.normalize()
    # Of the two ways square to the reach, the one that goes down and forward: the elbow hangs below the line from the shoulder
    # to the hand. (Not "the one that goes forward": with the hand a little lower than the shoulder that one goes up, the
    # shoulder comes up with the elbow, the hand is lower still, and the arm stays upside down.)
    if first.dot(front * 0.4 - Z) < 0:
        first = -first
    second = d.cross(first).normalized()
    inward = -RACK_ELBOW if wrist.x > 0 else RACK_ELBOW
    aside = (d.x * (distance - close) + inward) / high if high > 1e-4 else 0.0
    share = max(-0.9, min(0.9, aside / second.x)) if abs(second.x) > 0.2 else 0.0
    return first * math.sqrt(1.0 - share * share) + second * share


def posed(name):
    """The points and the faces of a part as it is posed now, and how much of every point belongs to each segment of the body."""
    for part in PARTS:
        bpy.data.objects[part].hide_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    source = bpy.data.objects[name]
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    points = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('co', points)
    world = np.array(source.matrix_world)
    points = points.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
    faces = [p.vertices[:] for p in mesh.polygons]
    table = shares(name, mesh) if name == 'Athlete Body' else None
    bpy.data.meshes.remove(mesh)
    for part in PARTS:
        bpy.data.objects[part].hide_viewport = True
    return points.tolist(), faces, table


def columns(table, parts, sides=('.L', '.R')):
    return table[:, [SEGMENTS.index(part + side) for part in parts for side in sides]].sum(1) > 0.5


def off_skin(tree, point):
    """How far a point is outside a part of the body; below zero it is inside."""
    near, normal, _, gap = tree.find_nearest(point)
    return gap if (point - near).dot(normal) >= 0 else -gap


def rack_point(note=''):
    """Where a bar lies on the front of the shoulders of the model as it stands now, the arms as they are: it comes down
    onto the shoulders from in front and above, and stops where it touches them (or the chest, or the throat)."""
    points, faces, table = posed('Athlete Body')
    low = columns(table, ('lowerarm', 'hand'))
    tree = BVHTree.FromPolygons(points, [f for f in faces if not any(low[i] for i in f)])
    joint = (head('upperarm01.L') + head('upperarm01.R')) * 0.5
    joint.x = 0.0
    way = TRUNK['front'] * math.cos(math.radians(RACK_ANGLE)) + TRUNK['spine'] * math.sin(math.radians(RACK_ANGLE))
    way.x = 0.0
    way.normalize()

    def along(t):
        return [off_skin(tree, joint + way * t + X * (k * 0.015)) - BAR_RADIUS for k in range(-22, 23)]

    # from inside outward, to the first place where it is free: there is room for it under the chin and again in front of
    # the chin, and it lies under the chin
    free = 0.0
    while free < 0.30 and min(along(free)) < -RACK_PRESS:
        free += 0.004
    deep = max(0.0, free - 0.004)
    for _ in range(5):
        middle = (free + deep) * 0.5
        if min(along(middle)) >= -RACK_PRESS:
            free = middle
        else:
            deep = middle
    if options.get('debug'):
        hands = [min(off_skin(tree, Vector(points[i])) for i in np.nonzero(columns(table, ('hand',), (side,)))[0][::3]) for side in ('.L', '.R')]
        print('RACK the hands are %.3f %.3f off the body (below zero: in it)' % tuple(hands), flush=True)
        print('RACK', note, 'the bar is %.3f from the line of the shoulder joints (forward %.3f, up %.3f); off the body along it, every 3 cm from the middle:' % (free, -(way * free).y, (way * free).z),
              ' '.join('%.0f' % (v * 1000.0) for v in along(free)[22::2]), 'mm; shoulder joints at %.3f' % abs(head('upperarm01.L').x), flush=True)
    return joint + way * free


def wrist_bend(tag):
    """How far the hand is off the line of the forearm: forward or back, and to the side, degrees."""
    palm, along, _ = hand_frame(tag)
    line = forearm_line(tag)
    return (math.degrees(math.asin(max(-1.0, min(1.0, line.dot(palm))))),
            math.degrees(math.asin(max(-1.0, min(1.0, line.dot(palm.cross(along).normalized()))))))


def free_arm(tag, sign, shoulder, elbow, hand, pole, palm):
    """A hand that touches nothing. The arms of the model are not as long as the arms of the generator's figure, so the hand
    is not sent to the generator's point (the elbow would bend to make up the difference): the upper arm and the forearm take
    the generator's directions, and the hand ends up where the model's own lengths put it. The wrist stays straight."""
    up, fore = (elbow - shoulder).normalized(), (hand - elbow).normalized()
    length_up = (head('lowerarm01.' + tag) - head('upperarm01.' + tag)).length
    length_fore = (head('wrist.' + tag) - head('lowerarm01.' + tag)).length
    bend = up * length_up - (up * length_up + fore * length_fore) * 0.5
    if bend.length > 0.01:
        pole = bend
    def frame_of():
        line = forearm_line(tag)
        return line, (palm if abs(palm.dot(line)) < 0.95 else hand_frame(tag)[0])

    settle(tag, sign, lambda: head('upperarm01.' + tag) + up * length_up + fore * length_fore, pole, frame_of, bend=0.0)


WRIST_OVER_PALM = 0.024          # the joint of the wrist is this far behind the skin of the palm
HAND_OF_GENERATOR = 0.010        # and the generator gives the middle of its own, thinner, hand


HELD = []                        # what the hands hold in this pose: a point of the handle and its line
FIST = 0.096                     # two fists of the model side by side on one bar: their middles are this far apart


def apart(arms, joints):
    """Two hands on one short handle: the generator's figure has narrower hands and puts them closer than the model's fists
    can be. Returns how far each hand moves along the handle."""
    if not (arms['r'].get('grip') and arms['l'].get('grip')):
        return {'r': Vector(), 'l': Vector()}
    rod = B(arms['r']['grip'][0]).normalized()
    between = P(joints['l']['hand']) - P(joints['r']['hand'])
    along = between.dot(rod)
    if (between - rod * along).length > 0.05 or abs(along) >= FIST or abs(rod.dot(B(arms['l']['grip'][0]).normalized())) < 0.95:
        return {'r': Vector(), 'l': Vector()}
    step = rod * (1.0 if along >= 0 else -1.0) * (FIST - abs(along)) * 0.5
    return {'r': -step, 'l': step}


def arm(tag, sign, rig_arm, rig_joints, grip=None, shift=None, bars=None, plate=None):
    shoulder, elbow, hand = P(rig_joints['shoulder']), P(rig_joints['elbow']), P(rig_joints['hand'])
    if rig_arm.get('turn_limit') is not None:                     # opt-in, see TURN_LIMIT
        TURN_LIMIT[tag] = float(rig_arm['turn_limit'])
    else:
        TURN_LIMIT.pop(tag, None)
    if rig_arm.get('via'):                                        # opt-in, see VIA
        VIA[tag] = [B(way).normalized() for way in rig_arm['via']]
    else:
        VIA.pop(tag, None)
    if shift is not None:
        hand = hand + shift
    # Where the elbow goes: where the generator has it. An arm that is straight in the generator does not say, so there the
    # elbow goes back and a little out; between the two the one turns into the other evenly (in a loop a sudden change
    # from one frame to the next would throw the elbow across).
    pole, usual = elbow - (shoulder + hand) * 0.5, Vector((sign * 0.3, 0.4, -1.0)).normalized()
    share = max(0.0, min(1.0, (pole.length - 0.03) / 0.03))
    share = share * share * (3.0 - 2.0 * share)
    pole = pole.normalized() * share + usual * (1.0 - share) if pole.length > 1e-6 else usual
    if rig_arm.get('planted'):
        # A hand that stands on the floor stands where the pose has it, and its elbow looks where the pose says. (The arm of
        # the generator's figure hangs from another shoulder: where the arm of the model is straight, that one does not get
        # to the floor, and its hand would be drawn over the floor.)
        hand = P(rig_arm['hand']) + (shift if shift is not None else Vector())
        pole = B(rig_arm['pole']).normalized()
    elif rig_arm.get('placed'):
        # A hand the pose has placed from the model's own shoulder with the model's reach (the arms are the movers: a
        # press, a fly): it goes to that point and holds the thing there, not where the generator's longer arm from its
        # other shoulder ends; its elbow looks where the pose's pole says.
        hand = P(rig_arm['hand']) + (shift if shift is not None else Vector())
        pole = B(rig_arm['pole']).normalized()
    if plate is not None and not grip:
        # the hand goes to the rim of the plate, not to where the generator has it, and the arm bends more than the
        # generator's: its elbow says nothing here
        # Where the elbow of that arm goes. Before the body and beside it: back, down and a little out. An arm that reaches
        # back behind the body turns that way with the arm: the fold of its elbow goes on looking forward, as on an arm that
        # hangs, so the elbow is behind the line of the arm and above it. (Down and back there is in front of the line: the
        # whole arm was turned half a turn about itself to get its elbow there, and drawn as a wrung band.)
        reach = (hand - shoulder).normalized()
        behind = max(0.0, min(1.0, (reach.y - 0.10) / 0.25))
        behind = behind * behind * (3.0 - 2.0 * behind)
        turned = X.cross(reach)
        turned = turned.normalized() + Vector((sign * 0.3, 0.0, 0.0)) if turned.length > 0.2 else usual
        pinch(tag, sign, usual * (1.0 - behind) + turned * behind, plate, elbow.z + 0.12, bool(rig_arm.get('straight')))
        return
    if not grip and rig_arm.get('palm') and rig_arm.get('fingers') and not rig_arm.get('open'):
        # an open hand that the generator lays on a bar holds the bar: nobody keeps a loaded bar in place with a flat palm
        for centre, half in bars or ():
            along = (hand - centre).dot(X)
            if abs(along) < half and (off_axis(hand, centre, X)).length < 0.07:
                grip, hand = 'bar', centre + X * along
                rod, back = X.copy(), -B(rig_arm['palm']).normalized()
    if grip:
        if grip != 'bar':
            rod, back = B(grip[0]).normalized(), B(grip[1]).normalized()
        palm = (-back - rod * (-back).dot(rod)).normalized()
        gather(tag)
        if rig_arm.get('lift') is not None:
            lift_shoulder(tag, rig_arm['lift'])
        if rig_arm.get('retract') is not None:
            retract_shoulder(tag, rig_arm['retract'], rig_arm.get('lift') is None)

        carried = abs(rod.dot(X)) > 0.9 and hand.z > elbow.z + 0.08          # a bar across the body, held from below: on the shoulders
        rack = rig_arm.get('rack')
        if rack is None:
            settle(tag, sign, lambda: hand - (bar_in_hand(tag) - head('wrist.' + tag)), pole, lambda: along_forearm(tag, rod, palm, carried),
                   bend=45.0, rounds=4, search=(-20.0, 20.0, -40.0, 40.0, -60.0, 60.0), elbow_height=elbow.z, strain_costs=2.0)
        else:
            # A bar that lies on the front of the shoulders, or is on its way there (`rack`: how much of the way, 0..1). The
            # pose says where the elbows go, frame by frame: nothing is tried round it and nothing is taken from the loop.
            part, given = max(0.0, min(1.0, rack)), pole.copy()

            def toward(wrist):
                return given if part <= 0.0 else (given * (1.0 - part) + level_elbow(tag, wrist) * part).normalized()

            def lies():
                along, normal = hold_forearm(tag, rod, palm, rig_arm['grip_hold'], hand) if rig_arm.get('grip_hold') is not None else \
                    along_forearm(tag, rod, palm, carried)                    # opt-in, see GRIP_HOLD
                if rig_arm.get('hold_flex'):                                  # opt-in, see GRIP_SKIN ('hold_flex')
                    r = Matrix.Rotation(math.radians(rig_arm['hold_flex']), 3, rod.normalized())
                    along, normal = r @ along, r @ normal
                if part <= 0.0:
                    return along, normal
                flat, up = under_bar(tag, rod, palm)
                if part >= 1.0:
                    return flat, up
                along = (along * (1.0 - part) + flat * part).normalized()
                normal = normal * (1.0 - part) + up * part
                return along, (normal - along * normal.dot(along)).normalized()

            shrug(tag, part)
            if rig_arm.get('rack_lift') is not None:
                # opt-in (issue 188, underhand pulldown from rest): shrug() reset the collarbone, so 'lift' cannot act here;
                # the collarbone raises the shoulder joint after it (lift_shoulder sets it from rest: use with rack 0)
                lift_shoulder(tag, rig_arm['rack_lift'])
            thick = float(rig_arm.get('grip_radius') or 0.0)          # opt-in, see GRIP_RADIUS
            held = (lambda: bar_in_hand(tag) + grip_frame(tag)[0] * (thick - BAR_RADIUS)) if thick else (lambda: bar_in_hand(tag))
            settle(tag, sign, lambda: hand - (held() - head('wrist.' + tag)), toward, lies, bend=45.0 + (RACK_WRIST - 45.0) * part,
                   rounds=6, elbow_height=elbow.z, strain_costs=2.0, fixed=True)
        if rig_arm.get('grip_radius'):                                 # opt-in, see GRIP_RADIUS
            thick_close(tag, rig_arm, hand, rod)
        elif rig_arm.get('grip_hold') is not None:                     # opt-in, see GRIP_HOLD
            hold_close(tag, rig_arm['grip_hold'], hand, rod)
        else:
            close_hand(tag, hand, rod)
        HELD.append((hand.copy(), rod.copy(), tag))
        if options.get('debug'):
            show_hand(tag, hand, rod)
            fmt = lambda v: '(%.3f %.3f %.3f)' % tuple(v)
            print('ARM', tag, 'shoulder', fmt(head('upperarm01.' + tag)), 'elbow', fmt(head('lowerarm01.' + tag)), 'wrist', fmt(head('wrist.' + tag)), 'bar', fmt(hand),
                  'generator: shoulder', fmt(shoulder), 'elbow', fmt(elbow), 'pole', fmt(pole), 'lengths %.3f %.3f' % ((head('lowerarm01.' + tag) - head('upperarm01.' + tag)).length, (head('wrist.' + tag) - head('lowerarm01.' + tag)).length), flush=True)
        print('WRIST', tag, 'bar', 'bend %.0f side %.0f' % wrist_bend(tag), flush=True)
    elif rig_arm.get('palm'):
        palm = B(rig_arm['palm']).normalized()
        fingers(tag, sign, 28.0 * rig_arm.get('curl', 0.3), rig_arm.get('thumb', 8.0), together=rig_arm.get('together', 0.85))
        if rig_arm.get('fingers'):
            along = B(rig_arm['fingers']).normalized()
            along = (along - palm * along.dot(palm)).normalized()
            wrist = hand - along * 0.045 - palm * (WRIST_OVER_PALM - HAND_OF_GENERATOR)
            settle(tag, sign, lambda: wrist, pole, lambda: (along, palm), bend=75.0,
                   search=(-20.0, 20.0, -40.0, 40.0, -60.0, 60.0, -80.0, 80.0, -100.0, 100.0), elbow_height=elbow.z,
                   fixed=bool(rig_arm.get('fixed_elbow')))     # opt-in (195): the elbow where the pose's pole has it, no choice
            if rig_arm.get('thumb_at'):
                thumb_to(tag, P(rig_arm['thumb_at']) + (shift if shift is not None else Vector()))
        else:
            free_arm(tag, sign, shoulder, elbow, hand, pole, palm)
    else:
        fingers(tag, sign, 26.0, 10.0)
        free_arm(tag, sign, shoulder, elbow, hand, pole, Vector((-sign, 0.0, 0.0)))


# ---------------------------------------------------------------------------------------------- supports and weights
MADE, SUPPORTS, BAKED = [], [], []
ARM_OF_GENERATOR = 0.29 + 0.26
ARM_OF_MODEL = sum((Vector(BONES[b + '.R'].head_local) - Vector(BONES[a + '.R'].head_local)).length
                   for a, b in (('upperarm01', 'lowerarm01'), ('lowerarm01', 'wrist')))
ARM_BONES_ALL = [b.name for b in BONES if b.name.startswith(('clavicle', 'shoulder01', 'upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal'))]


def where(item, key):
    """A point of a weight, moved with the weight."""
    return P(item[key]) + item.get('_move', Vector())


def hang(phase, pose, joints):
    """A weight that hangs from the hands (a bar in a deadlift, a kettlebell, dumbbells at the sides). The generator holds it
    on arms that are straight or nearly so. The arm of the model with its hand is not the length of the generator's arm, so
    with the weight left in its place the elbows of the model bend more, or less, than the generator's. The weight is moved
    along the line from the shoulder to the hand to where the arm is as straight as the generator has it; both hands on
    one bar move it together. Called with the arms already posed once. Returns how far each hand moves."""
    moves = {}
    for side, tag, sign in SIDES:
        if not pose['arms'][side].get('grip') or pose['arms'][side].get('placed'):
            continue                                # (a hand placed from the model's shoulder is where it should be)
        g = joints[side]
        straight = (Vector(g['hand']) - Vector(g['shoulder'])).length / ARM_OF_GENERATOR
        shoulder, hand = head('upperarm01.' + tag), P(g['hand'])
        # 'hang': the pose itself says how much of this it wants (a bar that is thrown up from straight arms and caught on
        # bent ones: all of it while the arms are straight, less and less as they bend, so that the bar does not jump)
        share = pose['arms'][side].get('hang')
        if share is not None and share <= 0.0:
            continue
        if share is None and (straight < 0.85 or ((hand - shoulder).z > -0.25 and not pose['arms'][side].get('straight'))):
            continue                                # an arm bent on purpose, or a hand that is not below its shoulder
        held = [at for at, rod, who in HELD if who == tag]
        if not held:
            continue
        reach = (held[0] - head('wrist.' + tag)).dot(forearm_line(tag))          # from the wrist to the middle of the grip
        to = hand - shoulder
        # (what hangs is held on straight arms: a bend of the elbow that the generator leaves there is not kept)
        moves[side] = to.normalized() * (min(1.0, max(straight, 0.985)) * (ARM_OF_MODEL + reach) - to.length) * (1.0 if share is None else share)
    if not moves:
        return {}
    result = {}
    taken = set()
    for item in phase['props']:
        kind = item['kind']
        if kind == 'bar':
            sides = [side for side in moves if off_axis(P(joints[side]['hand']), P(item['centre']), X).length < 0.06]
            low = item['radius'] * S - P(item['centre']).z if item['radius'] else None
        elif kind == 'kettlebell':
            sides = [side for side in moves if (P(joints[side]['hand']) - P(item['handle'])).length < 0.16]
            low = 0.25 - P(item['handle']).z
        elif kind == 'dumbbell':
            sides = [side for side in moves if (P(joints[side]['hand']) - P(item['at'])).length < 0.09]
            low = 0.052 - P(item['at']).z
        else:
            continue
        sides = [side for side in sides if side not in taken]
        if not sides:
            continue
        move = sum((moves[side] for side in sides), Vector()) / len(sides)
        if kind != 'dumbbell':
            move.x = 0.0                            # a bar does not slide along itself
        if item.get('smith'):
            move.y = 0.0                            # and the bar of a Smith machine only goes up and down its rods
        if low is not None:
            move.z = max(move.z, min(0.0, low))     # and does not go into the floor
        item['_move'] = move
        for side in sides:
            result[side] = move
            taken.add(side)
    if options.get('debug'):
        print('HANG', {side: tuple(round(v, 3) for v in move) for side, move in result.items()}, flush=True)
    return result


def clear_props():
    for ob in MADE:
        bpy.data.objects.remove(ob, do_unlink=True)
    MADE.clear()
    SUPPORTS.clear()
    for ob in BAKED:
        mesh = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.meshes.remove(mesh)
    BAKED.clear()
    for name in PARTS:
        bpy.data.objects[name].hide_render = False


def material(name, colour, metallic=0.0, rough=0.7):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = (*colour, 1.0)
        shader.inputs['Metallic'].default_value, shader.inputs['Roughness'].default_value = metallic, rough
    return mat


def box_matrix(centre, along, across, normal):
    m = Matrix((along, across, normal)).transposed().to_4x4()
    if m.to_3x3().determinant() < 0:
        m = Matrix((along, across, -normal)).transposed().to_4x4()
    m.translation = centre
    return m


def solid(kind, matrix=None, **kw):
    mesh = bpy.data.meshes.new('prop')
    bm = bmesh.new()
    if kind == 'cube':
        bmesh.ops.create_cube(bm, size=2.0)
    elif kind == 'cylinder':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=kw.get('segments', 32), radius1=kw['radius'], radius2=kw['radius'], depth=kw['depth'])
    elif kind == 'sphere':
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=kw['radius'])
    for f in bm.faces:
        f.smooth = kind != 'cube'
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(kw.get('mat') or material('Support', (0.05, 0.05, 0.055)))
    ob = bpy.data.objects.new('prop', mesh)
    scene.collection.objects.link(ob)
    if matrix is not None:
        ob.matrix_world = matrix
    MADE.append(ob)
    return ob


def rod_between(a, b, radius, mat):
    axis = b - a
    m = Z.rotation_difference(axis.normalized()).to_matrix().to_4x4()
    m.translation = (a + b) * 0.5
    return solid('cylinder', m, radius=radius, depth=axis.length, mat=mat)


FULL = [False]                   # the poses file has the whole equipment as shapes: the weights are drawn from them


def tone(r, g, b):
    return tuple(((c / 255.0 + 0.055) / 1.055) ** 2.4 for c in (r, g, b))


# the materials of the generator: colour (as in its light theme), metal, roughness
MATERIALS = {'frame': (tone(150, 152, 155), 0.35, 0.5), 'pad': (tone(40, 41, 43), 0.0, 0.55), 'prop': (tone(112, 114, 118), 0.2, 0.55),
             'stack': (tone(72, 74, 76), 0.4, 0.5), 'band': (tone(70, 120, 180), 0.0, 0.6), 'plate': (tone(54, 55, 53), 0.2, 0.6),
             'plate_face': (tone(80, 81, 78), 0.2, 0.6), 'knurl': (tone(132, 134, 134), 0.6, 0.6), 'steel': (tone(176, 178, 178), 0.8, 0.35)}


def stuff(name):
    colour, metal, rough = MATERIALS.get(name, MATERIALS['prop'])
    return material('Kit ' + name, colour, metal, rough)


def brick(centre, axes, round=0.0, mat=None):
    """A block with softened edges: its middle and three half-axis vectors."""
    mesh = bpy.data.meshes.new('prop')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co = centre + axes[0] * v.co.x + axes[1] * v.co.y + axes[2] * v.co.z
    least = min(axis.length for axis in axes)
    if round > 0.0005 and least > 0.001:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(round, least * 0.8), segments=3, profile=0.5, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat or material('Support', (0.05, 0.05, 0.055)))
    ob = bpy.data.objects.new('prop', mesh)
    scene.collection.objects.link(ob)
    MADE.append(ob)
    return ob


def sausage(points, mat):
    """Balls along a line with a cone between every two of them."""
    for (a, ra), (b, rb) in zip(points[:-1], points[1:]):
        axis = b - a
        if axis.length < 1e-5:
            continue
        mesh = bpy.data.meshes.new('prop')
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=ra, radius2=rb, depth=axis.length)
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        ob = bpy.data.objects.new('prop', mesh)
        scene.collection.objects.link(ob)
        m = Z.rotation_difference(axis.normalized()).to_matrix().to_4x4()
        m.translation = (a + b) * 0.5
        ob.matrix_world = m
        MADE.append(ob)
    for at, radius in points:
        solid('sphere', Matrix.Translation(at), radius=radius, mat=mat)


def machines(phase):
    """Everything of the equipment that is not built in props(): the frames, and the weights with their moves."""
    items = phase['props']
    for shape in phase.get('shapes') or ():
        item = items[shape['prop']] if shape.get('prop') is not None else None
        kind = item['kind'] if item else None
        if kind in ('pad', 'box', 'slab', 'kettlebell', 'bosu'):
            continue                                  # fitted to the model in props()
        turn_to = Matrix.Identity(4)
        if item is not None and '_move' in item:
            if not item.get('smith') or shape.get('rides'):       # the frame of a Smith machine stays where it is
                turn_to = Matrix.Translation(item['_move'])
        elif item is not None and '_seat' in item:
            was, now = B(item['normal']).normalized(), item['_seat'][2]
            if was.dot(now) < 0:
                was = -was
            turn_to = Matrix.Translation(item['_seat'][1]) @ was.rotation_difference(now).to_matrix().to_4x4() @ Matrix.Translation(-P(item['centre']))
        mat = stuff(shape['mat'])
        made = len(MADE)
        if shape['type'] == 'tube':
            a, b = P(shape['a']), P(shape['b'])
            if (b - a).length > 1e-5:
                rod_between(a, b, shape['r'] * S, mat)
        elif shape['type'] == 'block':
            brick(P(shape['centre']), [B(axis) * S for axis in shape['axes']], shape['round'] * S, mat)
        elif shape['type'] == 'chain':
            sausage([(P(point), radius * S) for point, radius in shape['points']], mat)
        elif shape['type'] == 'solid':
            for part in shape['parts']:
                m = Matrix([B(axis) * S for axis in part[1:4]]).transposed().to_4x4()
                m.translation = P(part[0])
                solid('sphere', m, radius=1.0, mat=mat)
        for ob in MADE[made:]:
            ob.matrix_world = turn_to @ ob.matrix_world


def props(items):
    steel, iron, frame_mat = material('Bar steel', (0.2, 0.2, 0.21), 0.7, 0.45), material('Plates', (0.03, 0.03, 0.03), 0.2, 0.6), material('Frame', (0.2, 0.2, 0.21), 0.3, 0.6)
    boxes = []
    WEIGHTS.clear()
    for item in items:
        kind = item['kind']
        if kind == 'bar':
            centre = where(item, 'centre')
            WEIGHTS.append(('bar', centre - X * item['half'] * S, centre + X * item['half'] * S, 0.014 * S, item['radius'] * S or 0.025 * S, item['plate_at'] * S))
        elif kind == 'dumbbell':
            at, axis = where(item, 'at'), B(item['axis']).normalized()
            WEIGHTS.append(('dumbbell', at - axis * 0.128 * S, at + axis * 0.128 * S, 0.013 * S, 0.05 * S, 0.07 * S))
        if FULL[0] and kind in ('bar', 'dumbbell', 'disc', 'blob'):
            continue
        if kind == 'pad':
            a, b = P(item['a']), P(item['b'])
            along = (b - a) * 0.5
            unit = along.normalized()
            normal = unit.cross(X).normalized()
            boxes.append((0, box_matrix((a + b) * 0.5, unit * (along.length + item['thickness']), X * (item['half_width'] * S + item['thickness']), normal * item['thickness']), 'pad'))
        elif kind == 'box':
            low, high = P(item['low']), P(item['high'])
            half = (high - low) * 0.5
            boxes.append((1 if item.get('colour') != 'pad' else 0, box_matrix((low + high) * 0.5, X * abs(half.x), Y * abs(half.y), Z * abs(half.z)), item.get('colour') or 'prop'))
        elif kind == 'slab':
            p = [P(q) for q in item['points']]
            along, across = (p[2] - p[0]) * 0.5, (p[1] - p[0]) * 0.5
            normal = along.cross(across).normalized() * max(item['thick'], 0.008)
            boxes.append((2, box_matrix(sum(p, Vector()) / len(p), along, across, normal), item.get('colour') or 'prop'))
        elif kind == 'bar':
            centre = where(item, 'centre')
            rod_between(centre - X * item['half'] * S, centre + X * item['half'] * S, 0.014, steel)
            if item['radius']:
                for sign in (1.0, -1.0):
                    at = centre + X * sign * (item['plate_at'] + 0.06) * S
                    rod_between(at - X * 0.05, at + X * 0.05, item['radius'] * S, iron)
        elif kind == 'dumbbell':
            at, axis = where(item, 'at'), B(item['axis']).normalized()
            rod_between(at - axis * 0.09, at + axis * 0.09, 0.014, steel)
            for sign in (1.0, -1.0):
                rod_between(at + axis * sign * 0.075, at + axis * sign * 0.13, 0.052, iron)
        elif kind == 'kettlebell':
            handle = where(item, 'handle')
            up = B(item['up']).normalized() if item.get('up') else Z.copy()      # from the ball to the handle: a bell may lie back
            # hands that hold the kettlebell by its horns (the upright sides of the handle): the horns are where the hands are
            half, deep = 0.1, 0.155
            for at, rod, _ in HELD:
                if (at - handle).length < 0.16 and abs(rod.dot(X)) < 0.5:
                    half, deep = max(0.05, abs((at - handle).dot(X))), 0.175       # room for a hand between the handle and the ball
            ball = solid('sphere', Matrix.Translation(handle - up * deep), radius=0.095, mat=iron)
            rod_between(handle - X * half, handle + X * half, BAR_RADIUS, iron)
            for sign in (1.0, -1.0):
                solid('sphere', Matrix.Translation(handle + X * sign * half), radius=BAR_RADIUS, mat=iron)
                rod_between(handle + X * sign * half, handle + X * sign * min(half, 0.07) - up * (deep - 0.07), BAR_RADIUS, iron)
        elif kind == 'disc':
            centre, normal = P(item['centre']), B(item['normal']).normalized()
            if '_seat' in item:
                centre, normal = item['_seat'][1], item['_seat'][2]
            rod_between(centre - normal * item['thick'] * 0.5, centre + normal * item['thick'] * 0.5, item['radius'] * S, iron)
        elif kind == 'bosu':
            centre = P(item['centre'])
            dome = solid('sphere', Matrix.Translation(centre + Z * 0.035) @ Matrix.Diagonal((0.31, 0.31, 0.16, 1.0)), radius=1.0, mat=material('Dome', (0.1, 0.25, 0.5)))
            rod_between(centre, centre + Z * 0.035, 0.33, iron)
        elif kind == 'blob':
            centres = [P(c) for c, r in item['spheres']]
            radius = item['spheres'][0][1]
            if len(centres) == 2:
                rod_between(centres[0], centres[1], radius, material('Support', (0.05, 0.05, 0.055)))
    # the cushions and the benches hold the body up: the first three become supports the body leans on
    update()
    middle = (head('spine02') + head('root')) * 0.5
    for _, matrix, colour in boxes:
        axes = [Vector(matrix.col[k][:3]) for k in range(3)]
        centre = matrix.translation.copy()
        thin = min(range(3), key=lambda k: axes[k].length)
        if axes[thin].length < 0.06:
            # A seat ends before the hollow of the knee. The generator's seat was cut for the generator's figure; where a shin of
            # the model goes down past the edge of a cushion, the cushion is cut back to leave room for the calf.
            normal = axes[thin].normalized()
            for _, tag, _ in SIDES:
                knee, ankle = head('lowerleg01.' + tag) - centre, head('foot.' + tag) - centre
                if knee.dot(normal) * ankle.dot(normal) > 0 or abs(ankle.dot(normal)) < axes[thin].length:
                    continue                                 # the shin does not pass the plane of the cushion
                for k in range(3):
                    if k == thin:
                        continue
                    other = 3 - k - thin
                    if abs(knee.dot(axes[other].normalized())) > axes[other].length + 0.05:
                        continue
                    unit, half = axes[k].normalized(), axes[k].length
                    at = knee.dot(unit)
                    way = 1.0 if at >= 0 else -1.0
                    edge = abs(at) - 0.085
                    if half - 0.3 < edge < half and edge > -half + 0.1:
                        centre = centre + unit * way * (edge - half) * 0.5
                        axes[k] = unit * (half + edge) * 0.5
            matrix = box_matrix(centre, axes[0], axes[1], axes[2])
        if FULL[0]:
            brick(centre, axes, min(0.02, 0.8 * min(axis.length for axis in axes)), stuff(colour))
        else:
            solid('cube', matrix)
        if axes[thin].length < 0.06:
            SUPPORTS.append((centre, [axes[k] for k in range(3) if k != thin] + [axes[thin]], True))
        else:
            SUPPORTS.append((centre, axes, False))


SEGMENTS = ('head', 'chest', 'pelvis', 'upperarm.L', 'upperarm.R', 'lowerarm.L', 'lowerarm.R', 'hand.L', 'hand.R',
            'upperleg.L', 'upperleg.R', 'lowerleg.L', 'lowerleg.R', 'foot.L', 'foot.R')
SHARES = {}


def segment_of(bone):
    stem, _, side = bone.partition('.')
    side = '.' + side if side in ('L', 'R') else ''
    for prefix, name in (('upperarm', 'upperarm'), ('lowerarm', 'lowerarm'), ('wrist', 'hand'), ('finger', 'hand'),
                         ('metacarpal', 'hand'), ('upperleg', 'upperleg'), ('lowerleg', 'lowerleg'), ('foot', 'foot'), ('toe', 'foot')):
        if stem.startswith(prefix):
            return name + (side or '.L')
    if stem.startswith(('root', 'pelvis', 'spine05', 'spine04')):
        return 'pelvis'
    if stem.startswith(('spine', 'breast', 'clavicle', 'shoulder')):
        return 'chest'
    return 'head'


def shares(name, mesh):
    """How much of every vertex belongs to each segment of the body (from the weights of the bones)."""
    key = (name, len(mesh.vertices))
    if key not in SHARES:
        column = {g.index: SEGMENTS.index(segment_of(g.name)) for g in bpy.data.objects[name].vertex_groups
                  if g.name in BONES}
        table = np.zeros((len(mesh.vertices), len(SEGMENTS)), dtype=np.float32)
        for v in mesh.vertices:
            for g in v.groups:
                c = column.get(g.group)
                if c is not None:
                    table[v.index, c] += g.weight
        total = table.sum(1, keepdims=True)
        table /= np.where(total > 1e-6, total, 1.0)
        SHARES[key] = table
    return SHARES[key]


def lean_on(points, table):
    """Points that are inside a support come out of it.

    A cushion, a mat or a plate is thin, and every segment of the body is on one side of it: the side where the middle of
    the segment is. What has sunk into the plate comes out on that side, so a thigh comes up out of a seat and a shin that
    is bent under the same seat stays under it. A bench or a block is thick: what is inside it leaves through the nearest
    face. The push of a vertex is the mean of the pushes of its segments, so there is no step between two segments, and no
    vertex is carried further than flesh gives way."""
    moved = np.zeros_like(points)
    owner = table.argmax(1)
    for centre, axes, thin in SUPPORTS:
        c = np.array(centre)
        size = np.array([axis.length for axis in axes])
        unit = np.array([list(axis.normalized()) for axis in axes])
        local = (points - c) @ unit.T                                  # along each axis, metres
        if thin:
            across = (np.abs(local[:, :2]) < size[:2]).all(1)
            near = across & (np.abs(local[:, 2]) < size[2] + 0.3)
            if not near.any():
                continue
            for index, segment in enumerate(SEGMENTS):
                mine = owner == index
                if not (mine & near).any():
                    continue
                side = 1.0 if np.median(local[mine, 2]) >= 0 else -1.0
                give = 0.04 if segment.startswith('hand') else 0.22
                sunk = size[2] - side * local[:, 2]                      # how far under the face of that side
                take = across & (sunk > 0) & (sunk < give + 2 * size[2]) & (table[:, index] > 0)
                if take.any():
                    edge = np.clip((size[:2] - np.abs(local[take, :2])) / 0.04, 0.0, 1.0).min(1)
                    edge = edge * edge * (3.0 - 2.0 * edge)
                    moved[take] += np.outer(table[take, index] * side * sunk[take] * edge, unit[2])
        else:
            inside = (np.abs(local) < size - 1e-5).all(1)
            if not inside.any():
                continue
            q = local[inside]
            depth = size - np.abs(q)                                    # how far to the nearer face along each axis
            axis = depth.argmin(1)
            rows = np.arange(len(q))
            step = np.zeros_like(q)
            step[rows, axis] = np.sign(q[rows, axis] + 1e-12) * depth[rows, axis]
            hand = table[inside][:, [SEGMENTS.index('hand.L'), SEGMENTS.index('hand.R')]].sum(1)
            step[(depth[rows, axis] > 0.22 - 0.18 * hand)] = 0.0
            moved[inside] += step @ unit
    return points + moved


def rest_report(points, table):
    """How the body lies on every support, before the flesh gives way: for the trunk and for the thighs, how far the
    nearest point is from the face of the support (below zero: that far inside it)."""
    groups = {'trunk': table[:, SEGMENTS.index('chest')] + table[:, SEGMENTS.index('pelvis')] > 0.6,
              'thighs': table[:, SEGMENTS.index('upperleg.L')] + table[:, SEGMENTS.index('upperleg.R')] > 0.6,
              'shins': table[:, SEGMENTS.index('lowerleg.L')] + table[:, SEGMENTS.index('lowerleg.R')] > 0.6,
              'head': table[:, SEGMENTS.index('head')] > 0.6}
    for number, (centre, axes, thin) in enumerate(SUPPORTS):
        size = np.array([axis.length for axis in axes])
        unit = np.array([list(axis.normalized()) for axis in axes])
        local = (points - np.array(centre)) @ unit.T
        out = (np.abs(local) - size).max(1)                             # outside the box by this much (inside: below zero)
        words = []
        for name, mine in groups.items():
            if mine.any() and out[mine].min() < 0.25:
                index = np.nonzero(mine)[0][out[mine].argmin()]
                words.append('%s %.3f at %s' % (name, out[index], ' '.join('%.2f' % v for v in points[index])))
        print('REST', number, 'thin' if thin else 'thick', 'middle %s' % ' '.join('%.2f' % v for v in centre), '|', '; '.join(words), flush=True)


WEIGHTS = []                     # (kind, a, b, radius of the middle, radius of the ends, length of the middle) of this pose, for rest=1


def contact_report(points, table):
    """With rest=1: how far every bar and dumbbell is from the skin of every part of the body but the hands (below zero:
    that far in it), so that a bar laid on the chest is set from a number, not by eye."""
    hands = table[:, SEGMENTS.index('hand.L')] + table[:, SEGMENTS.index('hand.R')] > 0.3
    for kind, a, b, middle, ends, inner in WEIGHTS:
        a, b = np.array(a), np.array(b)
        line = b - a
        size = np.linalg.norm(line)
        unit = line / size
        along = np.clip((points - a) @ unit, 0.0, size)
        off = np.linalg.norm(points - (a + np.outer(along, unit)), axis=1)
        radius = np.where(np.abs(along - size / 2) <= inner, middle, ends)
        gap = off - radius
        words = []
        for name in ('head', 'chest', 'pelvis', 'upperarm', 'lowerarm', 'upperleg'):
            mine = (sum(table[:, SEGMENTS.index(s)] for s in SEGMENTS if s.split('.')[0] == name) > 0.6) & ~hands
            if mine.any() and gap[mine].min() < 0.15:
                index = np.nonzero(mine)[0][gap[mine].argmin()]
                words.append('%s %.3f at %s' % (name, gap[index], ' '.join('%.2f' % v for v in points[index])))
        print('CONTACT', kind, '|', '; '.join(words), flush=True)


def floor_report(points, table, world):
    """How low every part of the body is over the floor (below zero: that far in it), with rest=1."""
    where = points @ world[:3, :3].T + world[:3, 3]
    words = []
    for name in SEGMENTS:
        mine = table[:, SEGMENTS.index(name)] > 0.6
        if mine.any() and where[mine, 2].min() < 0.2:
            index = np.nonzero(mine)[0][where[mine, 2].argmin()]
            words.append('%s %.3f at %s' % (name, where[index, 2], ' '.join('%.2f' % v for v in where[index])))
    print('FLOOR', '; '.join(words), flush=True)


def drape(points, table, skin, outer):
    """The legs of the shorts are wide, and a skeleton carries them round a thigh like a hoop. Cloth has weight: on the
    upper side of a thigh it lies on the skin, under the thigh it hangs. Every point of a leg of the shorts that is over the
    thigh comes down to the skin (a few millimetres off it); the more a point is to the side or underneath, the less it moves."""
    thigh = table[:, SEGMENTS.index('upperleg.L')] + table[:, SEGMENTS.index('upperleg.R')]
    for index in np.nonzero(thigh > 0.25)[0]:
        lay = 0.008 if index < outer else 0.004             # the outer wall of the cloth and its inner wall
        point = Vector(points[index])
        near, normal, _, gap = skin.find_nearest(point, 0.12)
        if near is None or gap <= lay:
            continue
        away = (point - near) / gap
        if away.dot(normal) < 0.6:
            continue                                         # inside the body, or past the edge of the skin: not for here
        over = max(0.0, min(1.0, (away.z + 0.15) / 0.6))    # 1 on top of the thigh, 0 from a little under its side
        share = over * over * (3.0 - 2.0 * over) * min(1.0, (thigh[index] - 0.25) / 0.5)
        points[index] = point - away * (gap - lay) * share
    return points


# Opt-in (arm key 'fill', 0..1, per arm and per phase): the shoulder of that arm is deformed so that it keeps its volume.
# The body blends its bones plainly outside the twist of the arms (linear blend skinning). With the arm overhead and the
# upper arm swung ~90 deg against the shoulder blade (dead hang, underhand / parallel grip, rings, one arm, cable
# pullover) that plain blend collapses the deltoid and the back of the armpit, and from behind the arm joins the trunk
# through a thin neck. Here a third armature deformation keeps the volume (dual quaternions) and is mixed in over the
# shoulder: the weights of shoulder01 + upperarm01 + half the collarbone, times FILL_GAIN, capped at 1, times 'fill'.
# It works on the same input as the plain blend (multi modifier, right after it); the twist zone keeps its own.
# 'fill' above 1 (up to 2) also swells the back of the armpit (the verts the upper arm shares with the trunk) outward
# along the normal by (fill - 1) * FILL_SWELL, before the joint smoothing (twist zone left out); for a forward-raised
# arm (cable pullover) where the volume-keeping blend alone leaves a notch under the arm. The amount is the module's
# (review 195: fill 1 is right for the wide grip, too much for the narrow / underhand hang: see W/w-195-S/STATE.md).
# Without the key nothing is added and the body deforms exactly as before.
FILL_GAIN = 1.5
FILL_SWELL = 0.02                # m at fill 2
FILL_ZONE = {}                   # tag: (vertex indices, base weights, vertex indices, swell weights)
# Pass 8 (46-1-x, review 195 r10: the swell above read as a sack at 1.8 and was invisible at 1.0): opt-in arm key 'bulge'
# (0..1, per arm and per phase) adds a SHAPED corrective, a 'Shoulder bulge' DISPLACE along the normal after the joint
# smoothing: a smooth bump (1 - q)^3 over an ellipsoid in rest space centred on the back of the armpit fold (the mean of
# the back-facing verts the upper arm shares about half with the trunk, moved by BULGE_SHIFT), its long axis BULGE_AXIS
# (x mirrored per side) running from the lat out along the fold into the back of the upper arm (BULGE_LONG), BULGE_WIDE
# across it (up into the rear deltoid), only on the back (rest normal's +y, smoothstep BULGE_BACK): the lat - teres - rear
# deltoid fan under and behind the arm. 46-1-x f0: arm root 15 -> 20 px at 480 (1.33x the old final). W/w-195-S/STATE.md.
# Without the key nothing is added.
BULGE_OUT = 0.045                # m at bulge 1 at the peak (pass 9: 0.055 / 0.065 hang a round pouch under the arm)
BULGE_AXIS = (0.85, 0.0, 0.52)   # rest, x times the side's sign (lat low-medial -> back of the upper arm, along the fold)
BULGE_LONG, BULGE_WIDE = 0.16, 0.07
BULGE_SHIFT = (0.02, 0.0, -0.04)  # rest, x times the side's sign: from the seam's mean out and down to the armpit fold
BULGE_BACK = (0.0, 0.5)
BULGE_ZONE = {}                  # tag: (vertex indices, weights)


def bulge_shoulders(pose):
    asked = {tag: max(0.0, min(1.0, float((pose.get('arms') or {}).get(side, {}).get('bulge') or 0.0))) for side, tag, sign in SIDES}
    mod = body.modifiers.get('Shoulder bulge')
    if mod is None:
        if not any(asked.values()):
            return
        groups = {g.name: g.index for g in body.vertex_groups}
        bones = set(b.name for b in rig.data.bones)
        trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
        verts = body.data.vertices
        co = np.array([v.co[:] for v in verts])
        ny = np.array([v.normal[1] for v in verts])
        for side, tag, sign in SIDES:
            arm = (groups['shoulder01.' + tag], groups['upperarm01.' + tag])
            seam = []
            for v in verts:
                a = sum(g.weight for g in v.groups if g.group in arm)
                t = sum(g.weight for g in v.groups if g.group in trunk)
                if a > 0.05 and t > 0.05 and 0.3 < a / (a + t) < 0.7 and v.normal[1] > 0.3 and v.co[0] * sign > 0:
                    seam.append(v.index)
            axis = np.array((sign * BULGE_AXIS[0], BULGE_AXIS[1], BULGE_AXIS[2]))     # sign: R -1, its outside is -x
            axis = axis / np.linalg.norm(axis)
            peak = co[seam].mean(axis=0) + np.array((sign * BULGE_SHIFT[0], BULGE_SHIFT[1], BULGE_SHIFT[2]))
            d = co - peak
            along = d @ axis
            across = np.linalg.norm(d - np.outer(along, axis), axis=1)
            q = (along / BULGE_LONG) ** 2 + (across / BULGE_WIDE) ** 2
            s = np.clip((ny - BULGE_BACK[0]) / (BULGE_BACK[1] - BULGE_BACK[0]), 0.0, 1.0)
            w = np.where(q < 1.0, (1.0 - np.minimum(q, 1.0)) ** 3, 0.0) * s * s * (3.0 - 2.0 * s) * (co[:, 0] * sign > 0)
            index = np.nonzero(w > 0.001)[0]
            BULGE_ZONE[tag] = (index, w[index])
            if options.get('debug'):
                print('BULGE zone', tag, 'seam', len(seam), 'peak', tuple(round(float(c), 3) for c in peak), 'verts', len(index), flush=True)
        body.vertex_groups.new(name='shoulder bulge')
        mod = body.modifiers.new('Shoulder bulge', 'DISPLACE')
        mod.direction, mod.mid_level, mod.strength, mod.vertex_group = 'NORMAL', 0.0, BULGE_OUT, 'shoulder bulge'
        names = [m.name for m in body.modifiers]
        body.modifiers.move(names.index('Shoulder bulge'), names.index('Joint correction') + 1)
    on = any(asked.values())
    mod.show_viewport = mod.show_render = on
    if not on:
        return
    group = body.vertex_groups['shoulder bulge']
    weights = {}
    for tag, (index, w) in BULGE_ZONE.items():
        for i, x in zip(index.tolist(), (w * asked[tag]).tolist()):
            weights[i] = weights.get(i, 0.0) + x
    steps = {}
    for i, x in weights.items():
        steps.setdefault(round(min(1.0, x) * 1000.0) / 1000.0, []).append(i)
    for x, index in steps.items():
        group.add(index, x, 'REPLACE')
    if options.get('debug'):
        print('BULGE', ' '.join('%s %.2f' % (tag, asked[tag]) for side, tag, sign in SIDES), [m.name for m in body.modifiers], flush=True)


# Pass 10 (46-1-x, review r12: 'bulge' pushes back-facing skin toward the camera: a grey roll on the lat, the outline
# did not move): opt-in arm key 'wing' (0..1) moves the skin IN THE PICTURE PLANE: every frame the direction is at right
# angles to the camera's line of sight (exercise yaw / tilt as fit()) and to the posed upper arm (upperarm01), on the
# arm's lower side (world z down), so the lower outline of the arm root and the lat's outer edge go out from the arm's
# line and the root gets wider against the background. Weights: smooth bump (1 - (d / WING_R)^2)^3 round the armpit fold
# (BULGE_ZONE's peak), times how much the posed normal faces that direction (smoothstep WING_FACE: skin facing the camera
# does not move, no roll), times a fade to the front (rest y, WING_FRONT). Three DISPLACE (local X, Y, Z) after the joint
# smoothing share one group. Without the key nothing is added.
WING_OUT = 0.10                  # m at wing 1 at the peak (pass 11, no pose 'fill'; 0.12 hangs a lip under the arm f2-f3)
WING_R = 0.22                    # pass 11: wider and
WING_DROP = 0.05                 # lower (m below the bulge peak), on the lat's upper-outer edge: the lat itself flares
WING_FACE = (-0.1, 0.6)
WING_FRONT = (-0.06, 0.0)
WING_ZONE = {}                   # tag: (vertex indices, region weights)


def wing_shoulders(pose):
    asked = {tag: max(0.0, min(1.0, float((pose.get('arms') or {}).get(side, {}).get('wing') or 0.0))) for side, tag, sign in SIDES}
    mods = [body.modifiers.get('Shoulder wing ' + a) for a in 'XYZ']
    if mods[0] is None:
        if not any(asked.values()):
            return
        groups = {g.name: g.index for g in body.vertex_groups}
        bones = set(b.name for b in rig.data.bones)
        trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
        verts = body.data.vertices
        co = np.array([v.co[:] for v in verts])
        for side, tag, sign in SIDES:
            arm = (groups['shoulder01.' + tag], groups['upperarm01.' + tag])
            seam = []
            for v in verts:
                a = sum(g.weight for g in v.groups if g.group in arm)
                t = sum(g.weight for g in v.groups if g.group in trunk)
                if a > 0.05 and t > 0.05 and 0.3 < a / (a + t) < 0.7 and v.normal[1] > 0.3 and v.co[0] * sign > 0:
                    seam.append(v.index)
            peak = co[seam].mean(axis=0) + np.array((sign * BULGE_SHIFT[0], BULGE_SHIFT[1], BULGE_SHIFT[2] - WING_DROP))
            q = np.minimum(1.0, (np.linalg.norm(co - peak, axis=1) / WING_R) ** 2)
            f = np.clip((co[:, 1] - WING_FRONT[0]) / (WING_FRONT[1] - WING_FRONT[0]), 0.0, 1.0)
            w = (1.0 - q) ** 3 * f * f * (3.0 - 2.0 * f) * (co[:, 0] * sign > 0)
            index = np.nonzero(w > 0.001)[0]
            WING_ZONE[tag] = (index, w[index])
        body.vertex_groups.new(name='shoulder wing')
        for a in 'XYZ':
            mod = body.modifiers.new('Shoulder wing ' + a, 'DISPLACE')
            mod.direction, mod.space, mod.mid_level, mod.strength, mod.vertex_group = a, 'LOCAL', 0.0, 0.0, 'shoulder wing'
            names = [m.name for m in body.modifiers]
            body.modifiers.move(names.index(mod.name), names.index('Joint correction') + 1 + 'XYZ'.index(a))
        mods = [body.modifiers['Shoulder wing ' + a] for a in 'XYZ']
    on = any(asked.values())
    for mod in mods:
        mod.show_viewport = mod.show_render = False
    if not on:
        return
    ex = globals().get('exercise') or {}
    azimuth = math.radians(float(ex.get('yaw', 0.0)) - 90.0 + float(options.get('spin', 0.0)))
    elevation = math.radians(float(options.get('tilt', 8.0)))
    away = Vector((math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)))
    local = body.matrix_world.inverted().to_3x3()
    for part in PARTS:
        bpy.data.objects[part].hide_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    mesh = bpy.data.meshes.new_from_object(body.evaluated_get(deps), depsgraph=deps)
    normals = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get('normal', normals)
    normals = normals.reshape(-1, 3) @ np.array(body.matrix_world.to_3x3()).T
    bpy.data.meshes.remove(mesh)
    for part in PARTS:
        bpy.data.objects[part].hide_viewport = True
    group = body.vertex_groups['shoulder wing']
    group.remove([v.index for v in body.data.vertices])
    out = Vector((0.0, 0.0, 0.0))
    for side, tag, sign in SIDES:
        if not asked[tag] or tag not in WING_ZONE:
            continue
        axis = (rig.matrix_world @ tail('upperarm01.' + tag) - rig.matrix_world @ head('upperarm01.' + tag)).normalized()
        p = away.cross(axis).normalized()
        p = -p if p.z > 0.0 else p
        out = p
        index, w = WING_ZONE[tag]
        facing = np.clip((normals[index] @ np.array(p[:]) - WING_FACE[0]) / (WING_FACE[1] - WING_FACE[0]), 0.0, 1.0)
        x = w * facing * facing * (3.0 - 2.0 * facing) * asked[tag]
        steps = {}
        for i, v in zip(index.tolist(), x.tolist()):
            steps.setdefault(round(min(1.0, v) * 1000.0) / 1000.0, []).append(i)
        for v, idx in steps.items():
            group.add(idx, v, 'REPLACE')
        if options.get('debug'):
            print('WING', tag, '%.2f' % asked[tag], 'dir', tuple(round(c, 3) for c in p), 'moved', int((x > 0.01).sum()), flush=True)
    d = local @ out
    for mod, c in zip(mods, d):
        mod.strength = WING_OUT * c
        mod.show_viewport = mod.show_render = True


# Round 220 (owner: «крепление рук к телу нужно было увеличить только за счет крепления в подмышке (широчайшей), а не
# шеи, сейчас мышцы скачут»): opt-in arm key 'root' (0..1). The same volume-keeping blend as 'fill' (its zone and
# weights), but only on the armpit side: times a rest-space mask that is 0 above the shoulder joint and 1 from ROOT_BELOW[1]
# under it (smoothstep), so the deltoid cap, the trapezius and the neck keep the plain blend. The pose gives the same level
# in every frame: a fixed skinning rule, so how much it changes the shape follows the arm by itself (large where the plain
# blend collapses the back of the armpit, narrow / underhand / one-arm hang at a glenohumeral angle of 85-96 deg; next to
# nothing with the arms down at the top). A first try also scaled it by that angle: the extra fall made the change per frame
# 25-38 % of its largest (constant: 19-25 %). Without the key nothing changes. W/w-220-A/STATE.md.
ROOT_BELOW = (0.0, 0.05)
ROOT_MASK = {}                   # tag: mask per vert of FILL_ZONE[tag][0]


def root_asked(pose):
    out = {}
    for side, tag, sign in SIDES:
        out[tag] = round(max(0.0, min(1.0, float((pose.get('arms') or {}).get(side, {}).get('root') or 0.0))), 3)
        if out[tag] and options.get('debug'):
            sh = PB['shoulder01.' + tag]
            gh = math.degrees((sh.tail - sh.head).angle(PB['lowerarm01.' + tag].head - PB['upperarm01.' + tag].head))
            print('ROOT', tag, 'gh %.1f' % gh, 'level %.2f' % out[tag], 'drive %.3f' % out[tag], flush=True)
    return out


def root_mask(tag):
    if tag not in ROOT_MASK:
        joint = Vector(BONES['upperarm01.' + tag].head_local)
        z = np.array([body.data.vertices[i].co.z for i in FILL_ZONE[tag][0].tolist()])
        s = np.clip((joint.z - ROOT_BELOW[0] - z) / (ROOT_BELOW[1] - ROOT_BELOW[0]), 0.0, 1.0)
        ROOT_MASK[tag] = s * s * (3.0 - 2.0 * s)
    return ROOT_MASK[tag]


# Round 228 (owner: «в районе правого плеча есть неровность в креплении мышц, нужно ее сгладить»; W/w-228-A/STATE.md).
# At the hang the right outline of the arm root (app camera 45 deg behind-right) was a lump, a dip and a knob: the dip is
# the armpit seam (verts the upper arm and the trunk share about half and half; the plain blend of two bones ~150 deg
# apart pulls them in), the knob the lower edge of the chest under the arm (trunk only, it stays at its rest height).
# Two opt-in arm keys next to 'root', both fixed for the whole loop:
# 'root_off' (0..1): 'root' becomes the level ON the seam and 'root_off' the level away from it, mixed by the seam term
# 4 a t / (a + t)^2 (a, t = the vert's upper-arm/shoulder and trunk weights; 1 at half and half, smooth over the skin),
# so the seam fills while the lump above it keeps the round-220 amount. Without 'root_off' the level is 'root' as before.
# 'root_chest' (0..1): a shape key lifts the lower edge of the chest under the arm (rest ball ROOT_CHEST_R round
# ROOT_CHEST_C, x mirrored, smooth falloff, ROOT_CHEST_UP at the centre), as the chest stretches up with a raised arm.
# Without the keys nothing is made and nothing changes.
ROOT_SEAM = {}                   # tag: seam term per vert of FILL_ZONE[tag][0]
ROOT_CHEST_C = (0.115, -0.160, 1.360)      # rest, x times the side's sign
ROOT_CHEST_R = 0.07
ROOT_CHEST_UP = 0.025


def root_level(pose, tag, level):
    side = {t: s for s, t, sign in SIDES}[tag]
    off = (pose.get('arms') or {}).get(side, {}).get('root_off')
    if off is None:
        return level
    if tag not in ROOT_SEAM:
        groups = {g.name: g.index for g in body.vertex_groups}
        bones = set(b.name for b in rig.data.bones)
        trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
        arm = (groups['shoulder01.' + tag], groups['upperarm01.' + tag])
        seam = []
        for i in FILL_ZONE[tag][0].tolist():
            a = sum(g.weight for g in body.data.vertices[i].groups if g.group in arm)
            t = sum(g.weight for g in body.data.vertices[i].groups if g.group in trunk)
            seam.append(4.0 * a * t / (a + t) ** 2 if a + t > 0 else 0.0)
        ROOT_SEAM[tag] = np.minimum(1.0, np.array(seam))
    off = max(0.0, min(1.0, float(off)))
    return off + (level - off) * ROOT_SEAM[tag]


def root_chest(pose):
    arms = pose.get('arms') or {}
    touched = False
    for side, tag, sign in SIDES:
        asked = max(0.0, min(1.0, float(arms.get(side, {}).get('root_chest') or 0.0)))
        name = 'Root chest ' + tag
        keys = body.data.shape_keys
        key = keys.key_blocks.get(name) if keys else None
        if key is None:
            if not asked:
                continue
            if keys is None:
                body.shape_key_add(name='Basis', from_mix=False)
            key = body.shape_key_add(name=name, from_mix=False)
            rest = np.empty(len(body.data.vertices) * 3)
            body.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', rest)
            rest = rest.reshape(-1, 3)
            centre = np.array((sign * ROOT_CHEST_C[0], ROOT_CHEST_C[1], ROOT_CHEST_C[2]))
            q = np.minimum(1.0, (np.linalg.norm(rest - centre, axis=1) / ROOT_CHEST_R) ** 2)
            w = (1.0 - q) ** 2 * (rest[:, 0] * sign > 0)
            rest[:, 2] += w * ROOT_CHEST_UP
            key.data.foreach_set('co', rest.ravel())
            if options.get('debug'):
                print('ROOT_CHEST zone', tag, 'verts', int((w > 0.001).sum()), flush=True)
        key.value, touched = asked, True
    if touched:
        body.data.update()


# ---------------------------------------------------------------------------------------------- Issue 229 A (opt-in)
# Issue 229 (owner, back 3-0 7-0 11-0 15-1 18-0 20-1: «все еще неровность в плече в первой фазе - нужно убрать торчащий
# уголок»; W/w-229-A/STATE.md). With the arm overhead the skin at the FRONT of the armpit (the arm/trunk seam under the
# front of the shoulder, rest round FRONT_FOLD_C, upper arm ~.6-.8 / trunk ~.2-.4) folds over itself (posed dihedral up
# to 170 deg; the plain blend makes it, the joint correction and the volume-keeping 'root' blend keep it). From the app
# camera its crest is the INNER edge of the upper arm, in the gap between the head and the arm: a pointed tooth there in
# phase 1, a hook at the bottom of that gap at f3-f5. Opt-in arm key 'front_fold' (0..1): a Smooth modifier at the end
# of the stack (after 'Joint correction') over a rest ball FRONT_FOLD_R round FRONT_FOLD_C (x times the side's sign),
# per-vert factor front_fold * (1 - (d / R)^2), FRONT_FOLD_STEPS steps. The ball also takes the front of the deltoid
# above the fold, where the edge met the top of the shoulder in a second, smaller corner at f3-f5 (a ball round the fold
# alone left it). A fixed rule, the same in every frame: the fold and so the change follow the arm (nothing to smooth
# with the arm down). Without the key nothing is made.
FRONT_FOLD_C = (0.19, -0.10, 1.43)         # rest, x times the side's sign
FRONT_FOLD_R = 0.075
FRONT_FOLD_STEPS = 150
FRONT_FOLD = {}                            # tag: (vertex indices, falloff)


def front_fold(pose):
    arms = pose.get('arms') or {}
    asked = {tag: max(0.0, min(1.0, float(arms.get(side, {}).get('front_fold') or 0.0))) for side, tag, sign in SIDES}
    mod = body.modifiers.get('Front fold')
    if mod is None:
        if not any(asked.values()):
            return
        rest = np.empty(len(body.data.vertices) * 3)
        body.data.vertices.foreach_get('co', rest)
        rest = rest.reshape(-1, 3)
        for side, tag, sign in SIDES:
            centre = np.array((sign * FRONT_FOLD_C[0], FRONT_FOLD_C[1], FRONT_FOLD_C[2]))
            q = np.minimum(1.0, (np.linalg.norm(rest - centre, axis=1) / FRONT_FOLD_R) ** 2)
            w = (1.0 - q) * (rest[:, 0] * sign > 0)
            index = np.nonzero(w > 0.001)[0]
            FRONT_FOLD[tag] = (index, w[index])
        body.vertex_groups.new(name='front fold')
        mod = body.modifiers.new('Front fold', 'SMOOTH')
        mod.factor, mod.iterations, mod.vertex_group = 1.0, FRONT_FOLD_STEPS, 'front fold'
    on = any(asked.values())
    mod.show_viewport = mod.show_render = on
    if not on:
        return
    group = body.vertex_groups['front fold']
    group.remove(sorted(set(i for index, w in FRONT_FOLD.values() for i in index.tolist())))
    steps = {}
    for tag, (index, w) in FRONT_FOLD.items():
        for i, v in zip(index.tolist(), (w * asked[tag]).tolist()):
            if v > 0.0:
                steps.setdefault(round(min(1.0, v) * 1000.0) / 1000.0, []).append(i)
    for v, index in steps.items():
        group.add(index, v, 'REPLACE')
    if options.get('debug'):
        print('FRONT_FOLD', ' '.join('%s %.2f' % (tag, asked[tag]) for side, tag, sign in SIDES),
              'verts', sum(len(i) for i in steps.values()), 'stack', [m.name for m in body.modifiers][-3:], flush=True)


def fill_shoulders(pose):
    root_chest(pose)                                                # round 228 (see ROOT_CHEST_C)
    front_fold(pose)                                                # issue 229 A (see FRONT_FOLD_C)
    bulge_shoulders(pose)
    wing_shoulders(pose)
    asked = {tag:max(0.0, min(2.0, float((pose.get('arms') or {}).get(side, {}).get('fill') or 0.0))) for side, tag, sign in SIDES}
    rooted = root_asked(pose)
    mod = body.modifiers.get('Shoulder fill')
    if mod is None:
        if not any(asked.values()) and not any(rooted.values()):
            return
        groups = {g.name: g.index for g in body.vertex_groups}
        twist = groups['twist zone']
        bones = set(b.name for b in rig.data.bones)
        trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
        for side, tag, sign in SIDES:
            parts = {groups['shoulder01.' + tag]: 1.0, groups['upperarm01.' + tag]: 1.0, groups['clavicle.' + tag]: 0.5}
            arm = (groups['shoulder01.' + tag], groups['upperarm01.' + tag])
            index, weight, out, swell = [], [], [], []
            for v in body.data.vertices:
                w, inside, a, t = 0.0, False, 0.0, 0.0
                for g in v.groups:
                    if g.group == twist and g.weight > 0.5:
                        inside = True
                    w += parts.get(g.group, 0.0) * g.weight
                    a += g.weight if g.group in arm else 0.0
                    t += g.weight if g.group in trunk else 0.0
                if w > 0.01 and not inside:
                    index.append(v.index)
                    weight.append(min(1.0, w * FILL_GAIN))
                    if a > 0.05 and t > 0.05:
                        share = a / (a + t)
                        out.append(v.index)
                        swell.append(min(1.0, 4.0 * share * (1.0 - share)))
            FILL_ZONE[tag] = (np.array(index), np.array(weight), np.array(out), np.array(swell))
        body.vertex_groups.new(name='shoulder fill')
        mod = body.modifiers.new('Shoulder fill', 'ARMATURE')
        mod.object, mod.use_deform_preserve_volume, mod.use_multi_modifier = rig, True, True
        mod.vertex_group = 'shoulder fill'
        names = [m.name for m in body.modifiers]
        body.modifiers.move(names.index('Shoulder fill'), names.index('Skeletal deformation') + 1)
        body.vertex_groups.new(name='shoulder swell')
        out = body.modifiers.new('Shoulder swell', 'DISPLACE')
        out.direction, out.mid_level, out.strength, out.vertex_group = 'NORMAL', 0.0, FILL_SWELL, 'shoulder swell'
        names = [m.name for m in body.modifiers]
        body.modifiers.move(names.index('Shoulder swell'), names.index('Joint correction'))
    on = any(asked.values()) or any(rooted.values())
    mod.show_viewport = mod.show_render = on
    swell_on = any(a > 1.0 for a in asked.values())
    out = body.modifiers['Shoulder swell']
    out.show_viewport = out.show_render = swell_on
    for name, column, scale in (('shoulder fill', 1, lambda a: min(1.0, a)), ('shoulder swell', 3, lambda a: max(0.0, a - 1.0))):
        if not (on if column == 1 else swell_on):
            continue
        group = body.vertex_groups[name]
        weights = {}
        for tag, zone in FILL_ZONE.items():
            for i, w in zip(zone[column - 1].tolist(), (zone[column] * scale(asked[tag])).tolist()):
                weights[i] = weights.get(i, 0.0) + w
            if column == 1 and rooted.get(tag):                     # round 220 'root' (see ROOT_BELOW)
                for i, w in zip(zone[0].tolist(), (zone[1] * root_mask(tag) * root_level(pose, tag, rooted[tag])).tolist()):
                    weights[i] = weights.get(i, 0.0) + w
        steps = {}
        for i, w in weights.items():
            steps.setdefault(round(min(1.0, w) * 1000.0) / 1000.0, []).append(i)
        for w, index in steps.items():
            group.add(index, w, 'REPLACE')
    if options.get('debug'):
        print('FILL', ' '.join('%s %.2f' % (tag, asked[tag]) for side, tag, sign in SIDES), 'root', rooted, flush=True)


# Opt-in arm key 'trap' (issue 195, package S pass 4; W/w-195-S/STATE.md). The upper trapezius of the model (the back of
# the neck out to the acromion) is weighted to spine01 (75-96 %; the collarbone 0-24 %). When the pose raises the girdle
# at the hang ('lift': the shoulders up to the ears) the shoulder joint and the arm go up 0.08-0.10 and the trapezius stays:
# from behind a deep cleft between the neck and the arm, the arm hooked on to the trunk over a narrow bridge. Here that
# part of the back follows the girdle as a shrug does. A shape key 'Girdle' moves its rest position by
#   trap * share * along * (how far the shoulder joint went against the trunk, up and back only, in rest space)
# every frame. along: from the collarbone's inner end to the joint, TRAP_FLOOR at the middle, 1 at TRAP_EDGE of the way,
# fading out over TRAP_OUT beyond (the back of the armpit is left to the arm); share: the trunk's part of the vert's
# weight against the arm's to the power TRAP_POW, from TRAP_LOW up (full at TRAP_HIGH), fading out up the neck
# (TRAP_TOP; the head and the hair stay) and round to the front (TRAP_FRONT). An arm with 'lift' and no 'trap' of its own
# takes the largest 'trap' of the pose: both shoulders shrug. Absent on every arm: no shape key is made and nothing
# changes; made but not asked in a frame: its value is 0 and its points are the rest.
TRAP_LOW, TRAP_HIGH = 1.42, 1.52     # rest height (m) where the share starts and where it is full
TRAP_TOP = (1.57, 1.63)              # and where it ends again up the neck
TRAP_FRONT = (-0.03, 0.02)           # rest depth (m, +y = back) where it fades in going round to the back
TRAP_POW, TRAP_FLOOR, TRAP_EDGE, TRAP_OUT = 0.3, 0.7, 0.8, 0.25
TRAP_ZONE = {}                       # tag: (vertex indices, shares)
# Pass 6: arm key 'lean' (only with 'trap'). The trapezius alone left a white hole between the neck and the raised arm;
# here the neck-side root of the raised upper arm leans toward the neck: verts within LEAN_R (rest) of the shoulder joint,
# at least LEAN_ARM of their weight on the arm, facing the neck in the posed frame (smoothstep LEAN_FACE of the cosine
# between their direction off the arm's line and the neck's), moved toward the neck (posed, at right angles to the arm) by
#   lean * (how far the shoulder joint went, as for 'trap') * (1 - distance / LEAN_R, smoothstep) * arm share * facing
# carried back to rest with the upper arm's own rotation. An arm with 'lift' and no 'lean' takes the pose's largest.
LEAN_R, LEAN_ARM, LEAN_FACE = 0.10, 0.3, (0.1, 0.7)
LEAN_ZONE = {}                       # tag: (vertex indices, shares)


def girdle(pose):
    arms = pose.get('arms') or {}
    asked = {tag: max(0.0, min(2.0, float(arms.get(side, {}).get('trap') or 0.0))) for side, tag, sign in SIDES}
    most = max(asked.values())
    for side, tag, sign in SIDES:
        if not asked[tag] and arms.get(side, {}).get('lift') is not None:
            asked[tag] = most
    lean = {tag: max(0.0, float(arms.get(side, {}).get('lean') or 0.0)) for side, tag, sign in SIDES}
    for side, tag, sign in SIDES:
        if not lean[tag] and arms.get(side, {}).get('lift') is not None:
            lean[tag] = max(lean.values())
    keys = body.data.shape_keys
    key = keys.key_blocks.get('Girdle') if keys else None
    if key is None:
        if not most:
            return
        if keys is None:
            body.shape_key_add(name='Basis', from_mix=False)
        key = body.shape_key_add(name='Girdle', from_mix=False)
        groups = {g.name: g.index for g in body.vertex_groups}
        bones = set(b.name for b in rig.data.bones)
        trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
        head = groups.get('head')
        for side, tag, sign in SIDES:
            arm = set(groups[n + tag] for n in ('shoulder01.', 'upperarm01.', 'upperarm02.', 'clavicle.') if n + tag in groups)
            index, share = [], []
            for v in body.data.vertices:
                if v.co.x * (-1.0 if tag == 'R' else 1.0) < 0.0 or v.co.z < TRAP_LOW:
                    continue
                a = t = 0.0
                for g in v.groups:
                    if g.group in arm: a += g.weight
                    elif g.group in trunk: t += g.weight
                if t < 0.02 or any(g.group == head and g.weight > 0.02 for g in v.groups):
                    continue
                s = min(1.0, (v.co.z - TRAP_LOW) / (TRAP_HIGH - TRAP_LOW)); s = s * s * (3.0 - 2.0 * s)
                b = min(1.0, max(0.0, (v.co.y - TRAP_FRONT[0]) / (TRAP_FRONT[1] - TRAP_FRONT[0]))); b = b * b * (3.0 - 2.0 * b)
                c = min(1.0, max(0.0, (TRAP_TOP[1] - v.co.z) / (TRAP_TOP[1] - TRAP_TOP[0]))); c = c * c * (3.0 - 2.0 * c)
                w = s * b * c * (t / (a + t)) ** TRAP_POW
                if w > 0.002:
                    index.append(v.index); share.append(w)
            TRAP_ZONE[tag] = (np.array(index, dtype=np.int64), np.array(share))
    rest = np.empty(len(body.data.vertices) * 3)
    body.data.shape_keys.key_blocks['Basis'].data.foreach_get('co', rest)
    rest = rest.reshape(-1, 3)
    co = rest.copy()
    for side, tag, sign in SIDES:
        if not asked[tag] or tag not in TRAP_ZONE:
            continue
        bone, joint = PB['clavicle.' + tag], PB['upperarm01.' + tag]
        parent = bone.parent
        gone = np.array(parent.bone.matrix_local.to_3x3() @ (parent.matrix.inverted() @ joint.head - parent.bone.matrix_local.inverted() @ joint.bone.head_local))
        gone[0] = 0.0                    # up and back, as a shrug; not out to the side
        h, end = np.array(bone.bone.head_local), np.array(joint.bone.head_local)
        span = np.linalg.norm(end - h)
        idx, w = TRAP_ZONE[tag]
        p = (rest[idx] - h) @ ((end - h) / span) / span
        along = np.where(p <= TRAP_EDGE, TRAP_FLOOR + (1.0 - TRAP_FLOOR) * np.clip(p / TRAP_EDGE, 0.0, 1.0), np.clip(1.0 - (p - TRAP_EDGE) / TRAP_OUT, 0.0, 1.0))
        co[idx] += (asked[tag] * w * along)[:, None] * gone[None, :]
        if lean[tag] > 0.0:
            if tag not in LEAN_ZONE:
                groups = {g.name: g.index for g in body.vertex_groups}
                bones = set(b.name for b in rig.data.bones)
                trunk = set(i for n, i in groups.items() if n in bones and n.startswith(('spine', 'neck', 'root', 'pelvis', 'breast')))
                head = groups.get('head')
                arm = set(groups[n + tag] for n in ('shoulder01.', 'upperarm01.', 'upperarm02.') if n + tag in groups)
                index, share = [], []
                for v in body.data.vertices:
                    far = (v.co - joint.bone.head_local).length
                    if far > LEAN_R or any(g.group == head and g.weight > 0.02 for g in v.groups):
                        continue
                    a = sum(g.weight for g in v.groups if g.group in arm)
                    t = sum(g.weight for g in v.groups if g.group in trunk)
                    if a + t < 0.05 or a / (a + t) < LEAN_ARM:
                        continue
                    f = 1.0 - far / LEAN_R
                    index.append(v.index); share.append(f * f * (3.0 - 2.0 * f) * a / (a + t))
                LEAN_ZONE[tag] = (np.array(index, dtype=np.int64), np.array(share))
            li, lw = LEAN_ZONE[tag]
            turn = np.array(joint.matrix @ joint.bone.matrix_local.inverted())
            R, T = turn[:3, :3], turn[:3, 3]
            posed = rest[li] @ R.T + T
            at, elbow, neck = np.array(joint.head), np.array(PB['lowerarm01.' + tag].head), np.array(PB['neck01'].head)
            axis = (elbow - at) / np.linalg.norm(elbow - at)
            toward = (neck - at) - ((neck - at) @ axis) * axis
            toward /= np.linalg.norm(toward)
            off = (posed - at) - ((posed - at) @ axis)[:, None] * axis[None, :]
            face = (off @ toward) / (np.linalg.norm(off, axis=1) + 1e-9)
            face = np.clip((face - LEAN_FACE[0]) / (LEAN_FACE[1] - LEAN_FACE[0]), 0.0, 1.0)
            face = face * face * (3.0 - 2.0 * face)
            co[li] += (lean[tag] * float(np.linalg.norm(gone)) * lw * face)[:, None] * (toward @ R)[None, :]
    key.data.foreach_set('co', co.ravel())
    key.value = 1.0 if most else 0.0
    body.data.update()
    if options.get('debug'):
        print('GIRDLE', ' '.join('%s %.2f lean %.2f' % (tag, asked[tag], lean[tag]) for tag in asked), 'moved max %.3f' % float(np.abs(co - rest).max()), flush=True)


# Pass 8: arm key 'plug' (0..1). With the arms overhead a small gap stays open between the neck and the raised arm, and the
# background shows through it. A hidden filler is put BEHIND that gap (away from the camera): a smooth ellipsoid in the
# skin's material, placed from the posed bones, so what the gap shows is shaded skin. It casts no shadow. Its centre:
#   upper arm head + along * (neck01 - upper arm head) + rise * (head - neck01) - (to the camera) * depth
# its half-axes (m): across the gap (toward the neck, square to the view), up the gap, and along the view; all times 'plug'.
# Optional arm key 'plug_shape' = [along, rise, depth, across, up, deep] overrides PLUG_SHAPE. Absent: nothing is made.
# Its surface: a plain matte grey PLUG_TONE (arm key 'plug_tone' overrides; None = the Skin material). In the skin's own
# material it read as a flat light-grey patch, worst on the dark theme; 0.25 reads as the shadow of a crease in both themes.
PLUG_SHAPE = (0.5, 0.8, 0.05, 0.06, 0.07, 0.03)
PLUG_TONE = 0.25


def plug_soft(tone):
    """Pass 9 (opt-in: arm key 'plug_tone' = [centre, edge, grain]): a shaded plug surface instead of the flat grey. The
    base colour goes from `centre` where the plug faces the camera to `edge` where it turns away (Layer Weight facing),
    times a fine noise of +-`grain`, so what the gap shows has a gradient and a skin-like grain, not a flat slab."""
    centre, edge, grain = [float(v) for v in tone]
    name = 'Plug soft %.3f %.3f %.3f' % (centre, edge, grain)
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.9
    facing = nodes.new('ShaderNodeLayerWeight')
    facing.inputs['Blend'].default_value = 0.5
    ramp = nodes.new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = centre, edge
    links.new(facing.outputs['Facing'], ramp.inputs['Value'])
    coords = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 140.0
    links.new(coords.outputs['Object'], noise.inputs['Vector'])
    jitter = nodes.new('ShaderNodeMapRange')
    jitter.inputs['To Min'].default_value, jitter.inputs['To Max'].default_value = 1.0 - grain, 1.0 + grain
    jitter.inputs['From Min'].default_value, jitter.inputs['From Max'].default_value = 0.3, 0.7
    links.new(noise.outputs['Fac'], jitter.inputs['Value'])
    times = nodes.new('ShaderNodeMath')
    times.operation = 'MULTIPLY'
    links.new(ramp.outputs['Result'], times.inputs[0])
    links.new(jitter.outputs['Result'], times.inputs[1])
    grey = nodes.new('ShaderNodeCombineColor')
    for i in range(3):
        links.new(times.outputs[0], grey.inputs[i])
    links.new(grey.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def plug(pose):
    arms = pose.get('arms') or {}
    skin = bpy.data.materials.get('Skin')
    for side, tag, sign in SIDES:
        arm = arms.get(side) or {}
        k = max(0.0, min(1.0, float(arm.get('plug') or 0.0)))
        if not k or skin is None:
            continue
        along, rise, depth, ru, rv, rw = [float(v) for v in (arm.get('plug_shape') or PLUG_SHAPE)]
        world = rig.matrix_world
        joint, neck, top = world @ PB['upperarm01.' + tag].head, world @ PB['neck01'].head, world @ PB['head'].head
        away = (camera.matrix_world.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
        centre = joint + (neck - joint) * along + (top - neck) * rise - away * depth
        u = (neck - joint) - away * (neck - joint).dot(away)
        u.normalize()
        v = away.cross(u).normalized()
        if v.dot(top - neck) < 0.0:
            v = -v
        rows, ring = 12, 24
        verts, faces = [tuple(centre + away * (rw * k))], []
        for i in range(1, rows):
            a = math.pi * i / rows
            for j in range(ring):
                b = 2.0 * math.pi * j / ring
                x, y, z = math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)
                verts.append(tuple(centre + u * (x * ru * k) + v * (y * rv * k) + away * (z * rw * k)))
        verts.append(tuple(centre - away * (rw * k)))
        last = len(verts) - 1
        for j in range(ring):
            faces.append((0, 1 + (j + 1) % ring, 1 + j))
            faces.append((last, 1 + (rows - 2) * ring + j, 1 + (rows - 2) * ring + (j + 1) % ring))
        for i in range(rows - 2):
            for j in range(ring):
                a0, a1 = 1 + i * ring + j, 1 + i * ring + (j + 1) % ring
                faces.append((a0, a1, a1 + ring, a0 + ring))
        mesh = bpy.data.meshes.new('Plug ' + tag)
        mesh.from_pydata(verts, [], faces)
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.update()
        if sum(p.normal.dot(Vector(p.center) - centre) for p in mesh.polygons) < 0.0:
            mesh.flip_normals()
        tone = arm.get('plug_tone', PLUG_TONE)
        if isinstance(tone, (list, tuple)):
            mesh.materials.append(plug_soft(tone))
        elif tone is not None:
            name = 'Plug shade %.3f' % float(tone)
            mat = bpy.data.materials.get(name)
            if mat is None:
                mat = bpy.data.materials.new(name)
                mat.use_nodes = True
                bsdf = mat.node_tree.nodes.get('Principled BSDF')
                bsdf.inputs['Base Color'].default_value = (float(tone),) * 3 + (1.0,)
                bsdf.inputs['Roughness'].default_value = 0.9
            mesh.materials.append(mat)
        else:
            mesh.materials.append(skin)
        ob = bpy.data.objects.new('Plug ' + tag, mesh)
        scene.collection.objects.link(ob)
        ob.visible_shadow = False
        BAKED.append(ob)
        if options.get('debug'):
            print('PLUG', tag, 'k %.2f' % k, 'centre (%.3f %.3f %.3f)' % tuple(centre), 'joint-neck %.3f' % (neck - joint).length, flush=True)
        for extra in arm.get('plug_more') or []:            # pass 9: opt-in extra shapes, same size key and surface
            plug({'arms': {side: dict(arm, plug_shape=extra, plug_more=None)}})


def bake():
    """Copies of the posed body and shorts, with the contact worked into them; they are what is rendered."""
    for name in PARTS:
        bpy.data.objects[name].hide_viewport = False
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    skin = None
    for name in PARTS:
        source = bpy.data.objects[name]
        mesh = bpy.data.meshes.new_from_object(source.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
        if options.get('drape', '0') != '0':
            if name == 'Athlete Body':
                count = len(mesh.vertices)
                where = np.empty(count * 3)
                mesh.vertices.foreach_get('co', where)
                table = shares(name, mesh)
                legs = (table[:, SEGMENTS.index('upperleg.L')] + table[:, SEGMENTS.index('upperleg.R')]) > 0.3
                faces = [p.vertices[:] for p in mesh.polygons if p.material_index == 0 and all(legs[i] for i in p.vertices)]
                skin = BVHTree.FromPolygons(where.reshape(-1, 3).tolist(), faces)
            elif skin is not None:
                where = np.empty(len(mesh.vertices) * 3)
                mesh.vertices.foreach_get('co', where)
                where = drape(where.reshape(-1, 3), shares(name, mesh), skin, len(source.data.vertices))
                mesh.vertices.foreach_set('co', where.reshape(-1))
                mesh.update()
        if name == 'Athlete Body' and options.get('rest'):
            low = np.empty(len(mesh.vertices) * 3)
            mesh.vertices.foreach_get('co', low)
            floor_report(low.reshape(-1, 3), shares(name, mesh), np.array(source.matrix_world))
        if SUPPORTS:
            points = np.empty(len(mesh.vertices) * 3)
            mesh.vertices.foreach_get('co', points)
            points = points.reshape(-1, 3)
            if name == 'Athlete Body' and options.get('rest'):
                rest_report(points, shares(name, mesh))
                contact_report(points, shares(name, mesh))
            points = lean_on(points, shares(name, mesh))
            mesh.vertices.foreach_set('co', points.reshape(-1))
            mesh.update()
        copy = bpy.data.objects.new(name + ' posed', mesh)
        scene.collection.objects.link(copy)
        copy.matrix_world = source.matrix_world
        BAKED.append(copy)
        source.hide_render = True
    for name in PARTS:
        bpy.data.objects[name].hide_viewport = True


# ---------------------------------------------------------------------------------------------- one phase
def set_tint(levels):
    for mat in bpy.data.materials:
        if mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.name.startswith('level '):
                    node.outputs[0].default_value = levels.get(node.name[6:], 0.0)


# The muscles of the upper body the model has no tint for: they are marked on it here, from its rest pose (an A-pose:
# +x is the figure's left, -y forward, z up), only for an exercise that works them.
UPPER_TINT = {'Грудные': 'chest', 'Передняя дельта': 'front_delts', 'Средняя дельта': 'side_delts', 'Трицепс': 'triceps'}


def smooth(value, width):
    s = np.clip(value / width + 0.5, 0.0, 1.0)
    return s * s * (3.0 - 2.0 * s)


def upper_masks():
    """{name: share of every vertex of the body}: the big chest muscle under the collarbone down to the fold of the armpit,
    the front and the side heads of the deltoid over the shoulder joint, the triceps on the back of the upper arm."""
    mesh = body.data
    count = len(mesh.vertices)
    co, normal = np.empty(count * 3), np.empty(count * 3)
    mesh.vertices.foreach_get('co', co)
    mesh.vertices.foreach_get('normal', normal)
    co, normal = co.reshape(-1, 3), normal.reshape(-1, 3)
    x, y, z = np.abs(co[:, 0]), co[:, 1], co[:, 2]
    trunk = sum(shares('Athlete Body', mesh)[:, SEGMENTS.index(s)] for s in ('chest', 'pelvis', 'upperarm.L', 'upperarm.R'))
    chest = (smooth(x - 0.006, 0.01) * smooth(0.163 + 0.15 * (1.47 - z) - x, 0.02) * smooth(z - (1.282 + 0.42 * np.maximum(0.0, x - 0.03)), 0.02)
             * smooth(1.468 - z, 0.015) * smooth(-normal[:, 1] + 0.1, 0.3) * smooth(-y, 0.04) * smooth(trunk - 0.5, 0.2))
    joint, elbow = Vector(BONES['upperarm01.L'].head_local), Vector(BONES['lowerarm01.L'].head_local)
    along = (elbow - joint).normalized()
    out = (X - along * along.x).normalized()
    ahead = (-Y - along * (-along.y)).normalized()
    d = np.stack([x, y, z], 1) - np.array(joint)
    t = d @ np.array(along)
    r = d - np.outer(t, np.array(along))
    size = np.maximum(np.linalg.norm(r, axis=1), 1e-6)
    front, side = (r @ np.array(ahead)) / size, (r @ np.array(out)) / size
    arm = smooth(t + 0.055, 0.02) * smooth(0.16 - t, 0.03) * smooth(trunk - 0.3, 0.2) * smooth(x - 0.13, 0.03)
    front_delts = arm * smooth(front - 0.3 - np.maximum(0.0, t - 0.08) * 4.0, 0.2) * (1.0 - chest)
    side_delts = arm * smooth(side - 0.35, 0.2) * smooth(0.6 - np.abs(front), 0.2) * (1.0 - chest)
    triceps = smooth(t - 0.07, 0.03) * smooth(0.275 - t, 0.03) * smooth(-front - 0.2, 0.25)
    # opt-in (pose key 'tight_delts'): the front head without the skin of the trunk under the armpit, which faces the
    # trunk and lies further off the line of the arm (a red patch on the ribs in the front raise, chest row 43)
    front_delts_t = front_delts * smooth(side + 0.25, 0.2) * smooth(0.085 - size, 0.02)
    # opt-in (pose key 'tight_arms', lying presses): the triceps on the back and the outer side of the upper arm, clear of
    # the armpit and of the inner face of the arm; the chest without the skin the upper arms carry
    upper_arm = sum(shares('Athlete Body', mesh)[:, SEGMENTS.index(s)] for s in ('upperarm.L', 'upperarm.R'))
    triceps_t = triceps * smooth(side + 0.1, 0.25) * smooth(-front - 0.35, 0.25) * smooth(t - 0.11, 0.03)
    chest_t = chest * smooth(0.35 - upper_arm, 0.2)
    return {'chest': chest, 'front_delts': front_delts, 'side_delts': side_delts, 'triceps': triceps, 'front_delts_t': front_delts_t,
            'triceps_t': triceps_t, 'chest_t': chest_t}


# The muscles of the back sheet, marked on the rest pose in the same way (back_masks); only an exercise that works them
# makes their masks.
BACK_TINT = {'Широчайшие': 'lats', 'Большая круглая': 'teres', 'Ромбовидные': 'rhomboids', 'Трапеция': 'traps',
             'Поднимающая лопатку': 'levator', 'Разгибатели спины': 'erectors', 'Задняя дельта': 'rear_delts',
             'Бицепс': 'biceps', 'Предплечья': 'forearms'}
UPPER_TINT.update(BACK_TINT)


def back_masks():
    """{name: share of every vertex of the body} for the back sheet. The shoulder blade of the rest pose: its medial
    border about 0.075 off the spine, its lower angle at about (0.095, 1.335), its lateral border up to the armpit."""
    mesh = body.data
    count = len(mesh.vertices)
    co, normal = np.empty(count * 3), np.empty(count * 3)
    mesh.vertices.foreach_get('co', co)
    mesh.vertices.foreach_get('normal', normal)
    co, normal = co.reshape(-1, 3), normal.reshape(-1, 3)
    x, y, z = np.abs(co[:, 0]), co[:, 1], co[:, 2]
    ny, nz = normal[:, 1], normal[:, 2]
    table = shares('Athlete Body', mesh)
    part = {s: table[:, SEGMENTS.index(s)] for s in SEGMENTS}
    torso = part['chest'] + part['pelvis']
    upper_arm = part['upperarm.L'] + part['upperarm.R']
    # lats: under the blade and the line from its lower angle to the armpit, down to the hip; the fleshy medial edge runs
    # from the spine at the lower angle down and out (between them the fascia and the erectors); the outer edge wraps round
    # the ribs, a little to the front high up, behind the flank low down
    top = 1.335 + 0.75 * np.maximum(0.0, x - 0.09)
    lats = (smooth(top - z, 0.03) * smooth(z - 1.075, 0.03) * smooth(x - 0.045 - 0.28 * np.maximum(0.0, 1.31 - z), 0.045)
            * smooth(ny + 0.42 - 3.5 * np.maximum(0.0, 1.30 - z), 0.35) * smooth(torso - 0.5, 0.2))
    # teres major: a thick short band from the lower angle of the blade up and out toward the back of the armpit
    a, b = np.array([0.112, 1.362]), np.array([0.158, 1.398])
    q = np.stack([x, z], 1) - a
    s = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0.0, 1.0)
    gap = np.linalg.norm(q - np.outer(s, b - a), axis=1)
    teres = smooth(0.031 - gap, 0.03) * smooth(ny - 0.05, 0.3) * smooth(torso + upper_arm - 0.6, 0.2)
    # rhomboids: between the spine and the medial border of the blade, from the base of the neck down to mid-blade
    rhomboids = (smooth(x - 0.018, 0.02) * smooth(0.076 - x, 0.03) * smooth(1.53 - z, 0.035)
                 * smooth(z - (1.415 - 0.9 * (x - 0.014)), 0.035) * smooth(ny - 0.2, 0.3))
    # trapezius: the back of the neck and the upper slope of the shoulders out to their tips, a kite down the middle of the
    # back to the mid back (its lower lateral edge from there up to the root of the blade); in front only on the top of
    # the shoulder behind the collarbone, on the neck only behind its side line
    traps = (smooth(z - 1.19 - 1.75 * x, 0.03) * smooth(0.185 - x, 0.02) * smooth(1.70 - 1.2 * x - z, 0.02)
             * smooth(y + 0.035 + 0.15 * np.maximum(0.0, x - 0.06), 0.02) * smooth(ny + 0.45 + nz, 0.3))
    # levator scapulae: a strip down the back side of the neck to the upper corner of the blade
    a, b = np.array([0.05, 0.0, 1.635]), np.array([0.08, 0.055, 1.51])
    q = np.stack([x, y, z], 1) - a
    s = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0.0, 1.0)
    gap = np.linalg.norm(q - np.outer(s, b - a), axis=1)
    levator = smooth(0.024 - gap, 0.018) * smooth(ny + 0.3, 0.3)
    # spinal erectors: two columns beside the groove of the spine, from the lower back up to under the blades
    erectors = (smooth(x - 0.014, 0.018) * smooth(0.074 - 0.09 * np.maximum(0.0, z - 1.12) - x, 0.034)
                * smooth(z - 1.035, 0.03) * smooth(1.40 - z, 0.06) * smooth(ny - 0.3, 0.3))
    # the arm, measured as in upper_masks: the rear head of the deltoid mirrors the front one (the back third of the cap,
    # clear of the blade); the biceps on the front of the upper arm from the end of the deltoid to the fold of the elbow
    joint, elbow = np.array(BONES['upperarm01.L'].head_local), np.array(BONES['lowerarm01.L'].head_local)
    along = (elbow - joint) / np.linalg.norm(elbow - joint)
    ahead = np.array([0.0, -1.0, 0.0]) + along * along[1]
    ahead /= np.linalg.norm(ahead)
    d = np.stack([x, y, z], 1) - joint
    t = d @ along
    r = d - np.outer(t, along)
    front = (r @ ahead) / np.maximum(np.linalg.norm(r, axis=1), 1e-6)
    arm = smooth(t + 0.055, 0.02) * smooth(0.16 - t, 0.03) * smooth(torso + upper_arm - 0.3, 0.2) * smooth(x - 0.13, 0.03)
    rear_delts = (arm * smooth(-front - 0.42 - np.maximum(0.0, t - 0.03) * 8.0, 0.25) * smooth(t + 0.01, 0.03)
                  * smooth(x - 0.165, 0.035))
    biceps = smooth(t - 0.1, 0.03) * smooth(0.262 - t, 0.025) * smooth(front - 0.4, 0.3) * smooth(upper_arm - 0.3, 0.3)
    # forearms: all round over the bellies, from just below the elbow down the upper two thirds, fading out before the wrist
    wrist = np.array(BONES['wrist.L'].head_local)
    t = (np.stack([x, y, z], 1) - elbow) @ ((wrist - elbow) / np.linalg.norm(wrist - elbow))
    forearms = smooth(t + 0.005, 0.03) * smooth(0.165 - t, 0.06) * smooth(part['lowerarm.L'] + part['lowerarm.R'] - 0.25, 0.3)
    return {'lats': lats, 'teres': teres, 'rhomboids': rhomboids, 'traps': traps, 'levator': levator, 'erectors': erectors,
            'rear_delts': rear_delts, 'biceps': biceps, 'forearms': forearms}


def upper_tints(names):
    """Put the masks of `names` on the body as tint attributes and into the skin's tint sum (once)."""
    mesh = body.data
    wanted = [name for name in names if 'tint_' + name not in mesh.attributes]
    if not wanted:
        return
    masks = upper_masks()
    if set(wanted) - set(masks):
        masks.update(back_masks())
    for name in wanted:
        attribute = mesh.attributes.new('tint_' + name, 'FLOAT', 'POINT')
        attribute.data.foreach_set('value', masks[name].astype(np.float32))
    tree = bpy.data.materials['Skin'].node_tree
    nodes, links = tree.nodes, tree.links
    last = nodes['Math.009']                     # the sum of the tints, clamped, times one: the factor of the red
    feed = last.inputs[0].links[0].from_socket
    for name in wanted:
        source = nodes.new('ShaderNodeAttribute')
        source.attribute_name = 'tint_' + name
        level = nodes.new('ShaderNodeValue')
        level.name = 'level ' + name
        times, plus = nodes.new('ShaderNodeMath'), nodes.new('ShaderNodeMath')
        times.operation, plus.operation, plus.use_clamp = 'MULTIPLY', 'ADD', True
        links.new(source.outputs.get('Fac') or source.outputs.get('Factor'), times.inputs[0])
        links.new(level.outputs[0], times.inputs[1])
        links.new(feed, plus.inputs[0])
        links.new(times.outputs[0], plus.inputs[1])
        feed = plus.outputs[0]
    links.new(feed, last.inputs[0])


def tint_for(exercise):
    """The levels of the tints of an exercise: its first muscle full, the others less."""
    muscles = exercise.get('muscles') or []
    table = dict(TINT, **UPPER_TINT)
    if any(phase['pose'].get('tight_delts') for phase in exercise.get('phases') or []):
        table['Передняя дельта'] = 'front_delts_t'
    if any(phase['pose'].get('tight_arms') for phase in exercise.get('phases') or []):
        table.update({'Передняя дельта': 'front_delts_t', 'Трицепс': 'triceps_t', 'Грудные': 'chest_t'})
    upper =[table[name] for name in muscles if name in UPPER_TINT]
    if upper:
        upper_tints(upper)
    return {table[name]: (1.0 if place == 0 else 0.55) for place, name in enumerate(muscles) if name in table}


def build(phase, warm=None):
    reset()
    clear_props()
    pose, joints = phase['pose'], phase['joints']
    level = B(joints['front'])
    level.z = 0.0
    TRUNK.update(front=level.normalized(), spine=B(joints['spine']).normalized())
    trunk(P(pose['pelvis']), pose.get('lean', 0.0), pose.get('head', 0.35), pose.get('spine'), pose.get('roll', 0.0))
    for side, tag, sign in SIDES:
        leg(tag, pose['legs'][side], joints[side])
    shift = apart(pose['arms'], joints)
    # a plate with a hand at it is held by that hand: it is laid on the body first (the legs are in place by now)
    plates = {}
    for item in phase['props']:
        if item['kind'] != 'disc':
            continue
        centre, normal, radius = P(item['centre']), B(item['normal']).normalized(), item['radius'] * S
        at_it = []
        for side, tag, sign in SIDES:
            # a hand is at the plate where the generator's hand is, or where the generator sent it: its arm may be too short
            # to get there, and the plate is held all the same (the arm of the model is longer, and the plate comes to the body)
            aims = [P(joints[side]['hand'])] + ([P(pose['arms'][side]['hand'])] if pose['arms'][side].get('hand') else [])
            offs = [aim - centre for aim in aims]
            if pose['arms'][side].get('grip') or pose['arms'][side].get('open') or all(abs(off.dot(normal)) > 0.1 or (off - normal * off.dot(normal)).length > radius + 0.1 for off in offs):
                continue
            at_it.append((side, tag))
            plates[side] = (item, radius, item['thick'])
        if item.get('clamp') and '_seat' not in item:
            item['_seat'] = clamp_plate(item, {side: tag for side, tag, sign in SIDES}[item['clamp']])
        if at_it and '_seats' not in item:
            both = len(at_it) > 1
            item['_seats'] = {tag: seat_plate(centre, normal, radius, item['thick'], P(joints[side]['hand']), P(joints[side]['elbow']), both, 'rim' + tag if both else 'rim')
                              for side, tag in at_it}
    def arms():
        HELD.clear()
        # In a loop the arms start from where they were in the frame before. The hand follows the forearm and the forearm
        # follows the hand, and that can settle in more than one way; started from the neighbouring frame it stays with it.
        COLD.clear()
        COLD.update({name: PB[name].matrix_basis.copy() for name in (warm or {})})
        for name, basis in (warm or {}).items():
            PB[name].matrix_basis = basis
        update()
        for side, tag, sign in SIDES:
            arm(tag, sign, pose['arms'][side], joints[side], pose['arms'][side].get('grip'), shift[side],
                [(where(item, 'centre'), item['plate_at'] * S) for item in phase['props'] if item['kind'] == 'bar'], plates.get(side))
        for side, tag, sign in SIDES:                               # opt-in, see GRIP_SKIN
            if pose['arms'][side].get('grip_skin'):
                skin_close(tag, pose['arms'][side]['grip_skin'])

    for item in phase['props']:
        item.pop('_move', None)
    arms()
    moves = hang(phase, pose, joints)
    if moves:
        for name in ARM_BONES_ALL:
            PB[name].matrix_basis = Matrix.Identity(4)
        update()
        for side, move in moves.items():
            shift[side] = shift[side] + move
        arms()
    # A bar on the front of the shoulders: the shoulders of the model are not where the generator's figure has them (they
    # come forward and up with the arms), so the bar is laid on them here, the hands go with it, and the arms are posed again.
    racked = [side for side, tag, sign in SIDES if (pose['arms'][side].get('rack') or 0.0) > 0.0 and pose['arms'][side].get('rest')]
    bar = next((item for item in phase['props'] if item['kind'] == 'bar' and racked
                and off_axis(P(joints[racked[0]]['hand']), P(item['centre']), X).length < 0.06), None)
    if bar is not None:
        part, rest = min(1.0, pose['arms'][racked[0]]['rack']), P(pose['arms'][racked[0]]['rest'])
        base, moved = {side: shift[side].copy() for side in racked}, bar.get('_move', Vector()).copy()

        def hold(move):
            bar['_move'] = moved + move
            for side in racked:
                shift[side] = base[side] + move
            for name in ARM_BONES_ALL:
                PB[name].matrix_basis = Matrix.Identity(4)
            update()
            arms()

        # It is measured with the arms as they hold the bar when it is all the way there: on the way there they are elsewhere
        # (in the pull under of a clean the upper arms are where the bar will lie). The bar comes over to that place evenly.
        there = rest - P(bar['centre'])
        there.x = 0.0
        asked = {side: pose['arms'][side]['rack'] for side in racked}
        for side in racked:
            pose['arms'][side]['rack'] = 1.0
        full, settled = Vector(), False
        for attempt in range(4):
            hold(there + full)
            move = rack_point('%s round %d' % (phase.get('t'), attempt)) - rest
            move.x = 0.0
            settled = (move - full).length < 0.0015
            full = move
            if settled:
                break
        for side in racked:
            pose['arms'][side]['rack'] = asked[side]
        if part < 1.0 or not settled:
            hold(full * part)
    if options.get('debug'):
        spot = lambda v: '(%.3f %.3f %.3f)' % tuple(v)
        for side, tag, sign in SIDES:
            report = []
            for name in ARM_BONES:
                swung, about = swing_twist(PB[name + tag].matrix_basis.to_quaternion(), Vector((0.0, 1.0, 0.0)))
                report.append('%s %.0f/%.0f' % (name[:-1], math.degrees(swung.angle), about))
            at, elbow, wrist = head('upperarm01.' + tag), head('lowerarm01.' + tag), head('wrist.' + tag)
            print('TWISTS', tag, '(swung/turned about its own line)', ', '.join(report), '| pronation %.0f' % pronation(tag, sign),
                  '| elbow bent %.0f' % math.degrees((elbow - at).angle(wrist - elbow)), '| shoulder', spot(at), 'elbow', spot(elbow), 'wrist', spot(wrist), flush=True)
    FULL[0] = bool(phase.get('shapes'))
    props(phase['props'])
    if FULL[0]:
        machines(phase)
    else:
        handles(phase)
    update()
    if options.get('bake', '1') != '0':
        fill_shoulders(pose)
        girdle(pose)
        tri_lean(pose)                                              # opt-in, see TRI_LEAN
        bake()
        plug(pose)


def handles(phase):
    # a hand that holds a handle of a machine: the generator's machines are not built here, so the handle alone is put in
    steel = material('Bar steel', (0.2, 0.2, 0.21), 0.7, 0.45)
    for at, rod, _ in HELD:
        near = False
        for item in phase['props']:
            kind = item['kind']
            if kind == 'bar':
                near |= off_axis(at, where(item, 'centre'), X).length < 0.05
            elif kind == 'dumbbell':
                near |= (at - where(item, 'at')).length < 0.09
            elif kind == 'kettlebell':
                near |= (at - where(item, 'handle')).length < 0.16
            elif kind == 'disc':
                near |= (at - P(item['centre'])).length < item['radius'] * S + 0.07
        if not near:
            rod_between(at - rod * 0.075, at + rod * 0.075, BAR_RADIUS, steel)


def fit(yaw, margin=0.12):
    points = []
    for pb in PB:
        points += [pb.head, pb.tail]
    top = float(options.get('fit_top', 0.0))         # opt-in: equipment above this height (m) may run out of the frame
    for ob in MADE:
        points += [p for p in (ob.matrix_world @ Vector(corner) for corner in ob.bound_box) if not top or p.z <= top]
    azimuth, elevation = math.radians(yaw - 90.0 + float(options.get('spin', 0.0))), math.radians(float(options.get('tilt', 8.0)))
    away = Vector((math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)))
    right = Vector((away.y, -away.x, 0.0)).normalized() * -1.0
    up = right.cross(-away).normalized() * -1.0
    xs, ys = [p.dot(right) for p in points], [p.dot(up) for p in points]
    return away, right, up, (min(xs) - margin, max(xs) + margin, min(ys) - margin, max(ys) + margin)


camera_data = bpy.data.cameras.new('Battery')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('Battery', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
width, height = [int(v) for v in options.get('res', '720x540').split('x')]
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, height, 100
scene.render.image_settings.file_format = 'PNG'
if 'samples' in options:
    scene.cycles.samples = int(options['samples'])
exercises = json.load(open(poses_path, encoding='utf-8'))
wanted = None
if plain:
    wanted = set()
    for part in plain[0].split(','):
        low, _, high = part.partition('-')
        wanted.update(range(int(low), int(high or low) + 1))
phases = [int(v) for v in plain[1].split(',')] if len(plain) > 1 else [0, 1, 2]
TINT = {'Передняя поверхность бедра (ППБ)': 'quads', 'Задняя поверхность бедра (ЗПБ)': 'hams', 'ЗПБ': 'hams', 'Ягодицы': 'glutes', 'Приводящие': 'adductors', 'Икроножные': 'calves'}
TILT_GIVEN = 'tilt' in options


def view_of(exercise):
    """The camera's elevation: the command line's, else the exercise's own ('tilt' of the poses file), else 8 degrees."""
    if not TILT_GIVEN:
        options.pop('tilt', None)
        if 'tilt' in exercise:
            options['tilt'] = str(exercise['tilt'])
    options.pop('fit_top', None)
    if 'fit_top' in exercise:
        options['fit_top'] = str(exercise['fit_top'])


for exercise in ([] if 'anim' in options else exercises):
    if wanted and exercise['number'] not in wanted:
        continue
    view_of(exercise)
    if options.get('tint') == '1':
        set_tint(tint_for(exercise))
    boxes = []
    built = []
    for index in phases:
        phase = exercise['phases'][index]
        started = time.time()
        try:
            build(phase)
        except Exception as error:
            import traceback
            print('FAILED', exercise['number'], index, traceback.format_exc().splitlines()[-3:], flush=True)
            continue
        views = [v.split(':') for v in options['views'].split(',')] if 'views' in options else [None]
        for number_of_view, view in enumerate(views):
            mark = ''
            if view is not None:
                options['spin'], options['tilt'], mark = view[0], view[1], '-v%d' % number_of_view
            if 'focus' in options:
                away = fit(exercise['yaw'])[0]
                names = options['focus'].split('+')
                centre = sum((head(n) for n in names), Vector()) / len(names)
                camera.location = centre + away * 8.0
                camera_data.ortho_scale = float(options.get('scale', 0.6))
            elif 'view' in options:
                az, el, scale, x, y, z = [float(v) for v in options['view'].split(',')]
                a, e = math.radians(az), math.radians(el)
                away = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
                camera.location = Vector((x, y, z)) + away * 8.0
                camera_data.ortho_scale = scale
            else:
                # one view for the three phases: the box that holds them all
                if not boxes:
                    keep = options.get('bake', '1')
                    options['bake'] = '0'                     # only the skeleton is needed to find the view
                    for other in phases:
                        build(exercise['phases'][other])
                        boxes.append(fit(exercise['yaw']))
                    options['bake'] = keep
                    build(phase)
                away, right, up = boxes[0][0], boxes[0][1], boxes[0][2]
                x0, x1 = min(b[3][0] for b in boxes), max(b[3][1] for b in boxes)
                y0, y1 = min(b[3][2] for b in boxes), max(b[3][3] for b in boxes)
                camera.location = right * (x0 + x1) * 0.5 + up * (y0 + y1) * 0.5 + away * 8.0
                camera_data.ortho_scale = max(x1 - x0, (y1 - y0) * width / height)
            camera.rotation_euler = (-away).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = '%s/%03d-%d%s%s.png' % (out_dir, exercise['number'], index, options.get('tag', ''), mark)
            bpy.ops.render.render(write_still=True)
        print('RENDERED', exercise['number'], index, round(time.time() - started, 1), 's', flush=True)


# ---------------------------------------------------------------------------------------------- the loop of an exercise
def stem_of(exercise):
    return exercise.get('stem') or '%03d' % exercise['number']


def same_frames(exercise):
    """For every frame of the loop: the first frame that has the same pose (a loop comes back the way it went)."""
    marks = [json.dumps([phase['pose'], phase['props'], phase.get('shapes')], sort_keys=True) for phase in exercise['phases']]
    return [marks.index(mark) for mark in marks]


def evened(values, first, spread=2):
    """A choice of the solver, one for every different frame, evened out over the loop (the loop is a ring)."""
    count = len(first)
    full = [values[first[i]] for i in range(count)]
    result = {}
    for index in set(first):
        sums = []
        for i in (k for k in range(count) if first[k] == index):
            weights = [(full[(i + d) % count], spread + 1 - abs(d)) for d in range(-spread, spread + 1)]
            sums.append(sum(v * w for v, w in weights) / sum(w for _, w in weights))
        result[index] = sum(sums) / len(sums)
    return result


def kept_pose(phase):
    return {'bones': {pb.name: [list(row) for row in pb.matrix_basis] for pb in PB},
            'held': [[list(at), list(rod), tag] for at, rod, tag in HELD],
            'items': [{'move': list(item['_move']) if '_move' in item else None,
                       'seat': [item['_seat'][0]] + [list(v) for v in item['_seat'][1:4]] if '_seat' in item else None}
                      for item in phase['props']]}


def pose_back(phase, kept):
    reset()
    clear_props()
    for name, rows in kept['bones'].items():
        PB[name].matrix_basis = Matrix(rows)
    update()
    HELD[:] = [(Vector(at), Vector(rod), tag) for at, rod, tag in kept['held']]
    for item, state in zip(phase['props'], kept['items']):
        for key in ('_move', '_seat', '_seats', '_grip'):
            item.pop(key, None)
        if state['move']:
            item['_move'] = Vector(state['move'])
        if state['seat']:
            item['_seat'] = (state['seat'][0], Vector(state['seat'][1]), Vector(state['seat'][2]), Vector(state['seat'][3]), 0.0, 0.0)
    FULL[0] = bool(phase.get('shapes'))
    props(phase['props'])
    if FULL[0]:
        machines(phase)
    else:
        handles(phase)
    update()
    fill_shoulders(phase['pose'])
    girdle(phase['pose'])
    tri_lean(phase['pose'])                                         # opt-in, see TRI_LEAN
    bake()
    plug(phase['pose'])


def solve_loop(exercise):
    first = same_frames(exercise)
    different = sorted(set(first))
    options['bake'] = '0'

    def fresh(phase):
        for item in phase['props']:
            for key in ('_move', '_seat', '_seats', '_grip'):
                item.pop(key, None)

    def first_choices(given):
        taken = {}
        for index in different:
            FORCED.clear()
            FORCED.update(given)
            CHOSEN.clear()
            fresh(exercise['phases'][index])
            build(exercise['phases'][index])
            taken[index] = dict(CHOSEN)
        return taken

    choices = first_choices({})
    if any('clamp_tilt' in taken for taken in choices.values()):
        # A plate in the fold of a knee: first its tilt, the one most of the frames take; then, with that tilt, how far
        # from the knee it lies in every frame.
        ring = [choices[first[i]].get('clamp_tilt', 0.0) for i in range(len(first))]
        choices = first_choices({'clamp_tilt': max(set(ring), key=ring.count)})
    keys = sorted({key for taken in choices.values() for key in taken})
    forced = {index: {} for index in different}
    for key in keys:
        values = {index: choices[index].get(key, 0.0) for index in different}
        if key.startswith('rim') or key == 'clamp_tilt':
            # one place on the rim for the whole loop: the one most of the frames take
            ring = [values[first[i]] for i in range(len(first))]
            most = max(set(ring), key=ring.count)
            values = {index: most for index in different}
        elif key == 'clamp_far':
            # one distance from the knee for the whole loop: the knee is bent the same in every frame
            ring = sorted(values[first[i]] for i in range(len(first)))
            values = {index: ring[len(ring) // 2] for index in different}
        # (how far it is off the line of the thigh, 'clamp_off', changes evenly: it is evened as every other choice)
        elif key in ('R', 'L'):
            # the elbow keeps one place round the arm for the whole loop: the one the hardest frame needs. An elbow that
            # goes round the arm while the hand holds still is the first thing the eye catches.
            hardest = max(values.values(), key=abs)
            values = {index: hardest for index in different}
        else:
            values = evened(values, first)
        for index in different:
            forced[index][key] = values[index]
        print('CHOICE', exercise['number'], key, 'first', ' '.join('%.0f' % choices[index].get(key, 0.0) for index in different),
              '| evened', ' '.join('%.0f' % forced[index][key] for index in different), flush=True)
    frames, boxes, track, arms_of = {}, [], {}, {}
    # from the hardest frame of the loop outwards, both ways round, every frame started from its solved neighbour
    count = len(first)
    hardest = max(range(count), key=lambda i: (max(abs(choices[first[i]].get(tag, 0.0)) for _, tag, _ in SIDES), -abs(i - count * 0.46)))
    for distance in range(count):
        for way in (1, -1):
            place = (hardest + way * distance) % count
            index = first[place]
            if str(index) in frames:
                continue
            FORCED.clear()
            FORCED.update(forced[index])
            CHOSEN.clear()
            fresh(exercise['phases'][index])
            build(exercise['phases'][index], arms_of.get(first[(place - way) % count]))
            arms_of[index] = {name + tag: PB[name + tag].matrix_basis.copy() for name in ARM_BONES for _, tag, _ in SIDES}
            frames[str(index)] = kept_pose(exercise['phases'][index])
            boxes.append(fit(exercise['yaw']))
            track[index] = {tag: (head('lowerarm01.' + tag), head('wrist.' + tag), head('upperarm01.' + tag)) for _, tag, _ in SIDES}
            track[index]['last'] = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in LAST.items()}
    FORCED.clear()
    # how evenly the elbows go: the largest step of an elbow between two frames, next to the step of its wrist
    for _, tag, _ in SIDES:
        steps = []
        for i in range(len(first)):
            a, b = track[first[i]][tag], track[first[(i + 1) % len(first)]][tag]
            steps.append(((b[0] - a[0]).length, (b[1] - a[1]).length, i))
        worst = max(steps)
        if worst[0] > 0.05 or options.get('debug'):
            for index in different:
                e, w, sh = track[index][tag]
                print('TRACK', exercise['number'], tag, index, track[index].get('last'), 'elbow %.3f %.3f %.3f wrist %.3f %.3f %.3f shoulder %.3f %.3f %.3f bend %.0f' % (*e, *w, *sh, math.degrees((e - sh).angle(w - e))), 'forced', {k: round(v, 1) for k, v in forced[index].items()}, flush=True)
        print('STEP', exercise['number'], tag, 'elbow %.3f wrist %.3f at frame %d' % worst, flush=True)
    away, right, up = boxes[0][0], boxes[0][1], boxes[0][2]
    box = (min(b[3][0] for b in boxes), max(b[3][1] for b in boxes), min(b[3][2] for b in boxes), max(b[3][3] for b in boxes))
    path = '%s/solve-%s.json' % (out_dir, stem_of(exercise))
    with open(path + '.part', 'w') as file:
        json.dump({'first': first, 'frames': frames, 'away': list(away), 'right': list(right), 'up': list(up), 'box': box}, file)
    os.replace(path + '.part', path)
    print('SOLVED', exercise['number'], len(different), 'frames', flush=True)


def floor_under(margin, fade):
    """The floor only where a shadow can fall: under the figure and its equipment, and a little round them. Toward its rim
    it lets go of the shadow evenly, so the rim never shows."""
    floor = bpy.data.objects['Floor']
    points = [pb.head for pb in PB] + [pb.tail for pb in PB]
    for ob in MADE:
        points += [ob.matrix_world @ Vector(corner) for corner in ob.bound_box]
    x0, x1 = min(p.x for p in points) - margin, max(p.x for p in points) + margin
    y0, y1 = min(p.y for p in points) - margin, max(p.y for p in points) + margin
    count = 16
    xs = [x0 + (x1 - x0) * i / count for i in range(count + 1)]
    ys = [y0 + (y1 - y0) * i / count for i in range(count + 1)]
    verts = [(x, y, 0.0) for y in ys for x in xs]
    faces = [(j * (count + 1) + i, j * (count + 1) + i + 1, (j + 1) * (count + 1) + i + 1, (j + 1) * (count + 1) + i) for j in range(count) for i in range(count)]
    old = floor.data
    mesh = bpy.data.meshes.new('Floor')
    mesh.from_pydata(verts, [], faces)
    layer = mesh.color_attributes.new('fade', 'FLOAT_COLOR', 'POINT')
    for index, (x, y, _) in enumerate(verts):
        t = max(0.0, min(1.0, min(x - x0, x1 - x, y - y0, y1 - y) / fade))
        t = t * t * (3.0 - 2.0 * t)
        layer.data[index].color = (t, t, t, 1.0)
    mat = bpy.data.materials.get('Floor shadow')
    if mat is None:
        mat = bpy.data.materials.new('Floor shadow')
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        out, mix = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeMixShader')
        clear, matte, fade_of = nodes.new('ShaderNodeBsdfTransparent'), nodes.new('ShaderNodeBsdfDiffuse'), nodes.new('ShaderNodeAttribute')
        fade_of.attribute_name = 'fade'
        links.new(fade_of.outputs['Fac'], mix.inputs[0])
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(matte.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs['Surface'])
    mesh.materials.append(mat)
    floor.data = mesh
    bpy.data.meshes.remove(old)


def render_loop(exercise):
    solved = json.load(open('%s/solve-%s.json' % (out_dir, stem_of(exercise))))
    different = sorted(set(solved['first']))
    if 'part' in options:
        k, n = [int(v) for v in options['part'].split('/')]
        different = different[k::n]
    options['bake'] = '1'
    levels = tint_for(exercise)
    set_tint(levels if options.get('tint', '1') != '0' else {})
    # the floor takes the shadow of the figure and nothing else
    if 'Floor' not in bpy.data.objects:
        mesh = bpy.data.meshes.new('Floor')
        size = 12.0
        mesh.from_pydata([(-size, -size, 0.0), (size, -size, 0.0), (size, size, 0.0), (-size, size, 0.0)], [], [(0, 1, 2, 3)])
        floor = bpy.data.objects.new('Floor', mesh)
        scene.collection.objects.link(floor)
        floor.is_shadow_catcher = True
        # Only the light from above reaches the floor: one soft shadow under the figure. With all five softboxes the floor
        # takes five wide shadows that run into a grey cloud round the feet.
        apart_from = bpy.data.collections.new('Not the floor')
        apart_from.objects.link(floor)
        apart_from.collection_objects[0].light_linking.link_state = 'EXCLUDE'
        for ob in bpy.data.objects:
            if ob.type == 'LIGHT' and 'overhead' not in ob.name:
                ob.light_linking.receiver_collection = apart_from
    # Three quarters of the time of a frame went into the floor (it filled half the picture) and into the careful first pass of
    # the denoiser; the floor is now only under the exercise (floor_under), and the first pass is the quick one: the picture is
    # the same within the noise of the renderer, a frame takes a third of the time.
    scene.cycles.denoising_prefilter = 'FAST'
    away, right, up = Vector(solved['away']), Vector(solved['right']), Vector(solved['up'])
    x0, x1, y0, y1 = solved['box']
    camera.location = right * (x0 + x1) * 0.5 + up * (y0 + y1) * 0.5 + away * 8.0
    camera_data.ortho_scale = max(x1 - x0, (y1 - y0) * width / height)
    camera.rotation_euler = (-away).to_track_quat('-Z', 'Y').to_euler()
    for index in different:
        started = time.time()
        scene.render.filepath = '%s/%s-f%02d.png' % (out_dir, stem_of(exercise), index)
        if os.path.exists(scene.render.filepath):
            continue                                  # drawn before the run was stopped
        pose_back(exercise['phases'][index], solved['frames'][str(index)])
        floor_under(0.8, 0.3)
        bpy.ops.render.render(write_still=True)
        print('RENDERED', exercise['number'], index, round(time.time() - started, 1), 's', flush=True)


for exercise in (exercises if 'anim' in options else []):
    if wanted and exercise['number'] not in wanted:
        continue
    view_of(exercise)
    try:
        if options['anim'] in ('solve', 'all') and not (options['anim'] == 'all' and os.path.exists('%s/solve-%s.json' % (out_dir, stem_of(exercise)))):
            solve_loop(exercise)
        if options['anim'] in ('render', 'all'):
            render_loop(exercise)
    except Exception:
        import traceback
        print('FAILED', exercise['number'], traceback.format_exc(), flush=True)
