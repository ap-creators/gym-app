"""Draw some variations again: python redo.py <stems, comma separated> [dir with the new combo files]
Their two animations, their frames and their solved poses are removed (kept in animations-before/ beside the scratch
files), the new combo file is taken where one is given, and the next run of run_all.py draws them."""
import glob
import os
import shutil
import sys
import time

W = os.environ.get('ANIMATION_WORK', '.')            # the working folder: combos/, frames/, progress.txt
OUT = os.environ.get('ANIMATION_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets', 'exercise-animations'))
stems = sys.argv[1].split(',')
fresh = sys.argv[2] if len(sys.argv) > 2 else None
keep = W + '/animations-before'
os.makedirs(keep, exist_ok=True)
os.makedirs(W + '/combos-before', exist_ok=True)
for stem in stems:
    if fresh and os.path.exists('%s/%s.json' % (fresh, stem)):
        if not os.path.exists('%s/combos-before/%s.json' % (W, stem)):
            shutil.copy2('%s/combos/%s.json' % (W, stem), '%s/combos-before/%s.json' % (W, stem))
        shutil.copy2('%s/%s.json' % (fresh, stem), '%s/combos/%s.json' % (W, stem))
    moved = removed = 0
    for theme in ('light', 'dark'):
        path = '%s/%s-%s.webp' % (OUT, stem, theme)
        if os.path.exists(path):
            os.replace(path, '%s/%s-%s.webp' % (keep, stem, theme))
            moved += 1
    for path in glob.glob('%s/frames/%s-f[0-9][0-9].png' % (W, stem)) + ['%s/frames/solve-%s.json' % (W, stem)]:
        if os.path.exists(path):
            os.remove(path)
            removed += 1
    print(stem, 'animations set aside', moved, 'frames and poses removed', removed)
with open(W + '/progress.txt', 'a', encoding='utf-8') as file:
    file.write(time.strftime('%d.%m %H:%M') + '  REDO %s\n' % ' '.join(stems))
