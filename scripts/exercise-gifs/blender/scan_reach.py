"""Feet the model's leg cannot reach: python scan_reach.py [combos dir] [limit, m]
The model that is drawn has its own foot (the ankle further behind the ball and lower) and wider hips, and its leg is no
longer than the generator's. Where the generator's leg is all but straight the model's foot stops short of its place:
it comes off the floor or off the platform. For every variation: the worst frame of each leg and how far it is short."""
import json
import math
import os
import sys

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
combos = sys.argv[1] if len(sys.argv) > 1 else W + '/combos'
limit = float(sys.argv[2]) if len(sys.argv) > 2 else 0.003
S = 1.035
LEG_M, HIP_HALF_M = 0.9006 / S, 0.1142 / S
BALL, ANKLE_HEIGHT = 0.118, 0.08
RISE, BACK, UP = 0.0366 / S, 0.1474 / S, 0.0393 / S


def order(stem):
    """Legs stems ('66-3-1') first, then each other sheet ('chest-2-0-1'), rows and options as numbers."""
    parts = stem.split('-')
    prefix = '' if parts[0].isdigit() else parts.pop(0)
    return (prefix, [(not v.isdigit(), int(v) if v.isdigit() else 0, v) for v in parts])      # '12-machine-0' has a word


def norm(v):
    size = math.sqrt(sum(a * a for a in v)) or 1.0
    return [a / size for a in v]


def model_ankle(leg, joints):
    toe, sole = norm(joints['toe']), norm(joints['sole'])
    ankle = joints['ankle']
    ball = [ankle[k] + toe[k] * BALL - sole[k] * ANKLE_HEIGHT for k in range(3)]
    ground = norm(leg['ground']) if leg.get('ground') else None
    if ground is not None and sum(a * b for a, b in zip(toe, ground)) > -0.03:
        ground = None
    over = ground or sole
    along = sum(a * b for a, b in zip(toe, sole))
    forward = norm([toe[k] - sole[k] * along for k in range(3)])
    return [ball[k] + over[k] * RISE - forward[k] * BACK + sole[k] * UP for k in range(3)]


jobs = json.load(open(combos + '/jobs.json'))
found = 0
for job in sorted(jobs, key=lambda j: order(j['stem'])):
    exercise = json.load(open('%s/%s.json' % (combos, job['stem']), encoding='utf-8'))[0]
    worst = {}
    for index, phase in enumerate(exercise['phases']):
        for side, sign in (('r', 1.0), ('l', -1.0)):
            if phase['pose']['legs'][side].get('knee'):
                continue                                  # a leg that hangs free is laid by its knee
            joints = phase['joints'][side]
            hip = list(joints['hip'])
            hip[2] = phase['pose']['pelvis'][2] + sign * HIP_HALF_M
            if phase['pose'].get('roll'):
                # a body turned about its long axis (pose key 'roll', the right side up): the hips are one over the other
                lean, roll = math.radians(phase['pose'].get('lean', 0.0)), math.radians(phase['pose']['roll'])
                across = (-math.cos(lean) * math.sin(roll), math.sin(lean) * math.sin(roll), math.cos(roll))
                hip = [phase['pose']['pelvis'][k] + across[k] * sign * HIP_HALF_M for k in range(3)]
            ankle = model_ankle(phase['pose']['legs'][side], joints)
            short = math.dist(hip, ankle) - (LEG_M - 0.003 / S)
            if short > worst.get(side, (limit, 0))[0]:
                worst[side] = (short, index)
    if worst:
        found += 1
        print('%-12s ex %3d  %s' % (job['stem'], exercise['number'], '  '.join('%s short by %.3f at f%d' % (side, *value) for side, value in sorted(worst.items()))))
print('variations with a foot out of reach: %d of %d' % (found, len(jobs)))
