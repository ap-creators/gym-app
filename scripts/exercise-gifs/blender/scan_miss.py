"""Where the generator asks a hand for a point its arm does not reach: the hand stops short, and what it holds is drawn at the
point that was asked for, away from the hand. For every variation: the largest miss of a hand, and what is at the point."""
import json
import os
import sys

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
D = sys.argv[2] if len(sys.argv) > 2 else W + '/combos'
jobs = json.load(open(D + '/jobs.json'))
limit = float(sys.argv[1]) if len(sys.argv) > 1 else 0.01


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
            miss = far(phase['joints'][side]['hand'], arm['hand'])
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
                worst[key] = (miss, index, sum(1 for p in exercise['phases'] if far(p['joints'][side]['hand'], p['pose']['arms'][side].get('hand', p['joints'][side]['hand'])) > limit))
    if worst:
        found += 1
        print('%-12s ex %3d  %s' % (job['stem'], exercise['number'], '  '.join('%s %s %s: %.3f at f%d, frames %d' % (*key, *value) for key, value in sorted(worst.items()))))
print('variations with a miss over %.3f: %d of %d' % (limit, found, len(jobs)))
