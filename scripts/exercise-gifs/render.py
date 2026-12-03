"""Draws a solved skeleton and its equipment as flat shapes and writes looping GIFs.

A frame is a Scene: a list of groups. A group is drawn outline first and fill
second, so the parts of one limb merge without seams; groups are painted far
to near.
"""
import math
from PIL import Image, ImageDraw

from rig import add, sub, mul, dot, norm, lerp3, mid, perpendicular, solve, HEAD_RADIUS

WIDTH, HEIGHT = 400, 300
SUPERSAMPLE = 3
OUTLINE = 0.011
MAX_SCALE = 150.0

# The stage is the app's --surface colour, so a GIF sits flush in its card:
# #1b1c19 in the dark theme and #ffffff in the light one.
THEMES = {
    'dark': {
        'stage': (27, 28, 25), 'floor': (36, 37, 33), 'shadow': (19, 20, 17),
        'outline': (12, 13, 11), 'skin': (208, 209, 203), 'skin_far': (150, 151, 145),
        'shoe': (98, 99, 93), 'face': (40, 41, 37),
        'steel': (170, 171, 165), 'plate': (60, 61, 56), 'plate_face': (82, 83, 77),
        'prop': (100, 101, 95), 'frame': (122, 123, 117), 'pad': (66, 67, 62), 'band': (96, 142, 196),
    },
    'light': {
        'stage': (255, 255, 255), 'floor': (243, 243, 240), 'shadow': (228, 228, 223),
        'outline': (36, 37, 34), 'skin': (212, 213, 207), 'skin_far': (172, 173, 167),
        'shoe': (92, 93, 88), 'face': (36, 37, 34),
        'steel': (126, 127, 121), 'plate': (54, 55, 51), 'plate_face': (78, 79, 74),
        'prop': (156, 157, 151), 'frame': (140, 141, 135), 'pad': (74, 75, 70), 'band': (70, 120, 180),
    },
}
MUSCLE = {1: (229, 62, 52), 2: (240, 142, 118)}
MUSCLE_TAGS = {
    'Передняя поверхность бедра (ППБ)': 'quads', 'Задняя поверхность бедра (ЗПБ)': 'hamstrings',
    'Ягодицы': 'glutes', 'Приводящие': 'adductors', 'Икроножные': 'calves',
}


class Camera:
    def __init__(self, yaw=38.0, pitch=9.0):
        yaw, pitch = math.radians(yaw), math.radians(pitch)
        self.right = (math.cos(yaw), 0.0, -math.sin(yaw))
        self.up = (-math.sin(yaw) * math.sin(pitch), math.cos(pitch), -math.cos(yaw) * math.sin(pitch))
        self.toward = (math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))
        self.scale, self.origin = 1.0, (0.0, 0.0)

    def point(self, p):
        return (self.origin[0] + self.scale * dot(p, self.right), self.origin[1] - self.scale * dot(p, self.up))

    def depth(self, p):
        return dot(p, self.toward)

    def fit(self, scenes):
        """Scale and place the view so every frame of the clip fits with a margin."""
        self.scale, self.origin = 1.0, (0.0, 0.0)
        boxes = [scene.bounds() for scene in scenes]
        left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
        right, bottom = max(b[2] for b in boxes), max(b[3] for b in boxes)
        scale = min(MAX_SCALE, (WIDTH - 24) / (right - left), (HEIGHT - 26) / (bottom - top))
        self.scale = scale * SUPERSAMPLE
        self.origin = ((WIDTH / 2 - scale * (left + right) / 2) * SUPERSAMPLE,
                       (HEIGHT - 12 - scale * bottom) * SUPERSAMPLE)


def convex_hull(points):
    points = sorted(set(points))
    if len(points) < 3:
        return points
    def cross(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in points:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0: lower.pop()
        lower.append(p)
    for p in reversed(points):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0: upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def hull_of_spheres(camera, spheres, grow=0.0):
    points = []
    for centre, radius in spheres:
        x, y = camera.point(centre)
        r = (radius + grow) * camera.scale
        points += [(round(x + r * math.cos(i * math.pi / 10), 1), round(y + r * math.sin(i * math.pi / 10), 1)) for i in range(20)]
    return convex_hull(points)


class Group:
    """Shapes that share one outline. Shape: (kind, data, colour)."""
    def __init__(self, depth):
        self.depth, self.shapes, self.overlays = depth, [], []

    def hull(self, spheres, colour): self.shapes.append(('hull', spheres, colour)); return self
    def ring(self, points, colour): self.shapes.append(('poly', points, colour)); return self
    def overlay(self, spheres, colour): self.overlays.append(('hull', spheres, colour)); return self
    def overlay_ring(self, points, colour): self.overlays.append(('poly', points, colour)); return self

    def paint(self, draw, camera, outline):
        for kind, data, _ in self.shapes:
            if kind == 'hull':
                draw.polygon(hull_of_spheres(camera, data, OUTLINE), fill=outline)
            else:
                points = [camera.point(p) for p in data]
                draw.polygon(points, fill=outline)
                draw.line(points + points[:1], fill=outline, width=round(2 * OUTLINE * camera.scale), joint='curve')
        for kind, data, colour in self.shapes + self.overlays:
            if kind == 'hull':
                draw.polygon(hull_of_spheres(camera, data), fill=colour)
            else:
                draw.polygon([camera.point(p) for p in data], fill=colour)

    def extent(self, camera):
        xs, ys = [], []
        for kind, data, _ in self.shapes:
            for item in data:
                centre, radius = item if kind == 'hull' else (item, 0.0)
                x, y = camera.point(centre)
                reach = (radius + OUTLINE) * camera.scale
                xs += [x - reach, x + reach]
                ys += [y - reach, y + reach]
        return xs, ys


def strip(start, end, offset_dir, spec):
    """Spheres along a limb, pushed sideways: spec is [(t, offset, radius)]."""
    return [(add(lerp3(start, end, t), mul(offset_dir, offset)), radius) for t, offset, radius in spec]


def circle(centre, normal, radius, steps=36):
    normal = norm(normal)
    u = perpendicular((0.0, 1.0, 0.0) if abs(normal[1]) < 0.9 else (1.0, 0.0, 0.0), normal)
    v = (normal[1] * u[2] - normal[2] * u[1], normal[2] * u[0] - normal[0] * u[2], normal[0] * u[1] - normal[1] * u[0])
    return [add(centre, add(mul(u, radius * math.cos(i * 2 * math.pi / steps)), mul(v, radius * math.sin(i * 2 * math.pi / steps))))
            for i in range(steps)]


class Scene:
    """One frame: the figure and the equipment around it."""
    def __init__(self, camera, theme, muscles):
        self.camera, self.theme, self.muscles = camera, theme, muscles
        self.groups, self.ground, self.shadow = [], [], None

    def depth(self, *points):
        return sum(self.camera.depth(p) for p in points) / len(points)

    def colour(self, name):
        return self.theme[name] if isinstance(name, str) else name

    # --- figure -------------------------------------------------------------
    def figure(self, pose):
        joints = solve(pose)
        camera, theme, bias = self.camera, self.theme, pose.get('bias', {})
        near = 'r' if camera.toward[2] >= 0 else 'l'
        spine, front = joints['spine'], joints['front']
        for side in ('r', 'l'):
            limb = joints[side]
            skin = theme['skin'] if side == near else theme['skin_far']
            hip, knee, ankle, toe, sole = limb['hip'], limb['knee'], limb['ankle'], limb['toe'], limb['sole']
            heel = add(ankle, add(mul(toe, -0.05), mul(sole, -0.04)))
            tip = add(ankle, add(mul(toe, 0.17), mul(sole, -0.05)))
            leg = Group(self.depth(hip, knee, ankle) + bias.get('leg_' + side, 0.0))
            leg.hull([(heel, 0.044), (tip, 0.034), (ankle, 0.046)], theme['shoe'])
            leg.hull([(knee, 0.064), (lerp3(knee, ankle, 0.3), 0.068), (ankle, 0.042)], skin)
            buttock = add(hip, add(mul(front, -0.04), mul(spine, 0.015)))
            leg.hull([(buttock, 0.1)], skin)
            leg.hull([(hip, 0.1), (knee, 0.068)], skin)
            overlays = {
                'calves': strip(knee, ankle, limb['shin_back'], [(0.14, 0.018, 0.036), (0.34, 0.02, 0.04), (0.6, 0.01, 0.024)]),
                'glutes': [(add(buttock, mul(front, -0.012)), 0.076)],
                'adductors': strip(hip, knee, limb['inner'], [(0.12, 0.036, 0.046), (0.4, 0.032, 0.04), (0.68, 0.022, 0.026)]),
                'hamstrings': strip(hip, knee, mul(limb['thigh_front'], -1.0), [(0.3, 0.034, 0.048), (0.56, 0.03, 0.044), (0.84, 0.02, 0.03)]),
                'quads': strip(hip, knee, limb['thigh_front'], [(0.2, 0.034, 0.052), (0.5, 0.032, 0.048), (0.84, 0.022, 0.032)]),
            }
            # Helpers first, the main muscle last so it stays on top.
            for name in sorted(self.muscles, key=lambda muscle: -self.muscles[muscle]):
                leg.overlay(overlays[name], MUSCLE[self.muscles[name]])
            self.groups.append(leg)

            shoulder, elbow, hand = limb['shoulder'], limb['elbow'], limb['hand']
            shift = bias.get('arm_' + side, 0.0)
            if side == near:
                arm = Group(self.depth(shoulder, hand) + 0.12 + shift)
                arm.hull([(shoulder, 0.066), (elbow, 0.05)], skin)
            else:
                # The far shoulder is always behind the chest, while the far hand may come
                # in front of it, so the far arm is two groups with their own depths.
                trunk_depth = self.depth(joints['pelvis'], joints['neck'])
                upper = Group(min(trunk_depth - 0.03, self.depth(shoulder, elbow) - 0.12) + shift)
                upper.hull([(shoulder, 0.066), (elbow, 0.05)], skin)
                self.groups.append(upper)
                arm = Group(self.depth(elbow, hand) - 0.03 + shift)
            arm.hull([(elbow, 0.05), (hand, 0.038)], skin)
            arm.hull([(hand, 0.046)], skin)
            self.groups.append(arm)

        pelvis, neck = joints['pelvis'], joints['neck']
        torso = Group(self.depth(pelvis, neck) + bias.get('torso', 0.0))
        chest = add(neck, mul(spine, -0.13))
        torso.hull([(joints['r']['hip'], 0.1), (joints['l']['hip'], 0.1),
                    (add(chest, add(mul(front, 0.02), (0, 0, 0.12))), 0.118), (add(chest, add(mul(front, 0.02), (0, 0, -0.12))), 0.118),
                    (joints['r']['shoulder'], 0.068), (joints['l']['shoulder'], 0.068)], theme['skin'])
        torso.hull([(neck, 0.055), (joints['head'], 0.06)], theme['skin'])
        torso.hull([(joints['head'], HEAD_RADIUS)], theme['skin'])
        # The head turns a little toward the viewer so both eyes, the nose and the mouth show.
        head, axis, ahead = joints['head'], joints['head_axis'], joints['head_front']
        turn = math.radians(26.0) * (1.0 if camera.toward[2] >= 0 else -1.0)
        face_front = (ahead[0] * math.cos(turn), ahead[1] * math.cos(turn), math.sin(turn))
        face_side = (-math.sin(turn), 0.0, math.cos(turn))
        def on_face(up, side):
            direction = norm(add(add(face_front, mul(axis, up)), mul(face_side, side)))
            return add(head, mul(direction, HEAD_RADIUS * 0.97))
        for side in (0.38, -0.38):
            torso.overlay([(on_face(0.2, side), 0.015)], theme['face'])
        torso.overlay([(on_face(0.02, 0.02), 0.005), (on_face(-0.24, 0.02), 0.005), (on_face(-0.25, -0.12), 0.005)], theme['face'])
        torso.overlay([(on_face(-0.6, side), 0.006) for side in (-0.26, -0.13, 0.0, 0.13, 0.26)], theme['face'])
        self.groups.append(torso)
        self.ground += [pelvis, neck, joints['r']['ankle'], joints['l']['ankle']]
        return joints

    # --- equipment ----------------------------------------------------------
    def blob(self, spheres, colour='prop', bias=0.0):
        group = Group(self.depth(*[centre for centre, _ in spheres]) + bias).hull(spheres, self.colour(colour))
        self.groups.append(group)
        return group

    def rod(self, a, b, radius=0.014, colour='steel', bias=0.0):
        return self.blob([(a, radius), (b, radius)], colour, bias)

    def slab(self, points, colour='prop', radius=0.008, bias=-0.5):
        """A solid whose corners are `points`: benches, platforms, pads."""
        return self.blob([(p, radius) for p in points], colour, bias)

    def box(self, low, high, colour='prop', radius=0.008, bias=-0.5):
        return self.slab([(x, y, z) for x in (low[0], high[0]) for y in (low[1], high[1]) for z in (low[2], high[2])], colour, radius, bias)

    def pad(self, a, b, half_width=0.16, thickness=0.035, bias=-0.5):
        """A cushion from a to b (in the x-y plane), `half_width` to each side."""
        return self.slab([add(p, (0.0, 0.0, z)) for p in (a, b) for z in (half_width, -half_width)], 'pad', thickness, bias)

    def disc(self, centre, normal, radius, bias=0.0, thick=0.05, hub=True):
        normal = norm(normal)
        seen = 1.0 if dot(normal, self.camera.toward) >= 0 else -1.0
        front, back = add(centre, mul(normal, seen * thick / 2)), add(centre, mul(normal, -seen * thick / 2))
        group = Group(self.depth(centre) + bias)
        group.ring(circle(back, normal, radius), self.theme['plate']).ring(circle(front, normal, radius), self.theme['plate'])
        group.overlay_ring(circle(front, normal, radius * 0.72), self.theme['plate_face'])
        if hub:
            group.overlay_ring(circle(front, normal, radius * 0.2), self.theme['steel'])
        self.groups.append(group)
        return group

    def barbell(self, centre, half=0.86, plate_at=0.6, radius=0.225, bias=0.0):
        """A bar across the figure, split so body parts can sit between its halves."""
        for sign in (1.0, -1.0):
            tip = add(centre, (0, 0, sign * half))
            self.blob([(centre, 0.014), (tip, 0.014)], 'steel', bias - self.depth(centre, tip) + self.depth(lerp3(centre, tip, 0.35)))
            if radius:
                plate = self.disc(add(centre, (0, 0, sign * plate_at)), (0, 0, 1), radius, bias + sign * 0.02, thick=0.06)
                self.blob([(add(centre, (0, 0, sign * (plate_at + 0.03))), 0.02), (tip, 0.02)], 'steel',
                          plate.depth + sign * 0.05 - self.depth(add(centre, (0, 0, sign * (plate_at + 0.03))), tip))

    def smith(self, centre, top=2.02, rail_x=None):
        """A bar that rides on two upright rails."""
        self.barbell(centre, half=0.9, plate_at=0.66, radius=0.19)
        rails = (centre[0] if rail_x is None else rail_x, centre[1], centre[2])
        for sign in (1.0, -1.0):
            z = sign * 0.93
            if rail_x is not None:
                self.rod((centre[0], centre[1], z), (rail_x, centre[1], z), 0.02, 'prop', sign * 0.3)
            centre = rails
            self.rod((centre[0], 0.0, z), (centre[0], top, z), 0.022, 'frame', sign * 0.3)
            self.rod((centre[0] - 0.35, 0.02, z), (centre[0] + 0.35, 0.02, z), 0.025, 'frame', sign * 0.3)
            self.blob([(add(centre, (0, 0.04, z - centre[2])), 0.035), (add(centre, (0, -0.04, z - centre[2])), 0.035)], 'prop', sign * 0.32)

    def dumbbell(self, at, axis=(1.0, 0.0, 0.0), bias=0.16):
        axis = norm(axis)
        group = self.blob([(add(at, mul(axis, -0.1)), 0.012), (add(at, mul(axis, 0.1)), 0.012)], 'steel', bias)
        for sign in (1.0, -1.0):
            group.hull([(add(at, mul(axis, sign * 0.075)), 0.052), (add(at, mul(axis, sign * 0.115)), 0.052)], self.theme['plate'])
        return group

    def kettlebell(self, handle, bias=0.16):
        body = add(handle, (0.0, -0.15, 0.0))
        group = self.blob([(add(handle, (0, 0, 0.045)), 0.02), (add(handle, (0, 0, -0.045)), 0.02)], 'plate', bias)
        group.hull([(add(handle, (0, -0.03, 0.045)), 0.02), (add(body, (0, 0.05, 0.03)), 0.03)], self.theme['plate'])
        group.hull([(add(handle, (0, -0.03, -0.045)), 0.02), (add(body, (0, 0.05, -0.03)), 0.03)], self.theme['plate'])
        group.hull([(body, 0.095)], self.theme['plate'])
        group.overlay([(body, 0.06)], self.theme['plate_face'])
        return group

    def bosu(self, centre, bias=-0.5):
        """Balance dome, flat side down, with its top at centre + 0.19 m."""
        spheres = [(add(centre, (0, 0.19 - 0.1, 0)), 0.1)]
        for ring_radius, height in ((0.31, 0.02), (0.26, 0.09)):
            spheres += [(add(centre, (ring_radius * math.cos(i * math.pi / 6), height, ring_radius * math.sin(i * math.pi / 6))), 0.02) for i in range(12)]
        return self.blob(spheres, 'band', bias)

    # --- output -------------------------------------------------------------
    def bounds(self):
        xs, ys = [], []
        for group in self.groups:
            gx, gy = group.extent(self.camera)
            xs += gx
            ys += gy
        ys.append(self.camera.point((0.0, -0.05, 1.0))[1])
        return min(xs), min(ys), max(xs), max(ys)

    def render(self):
        camera, theme = self.camera, self.theme
        image = Image.new('RGB', (WIDTH * SUPERSAMPLE, HEIGHT * SUPERSAMPLE), theme['stage'])
        draw = ImageDraw.Draw(image)
        draw.rectangle([0, camera.point((0, 0, -1.3))[1], image.width, image.height], fill=theme['floor'])
        if self.ground:
            xs, zs = [p[0] for p in self.ground], [p[2] for p in self.ground]
            cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
            rx, rz = (max(xs) - min(xs)) / 2 + 0.24, (max(zs) - min(zs)) / 2 + 0.16
            draw.polygon([camera.point((cx + rx * math.cos(i * math.pi / 24), 0, cz + rz * math.sin(i * math.pi / 24))) for i in range(48)], fill=theme['shadow'])
        for group in sorted(self.groups, key=lambda g: g.depth):
            group.paint(draw, camera, theme['outline'])
        return image.resize((WIDTH, HEIGHT), Image.LANCZOS)


def save_gif(frames, path, frame_ms=85, colours=20):
    sample = Image.new('RGB', (WIDTH * 2, HEIGHT))
    sample.paste(frames[0], (0, 0))
    sample.paste(frames[len(frames) // 2], (WIDTH, 0))
    palette = sample.quantize(colors=colours, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(path, save_all=True, append_images=indexed[1:], duration=frame_ms, loop=0, optimize=True)
