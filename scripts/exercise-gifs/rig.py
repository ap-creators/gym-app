"""Skeleton maths for the generated exercise animations.

World axes: x is where the figure faces, y is up, z is the figure's right.
Lengths are in metres for a 1.75 m person. Poses are solved with two-bone
inverse kinematics, so an exercise only says where the pelvis, feet and hands
are; knees and elbows follow.
"""
import math

THIGH = 0.44
SHIN = 0.43
LEG = THIGH + SHIN
ANKLE_HEIGHT = 0.08
BALL = 0.118         # ankle to ball of the foot, along the foot
HIP_HALF = 0.095
TRUNK = 0.50
SHOULDER_HALF = 0.178
UPPER_ARM = 0.29
FOREARM = 0.26
ARM = UPPER_ARM + FOREARM
HEAD_RADIUS = 0.12
SIDES = (('r', 1.0), ('l', -1.0))


def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, k): return (a[0] * k, a[1] * k, a[2] * k)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def length(a): return math.sqrt(dot(a, a))
def lerp(a, b, t): return a + (b - a) * t
def lerp3(a, b, t): return (lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t))
def mid(a, b): return lerp3(a, b, 0.5)


def norm(a):
    size = length(a)
    return (a[0] / size, a[1] / size, a[2] / size) if size > 1e-9 else (0.0, 1.0, 0.0)


def perpendicular(vector, axis):
    """The part of `vector` that is at right angles to the unit `axis`."""
    return norm(sub(vector, mul(axis, dot(vector, axis))))


def two_bone(root, target, upper, lower, pole):
    """Middle joint of a two-segment limb that reaches from root to target."""
    reach = sub(target, root)
    distance = max(1e-6, min(length(reach), (upper + lower) * 0.999))
    direction = norm(reach)
    along = (upper * upper - lower * lower + distance * distance) / (2 * distance)
    height = math.sqrt(max(0.0, upper * upper - along * along))
    return add(add(root, mul(direction, along)), mul(perpendicular(pole, direction), height))


def ease(t):
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def rep(t, down=11 / 28, low=2 / 28, up=11 / 28):
    """0 at the start of a repetition, 1 at its far point, for loop time t in [0, 1).

    The way down and the way back take the same whole number of frames, so every frame of the
    way back repeats a frame of the way down and is drawn only once. (The value is rounded far below anything that shows:
    without that the two ways differ in their last digit, and the same frame is drawn twice.)"""
    if t < down:
        return round(ease(t / down), 12)
    if t < down + low:
        return 1.0
    if t < down + low + up:
        return round(1.0 - ease((t - down - low) / up), 12)
    return 0.0


def hold(t):
    """Go to the far point quickly and stay there for most of the loop."""
    return rep(t, down=4 / 28, low=19 / 28, up=4 / 28)


def way(t, down=11 / 28, low=2 / 28, up=11 / 28):
    """Like rep(), but evenly: the share of the way down that has passed, 0..1. A movement made of parts (a step, then a
    descent) takes its own eased stretch of this for every part, and the parts run into one another without a stop."""
    if t < down:
        return round(t / down, 12)
    if t < down + low:
        return 1.0
    if t < down + low + up:
        return round(1.0 - (t - down - low) / up, 12)
    return 0.0


def part(u, start, end):
    """The share done of a part of a movement that takes the time from `start` to `end` of the way, eased at both ends."""
    return ease((u - start) / (end - start))


class Body:
    """Trunk frame: where the neck, shoulders and hips are for a pelvis and a lean."""
    def __init__(self, pelvis, lean):
        angle = math.radians(lean)
        self.pelvis, self.lean = pelvis, lean
        self.spine = (math.sin(angle), math.cos(angle), 0.0)
        self.front = (math.cos(angle), -math.sin(angle), 0.0)
        self.neck = add(pelvis, mul(self.spine, TRUNK))

    def at(self, up, forward=0.0, side=0.0):
        return add(add(self.pelvis, mul(self.spine, up)), add(mul(self.front, forward), (0.0, 0.0, side)))

    def shoulder(self, sign):
        return self.at(TRUNK - 0.045, 0.0, sign * SHOULDER_HALF)

    def hip(self, sign):
        return add(self.pelvis, (0.0, 0.0, sign * HIP_HALF))


def planted(x, z, sign, toe_out=0.0, rise=0.0, base=0.0):
    """A foot standing on a surface at height `base`; `rise` lifts the heel."""
    yaw = math.radians(toe_out)
    flat = (math.cos(yaw), 0.0, sign * math.sin(yaw))
    if rise == 0.0:
        return {'ankle': (x, base + ANKLE_HEIGHT, sign * z), 'toe': flat, 'sole': (0.0, 1.0, 0.0)}
    pitch = math.asin(max(-0.6, min(0.95, rise / 0.19)))
    toe = (flat[0] * math.cos(pitch), -math.sin(pitch), flat[2] * math.cos(pitch))
    sole = (flat[0] * math.sin(pitch), math.cos(pitch), flat[2] * math.sin(pitch))
    ball = (x + BALL * flat[0], base, sign * z + BALL * flat[2])
    # 'ground' is what the foot stands on: the forefoot stays flat on it while the heel is up
    return {'ankle': add(add(ball, mul(toe, -BALL)), mul(sole, ANKLE_HEIGHT)), 'toe': toe, 'sole': sole, 'ground': (0.0, 1.0, 0.0)}


# The model that is drawn from these poses has a foot of its own: its ankle is further behind the ball of the foot and lower,
# its hip joints are wider apart, and its leg is no longer than the leg here. A pelvis that the leg here only just reaches is
# out of the reach of the model's leg, and the model's foot comes off the floor.
MODEL_HIP_HALF, MODEL_TOE_RISE, MODEL_ANKLE_BACK, MODEL_ANKLE_UP = 0.1103, 0.0354, 0.1424, 0.038


def model_ankle(foot):
    """Where the ankle of the model is for a foot of a pose."""
    toe, sole = norm(foot.get('toe', (1.0, 0.0, 0.0))), norm(foot.get('sole', (0.0, 1.0, 0.0)))
    ball = add(add(foot['ankle'], mul(toe, BALL)), mul(sole, -ANKLE_HEIGHT))
    over = sole
    if foot.get('ground') and dot(toe, norm(foot['ground'])) <= -0.03:
        over = norm(foot['ground'])
    forward = perpendicular(toe, sole)
    return add(add(ball, mul(over, MODEL_TOE_RISE)), add(mul(forward, -MODEL_ANKLE_BACK), mul(sole, MODEL_ANKLE_UP)))


def within_reach(pelvis, feet, slack=0.006):
    """The pelvis, let down as far as it has to be for the legs of the model to reach the feet [(foot, sign), ...] that
    carry the body."""
    x, y, z = pelvis
    for foot, sign in feet:
        ankle = model_ankle(foot)
        flat = (x - ankle[0]) ** 2 + (z + sign * MODEL_HIP_HALF - ankle[2]) ** 2
        y = min(y, ankle[1] + math.sqrt(max(0.01, (LEG - slack) ** 2 - flat)))
    return (x, y, z)


def swing(hip, thigh, knee, sign=1.0, abduct=0.0, point=0.0):
    """A leg that hangs free. Angles in degrees from straight down: `thigh` forward,
    `knee` bending the shin back, `abduct` out to the side, `point` stretching the toes."""
    a, k, b = math.radians(thigh), math.radians(thigh - knee), math.radians(abduct)
    thigh_dir = (math.sin(a), -math.cos(a) * math.cos(b), sign * math.cos(a) * math.sin(b))
    shin_dir = (math.sin(k), -math.cos(k) * math.cos(b), sign * math.cos(k) * math.sin(b))
    knee_at = add(hip, mul(thigh_dir, THIGH))
    f = k - math.radians(point)
    return {'knee': knee_at, 'ankle': add(knee_at, mul(shin_dir, SHIN)),
            'toe': (math.cos(f), math.sin(f), 0.0), 'sole': (-math.sin(f), math.cos(f), 0.0),
            'pole': (math.cos(a), math.sin(a), 0.0)}


def solve(pose):
    """Joint positions for a pose.

    pose: pelvis, lean (degrees forward), head (share of the lean the head follows),
    legs {side: {ankle, toe, sole, pole?, knee?}}, arms {side: {hand, pole?}}.
    """
    body = Body(pose['pelvis'], pose.get('lean', 0.0))
    head_lean = math.radians(body.lean * pose.get('head', 0.35))
    head_axis = (math.sin(head_lean), math.cos(head_lean), 0.0)
    joints = {
        'pelvis': body.pelvis, 'neck': body.neck, 'spine': body.spine, 'front': body.front,
        'head': add(body.neck, mul(head_axis, 0.058 + HEAD_RADIUS)),
        'head_axis': head_axis, 'head_front': (math.cos(head_lean), -math.sin(head_lean), 0.0),
    }
    for side, sign in SIDES:
        hip, leg = body.hip(sign), pose['legs'][side]
        toe, sole = norm(leg.get('toe', (1.0, 0.0, 0.0))), norm(leg.get('sole', (0.0, 1.0, 0.0)))
        pole = leg.get('pole', add(toe, mul(sole, 0.25)))
        knee = leg.get('knee') or two_bone(hip, leg['ankle'], THIGH, SHIN, pole)
        ankle = add(knee, mul(norm(sub(leg['ankle'], knee)), SHIN))
        bend = sub(knee, mid(hip, ankle))
        hint = bend if length(bend) > 0.05 else pole
        shoulder, arm = body.shoulder(sign), pose['arms'][side]
        elbow = two_bone(shoulder, arm['hand'], UPPER_ARM, FOREARM, arm.get('pole', (-0.4, -1.0, sign * 0.3)))
        hand = add(elbow, mul(norm(sub(arm['hand'], elbow)), FOREARM))
        joints[side] = {
            'sign': sign, 'hip': hip, 'knee': knee, 'ankle': ankle, 'toe': toe, 'sole': sole,
            'shoulder': shoulder, 'elbow': elbow, 'hand': hand,
            # Front of the thigh and back of the shin, for the muscle overlays.
            'thigh_front': perpendicular(hint, norm(sub(knee, hip))),
            'shin_back': mul(perpendicular(hint, norm(sub(ankle, knee))), -1.0),
            'inner': (0.0, 0.0, -sign),
        }
    return joints
