"""Lunges of every kind and step-ups. The near (right) leg is the working one."""
import math

from rig import lerp, lerp3, rep, ease, way, part, within_reach, Body, planted, swing, LEG, HIP_HALF, SIDES
from kit import load_of, carry, arms_of, shoulder_sled

LUNGE_LOADS = {'bar': 'bar_back', 'db': 'db', 'none': 'hips'}
TOES = 0.16      # heel height of a foot that stands on its toes

# kind -> front foot (x, z) at start and at the bottom, rear foot (x, z, heel rise) likewise,
# pelvis (x, y, z) and lean at the top and at the bottom. z is to the figure's right.
KINDS = {
    'static':   {'front': ((0.3, 0.1), (0.3, 0.1)), 'rear': ((-0.6, -0.1, TOES), (-0.6, -0.1, TOES)),
                 'pelvis': ((-0.1, 0.84, 0.0), (-0.14, 0.5, 0.0)), 'lean': (5.0, 9.0)},
    'reverse':  {'front': ((0.0, 0.1), (0.0, 0.1)), 'rear': ((0.0, -0.1, 0.0), (-0.72, -0.1, TOES)),
                 'pelvis': ((-0.02, 0.945, 0.0), (-0.3, 0.5, 0.0)), 'lean': (4.0, 14.0)},
    'forward':  {'front': ((0.0, 0.1), (0.72, 0.1)), 'rear': ((0.0, -0.1, 0.0), (0.0, -0.1, TOES)),
                 'pelvis': ((-0.02, 0.945, 0.0), (0.4, 0.5, 0.0)), 'lean': (4.0, 10.0)},
    'diagonal': {'front': ((0.0, 0.1), (0.56, 0.44)), 'rear': ((0.0, -0.1, 0.0), (0.0, -0.1, TOES)),
                 'pelvis': ((-0.02, 0.945, 0.0), (0.28, 0.5, 0.2)), 'lean': (4.0, 12.0)},
    'side':     {'front': ((0.0, 0.1), (0.0, 0.82)), 'rear': ((0.0, -0.1, 0.0), (0.0, -0.1, 0.0)),
                 'pelvis': ((-0.02, 0.945, 0.0), (-0.22, 0.56, 0.46)), 'lean': (4.0, 36.0)},
    'cross':    {'front': ((0.0, 0.1), (0.0, 0.1)), 'rear': ((0.0, -0.1, 0.0), (-0.5, 0.32, TOES)),
                 'pelvis': ((-0.02, 0.945, 0.0), (-0.2, 0.52, 0.1)), 'lean': (4.0, 16.0)},
}


def flip(foot):
    """The same foot on the other side of the body."""
    mirrored = dict(foot)
    for key in ('ankle', 'toe', 'sole', 'pole', 'knee'):
        if key in mirrored:
            mirrored[key] = (mirrored[key][0], mirrored[key][1], -mirrored[key][2])
    return mirrored


def spot_lunge(s, t, o, kind='static', load='bar_back', machine=None, alternate=False, knee_raise=False):
    """machine: None, 'smith', 'hack' (pads behind) or 'hack_reverse' (pads in front)."""
    load = LUNGE_LOADS[load_of(o, None)] if 'Отягощение' in o else load
    bosu = o.get('Поверхность') == 'BOSU'
    hover = o.get('Опора второй ноги') == 'без опоры'
    mirror = alternate and t >= 0.5
    if alternate:
        t = (t * 2) % 1.0
    # whole numbers of frames each way (see rig.rep): 20 frames a step when the legs alternate, 22 with the knee raise
    phase = rep(t, 9 / 22, 1 / 22, 9 / 22) if knee_raise else rep(t, 8 / 20, 1 / 20, 8 / 20) if alternate else rep(t)
    spec = KINDS[kind]
    (fx0, fz0), (fx1, fz1) = spec['front']
    (rx0, rz0, rr0), (rx1, rz1, rr1) = spec['rear']
    fixed = machine is not None     # the bar or the pads only travel up and down
    top, low = spec['pelvis']
    if fixed:
        # In a machine the bar or the pads have one line: the body moves neither forward nor sideways.
        top, low = (top[0], top[1], 0.0), (low[0], low[1], 0.0)
        if kind == 'side':
            # the leg that steps out is the one that bends and takes the weight; under the bar the step and the shift of the hips are short
            (fx0, fz0), (fx1, fz1) = (0.0, 0.12), (0.0, 0.62)
            (rx0, rz0, rr0), (rx1, rz1, rr1) = (0.0, -0.12, 0.0), (0.0, -0.12, 0.0)
            low = (-0.06, 0.63, 0.18)
    front_moves, rear_moves = (fx0, fz0) != (fx1, fz1), (rx0, rz0) != (rx1, rz1)
    if fixed and (fx0 != fx1 or rx0 != rx1):
        # The body stays on the line of the bar: it starts upright with the feet under it, and both feet step away from that line.
        fx0 = rx0 = low[0]
        top = (low[0], top[1], top[2])
        front_moves = rear_moves = True
    elif fixed:
        reach = max(abs(low[0] - fx0), abs(low[0] - rx0) * 0.6)
        top = (low[0], 0.08 + math.sqrt(max(0.3, (LEG * 0.99) ** 2 - reach ** 2)), top[2])
    # A step comes first and the body sinks after it: the foot leaves the floor and lands before the knees bend deep.
    stepping = (front_moves or rear_moves) and not knee_raise
    stride = min(1.0, phase / 0.9) if stepping else phase
    front_stride = rear_stride = stride
    if stepping and front_moves and rear_moves:
        # two feet to move: one at a time, so that the body always stands on the other
        front_stride, rear_stride = min(1.0, phase / 0.5), min(1.0, max(0.0, (phase - 0.42) / 0.5))
    lift = (lambda part: math.sin(math.pi * part ** 1.8)) if stepping else (lambda part: math.sin(math.pi * phase))   # a travelling foot leaves the floor
    dome = 0.19 if bosu else 0.0
    if knee_raise:
        sink = ease(max(0.0, (phase - 0.45) / 0.55))
    elif stepping:
        sink = ease(max(0.0, (phase - (0.78 if front_moves and rear_moves else 0.7)) / (0.22 if front_moves and rear_moves else 0.3)))
    else:
        sink = phase
    front_lift = (0.13 if stepping else 0.07) * lift(front_stride) if front_moves else 0.0
    front = planted(lerp(fx0, fx1, front_stride), lerp(fz0, fz1, front_stride), 1.0, {'side': 14.0, 'diagonal': 30.0 * front_stride + 4.0}.get(kind, 4.0), 0.0,
                    dome * (front_stride if front_moves else 1.0) + front_lift)
    if kind == 'diagonal':
        # The knee stays over the foot and never falls in: it bends in the upright plane through the hip and the ankle,
        # so at the bottom the shin stands square to the floor.
        ahead = 0.4 * (1.0 - sink)
        front['pole'] = (front['toe'][0] * ahead, 1.0, front['toe'][2] * ahead)
    rear_lift = 0.1 * lift(rear_stride) if rear_moves else 0.0
    # A foot that steps back lands on its toes. A foot that stays to carry the body keeps flat while the other one
    # is in the air, and its heel comes up only as the body sinks: nothing looks like a jump.
    rear = planted(lerp(rx0, rx1, rear_stride), -lerp(rz0, rz1, rear_stride), -1.0, 0.0, lerp(rr0, rr1, rear_stride if rear_moves else sink),
                   rear_lift + (0.1 * phase if hover else 0.0))
    if knee_raise:
        # «Цапля»: the stepping knee comes up high before the foot goes forward.
        raised = math.sin(math.pi * min(1.0, phase / 0.55))
        front['ankle'] = (front['ankle'][0] + 0.1 * raised, front['ankle'][1] + 0.5 * raised, front['ankle'][2])
        front['toe'] = (math.cos(0.5 * raised), -math.sin(0.5 * raised), 0.0)
        front['sole'] = (math.sin(0.5 * raised), math.cos(0.5 * raised), 0.0)
    pelvis = lerp3(top, low, sink)
    if stepping:
        # the hips travel with the step and go down only when the foot has landed
        pelvis = (lerp(top[0], low[0], 0.5 * (stride + sink)), pelvis[1], lerp(top[2], low[2], 0.5 * (stride + sink)))
    if bosu:
        pelvis = (pelvis[0], pelvis[1] + dome * 0.5 * (sink if front_moves else 1.0), pelvis[2])
    # The hips are never higher than a standing leg can reach: a foot that carries the body stays on the floor.
    for sign, foot, lifted in ((1.0, front, front_lift), (-1.0, rear, rear_lift)):
        if lifted < 0.005 and not (hover and sign < 0):
            dx, dz = foot['ankle'][0] - pelvis[0], foot['ankle'][2] - (pelvis[2] + sign * HIP_HALF)
            pelvis = (pelvis[0], min(pelvis[1], foot['ankle'][1] + math.sqrt(max(0.01, (LEG * 0.985) ** 2 - dx * dx - dz * dz))), pelvis[2])
    lean = lerp(spec['lean'][0], spec['lean'][1], sink)
    if fixed:
        lean = 5.0
    legs = {'r': front, 'l': rear}
    if mirror:
        legs = {'r': flip(rear), 'l': flip(front)}
        pelvis = (pelvis[0], pelvis[1], -pelvis[2])
    body = Body(pelvis, lean)
    if machine in ('hack', 'hack_reverse'):
        arms = shoulder_sled(s, body, behind=machine == 'hack')
    elif kind == 'side' and load == 'db' and machine is None:
        # The hips go to the side over the bent leg and the trunk leans over it. Dumbbells left at the width they hang at
        # beside the hips would come down on the two knees: they come together in front and go down between the knees.
        # On the way the thigh of the stepping leg comes up and out under the hand of its side: the hands go forward first,
        # clear of it (further over a BOSU, where the knee comes higher), and only then inward.
        ahead = (0.26 if bosu else 0.22) * ease(min(1.0, stride / 0.4)) * (1.0 - 0.45 * sink)
        inward = ease(max(0.0, (stride - 0.5) / 0.5))
        arms = carry(s, body, load, x=body.shoulder(1.0)[0] + 0.02 + ahead + 0.06 * sink, spread=lerp(0.29, 0.11, inward))
    else:
        arms = carry(s, body, 'smith_back' if machine == 'smith' else load)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': legs, 'arms': arms})
    if bosu:
        s.bosu((fx1 + 0.04, 0.0, fz1))



LAND = 0.58      # the share of the way down at which a stepping foot is back on the floor


def lunge(s, t, o, kind='static', load='bar_back', machine=None, alternate=False, knee_raise=False):
    """machine: None, 'smith', 'hack' (pads behind) or 'hack_reverse' (pads in front)."""
    hover = o.get('Опора второй ноги') == 'без опоры'
    if kind == 'static' and not hover:
        return spot_lunge(s, t, o, kind, load, machine)
    if machine is not None:
        return machine_lunge(s, t, o, kind, machine, hover)
    return step_lunge(s, t, o, kind, load, alternate, knee_raise)


def step_lunge(s, t, o, kind, load, alternate=False, knee_raise=False):
    """A lunge with a step. The foot that steps leaves the floor, travels and lands in the first part of the way down; the
    body begins to sink while the foot is still in the air and goes on down after it has landed, so the step and the
    descent are one movement, with no stop between them. The other foot keeps its place for the whole loop."""
    load = LUNGE_LOADS[load_of(o, None)] if 'Отягощение' in o else load
    bosu = o.get('Поверхность') == 'BOSU'
    mirror = alternate and t >= 0.5
    if alternate:
        t = (t * 2) % 1.0
    u = way(t, 12 / 28, 2 / 28, 12 / 28) if alternate else way(t)
    spec = KINDS[kind]
    (fx0, fz0), (fx1, fz1) = spec['front']
    (rx0, rz0, rr0), (rx1, rz1, rr1) = spec['rear']
    top, low = spec['pelvis']
    front_moves = (fx0, fz0) != (fx1, fz1)
    land = 0.68 if knee_raise else LAND
    stride = part(u, 0.2, land) if knee_raise else part(u, 0.0, land)
    sink = part(u, 0.42, 1.0) if knee_raise else part(u, 0.28, 1.0)
    in_air = math.sin(math.pi * min(1.0, u / land)) ** 2
    dome = 0.19 if bosu else 0.0
    front_stride, rear_stride = (stride, 0.0) if front_moves else (0.0, stride)
    front_lift = (0.0 if knee_raise else 0.12 * in_air) if front_moves else 0.0
    front = planted(lerp(fx0, fx1, front_stride), lerp(fz0, fz1, front_stride), 1.0, {'side': 14.0, 'diagonal': 30.0 * front_stride + 4.0}.get(kind, 4.0), 0.0,
                    dome * (front_stride if front_moves else 1.0) + front_lift)
    if kind == 'diagonal':
        # The knee stays over the foot and never falls in: it bends in the upright plane through the hip and the ankle,
        # so at the bottom the shin stands square to the floor.
        ahead = 0.4 * (1.0 - sink)
        front['pole'] = (front['toe'][0] * ahead, 1.0, front['toe'][2] * ahead)
    rear_lift = 0.0 if front_moves else 0.1 * in_air
    # A foot that steps back lands on its toes. A foot that stays to carry the body keeps flat while the other one is in the
    # air, and its heel comes up only as the body sinks.
    rear = planted(lerp(rx0, rx1, rear_stride), -lerp(rz0, rz1, rear_stride), -1.0, 0.0, lerp(rr0, rr1, sink if front_moves else rear_stride), rear_lift)
    if knee_raise:
        # «Цапля»: the knee of the stepping leg comes up high first, and the foot goes forward and down from there.
        raised = in_air
        front['ankle'] = (front['ankle'][0] + 0.1 * raised, front['ankle'][1] + 0.5 * raised, front['ankle'][2])
        front['toe'] = (math.cos(0.5 * raised), -math.sin(0.5 * raised), 0.0)
        front['sole'] = (math.sin(0.5 * raised), math.cos(0.5 * raised), 0.0)
    travel = 0.5 * (stride + sink)
    lift = dome * 0.5 * (sink if front_moves else 1.0)
    # the hips start from as high as the legs of the model stand, and are never higher than the legs that stand can reach
    start = (top[0], top[1] + (0.0 if front_moves else dome * 0.5), top[2])
    start = within_reach(start, [(planted(fx0, fz0, 1.0, 4.0, 0.0, 0.0 if front_moves else dome), 1.0), (planted(rx0, -rz0, -1.0), -1.0)])
    pelvis = (lerp(top[0], low[0], travel), lerp(start[1], low[1] + lift, sink), lerp(top[2], low[2], travel))
    standing = [(rear, -1.0)] if front_moves else [(front, 1.0)]
    if u >= land or u <= 0.0:
        standing = [(front, 1.0), (rear, -1.0)]
    pelvis = within_reach(pelvis, standing)
    lean = lerp(spec['lean'][0], spec['lean'][1], sink)
    legs = {'r': front, 'l': rear}
    if mirror:
        legs = {'r': flip(rear), 'l': flip(front)}
        pelvis = (pelvis[0], pelvis[1], -pelvis[2])
    body = Body(pelvis, lean)
    if kind == 'side' and load == 'db':
        # The hips go to the side over the bent leg and the trunk leans over it. Dumbbells left at the width they hang at
        # beside the hips would come down on the two knees: they come together in front and go down between the knees.
        # On the way the thigh of the stepping leg comes up and out under the hand of its side: the hands go forward first,
        # clear of it (further over a BOSU, where the knee comes higher), and only then inward.
        ahead = (0.26 if bosu else 0.22) * ease(min(1.0, stride / 0.4)) * (1.0 - 0.45 * sink)
        inward = ease(max(0.0, (stride - 0.5) / 0.5))
        arms = carry(s, body, load, x=body.shoulder(1.0)[0] + 0.02 + ahead + 0.06 * sink, spread=lerp(0.29, 0.11, inward))
    elif kind == 'diagonal' and load == 'db':
        # the thigh of the leg that steps out goes forward and to the side under the hand of its side: the dumbbells hang
        # a little wider and a little further back, clear of it
        arms = carry(s, body, load, x=body.shoulder(1.0)[0] + 0.02 - 0.07 * stride, spread=lerp(0.29, 0.35, stride))
    else:
        arms = carry(s, body, load)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': legs, 'arms': arms})
    if bosu:
        s.bosu((fx1 + 0.04, 0.0, fz1))


# In a machine: where the foot that carries the body stands (x from the line of the hips, z), where the foot that steps starts
# and lands (x, z, heel rise), the hips at the bottom (height, z) and how deep the rails stand from the shoulders in a hack machine.
MACHINE = {
    'reverse':  {'stay': (0.26, 0.1), 'step': ((0.26, -0.1, 0.0), (-0.5, -0.1, TOES)), 'low': (0.5, 0.0), 'stays': 'r'},
    'cross':    {'stay': (0.22, 0.1), 'step': ((0.22, -0.1, 0.0), (-0.3, 0.3, TOES)), 'low': (0.52, 0.0), 'stays': 'r'},
    # (forward: the foot that stays stands nearer the middle of the machine, and the other comes back almost beside it)
    'forward':  {'stay': (-0.3, -0.1), 'step': ((-0.22, 0.1, 0.0), (0.44, 0.1, 0.0)), 'low': (0.5, 0.0), 'stays': 'l'},
    'diagonal': {'stay': (-0.4, -0.1), 'step': ((0.08, 0.1, 0.0), (0.4, 0.4, 0.0)), 'low': (0.5, 0.0), 'stays': 'l'},
    'side':     {'stay': (0.1, -0.12), 'step': ((0.1, 0.12, 0.0), (0.1, 0.78, 0.0)), 'low': (0.56, 0.4), 'stays': 'l'},
}


HOVER = 0.03               # a leg that touches nothing: its knee, heel and toes stay this far over the floor


def over_floor(leg):
    """The lowest point of a leg that hangs free: its knee, its heel or the tips of its toes."""
    toe, sole, ankle = leg['toe'], leg['sole'], leg['ankle']
    foot = min(ankle[1] - sole[1] * 0.08 + toe[1] * along for along in (-0.06, 0.19))
    return min(foot, ankle[1] - 0.05, leg['knee'][1] - 0.045)


def machine_lunge(s, t, o, kind, machine, hover=False):
    """A lunge in a Smith machine or a hack machine. The bar or the pads go up and down one line, so the trunk stays on that
    line and the machine stands still; the foot that carries the body keeps its place for the whole loop, and only the other
    foot steps. Where a forward step would take the hips with it, the standing foot stays behind the line from the start.
    `hover`: the second leg touches nothing: it hangs a little behind the body all the time."""
    u = way(t)
    line = 0.0                                          # the x of the hips, the same in every frame
    sink = part(u, 0.0 if hover else 0.28, 1.0)
    if hover:
        # One leg works, the foot under the knee at the bottom. The other trails a little behind and touches nothing: its
        # knee is only half bent, and at the bottom the knee and the toes are just over the floor.
        front = planted(line + (0.44 if kind == 'static' else 0.32), 0.1, 1.0, 4.0)
        high = within_reach((line, 0.95, 0.0), [(front, 1.0)])[1]
        pelvis = (line, lerp(high, 0.5, sink), 0.0)
        hip, thigh, point = Body(pelvis, 5.0).hip(-1.0), lerp(-10.0, -24.0, sink), lerp(10.0, 0.0, sink)
        bend, most = lerp(44.0, 84.0, sink), 130.0
        rear = swing(hip, thigh, bend, -1.0, point=point)
        if over_floor(rear) < HOVER:
            # the body comes down faster than the leg folds: the knee bends as much more as keeps the foot off the floor
            for _ in range(14):
                middle = 0.5 * (bend + most)
                bend, most = (bend, middle) if over_floor(swing(hip, thigh, middle, -1.0, point=point)) >= HOVER else (middle, most)
            rear = swing(hip, thigh, most, -1.0, point=point)
    else:
        spec = MACHINE[kind]
        stride = part(u, 0.0, LAND)
        in_air = math.sin(math.pi * min(1.0, u / LAND)) ** 2
        (x0, z0, r0), (x1, z1, r1) = spec['step']
        height, across = spec['low']
        if spec['stays'] == 'r':
            # the front foot carries the body; the other steps back (behind it, or across behind it) and lands on its toes
            front = planted(line + spec['stay'][0], spec['stay'][1], 1.0, 4.0)
            rear = planted(line + lerp(x0, x1, stride), -lerp(z0, z1, stride), -1.0, 0.0, lerp(r0, r1, stride), 0.1 * in_air)
            stays, steps = (front, 1.0), (rear, -1.0)
        else:
            # the rear foot carries the body and its heel comes up as the body sinks; the other steps forward or out
            toe = {'side': 14.0, 'diagonal': 30.0 * stride + 4.0}.get(kind, 4.0)
            front = planted(line + lerp(x0, x1, stride), lerp(z0, z1, stride), 1.0, toe, 0.0, 0.12 * in_air)
            rear = planted(line + spec['stay'][0], -spec['stay'][1], -1.0, 0.0, 0.0 if kind == 'side' else TOES * sink)
            stays, steps = (rear, -1.0), (front, 1.0)
            if kind == 'diagonal':
                ahead = 0.4 * (1.0 - sink)
                front['pole'] = (front['toe'][0] * ahead, 1.0, front['toe'][2] * ahead)
        if spec['stays'] == 'r':
            first = [(front, 1.0), (planted(line + x0, -z0, -1.0), -1.0)]
        else:
            first = [(planted(line + x0, z0, 1.0, 4.0), 1.0), (planted(line + spec['stay'][0], -spec['stay'][1], -1.0), -1.0)]
        high = within_reach((line, 0.95, 0.0), first)[1]
        pelvis = (line, lerp(high, height, sink), across * 0.5 * (stride + sink))
        pelvis = within_reach(pelvis, [stays, steps] if u >= LAND or u <= 0.0 else [stays])
    lean = 5.0
    body = Body(pelvis, lean)
    if machine == 'smith':
        arms = carry(s, body, 'smith_back')
    else:
        # the rails stand clear of the feet: behind the foot that stays back, or beyond the foot that steps forward
        arms = shoulder_sled(s, body, behind=machine == 'hack', off=0.3 if kind == 'static' else 0.62 if machine == 'hack' else 0.72)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': {'r': front, 'l': rear}, 'arms': arms})


def bulgarian(s, t, o, machine=None):
    """Rear foot on a bench."""
    load = LUNGE_LOADS[load_of(o, 'bar')]
    phase = rep(t)
    front = planted(0.0, 0.1, 1.0, 4.0)
    # the top of the rear foot lies on the edge of the bench; the shin comes to it from in front, clear of the bench
    rear = {'ankle': (-0.74, 0.455, -0.1), 'toe': (-0.985, -0.17, 0.0), 'sole': (0.17, -0.985, 0.0), 'pole': (0.6, -1.0, 0.0)}
    pelvis = (-0.24, lerp(0.86, 0.52, phase), 0.0) if machine else (lerp(-0.2, -0.3, phase), lerp(0.88, 0.52, phase), 0.0)
    lean = 6.0 if machine else lerp(6.0, 18.0, phase)
    body = Body(pelvis, lean)
    arms = carry(s, body, 'smith_back' if machine == 'smith' else load)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': {'r': front, 'l': rear}, 'arms': arms})
    s.box((-1.16, 0.0, -0.32), (-0.8, 0.42, 0.32))


def step_up(s, t, o):
    load = LUNGE_LOADS[load_of(o, 'bar')]
    phase = rep(t)
    height = 0.36
    front = planted(0.3, 0.1, 1.0, 4.0, 0.0, height)
    lift = math.sin(math.pi * phase)
    rear = planted(lerp(-0.12, 0.3, phase), 0.1, -1.0, 0.0, 0.1 * lift, lerp(0.0, height, ease(phase * 1.15)) + 0.04 * lift)
    pelvis = (lerp(0.0, 0.28, phase), lerp(0.93, height + 0.945, phase), 0.0)
    pelvis = within_reach(pelvis, [(front, 1.0)])               # the leg of the model reaches the step
    lean = lerp(14.0, 4.0, phase)
    body = Body(pelvis, lean)
    s.figure({'pelvis': pelvis, 'lean': lean, 'legs': {'r': front, 'l': rear}, 'arms': carry(s, body, load)})
    s.box((0.12, 0.0, -0.38), (0.66, height, 0.38))
