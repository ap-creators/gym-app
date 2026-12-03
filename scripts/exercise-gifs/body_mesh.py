"""The body of the figure as real anatomy: the muscles and bones of BodyParts3D
((c) The Database Center for Life Science), bound to the joints of the rig.

The model stands still in the atlas. Here every vertex is tied to one joint of the rig and
to the two segments that meet there (trunk and thigh at the hip, thigh and shin at the knee,
and so on); in a pose it turns about that joint by a share of the angle between the two
segments, so muscles that cross a joint bend round it instead of breaking.

Model frame, the same as the world of the rig: x forward, y up, z to the figure's right, metres.
"""
import hashlib
import math
import os

import numpy as np

from rig import THIGH, SHIN, UPPER_ARM, SHOULDER_HALF, TRUNK

DATA = os.environ.get('BODY_MESH_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'body-model')
SHOULDER_UP = TRUNK - 0.045           # the shoulders of the rig, above the pelvis
HEAD_UP = 0.178                       # the head joint of the rig, above the neck
GROUPS = (('quads', ('rectus femoris', 'vastus')),
          ('hamstrings', ('biceps femoris', 'semitendinosus', 'semimembranosus')),
          ('glutes', ('gluteus',)),
          ('adductors', ('adductor magnus', 'adductor longus', 'adductor brevis', 'adductor minimus', 'gracilis', 'pectineus')),
          ('calves', ('gastrocnemius', 'soleus')))
HAND_AND_FOOT = ('phalanx', 'metacarpal', 'metatarsal', 'capitate', 'hamate', 'lunate', 'pisiform', 'scaphoid', 'trapezium', 'trapezoid',
                 'triquetral', 'calcaneus', 'talus', 'cuboid', 'cuneiform', 'navicular', 'plantar')
# thin sheets and small muscles of the throat and the floor of the mouth: the head of the figure covers that region
THROAT = ('platysma', 'digastric', 'mylohyoid', 'geniohyoid', 'stylohyoid', 'hyoglossus', 'genioglossus', 'thyrohyoid', 'constrictor',
          'palat', 'aryten', 'cricothyroid', 'vocalis', 'pharyng', 'styloglossus',
          'sternohyoid', 'sternothyroid', 'omohyoid', 'longus colli', 'longus capitis', 'rectus capitis', 'obliquus capitis',
          'intertransversarii', 'interspinales cervicis', 'cervical rotator',
          'sphincter', 'perineal', 'levator ani', 'coccygeus', 'tendinous arch',
          'splenius', 'semispinalis capitis', 'semispinalis cervicis',
          'longissimus capitis', 'longissimus cervicis', 'iliocostalis cervicis')        # the neck is one smooth form          # its teeth are sculpted on the ribcage instead
PALE = ('iliotibial tract', 'linea alba', 'cartilage', 'tendon', 'membrane', 'ligament')
SHOULDER_GIRDLE = ('subscapularis', 'supraspinatus', 'infraspinatus', 'teres major', 'teres minor', 'pectoralis', 'serratus')
RIBS = ('costal cartilage', 'intercostal')            # with the ribs themselves: they lie under one smooth skin
ARM_PULLERS = ('pectoralis major', 'latissimus dorsi', 'teres major')
SWELL = 0.003                        # the muscles are swollen by this much, metres
# how much thicker than the atlas the figure is: an athlete, as in the reference
BULK = {'trunk': 1.14, 'thigh': 1.275, 'shin': 1.215, 'upper': 1.31, 'fore': 1.235}
TRUNKS = (-0.115, 0.1)               # black trunks: from the middle of the thigh to the waist, about the hips
SHELL = (48, 0.006, 0.006)           # views, pixel and depth of the search for the surface, metres
COARSE = 0.012                       # the cell in which the vertices under the surface are merged
_model = None


def available():
    return os.path.exists(os.path.join(DATA, 'parts.tsv'))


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


def axis_angle(matrix):
    angle = math.acos(max(-1.0, min(1.0, (np.trace(matrix) - 1.0) / 2.0)))
    if angle < 1e-6:
        return np.array([0.0, 1.0, 0.0]), 0.0
    if angle > math.pi - 1e-4:                                   # half a turn: the axis is in the symmetric part
        column = (matrix + np.eye(3))[:, int(np.argmax(np.diag(matrix)))]
        return unit(column), angle
    axis = np.array([matrix[2, 1] - matrix[1, 2], matrix[0, 2] - matrix[2, 0], matrix[1, 0] - matrix[0, 1]])
    return unit(axis), angle


def vertex_normals(points, tris):
    a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
    face = np.cross(b - a, c - a)
    flat = tris.reshape(-1)
    normals = np.stack([np.bincount(flat, np.repeat(face[:, k], 3), len(points)) for k in range(3)], 1)
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def relax(points, tris, rounds=3, pull=0.6):
    """Smooth a surface: every vertex moves towards the middle of its neighbours."""
    pairs = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    here, there = np.concatenate([pairs[:, 0], pairs[:, 1]]), np.concatenate([pairs[:, 1], pairs[:, 0]])
    used = np.bincount(here, minlength=len(points))
    count, step = np.maximum(used, 1)[:, None], (pull * (used > 0))[:, None]        # a vertex no triangle uses stays where it is
    for _ in range(rounds):
        middle = np.stack([np.bincount(here, points[there, k], len(points)) for k in range(3)], 1) / count
        points = points + (middle - points) * step
    return points


def sculpt(points, normals):
    """Relief of the belly, as an offset for every vertex: the blocks of the abs with the navel,
    and the teeth of the serratus and the oblique on the side of the ribcage."""
    x, y, z = points[:, 0], points[:, 1], points[:, 2]
    az = np.abs(z)
    front = sm(0.2, 0.5, normals[:, 0]) * (x > 0.10)
    # The abs: three pairs of rounded pads above the navel and a long pair below it, parted by the middle
    # line and by the cross bands. Each pad is a dome, so the belly reads as blocks, not as stripes.
    blocks = np.zeros(len(points))
    for low, high, inner, outer, rise in ((0.845, 0.960, 0.005, 0.052, 0.6), (0.972, 1.046, 0.005, 0.062, 1.0),
                                          (1.054, 1.126, 0.005, 0.066, 1.0), (1.134, 1.2, 0.006, 0.062, 0.85)):
        across = (az - (inner + outer) / 2) / ((outer - inner) / 2)
        up = (y - 0.16 * az * sm(0.9, 1.0, y) - (low + high) / 2) / ((high - low) / 2)        # the upper rows rise a little to the sides
        reach = (across ** 4 + up ** 4) ** 0.25                      # a rounded rectangle: 0 in the middle, 1 on the edge
        blocks = np.maximum(blocks, rise * sm(1.0, 0.7, reach))
    navel = np.exp(-((y - 0.97) ** 2 + z * z) / 0.007 ** 2)
    along = y - 0.9 * (az - 0.1)                                    # the teeth of the serratus run down and forward
    teeth = (0.5 - 0.5 * np.cos(2.0 * math.pi * along / 0.04)) ** 0.7
    side = sm(0.098, 0.112, az) * sm(0.158, 0.134, az) * sm(1.07, 1.1, y) * sm(1.225, 1.195, y) * sm(-0.1, 0.3, normals[:, 0]) * (x > 0.06)
    offset = normals * (0.0012 * teeth * side)[:, None]
    offset[:, 0] += front * (0.0095 * blocks - 0.005 * navel)
    belly = sm(0.835, 0.85, y) * sm(1.21, 1.2, y) * sm(0.074, 0.066, az)
    shade = 1.0 - 0.3 * front * belly * (1.0 - np.clip(blocks * 2.5, 0.0, 1.0)) - 0.025 * side * (1.0 - teeth) - 0.3 * front * navel
    return offset, shade


def shell(points, tris, part, views, pixel, depth):
    """Which triangles can ever be seen: those that face the viewer within `depth` of the surface, from any side,
    of the whole body or of some of its parts alone (a bent joint opens what the neighbours hide at rest)."""
    p = points.astype(np.float32)
    a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
    centre, normal = (a + b + c) / 3.0, np.cross(b - a, c - a)
    seen = np.zeros(len(tris), bool)
    subsets = [np.arange(len(tris))] + [np.nonzero(np.isin(part, chosen))[0] for chosen in ((0,), (0, 3, 4), (0, 1, 2), (1,), (2,), (3,), (4,))]
    for k in range(views):
        y = 1.0 - 2.0 * (k + 0.5) / views
        ring, turn = math.sqrt(1.0 - y * y), k * 2.399963
        toward = np.array([ring * math.cos(turn), y, ring * math.sin(turn)])
        right = unit(np.cross(toward, (0.0, 1.0, 0.0) if abs(y) < 0.9 else (1.0, 0.0, 0.0)))
        up = np.cross(right, toward)
        col = np.floor(centre @ right.astype(np.float32) / pixel).astype(np.int64)
        row = np.floor(centre @ up.astype(np.float32) / pixel).astype(np.int64)
        col -= col.min()
        row -= row.min()
        flat, z = row * (col.max() + 1) + col, centre @ toward.astype(np.float32)
        facing = normal @ toward.astype(np.float32) > 0
        for index in subsets:
            where, far = flat[index], z[index]
            order = np.argsort(far, kind='stable')
            front = np.full(int(flat.max()) + 1, -1e9, np.float32)
            front[where[order]] = far[order]
            seen[index] |= facing[index] & (far > front[where] - depth)
    return seen


def ribcage_skin(points, names, start):
    """One smooth closed surface that wraps the ribs: (points, triangles). Between the thin muscles of the chest wall
    it is this surface that shows, not the bare ribs."""
    chosen = [k for k, name in enumerate(names)
              if 'rib' in name.split() or any(word in name for word in RIBS + ('sternum', 'manubrium', 'xiphoid'))]
    p = np.concatenate([points[start[k]:start[k + 1]] for k in chosen])
    cell, cols = 0.008, 72
    y0 = p[:, 1].min()
    count = int((p[:, 1].max() - y0) / cell) + 1
    row = np.clip(((p[:, 1] - y0) / cell).astype(np.int64), 0, count - 1)
    low, high = np.full(count, np.inf), np.full(count, -np.inf)
    np.minimum.at(low, row, p[:, 0])
    np.maximum.at(high, row, p[:, 0])
    fit = np.polyfit(np.arange(count), (low + high) / 2, 2)             # the middle line of the ribcage, front to back
    centre = np.polyval(fit, np.arange(count))
    angle = np.arctan2(p[:, 2], p[:, 0] - centre[row])
    col = ((angle + math.pi) / (2 * math.pi) * cols).astype(np.int64) % cols
    radius = np.zeros((count, cols))
    np.maximum.at(radius, (row, col), np.hypot(p[:, 2], p[:, 0] - centre[row]))
    full = radius > 0
    # close the gaps between the ribs: the largest radius near by, then the smallest of those (no growth on the slopes)
    def spread(grid, pick, empty):
        grid = np.where(full_now, grid, empty)
        tall = np.pad(grid, ((2, 2), (0, 0)), constant_values=empty)
        grid = pick([tall[k:k + count] for k in range(5)], axis=0)
        return pick([np.roll(grid, k, 1) for k in (-1, 0, 1)], axis=0)
    full_now = full
    grown = spread(radius, np.max, 0.0)
    full_now = grown > 0
    closed = spread(grown, np.min, 0.0)
    closed = np.where(full, np.maximum(closed, radius), closed)
    filled = closed > 0
    for _ in range(2):                                                  # and a little smoothing, of the filled cells only
        weight = filled.astype(np.float64)
        total, share = np.zeros_like(closed), np.zeros_like(closed)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                moved = lambda grid: np.roll(np.pad(grid, ((1, 1), (0, 0)))[1 + dy:1 + dy + count], dx, 1)
                total += moved(closed * weight)
                share += moved(weight)
        closed = np.where(filled, total / np.maximum(share, 1e-9), 0.0)
    # beyond the last rib of a column the surface closes in on the middle line
    grid = np.zeros((count + 6, cols))
    grid[3:-3] = closed
    for c in range(cols):
        rows = np.nonzero(grid[:, c] > 0)[0]
        if len(rows):
            first, last = rows[0], rows[-1]
            grid[first:last + 1, c] = np.interp(np.arange(first, last + 1), rows, grid[rows, c])
            grid[first - 1, c], grid[last + 1, c] = grid[first, c] * 0.6, grid[last, c] * 0.6
    heights = y0 + (np.arange(count + 6) - 3 + 0.5) * cell
    middle = np.polyval(fit, np.arange(count + 6) - 3)
    turn = -math.pi + (np.arange(cols) + 0.5) * 2 * math.pi / cols
    reach = np.maximum(grid - 0.002, 0.0)
    made = np.stack([middle[:, None] + reach * np.cos(turn)[None, :], np.repeat(heights[:, None], cols, 1), reach * np.sin(turn)[None, :]], 2).reshape(-1, 3)
    index = np.arange((count + 6) * cols).reshape(count + 6, cols)
    a, b = index[:-1], np.roll(index[:-1], -1, 1)
    c, d = index[1:], np.roll(index[1:], -1, 1)
    faces = np.concatenate([np.stack([a, b, c], 2).reshape(-1, 3), np.stack([b, d, c], 2).reshape(-1, 3)])
    return made, faces.astype(np.int32)


def line_distance(points, a, b):
    """Distance from points to the segment a-b, and the place along it in metres from a."""
    along = unit(b - a)
    place = (points - a) @ along
    nearest = a + np.clip(place, 0.0, np.linalg.norm(b - a))[:, None] * along
    return np.linalg.norm(points - nearest, axis=1), place


def load():
    global _model
    if _model is not None:
        return _model
    raw = np.fromfile(os.path.join(DATA, 'verts.f32'), np.float32).reshape(-1, 3).astype(np.float64)
    points = np.stack([-raw[:, 1], raw[:, 2], -raw[:, 0]], 1)
    tris = np.fromfile(os.path.join(DATA, 'tris.i32'), np.int32).reshape(-1, 3)
    tri_part = np.fromfile(os.path.join(DATA, 'tri_part.i32'), np.int32)
    rows = [line.split('\t') for line in open(os.path.join(DATA, 'parts.tsv'), encoding='utf-8').read().splitlines()]
    kinds, names = [row[1] for row in rows], [row[2].lower() for row in rows]
    counts = np.array([int(row[3]) for row in rows])
    start = np.concatenate([[0], np.cumsum(counts)])
    skin, faces = ribcage_skin(points, names, start)
    tris = np.concatenate([tris, faces + len(points)])
    tri_part = np.concatenate([tri_part, np.full(len(faces), len(rows), np.int32)])
    points = np.concatenate([points, skin])
    rows.append(['-', 'cover', 'ribcage skin', str(len(skin))])
    kinds, names = [row[1] for row in rows], [row[2].lower() for row in rows]
    counts = np.array([int(row[3]) for row in rows])
    start = np.concatenate([[0], np.cumsum(counts)])
    part_of = np.repeat(np.arange(len(rows)), counts)
    piece = lambda name: points[start[names.index(name)]:start[names.index(name) + 1]]

    # Every part faces outward: its enclosed volume is positive.
    a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
    volume = np.bincount(tri_part, np.einsum('ij,ij->i', a, np.cross(b, c)), len(rows))
    inside_out = volume[tri_part] < 0
    tris[inside_out] = tris[inside_out][:, ::-1]

    soft = np.array([kind == 'muscle' for kind in kinds])[part_of]
    points = relax(points, tris)
    points = points + vertex_normals(points, tris) * (soft * SWELL)[:, None]
    relief, shade = sculpt(points, vertex_normals(points, tris))
    points = points + relief
    piece = lambda name: points[start[names.index(name)]:start[names.index(name) + 1]]

    # --- joints of the atlas, where the rig has its own ---
    joint = {}
    for sign, word in ((1.0, 'right'), (-1.0, 'left')):
        femur, humerus = piece(word + ' femur'), piece(word + ' humerus')
        top = femur[femur[:, 1] > femur[:, 1].max() - 0.045]
        ball = top[np.abs(top[:, 2]) < np.median(np.abs(top[:, 2]))].mean(0)
        knee = femur[femur[:, 1] < femur[:, 1].min() + 0.035].mean(0)
        talus = piece(word + ' talus')
        ankle = np.array([talus[:, 0].mean(), talus[:, 1].max() - 0.008, talus[:, 2].mean()])
        hip = np.array([ball[0], ball[1], knee[2]])              # the leg of the rig runs down the middle of the thigh
        top = humerus[humerus[:, 1] > humerus[:, 1].max() - 0.04]
        shoulder = top[np.abs(top[:, 2]) < np.median(np.abs(top[:, 2]))].mean(0)
        elbow = humerus[humerus[:, 1] < humerus[:, 1].min() + 0.025].mean(0)
        fore = np.concatenate([piece(word + ' radius'), piece(word + ' ulna')])
        wrist = fore[fore[:, 1] < fore[:, 1].min() + 0.02].mean(0)
        joint[sign] = {'hip': hip, 'knee': knee, 'ankle': ankle, 'shoulder': shoulder, 'elbow': elbow, 'wrist': wrist}
    pelvis = (joint[1.0]['hip'] + joint[-1.0]['hip']) / 2
    pelvis[2] = 0.0
    between = (joint[1.0]['shoulder'] + joint[-1.0]['shoulder']) / 2
    between[2] = 0.0
    spine = unit(between - pelvis)
    reach = float(np.linalg.norm(between - pelvis))
    neck = pelvis + spine * (reach * TRUNK / SHOULDER_UP)
    forward = np.array([1.0, 0.0, 0.0])

    # --- segments: where they start, how they sit at rest, how they are stretched to the rig ---
    wide = SHOULDER_HALF / abs(joint[1.0]['shoulder'][2])
    segments = {'trunk': (pelvis, frame(spine, forward), (wide, SHOULDER_UP / reach, BULK['trunk'])),
                'head': (neck + spine * HEAD_UP, frame(spine, forward), (1.0, 1.0, 1.0))}
    lengths = {}
    for sign, tag in ((1.0, 'r'), (-1.0, 'l')):
        j = joint[sign]
        thigh, shin = np.linalg.norm(j['knee'] - j['hip']), np.linalg.norm(j['ankle'] - j['knee'])
        upper, fore = np.linalg.norm(j['elbow'] - j['shoulder']), np.linalg.norm(j['wrist'] - j['elbow'])
        lengths[tag] = (thigh, shin, upper, fore)
        segments['thigh_' + tag] = (j['hip'], frame(j['knee'] - j['hip'], forward), (BULK['thigh'], THIGH / thigh, BULK['thigh']))
        segments['shin_' + tag] = (j['knee'], frame(j['ankle'] - j['knee'], forward), (BULK['shin'], SHIN / shin, BULK['shin']))
        segments['upper_' + tag] = (j['shoulder'], frame(j['elbow'] - j['shoulder'], forward), (BULK['upper'], UPPER_ARM / upper, BULK['upper']))
        segments['fore_' + tag] = (j['elbow'], frame(j['wrist'] - j['elbow'], forward), (BULK['fore'], None, BULK['fore']))     # stretched to the wrist of the pose
    rest = {}
    for key, (origin, basis, scale) in segments.items():
        rest[key] = {'origin': origin, 'basis': basis, 'scale': scale}

    # --- binding: a joint, and the share of its turn, for every vertex ---
    joints = [('hip_r', 'trunk', 'thigh_r', joint[1.0]['hip']), ('knee_r', 'thigh_r', 'shin_r', joint[1.0]['knee']),
              ('hip_l', 'trunk', 'thigh_l', joint[-1.0]['hip']), ('knee_l', 'thigh_l', 'shin_l', joint[-1.0]['knee']),
              ('shoulder_r', 'trunk', 'upper_r', joint[1.0]['shoulder']), ('elbow_r', 'upper_r', 'fore_r', joint[1.0]['elbow']),
              ('twist_r', 'fore_r', 'fore_r', joint[1.0]['elbow']),
              ('shoulder_l', 'trunk', 'upper_l', joint[-1.0]['shoulder']), ('elbow_l', 'upper_l', 'fore_l', joint[-1.0]['elbow']),
              ('twist_l', 'fore_l', 'fore_l', joint[-1.0]['elbow']),
              ('neck', 'trunk', 'head', neck)]
    number = {name: k for k, (name, _, _, _) in enumerate(joints)}
    group = np.full(len(points), number['neck'], np.int32)
    share = np.zeros(len(points))
    gone = np.zeros(len(points), bool)
    spin = np.zeros(len(points))                                  # the share of the turn of the upper arm about its own line
    flex = np.zeros(len(points))                                  # the share of the forward bend of the hip
    on_arm_vertex = np.zeros(len(points), bool)
    material = np.zeros(len(rows), np.int32)                      # 0 muscle, 1 pale tissue and bone, 2.. the muscle groups
    for k, (kind, name) in enumerate(zip(kinds, names)):
        where = slice(start[k], start[k + 1])
        own = points[where]
        if any(word in name for word in ('hip bone', 'sacrum', 'coccyx')):
            inner = pelvis + np.array([-0.02, 0.05, 0.0])
            own[:] = inner + (own - inner) * 0.8
        middle = own.mean(0)
        sign = 1.0 if 'right' in name else -1.0 if 'left' in name else (float(np.sign(middle[2])) if abs(middle[2]) > 0.03 else 0.0)
        tag = 'r' if sign > 0 else 'l'
        j = joint[sign] if sign else None
        if (kind != 'muscle' or any(word in name for word in PALE)) and kind != 'cover':
            material[k] = 1
        if 'rib' in name.split() or any(word in name for word in RIBS):
            gone[where] = True                                    # the ribs are under their smooth skin
            continue
        for index, (_, words) in enumerate(GROUPS):
            if any(word in name for word in words) and 'pollicis' not in name and 'hallucis' not in name:
                material[k] = 2 + index
        beyond_wrist = (sign and (middle - j['elbow']) @ unit(j['wrist'] - j['elbow']) > np.linalg.norm(j['wrist'] - j['elbow']) - 0.012
                        and line_distance(middle[None, :], j['elbow'], j['wrist'] + (j['wrist'] - j['elbow']))[0][0] < 0.09)
        beyond_ankle = sign and middle[1] < j['ankle'][1] + 0.012
        if any(word in name for word in HAND_AND_FOOT + THROAT) or beyond_wrist or beyond_ankle:
            gone[where] = True
            continue
        thigh, shin, upper, fore = lengths[tag]
        rigid = None
        if kind == 'bone' and sign:
            if any(word in name for word in ('patella', 'tibia', 'fibula', 'membrane of ' + ('right' if sign > 0 else 'left') + ' leg')):
                rigid = ('knee_' + tag, 1.0)
            elif 'humerus' in name:
                rigid = ('shoulder_' + tag, 1.0)
                spin[where] = sm(0.0, upper * 0.9, (own - j['shoulder']) @ unit(j['elbow'] - j['shoulder']))
        if rigid:
            group[where], share[where] = number[rigid[0]], rigid[1]
            if rigid[0].startswith('knee'):
                # the shin bones end inside the sock too, or their ankle ends would stand out behind a foot on its toes
                gone[where] = (own - j['knee']) @ unit(j['ankle'] - j['knee']) > shin - 0.04
            continue
        forearm_bone = kind == 'bone' and sign and any(word in name for word in ('radius', 'ulna', 'forearm'))
        arm_gap = line_distance(middle[None, :], j['shoulder'], j['elbow'])[0][0] if sign else 9.0
        fore_gap = line_distance(middle[None, :], j['elbow'], j['wrist'])[0][0] if sign else 9.0
        # The muscles of the shoulder blade and the chest lie by the arm but belong to the trunk: only their ends reach the arm.
        on_arm = forearm_bone or (sign and kind == 'muscle' and min(arm_gap, fore_gap) < 0.06 and middle[1] < j['shoulder'][1] + 0.03
                                  and not any(word in name for word in SHOULDER_GIRDLE))
        if sign and (kind == 'muscle' or 'femur' in name) and not on_arm and middle[1] < j['hip'][1] + 0.12:
            # the leg: trunk -> thigh at the hip, thigh -> shin at the knee
            place = (own - j['hip']) @ unit(j['knee'] - j['hip'])
            below = (own - j['knee']) @ unit(j['ankle'] - j['knee'])
            place = np.where(place > thigh, thigh + below, place)
            at_hip = place < thigh * 0.5
            group[where] = np.where(at_hip, number['hip_' + tag], number['knee_' + tag])
            # What lies at the middle of the body, between the legs and behind, stays on the pelvis:
            # the buttocks stretch over the bent hips and do not part when the legs spread.
            inner = np.maximum(sm(0.0, 0.075, np.abs(own[:, 2])), sm(0.02, 0.11, place))
            if 'gluteus maximus' in name:
                # the great muscle of the buttock starts on the pelvis and ends on the thigh: it is stretched between them
                inner = sm(0.0, 0.115, np.abs(own[:, 2]))
            share[where] = np.where(at_hip, sm(-0.17, 0.09, place) * inner, sm(thigh - 0.07, thigh + 0.07, place))
            gone[where] = place > thigh + shin - 0.04            # the tendons end inside the sock, above the ankle: they do not follow the foot
            # The forward bend of the hip. In front of the joint the thigh keeps its shape right up to the joint and meets the belly
            # in a crease; behind it the buttock and the hamstrings wrap round the joint in one long curve.
            ahead = (own - j['hip'])[:, 0]
            crease, wrap = sm(-0.045, 0.015, place), sm(-0.16, 0.12, place)
            flex[where] = np.where(at_hip, wrap + (crease - wrap) * sm(-0.03, 0.03, ahead), 1.0)
            if 'femur' in name:
                share[where], flex[where] = np.where(at_hip, 1.0, 0.0), 1.0      # the bone is stiff: it goes with the thigh
                gone[where] |= place < 0.25                                      # and only its knee end shapes the surface
        elif on_arm:
            on_arm_vertex[where] = True
            # the arm: trunk -> upper arm at the shoulder, upper arm -> forearm at the elbow, then the turn of the forearm
            place = (own - j['shoulder']) @ unit(j['elbow'] - j['shoulder'])
            below = (own - j['elbow']) @ unit(j['wrist'] - j['elbow'])
            place = np.where(place > upper, upper + below, place)
            spin[where] = sm(0.0, upper * 0.9, place)             # the upper arm turns about its line little by little, from the shoulder to the elbow
            at_shoulder, at_elbow = place < upper * 0.5, place < upper + 0.05
            group[where] = np.where(at_shoulder, number['shoulder_' + tag], np.where(at_elbow, number['elbow_' + tag], number['twist_' + tag]))
            # what starts on the shoulder blade or the collarbone, on the body's side of the joint, stays with the trunk
            inward = (j['shoulder'][2] - own[:, 2]) * sign
            share[where] = np.where(at_shoulder, sm(-0.05, 0.08, place) * sm(0.04, -0.005, inward),
                                    np.where(at_elbow, sm(upper - 0.05, upper + 0.045, place), sm(upper + 0.05, upper + fore - 0.02, place)))
            gone[where] = place > upper + fore + 0.004
        else:
            # the trunk; what lies along an upper arm goes with it, what rises up the neck goes with the head
            height = (own - neck) @ spine
            # The muscles of the neck run up into the head; only their very ends draw in, to end inside the skull.
            core = neck + height[:, None] * spine
            # What climbs the neck closes in on it and ends inside the neck of the head model:
            # the shoulders slope up into the neck, and no cut edge stands free around it.
            away = own - (core - forward * 0.014)
            out = np.maximum(np.hypot(away @ forward / 0.046, away[:, 2] / 0.042), 1.0)
            own -= away * (sm(-0.03, 0.05, height) * (1.0 - 1.0 / out))[:, None]
            share[where] = sm(0.01, 0.10, height) * sm(0.11, 0.07, np.abs(own[:, 2]))
            gone[where] = height > 0.06
            # Three muscles of the trunk end on the upper arm: the chest, the broad muscle of the back and the great round one.
            # Their last centimetres go with the arm and make the folds of the armpit; ribs and the shoulder blade never do.
            for side, mark in ((1.0, 'r'), (-1.0, 'l')) if any(word in name for word in ARM_PULLERS) else ():
                grip = joint[side]['shoulder'] + unit(joint[side]['elbow'] - joint[side]['shoulder']) * 0.06
                pull = sm(0.11, 0.035, np.linalg.norm(own - grip, axis=1)) * (own[:, 2] * side > 0)
                taken = pull > 0.001
                group[where] = np.where(taken, number['shoulder_' + mark], group[where])
                share[where] = np.where(taken, pull, share[where])
    level = points[:, 1] - pelvis[1]
    # the waist dips in front, like low trunks
    waist = TRUNKS[1] - 0.055 * sm(0.02, 0.12, points[:, 0] - pelvis[0]) * sm(0.13, 0.02, np.abs(points[:, 2]))
    inside = np.minimum(waist - level, level - TRUNKS[0])
    inside[on_arm_vertex | (np.abs(points[:, 2]) >= 0.26)] = -1.0
    cloth = np.stack([inside, waist - level, shade], 1).astype(np.float32)        # > 0 under the cloth; distance below the waistband
    tri_material = material[tri_part]
    if os.environ.get('BODY_MESH_ABOVE'):
        gone |= points[:, 1] < float(os.environ['BODY_MESH_ABOVE'])
    keep = ~gone[tris].any(1)
    tri_material = tri_material[keep]
    tris, tri_part = tris[keep], tri_part[keep]

    # --- only the surface stays fine: what lies under it is kept coarse, to fill the gaps that open between moving muscles ---
    segment = np.zeros(len(points), np.int8)                      # 0 trunk, 1 and 2 the arms, 3 and 4 the legs
    for index, tag in enumerate(('r', 'l')):
        segment[((group == number['shoulder_' + tag]) & (share >= 0.5)) | (group == number['elbow_' + tag]) | (group == number['twist_' + tag])] = 1 + index
        segment[((group == number['hip_' + tag]) & (share >= 0.5)) | (group == number['knee_' + tag])] = 3 + index
    stamp = hashlib.sha1(points.tobytes() + tris.tobytes() + segment.tobytes() + repr(SHELL).encode()).hexdigest()[:16]
    path = os.path.join(DATA, 'shell-%s.npy' % stamp)
    if os.path.exists(path):
        seen = np.load(path)
    else:
        seen = shell(points, tris, segment[tris[:, 0]], *SHELL)
        np.save(path + '.%d.npy' % os.getpid(), seen)
        os.replace(path + '.%d.npy' % os.getpid(), path)
    outer = np.zeros(len(points), bool)
    outer[tris[seen].reshape(-1)] = True
    outer[tris[outer[tris].any(1)].reshape(-1)] = True            # and a ring of neighbours round what is seen
    used = np.zeros(len(points), bool)
    used[tris.reshape(-1)] = True
    deep = np.nonzero(used & ~outer)[0]
    cell = np.floor(points[deep] / COARSE).astype(np.int64)
    cell -= cell.min(0)
    code = ((part_of[deep].astype(np.int64) * 4096 + cell[:, 0]) * 4096 + cell[:, 1]) * 4096 + cell[:, 2]
    _, first, inverse = np.unique(code, return_index=True, return_inverse=True)
    merged = np.arange(len(points))
    merged[deep] = deep[first[inverse]]                           # the deep vertices of a part that share a cell become one
    tris = merged[tris]
    whole = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
    tris, tri_material = tris[whole], tri_material[whole]
    used[:] = False
    used[tris.reshape(-1)] = True
    tris = (np.cumsum(used) - 1)[tris].astype(np.int32)
    points, group, share, cloth, spin, flex = points[used], group[used], share[used], cloth[used], spin[used], flex[used]
    part_of = part_of[used]

    members = [np.nonzero(group == k)[0] for k in range(len(joints))]
    corners = tuple(np.ascontiguousarray(tris[:, k]) for k in range(3))
    _model = {'points': points, 'tris': tris, 'corners': corners, 'tri_material': tri_material, 'cloth': cloth, 'joints': joints, 'members': members,
              'share': share, 'rest': rest, 'neck': neck, 'lengths': lengths, 'part': part_of, 'names': names, 'spin': spin, 'flex': flex}
    return _model


class Body:
    """The anatomy in a pose. `j` are the joints of the rig, `tones` the material of every muscle group."""
    def __init__(self, j, pose, tones, mat, obj):
        model = load()
        self.model, self.obj = model, obj
        rest = model['rest']
        front = np.asarray(j['front'], np.float64)
        posed = {'trunk': (j['pelvis'], frame(j['spine'], front)), 'head': (j['head'], frame(j['head_axis'], j['head_front']))}
        twist, reach, spin, rest = {}, {}, {}, dict(rest)
        down = -np.asarray(j['spine'], np.float64)
        for tag in ('r', 'l'):
            limb = j[tag]
            sign = limb['sign']
            hip, knee, ankle = (np.asarray(limb[key], np.float64) for key in ('hip', 'knee', 'ankle'))
            shoulder, elbow, hand = (np.asarray(limb[key], np.float64) for key in ('shoulder', 'elbow', 'hand'))
            wrist = elbow + (hand - elbow) * 0.84
            posed['thigh_' + tag] = (hip, frame(knee - hip, limb['thigh_front']))
            posed['shin_' + tag] = (knee, frame(ankle - knee, -np.asarray(limb['shin_back'], np.float64)))
            # The upper arm swings from the shoulder the shortest way, and then turns about its own line until the elbow
            # bends toward its front: where the forearm goes, the biceps faces.
            line = unit(elbow - shoulder)
            cos = float(np.dot(down, line))
            arc = np.cross(down, line)
            ahead = -front if cos < -0.9999 else front * cos + np.cross(arc, front) + arc * np.dot(arc, front) / (1.0 + cos)
            ahead = unit(ahead - line * np.dot(ahead, line))
            bend = (hand - elbow) - line * np.dot(hand - elbow, line)
            bent = float(sm(0.17, 0.5, np.linalg.norm(bend) / max(np.linalg.norm(hand - elbow), 1e-9)))
            angle = 0.0
            if bent > 0.0:
                angle = bent * math.atan2(np.dot(np.cross(ahead, unit(bend)), line), np.dot(ahead, unit(bend)))
                angle = max(-2.0, min(2.0, angle))
            spin[tag] = angle
            posed['upper_' + tag] = (shoulder, frame(line, ahead))
            upper = frame(line, ahead * math.cos(angle) + np.cross(line, ahead) * math.sin(angle))
            along = unit(wrist - elbow)
            hinge = unit(upper[:, 0] - along * np.dot(upper[:, 0], along))
            fore = np.stack([hinge, along, np.cross(hinge, along)], 1)
            posed['fore_' + tag] = (elbow, fore)
            # at rest the forearm is turned with the upper arm, about the line of the upper arm
            base = rest['upper_' + tag]['basis']
            rest['fore_' + tag] = dict(rest['fore_' + tag], basis=rotation(base[:, 1], angle) @ rest['fore_' + tag]['basis'])
            reach[tag] = float(np.linalg.norm(wrist - elbow))
            # The turn of the forearm: from the palm facing where the elbow bends to where the grip puts it.
            grip = (pose.get('grip') or {}).get(tag)
            arm = (pose.get('arms') or {}).get(tag) or {}
            # a hand that holds nothing turns its palm to the body, or where the pose says
            palm = -np.asarray(grip[1], np.float64) if grip else np.asarray(arm.get('palm') or (0.0, 0.0, -sign), np.float64)
            palm = palm - fore[:, 1] * np.dot(palm, fore[:, 1])
            angle = 0.0
            if np.linalg.norm(palm) > 1e-6:
                palm = unit(palm)
                angle = math.atan2(np.dot(np.cross(fore[:, 2], palm), fore[:, 1]), np.dot(fore[:, 2], palm))
                if sign > 0 and angle > 0.3:
                    angle -= 2.0 * math.pi              # the right forearm turns the thumb inward
                if sign < 0 and angle < -0.3:
                    angle += 2.0 * math.pi
            twist[tag] = angle
        turn, stretch = {}, {}
        for key, (origin, basis) in posed.items():
            scale = list(rest[key]['scale'])
            if scale[1] is None:
                scale[1] = reach[key[-1]] / model['lengths'][key[-1]][3]
            base = rest[key]['basis']
            turn[key] = basis @ base.T
            stretch[key] = base @ np.diag(scale) @ base.T
        self.pose = (posed, turn, stretch, twist, spin, rest)
        self.points = None                       # the vertices are posed when the figure is first drawn: fitting the view needs only the balls
        table = np.array([mat['muscle'], mat['bone']] + [mat[tones(name)] for name, _ in GROUPS], np.uint8)
        self.tri_mat = table[model['tri_material']]
        self.tri_work = np.array([False, False] + [tones(name) != 'muscle' for name, _ in GROUPS])[model['tri_material']]
        self.balls = []
        for key, radius in (('trunk', 0.19), ('thigh_r', 0.12), ('thigh_l', 0.12), ('shin_r', 0.08), ('shin_l', 0.08),
                            ('upper_r', 0.075), ('upper_l', 0.075), ('fore_r', 0.065), ('fore_l', 0.065)):
            origin, basis = posed[key]
            span = {'trunk': TRUNK, 'thigh': THIGH, 'shin': SHIN, 'upper': UPPER_ARM, 'fore': 0.22}[key.split('_')[0]]
            for step in np.linspace(0.0, 1.0, 5):
                self.balls.append((tuple(np.asarray(origin, np.float64) + basis[:, 1] * span * step), radius))

    def spheres(self):
        return self.balls

    def place(self):
        """Every vertex of the model in the pose."""
        model = self.model
        posed, turn, stretch, twist, spin, rest = self.pose
        points = np.empty_like(model['points'])
        for (name, first, second, pivot), members in zip(model['joints'], model['members']):
            if not len(members):
                continue
            share = model['share'][members]
            start = model['points'][members]
            if name[:-2] in ('shoulder', 'elbow', 'twist') and abs(spin[name[-1]]) > 1e-6:
                # the turn of the upper arm about its own line, before anything else
                origin, line = model['rest']['upper_' + name[-1]]['origin'], model['rest']['upper_' + name[-1]]['basis'][:, 1]
                by = (spin[name[-1]] * model['spin'][members])[:, None]
                start = start - origin
                start = origin + start * np.cos(by) + np.cross(line, start) * np.sin(by) + line * (start @ line)[:, None] * (1.0 - np.cos(by))
            offset = start - pivot
            before, after = offset @ stretch[first].T, offset @ stretch[second].T
            seat = lambda key: np.asarray(posed[key][0], np.float64) + (pivot - rest[key]['origin']) @ stretch[key].T @ turn[key].T
            if name.startswith('hip'):
                # the bend forward (about the line through both hips) first, by its own shares; then what is left of the turn
                bend = model['flex'][members]
                whole = turn[first].T @ turn[second]
                line = rest[second]['basis'][:, 1]
                there = whole @ line
                angle = math.atan2(there[0], -there[1]) - math.atan2(line[0], -line[1])
                angle = (angle + math.pi) % (2.0 * math.pi) - math.pi
                angle *= float(sm(0.2, 0.5, math.hypot(there[0], there[1])))
                across = np.array([0.0, 0.0, 1.0])
                offset = before + (after - before) * bend[:, None]
                offset = offset * (1.0 - 0.2 * min(1.0, abs(angle) / 1.5) * 4.0 * bend * (1.0 - bend))[:, None]       # stretched flesh thins
                cos, sin = np.cos(bend * angle)[:, None], np.sin(bend * angle)[:, None]
                offset = offset * cos + np.cross(across, offset) * sin + across * (offset @ across)[:, None] * (1.0 - cos)
                axis, angle = axis_angle(whole @ rotation(across, angle).T)
                cos, sin = np.cos(share * angle)[:, None], np.sin(share * angle)[:, None]
                offset = offset * cos + np.cross(axis, offset) * sin + axis * (offset @ axis)[:, None] * (1.0 - cos)
                points[members] = seat(first) + (seat(second) - seat(first)) * bend[:, None] + offset @ turn[first].T
                continue
            offset = before + (after - before) * share[:, None]
            if name.startswith('twist'):
                axis, angle = rest[first]['basis'][:, 1], twist[name[-1]]
            else:
                axis, angle = axis_angle(turn[first].T @ turn[second])
            if name.startswith('shoulder'):
                # A raised arm: the flesh between the two segments is drawn in round the joint, not left standing out.
                offset = offset * (1.0 - 0.55 * min(1.0, angle / 1.5) * 4.0 * share * (1.0 - share))[:, None]
            # Rodrigues: every vertex turns by its own share of the angle
            cos, sin = np.cos(share * angle)[:, None], np.sin(share * angle)[:, None]
            offset = offset * cos + np.cross(axis, offset) * sin + axis * (offset @ axis)[:, None] * (1.0 - cos)
            points[members] = seat(first) + (seat(second) - seat(first)) * share[:, None] + offset @ turn[first].T
        self.points = points
        self.normals = vertex_normals(points, model['tris'])

    def draw(self, buf, cam):
        if self.points is None:
            self.place()
        basis = np.asarray(cam.basis, np.float64)
        if buf.plain:
            # Only depth is wanted (the view of the light, for the cast shadows): every vertex covers the four pixels round it.
            p = (self.points @ basis.T * cam.scale).astype(np.float32)
            col, row = np.floor(p[:, 0] + cam.origin[0] - 0.5).astype(np.int64), np.floor(p[:, 1] + cam.origin[1] - 0.5).astype(np.int64)
            order = np.argsort(p[:, 2], kind='stable')
            col, row, z = col[order], row[order], p[order, 2]
            depth = buf.depth.reshape(-1)
            for dy in (0, 1):
                for dx in (0, 1):
                    x, y = col + dx, row + dy
                    ok = (x >= 0) & (x < buf.w) & (y >= 0) & (y < buf.h)
                    flat = (y * buf.w + x)[ok]
                    near = z[ok] > depth[flat]
                    depth[flat[near]] = z[ok][near]
            return
        p = (self.points @ basis.T * cam.scale).astype(np.float32)
        p[:, 0] += cam.origin[0]
        p[:, 1] += cam.origin[1]
        tris = self.model['tris']
        # First which triangles face the viewer, from the screen coordinates alone; the rest is worked out only for those.
        x, y = np.ascontiguousarray(p[:, 0]), np.ascontiguousarray(p[:, 1])
        t0, t1, t2 = self.model['corners']
        ax, ay = x[t0], y[t0]
        turn = (x[t1] - ax) * (y[t2] - ay) - (y[t1] - ay) * (x[t2] - ax)
        which = np.nonzero(turn * (1.0 if np.linalg.det(basis) > 0 else -1.0) > 0)[0]      # y runs down on the screen
        a, b, c = p[t0[which]], p[t1[which]], p[t2[which]]
        low, high = np.minimum(np.minimum(a, b), c), np.maximum(np.maximum(a, b), c)
        inside = (high[:, 0] >= 0) & (low[:, 0] < buf.w) & (high[:, 1] >= 0) & (low[:, 1] < buf.h)
        if not inside.any():
            return
        if not inside.all():
            which, a, b, c, low, high = which[inside], a[inside], b[inside], c[inside], low[inside], high[inside]
        u, v = b - a, c - a
        steep = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
        steep = np.where(np.abs(steep) > 1e-9, steep, 1e-9)
        # how the depth of each triangle changes across the screen
        slope = np.zeros((len(tris), 2), np.float32)
        slope[which, 0] = np.clip(-(u[:, 1] * v[:, 2] - u[:, 2] * v[:, 1]) / steep, -4.0, 4.0)
        slope[which, 1] = np.clip(-(u[:, 2] * v[:, 0] - u[:, 0] * v[:, 2]) / steep, -4.0, 4.0)
        n = (self.normals @ basis.T).astype(np.float32)
        cloth = self.model['cloth']
        edge = np.maximum(high - low, 0.0)[:, :2].max(1)
        level = np.clip(np.ceil(edge / 0.6), 1, 40).astype(np.int32)
        low, high = low.min(0), high.max(0)
        depth = buf.depth.reshape(-1)
        for steps in np.unique(level):
            chosen = which[level == steps]
            i, k = np.meshgrid(np.arange(steps), np.arange(steps), indexing='ij')
            ups, downs = (i + k) <= steps - 1, (i + k) <= steps - 2
            u = np.concatenate([(i[ups] + 1 / 3), (i[downs] + 2 / 3)]) / steps
            v = np.concatenate([(k[ups] + 1 / 3), (k[downs] + 2 / 3)]) / steps
            w = np.stack([1.0 - u - v, u, v], 1).astype(np.float32)
            count = len(w)
            block = max(1, 500000 // count)
            for begin in range(0, len(chosen), block):
                part = chosen[begin:begin + block]
                t = tris[part]
                if count == 1:                                                     # most triangles are smaller than a pixel: one sample in the middle
                    pos = (p[t[:, 0]] + p[t[:, 1]] + p[t[:, 2]]) * np.float32(1.0 / 3.0)
                    lean = slope[part]
                else:
                    pos = (w @ p[t]).reshape(-1, 3)
                    lean = np.repeat(slope[part], count, 0)                        # depth at the centre of the pixel, on the plane of the triangle
                ix, iy = np.floor(pos[:, 0]).astype(np.int64), np.floor(pos[:, 1]).astype(np.int64)
                ok = (ix >= 0) & (ix < buf.w) & (iy >= 0) & (iy < buf.h)
                z = pos[:, 2] + lean[:, 0] * (ix + 0.5 - pos[:, 0]) + lean[:, 1] * (iy + 0.5 - pos[:, 1])
                flat = iy * buf.w + ix
                ok[ok] &= z[ok] > depth[flat[ok]]
                hit = np.nonzero(ok)[0]
                if not len(hit):
                    continue
                hit = hit[np.argsort(z[hit], kind='stable')]
                where = flat[hit]
                depth[where] = z[hit]
                if not buf.plain:
                    # the rest is worked out only for the samples that were not hidden
                    row = hit // count
                    corners, weight = t[row], w[hit % count][:, :, None]
                    mix = lambda values: (values[corners] * weight).sum(1)
                    nor = mix(n)
                    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
                    nor[:, 2] = np.maximum(nor[:, 2], 0.02)
                    which_tri = part[row]
                    buf.normal.reshape(-1, 3)[where] = nor
                    buf.mat.reshape(-1)[where] = self.tri_mat[which_tri]
                    buf.obj.reshape(-1)[where] = self.obj
                    veil = mix(cloth)
                    dressed, work = veil[:, 0] > 0.0, self.tri_work[which_tri]
                    buf.tone.reshape(-1)[where] = np.where(dressed, np.where(veil[:, 1] < 0.011, 0.9, np.where(work, 0.78, 0.68)), 1.0) * veil[:, 2]
                    veiled = np.where(dressed & work, 0.3, 0.0)
                    buf.pale.reshape(-1)[where] = veiled

        if buf.plain:
            return
        x0, x1 = max(0, int(low[0]) - 2), min(buf.w, int(high[0]) + 3)
        y0, y1 = max(0, int(low[1]) - 2), min(buf.h, int(high[1]) + 3)
        gap = 0.012 * cam.scale
        for _ in range(2):
            d = buf.depth[y0:y1, x0:x1]
            mine = buf.obj[y0:y1, x0:x1] == self.obj
            near = np.full(d.shape, -1e9, np.float32)
            source = np.zeros(d.shape, np.int32)
            count = np.zeros(d.shape, np.int32)
            shifts = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]
            for index, (dy, dx) in enumerate(shifts):
                other = np.where(np.roll(mine, (dy, dx), (0, 1)), np.roll(d, (dy, dx), (0, 1)), -1e9)
                count += other > d + gap
                source = np.where(other > near, index, source)
                near = np.maximum(near, other)
            hole = count >= 6
            hole[0], hole[-1], hole[:, 0], hole[:, -1] = False, False, False, False
            if not hole.any():
                break
            ys, xs = np.nonzero(hole)
            dy, dx = np.array(shifts)[source[ys, xs]].T
            fy, fx = ys - dy + y0, xs - dx + x0                      # np.roll by (dy, dx) brings the pixel at (y - dy, x - dx)
            for layer in (buf.depth, buf.normal, buf.mat, buf.obj, buf.tone, buf.pale):
                layer[ys + y0, xs + x0] = layer[fy, fx]
