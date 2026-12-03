"""The figure as one continuous body: the MakeHuman base mesh (CC0) in its muscular male shape,
skinned with MakeHuman's own weights and driven by the joints of the rig.

Every bone of the MakeHuman skeleton follows one segment of the rig (trunk, head, thigh, shin,
foot, upper arm, forearm, hand, finger joints); a vertex moves with the blend of the segments
its bones belong to. The map of the muscles - which patch of the skin lies over which muscle -
comes from the anatomy atlas (see muscle_map) and is used to colour the working muscles and to
cut the grooves between them.

Axes are those of the rig: x forward, y up, z to the figure's right, metres.
"""
import math
import os

import numpy as np

import head_mesh
from rig import THIGH, SHIN, UPPER_ARM, FOREARM, SHOULDER_HALF, TRUNK, ANKLE_HEIGHT, two_bone

DATA = os.environ.get('HUMAN_MESH_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'human-model')
GROUPS = ('quads', 'hamstrings', 'glutes', 'adductors', 'calves')
SHOULDER_UP = TRUNK - 0.045           # the shoulders of the rig, above the pelvis
HEAD_UP = TRUNK + 0.195               # the head joint of the rig (eye level), above the pelvis
RIG = {'thigh': THIGH, 'shin': SHIN, 'ankle': ANKLE_HEIGHT, 'shoulder_up': SHOULDER_UP, 'shoulder_half': SHOULDER_HALF,
       'arm': UPPER_ARM + FOREARM}
TRUNKS = (-0.14, 0.075)               # the cloth: from the top of the thigh to the hips, about the hip joints
GRIP = 0.095                          # from the wrist to the middle of a bar held in the fingers
CURL = (math.radians(68.0), math.radians(88.0), math.radians(42.0))       # the joints of a finger round a bar
# how much thicker than the model the limbs and the trunk are: an athlete, as in the reference
BULK = {'trunk': 1.1, 'thigh': 1.14, 'shin': 1.1, 'upper': 1.2, 'fore': 1.1}
SUBDIVIDE = 2
INK = 0.48                             # darkness of the lines between the muscles
FIBRES = (0.05, 0.15, 0.0055)         # how strongly the fibres show on a pale and on a working muscle; their spacing, metres
RELIEF = 0.0035                       # how far the rows of the abdominal muscle stand out, metres
GROOVE = 0.0012                       # depth of the grooves between the muscles, metres
_model = None


def available():
    return os.path.exists(os.path.join(DATA, 'human.npz'))


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def unit(v):
    v = np.asarray(v, np.float64)
    return v / max(np.linalg.norm(v), 1e-12)


def frame(axis, front):
    """Columns: side, axis, front. `front` is squared up against the axis."""
    axis = unit(axis)
    front = unit(np.asarray(front, np.float64) - axis * np.dot(front, axis))
    return np.stack([np.cross(axis, front), axis, front], 1)


def rotation(axis, angle):
    k = unit(axis)
    cross = np.array([[0.0, -k[2], k[1]], [k[2], 0.0, -k[0]], [-k[1], k[0], 0.0]])
    return np.eye(3) + math.sin(angle) * cross + (1.0 - math.cos(angle)) * cross @ cross


def vertex_normals(points, tris):
    a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
    face = np.cross(b - a, c - a)
    flat = tris.reshape(-1)
    normals = np.stack([np.bincount(flat, np.repeat(face[:, k], 3), len(points)) for k in range(3)], 1)
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def subdivide(tris, points, arrays):
    """Split every triangle in four. The surface is rounded as it is split (Loop's rule);
    the other per-vertex arrays are carried over by plain halving."""
    count = len(points)
    edges = np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), 1)
    pairs, inverse = np.unique(edges, axis=0, return_inverse=True)
    inverse = inverse.reshape(-1)
    opposite = np.concatenate([tris[:, 2], tris[:, 0], tris[:, 1]])
    faces = np.bincount(inverse, minlength=len(pairs))
    across = np.stack([np.bincount(inverse, points[opposite, k], len(pairs)) for k in range(3)], 1)
    ends = points[pairs[:, 0]] + points[pairs[:, 1]]
    inner = (faces == 2)[:, None]
    fresh = np.where(inner, ends * 0.375 + across * 0.125, ends * 0.5)
    both = np.concatenate([pairs[:, 0], pairs[:, 1]])
    other = np.concatenate([pairs[:, 1], pairs[:, 0]])
    degree = np.bincount(both, minlength=count)
    around = np.stack([np.bincount(both, points[other, k], count) for k in range(3)], 1)
    rim = np.zeros(count, bool)
    rim[pairs[faces != 2].reshape(-1)] = True
    pull = np.where(degree > 3, 3.0 / (8.0 * np.maximum(degree, 1)), 3.0 / 16.0)
    old = np.where((rim | (degree < 3))[:, None], points, points * (1.0 - degree * pull)[:, None] + around * pull[:, None])
    middle = (count + inverse).reshape(3, -1).T                          # the edge vertex of sides ab, bc, ca
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    ab, bc, ca = middle[:, 0], middle[:, 1], middle[:, 2]
    new = np.concatenate([np.stack([a, ab, ca], 1), np.stack([ab, b, bc], 1), np.stack([ca, bc, c], 1), np.stack([ab, bc, ca], 1)])
    carried = [np.concatenate([values, (values[pairs[:, 0]] + values[pairs[:, 1]]) / 2.0]) for values in arrays]
    return new, np.concatenate([old, fresh]), carried


def segment_of(bone):
    """The rig segment a MakeHuman bone moves with, as (name, side or '')."""
    side = {'.R': 'r', '.L': 'l'}.get(bone[-2:], '')
    stem = bone[:-2] if side else bone
    for prefix, key in (('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'foot'), ('upperarm', 'upper'),
                        ('lowerarm01', 'fore1'), ('lowerarm02', 'fore2'), ('wrist', 'hand'), ('metacarpal', 'hand')):
        if stem.startswith(prefix):
            return key, side
    if stem.startswith('finger'):
        return 'f' + stem[6] + stem[8], side
    if stem in ('neck01', 'neck02', 'neck03'):
        return stem, ''
    if stem in ('root', 'spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'pelvis', 'breast', 'clavicle', 'shoulder01'):
        return 'trunk', ''
    return 'head', ''


def load():
    global _model
    if _model is not None:
        return _model
    data = np.load(os.path.join(DATA, 'human.npz'))
    points = data['verts'].astype(np.float64)
    names = [str(name) for name in data['names']]
    heads, tails = data['heads'].astype(np.float64), data['tails'].astype(np.float64)
    head = lambda bone: heads[names.index(bone)]
    keys = sorted({'%s_%s' % segment_of(bone) if segment_of(bone)[1] else segment_of(bone)[0] for bone in names})
    column = {key: k for k, key in enumerate(keys)}
    skin = np.zeros((len(points), len(keys)))
    rows = data['skin']
    for bone_index in np.unique(rows[:, 1].astype(np.int64)):
        key, side = segment_of(names[bone_index])
        mine = rows[rows[:, 1] == bone_index]
        np.add.at(skin[:, column['%s_%s' % (key, side) if side else key]], mine[:, 0].astype(np.int64), mine[:, 2])
    loose = skin.sum(1) < 1e-6
    skin[loose, column['head']] = 1.0                                    # the eyeballs
    skin /= skin.sum(1, keepdims=True)

    body, eyes = data['body'].astype(np.int64), data['eyes'].astype(np.int64)
    # --- landmarks of the rest pose ---
    rest = {'hips': (head('upperleg01.R') + head('upperleg01.L')) / 2}
    for side, mark in (('r', '.R'), ('l', '.L')):
        wrist = head('wrist' + mark)
        knuckles = [head('finger%d-1%s' % (n, mark)) for n in (2, 3, 4, 5)]
        palm = unit(np.cross(knuckles[0] - wrist, knuckles[3] - wrist))
        palm = palm if palm[1] < 0 else -palm                            # in the rest pose the palms face down
        rest[side] = {'hip': head('upperleg01' + mark), 'knee': head('lowerleg01' + mark), 'ankle': head('foot' + mark),
                      'toe': unit((tails[names.index('foot' + mark)] - head('foot' + mark)) * np.array([1.0, 0.0, 1.0])),
                      'shoulder': head('upperarm01' + mark), 'elbow': head('lowerarm01' + mark), 'wrist': wrist, 'palm': palm,
                      'fingers': {n: [head('finger%d-%d%s' % (n, k, mark)) for k in (1, 2, 3)] + [tails[names.index('finger%d-3%s' % (n, mark))]]
                                  for n in (1, 2, 3, 4, 5)}}
    eye = (head('eye.R') + head('eye.L')) / 2
    rest['eye'], rest['eye_side'] = eye, abs(head('eye.R')[2])
    rest['head'] = np.array([rest['hips'][0], rest['hips'][1] + HEAD_UP * (rest['r']['shoulder'][1] - rest['hips'][1]) / SHOULDER_UP, 0.0])

    tris = np.concatenate([body, eyes])
    kind = np.concatenate([np.zeros(len(body), np.int64), np.ones(len(eyes), np.int64)])
    is_eye = np.zeros(len(points))
    is_eye[np.unique(eyes)] = 1.0
    for step in range(SUBDIVIDE):
        tris, points, (skin, is_eye) = subdivide(tris, points, [skin, is_eye])
        kind = np.tile(kind, 4)
    skin /= skin.sum(1, keepdims=True)
    is_eye = is_eye > 0.99

    # --- what is painted, in the rest pose ---
    hx, hy, hz = points[:, 2], points[:, 1] - eye[1], points[:, 0] - eye[0] + head_mesh.EYE_FORWARD
    on_head = skin[:, column['head']] + skin[:, column['neck03']] > 0.5
    hair = head_mesh.hair_grow(hx, hy, hz) * on_head * ~is_eye
    brow = head_mesh.brow(hx, hy, hz) * on_head * ~is_eye
    iris = np.full(len(points), 9.0)
    for sign in (1.0, -1.0):
        mine = is_eye & (points[:, 2] * sign > 0)
        iris[mine] = np.hypot(points[mine, 1] - eye[1], points[mine, 2] - sign * rest['eye_side']) + np.where(points[mine, 0] > eye[0], 0.0, 9.0)
    level = points[:, 1] - rest['hips'][1]
    waist = TRUNKS[1] - 0.05 * sm(0.0, 0.1, points[:, 0] - rest['hips'][0]) * sm(0.12, 0.02, np.abs(points[:, 2]))
    inside = np.minimum(waist - level, level - TRUNKS[0])
    arms = sum(skin[:, column[key]] for key in keys if key.split('_')[0] in ('upper', 'fore1', 'fore2', 'hand') or key[0] == 'f' and key[1].isdigit())
    inside[arms > 0.3] = -1.0
    attrs = {'inside': inside, 'band': waist - level, 'hair': hair, 'brow': brow, 'iris': iris, 'ink': np.ones(len(points))}
    try:                                                             # the muscles that show on every point of the skin
        import muscle_map
        drawn = muscle_map.paint_map({'points': points, 'tris': tris, 'skin': skin, 'keys': keys, 'rest': rest})
    except ImportError:
        drawn = None
    if drawn is not None:
        ends = sum(skin[:, column[key]] for key in keys if key[0] == 'f' or key.startswith('hand') or key.startswith('foot'))
        soft = np.clip(1.0 - np.maximum(on_head, is_eye) - sm(0.3, 0.7, ends), 0.0, 1.0)
        line = sm(0.3, 0.75, drawn['border']) * soft
        normals = vertex_normals(points, tris)
        points = points + normals * (RELIEF * drawn['blocks'] * soft - GROOVE * line)[:, None]
        attrs['ink'] = 1.0 - INK * line
        attrs['fibre'], attrs['flesh'] = drawn['fibre'], drawn['flesh'] * soft
        for name in GROUPS:
            attrs[name] = drawn[name]
    order = ['inside', 'band', 'hair', 'brow', 'iris', 'ink', 'fibre', 'flesh'] + list(GROUPS)
    table = np.stack([attrs.get(name, np.full(len(points), 0.0 if name in ('fibre', 'flesh') else -1.0)) for name in order], 1).astype(np.float32)
    _model = {'points': points, 'tris': tris, 'kind': kind, 'skin': skin, 'keys': keys, 'rest': rest, 'table': table, 'order': order}
    return _model


def segment(rest_origin, rest_basis, scale, posed_origin, posed_basis):
    """Where a segment takes a point of the rest pose: A @ point + t."""
    turn = posed_basis @ np.diag(scale) @ rest_basis.T
    return turn, np.asarray(posed_origin, np.float64) - turn @ rest_origin


def about(parent, point, turn):
    """`parent` after a turn about a point of the rest pose."""
    a, t = parent
    return a @ turn, a @ (point - turn @ point) + t


def moves_for(rest, j, grips, sizes=RIG, palms=None, bulk=BULK):
    """Where every segment of the body goes for the joints `j` of a rig: {segment: (A, t)},
    and the spheres that bound the posed body."""
    up, forward = np.array([0.0, 1.0, 0.0]), np.array([1.0, 0.0, 0.0])
    front, spine = np.asarray(j['front'], np.float64), np.asarray(j['spine'], np.float64)
    pelvis = np.asarray(j['pelvis'], np.float64)
    tall = sizes['shoulder_up'] / (rest['r']['shoulder'][1] - rest['hips'][1])
    wide = sizes['shoulder_half'] / abs(rest['r']['shoulder'][2])
    moves = {'trunk': segment(rest['hips'], frame(up, forward), (wide, tall, bulk['trunk']), pelvis, frame(spine, front)),
             'head': segment(rest['head'], frame(up, forward), (1.0, 1.0, 1.0), j['head'], frame(j['head_axis'], j['head_front']))}
    for key, share in (('neck01', 0.2), ('neck02', 0.5), ('neck03', 0.8)):
        moves[key] = tuple(a * (1.0 - share) + b * share for a, b in zip(moves['trunk'], moves['head']))
    balls = []
    for tag in ('r', 'l'):
        limb, mine = j[tag], rest[tag]
        sign = limb['sign']
        hip, knee, ankle = (np.asarray(limb[key], np.float64) for key in ('hip', 'knee', 'ankle'))
        thigh, shin = np.linalg.norm(mine['knee'] - mine['hip']), np.linalg.norm(mine['ankle'] - mine['knee'])
        moves['thigh_' + tag] = segment(mine['hip'], frame(mine['knee'] - mine['hip'], forward), (bulk['thigh'], sizes['thigh'] / thigh, bulk['thigh']),
                                        hip, frame(knee - hip, limb['thigh_front']))
        moves['shin_' + tag] = segment(mine['knee'], frame(mine['ankle'] - mine['knee'], forward), (bulk['shin'], sizes['shin'] / shin, bulk['shin']),
                                       knee, frame(ankle - knee, -np.asarray(limb['shin_back'], np.float64)))
        moves['foot_' + tag] = segment(mine['ankle'], frame(up, mine['toe']), (1.0, sizes['ankle'] / mine['ankle'][1], 1.0),
                                       ankle, frame(limb['sole'], limb['toe']))
        # --- the arm: its own reach from the shoulder of the body to the grip ---
        a, t = moves['trunk']
        shoulder = a @ mine['shoulder'] + t
        grip = (grips or {}).get(tag)
        target = np.asarray(limb['hand'], np.float64)
        palm = (palms or {}).get(tag)
        if grip:
            palm = -unit(grip[1])
            target = target - palm * 0.02                               # the bar lies in the fingers, in front of the palm
        upper, fore = np.linalg.norm(mine['elbow'] - mine['shoulder']), np.linalg.norm(mine['wrist'] - mine['elbow'])
        reach = np.linalg.norm(target - shoulder)
        size = max(sizes['arm'] / (upper + fore + GRIP), reach / (upper + fore + GRIP) * 1.003)
        hint = np.asarray(limb['elbow'], np.float64) - (np.asarray(limb['shoulder'], np.float64) + np.asarray(limb['hand'], np.float64)) / 2
        pole = hint if np.linalg.norm(hint) > 0.02 else np.array([-0.4, -1.0, sign * 0.3])
        elbow = np.asarray(two_bone(tuple(shoulder), tuple(target), upper * size, (fore + GRIP) * size, tuple(pole)))
        wrist = elbow + unit(target - elbow) * fore * size
        u_rest, f_rest = unit(mine['elbow'] - mine['shoulder']), unit(mine['wrist'] - mine['elbow'])
        u, f = unit(elbow - shoulder), unit(wrist - elbow)
        bent = np.cross(u, f)
        straight = unit(np.cross(u, front + 0.3 * spine))
        share = float(sm(0.1, 0.35, np.linalg.norm(bent)))
        hinge = unit(share * unit(bent) + (1.0 - share) * straight)
        hinge_rest = unit(np.cross(u_rest, f_rest))
        based = lambda side, axis: frame(axis, np.cross(side, axis))
        moves['upper_' + tag] = segment(mine['shoulder'], based(hinge_rest, u_rest), (bulk['upper'], size, bulk['upper']), shoulder, based(hinge, u))
        fore_rest, fore_posed = based(hinge_rest, f_rest), based(hinge, f)
        plain = segment(mine['elbow'], fore_rest, (bulk['fore'], size, bulk['fore']), elbow, fore_posed)
        twist = 0.0
        if palm is not None:
            now = fore_posed @ fore_rest.T @ mine['palm']
            now, want = now - f * np.dot(now, f), palm - f * np.dot(palm, f)
            if np.linalg.norm(want) > 1e-6:
                twist = math.atan2(np.dot(np.cross(now, want), f), np.dot(now, want))

        def turned(share, base, elbow=elbow, f=f, twist=twist):
            spin = rotation(f, twist * share)
            return spin @ base[0], elbow + spin @ (base[1] - elbow)
        moves['fore1_' + tag], moves['fore2_' + tag] = turned(0.25, plain), turned(0.7, plain)
        hand = turned(1.0, segment(mine['wrist'], fore_rest, (size, size, size), wrist, fore_posed))
        moves['hand_' + tag] = hand
        for n, joints in mine['fingers'].items():
            along = unit(joints[1] - joints[0])
            axis = unit(np.cross(along, mine['palm']))                   # turning about it brings the finger to the palm
            angles = CURL if grip else (0.25, 0.3, 0.2)
            if n == 1:
                angles = (0.35, 0.45, 0.4) if grip else (0.1, 0.1, 0.1)
            move = hand
            for k in (0, 1, 2):
                move = about(move, joints[k], rotation(axis, angles[k]))
                moves['f%d%d_%s' % (n, k + 1, tag)] = move
        for a0, b0, radius in ((hip, knee, 0.12), (knee, ankle, 0.09), (shoulder, elbow, 0.09), (elbow, wrist, 0.07)):
            balls += [(tuple(a0 + (b0 - a0) * step), radius) for step in (0.0, 0.33, 0.66, 1.0)]
        balls += [(tuple(ankle + np.asarray(limb['toe'], np.float64) * 0.09), 0.12), (tuple(wrist + f * 0.08), 0.1)]
    balls += [(tuple(pelvis + spine * step), 0.21) for step in (0.0, 0.2, 0.4)] + [(tuple(np.asarray(j['head'], np.float64)), 0.15)]
    return moves, balls


def posed(points, skin, keys, moves):
    turns = np.stack([moves[key][0].reshape(9) for key in keys])
    shifts = np.stack([moves[key][1] for key in keys])
    blend = (skin @ turns).reshape(-1, 3, 3)
    return np.einsum('nij,nj->ni', blend, points) + skin @ shifts


class Human:
    """The body in a pose. `j` are the joints of the rig, `tones` gives the material of a muscle group."""
    def __init__(self, j, pose, tones, mat, obj):
        model = load()
        self.model, self.mat, self.obj = model, mat, obj
        moves, self.balls = moves_for(model['rest'], j, pose.get('grip'))
        self.points = posed(model['points'], model['skin'], model['keys'], moves)
        self.normals = vertex_normals(self.points, model['tris'])
        self.levels = np.array([{'muscle': 0, 'm1': 1, 'm2': 2}[tones(name)] for name in GROUPS])

    def spheres(self):
        return self.balls

    def paint(self, kind, attrs, shape):
        """Material, brightness and share of the pale veil for every sample."""
        mat = self.mat
        col = {name: attrs[:, k] for k, name in enumerate(self.model['order'])}
        out = np.full(shape, mat['muscle'], np.uint8)
        tone = col['ink'].astype(np.float32).copy()
        pale = np.zeros(shape, np.float32)
        working = np.zeros(shape, bool)
        best = np.full(shape, 0.0)
        for k, name in enumerate(GROUPS):                                 # the group the sample lies deepest in
            if self.levels[k]:
                inside = col[name] > best
                out[inside] = mat['m%d' % self.levels[k]]
                best = np.where(inside, col[name], best)
                working |= inside
        stripes = (0.5 + 0.5 * np.sin(col['fibre'] * (2.0 * math.pi / FIBRES[2]))) ** 2
        tone *= 1.0 - np.where(working, FIBRES[1], FIBRES[0]) * stripes * col['flesh']
        dressed = col['inside'] > 0.0
        tone[dressed] *= np.where(col['band'][dressed] < 0.012, 0.9, np.where(working[dressed], 0.74, 0.6))
        pale[dressed & working] = 0.3
        hairy = col['hair'] > 0.5
        out[hairy] = mat['hair']
        tone[hairy] = 0.75 + 0.7 * (1.0 - sm(0.5, 1.0, col['hair'][hairy]))        # the fade at the edge of the crop
        tone *= 1.0 - 0.6 * sm(0.3, 0.8, col['brow']) * ~hairy
        eye = kind == 1
        out[eye] = mat['eye']
        tone[eye] = np.where(col['iris'][eye] < 0.0024, 0.12, np.where(col['iris'][eye] < 0.0058, 0.36, 0.96))
        return out, tone, pale

    def draw(self, buf, cam):
        basis = np.asarray(cam.basis, np.float64)
        p = self.points @ basis.T * cam.scale
        p[:, 0] += cam.origin[0]
        p[:, 1] += cam.origin[1]
        tris, kinds = self.model['tris'], self.model['kind']
        a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
        plane = np.cross(b - a, c - a)
        facing = plane[:, 2] * (1.0 if np.linalg.det(basis) > 0 else -1.0)
        steep = np.where(np.abs(plane[:, 2]) > 1e-9, plane[:, 2], 1e-9)
        slope = np.clip(-plane[:, :2] / steep[:, None], -4.0, 4.0)
        low, high = np.minimum(np.minimum(a, b), c), np.maximum(np.maximum(a, b), c)
        seen = (facing > 0) & (high[:, 0] >= 0) & (low[:, 0] < buf.w) & (high[:, 1] >= 0) & (low[:, 1] < buf.h)
        which = np.nonzero(seen)[0]
        if not len(which):
            return
        n = self.normals @ basis.T
        table = self.model['table']
        edge = np.maximum(high[which] - low[which], 0.0)[:, :2].max(1)
        level = np.clip(np.ceil(edge / 0.6), 1, 60).astype(np.int32)
        depth = buf.depth.reshape(-1)
        for steps in np.unique(level):
            chosen = which[level == steps]
            i, k = np.meshgrid(np.arange(steps), np.arange(steps), indexing='ij')
            ups, downs = (i + k) <= steps - 1, (i + k) <= steps - 2
            u = np.concatenate([(i[ups] + 1 / 3), (i[downs] + 2 / 3)]) / steps
            v = np.concatenate([(k[ups] + 1 / 3), (k[downs] + 2 / 3)]) / steps
            w = np.stack([1.0 - u - v, u, v], 1)
            block = max(1, 400000 // len(w))
            for begin in range(0, len(chosen), block):
                part = chosen[begin:begin + block]
                t = tris[part]
                mix = lambda values: np.einsum('sk,tkd->tsd', w, values[t]).reshape(-1, values.shape[1])
                pos = mix(p)
                ix, iy = np.floor(pos[:, 0]).astype(np.int64), np.floor(pos[:, 1]).astype(np.int64)
                ok = (ix >= 0) & (ix < buf.w) & (iy >= 0) & (iy < buf.h)
                lean = np.repeat(slope[part], len(w), 0)
                z = pos[:, 2] + lean[:, 0] * (ix + 0.5 - pos[:, 0]) + lean[:, 1] * (iy + 0.5 - pos[:, 1])
                flat = iy * buf.w + ix
                ok[ok] &= z[ok] > depth[flat[ok]]
                if not ok.any():
                    continue
                order = np.argsort(z[ok], kind='stable')
                where = flat[ok][order]
                depth[where] = z[ok][order]
                if buf.plain:
                    continue
                nor = mix(n)[ok][order]
                nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
                nor[:, 2] = np.maximum(nor[:, 2], 0.02)
                out, tone, pale = self.paint(np.repeat(kinds[part], len(w))[ok][order], mix(table)[ok][order], len(where))
                buf.normal.reshape(-1, 3)[where] = nor
                buf.mat.reshape(-1)[where] = out
                buf.obj.reshape(-1)[where] = self.obj
                buf.tone.reshape(-1)[where] = tone
                buf.pale.reshape(-1)[where] = pale
