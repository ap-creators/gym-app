"""Back extensions (sheet rows 56-58): on the level bench, on the inclined bench, legs up from a support («лягушка»).

The benches and the movements are those of the legs sheet (legs_iso.hyperextension, rows 103-107, accepted): the trunk
folds over the cushion at the hips and comes up to one straight line with the legs, the arms crossed on the chest;
reverse: lying on the cushion, the bent legs, knees apart and heels together, come up to the line of the trunk. Here the
back stays all but flat and the head in line with it (pose keys 'spine' and 'head'): the legs version let the spine
take 12 degrees of the fold and rounded the back, and on the level bench the head curled in under the cushion."""
import math

from rig import add, mul, norm, mid, lerp, rep, Body, swing, SIDES, SHIN, THIGH, HIP_HALF
from kit import carry
import legs_iso as iso

SPINE = {False: -8.0, True: -5.0}   # level bench / 45-degree bench (accepted at -5); degrees of the lean the spine takes: a little against the fold, which the model's own
                            # upper-back curve and the crossed arms round again: the back reads nearly flat
SPINE_LOW = {False: 0.0, True: 0.0}   # and at the bottom (round 188, 45-degree bench: arched against the 95-degree fold, the
                                        # back of the shorts' waistband stood up off the lower back as two black spikes)
LIFT_HEAD = (20.0, 4.0)     # degrees the head is raised from the trunk line, bottom and top: the crossed arms and the
                            # model's neck curve tuck it in at the line itself; this reads as in line with the spine
LIFT_HEAD_LEVEL = (6.0, 4.0)     # level bench: at 20 the hanging head tipped back, chin forward (round 188)
# the trunk at the bottom, degrees under the line of the legs (level bench: hanging 72 below level; 45-degree bench:
# 50 below level, the hips folded 95), and at the top
FOLD = {False: 50.0, True: 85.0}   # level: 60-70 below the legs at most, the back flat (72 read as hanging); 45: 95 -> 85
HIGH = {False: 1.0, True: 0.86}     # the hips: high enough that the hanging head is well clear of the base
TOP = 1.0
# the cushion along the thighs from the hip joints, (from, to); its middle this far under their line. Level bench: its front
# edge at the hip crease (round 188: at 0.15 the pelvis lay flat on it and the trunk folded at the waist)
PAD_ALONG = {False: (0.04, 0.4), True: (0.1, 0.36)}
# 45-degree bench (round 188, «при сгибании атлет проходит в текстуры тренажера»): the cushion's top edge at the hip
# crease cut the folding hips and its face was inside the thighs; now lower along the thighs and further under them
PAD_UNDER = {False: 0.15, True: 0.18}
# «Гиперэкстензия в горизонтальном тренажёре, ноги согнутые», round 188 («тренажёр совсем неправильно сделан, он должен быть
# по диагонали, чтобы человек изначально был немного наклонен вперёд»): the machine on the diagonal of the 45-degree bench
# of row 57 - the foot plate with the ankle rollers low behind, the cushion higher in front; at the top the athlete is one
# line from the heels to the head leaning forward, head above the feet. The knees bent this much and kept.
BENT_KNEE = 33.0           # 20 and 25 did not read at phone size (the shin ran on in the thigh's line); 45 read as kneeling
ARMS_OUT = 1.2              # level bench: how far forward the elbows look (trunk frame)
FREE_LEG = (-15.0, 70.0)    # «одна нога»: the free thigh this far behind the line of the legs, its knee bent: off the roller


# 56-1, second pass (review 192: the shins lay on top of the roller, nothing held the legs): the ankles stay hooked under
# the roller exactly where 56-0 has them; the knees bend HOOK_KNEE and hang below the hip-ankle line, between the pad's
# rear edge and the roller; the pelvis slides back toward the roller by the shortening of the leg and rises HOOK_RISE,
# so the thighs do not sink into the pad (the thigh is thin at the pad's rear edge, near the knee)
HOOK_KNEE = 20.0
HOOK_RISE = 0.03            # 0.01: thighs 2.9 cm into the pad (rest=1); the knee then clears the leg rail by ~2 cm at 20


def hooked_legs(pelvis, slope):
    """Legs whose ankles are where 56-0's straight legs have them, the knees bent HOOK_KNEE, dropping toward the floor;
    and the pelvis that takes (slid back along the legs, raised HOOK_RISE)."""
    target = swing(pelvis, -slope, 2.0, 1.0)['ankle']
    hip_y = pelvis[1] + HOOK_RISE
    k = math.radians(HOOK_KNEE)
    # h: the thigh this far below level, back; the shin rises k - h to the ankle: -T sin h + S sin(k - h) = ankle_y - hip_y
    rise = target[1] - hip_y
    lo, hi = -0.5, 1.0
    for _ in range(60):
        h = 0.5 * (lo + hi)
        if -THIGH * math.sin(h) + SHIN * math.sin(k - h) > rise:
            lo = h
        else:
            hi = h
    reach = THIGH * math.cos(h) + SHIN * math.cos(k - h)
    moved = (target[0] + reach, hip_y, pelvis[2])
    legs = {}
    for side, sign in SIDES:
        legs[side] = swing(add(moved, (0.0, 0.0, sign * HIP_HALF)), -slope + math.degrees(h), HOOK_KNEE, sign)
    return legs, moved


def hyperextension(s, t, o, incline=False, one_leg=False, bent=False):
    """legs_iso.hyperextension with a flat back and the head in line; the same bench. `bent`: knees bent BENT_KNEE (on the
    45-degree bench)."""
    phase = rep(t)
    slope = 45.0 if incline else 90.0                  # the legs point this far back from straight down
    pelvis = (0.0, HIGH[incline], 0.0)
    lean = lerp(slope + FOLD[incline], slope + TOP, phase)
    lift = LIFT_HEAD if incline else LIFT_HEAD_LEVEL
    head = 1.0 - lerp(lift[0], lift[1], phase) / lean
    base = pelvis                                       # the machine stands from this pelvis (56-0's)
    if bent and not incline:
        legs, pelvis = hooked_legs(pelvis, slope)
    else:
        legs = {}
    body = Body(pelvis, lean)
    for side, sign in SIDES:
        if not (bent and not incline):
            legs[side] = swing(body.hip(sign), -slope, BENT_KNEE if bent else 2.0, sign)
    if one_leg:
        legs['l'] = swing(body.hip(-1.0), -slope + FREE_LEG[0], FREE_LEG[1], -1.0)
    arms = carry(s, body, 'none')
    for side, sign in SIDES:
        # the kit's pole is the world's down (standing); hanging head down that turned the arms over (upper arm 146, wrist
        # 83): the same pole in the trunk's frame
        outer = 0.5 + 0.5 * sign
        arms[side]['pole'] = add(add(mul(body.front, 0.5 + 0.5 * outer), mul(body.spine, -1.0)), (0.0, 0.0, sign * 0.25))
        if not incline:
            # level bench (round 188: elbows forward made a knot in front of the chest): the hands on the opposite
            # shoulders, the forearms flat on the chest, the elbows down along it
            arms[side]['pole'] = add(add(mul(body.front, 0.3), mul(body.spine, -1.0)), (0.0, 0.0, sign * 0.35))
    spine = lerp(SPINE_LOW[incline], SPINE[incline], phase)
    joints = s.figure({'pelvis': pelvis, 'lean': lean, 'head': head, 'spine': spine, 'legs': legs, 'arms': arms})
    angle = math.radians(slope)
    under = (math.cos(angle), -math.sin(angle), 0.0)             # where the front of the thighs faces: the cushion is on that side
    along = (-math.sin(angle), -math.cos(angle), 0.0)            # from the hips to the feet
    hip, knee, ankle = joints['r']['hip'], joints['r']['knee'], joints['r']['ankle']
    if bent and not incline:
        # level bench, knees bent (56-1; owner, 192: «тренажёр такой же, как в 56-0, но чуть меняется положение ног»):
        # the machine is built from 56-0's pelvis and straight legs, so every part stands where it stands there
        hip = (base[0], base[1], hip[2])
        straight = swing(hip, -slope, 2.0, 1.0)
        knee, ankle = straight['knee'], straight['ankle']
    frame = s.fresh()
    if not incline:
        # level bench: the cushion lies along the thighs and ends under the hip crease, so the pelvis turns over its edge
        # with the trunk (it ended at the waistband: the trunk folded at the waist over its corner)
        along, under = flat_frame(hip, knee)
    start, end = PAD_ALONG[incline]
    a = add(add((hip[0], hip[1], 0.0), mul(along, start)), mul(under, PAD_UNDER[incline]))
    b = add(add((hip[0], hip[1], 0.0), mul(along, end)), mul(under, PAD_UNDER[incline]))
    post = add(mid(a, b), mul(under, 0.05))
    s.pad(a, b, 0.2, 0.04)
    s.beam(post, (post[0] + 0.06, 0.03, 0.0), 0.07, mat='frame', obj=frame)

    if not incline or bent:
        along, under = flat_frame(knee, ankle)                    # the ankle roller and the foot plate square to the shins
    heel = (ankle[0], ankle[1], 0.0)
    hold = add(add(heel, mul(along, -0.09)), mul(under, -0.1))
    s.blob([(add(hold, (0, 0, 0.22)), 0.045), (add(hold, (0, 0, -0.22)), 0.045)], 'pad')
    s.tube(add(hold, (0, 0, -0.28)), add(hold, (0, 0, 0.28)), 0.013, 'steel', obj=frame)
    plate = add(heel, mul(along, 0.1))
    s.slab([add(add(plate, mul(under, across)), (0, 0, z)) for across in (-0.12, 0.2) for z in (-0.25, 0.25)], 'prop', 0.015)
    top = add(plate, mul(under, -0.1))
    foot = (plate[0] - 0.1, 0.03, 0.0)
    rail = plate[0] - 0.2
    for z in (-0.28, 0.28):
        s.beam(add(hold, (0, 0, z)), add(top, (0, 0, z)), 0.035, mat='frame', obj=frame)
        s.beam(add(top, (0, 0, z)), (foot[0], 0.03, z), 0.045, mat='frame', obj=frame)
        s.beam((rail, 0.03, z), (post[0] + 0.07, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)   # short of the hanging head
    s.beam((post[0] + 0.06, 0.03, -0.28), (post[0] + 0.06, 0.03, 0.28), 0.07, depth=0.06, mat='frame', obj=frame)
    s.beam(add(plate, mul(under, 0.05)), post, 0.05, mat='frame', obj=frame)


def flat_frame(a, b):
    """From `a` to `b` in the side plane, and square to it on the floor's side (where the front of a prone leg faces)."""
    along = norm((b[0] - a[0], b[1] - a[1], 0.0))
    under = (-along[1], along[0], 0.0)
    return along, (under if under[1] < 0.0 else mul(under, -1.0))


def horizontal(s, t, o):
    """«Положение ног»: прямые / согнутые (the knees a little bent, the bend kept). Owner, 192: «тренажёр такой же, как
    и в 56-0, но чуть меняется положение ног» - both on the level bench of 56-0, seen alike; only the knees differ (the
    45-degree machine of round 188 for «согнутые» is dropped)."""
    hyperextension(s, t, o, bent=o.get('Положение ног') == 'согнутые')


def incline(s, t, o):
    """«Опора ног»: две ноги / одна нога (the other leg bent and off the plate)."""
    hyperextension(s, t, o, incline=True, one_leg=o.get('Опора ног') == 'одна нога')


# «Лягушка» legs of our own: knees wide, heels together; up only to about the line of the trunk (the legs sheet's -98 with
# its 62-degree knees drew the thighs ~40 above level: an over-arched lower back, against «не прогибаясь чрезмерно»)
FROG = {'thigh': (-18.0, -90.0), 'knee': 75.0, 'abduct': 35.0, 'heels': 0.03}
# round 188 («стопы сливаются в одну»): the heels well apart, not touching, so the two feet read as two; at the bottom
# the knees less bent, the shins hang back and down (75 there pointed the near sole at the camera)
FROG.update(heels=0.17, knee_low=45.0)     # 0.1: the two shoes still touched half way up


def frog_legs(body, phase):
    legs = {}
    thigh = lerp(FROG['thigh'][0], FROG['thigh'][1], phase)
    a, b = math.radians(thigh), math.radians(FROG['abduct'])
    for side, sign in SIDES:
        hip = body.hip(sign)
        bend = lerp(FROG['knee_low'], FROG['knee'], phase)
        leg = swing(hip, thigh, bend, sign)
        # the thigh out to the side by 'abduct' at every height (swing's abduct is lost when the thigh is level: the knees
        # came together at the top)
        knee = add(hip, mul((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), sign * math.sin(b)), THIGH))
        shin = math.radians(thigh - bend)
        inward = (sign * FROG['heels'] - knee[2]) / SHIN                # the shin from the knee in to the heels
        flat = math.sqrt(max(0.0, 1.0 - inward * inward))
        ankle = add(knee, mul((math.sin(shin) * flat, -math.cos(shin) * flat, inward), SHIN))
        leg.update(knee=knee, ankle=ankle, pole=norm(add(knee, mul(mid(hip, ankle), -1.0))))
        legs[side] = leg
    return legs


def reverse(s, t, o):
    """The legs sheet's reverse hyperextension bench; the trunk lies flat on the cushion, the head in line, frog legs."""
    shadow = Recorder(s, lambda body: frog_legs(body, rep(t)))
    iso.hyperextension(shadow, t, {}, reverse=True)


class Recorder:
    """Passes everything to the stage, and makes the lying trunk flat: 'spine' 0 and the head in line; `legs` (of the
    trunk) replaces the legs."""
    def __init__(self, stage, legs=None):
        self._stage, self._legs = stage, legs

    def figure(self, pose):
        extra = {'legs': self._legs(Body(pose['pelvis'], pose['lean']))} if self._legs else {}
        return self._stage.figure({**pose, 'spine': 0.0, 'head': 1.0, **extra})

    def __getattr__(self, name):
        return getattr(self._stage, name)


VIEW = (24.0, 22.0)         # nearly side-on and from above: the fold at the hips and the back
BENT_VIEW = (16.0, 12.0)    # the 45-degree machine of «согнутые» lower than row 57's: the bent knee in profile
LEVEL_VIEW = (30.0, 10.0)   # level bench: toward the front quarter, the crossed arms on the chest read; 22 up drew the head on the base rail

CLIPS = {
    56: (horizontal, {}, LEVEL_VIEW),        # one machine, one view for both leg options (owner, 192)
    57: (incline, {}, VIEW),
    58: (reverse, {}, (-35.0, 22.0)),
}
