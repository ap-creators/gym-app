"""Feet that go into the floor: python scan_floor.py [combos dir] [depth, m]
For every variation, each foot's lowest point over the loop (its heel or the tips of its toes) where that is under the floor."""
import json
import math
import os
import sys

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
combos = sys.argv[1] if len(sys.argv) > 1 else W + '/combos'
limit = float(sys.argv[2]) if len(sys.argv) > 2 else 0.012


def order(stem):
    """Legs stems ('66-3-1') first, then each other sheet ('chest-2-0-1'), rows and options as numbers."""
    parts = stem.split('-')
    prefix = '' if parts[0].isdigit() else parts.pop(0)
    return (prefix, [(not v.isdigit(), int(v) if v.isdigit() else 0, v) for v in parts])      # '12-machine-0' has a word


def norm(v):
    size = math.sqrt(sum(a * a for a in v)) or 1.0
    return [a / size for a in v]


names = sorted((name[:-5] for name in os.listdir(combos) if name.endswith('.json') and name != 'jobs.json'), key=order)
found = 0
for stem in names:
    exercise = json.load(open('%s/%s.json' % (combos, stem), encoding='utf-8'))[0]
    worst = {}
    for index, phase in enumerate(exercise['phases']):
        for side in ('r', 'l'):
            joints = phase['joints'][side]
            toe, sole, ankle = norm(joints['toe']), norm(joints['sole']), joints['ankle']
            # a foot that stands on its toes keeps them flat on the floor: its lowest points are the heel and the ball
            tips = (-0.06, 0.118) if phase['pose']['legs'][side].get('ground') else (-0.06, 0.19)
            low = min(ankle[1] - sole[1] * 0.08 + toe[1] * along for along in tips)
            low = min(low, ankle[1] - 0.05, joints['knee'][1] - 0.045)
            if low < worst.get(side, (-limit, 0))[0]:
                worst[side] = (low, index)
    if worst:
        found += 1
        print('%-12s ex %3d  %s' % (stem, exercise['number'], '  '.join('%s foot or knee %.3f at f%d' % (side, *value) for side, value in sorted(worst.items()))))
print('variations with a foot under the floor: %d of %d' % (found, len(names)))
