"""Which muscle shows on every point of the skin of the one-piece body.

The body is put into the pose of the anatomy atlas (BodyParts3D). Each part of the body - the
trunk, a thigh, a shin, an upper arm, a forearm - is then unrolled round its own axis, and at
every height and bearing the muscle of the atlas that lies farthest out is the one that shows.
That gives a clean map: one muscle per patch of skin, with sharp borders between them.

From the map come, for every vertex of the skin: the lines between the muscles, the rows of the
abdominal muscle, which muscle group the point belongs to, and a coordinate across the fibres
of its muscle. It is worked out once and kept next to the model.
"""
import math
import os

import numpy as np

import body_mesh
import human_mesh

VERSION = 5
# sheets that cover other muscles in the atlas: their tendon part over the belly is left out
SHEETS = ('external oblique', 'internal oblique', 'transversus abdominis')
# the muscles that show under the skin; the heads and parts of one muscle count as one
ARM = ('deltoid', 'biceps brachii', 'triceps brachii', 'brachialis', 'brachioradialis', 'flexor carpi', 'extensor carpi', 'extensor digitorum',
       'palmaris longus', 'pronator teres')
LEG = ('gluteus maximus', 'gluteus medius', 'tensor fasciae latae', 'rectus femoris', 'vastus lateralis', 'vastus medialis', 'sartorius',
       'gracilis', 'adductor longus', 'adductor magnus', 'biceps femoris', 'semitendinosus', 'semimembranosus', 'gastrocnemius', 'soleus',
       'tibialis anterior', 'fibularis longus', 'extensor digitorum longus')
TRUNK = ('pectoralis major', 'deltoid', 'trapezius', 'latissimus dorsi', 'rectus abdominis', 'external oblique', 'serratus anterior',
         'infraspinatus', 'teres major', 'sternocleidomastoid', 'iliocostalis', 'longissimus thoracis', 'gluteus maximus', 'gluteus medius',
         'tensor fasciae latae')
SURFACE = ('extensor digitorum longus',) + tuple(dict.fromkeys(TRUNK + ARM + LEG))        # the longer name is tried first
GROUP_OF = {'rectus femoris': 'quads', 'vastus lateralis': 'quads', 'vastus medialis': 'quads',
            'biceps femoris': 'hamstrings', 'semitendinosus': 'hamstrings', 'semimembranosus': 'hamstrings',
            'gluteus maximus': 'glutes', 'gluteus medius': 'glutes',
            'gracilis': 'adductors', 'adductor longus': 'adductors', 'adductor magnus': 'adductors',
            'gastrocnemius': 'calves', 'soleus': 'calves'}
# where the fibres of the flat muscles run on the right side of the body (x forward, y up, z right)
FIBRES = {'pectoralis major': (0.0, 0.2, 1.0), 'latissimus dorsi': (0.0, 0.65, 1.0), 'trapezius': (0.0, 0.1, 1.0),
          'gluteus maximus': (0.0, -0.65, 1.0), 'gluteus medius': (0.0, -1.0, 0.25), 'external oblique': (0.55, -0.7, -0.45),
          'serratus anterior': (0.8, -0.35, 0.0), 'infraspinatus': (0.0, 0.25, 1.0), 'teres major': (0.0, 0.5, 1.0)}
# the rows of the abdominal muscle, in the atlas: (from, to) heights and the half width, metres
ABS = ((0.83, 0.965, 0.044), (0.975, 1.03, 0.05), (1.04, 1.09, 0.053), (1.1, 1.145, 0.053), (1.155, 1.195, 0.048))


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def atlas_rig(atlas, mine):
    """The joints of the atlas as a rig, and its sizes, so that the body can be put into its pose."""
    rest, lengths = atlas['rest'], atlas['lengths']
    spine, front = rest['trunk']['basis'][:, 1], rest['trunk']['basis'][:, 2]
    j = {'pelvis': rest['trunk']['origin'], 'spine': spine, 'front': front, 'head_axis': spine, 'head_front': front}
    shoulders = []
    for tag, sign in (('r', 1.0), ('l', -1.0)):
        thigh, shin, upper, fore = lengths[tag]
        knee, elbow = rest['shin_' + tag]['origin'], rest['fore_' + tag]['origin']
        axis = rest['fore_' + tag]['basis'][:, 1]
        wrist = elbow + axis * fore
        j[tag] = {'sign': sign, 'hip': rest['thigh_' + tag]['origin'], 'knee': knee, 'ankle': knee + rest['shin_' + tag]['basis'][:, 1] * shin,
                  'thigh_front': rest['thigh_' + tag]['basis'][:, 2], 'shin_back': -rest['shin_' + tag]['basis'][:, 2],
                  'sole': (0.0, 1.0, 0.0), 'toe': (1.0, 0.0, 0.0), 'shoulder': rest['upper_' + tag]['origin'], 'elbow': elbow,
                  'wrist': wrist, 'hand': wrist + axis * human_mesh.GRIP}
        shoulders.append(rest['upper_' + tag]['origin'])
    thigh, shin, upper, fore = lengths['r']
    middle = (shoulders[0] + shoulders[1]) / 2
    sizes = {'thigh': thigh, 'shin': shin, 'ankle': float(j['r']['ankle'][1]), 'shoulder_up': float((middle - j['pelvis']) @ spine),
             'shoulder_half': float(abs(shoulders[0][2])), 'arm': upper + fore + human_mesh.GRIP}
    tall = sizes['shoulder_up'] / (mine['r']['shoulder'][1] - mine['hips'][1])
    j['head'] = j['pelvis'] + spine * (mine['head'][1] - mine['hips'][1]) * tall
    return j, sizes


def unrolled(points, origin, axis, forward):
    """Height along an axis, bearing round it and distance from it."""
    axis = axis / np.linalg.norm(axis)
    ahead = forward - axis * (forward @ axis)
    ahead /= np.linalg.norm(ahead)
    aside = np.cross(axis, ahead)
    rel = points - origin
    height = rel @ axis
    out = rel - height[:, None] * axis
    return height, np.arctan2(out @ aside, out @ ahead), np.linalg.norm(out, axis=1)


def paint_map(model):
    points = model['points']
    cache = os.path.join(human_mesh.DATA, 'paint_map_v%d_%d.npz' % (VERSION, len(points)))
    if os.path.exists(cache):
        return dict(np.load(cache))
    if not body_mesh.available():
        raise ImportError('the anatomy atlas is not here')
    atlas = body_mesh.load()
    mine = model['rest']
    j, sizes = atlas_rig(atlas, mine)
    front = np.asarray(j['front'], np.float64)
    still = {key: 1.0 for key in human_mesh.BULK}
    moves, _ = human_mesh.moves_for(mine, j, None, sizes, {'r': front, 'l': front}, still)
    skin = human_mesh.posed(points, model['skin'], model['keys'], moves)
    keys = model['keys']
    weight = lambda *names: sum(model['skin'][:, keys.index(name)] for name in names)

    # --- the surface muscles of the atlas ---
    rows = [line.split('\t') for line in open(os.path.join(body_mesh.DATA, 'parts.tsv'), encoding='utf-8').read().splitlines()]
    part_of = np.repeat(np.arange(len(rows)), [int(row[3]) for row in rows])
    cloud_all = atlas['points']
    word_of, right_of = np.full(len(rows), -1), np.zeros(len(rows), bool)
    for k, row in enumerate(rows):
        name = row[2].lower()
        if row[1] == 'muscle':
            for word in SURFACE:
                if word in name:
                    word_of[k], right_of[k] = SURFACE.index(word), 'right' in name
                    break
    label_all, right_all = word_of[part_of], right_of[part_of]
    sheet = np.array([any(word in row[2].lower() for word in SHEETS) for row in rows])[part_of]
    belly = (np.abs(cloud_all[:, 2]) < 0.068) & (cloud_all[:, 0] > j['pelvis'][0] + 0.03)
    usable = (label_all >= 0) & ~(sheet & belly)
    cloud, label, right = cloud_all[usable], label_all[usable], right_all[usable]

    # --- every part of the body unrolled round its axis: the outermost muscle shows ---
    spine = np.asarray(j['spine'], np.float64)
    parts = [('trunk', None, j['pelvis'], spine, 0.75, 0.34, TRUNK, 176, weight('trunk', 'neck01', 'neck02', 'neck03', 'head'))]
    for tag, sign in (('r', 1.0), ('l', -1.0)):
        limb = j[tag]
        parts += [('thigh', sign, limb['hip'], limb['knee'] - limb['hip'], sizes['thigh'], 0.21, LEG, 112, weight('thigh_' + tag)),
                  ('shin', sign, limb['knee'], limb['ankle'] - limb['knee'], sizes['shin'], 0.13, LEG, 96, weight('shin_' + tag)),
                  ('upper', sign, limb['shoulder'], limb['elbow'] - limb['shoulder'], float(np.linalg.norm(limb['elbow'] - limb['shoulder'])), 0.12, ARM, 96,
                   weight('upper_' + tag)),
                  ('fore', sign, limb['elbow'], limb['wrist'] - limb['elbow'], float(np.linalg.norm(limb['wrist'] - limb['elbow'])), 0.1, ARM, 80,
                   weight('fore1_' + tag, 'fore2_' + tag))]
    owner = np.argmax(np.stack([part[8] for part in parts] + [np.full(len(points), 0.35)], 1), 1)     # 0.35: hands, feet belong to none
    shown = np.full(len(points), -1)
    step = 0.005
    for number, (name, sign, origin, axis, length, reach, allowed, turns, _) in enumerate(parts):
        fits = np.isin(label, [SURFACE.index(word) for word in allowed])
        if sign is not None:
            fits &= right == (sign > 0)
        height, bearing, away = unrolled(cloud[fits], np.asarray(origin, np.float64), np.asarray(axis, np.float64), front)
        low, high = (-0.26, length + 0.16) if name == 'trunk' else (-0.15, length + 0.07)
        inside = (height > low) & (height < high) & (away < reach)
        tall = int((high - low) / step) + 1
        cell = ((height[inside] - low) / step).astype(np.int64) * turns + ((bearing[inside] + math.pi) / (2 * math.pi) * turns).astype(np.int64) % turns
        grid = np.full(tall * turns, -1)
        order = np.argsort(away[inside])
        grid[cell[order]] = label[fits][inside][order]                  # the farthest out is written last
        grid = grid.reshape(tall, turns)
        for _ in range(4):                                              # small gaps take the muscle next to them
            for shift, along in ((1, 1), (-1, 1), (1, 0), (-1, 0)):
                moved = np.roll(grid, shift, along)
                if along == 0:
                    moved[0 if shift == 1 else -1] = -1
                grid = np.where(grid < 0, moved, grid)
        mine_rows = np.nonzero(owner == number)[0]
        height, bearing, away = unrolled(skin[mine_rows], np.asarray(origin, np.float64), np.asarray(axis, np.float64), front)
        row = ((height - low) / step).astype(np.int64)
        column = ((bearing + math.pi) / (2 * math.pi) * turns).astype(np.int64) % turns
        ok = (row >= 0) & (row < tall)
        shown[mine_rows[ok]] = grid[row[ok], column[ok]]
    shown[weight('head', 'neck03') > 0.5] = -1

    tris = model['tris']
    pairs = np.unique(np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), 1), axis=0)
    here, there = np.concatenate([pairs[:, 0], pairs[:, 1]]), np.concatenate([pairs[:, 1], pairs[:, 0]])
    degree = np.maximum(np.bincount(here, minlength=len(points)), 1)
    for _ in range(14):                                                 # a vertex takes the muscle of most of its neighbours: the borders straighten
        votes = np.zeros((len(points), len(SURFACE) + 1))
        np.add.at(votes, (here, shown[there] + 1), 1.0)
        best = votes.argmax(1) - 1
        shown = np.where(votes.max(1) > 0.5 * degree, best, shown)

    edge = (shown[pairs[:, 0]] != shown[pairs[:, 1]]) & (shown[pairs[:, 0]] >= 0) & (shown[pairs[:, 1]] >= 0)
    border = np.zeros(len(points))
    border[pairs[edge].reshape(-1)] = 1.0
    # --- the rows of the abdominal muscle, where the atlas has one smooth muscle ---
    belly = shown == SURFACE.index('rectus abdominis')
    y, across = skin[:, 1], np.abs(skin[:, 2])
    blocks = np.zeros(len(points))
    for low, high, half in ABS:
        blocks += sm(low, low + 0.012, y) * sm(high, high - 0.012, y) * sm(0.004, 0.016, across) * sm(half + 0.01, half - 0.006, across)
    blocks *= belly
    border = np.maximum(border, belly * (1.0 - np.clip(blocks * 1.6, 0.0, 1.0)) * sm(0.82, 0.84, y) * sm(1.21, 1.2, y))
    border = 0.5 * border + 0.5 * np.bincount(here, border[there], len(points)) / degree

    # --- across the fibres of every muscle ---
    fibre = np.zeros(len(points))
    for word_index, word in enumerate(SURFACE):
        for is_right in (True, False):
            sample = cloud[(label == word_index) & (right == is_right)]
            target = np.nonzero((shown == word_index) & ((skin[:, 2] > 0) == is_right))[0]
            if len(sample) < 50 or not len(target):
                continue
            middle = sample.mean(0)
            _, vectors = np.linalg.eigh(np.cov((sample[::7] - middle).T))
            along, thin = vectors[:, 2], vectors[:, 0]                   # the long way and through the muscle
            if word in FIBRES:
                along = np.array(FIBRES[word]) * np.array([1.0, 1.0, 1.0 if is_right else -1.0])
            sideways = np.cross(along, thin)
            fibre[target] = (skin[target] - middle) @ (sideways / np.linalg.norm(sideways))
    out = {'border': border.astype(np.float32), 'fibre': fibre.astype(np.float32), 'flesh': (shown >= 0).astype(np.float32),
           'blocks': blocks.astype(np.float32), 'shown': shown.astype(np.int32)}
    for group in human_mesh.GROUPS:
        members = [SURFACE.index(word) for word, name in GROUP_OF.items() if name == group]
        out[group] = np.where(np.isin(shown, members), 0.5, -0.5).astype(np.float32)
    np.savez_compressed(cache, **out)
    return out
