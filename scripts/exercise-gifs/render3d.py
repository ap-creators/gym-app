"""Detailed renderer: a depth-buffered, lit, anatomical figure.

Every pixel keeps the nearest surface, so a bar can never show through a body.
The body is built from muscle volumes (spheres swept along curves, ellipsoids),
lit by one key light with cast shadows, a fill light and crease shading.
"""
import math
import numpy as np
from PIL import Image, ImageFilter

import body_mesh
import human_mesh
import head_mesh

from rig import add, sub, mul, dot, norm, lerp3, length, perpendicular, solve, TRUNK, ANKLE_HEIGHT, BALL

WIDTH, HEIGHT = 720, 540
SS = 2
MAX_SCALE = 278.0
STEP = 0.0045             # largest distance between the spheres of a swept shape, metres

THEMES = {
    'dark': {
        'stage': (27, 28, 25), 'floor': (38, 39, 35), 'shadow': (17, 18, 15), 'grid': (31, 32, 28), 'outline': (8, 9, 7),
        'skin': (224, 224, 219), 'tendon': (240, 237, 229), 'shoe': (70, 73, 78), 'sole': (232, 232, 226), 'lace': (214, 214, 208),
        'frame': (132, 134, 137), 'pad': (36, 37, 39), 'stack': (66, 68, 70), 'stack_line': (30, 31, 32),
        'face': (40, 40, 38), 'eye': (246, 246, 242), 'lip': (200, 172, 164),
        'hair': (44, 38, 35), 'fade': (150, 136, 126), 'beard': (104, 72, 50), 'mouth': (96, 62, 58),
        'muscle': (240, 240, 238), 'face_skin': (240, 239, 236), 'shorts': (64, 70, 84), 'trunks': (24, 25, 27), 'veil': (146, 146, 144), 'shoe_trim': (112, 116, 124),
        'steel': (186, 188, 188), 'knurl': (140, 142, 142), 'plate': (52, 53, 51), 'plate_face': (76, 77, 74), 'plate_text': (196, 196, 190),
        'm1': (222, 56, 34), 'm2': (238, 142, 112), 'iris': (84, 118, 138), 'bone': (246, 246, 244),
        'prop': (96, 98, 101), 'band': (96, 142, 196),
    },
    'light': {
        'stage': (255, 255, 255), 'rim': (138, 140, 144), 'floor': (243, 243, 240), 'shadow': (203, 203, 198), 'grid': (232, 232, 228), 'outline': (40, 41, 38),
        'skin': (226, 226, 221), 'tendon': (242, 239, 231), 'shoe': (72, 75, 80), 'sole': (240, 240, 234), 'lace': (222, 222, 216),
        'frame': (150, 152, 155), 'pad': (40, 41, 43), 'stack': (72, 74, 76), 'stack_line': (34, 35, 36),
        'face': (40, 40, 38), 'eye': (250, 250, 246), 'lip': (204, 176, 168),
        'hair': (44, 38, 35), 'fade': (154, 140, 130), 'beard': (100, 68, 46), 'mouth': (96, 62, 58),
        'muscle': (240, 240, 238), 'face_skin': (240, 239, 236), 'shorts': (50, 56, 70), 'trunks': (24, 25, 27), 'veil': (146, 146, 144), 'shoe_trim': (116, 120, 128),
        'steel': (176, 178, 178), 'knurl': (132, 134, 134), 'plate': (54, 55, 53), 'plate_face': (80, 81, 78), 'plate_text': (200, 200, 194),
        'm1': (222, 56, 34), 'm2': (238, 142, 112), 'iris': (84, 118, 138), 'bone': (246, 246, 244),
        'prop': (112, 114, 118), 'band': (70, 120, 180),
    },
}
MATERIALS = ['none', 'skin', 'shoe', 'sole', 'lace', 'face', 'eye', 'lip', 'steel', 'knurl', 'plate', 'plate_face', 'plate_text', 'm1', 'm2', 'frame', 'pad', 'stack', 'stack_line', 'hair', 'fade', 'beard', 'mouth', 'muscle', 'face_skin', 'shorts', 'shoe_trim', 'iris', 'bone', 'trunks', 'veil', 'prop', 'band']
MAT = {name: index for index, name in enumerate(MATERIALS)}
# material -> (highlight strength, highlight sharpness)
GLOSS = {'skin': (0.3, 20.0), 'muscle': (0.32, 20.0), 'face_skin': (0.3, 20.0), 'm1': (0.34, 20.0), 'm2': (0.32, 20.0), 'steel': (0.8, 34.0), 'knurl': (0.25, 10.0),
         'hair': (0.12, 10.0), 'beard': (0.1, 8.0), 'frame': (0.1, 7.0), 'pad': (0.2, 12.0), 'stack': (0.16, 9.0), 'plate': (0.2, 9.0), 'plate_face': (0.16, 9.0), 'shoe': (0.16, 10.0), 'shoe_trim': (0.2, 12.0), 'sole': (0.14, 10.0), 'eye': (0.5, 40.0), 'iris': (0.5, 40.0), 'bone': (0.3, 20.0), 'trunks': (0.12, 12.0), 'lip': (0.12, 14.0), 'prop': (0.1, 7.0), 'band': (0.25, 14.0)}
MUSCLE_TAGS = {
    'Передняя поверхность бедра (ППБ)': 'quads', 'Задняя поверхность бедра (ЗПБ)': 'hamstrings',
    'Ягодицы': 'glutes', 'Приводящие': 'adductors', 'Икроножные': 'calves',
}
# Body parts are separate objects so that each can be smoothed into one skin on its own;
# the outline treats them all as one body. Equipment objects start after them.
BODY = TORSO = 1
HEAD = 2
MESH_BODY = 13                     # the anatomy mesh: one body with the rest, never smoothed
HUMAN = 14                         # the one-piece body
BODY_MAX, FIRST_OBJECT = 14, 16
SMOOTH_PARTS = tuple(range(1, 11)) + (13,)        # torso, head, upper arms, forearms, thighs, shins (not the shoes)
# (share of the trunk height, half width, half depth, forward offset) of the ribcage and belly
TRUNK_PROFILE = [(-0.02, 0.13, 0.09, 0.0), (0.03, 0.16, 0.1, 0.0), (0.2, 0.145, 0.094, 0.0), (0.4, 0.13, 0.088, 0.0),
                 (0.64, 0.165, 0.1, 0.006), (0.82, 0.168, 0.096, 0.004), (0.94, 0.14, 0.085, 0.0), (1.0, 0.075, 0.068, 0.0)]
LIGHT = norm((-0.5, -0.74, 0.46))       # camera space: x right, y down, z to the viewer
FILL = norm((0.78, -0.08, 0.3))
AMBIENT, KEY, FILL_POWER = 0.54, 0.62, 0.12


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


class Camera:
    def __init__(self, yaw=38.0, pitch=11.0):
        yaw, pitch = math.radians(yaw), math.radians(pitch)
        self.right = (math.cos(yaw), 0.0, -math.sin(yaw))
        self.up = (-math.sin(yaw) * math.sin(pitch), math.cos(pitch), -math.cos(yaw) * math.sin(pitch))
        self.toward = (math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))
        self.basis = np.array([self.right, mul(self.up, -1.0), self.toward], np.float64)
        self.scale, self.origin = 1.0, (0.0, 0.0)

    def cam(self, p):
        """World point -> (pixel x, pixel y, depth toward the viewer in pixels)."""
        v = self.basis @ np.asarray(p, np.float64) * self.scale
        return (v[0] + self.origin[0], v[1] + self.origin[1], v[2])

    def point(self, p):
        return self.cam(p)[:2]

    def vec(self, v):
        """World direction -> camera-space direction of the same length."""
        return self.basis @ np.asarray(v, np.float64)

    def fit(self, scenes):
        self.scale, self.origin = 1.0, (0.0, 0.0)
        boxes = [scene.bounds() for scene in scenes]
        left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
        right, bottom = max(b[2] for b in boxes), max(b[3] for b in boxes)
        scale = min(MAX_SCALE, (WIDTH - 40) / (right - left), (HEIGHT - 40) / (bottom - top))
        self.scale = scale * SS
        self.origin = ((WIDTH / 2 - scale * (left + right) / 2) * SS, (HEIGHT - 18 - scale * bottom) * SS)


class LightView:
    """The scene as the key light sees it, for cast shadows."""
    def __init__(self, direction, spheres, scale):
        toward = norm(direction)
        right = norm(cross((0.0, 1.0, 0.0), toward))
        up = cross(toward, right)
        self.basis = np.array([right, mul(up, -1.0), toward], np.float64)
        self.scale = scale
        centres = np.array([centre for centre, _ in spheres]) @ self.basis.T * scale
        reach = np.array([radius for _, radius in spheres]) * scale + 4.0
        low = (centres[:, :2] - reach[:, None]).min(0)
        high = (centres[:, :2] + reach[:, None]).max(0)
        self.origin = (-low[0], -low[1])
        self.size = (int(high[0] - low[0]) + 2, int(high[1] - low[1]) + 2)

    def cam(self, p):
        v = self.basis @ np.asarray(p, np.float64) * self.scale
        return (v[0] + self.origin[0], v[1] + self.origin[1], v[2])

    def vec(self, v):
        return self.basis @ np.asarray(v, np.float64)


# --- depth buffer ------------------------------------------------------------
class Buffers:
    def __init__(self, w, h, plain=False):
        self.w, self.h, self.plain = w, h, plain
        self.depth = np.full((h, w), -1e9, np.float32)
        if not plain:
            self.normal = np.zeros((h, w, 3), np.float32)
            self.mat = np.zeros((h, w), np.uint8)
            self.obj = np.zeros((h, w), np.uint8)
            self.tone = np.ones((h, w), np.float32)
            self.pale = np.zeros((h, w), np.float32)
        self.xs = np.arange(w, dtype=np.float32) + 0.5
        self.ys = np.arange(h, dtype=np.float32) + 0.5

    def window(self, cx, cy, rx, ry):
        x0, x1 = max(0, int(math.floor(cx - rx))), min(self.w, int(math.ceil(cx + rx)) + 1)
        y0, y1 = max(0, int(math.floor(cy - ry))), min(self.h, int(math.ceil(cy + ry)) + 1)
        return (x0, x1, y0, y1) if x1 > x0 and y1 > y0 else None

    def store(self, win, mask, z, normal, mat, obj, tone=1.0, pale=0.0):
        x0, x1, y0, y1 = win
        self.depth[y0:y1, x0:x1][mask] = z
        if not self.plain:
            self.normal[y0:y1, x0:x1][mask] = normal
            self.mat[y0:y1, x0:x1][mask] = mat
            self.obj[y0:y1, x0:x1][mask] = obj
            self.tone[y0:y1, x0:x1][mask] = tone
            self.pale[y0:y1, x0:x1][mask] = pale

    def sphere(self, c, r, mat, obj, paint=None, index=0, tex=None):
        win = self.window(c[0], c[1], r, r)
        if not win:
            return
        x0, x1, y0, y1 = win
        dx, dy = self.xs[x0:x1] - c[0], self.ys[y0:y1] - c[1]
        h = r * r - (dx * dx)[None, :] - (dy * dy)[:, None]
        mask = h > 0
        z = c[2] + np.sqrt(np.where(mask, h, 0.0))
        mask &= z > self.depth[y0:y1, x0:x1]
        if not mask.any():
            return
        zz = z[mask]
        if self.plain:
            return self.store(win, mask, zz, None, None, None)
        px = np.broadcast_to(dx[None, :], h.shape)[mask]
        py = np.broadcast_to(dy[:, None], h.shape)[mask]
        normal = np.stack([px / r, py / r, (zz - c[2]) / r], -1)
        if paint:
            mat = paint(index, px + c[0], py + c[1], zz, normal)
        tone, pale = tex(index, px + c[0], py + c[1], zz, normal) if tex else (1.0, 0.0)
        self.store(win, mask, zz, normal, mat, obj, tone, pale)

    def ellipsoid(self, c, axes, mat, obj, paint=None, index=0, tex=None, above=None):
        """axes: 3x3, rows are the half-axis vectors in camera space. `above`: only the half on that side of the centre is drawn."""
        ext = np.sqrt((axes ** 2).sum(0))
        win = self.window(c[0], c[1], ext[0], ext[1])
        if not win:
            return
        x0, x1, y0, y1 = win
        m = axes / (axes ** 2).sum(1, keepdims=True)
        dx = np.broadcast_to((self.xs[x0:x1] - c[0])[None, :], (y1 - y0, x1 - x0))
        dy = np.broadcast_to((self.ys[y0:y1] - c[1])[:, None], (y1 - y0, x1 - x0))
        a = m[:, 0][:, None, None] * dx + m[:, 1][:, None, None] * dy
        b = m[:, 2]
        bb, ab, aa = b @ b, np.tensordot(b, a, 1), (a * a).sum(0)
        disc = ab * ab - bb * (aa - 1.0)
        mask = disc > 0
        w = (-ab + np.sqrt(np.where(mask, disc, 0.0))) / bb
        z = c[2] + w
        mask &= z > self.depth[y0:y1, x0:x1]
        if above is not None:
            mask &= above[0] * dx + above[1] * dy + above[2] * w >= 0.0
        if not mask.any():
            return
        zz = z[mask].astype(np.float32)
        if self.plain:
            return self.store(win, mask, zz, None, None, None)
        q = a[:, mask] + b[:, None] * w[mask]
        normal = (m.T @ q).T
        normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        if paint:
            mat = paint(index, dx[mask] + c[0], dy[mask] + c[1], zz, normal)
        tone, pale = tex(index, dx[mask] + c[0], dy[mask] + c[1], zz, normal) if tex else (1.0, 0.0)
        self.store(win, mask, zz, normal.astype(np.float32), mat, obj, tone, pale)

    def blob(self, centres, axes, blend, mat, obj):
        """Ellipsoids fused into one smooth surface. centres: n x 3; axes: n x 3 x 3 half-axis
        vectors (camera space); `blend`: how far neighbouring lumps flow together, pixels."""
        radii = np.linalg.norm(axes, axis=2)
        units = axes / radii[:, :, None]
        ext = np.sqrt((axes ** 2).sum(1)) + blend
        low, high = (centres - ext).min(0), (centres + ext).max(0)
        win = self.window((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (high[0] - low[0]) / 2, (high[1] - low[1]) / 2)
        if not win:
            return
        x0, x1, y0, y1 = win
        shape = (y1 - y0, x1 - x0)
        gx = np.broadcast_to(self.xs[x0:x1][None, :], shape).astype(np.float64)
        gy = np.broadcast_to(self.ys[y0:y1][:, None], shape).astype(np.float64)

        def field(px, py, pz):
            nearest, total = None, 0.0
            for c, unit, radius in zip(centres, units, radii):
                dx, dy, dz = px - c[0], py - c[1], pz - c[2]
                q = [(unit[k][0] * dx + unit[k][1] * dy + unit[k][2] * dz) / radius[k] for k in range(3)]
                k0 = np.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2])
                k1 = np.sqrt((q[0] / radius[0]) ** 2 + (q[1] / radius[1]) ** 2 + (q[2] / radius[2]) ** 2)
                d = k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
                nearest = d if nearest is None else np.minimum(nearest, d)
                total = total + np.exp(-np.minimum(d / blend, 600.0))
            return np.where(total > 1e-250, -blend * np.log(np.maximum(total, 1e-300)), nearest)

        z = np.full(shape, float(high[2]))
        for _ in range(44):
            d = field(gx, gy, z)
            z = z - np.maximum(d, 0.0) * 0.9
        mask = (d < 0.7) & (z > low[2]) & (z > self.depth[y0:y1, x0:x1])
        if not mask.any():
            return
        zz = z[mask]
        if self.plain:
            return self.store(win, mask, zz.astype(np.float32), None, None, None)
        px, py = gx[mask], gy[mask]
        here = field(px, py, zz)
        normal = np.stack([field(px + 1.0, py, zz) - here, field(px, py + 1.0, zz) - here, field(px, py, zz + 1.0) - here], -1)
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
        self.store(win, mask, zz.astype(np.float32), normal.astype(np.float32), mat, obj)

    def box(self, c, axes, mat, obj, round=0.0, paint=None):
        """A box with half-axis vectors `axes` (3x3 rows, camera space) whose edges are rounded
        by `round` pixels. paint(local) -> materials; local are hit points in box coordinates."""
        axes = np.asarray(axes, np.float64)
        half = np.linalg.norm(axes, axis=1)
        rot = axes / half[:, None]
        ext = np.abs(axes).sum(0)
        win = self.window(c[0], c[1], ext[0], ext[1])
        if not win:
            return
        x0, x1, y0, y1 = win
        shape = (y1 - y0, x1 - x0)
        dx = np.broadcast_to((self.xs[x0:x1] - c[0])[None, :], shape)
        dy = np.broadcast_to((self.ys[y0:y1] - c[1])[:, None], shape)
        ol = rot[:, 0][:, None, None] * dx + rot[:, 1][:, None, None] * dy
        dl = rot[:, 2]
        if round < 1.0:
            lo, hi = np.full(shape, -1e9), np.full(shape, 1e9)
            mask = np.ones(shape, bool)
            which = np.zeros(shape, np.int8)
            for k in range(3):
                if abs(dl[k]) < 1e-7:
                    mask &= np.abs(ol[k]) <= half[k]
                    continue
                ta, tb = (-half[k] - ol[k]) / dl[k], (half[k] - ol[k]) / dl[k]
                far = np.maximum(ta, tb)
                which = np.where(far < hi, k, which)
                hi, lo = np.minimum(hi, far), np.maximum(lo, np.minimum(ta, tb))
            mask &= hi >= lo
            w = hi
        else:
            core = np.maximum(half - round, 0.0)[:, None, None]
            reach = float(ext[2]) + 1.0
            w = np.full(shape, reach)
            for _ in range(44):
                q = np.abs(ol + dl[:, None, None] * w) - core
                d = np.sqrt((np.maximum(q, 0.0) ** 2).sum(0)) + np.minimum(q.max(0), 0.0) - round
                w = w - np.maximum(d, 0.0)
            mask = (d < 0.75) & (w > -reach)
        z = c[2] + w
        mask &= z > self.depth[y0:y1, x0:x1]
        if not mask.any():
            return
        zz = z[mask].astype(np.float32)
        if self.plain:
            return self.store(win, mask, zz, None, None, None)
        local = (ol[:, mask] + dl[:, None] * w[mask]).T
        if round < 1.0:
            face = which[mask]
            inner = np.zeros(local.shape)
            inner[np.arange(len(face)), face] = np.sign(dl)[face]
        else:
            q = np.abs(local) - np.maximum(half - round, 0.0)
            inner = np.sign(local) * np.maximum(q, 0.0)
            flat = np.linalg.norm(inner, axis=1) < 1e-6
            if flat.any():
                top = q[flat].argmax(1)
                inner[flat] = 0.0
                inner[np.nonzero(flat)[0], top] = np.sign(local[flat][np.arange(len(top)), top])
            inner /= np.linalg.norm(inner, axis=1, keepdims=True)
        normal = inner @ rot
        if paint:
            mat = paint(local)
        self.store(win, mask, zz, normal.astype(np.float32), mat, obj)

    def cylinder(self, a, b, r, mat, obj, paint=None, ref=(0.0, 1.0, 0.0)):
        """A solid cylinder from a to b (camera space). paint(radial, along, on_cap, angle) -> materials."""
        a, b = np.asarray(a, np.float64), np.asarray(b, np.float64)
        size = float(np.linalg.norm(b - a))
        d = (b - a) / size
        centre = (a + b) / 2
        win = self.window(centre[0], centre[1], abs(b[0] - a[0]) / 2 + r, abs(b[1] - a[1]) / 2 + r)
        if not win:
            return
        x0, x1, y0, y1 = win
        shape = (y1 - y0, x1 - x0)
        ox = np.broadcast_to((self.xs[x0:x1] - a[0])[None, :], shape).astype(np.float64)
        oy = np.broadcast_to((self.ys[y0:y1] - a[1])[:, None], shape).astype(np.float64)
        oz = -a[2]
        od = ox * d[0] + oy * d[1] + oz * d[2]
        best = np.full(shape, -1e9)
        cap = np.zeros(shape, bool)
        qa = 1.0 - d[2] * d[2]
        if qa > 1e-9:
            qb = oz - od * d[2]
            qc = ox * ox + oy * oy + oz * oz - od * od - r * r
            disc = qb * qb - qa * qc
            hit = disc > 0
            w = (-qb + np.sqrt(np.where(hit, disc, 0.0))) / qa
            t = od + w * d[2]
            hit &= (t >= 0) & (t <= size)
            best = np.where(hit, w, best)
        sign = 1.0 if d[2] > 0 else -1.0
        if abs(d[2]) > 1e-6:
            t0 = size if d[2] > 0 else 0.0
            w = (t0 - od) / d[2]
            rho2 = ox * ox + oy * oy + (oz + w) ** 2 - t0 * t0
            cap = (rho2 <= r * r) & (w > best)
            best = np.where(cap, w, best)
        mask = (best > -1e8) & (best > self.depth[y0:y1, x0:x1])
        if not mask.any():
            return
        zz = best[mask].astype(np.float32)
        if self.plain:
            return self.store(win, mask, zz, None, None, None)
        hit = np.stack([ox[mask], oy[mask], oz + best[mask]], -1)
        along = hit @ d
        spoke = hit - along[:, None] * d
        radial = np.linalg.norm(spoke, axis=1)
        on_cap = cap[mask]
        normal = np.where(on_cap[:, None], sign * d, spoke / np.maximum(radial, 1e-6)[:, None])
        if paint:
            u = np.asarray(ref, np.float64)
            v = np.cross(d, u)
            mat = paint(radial, along, on_cap, np.degrees(np.arctan2(spoke @ v, spoke @ u)))
        self.store(win, mask, zz, normal.astype(np.float32), mat, obj)


# --- shapes kept in world space until the camera is fitted ---------------------
def curve(pts, step):
    """Rows (x, y, z, ...) -> rows about `step` apart on a smooth curve through them."""
    padded = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = padded[i:i + 4]
        count = max(2, int(np.linalg.norm(p2[:3] - p1[:3]) / step) + 1)
        for u in np.arange(count) / count:
            out.append(0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    out.append(pts[-1])
    return np.array(out)


def spline(controls):
    """[(point, radius)] -> spheres along a smooth curve through the control points."""
    pts = np.array([list(point) + [radius] for point, radius in controls], np.float64)
    step = float(np.clip(0.22 * pts[:, 3].min(), 0.0015, STEP))
    padded = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = padded[i:i + 4]
        count = max(2, int(np.linalg.norm(p2[:3] - p1[:3]) / step) + 1)
        for u in np.arange(count) / count:
            out.append(0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    out.append(pts[-1])
    out = np.array(out)
    return [tuple(row[:3]) for row in out], np.maximum(out[:, 3], 0.0015)


class Chain:
    """Spheres swept along a smooth curve: limbs, muscles, fingers.

    `fibres` is the number of fibre bundles round a muscle: it gets fine stripes along
    its length and pale tendons at both ends."""
    def __init__(self, controls, mat='skin', obj=BODY, paint=None, fibres=0, ends=(0.07, 0.14)):
        """`ends`: the share of the length that is tendon at the start and at the end."""
        self.centres, self.radii = spline(controls)
        self.mat, self.obj, self.paint, self.fibres, self.ends = MAT[mat], obj, paint, fibres, ends

    def spheres(self):
        return list(zip(self.centres, self.radii))

    def texture(self, cam):
        axis = norm(sub(self.centres[-1], self.centres[0]))
        across = perpendicular((0.31, 0.9, 0.23) if abs(axis[1]) < 0.9 else (1.0, 0.0, 0.0), axis)
        uc, vc = cam.vec(across), cam.vec(cross(axis, across))
        last, seed = max(1, len(self.centres) - 1), len(self.centres) * 0.7
        def tex(index, x, y, z, normal):
            angle = np.arctan2(normal @ vc, normal @ uc)
            along = index / last
            stripe = 0.5 + 0.5 * np.cos(angle * self.fibres + 1.2 * np.sin(angle * 3.1 + seed) + 2.0 * along)
            pale = 0.0 if self.ends is None else min(1.0, max(0.0, 1.0 - along / self.ends[0]) + max(0.0, 1.0 - (1.0 - along) / self.ends[1]))
            return 1.0 - 0.2 * stripe ** 4 * (1.0 - pale), 0.85 * pale
        return tex

    def draw(self, buf, cam):
        paint = self.paint(cam, self) if self.paint and not buf.plain else None
        tex = self.texture(cam) if self.fibres and not buf.plain else None
        for index, (centre, radius) in enumerate(zip(self.centres, self.radii)):
            buf.sphere(cam.cam(centre), radius * cam.scale, self.mat, self.obj, paint, index, tex)


class Solid:
    """Ellipsoids: [(centre, axis1, axis2, axis3)] with world half-axis vectors."""
    def __init__(self, parts, mat='skin', obj=BODY, paint=None, grain=None, texture=None):
        """`grain`: world direction across the muscle fibres; the surface gets stripes along them.
        `texture(cam, solid)` returns a function like `paint` that gives (tone, tendon share)."""
        self.parts, self.mat, self.obj, self.paint, self.grain, self.texture = parts, MAT[mat], obj, paint, grain, texture
        self.above = None                     # a world direction: only that half of every ellipsoid is drawn

    def spheres(self):
        return [(part[0], max(length(axis) for axis in part[1:])) for part in self.parts]

    def draw(self, buf, cam):
        paint = self.paint(cam, self) if self.paint and not buf.plain else None
        tex = None
        if self.grain and not buf.plain:
            gc = cam.vec(norm(self.grain)) / (cam.scale * 0.0105)
            tex = lambda index, x, y, z, normal: (1.0 - 0.075 * (0.5 + 0.5 * np.cos((x * gc[0] + y * gc[1] + z * gc[2]) * 2 * math.pi)) ** 2, 0.0)
        if self.texture and not buf.plain:
            tex = self.texture(cam, self)
        for index, part in enumerate(self.parts):
            axes = np.array([cam.vec(axis) for axis in part[1:]]) * cam.scale
            buf.ellipsoid(cam.cam(part[0]), axes, self.mat, self.obj, paint, index, tex, None if self.above is None else cam.vec(self.above))


class Blob:
    """Lumps (ellipsoids, as in Solid) fused into one smooth surface, like clay: a head, a face."""
    def __init__(self, parts, mat='skin', obj=BODY, blend=0.008):
        self.parts, self.mat, self.obj, self.blend = parts, MAT[mat], obj, blend

    def spheres(self):
        return [(part[0], max(length(axis) for axis in part[1:]) + self.blend) for part in self.parts]

    def draw(self, buf, cam):
        centres = np.array([cam.cam(part[0]) for part in self.parts], np.float64)
        axes = np.array([[cam.vec(axis) for axis in part[1:]] for part in self.parts]) * cam.scale
        buf.blob(centres, axes, self.blend * cam.scale, self.mat, self.obj)


class Ribbon:
    """A flat muscle: ellipsoids along a smooth curve from its origin to its insertion.

    controls: [(point, half width, half thickness)]; `face` is the way its outer surface looks.
    Fibres run along it and both ends turn into pale tendon."""
    def __init__(self, controls, face, mat='skin', obj=BODY, fibres=5, tendon=0.7):
        self.tendon = tendon
        pts = np.array([list(point) + [wide, thick] for point, wide, thick in controls], np.float64)
        rows = curve(pts, float(np.clip(0.25 * pts[:, 4].min(), 0.002, STEP)))
        self.mat, self.obj, self.fibres, self.parts = MAT[mat], obj, fibres, []
        for i, row in enumerate(rows):
            tangent = norm(tuple(rows[min(len(rows) - 1, i + 1)][:3] - rows[max(0, i - 1)][:3]))
            across = norm(cross(tangent, face))
            outward = cross(across, tangent)
            wide, thick = max(row[3], 0.004), max(row[4], 0.004)
            self.parts.append((tuple(row[:3]), mul(across, wide), mul(outward, thick), mul(tangent, max(thick, 0.012))))

    def spheres(self):
        return [(part[0], length(part[1])) for part in self.parts]

    def draw(self, buf, cam):
        tex = None
        if not buf.plain:
            centres = np.array([cam.cam(part[0]) for part in self.parts])
            widths = np.array([cam.vec(part[1]) * cam.scale for part in self.parts])
            widths /= (widths ** 2).sum(1, keepdims=True)
            last, bundles, tendon = max(1, len(self.parts) - 1), self.fibres, self.tendon
            def tex(index, x, y, z, normal):
                c, w = centres[index], widths[index]
                along = index / last
                q = (x - c[0]) * w[0] + (y - c[1]) * w[1] + (z - c[2]) * w[2]
                stripe = 0.5 + 0.5 * np.cos(q * math.pi * bundles + 1.2 * np.sin(q * 4.3 + last) + 2.0 * along)
                pale = min(1.0, max(0.0, 1.0 - along / 0.06) + max(0.0, 1.0 - (1.0 - along) / 0.08))
                return 1.0 - 0.2 * stripe ** 4 * (1.0 - pale), tendon * pale
        for index, part in enumerate(self.parts):
            axes = np.array([cam.vec(axis) for axis in part[1:]]) * cam.scale
            buf.ellipsoid(cam.cam(part[0]), axes, self.mat, self.obj, None, index, tex)


def soften_body(buf, scale):
    """Blend the muscle volumes of every body part into one skin: smooth the depth inside
    the part and light the surface by the smoothed shape. Colours and outlines stay sharp."""
    def blur(values, part):
        sigma = (0.0019 if part == HEAD else 0.0026 if part == MESH_BODY else 0.0044) * scale
        radius = max(1, int(3 * sigma))
        kernel = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2).astype(np.float32)
        kernel /= kernel.sum()
        for axis in (0, 1):
            padded = np.pad(values, [(radius, radius) if k == axis else (0, 0) for k in (0, 1)])
            size = values.shape[axis]
            values = sum(kernel[k] * (padded[k:k + size] if axis == 0 else padded[:, k:k + size]) for k in range(len(kernel)))
        return values

    for part in SMOOTH_PARTS:
        if part == HEAD and head_mesh.available():
            continue        # the mesh head is smooth as it is
        where = buf.obj == part
        if not where.any():
            continue
        rows, cols = np.nonzero(where.any(1))[0], np.nonzero(where.any(0))[0]
        y0, y1, x0, x1 = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
        mask = where[y0:y1, x0:x1]
        depth = buf.depth[y0:y1, x0:x1]
        base = float(depth[mask].mean())
        cover = blur(mask.astype(np.float32), part)
        smooth = blur(np.where(mask, depth - base, 0.0).astype(np.float32), part) / np.maximum(cover, 1e-4)
        slopes = []
        for axis in (0, 1):
            ahead, behind = np.roll(smooth, -1, axis), np.roll(smooth, 1, axis)
            has_ahead, has_behind = np.roll(mask, -1, axis), np.roll(mask, 1, axis)
            if axis == 0:
                has_ahead[-1], has_behind[0] = False, False
            else:
                has_ahead[:, -1], has_behind[:, 0] = False, False
            slopes.append(np.where(has_ahead & has_behind, (ahead - behind) / 2,
                                   np.where(has_ahead, ahead - smooth, np.where(has_behind, smooth - behind, 0.0))))
        shaped = np.stack([-slopes[1], -slopes[0], np.ones_like(smooth)], -1)
        shaped /= np.linalg.norm(shaped, axis=2, keepdims=True)
        trust = (np.clip((cover - 0.55) / 0.3, 0.0, 1.0) * 0.85)[..., None]     # keep the true rim of the part
        if part == MESH_BODY:                                                   # the creases are found on the smoothed surface too
            buf.depth_soft = buf.depth.copy()
            buf.depth_soft[y0:y1, x0:x1][mask] = (smooth + base)[mask]
        normal = buf.normal[y0:y1, x0:x1]
        mixed = normal * (1.0 - trust) + shaped * trust
        mixed /= np.maximum(np.linalg.norm(mixed, axis=2, keepdims=True), 1e-6)
        normal[mask] = mixed[mask]


class Block:
    """A box given by its centre and three half-axis vectors; `round` softens the edges."""
    def __init__(self, centre, axes, mat='frame', obj=2, round=0.0, paint=None):
        self.centre, self.axes, self.mat, self.obj, self.round, self.paint = centre, axes, MAT[mat], obj, round, paint

    def spheres(self):
        a, b, c = self.axes
        return [(add(self.centre, add(mul(a, i), add(mul(b, j), mul(c, k)))), 0.002) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]

    def draw(self, buf, cam):
        scale = cam.scale
        paint = (lambda local: self.paint(local / scale)) if self.paint and not buf.plain else None
        axes = np.array([cam.vec(axis) for axis in self.axes]) * scale
        buf.box(cam.cam(self.centre), axes, self.mat, self.obj, self.round * scale, paint)


class Tube:
    def __init__(self, a, b, radius, mat='steel', obj=2, paint=None):
        self.a, self.b, self.radius, self.mat, self.obj, self.paint = a, b, radius, MAT[mat], obj, paint

    def spheres(self):
        count = max(2, int(length(sub(self.b, self.a)) / max(0.03, self.radius * 0.6)))
        return [(lerp3(self.a, self.b, i / (count - 1)), self.radius) for i in range(count)]

    def draw(self, buf, cam):
        scale = cam.scale
        paint = None
        if self.paint and not buf.plain:
            paint = lambda radial, along, cap, angle: self.paint(radial / scale, along / scale, cap, angle)
        ref = cam.vec(perpendicular((0.0, 1.0, 0.0), norm(sub(self.b, self.a))))
        buf.cylinder(cam.cam(self.a), cam.cam(self.b), self.radius * scale, self.mat, self.obj, paint, ref)


class Limb:
    """A bone from a to b with a front and an outer direction; places muscles round it."""
    def __init__(self, a, b, front, sign):
        self.a, self.b = a, b
        axis = norm(sub(b, a))
        self.front = perpendicular(front, axis)
        outer = cross(axis, self.front)
        self.outer = outer if dot(outer, (0.0, 0.0, sign)) >= 0 else mul(outer, -1.0)

    def at(self, t, angle=0.0, away=0.0):
        """A point `t` of the way along the bone, `away` metres out at `angle` degrees
        round it (0 front, 90 outer side, 180 back, -90 inner side)."""
        turn = math.radians(angle)
        return add(lerp3(self.a, self.b, t), add(mul(self.front, away * math.cos(turn)), mul(self.outer, away * math.sin(turn))))

    def muscle(self, rows):
        return [(self.at(t, angle, away), radius) for t, angle, away, radius in rows]


class Scene:
    """One frame: the figure and the equipment, as solid shapes."""
    def __init__(self, camera, theme, muscles):
        self.camera, self.theme, self.muscles = camera, theme, muscles
        self.shapes, self.veils, self.next_obj = [], [], FIRST_OBJECT

    def tone(self, muscle):
        """Material of a muscle: red when it is a target, skin otherwise."""
        level = self.muscles.get(muscle)
        return 'm%d' % level if level else 'muscle'

    # --- figure -------------------------------------------------------------
    def figure(self, pose):
        if 'grip' not in pose:
            pose = dict(pose, grip={side: arm['grip'] for side, arm in pose['arms'].items() if arm.get('grip')})
        j = solve(pose)
        if human_mesh.available():
            self.shapes.append(human_mesh.Human(j, pose, self.tone, MAT, HUMAN))
            return j
        spine, front, lateral = j['spine'], j['front'], (0.0, 0.0, 1.0)
        pelvis, neck = j['pelvis'], j['neck']
        put = self.shapes.append
        first_shape, kept = len(self.shapes), []
        grips = pose.get('grip', {})
        knots = [row[0] for row in TRUNK_PROFILE]
        mix = lambda *terms: norm(tuple(sum(vector[k] * weight for vector, weight in terms) for k in range(3)))

        def trunk(u, forward=0.0, side=0.0):
            return add(add(pelvis, mul(spine, u * TRUNK)), add(mul(front, forward), mul(lateral, side)))

        def skin(u, side, lift=0.0, back=False):
            """A point `lift` metres above the surface of the ribcage or belly, on its front or back."""
            a, b, off = (float(np.interp(u, knots, [row[k] for row in TRUNK_PROFILE])) for k in (1, 2, 3))
            deep = b * math.sqrt(max(0.0, 1.0 - (side / a) ** 2))
            return trunk(u, off - deep - lift if back else off + deep + lift, side)

        def ribbon(controls, face, group=None, part=TORSO, fibres=5, tendon=0.7):
            put(Ribbon(controls, face, self.tone(group), part, fibres, tendon))

        for number, name in enumerate(('r', 'l')):
            limb = j[name]
            sign = s = limb['sign']
            arm_part, fore_part, thigh_part, shin_part, shoe_part = 3 + number, 5 + number, 7 + number, 9 + number, 11 + number
            hip, knee, ankle, toe, sole = limb['hip'], limb['knee'], limb['ankle'], limb['toe'], limb['sole']

            # Thigh: bone core, the three visible heads of the quadriceps, hamstrings, adductors.
            thigh = Limb(hip, knee, limb['thigh_front'], sign)
            put(Chain([(thigh.at(0.0), 0.088), (thigh.at(0.25), 0.082), (thigh.at(0.5), 0.071), (thigh.at(0.8), 0.056), (thigh.at(1.0), 0.05)], obj=thigh_part))
            for group, rows in (
                ('adductors', [(0.0, -98, 0.04, 0.05), (0.25, -104, 0.044, 0.05), (0.5, -110, 0.032, 0.04), (0.76, -112, 0.024, 0.022)]),
                ('adductors', [(0.02, -128, 0.045, 0.036), (0.4, -128, 0.045, 0.034), (0.8, -120, 0.034, 0.02), (1.0, -112, 0.03, 0.013)]),
                ('hamstrings', [(0.06, 152, 0.046, 0.04), (0.38, 150, 0.05, 0.05), (0.7, 146, 0.04, 0.04), (0.98, 126, 0.038, 0.016)]),
                ('hamstrings', [(0.06, -160, 0.046, 0.04), (0.4, -156, 0.048, 0.048), (0.7, -150, 0.039, 0.038), (0.98, -134, 0.036, 0.016)]),
                ('quads', [(0.02, 8, 0.05, 0.03), (0.28, 4, 0.06, 0.054), (0.6, 0, 0.052, 0.045), (0.86, 0, 0.038, 0.022), (0.97, 0, 0.034, 0.014)]),
                ('quads', [(0.1, 74, 0.052, 0.038), (0.4, 68, 0.057, 0.057), (0.72, 58, 0.046, 0.047), (0.9, 44, 0.036, 0.024), (0.97, 30, 0.034, 0.014)]),
                ('quads', [(0.36, -36, 0.04, 0.026), (0.62, -46, 0.044, 0.044), (0.83, -46, 0.043, 0.046), (0.96, -30, 0.036, 0.02)]),
            ):
                put(Chain(thigh.muscle(rows), self.tone(group), thigh_part, fibres=18, ends=(0.06, 0.16)))

            # Buttock: fibres run from the sacrum and the rim of the pelvis down to the thigh bone.
            put(Ribbon([(thigh.at(0.03, 96, 0.09), 0.02, 0.008), (thigh.at(0.45, 100, 0.106), 0.015, 0.007), (thigh.at(0.85, 96, 0.076), 0.013, 0.007),
                        (thigh.at(1.02, 90, 0.052), 0.012, 0.007)], thigh.outer, 'skin', thigh_part, 0, 0.0))
            # The bulk of the buttock sits on the pelvis and covers its lower back corner.
            put(Solid([(add(hip, add(mul(front, -0.05), add(mul(spine, -0.012), mul(lateral, s * 0.004)))),
                        mul(lateral, 0.097), mul(front, 0.086), mul(spine, 0.1))], self.tone('glutes'), thigh_part,
                      grain=add(mul(spine, 0.8), mul(lateral, -s * 0.6))))
            # The belly of the muscle keeps its distance from the hip joint, so it wraps the joint however far the hip bends.
            for origin, insertion in ((skin(0.22, s * 0.12, back=True), thigh.at(0.2, 112, 0.066)),
                                      (skin(0.14, s * 0.07, back=True), thigh.at(0.28, 138, 0.064)),
                                      (skin(0.05, s * 0.03, back=True), thigh.at(0.34, 162, 0.06))):
                away = norm(sub(lerp3(origin, insertion, 0.5), hip))
                ribbon([(origin, 0.045, 0.02), (add(hip, mul(away, 0.088)), 0.07, 0.042), (insertion, 0.04, 0.022)], away, 'glutes', thigh_part, 6, 0.0)
            ribbon([(trunk(0.23, -0.02, s * 0.152), 0.042, 0.016), (thigh.at(0.04, 96, 0.084), 0.03, 0.016)], mix((lateral, s), (front, -0.2)), 'glutes', thigh_part, 4, 0.0)

            # Knee and shin.
            shin = Limb(knee, ankle, mul(limb['shin_back'], -1.0), sign)
            kneecap = norm(add(thigh.front, shin.front))
            put(Solid([(add(knee, mul(kneecap, 0.03)), mul(kneecap, 0.028), mul(shin.outer, 0.034), mul(cross(kneecap, shin.outer), 0.04))], obj=shin_part))
            put(Chain([(add(knee, mul(kneecap, 0.036)), 0.016), (shin.at(0.14, 4, 0.04), 0.013)], obj=shin_part))            # kneecap tendon
            put(Chain([(shin.at(0.0), 0.05), (shin.at(0.2), 0.05), (shin.at(0.5), 0.04), (shin.at(1.0), 0.033)], obj=shin_part))
            for group, rows in (
                ('shin', [(0.05, 34, 0.026, 0.026), (0.3, 30, 0.03, 0.03), (0.6, 20, 0.02, 0.02), (0.84, 10, 0.016, 0.013)]),
                ('shin', [(0.08, 96, 0.026, 0.024), (0.4, 96, 0.024, 0.024), (0.78, 100, 0.016, 0.013)]),
                ('calves', [(0.3, 180, 0.022, 0.034), (0.55, 180, 0.018, 0.03), (0.78, 180, 0.014, 0.018), (1.0, 180, 0.018, 0.013)]),
                ('calves', [(0.0, 150, 0.028, 0.028), (0.2, 150, 0.036, 0.045), (0.38, 156, 0.03, 0.034), (0.55, 168, 0.02, 0.016)]),
                ('calves', [(0.0, -150, 0.028, 0.03), (0.22, -148, 0.038, 0.05), (0.42, -156, 0.03, 0.036), (0.6, -168, 0.02, 0.016)]),
            ):
                put(Chain(shin.muscle(rows), self.tone(group), shin_part, fibres=12, ends=(0.05, 0.26)))

            # Trainer: dark outsole, light midsole, upper with a toe cap, heel counter, side stripes,
            # laces over a tongue, a padded collar and a sock.
            across = norm(cross(toe, sole))
            across = across if dot(across, (0.0, 0.0, sign)) >= 0 else mul(across, -1.0)       # toward the outside of the foot
            # A foot on its toes bends at the ball: the forefoot stays flat on what it stands on while the heel rises.
            ground = pose['legs'][name].get('ground')
            ground = norm(ground) if ground and dot(toe, norm(ground)) < -0.03 else None
            flat = perpendicular(toe, ground) if ground else toe
            ball = add(ankle, add(mul(toe, BALL), mul(sole, -ANKLE_HEIGHT)))                   # on the outsole, under the ball of the foot
            def bend(along, toe=toe, sole=sole, ground=ground, flat=flat):
                """Directions along the foot and out of its sole, at a place along it."""
                if not ground:
                    return toe, sole
                t = max(0.0, min(1.0, (along - (BALL - 0.035)) / 0.07))
                t = t * t * (3.0 - 2.0 * t)
                return norm(lerp3(toe, flat, t)), norm(lerp3(sole, ground, t))
            def foot(along, up, side=0.0, ankle=ankle, toe=toe, sole=sole, across=across, ground=ground, flat=flat, ball=ball, bend=bend):
                if ground and along > BALL - 0.035:
                    base = add(ball, mul(toe, along - BALL)) if along < BALL else add(ball, mul(flat, along - BALL))
                    return add(base, add(mul(bend(along)[1], up), mul(across, side)))
                return add(ankle, add(mul(toe, along), add(mul(sole, up - ANKLE_HEIGHT), mul(across, side))))
            def shoe_paint(cam, shape, ankle=ankle, toe=toe, sole=sole, across=across, ground=ground, flat=flat, ball=ball):
                origin, tc, sc, wc = np.array(cam.cam(ankle)), cam.vec(toe), cam.vec(sole), cam.vec(across)
                if ground:
                    pivot, fc, gc = np.array(cam.cam(ball)), cam.vec(flat), cam.vec(ground)
                def paint(index, x, y, z, normal):
                    rel = (np.stack([x, y, z], -1) - origin) / cam.scale
                    along, side, high, top = rel @ tc, rel @ wc, rel @ sc + ANKLE_HEIGHT, normal @ sc
                    if ground:
                        ahead = (np.stack([x, y, z], -1) - pivot) / cam.scale
                        fore = ahead @ fc > 0.0
                        along, high, top = np.where(fore, BALL + ahead @ fc, along), np.where(fore, ahead @ gc, high), np.where(fore, normal @ gc, top)
                    out = np.full(x.shape, MAT['shoe'], np.uint8)
                    out[(along > 0.132) & (high < 0.056)] = MAT['shoe_trim']                                        # toe cap
                    out[(along < -0.05) & (high < 0.085)] = MAT['shoe_trim']                                        # heel counter
                    slant = along - 0.55 * high
                    out[(np.abs(side) > 0.018) & (high > 0.03) & (high < 0.072) & (slant > 0.004) & (slant < 0.017)] = MAT['lace']   # one side stripe
                    laces = (along > 0.01) & (along < 0.108) & (np.abs(side) < 0.02) & (top > 0.4)
                    out[laces] = MAT['shoe_trim']                                                                   # tongue under the laces
                    out[laces & ((along / 0.0165) % 1.0 < 0.4)] = MAT['lace']
                    out[(along > 0.016) & (along < 0.104) & (np.abs(np.abs(side) - 0.0225) < 0.003) & (top > 0.25)] = MAT['lace']
                    out[high < 0.026] = MAT['sole']                                                                 # midsole
                    out[(high < 0.026) & (np.abs(high - 0.016) < 0.0018)] = MAT['shoe_trim']                        # groove in the midsole
                    out[high < 0.007] = MAT['shoe']                                                                 # outsole
                    return out
                return paint
            widths = [0.033 + 0.011 * math.sin(math.pi * min(1.0, k / 34.0)) ** 0.7 - 0.006 * (k / 40.0) ** 3 for k in range(41)]
            put(Solid([(foot(-0.052 + 0.0056 * k, 0.0145), mul(across, width), mul(bend(-0.052 + 0.0056 * k)[0], 0.034), mul(bend(-0.052 + 0.0056 * k)[1], 0.0145))
                       for k, width in enumerate(widths)], 'sole', shoe_part, shoe_paint))
            put(Chain([(foot(-0.052, 0.052), 0.039), (foot(0.02, 0.056), 0.041), (foot(0.1, 0.05), 0.038), (foot(0.15, 0.04), 0.033),
                       (foot(0.182, 0.033), 0.026)], 'shoe', shoe_part, shoe_paint))
            up_shin = norm(sub(knee, ankle))
            put(Chain([(add(ankle, mul(up_shin, 0.02)), 0.041), (add(ankle, mul(up_shin, -0.012)), 0.043), (foot(0.045, 0.062), 0.038)], 'shoe', shoe_part, shoe_paint))
            put(Chain([(foot(0.056, 0.072), 0.014), (add(ankle, add(mul(up_shin, 0.022), mul(toe, 0.037))), 0.012)], 'shoe_trim', shoe_part))   # a low tongue
            # the ankle goes on into the trainer; only a narrow rim of the sock shows above its collar
            put(Chain([(add(ankle, mul(up_shin, 0.092)), 0.033), (add(ankle, mul(up_shin, 0.03)), 0.037)], 'muscle', shoe_part))
            put(Chain([(add(ankle, mul(up_shin, 0.046)), 0.0385), (add(ankle, mul(up_shin, 0.025)), 0.041)], 'sole', shoe_part))

            # Arm: biceps, the two visible heads of the triceps, forearm groups.
            shoulder, elbow, hand = limb['shoulder'], limb['elbow'], limb['hand']
            upper = Limb(shoulder, elbow, front, sign)
            put(Chain([(upper.at(0.0), 0.05), (upper.at(0.5), 0.043), (upper.at(1.0), 0.038)], obj=arm_part))
            for rows in ([(0.16, -6, 0.02, 0.026), (0.48, -6, 0.03, 0.046), (0.76, -2, 0.021, 0.033), (0.98, 0, 0.016, 0.014)],
                         [(0.4, 70, 0.022, 0.022), (0.7, 62, 0.022, 0.026), (0.96, 50, 0.02, 0.018)],
                         [(0.12, 150, 0.02, 0.03), (0.42, 150, 0.026, 0.04), (0.7, 162, 0.02, 0.028), (0.98, 178, 0.014, 0.014)],
                         [(0.14, -160, 0.02, 0.032), (0.46, -164, 0.026, 0.042), (0.74, -172, 0.02, 0.03), (0.98, 180, 0.014, 0.014)]):
                put(Chain(upper.muscle(rows), 'muscle', arm_part, fibres=12, ends=(0.08, 0.2)))
            # Deltoid: three heads from the collarbone and the shoulder blade to the middle of the upper arm.
            tip = upper.at(0.47, 84, 0.034)
            for origin, angle in ((add(shoulder, add(mul(spine, 0.03), add(mul(front, 0.034), mul(lateral, -s * 0.036)))), 22.0),
                                  (add(shoulder, mul(spine, 0.047)), 90.0),
                                  (add(shoulder, add(mul(spine, 0.028), add(mul(front, -0.04), mul(lateral, -s * 0.03)))), 156.0)):
                turn = math.radians(angle)
                ribbon([(origin, 0.027, 0.015), (upper.at(0.1, angle, 0.061), 0.038, 0.027), (tip, 0.015, 0.011)],
                       mix((upper.front, math.cos(turn)), (upper.outer, math.sin(turn))), part=arm_part, fibres=4)
            wrist = lerp3(elbow, hand, 0.84)
            fore = Limb(elbow, wrist, upper.front, sign)
            put(Chain([(fore.at(0.0), 0.036), (fore.at(0.3), 0.036), (fore.at(1.0), 0.027)], obj=fore_part))
            for rows in ([(-0.12, 50, 0.018, 0.026), (0.22, 62, 0.022, 0.033), (0.56, 76, 0.013, 0.021), (0.92, 80, 0.008, 0.012)],
                         [(-0.02, 130, 0.016, 0.026), (0.3, 130, 0.018, 0.028), (0.62, 124, 0.011, 0.018), (0.92, 120, 0.008, 0.011)],
                         [(-0.04, -92, 0.018, 0.03), (0.28, -100, 0.022, 0.034), (0.6, -100, 0.012, 0.021), (0.92, -100, 0.008, 0.012)],
                         [(0.0, -20, 0.016, 0.026), (0.3, -26, 0.018, 0.028), (0.62, -24, 0.011, 0.018), (0.92, -20, 0.008, 0.011)]):
                put(Chain(fore.muscle(rows), 'muscle', fore_part, fibres=9, ends=(0.05, 0.42)))
            mark = len(self.shapes)
            self.hand(wrist, hand, sign, grips.get(name), fore_part, pose['arms'][name])
            kept += self.shapes[mark:]

            # Chest: fibres fan out from the collarbone and the breastbone to the upper arm.
            armpit = upper.at(0.27, 34, 0.036)
            chest_face = mix((front, 1.0), (lateral, s * 0.3))
            ribbon([(skin(0.9, s * 0.05, 0.004), 0.027, 0.013), (skin(0.86, s * 0.12, 0.006), 0.034, 0.018), (armpit, 0.019, 0.011)], chest_face)
            ribbon([(skin(0.78, s * 0.022, 0.004), 0.034, 0.015), (skin(0.78, s * 0.1, 0.008), 0.043, 0.021), (armpit, 0.021, 0.011)], chest_face)
            ribbon([(skin(0.662, s * 0.036, 0.003), 0.03, 0.013), (skin(0.69, s * 0.105, 0.007), 0.04, 0.02), (armpit, 0.021, 0.011)], chest_face)
            # Abs, the saw-toothed muscle on the ribs and the oblique on the flank.
            for u, tall in ((0.53, 0.038), (0.437, 0.039), (0.342, 0.04), (0.232, 0.056)):
                put(Solid([(skin(u, s * 0.036, -0.004), mul(lateral, 0.032), mul(spine, tall), mul(front, 0.018))], 'muscle', grain=lateral))
            side_face = mix((front, 0.5), (lateral, s))
            for k in range(3):
                ribbon([(skin(0.66 - 0.055 * k, s * 0.152, 0.002), 0.013, 0.009), (skin(0.622 - 0.055 * k, s * 0.114, 0.004), 0.015, 0.011)], side_face, fibres=2)
            ribbon([(skin(0.56, s * 0.134, 0.002), 0.04, 0.012), (skin(0.38, s * 0.127, 0.004), 0.05, 0.016),
                    (skin(0.16, s * 0.124, 0.004), 0.045, 0.016), (skin(0.04, s * 0.09), 0.03, 0.01)], side_face, fibres=6)
            # Back: trapezius, the broad muscle to the armpit, the muscles on the shoulder blade and along the spine.
            back_face = mul(front, -1.0)
            ribbon([(trunk(1.1, -0.036, s * 0.024), 0.022, 0.02), (trunk(1.0, -0.036, s * 0.078), 0.036, 0.027),
                    (add(shoulder, add(mul(spine, 0.04), mul(front, -0.01))), 0.03, 0.013)], mix((spine, 0.8), (front, -0.6)))
            ribbon([(skin(0.9, s * 0.012, 0.004, True), 0.04, 0.014), (skin(0.88, s * 0.09, 0.005, True), 0.04, 0.014),
                    (add(shoulder, add(mul(front, -0.045), mul(spine, 0.02))), 0.025, 0.012)], back_face)
            ribbon([(skin(0.6, s * 0.01, 0.002, True), 0.02, 0.01), (skin(0.74, s * 0.045, 0.004, True), 0.035, 0.013), (skin(0.84, s * 0.1, 0.004, True), 0.025, 0.012)], back_face)
            under_arm = upper.at(0.2, -120, 0.036)
            lat_face = mix((front, -1.0), (lateral, s * 0.5))
            ribbon([(skin(0.2, s * 0.03, 0.002, True), 0.04, 0.012), (skin(0.45, s * 0.1, 0.004, True), 0.055, 0.016),
                    (trunk(0.68, -0.034, s * 0.186), 0.05, 0.028), (under_arm, 0.02, 0.012)], lat_face, fibres=6)
            ribbon([(skin(0.42, s * 0.015, 0.002, True), 0.035, 0.012), (skin(0.6, s * 0.09, 0.004, True), 0.05, 0.016),
                    (trunk(0.76, -0.04, s * 0.18), 0.04, 0.024), (under_arm, 0.02, 0.012)], lat_face, fibres=6)
            ribbon([(skin(0.76, s * 0.05, 0.004, True), 0.035, 0.012), (skin(0.8, s * 0.12, 0.005, True), 0.035, 0.014),
                    (add(shoulder, add(mul(front, -0.05), mul(spine, -0.02))), 0.022, 0.012)], back_face)
            put(Chain([(skin(0.04, s * 0.036, -0.004, True), 0.026), (skin(0.3, s * 0.04, -0.002, True), 0.032), (skin(0.58, s * 0.04, -0.004, True), 0.028)], 'muscle', fibres=9))
            put(Chain([(trunk(0.955, 0.07, s * 0.024), 0.012), (trunk(0.968, 0.052, s * 0.105), 0.011), (add(shoulder, add(mul(spine, 0.022), mul(front, 0.034))), 0.011)]))

        # Ribcage and belly.
        us = np.linspace(-0.02, 1.0, int(TRUNK * 1.02 / 0.007))
        smooth = lambda values: np.convolve(np.concatenate([np.full(6, values[0]), values, np.full(6, values[-1])]), np.ones(13) / 13, 'valid')
        widths, depths, offsets = (smooth(np.interp(us, knots, [row[k] for row in TRUNK_PROFILE])) for k in (1, 2, 3))
        put(Solid([(trunk(u, off), mul(lateral, a), mul(front, b), mul(spine, b)) for u, a, b, off in zip(us, widths, depths, offsets)], 'muscle'))

        # Head, turned a little to the viewer so that the whole face shows. The face is modelled,
        # not painted: brow ridges, eyes set back in their sockets under lids, a nose with wings,
        # lips, cheekbones and a jaw. `effort` (0..1) lowers the lids and the brows a little.
        head, axis, ahead = j['head'], j['head_axis'], j['head_front']
        effort = max(0.0, min(1.0, pose.get('effort', 0.0)))
        turn = math.radians(24.0) * (1.0 if self.camera.toward[2] >= 0 else -1.0)
        face = norm(add(mul(ahead, math.cos(turn)), mul(lateral, math.sin(turn))))
        ear = norm(add(mul(lateral, math.cos(turn)), mul(ahead, -math.sin(turn))))
        def skull(forward, up, side=0.0):
            return add(head, add(mul(face, forward), add(mul(axis, up), mul(ear, side))))
        def lump(forward, up, side, wide, deep, tall):
            return (skull(forward, up, side), mul(ear, wide), mul(face, deep), mul(axis, tall))
        clay = [lump(-0.008, 0.02, 0.0, 0.073, 0.093, 0.095),          # skull
                lump(0.022, -0.04, 0.0, 0.056, 0.06, 0.066),
                lump(0.036, -0.031, 0.0, 0.057, 0.042, 0.022),         # cheeks, as one plane           # face
                lump(0.044, -0.064, 0.0, 0.033, 0.04, 0.027),         # around the mouth
                lump(0.018, -0.079, 0.0, 0.05, 0.058, 0.034),          # jaw
                lump(0.064, -0.102, 0.0, 0.024, 0.02, 0.017),         # chin
                lump(0.082, 0.022, 0.0, 0.012, 0.009, 0.01),           # between the brows
                lump(0.087, 0.008, 0.0, 0.0065, 0.007, 0.012),         # bridge of the nose
                lump(0.097, -0.014, 0.0, 0.007, 0.0075, 0.012),
                lump(0.107, -0.033, 0.0, 0.0088, 0.0088, 0.0088)]      # tip of the nose
        lids = []
        for side in (1.0, -1.0):
            clay += [lump(0.078, 0.029, side * 0.031, 0.025, 0.01, 0.0075),                       # brow ridge
                     lump(0.02, -0.026, side * 0.06, 0.008, 0.036, 0.008),                      # cheekbone
                     lump(-0.006, -0.075, side * 0.047, 0.012, 0.026, 0.022),                     # corner of the jaw
                     lump(0.096, -0.04, side * 0.012, 0.0072, 0.0088, 0.006),                     # wing of the nose
                     lump(-0.014, -0.006, side * 0.08, 0.006, 0.015, 0.029),                      # ear
                     lump(-0.01, -0.03, side * 0.077, 0.005, 0.008, 0.009)]                       # ear lobe
            lids += [lump(0.0672, 0.0078 - 0.002 * effort, side * 0.031, 0.014, 0.0128, 0.0128),     # upper lid
                     lump(0.0672, -0.009 + 0.001 * effort, side * 0.031, 0.0134, 0.0122, 0.0122)]    # lower lid
        # With the ready head mesh on disk the hand-built face below is not drawn.
        mesh = head_mesh.available()
        face_put = (lambda shape: None) if mesh else put
        if mesh:
            straight = (add(neck, mul(spine, 0.178)), lateral, spine, front) if body_mesh.available() else None
            put(head_mesh.Head((head, ear, axis, face), MAT, HEAD, effort, pose.get('blink', 0.0), straight, MESH_BODY if straight else None))
        face_put(Blob(clay, 'face_skin', HEAD, 0.007))
        def lashes(cam, solid):
            ac = cam.vec(axis)
            def paint(index, x, y, z, normal):
                edge = (normal @ ac < -0.24) if index % 2 == 0 else (normal @ ac > 0.5)       # the rims of the lids next to the eye
                return np.where(edge, MAT['face'] if index % 2 == 0 else MAT['fade'], MAT['face_skin']).astype(np.uint8)
            return paint
        face_put(Solid(lids, 'face_skin', HEAD, lashes))
        def iris(cam, solid):
            fc = cam.vec(face)
            def paint(index, x, y, z, normal):
                looking = normal @ fc
                out = np.full(x.shape, MAT['eye'], np.uint8)
                out[looking > 0.84] = MAT['hair']
                out[looking > 0.965] = MAT['face']
                return out
            return paint
        face_put(Solid([lump(0.0685, -0.001, side * 0.031, 0.0116, 0.0116, 0.0116) for side in (1.0, -1.0)], 'eye', HEAD, iris))
        drop = 0.003 * effort
        face_put(Solid([lump(0.0875, -0.064, 0.0, 0.023, 0.011, 0.006), lump(0.0855, -0.0765 - drop, 0.0, 0.02, 0.0112, 0.0074)], 'lip', HEAD))
        face_put(Solid([lump(0.088, -0.07 - drop * 0.5, 0.0, 0.019, 0.009, 0.001 + drop * 0.6)], 'mouth', HEAD))
        for side in (1.0, -1.0):
            face_put(Chain([(skull(0.091, 0.031 - 0.003 * effort, side * 0.014), 0.003), (skull(0.089, 0.036 - 0.001 * effort, side * 0.033), 0.0036),
                       (skull(0.079, 0.031, side * 0.05), 0.0024)], 'hair', HEAD))                                                 # eyebrow
            put(Chain([(skull(-0.02, -0.06, side * 0.055), 0.015), (trunk(0.985, 0.05, side * 0.03), 0.014)], 'muscle', fibres=4))     # neck muscle
        # Hair: a close cut on the sides and the back, and locks on top combed from a side parting.
        def scalp(forward, side, lift):
            """A point `lift` metres above the skull."""
            rise = 0.098 * math.sqrt(max(0.03, 1.0 - ((forward + 0.008) / 0.096) ** 2 - (side / 0.076) ** 2))
            return skull(forward, 0.02 + rise + lift, side)
        face_put(Solid([lump(-0.016, 0.03, 0.0, 0.0795, 0.099, 0.097)], 'hair', HEAD))
        for row in range(11):
            for column in range(8):
                chance = math.sin(row * 12.9898 + column * 78.233) * 43758.5453
                chance -= math.floor(chance)                                   # 0..1, the same on every frame
                forward = 0.05 - 0.0145 * row + 0.006 * (chance - 0.5)
                side = -0.056 + 0.016 * column + 0.006 * ((chance * 7.0) % 1.0 - 0.5)
                reach, drift = 0.016 + 0.006 * chance, 0.005 + 0.009 * ((chance * 3.0) % 1.0)
                if ((forward + 0.008) / 0.096) ** 2 + (side / 0.076) ** 2 > 0.8 or ((forward + reach + 0.008) / 0.096) ** 2 + ((side + drift) / 0.076) ** 2 > 0.84:
                    continue        # off the crown: the close cut covers the sides and the back
                lift = 0.0105 if row == 0 else 0.0072
                face_put(Chain([(scalp(forward, side, 0.002), 0.0052), (scalp(forward + reach * 0.5, side + drift * 0.5, lift), 0.0064),
                           (scalp(forward + reach, side + drift, 0.003), 0.0036)], 'hair', HEAD, fibres=2, ends=None))
        if mesh:        # the neck of the figure swallows the cut edge of the mesh
            if body_mesh.available():
                # The neck: a column, the two muscles that run from behind the ears to the breastbone, and the slopes down to the shoulders.
                mark = len(self.shapes)
                kept += self.shapes[mark:]
                pass                         # the head model brings its own neck
            else:
                put(Chain([(trunk(0.96), 0.06), (skull(-0.021, -0.142), 0.064), (skull(-0.014, -0.1), 0.045)], 'muscle'))
            kept.append(self.shapes[-1])
        else:
            put(Chain([(trunk(0.96), 0.06), (skull(-0.01, -0.075), 0.054)], 'muscle'))
        if body_mesh.available():
            # Real anatomy replaces the hand-built muscles; the head, the hands and the shoes stay.
            keep = {id(shape) for shape in kept}
            self.shapes[first_shape:] = [shape for shape in self.shapes[first_shape:] if shape.obj in (HEAD, 11, 12) or id(shape) in keep]
            barefoot = False
            for number, name in enumerate(('r', 'l') if barefoot else ()):
                ankle, toe, sole = j[name]['ankle'], j[name]['toe'], j[name]['sole']
                out = norm(cross(toe, sole))
                out = out if dot(out, (0.0, 0.0, j[name]['sign'])) >= 0 else mul(out, -1.0)      # toward the little toe
                at = lambda along, up, side=0.0: add(ankle, add(mul(toe, along), add(mul(sole, up - ANKLE_HEIGHT), mul(out, side))))
                part = 11 + number
                put(Chain([(add(ankle, mul(sole, 0.03)), 0.036), (ankle, 0.038), (at(-0.03, 0.04), 0.034)], 'muscle', part))        # ankle
                put(Solid([(at(-0.045, 0.03), mul(toe, 0.036), mul(out, 0.031), mul(sole, 0.03))], 'muscle', part))                  # heel
                put(Solid([(at(0.045, 0.036), mul(toe, 0.085), mul(out, 0.04), mul(sole, 0.034)),                                   # instep
                           (at(0.125, 0.019, 0.004), mul(toe, 0.05), mul(out, 0.05), mul(sole, 0.019))], 'muscle', part))            # ball of the foot
                for k, (side, reach, size) in enumerate(((-0.032, 0.196, 0.0135), (-0.011, 0.194, 0.0105), (0.006, 0.188, 0.0098),
                                                         (0.022, 0.179, 0.0092), (0.037, 0.167, 0.0086))):
                    put(Chain([(at(reach - 0.034, 0.014, side), size), (at(reach, 0.011, side), size * 0.92)], 'muscle', part))      # toes
            put(body_mesh.Body(j, pose, self.tone, MAT, MESH_BODY))
            # The cloth of the trunks in the cleft between the buttocks: a band round the line through both hips. The buttocks
            # turn about that line when the hips bend, so the band is just under their surface in every pose.
            band = []
            for step in range(19):
                turn = -40.0 + 10.0 * step                                      # 0 is straight back, 90 straight down
                reach = 0.085 - 0.021 * step / 18.0
                angle = math.radians(turn)
                out = add(mul(front, -math.cos(angle)), mul(spine, -math.sin(angle)))
                along = add(mul(front, math.sin(angle)), mul(spine, -math.cos(angle)))
                band.append((add(pelvis, mul(out, reach)), mul(lateral, 0.055), mul(out, 0.02), mul(along, 0.04)))
            put(Solid(band, 'veil', MESH_BODY))
        return j

    def hand(self, wrist, hand, sign, grip, part=BODY, arm=None):
        """A hand. With `grip` = (rod axis, direction the back of the hand faces) the fingers
        wrap round a rod at `hand`. Otherwise it is an open hand with the palm at `hand`: relaxed, the palm
        turned to the body, or as the arm says: 'palm' is where the palm faces (then the hand lies flat,
        as on a floor), 'fingers' where the fingers point when that is not the line of the forearm."""
        put = self.shapes.append
        reach = norm(sub(hand, wrist))
        if not grip:
            arm = arm or {}
            along = norm(arm['fingers']) if arm.get('fingers') else reach
            face = perpendicular(arm['palm'] if arm.get('palm') else (0.0, 0.0, -sign), along)
            thumb = mul(cross(along, face), sign)
            curl = arm.get('curl', 0.2 if arm.get('palm') else 1.0)     # a hand on a surface is flat, a free one half-closed
            centre = add(hand, mul(along, 0.03)) if arm.get('fingers') else hand
            at = lambda ahead, side=0.0, out=0.0: add(centre, add(mul(along, ahead), add(mul(thumb, side), mul(face, out))))
            put(Chain([(wrist, 0.027), (at(-0.022, 0.0, -0.003), 0.024)], obj=part))
            put(Solid([(at(0.004, 0.0, -0.003), mul(along, 0.05), mul(thumb, 0.042), mul(face, 0.0145))], obj=part))            # palm
            put(Solid([(at(-0.012, 0.026, 0.006), mul(along, 0.03), mul(thumb, 0.019), mul(face, 0.014))], obj=part))            # ball of the thumb
            for side, size, span in ((0.0305, 0.0097, 0.074), (0.0105, 0.0102, 0.083), (-0.0095, 0.0098, 0.077), (-0.029, 0.0088, 0.06)):
                put(Chain([(at(0.044, side), size + 0.0012), (at(0.044 + span * 0.42, side * 0.98, 0.005 * curl), size),
                           (at(0.044 + span * 0.74, side * 0.96, 0.02 * curl), size * 0.96), (at(0.044 + span * 0.9, side * 0.95, 0.04 * curl), size * 0.9)], obj=part))
            put(Chain([(at(-0.014, 0.036, 0.004), 0.013), (at(0.016, 0.056, 0.006 + 0.008 * curl), 0.0115),
                       (at(0.044, 0.063, 0.008 + 0.016 * curl), 0.0098)], obj=part))                                              # thumb
            return
        rod = norm(grip[0])
        up = perpendicular(mul(reach, -1.0), rod)              # from the rod toward the wrist
        out = cross(rod, up)
        out = out if dot(out, grip[1]) >= 0 else mul(out, -1.0)
        def around(angle, radius, along=0.0):
            turn = math.radians(angle)
            return add(hand, add(mul(out, radius * math.cos(turn)), add(mul(up, radius * math.sin(turn)), mul(rod, along))))
        knuckle, base = around(35.0, 0.036), add(hand, mul(up, length(sub(wrist, hand))))
        span = norm(sub(knuckle, base))
        put(Solid([(lerp3(base, knuckle, 0.55), mul(rod, 0.043), mul(span, 0.034), mul(cross(rod, span), 0.016))], obj=part))
        put(Chain([(wrist, 0.028), (lerp3(base, knuckle, 0.3), 0.027)], obj=part))
        for k, shift in enumerate((-0.031, -0.0105, 0.0105, 0.031)):
            size = (0.0098, 0.0104, 0.0102, 0.009)[k]
            ring = 0.014 + size + 0.002
            put(Chain([(around(35.0, 0.037, shift), size + 0.0012), (around(0.0, ring + 0.004, shift), size + 0.001),
                       (around(-45.0, ring, shift), size), (around(-95.0, ring, shift), size), (around(-145.0, ring, shift), size * 0.96),
                       (around(-195.0, ring, shift), size * 0.9)], obj=part))
        inner = -sign * 0.052
        put(Chain([(around(95.0, 0.04, inner * 0.8), 0.014), (around(150.0, 0.032, inner), 0.012), (around(205.0, 0.027, inner), 0.011),
                   (around(255.0, 0.027, inner * 0.9), 0.0095)], obj=part))

    # --- equipment ----------------------------------------------------------
    def fresh(self):
        """A number for a new piece of equipment."""
        obj = self.next_obj
        self.next_obj = FIRST_OBJECT + (obj + 1 - FIRST_OBJECT) % 230
        return obj

    def tube(self, a, b, radius, mat='steel', paint=None, obj=None):
        if obj is None:
            obj = self.fresh()
        self.shapes.append(Tube(a, b, radius, mat, obj, paint))
        return obj

    def block(self, centre, axes, mat='frame', round=0.0, paint=None, obj=None):
        if obj is None:
            obj = self.fresh()
        self.shapes.append(Block(centre, axes, mat, obj, round, paint))
        return obj

    def beam(self, a, b, width=0.05, depth=None, up=(0.0, 1.0, 0.0), mat='frame', round=0.005, obj=None):
        """A box-section tube from a to b: `depth` along `up`, `width` across."""
        axis = norm(sub(b, a))
        up = up if abs(dot(up, axis)) < 0.95 else (0.0, 0.0, 1.0)
        tall = perpendicular(up, axis)
        return self.block(lerp3(a, b, 0.5), (mul(sub(b, a), 0.5), mul(tall, (depth or width) / 2), mul(cross(axis, tall), width / 2)), mat, round, obj=obj)

    def capsule(self, a, b, radius, mat='pad', obj=None):
        if obj is None:
            obj = self.fresh()
        self.shapes.append(Chain([(a, radius), (b, radius)], mat, obj))
        return obj

    def plate(self, centre, axis, radius, thick):
        """A weight plate: raised rim and hub, a recessed face and lettering round it."""
        def paint(radial, along, cap, angle):
            ratio = radial / radius
            out = np.full(radial.shape, MAT['plate'], np.uint8)
            out[cap & (ratio > 0.3) & (ratio < 0.86)] = MAT['plate_face']
            turn = angle % 90.0
            letters = cap & (np.abs(ratio - 0.72) < 0.045) & (turn > 14.0) & (turn < 76.0) & ((turn % 8.8) < 5.4)
            out[letters] = MAT['plate_text']
            out[cap & (np.abs(ratio - 0.47) < 0.012)] = MAT['plate']
            out[~cap & (np.abs(along / thick - 0.5) < 0.1)] = MAT['plate_face']
            return out
        half = mul(norm(axis), thick / 2)
        obj = self.tube(sub(centre, half), add(centre, half), radius, 'plate', paint)
        for sign in (1.0, -1.0):
            lip = mul(norm(axis), sign * (thick / 2 + 0.004))
            self.tube(add(centre, mul(lip, 0.5)), add(centre, lip), radius * 0.27, 'plate', obj=obj)
        return obj

    def barbell(self, centre, half=0.9, plate_at=0.6, radius=0.225, bias=0.0):
        z = lambda offset: add(centre, (0.0, 0.0, offset))
        def shaft(radial, along, cap, angle):
            away = np.abs(along - plate_at)
            rough = ((away > 0.1) & (away < plate_at - 0.07) & (np.abs(away - 0.3) > 0.006)) | (away < 0.055)
            return np.where(rough, MAT['knurl'], MAT['steel']).astype(np.uint8)
        self.tube(z(-plate_at), z(plate_at), 0.014, 'steel', shaft)
        for sign in (1.0, -1.0):
            self.tube(z(sign * (plate_at - 0.036)), z(sign * (plate_at - 0.006)), 0.037, 'steel')      # inner collar
            self.tube(z(sign * (plate_at - 0.006)), z(sign * half), 0.025, 'steel')                    # sleeve
            self.tube(z(sign * (half - 0.012)), z(sign * (half + 0.002)), 0.027, 'knurl')
            at = plate_at
            for size, thick in ((radius, 0.052), (radius, 0.044), (radius * 0.74, 0.036)):
                if radius:
                    self.plate(z(sign * (at + thick / 2)), (0.0, 0.0, 1.0), size, thick - 0.005)
                at += thick
            if radius:
                self.tube(z(sign * (at + 0.004)), z(sign * (at + 0.04)), 0.041, 'steel')                # lock
                self.tube(z(sign * (at + 0.012)), z(sign * (at + 0.03)), 0.045, 'knurl')

    # --- the equipment the exercises ask for (`bias` was the drawing order of the flat renderer) ---
    def ball(self, centre, radius, mat, obj):
        self.shapes.append(Solid([(centre, (radius, 0.0, 0.0), (0.0, radius, 0.0), (0.0, 0.0, radius))], mat, obj))

    def rod(self, a, b, radius=0.014, colour='steel', bias=0.0):
        """A round bar with rounded ends."""
        obj = self.tube(a, b, radius, colour)
        for end in (a, b):
            self.ball(end, radius, colour, obj)
        return obj

    def blob(self, spheres, colour='prop', bias=0.0):
        """Balls joined into one soft body: a roller is two balls, a belt is a ring of them."""
        obj = self.fresh()
        spheres = list(spheres)
        if len(spheres) > 2:
            spheres.append(spheres[0])
        for (a, ra), (b, rb) in zip(spheres[:-1], spheres[1:]):
            self.shapes.append(Chain([(a, ra), (b, rb)], colour, obj))
        return obj

    def slab(self, points, colour='prop', radius=0.008, bias=-0.5):
        """A plate through four corners (two pairs across), `radius` thick to each side."""
        p = [np.asarray(point, np.float64) for point in points]
        along, across = (p[2] - p[0]) / 2.0, (p[1] - p[0]) / 2.0
        normal = np.cross(along, across)
        grow = lambda v, by: tuple(v * (1.0 + by / max(np.linalg.norm(v), 1e-9)))
        thick = tuple(normal / max(np.linalg.norm(normal), 1e-12) * radius)
        return self.block(tuple(sum(p) / len(p)), (grow(along, radius), grow(across, radius), thick), colour, min(radius * 0.8, 0.02))

    def box(self, low, high, colour='prop', radius=0.008, bias=-0.5):
        centre = tuple((low[k] + high[k]) / 2.0 for k in range(3))
        half = [abs(high[k] - low[k]) / 2.0 + radius for k in range(3)]
        return self.block(centre, ((half[0], 0.0, 0.0), (0.0, half[1], 0.0), (0.0, 0.0, half[2])), colour, min(radius, 0.02))

    def pad(self, a, b, half_width=0.16, thickness=0.035, bias=-0.5):
        """A cushion from a to b (in the x-y plane), `half_width` to each side."""
        return self.slab([add(p, (0.0, 0.0, z)) for p in (a, b) for z in (half_width, -half_width)], 'pad', thickness)

    def disc(self, centre, normal, radius, bias=0.0, thick=0.05, hub=True, clamp=None):
        return self.plate(centre, normal, radius, thick)

    def smith(self, centre, top=2.1, rail_x=None):
        """A Smith machine: the bar rides up and down two guide rods inside a frame and never leaves that line,
        so the frame stands where the bar is and is centred on it. The plates go on outside the frame."""
        x, y = centre[0], centre[1]
        rod, back, ahead = 0.8, x - 0.62, x + 0.5                      # the guide rods, the rear and the front uprights
        self.barbell((x, y, 0.0), half=1.26, plate_at=0.9, radius=0.2)
        frame, steel = self.fresh(), self.fresh()
        for sign in (1.0, -1.0):
            z = sign * rod
            self.tube((x, 0.06, z), (x, top - 0.03, z), 0.014, 'steel', obj=steel)                                # guide rod
            for post in (back, ahead):
                self.beam((post, 0.0, z), (post, top, z), 0.06, mat='frame', obj=frame)
            self.beam((back - 0.12, 0.03, z), (ahead + 0.12, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)    # floor skid
            self.beam((back, top, z), (ahead, top, z), 0.06, mat='frame', obj=frame)
            self.beam((back, top - 0.42, z), (x, top, z), 0.04, mat='frame', obj=frame)                             # brace
            # the carriage: a bearing block on the rod that carries the bar, with the hook that locks it on the pegs
            self.block((x, y, z), ((0.04, 0.0, 0.0), (0.0, 0.085, 0.0), (0.0, 0.0, 0.034)), 'prop', 0.01, obj=frame)
            self.beam((x - 0.04, y + 0.02, z), (x - 0.13, y - 0.035, z), 0.022, mat='prop', obj=frame)
            self.tube((x, y, z - sign * 0.034), (x, y, z + sign * 0.07), 0.03, 'steel', obj=steel)                 # the bar passes through the carriage
            for k in range(9):                                                                                    # pegs for the hooks, on the rear upright
                self.tube((back + 0.03, 0.5 + 0.16 * k, z), (back + 0.085, 0.5 + 0.16 * k, z), 0.011, 'steel', obj=steel)
            self.beam((back, 0.42, z), (x + 0.16, 0.42, z), 0.035, mat='prop', obj=frame)                          # safety stop
        for post in (back, ahead):
            self.beam((post, top, -rod), (post, top, rod), 0.06, mat='frame', obj=frame)
        self.beam((back, 0.03, -rod), (back, 0.03, rod), 0.07, depth=0.06, mat='frame', obj=frame)
        return frame

    def dumbbell(self, at, axis=(1.0, 0.0, 0.0), bias=0.16):
        axis = norm(axis)
        obj = self.tube(add(at, mul(axis, -0.085)), add(at, mul(axis, 0.085)), 0.013, 'knurl')
        for sign in (1.0, -1.0):
            self.tube(add(at, mul(axis, sign * 0.07)), add(at, mul(axis, sign * 0.125)), 0.05, 'plate', obj=obj)
            self.tube(add(at, mul(axis, sign * 0.125)), add(at, mul(axis, sign * 0.128)), 0.036, 'plate_face', obj=obj)
        return obj

    def kettlebell(self, handle, bias=0.16, up=None):
        """`up`: from the ball to the handle, for a bell that does not stand upright."""
        up = norm(up) if up else (0.0, 1.0, 0.0)
        along = lambda point, far, side=0.0: add(add(point, mul(up, far)), (0.0, 0.0, side))
        body = along(handle, -0.15)
        obj = self.fresh()
        self.ball(body, 0.092, 'plate', obj)
        self.shapes.append(Chain([(add(handle, (0.0, 0.0, 0.045)), 0.016), (add(handle, (0.0, 0.0, -0.045)), 0.016)], 'plate', obj))
        for sign in (1.0, -1.0):
            self.shapes.append(Chain([(add(handle, (0.0, 0.0, sign * 0.045)), 0.016), (along(handle, -0.045, sign * 0.05), 0.018),
                                      (along(body, 0.07, sign * 0.04), 0.028)], 'plate', obj))
        self.tube(along(body, -0.085), along(body, -0.07), 0.05, 'plate', obj=obj)        # the flat it stands on
        return obj

    def bosu(self, centre, bias=-0.5):
        """Balance dome, flat side down, with its top at centre + 0.19 m."""
        obj = self.tube(centre, add(centre, (0.0, 0.035, 0.0)), 0.325, 'pad')
        dome = Solid([(add(centre, (0.0, 0.035, 0.0)), (0.3, 0.0, 0.0), (0.0, 0.155, 0.0), (0.0, 0.0, 0.3))], 'band', obj)
        dome.above = (0.0, 1.0, 0.0)
        self.shapes.append(dome)
        return obj

    # --- output -------------------------------------------------------------
    def spheres(self):
        return [sphere for shape in self.shapes for sphere in shape.spheres()]

    def bounds(self):
        xs, ys = [], []
        for centre, radius in self.spheres():
            x, y = self.camera.point(centre)
            reach = radius * self.camera.scale
            xs += [x - reach, x + reach]
            ys += [y - reach, y + reach]
        ys.append(self.camera.point((0.0, -0.05, 1.0))[1])
        return min(xs), min(ys), max(xs), max(ys)

    def layers(self):
        """Everything about a frame that does not depend on the colour theme."""
        cam = self.camera
        buf = Buffers(WIDTH * SS, HEIGHT * SS)
        for shape in self.shapes:
            shape.draw(buf, cam)
        solid = buf.obj > 0
        soften_body(buf, cam.scale)
        # See-through clothes: drawn apart and laid over whatever they are in front of.
        veil = Buffers(buf.w, buf.h)
        for shape in self.veils:
            shape.draw(veil, cam)
        cloth = (veil.obj > 0) & (veil.depth > buf.depth + 0.004 * cam.scale)
        soften = lambda values, radius: np.asarray(
            Image.fromarray((np.clip(values, 0.0, 1.0) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius)), np.float32) / 255.0
        # Cast shadows: draw the scene once more as the key light sees it.
        sun = tuple(np.array(LIGHT) @ cam.basis)
        view = LightView(sun, self.spheres(), cam.scale * 0.62)
        seen = Buffers(view.size[0], view.size[1], plain=True)
        for shape in self.shapes:
            shape.draw(seen, view)
        ys, xs = np.mgrid[0:buf.h, 0:buf.w].astype(np.float32) + 0.5
        cx, cy = (xs - cam.origin[0]) / cam.scale, (ys - cam.origin[1]) / cam.scale
        horizon = int(cam.point((0.0, 0.0, -1.3))[1])
        floor = ~solid
        floor[:max(0, horizon)] = False
        # Depth of the floor (world y = 0) behind every pixel, to find its place in the world.
        ground = -(cam.basis[0][1] * cx + cam.basis[1][1] * cy) / cam.basis[2][1]
        cz = np.where(solid, buf.depth / cam.scale, ground)
        world = np.stack([cx, cy, cz], -1) @ cam.basis
        lit_view = world @ view.basis.T * view.scale
        lx = np.clip((lit_view[..., 0] + view.origin[0]).astype(np.int32), 0, seen.w - 1)
        ly = np.clip((lit_view[..., 1] + view.origin[1]).astype(np.int32), 0, seen.h - 1)
        blocked = seen.depth[ly, lx] > lit_view[..., 2] + 0.02 * view.scale
        lit = 1.0 - 0.8 * soften(blocked & solid, 1.1 * SS)
        floor_shadow = soften(blocked & floor, 2.6 * SS) * floor
        # Crease shading: how much of the surroundings rises above the surface at each pixel.
        normal = buf.normal
        depth = getattr(buf, 'depth_soft', buf.depth)
        nz = np.maximum(normal[..., 2], 0.25)
        slope_x, slope_y = -normal[..., 0] / nz, -normal[..., 1] / nz
        occlusion = np.zeros(buf.depth.shape, np.float32)
        reach, samples = 0.085 * cam.scale, 14
        for k in range(samples):
            distance = reach * math.sqrt((k + 0.5) / samples)
            ox, oy = int(round(distance * math.cos(k * 2.4))), int(round(distance * math.sin(k * 2.4)))
            other = np.roll(depth, (-oy, -ox), (0, 1))
            rise = other - (depth + slope_x * ox + slope_y * oy) - 0.004 * cam.scale
            occlusion += np.clip(rise / (0.03 * cam.scale), 0.0, 1.0) * (rise < 0.2 * cam.scale)
        ao = soften(1.0 - 0.62 * np.clip(occlusion / samples * 1.6, 0.0, 1.0), 0.6 * SS)
        # The same on a small scale: the grooves between neighbouring muscles.
        groove = np.zeros(buf.depth.shape, np.float32)
        for k in range(8):
            distance = 0.017 * cam.scale * math.sqrt((k + 0.5) / 8)
            ox, oy = int(round(distance * math.cos(k * 2.4 + 0.6))), int(round(distance * math.sin(k * 2.4 + 0.6)))
            other = np.roll(depth, (-oy, -ox), (0, 1))
            rise = other - (depth + slope_x * ox + slope_y * oy) - 0.0012 * cam.scale
            groove += np.clip(rise / (0.007 * cam.scale), 0.0, 1.0) * (rise < 0.05 * cam.scale)
        ao = ao * (1.0 - 0.72 * soften(np.clip(groove / 8 * 2.2, 0.0, 1.0) * np.where(buf.obj == MESH_BODY, 0.4, np.where(buf.obj == HUMAN, 0.4, np.where(buf.obj == HEAD, 0.45, 1.0))), 0.35 * SS))
        diffuse = np.clip(normal @ np.array(LIGHT, np.float32), 0.0, 1.0)
        fill = np.clip(normal @ np.array(FILL, np.float32), 0.0, 1.0)
        half_way = np.array(norm(add(LIGHT, (0.0, 0.0, 1.0))), np.float32)
        shine = np.clip(normal @ half_way, 0.0, 1.0)
        glow = (AMBIENT + FILL_POWER * fill) * ao + KEY * diffuse ** 0.9 * lit
        glow *= (0.9 + 0.1 * np.clip(normal[..., 2], 0.0, 1.0)) * buf.tone
        strength = np.array([GLOSS.get(name, (0.0, 1.0))[0] for name in MATERIALS], np.float32)[buf.mat]
        sharp = np.array([GLOSS.get(name, (0.0, 1.0))[1] for name in MATERIALS], np.float32)[buf.mat]
        sparkle = strength * shine ** sharp * lit
        # Floor tiles.
        tile = 0.6
        lines = (np.abs((world[..., 0] / tile + 0.5) % 1.0 - 0.5) * tile < 0.0045) | (np.abs((world[..., 2] / tile + 0.5) % 1.0 - 0.5) * tile < 0.0045)
        # Outline: where one object ends or the surface jumps in depth.
        edge = np.zeros(solid.shape, bool)
        kind = np.where(solid & (buf.obj <= BODY_MAX), BODY, buf.obj)
        jump = 0.035 * cam.scale
        for axis in (0, 1):
            a, b = [slice(None)] * 2, [slice(None)] * 2
            a[axis], b[axis] = slice(1, None), slice(None, -1)
            a, b = tuple(a), tuple(b)
            both = (kind[a] != kind[b]) | ((np.abs(buf.depth[a] - buf.depth[b]) > jump) & solid[a] & solid[b]) | (cloth[a] != cloth[b])
            edge[a] |= both
            edge[b] |= both
        outline = Image.fromarray((edge * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
        # A contour where one part of the body lies over another (an arm across the chest, a hand on a shoulder,
        # one forearm over the other): a soft dark line on the part behind, so the forms never run together.
        figure = solid & (buf.obj <= BODY_MAX)
        behind = np.zeros(solid.shape, bool)
        for axis in (0, 1):
            a, b = [slice(None)] * 2, [slice(None)] * 2
            a[axis], b[axis] = slice(1, None), slice(None, -1)
            a, b = tuple(a), tuple(b)
            gap = buf.depth[a] - buf.depth[b]
            over = figure[a] & figure[b] & (np.abs(gap) > 0.022 * cam.scale)
            behind[a] |= over & (gap < 0)
            behind[b] |= over & (gap > 0)
        contour = soften(np.asarray(Image.fromarray((behind * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))) > 0, 0.45 * SS)
        facing = np.clip(veil.normal[..., 2], 0.0, 1.0)
        cloth_alpha = soften(np.where(cloth, 0.3 + 0.42 * (1.0 - facing) ** 2, 0.0), 0.4 * SS)
        cloth_light = AMBIENT + KEY * np.clip(veil.normal @ np.array(LIGHT, np.float32), 0.0, 1.0)
        rim = Image.fromarray(((solid ^ np.asarray(Image.fromarray((solid * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))).astype(bool)) * 255).astype(np.uint8))
        return {'contour': contour, 'rim': rim, 'cloth': cloth_alpha, 'cloth_light': cloth_light, 'cloth_solid': cloth | solid,
                'mat': buf.mat, 'solid': solid, 'pale': buf.pale, 'glow': glow, 'sparkle': sparkle, 'floor': floor, 'floor_shadow': floor_shadow,
                'lines': lines & floor, 'outline': outline}

    def render(self, theme=None, layers=None):
        theme = theme or self.theme
        data = layers or self.layers()
        colours = np.array([(0, 0, 0)] + [theme[name] for name in MATERIALS[1:]], np.float32)
        pale = data['pale'][..., None]
        surface = colours[data['mat']] * (1.0 - pale) + np.array(theme['tendon'], np.float32) * pale
        image = surface * data['glow'][..., None] + 255.0 * data['sparkle'][..., None]
        image = image * (1.0 - 0.42 * data['contour'][..., None])
        veil = data['cloth'][..., None]
        cloth = np.array(theme['shorts'], np.float32) * data['cloth_light'][..., None]
        back = np.empty_like(image)
        back[:] = theme['stage']
        back[data['floor']] = theme['floor']
        back[data['lines']] = theme['grid']
        shade = data['floor_shadow'][..., None] * 0.85
        back = back * (1.0 - shade) + np.array(theme['shadow'], np.float32) * shade
        image = np.where(data['solid'][..., None], image, back)
        image = image * (1.0 - veil) + cloth * veil
        result = Image.fromarray(np.clip(image, 0, 255).astype(np.uint8))
        whole = body_mesh.available() or human_mesh.available()
        if not whole:
            result.paste(theme['outline'], mask=data['outline'])
        elif theme.get('rim'):
            result.paste(theme['rim'], mask=data['rim'])
        return result.resize((WIDTH, HEIGHT), Image.LANCZOS)


def save_gif(frames, path, frame_ms=85, colours=128, keep=()):
    """`keep` colours (the stage, the floor) stay exact so the GIF sits flush in its card."""
    picks = [frames[i * len(frames) // 6] for i in range(6)]
    sample = Image.new('RGB', (WIDTH * 3, HEIGHT * 2))
    for i, frame in enumerate(picks):
        sample.paste(frame, (WIDTH * (i % 3), HEIGHT * (i // 3)))
    palette = sample.quantize(colors=colours, method=Image.MEDIANCUT, dither=Image.Dither.NONE, kmeans=2)
    table = palette.getpalette()[:colours * 3]
    for colour in keep:
        # Pillow matches colours in coarse cells, so every near neighbour has to go too.
        gaps = [max(abs(table[i * 3 + k] - colour[k]) for k in range(3)) for i in range(len(table) // 3)]
        for i, gap in enumerate(gaps):
            if gap <= 8 or gap == min(gaps):
                table[i * 3:i * 3 + 3] = list(colour)
    palette.putpalette(table)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(path, save_all=True, append_images=indexed[1:], duration=frame_ms, loop=0, optimize=True)
