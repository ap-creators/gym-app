"""Which variations the generator now moves differently: python diff_combos.py <old dir> <new dir>
Numbers are compared to a tenth of a millimetre."""
import json
import os
import sys

old_dir, new_dir = sys.argv[1], sys.argv[2]


def differ(a, b, path=''):
    if isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(set(a) | set(b)):
            if key not in a or key not in b:
                return path + '/' + key + ' (only in one)'
            found = differ(a[key], b[key], path + '/' + key)
            if found:
                return found
        return None
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return path + ' (length %d -> %d)' % (len(a), len(b))
        for index, (x, y) in enumerate(zip(a, b)):
            found = differ(x, y, '%s[%d]' % (path, index))
            if found:
                return found
        return None
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        return None if abs(a - b) < 1e-4 else '%s %.4f -> %.4f' % (path, a, b)
    return None if a == b else '%s %r -> %r' % (path, a, b)


jobs = json.load(open(os.path.join(new_dir, 'jobs.json')))
changed = []
for job in jobs:
    old_path = os.path.join(old_dir, job['stem'] + '.json')
    if not os.path.exists(old_path):
        print(job['stem'], 'is new')
        changed.append(job['stem'])
        continue
    found = differ(json.load(open(old_path, encoding='utf-8')), json.load(open(os.path.join(new_dir, job['stem'] + '.json'), encoding='utf-8')))
    if found:
        changed.append(job['stem'])
        print(job['stem'], found[:160])
print('changed', len(changed), 'of', len(jobs), ' '.join(changed))
