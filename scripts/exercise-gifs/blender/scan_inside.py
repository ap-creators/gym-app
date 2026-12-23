"""Joints of the generator's figure that are inside a box (a bench, a step, a wall) or under the floor.
For every variation: the deepest one of every kind, and the frame. python scan_inside.py [depth, m]"""
import json
import os
import sys

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
D = sys.argv[2] if len(sys.argv) > 2 else W + '/combos'
jobs = json.load(open(D + '/jobs.json'))
limit = float(sys.argv[1]) if len(sys.argv) > 1 else 0.03
NAMES = ('shoulder', 'elbow', 'hand', 'hip', 'knee', 'ankle')
def order(stem):
    """Legs stems ('66-3-1') first, then each other sheet ('chest-2-0-1'), rows and options as numbers."""
    parts = stem.split('-')
    prefix = '' if parts[0].isdigit() else parts.pop(0)
    return (prefix, [(not v.isdigit(), int(v) if v.isdigit() else 0, v) for v in parts])      # '12-machine-0' has a word


found = 0
for job in sorted(jobs, key=lambda j: order(j['stem'])):
    exercise = json.load(open('%s/%s.json' % (D, job['stem']), encoding='utf-8'))[0]
    worst = {}
    for index, phase in enumerate(exercise['phases']):
        boxes = [(item['low'], item['high']) for item in phase['props'] if item['kind'] == 'box']
        for side in ('r', 'l'):
            for name in NAMES:
                point = phase['joints'][side].get(name)
                if point is None:
                    continue
                if point[1] < -limit and -point[1] > worst.get(name + ' under the floor', (0.0, 0))[0]:
                    worst[name + ' under the floor'] = (-point[1], index)
                for low, high in boxes:
                    depth = min(min(point[k] - low[k], high[k] - point[k]) for k in range(3))
                    if depth > limit and depth > worst.get(name + ' in a box', (0.0, 0))[0]:
                        worst[name + ' in a box'] = (depth, index)
    if worst:
        found += 1
        print('%-12s ex %3d  %s' % (job['stem'], exercise['number'], '  '.join('%s %.2f at f%d' % (key, *value) for key, value in sorted(worst.items()))))
print('variations with a joint more than %.2f m inside: %d of %d' % (limit, found, len(jobs)))
