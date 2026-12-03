"""The head of the figure as a ready triangle mesh: ICT Face Model Light (USC ICT, MIT licence).

The mesh is read once from flat binary arrays (see the converter next to the model files),
moved into the head frame of the figure (x to the ear, y up, z out of the face, metres,
eye level at y = 0) and drawn into the same depth buffer as every other shape. Brows, lips
and hair are not part of the model: they are painted or grown here.
"""
import json
import math
import os

import numpy as np

DATA = os.environ.get('HEAD_MESH_DIR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'head-model')
EYE_FORWARD = 0.068           # where the centres of the eyeballs sit in the head frame
HEAD_SCALE = 0.94              # an athlete's head is small for his frame
NECK_CUT = -0.3               # the whole neck and the rim of the shoulders of the model are kept
NECK_BEND = (-0.07, -0.165)   # between these heights the neck passes from the head to the trunk
NECK_WIDE = 1.14              # an athlete's neck is thicker than the model's
NECK_SHORT = 0.86             # and shorter: below the jaw the model is drawn up toward the head by this
RIM_DROP = float(os.environ.get('RIM_DROP', 0.1))   # how steeply the rim falls away from the neck
NECK_SINK = 0.042            # the rim of the shoulders sits this deep in the body, metres
SKULL = (0.0, 0.014, -0.012)  # centre of the cranium, for the hair
FACE_VERTS, SCALP_VERTS = 9409, 11248     # vertex ranges of the model: face, then back of the head and neck
SKIN, WHITE, IRIS, LASH, HAIR = 0, 1, 2, 3, 4
# expression -> weight at full effort
STRAIN = {'browDown_L': 0.9, 'browDown_R': 0.9, 'eyeSquint_L': 0.9, 'eyeSquint_R': 0.9}
BLINK = ('eyeBlink_L', 'eyeBlink_R')
# identity shape of the model -> weight; HEAD_IDENTITY="0:1.2,3:-0.8" overrides it for trials
IDENTITY = {0: -1.0, 2: 1.2, 3: 0.5}      # a grown man: a broad jaw, a strong nose, closed lips
if os.environ.get('HEAD_IDENTITY') is not None:
    IDENTITY = {int(k): float(v) for k, v in (item.split(':') for item in os.environ['HEAD_IDENTITY'].split(',') if item)}
BROW_RISE = 0.0016            # the eyebrows are a low relief, not paint
_model = None


def available():
    return os.path.exists(os.path.join(DATA, 'meta.json'))


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def vertex_normals(points, tris):
    a, b, c = points[tris[:, 0]], points[tris[:, 1]], points[tris[:, 2]]
    face = np.cross(b - a, c - a)
    normals = np.zeros_like(points)
    for k in range(3):
        np.add.at(normals, tris[:, k], face)
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


# The hairline as seen from the middle of the skull: how high above the level of the eyes it runs
# (degrees) at each bearing from straight ahead (0) round to the back of the head (180).
HAIRLINE = ((0, 37), (22, 39), (40, 37), (54, 28), (63, 14), (70, 1), (76, -7), (81, -4), (87, 7), (95, 13), (105, 9), (114, -14), (132, -34), (180, -38))


def hair_grow(x, y, z):
    """How firmly hair grows at a point of the scalp (head frame): 0 on the face, 1 inside the hairline."""
    ax = np.abs(x)
    ry, rz = y - SKULL[1], z - SKULL[2]
    bearing = np.degrees(np.arctan2(ax, rz))
    height = np.degrees(np.arcsin(np.clip(ry / np.maximum(np.sqrt(ax * ax + ry * ry + rz * rz), 1e-9), -1.0, 1.0)))
    knots = np.array(HAIRLINE, np.float64)
    fine = np.linspace(0.0, 180.0, 181)                         # the corners of the line are rounded off
    smooth = np.convolve(np.pad(np.interp(fine, knots[:, 0], knots[:, 1]), 6, 'edge'), np.ones(13) / 13.0, 'valid')
    return sm(0.0, 5.0, height - np.interp(bearing, fine, smooth))


def hair_length(x, y, z):
    rx, ry, rz = x - SKULL[0], y - SKULL[1], z - SKULL[2]
    rl = np.sqrt(rx * rx + ry * ry + rz * rz) + 1e-9
    qy, qz = ry / rl, rz / rl
    turn = np.arctan2(rx, -0.6 * qy * rl - 0.8 * qz * rl)
    tuft = 0.5 + 0.2 * np.sin(turn * 23.0 + qy * 9.0) + 0.17 * np.sin(turn * 41.0 - qz * 13.0) + 0.13 * np.sin(turn * 67.0 + qy * 31.0)
    top = sm(0.3, 0.85, qy)
    quiff = 0.004 * sm(0.3, 0.75, qz) * sm(0.35, 0.75, qy)
    return hair_grow(x, y, z) * (0.0026 + 0.0032 * top + 0.4 * quiff) * (0.8 + 0.4 * tuft), turn


def load():
    global _model
    if _model is not None:
        return _model
    meta = json.load(open(os.path.join(DATA, 'meta.json'), encoding='utf-8'))
    read = lambda name: np.fromfile(os.path.join(DATA, 'verts_%s.f32' % name), np.float32).reshape(-1, 3).astype(np.float64)
    raw = read('generic_neutral_mesh')
    tris = np.fromfile(os.path.join(DATA, 'tris.i32'), np.int32).reshape(-1, 3)
    tri_mat = np.fromfile(os.path.join(DATA, 'tri_mat.i32'), np.int32)
    names = meta['materials']
    number = {name: k for k, name in enumerate(names)}
    base = raw.copy()
    for index, weight in IDENTITY.items():
        base += (read('identity%03d' % index) - raw) * weight
    left = base[np.unique(tris[tri_mat == number['M_ScleraLeft']])]
    eye = (left.min(0) + left.max(0)) / 2                       # centre of the left eyeball, centimetres
    to_head = lambda cm: np.stack([cm[:, 0] * 0.01, (cm[:, 1] - eye[1]) * 0.01, (cm[:, 2] - eye[2]) * 0.01 + EYE_FORWARD], 1)
    rest = to_head(base)
    # thicker down the neck; the rim of the shoulders draws in, so that it hides inside the body
    # Where the neck begins: under the skull at the back, under the jaw at the sides, under the chin in front.
    # The jaw and the chin are the head: they neither thicken with the neck nor bend with it.
    fore = sm(-0.03, 0.05, rest[:, 2])
    start = NECK_BEND[0] - 0.07 * fore
    bend = sm(start, start - 0.095 + 0.05 * fore, rest[:, 1])
    thick = (1.0 + (NECK_WIDE - 1.0) * sm(start - 0.005, start - 0.05, rest[:, 1])) * (1.0 - 0.3 * sm(-0.15, -0.19, rest[:, 1]))
    rest[:, 0] *= thick
    rest[:, 2] = -0.02 + (rest[:, 2] + 0.02) * thick
    # the rim slopes down and away from the neck like the shoulders do: its edge ends under the muscles, not on top of them
    out = np.hypot(rest[:, 0] / 0.072, (rest[:, 2] + 0.015) / 0.088)
    rest[:, 1] -= RIM_DROP * np.clip(out - 1.0, 0.0, None) * sm(-0.135, -0.175, rest[:, 1]) * sm(0.035, -0.015, rest[:, 2])
    rest[:, 1] = np.where(rest[:, 1] < start, start + (rest[:, 1] - start) * NECK_SHORT, rest[:, 1])
    shapes = {name: (read(name) - raw) * 0.01 for name in meta['shapes'] if name != 'generic_neutral_mesh' and not name.startswith('identity')}

    kind = np.full(len(tris), -1, np.int32)
    # The eyeball is drawn as its outer shell with the iris painted on; the inner iris mesh,
    # the lash cards and the wet-line meshes of the model need textures and are left out.
    for name, value in (('M_Face', SKIN), ('M_BackHead', SKIN), ('M_ScleraLeft', WHITE), ('M_ScleraRight', WHITE)):
        kind[tri_mat == number[name]] = value
    below = (rest[tris][:, :, 1] < NECK_CUT).any(1)
    keep = (kind >= 0) & ~((kind == SKIN) & below)
    tris, kind = tris[keep], kind[keep]

    # Each part of the model must face outward: its normals point away from its own middle.
    flip = np.zeros(len(tris), bool)
    normals = vertex_normals(rest, tris)
    for value, centre in ((SKIN, np.array([0.0, 0.0, -0.01])), (WHITE, None)):
        for side in ((1.0, -1.0) if centre is None else (0.0,)):
            part = kind == value
            if side:
                part &= np.sign(rest[tris[:, 0], 0]) == side
            verts = np.unique(tris[part])
            middle = centre if centre is not None else rest[verts].mean(0)
            if ((rest[verts] - middle) * normals[verts]).sum(1).mean() < 0:
                flip |= part
    tris[flip] = tris[flip][:, ::-1]

    face_normals = vertex_normals(rest, tris[kind == SKIN])
    front = np.arange(len(rest)) < FACE_VERTS
    rest = rest + face_normals * (brow(rest[:, 0], rest[:, 1], rest[:, 2]) * front * BROW_RISE)[:, None]
    extra = np.zeros(len(rest))
    # Lips: distance from every point of the face to the inner edge of the mouth opening.
    face_tris = tris[(kind == SKIN) & (tris < FACE_VERTS).all(1)]
    edges = np.sort(np.concatenate([face_tris[:, [0, 1]], face_tris[:, [1, 2]], face_tris[:, [2, 0]]]), 1)
    pairs, counts = np.unique(edges, axis=0, return_counts=True)
    rim = np.unique(pairs[counts == 1])
    teeth = rest[np.unique(np.fromfile(os.path.join(DATA, 'tris.i32'), np.int32).reshape(-1, 3)[tri_mat == number['M_Teeth']])]
    mouth_y = (teeth[:, 1].min() + teeth[:, 1].max()) / 2
    lip_rim = rim[(np.abs(rest[rim, 0]) < 0.036) & (np.abs(rest[rim, 1] - mouth_y) < 0.02) & (rest[rim, 2] > 0.04)]
    lips = rest[lip_rim]
    face = np.arange(FACE_VERTS)
    gap = np.sqrt(((rest[face][:, None, :] - lips[None, :, :]) ** 2).sum(2)).min(1)
    extra[face] = gap
    mouth = {'y': float(np.median(lips[:, 1])), 'half': float(np.abs(lips[:, 0]).max()), 'front': float(lips[:, 2].max())}
    # Irises: distance from the axis of the eye, on the front half of the eyeball.
    for side in (1.0, -1.0):
        verts = np.unique(tris[(kind == WHITE) & (np.sign(rest[tris[:, 0], 0]) == side)])
        extra[verts] = np.hypot(rest[verts, 0] - side * eye[0] * 0.01, rest[verts, 1]) + np.where(rest[verts, 2] > EYE_FORWARD, 0.0, 1.0)
    # Lash line: distance from the skin to the edge of the upper lid.
    lid_rim = rim[(np.abs(np.abs(rest[rim, 0]) - eye[0] * 0.01) < 0.024) & (np.abs(rest[rim, 1]) < 0.016) & (rest[rim, 2] > 0.055)]
    upper_rim = rest[lid_rim[rest[lid_rim, 1] > np.median(rest[lid_rim, 1])]]
    lid = np.full(len(rest), 1.0)
    near = face[(np.abs(rest[face, 1]) < 0.03) & (rest[face, 2] > 0.05)]
    lid[near] = np.sqrt(((rest[near][:, None, :] - upper_rim[None, :, :]) ** 2).sum(2)).min(1)

    # Hair: the scalp, lifted along its normals by the length of the hair.
    scalp_tris = tris[(kind == SKIN) & (tris < SCALP_VERTS).all(1)]
    grow = hair_grow(rest[:, 0], rest[:, 1], rest[:, 2])
    scalp_tris = scalp_tris[(grow[scalp_tris] > 0.0).any(1)]
    used, inverse = np.unique(scalp_tris, return_inverse=True)
    normals = vertex_normals(rest, tris[kind == SKIN])
    length, turn = hair_length(rest[used, 0], rest[used, 1], rest[used, 2])
    lifted = rest[used] + normals[used] * (length + 0.0006)[:, None]
    hair_tris = inverse.reshape(-1, 3) + len(rest)

    _model = {
        'rest': rest, 'shapes': shapes, 'count': len(rest), 'bend': np.concatenate([bend, np.zeros(len(used))]),
        'tris': np.concatenate([tris, hair_tris]), 'kind': np.concatenate([kind, np.full(len(hair_tris), HAIR, np.int32)]),
        'hair_points': lifted, 'hair_rest': rest[used], 'extra': np.concatenate([extra, length]),
        'lid': np.concatenate([lid, np.ones(len(used))]),
        'mouth': mouth, 'eye_side': float(eye[0] * 0.01),
    }
    return _model


def brow(x, y, z):
    """1 on the eyebrows, 0 off them (head frame)."""
    along = (np.abs(x) - 0.011) / 0.049
    arch = 0.0185 + 0.0065 * np.sin(np.clip(along, 0.0, 1.0) * math.pi * 0.62) - 0.0045 * np.clip(along - 0.62, 0.0, 1.0) / 0.38
    thick = 0.0052 - 0.0026 * np.clip(along, 0.0, 1.0)
    return sm(1.15, 0.45, np.abs(y - arch) / thick) * sm(-0.06, 0.08, along) * sm(1.05, 0.85, along) * (z > 0.05)


def paint(kind, attrs, mat, mouth):
    """Material, brightness and presence of every sample of the surface."""
    x, y, z, extra, lid = (attrs[:, k] for k in range(5))
    ax = np.abs(x)
    out = np.full(len(kind), mat['face_skin'], np.uint8)
    tone = np.ones(len(kind), np.float32)
    keep = np.ones(len(kind), bool)
    skin = kind == SKIN
    # The same stone as the body: a soft uneven grain, so that the head does not look smoother than the muscles.
    # (broad soft patches only: a fine regular pattern would read as a print screen)
    grain = (np.sin(x * 97.0 + y * 131.0 + 1.3) * np.sin(y * 113.0 - z * 149.0) + 0.8 * np.sin(x * 211.0 - z * 181.0 + y * 163.0 + 0.7) * np.sin(z * 239.0 + x * 157.0 - y * 71.0)
             + 0.5 * np.sin(x * 389.0 + z * 331.0 + y * 277.0) * np.sin(y * 431.0 - x * 307.0 + z * 113.0))
    tone[skin] = (1.0 - 0.055 * np.clip(grain + 0.4, 0.0, 1.6))[skin]
    # A sculpt: the lips, the brows and the eyes are the same stone, set off by a little tone.
    taper = np.sqrt(np.clip(1.0 - (ax / (mouth['half'] + 0.001)) ** 2, 0.0, 1.0))
    upper = y > mouth['y'] + 0.9 * ax * ax
    reach = np.where(upper, 0.0085, 0.0105) * taper ** 0.7 + 0.001
    lips = skin & (extra < reach) & (z > mouth['front'] - 0.02)
    tone[lips] *= 0.93
    tone[skin] = (tone * (1.0 - 0.68 * brow(x, y, z)))[skin]
    tone[skin & (lid < 0.0013)] = 0.42                                # the edge of the upper lid
    white = kind == WHITE
    tone[white] = 0.97
    ring = white & (extra > 0.0049) & (extra < 0.0058)
    tone[ring] = 0.84                                                 # the iris: a cut ring and a hollow pupil
    tone[white & (extra < 0.0058)] = 0.34
    tone[white & (extra < 0.0022)] = 0.14
    # hair
    hair = kind == HAIR
    grow = hair_grow(x, y, z)
    keep[hair & (grow < 0.3)] = False
    out[hair] = mat['hair']
    strands = 0.5 + 0.5 * np.sin(np.arctan2(x, -0.6 * (y - SKULL[1]) - 0.8 * (z - SKULL[2])) * 150.0 + y * 400.0)
    tone[hair] = (0.92 + 0.14 * strands + 0.3 * (1.0 - sm(0.0025, 0.0065, extra)))[hair]      # the close-cut sides are paler
    return out, tone, keep


class Head:
    """The mesh in the world: `frame` = (origin at eye level, ear, up, face) unit vectors."""
    def __init__(self, frame, mat, obj, effort=0.0, blink=0.0, base=None, neck_obj=None):
        model = load()
        self.model, self.mat, self.obj = model, mat, obj
        points = model['rest'].copy()
        for name, weight in STRAIN.items():
            if effort > 0.0 and name in model['shapes']:
                points += model['shapes'][name] * (weight * effort)
        for name in BLINK:
            if blink > 0.0 and name in model['shapes']:
                points += model['shapes'][name] * blink
        points = np.concatenate([points, model['hair_points']])
        tris, kind = model['tris'], model['kind']
        normals = np.zeros_like(points)
        for value in (SKIN, WHITE, IRIS, LASH, HAIR):
            part = tris[kind == value]
            if not len(part):
                continue
            verts = np.unique(part)
            normals[verts] = vertex_normals(points, part)[verts]
        origin, ear, up, face = (np.asarray(v, np.float64) for v in frame)
        basis = np.stack([ear, up, face], 1)                       # head frame -> world
        self.points = (points * HEAD_SCALE) @ basis.T + origin
        if base is not None:
            # Down the neck the model leaves the head and goes with the trunk: `base` is the frame the head
            # would have on a straight neck.
            low_origin, low_ear, low_up, low_face = (np.asarray(v, np.float64) for v in base)
            share = model['bend']
            facing = 1.0 if np.linalg.det(basis) > 0 else -1.0          # the head frame may be a mirrored one
            lower = (points * HEAD_SCALE) @ np.stack([low_ear, low_up, low_face], 1).T + low_origin - low_up * NECK_SINK
            self.points = self.points * (1.0 - share[:, None]) + lower * share[:, None]
            for value in (SKIN, WHITE, IRIS, LASH, HAIR):
                part = tris[kind == value]
                if len(part):
                    verts = np.unique(part)
                    normals[verts] = vertex_normals(self.points, part)[verts] * facing
            self.normals = normals
        else:
            self.normals = normals @ basis.T
        self.basis = basis
        self.attrs = np.concatenate([np.concatenate([model['rest'], model['hair_rest']]), model['extra'][:, None], model['lid'][:, None], model['bend'][:, None]], 1)
        self.neck_obj, self.neck_mat = (obj, mat['face_skin']) if base is None or neck_obj is None else (neck_obj, mat['muscle'])
        self.centre = tuple(origin + up * 0.005)

    def spheres(self):
        return [(self.centre, 0.132), (tuple(np.asarray(self.centre) - self.basis[:, 1] * 0.15), 0.14)]

    def draw(self, buf, cam):
        basis = np.asarray(cam.basis, np.float64)
        p = self.points @ basis.T * cam.scale
        p[:, 0] += cam.origin[0]
        p[:, 1] += cam.origin[1]
        n = self.normals @ basis.T
        tris, kinds = self.model['tris'], self.model['kind']
        a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
        low, high = np.minimum(np.minimum(a, b), c), np.maximum(np.maximum(a, b), c)
        seen = (high[:, 0] >= 0) & (low[:, 0] < buf.w) & (high[:, 1] >= 0) & (low[:, 1] < buf.h)
        seen &= ((n[tris][:, :, 2] > -0.15).any(1)) | (kinds == LASH)
        edge = np.maximum(np.maximum(np.abs(a - b)[:, :2].max(1), np.abs(b - c)[:, :2].max(1)), np.abs(c - a)[:, :2].max(1))
        level = np.clip(np.ceil(edge / 0.7), 1, 96).astype(np.int32)
        depth = buf.depth.reshape(-1)
        for steps in np.unique(level[seen]):
            which = np.nonzero(seen & (level == steps))[0]
            i, j = np.meshgrid(np.arange(steps), np.arange(steps), indexing='ij')
            ups = (i + j) <= steps - 1
            downs = (i + j) <= steps - 2
            u = np.concatenate([(i[ups] + 1 / 3), (i[downs] + 2 / 3)]) / steps
            v = np.concatenate([(j[ups] + 1 / 3), (j[downs] + 2 / 3)]) / steps
            w = np.stack([1.0 - u - v, u, v], 1)                                  # samples x 3
            for start in range(0, len(which), max(1, 400000 // len(w))):
                chunk = which[start:start + max(1, 400000 // len(w))]
                t = tris[chunk]
                mix = lambda values: np.einsum('sk,tkd->tsd', w, values[t]).reshape(-1, values.shape[1])
                pos, nor = mix(p), mix(n)
                kind = np.repeat(kinds[chunk], len(w))
                nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
                back = nor[:, 2] < 0.0
                nor[back & (kind == LASH)] *= -1.0
                ix, iy = np.floor(pos[:, 0]).astype(np.int64), np.floor(pos[:, 1]).astype(np.int64)
                ok = (ix >= 0) & (ix < buf.w) & (iy >= 0) & (iy < buf.h) & (nor[:, 2] > 0.02)
                # Depth at the centre of the pixel, not at the sample: follow the slope of the surface.
                nz = np.maximum(nor[:, 2], 0.3)
                z = pos[:, 2] - nor[:, 0] / nz * (ix + 0.5 - pos[:, 0]) - nor[:, 1] / nz * (iy + 0.5 - pos[:, 1])
                flat = iy * buf.w + ix
                ok[ok] &= z[ok] > depth[flat[ok]]
                if not ok.any():
                    continue
                if not buf.plain:
                    attrs = mix(self.attrs)[ok]
                    mat, tone, keep = paint(kind[ok], attrs, self.mat, self.model['mouth'])
                    hairy = kind[ok] == HAIR
                    if hairy.any():
                        # Each strand is a small ridge: tilt the surface across the way the hair is combed.
                        spot = attrs[hairy, :3] - np.array(SKULL)
                        across = np.cross(np.array([0.0, 0.8, -0.6]), spot)
                        across /= np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-9)
                        phase = np.arctan2(spot[:, 0], -0.6 * spot[:, 1] - 0.8 * spot[:, 2]) * 150.0 + attrs[hairy, 1] * 400.0
                        lean = (across @ self.basis.T @ basis.T) * (0.3 * np.sin(phase))[:, None]
                        rows = np.nonzero(ok)[0][hairy]
                        nor[rows] += lean
                        nor[rows] /= np.maximum(np.linalg.norm(nor[rows], axis=1, keepdims=True), 1e-9)
                        nor[rows, 2] = np.maximum(nor[rows, 2], 0.05)
                    # down the neck the skin is the skin of the body: it is smoothed together with the shoulders
                    low = ((kind[ok] == SKIN) & (attrs[:, 5] > 0.3))[keep]
                    ok[np.nonzero(ok)[0][~keep]] = False
                    mat, tone = mat[keep], tone[keep]
                    part = np.where(low, self.neck_obj, self.obj)
                    mat = np.where(low, self.neck_mat, mat).astype(mat.dtype)
                elif (kind[ok] == HAIR).any():
                    rest = mix(self.attrs)[ok]
                    drop = (kind[ok] == HAIR) & (hair_grow(rest[:, 0], rest[:, 1], rest[:, 2]) < 0.3)
                    ok[np.nonzero(ok)[0][drop]] = False
                order = np.argsort(z[ok], kind='stable')                         # the nearest sample is written last
                where = flat[ok][order]
                depth[where] = z[ok][order]
                if not buf.plain:
                    buf.normal.reshape(-1, 3)[where] = nor[ok][order]
                    buf.mat.reshape(-1)[where] = mat[order]
                    buf.obj.reshape(-1)[where] = part[order]
                    buf.tone.reshape(-1)[where] = tone[order]
                    buf.pale.reshape(-1)[where] = 0.0
