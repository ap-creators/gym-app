"""Where the generator asks a hand for a point its arm does not reach: the hand stops short, and what it holds is drawn at the
point that was asked for, away from the hand. For every variation: the largest miss of a hand, and what is at the point.
A hand that the pose has 'placed' (the arms are the movers: chest) is placed from the model's shoulder, not
the figure's: there the miss is how far it is past the reach of the model's arm (chest_kit.reach_along for a fist,
REACH_PALM for a palm), the figure's own arm is not asked."""
import json
import math
import os
import sys

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
D = sys.argv[2] if len(sys.argv) > 2 else W + '/combos'
jobs = json.load(open(D + '/jobs.json'))
limit = float(sys.argv[1]) if len(sys.argv) > 1 else 0.01


sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import chest_kit
from rig import Body


def model_miss(phase, side):
    """How far the hand of this arm is past the reach of the model's arm."""
    pose, arm = phase['pose'], phase['pose']['arms'][side]
    body = Body(pose['pelvis'], pose.get('lean', 0.0))
    shoulder = chest_kit.model_shoulder(body, 1.0 if side == 'r' else -1.0, pose.get('spine'))
    if pose.get('roll'):
        # a body turned about its long axis (pose key 'roll', the right side up)
        roll, sign = math.radians(pose['roll']), 1.0 if side == 'r' else -1.0
        front = [body.front[k] * math.cos(roll) + (0.0, 0.0, 1.0)[k] * math.sin(roll) for k in range(3)]
        across = [(0.0, 0.0, 1.0)[k] * math.cos(roll) - body.front[k] * math.sin(roll) for k in range(3)]
        forward = chest_kit.SHOULDER_FRONT - chest_kit.SHOULDER_FRONT_BEND * chest_kit.spine_bend(body.lean, pose.get('spine'))
        middle = body.at(chest_kit.SHOULDER_UP)
        shoulder = [middle[k] + front[k] * forward + across[k] * sign * chest_kit.SHOULDER_SIDE for k in range(3)]
    if arm.get('shrug'):
        # opt-in arm key 'shrug' (handstand): overhead the collarbone takes the model's shoulder this far toward the hand
        gap = far(shoulder, arm['hand'])
        shoulder = [shoulder[k] + (arm['hand'][k] - shoulder[k]) * arm['shrug'] / gap for k in range(3)]
    way = [arm['hand'][k] - shoulder[k] for k in range(3)]
    reach = chest_kit.REACH_PALM if arm.get('palm') and not arm.get('grip') else chest_kit.reach_along(body, way)
    return far(shoulder, arm['hand']) - reach


def far(a, b):
    return sum((a[k] - b[k]) ** 2 for k in range(3)) ** 0.5


def point_of(item):
    return item.get('at') or item.get('handle') or item.get('centre')


found = 0
for job in jobs:
    exercise = json.load(open('%s/%s.json' % (D, job['stem']), encoding='utf-8'))[0]
    worst = {}
    for index, phase in enumerate(exercise['phases']):
        for side in ('r', 'l'):
            arm = phase['pose']['arms'][side]
            if 'hand' not in arm:
                continue
            miss = model_miss(phase, side) if arm.get('placed') else far(phase['joints'][side]['hand'], arm['hand'])
            if miss <= limit:
                continue
            near = []
            for item in phase['props']:
                at = point_of(item)
                if at is None:
                    continue
                if item['kind'] == 'bar':
                    off = ((arm['hand'][0] - at[0]) ** 2 + (arm['hand'][1] - at[1]) ** 2) ** 0.5
                    if off < 0.05:
                        near.append('bar')
                elif item['kind'] == 'disc':
                    if far(arm['hand'], at) < item['radius'] + 0.08:
                        near.append('disc')
                elif far(arm['hand'], at) < 0.2:
                    near.append(item['kind'])
            grip = 'grip' if arm.get('grip') else 'palm' if arm.get('palm') else 'free'
            key = (side, grip, ','.join(sorted(set(near))) or '-')
            if miss > worst.get(key, (0.0, 0))[0]:
                worst[key] = (miss, index, sum(1 for p in exercise['phases'] if 'hand' in p['pose']['arms'][side] and (model_miss(p, side) if p['pose']['arms'][side].get('placed') else far(p['joints'][side]['hand'], p['pose']['arms'][side]['hand'])) > limit))
    if worst:
        found += 1
        print('%-12s ex %3d  %s' % (job['stem'], exercise['number'], '  '.join('%s %s %s: %.3f at f%d, frames %d' % (*key, *value) for key, value in sorted(worst.items()))))
print('variations with a miss over %.3f: %d of %d' % (limit, found, len(jobs)))
