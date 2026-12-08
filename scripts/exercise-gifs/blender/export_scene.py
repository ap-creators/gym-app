"""Write the loops of the exercises of the generator to JSON: for every frame the pose of the figure, the things it
touches (as before) and every piece of the equipment as a plain shape, so that the machines can be built again elsewhere.
python export_scene.py <scripts dir of the generator> <out.json> <frames, 0 = as in the generator, 3 = the three stills> [rows 59,57 | all] [catalogue json]
python export_scene.py <scripts dir of the generator> <out dir>/ 0 all [catalogue json]     every variation of every exercise, one file each,
                                                                                      and jobs.json: the files in the order to draw them
sheet=chest anywhere after the generator dir: the rows of that sheet (catalog.SHEETS); its stems are 'chest-<row>-...'."""
import json
import sys

sys.path.insert(0, sys.argv[1])
import build
import rig
import render3d as r3
from catalog import SHEETS, stem as stem_of

NAMES = {index: name for name, index in r3.MAT.items()}


class Stage(r3.Scene):
    """The scene of the generator without the figure: the pose is kept, the equipment is built as usual."""
    def __init__(self, yaw):
        super().__init__(r3.Camera(yaw), None, {})
        self.pose, self.joints, self.props, self.depth = None, None, [], 0

    def figure(self, pose):
        if 'grip' not in pose:
            pose = dict(pose, grip={side: arm['grip'] for side, arm in pose['arms'].items() if arm.get('grip')})
        self.pose = pose
        self.joints = rig.solve(pose)
        return self.joints

    def note(self, record, make):
        """One thing the figure touches, and which of the shapes are its own."""
        start = len(self.shapes)
        self.depth += 1
        result = make()
        self.depth -= 1
        if self.depth == 0:
            record['shapes'] = [start, len(self.shapes)]
            self.props.append(record)
        return result

    def pad(self, a, b, half_width=0.16, thickness=0.035, bias=-0.5):
        return self.note({'kind': 'pad', 'a': a, 'b': b, 'half_width': half_width, 'thickness': thickness},
                         lambda: r3.Scene.pad(self, a, b, half_width, thickness, bias))

    def box(self, low, high, colour='prop', radius=0.008, bias=-0.5):
        return self.note({'kind': 'box', 'low': low, 'high': high, 'colour': colour}, lambda: r3.Scene.box(self, low, high, colour, radius, bias))

    def slab(self, points, colour='prop', radius=0.008, bias=-0.5):
        return self.note({'kind': 'slab', 'points': [tuple(p) for p in points], 'thick': radius, 'colour': colour},
                         lambda: r3.Scene.slab(self, points, colour, radius, bias))

    def blob(self, spheres, colour='prop', bias=0.0):
        spheres = list(spheres)
        return self.note({'kind': 'blob', 'spheres': [(tuple(c), r) for c, r in spheres], 'colour': colour}, lambda: r3.Scene.blob(self, spheres, colour, bias))

    def barbell(self, centre, half=0.9, plate_at=0.6, radius=0.225, bias=0.0):
        start = len(self.shapes)
        result = self.note({'kind': 'bar', 'centre': centre, 'half': half, 'plate_at': plate_at, 'radius': radius},
                           lambda: r3.Scene.barbell(self, centre, half, plate_at, radius, bias))
        self.last_bar = (start, len(self.shapes))
        return result

    def smith(self, centre, top=2.1, rail_x=None):
        record = {'kind': 'bar', 'centre': (centre[0], centre[1], 0.0), 'half': 1.26, 'plate_at': 0.9, 'radius': 0.2, 'smith': True}
        result = self.note(record, lambda: r3.Scene.smith(self, centre, top, rail_x))
        # what goes up and down the guide rods: the bar with its plates, and the two carriages (block, hook, the sleeve through it)
        x, y = centre[0], centre[1]
        rides = list(range(*self.last_bar))
        for index in range(self.last_bar[1], record['shapes'][1]):
            item = self.shapes[index]
            if isinstance(item, r3.Block) and abs(item.centre[1] - y) < 0.06 and abs(item.centre[0] - x) < 0.12:
                rides.append(index)
            elif isinstance(item, r3.Tube) and all(abs(end[0] - x) < 1e-6 and abs(end[1] - y) < 1e-6 for end in (item.a, item.b)):
                rides.append(index)
        self.rides = getattr(self, 'rides', set()) | set(rides)
        return result

    def dumbbell(self, at, axis=(1.0, 0.0, 0.0), bias=0.16):
        return self.note({'kind': 'dumbbell', 'at': at, 'axis': axis}, lambda: r3.Scene.dumbbell(self, at, axis, bias))

    def kettlebell(self, handle, bias=0.16, up=None):
        record = {'kind': 'kettlebell', 'handle': handle}
        if up and tuple(up) != (0.0, 1.0, 0.0):
            record['up'] = up                                 # from the ball to the handle, where the bell does not stand upright
        return self.note(record, lambda: r3.Scene.kettlebell(self, handle, bias, up))

    def disc(self, centre, normal, radius, bias=0.0, thick=0.05, hub=True, clamp=None):
        record = {'kind': 'disc', 'centre': centre, 'normal': normal, 'radius': radius, 'thick': thick}
        if clamp:
            record['clamp'] = clamp                           # held in the fold of the knee of this leg
        return self.note(record, lambda: r3.Scene.disc(self, centre, normal, radius, bias, thick, hub))

    def bosu(self, centre, bias=-0.5):
        return self.note({'kind': 'bosu', 'centre': centre}, lambda: r3.Scene.bosu(self, centre, bias))


def plain(value):
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    if isinstance(value, (int, float, str, bool)) or value is None:
        return value
    if hasattr(value, 'tolist'):
        return plain(value.tolist())
    return float(value)


def shape(item):
    mat = NAMES[item.mat]
    if isinstance(item, r3.Tube):
        return {'type': 'tube', 'a': item.a, 'b': item.b, 'r': item.radius, 'mat': mat}
    if isinstance(item, r3.Block):
        return {'type': 'block', 'centre': item.centre, 'axes': item.axes, 'round': item.round, 'mat': mat}
    if isinstance(item, r3.Chain):
        count = len(item.centres)
        take = sorted({round(k * (count - 1) / 11) for k in range(12)}) if count > 2 else list(range(count))
        straight = all(abs(item.radii[i] - item.radii[0]) < 1e-6 for i in take)
        if straight:                                 # a straight sausage needs only its ends, if it is straight
            a, b = item.centres[0], item.centres[-1]
            line = [b[k] - a[k] for k in range(3)]
            size = sum(v * v for v in line) ** 0.5 or 1.0
            off = max(sum(((item.centres[i][k] - a[k]) - line[k] * sum((item.centres[i][j] - a[j]) * line[j] for j in range(3)) / size / size) ** 2
                          for k in range(3)) ** 0.5 for i in take)
            if off < 0.002:
                take = [0, count - 1]
        return {'type': 'chain', 'points': [(item.centres[i], item.radii[i]) for i in take], 'mat': mat}
    if isinstance(item, r3.Solid):
        return {'type': 'solid', 'parts': item.parts, 'mat': mat, 'above': item.above}
    return {'type': type(item).__name__, 'mat': mat}


import os
sheet = next((a.split('=', 1)[1] for a in sys.argv[2:] if a.startswith('sheet=')), 'legs')
sys.argv = [a for a in sys.argv if not a.startswith('sheet=')]
CLIPS = SHEETS[sheet]
table = build.exercises(sheet, sys.argv[5] if len(sys.argv) > 5 else None)     # the catalogue of the sheet, when not the one of the repository
frames_wanted = int(sys.argv[3])
rows = sorted(CLIPS) if len(sys.argv) < 5 or sys.argv[4] == 'all' else [int(v) for v in sys.argv[4].split(',')]
every = sys.argv[2].endswith('/')
failed, kinds = 0, {}


def loop_of(row, indexes, options):
    global failed
    function, kwargs = CLIPS[row][:2]
    yaw, tilt = build.view(CLIPS[row], options)
    count = frames_wanted or build.frame_count(row, sheet)
    phases = []
    for t in ([i / count for i in range(count)] if frames_wanted != 3 else list(build.STILLS)):
        scene = Stage(yaw)
        try:
            function(scene, t, options, **kwargs)
        except Exception as error:
            failed += 1
            print('row', row, indexes, 't', t, repr(error))
            continue
        pose = {key: value for key, value in scene.pose.items() if key in ('pelvis', 'lean', 'head', 'spine', 'roll', 'tight_delts', 'tight_arms', 'legs', 'arms')}
        owner = {}
        for number, record in enumerate(scene.props):
            for index in range(*record['shapes']):
                owner[index] = number
        shapes = []
        for index, item in enumerate(scene.shapes):
            entry = shape(item)
            entry['prop'] = owner.get(index)
            if index in getattr(scene, 'rides', ()):
                entry['rides'] = True
            kinds[(entry['type'], entry['mat'])] = kinds.get((entry['type'], entry['mat']), 0) + 1
            shapes.append(entry)
        phases.append({'t': t, 'pose': plain(pose), 'joints': plain(scene.joints), 'props': plain(scene.props), 'shapes': plain(shapes)})
    loop = {'row': row, 'number': row - 1, 'name': table[row].get('name') or table[row].get('title') or '', 'yaw': yaw, 'phases': phases,
            'muscles': table[row].get('muscle_tags') or [], 'options': options, 'indexes': list(indexes),
            'stem': stem_of(sheet, row, indexes)}
    if sheet != 'legs':
        loop['sheet'] = sheet
    if tilt is not None:
        loop['tilt'] = tilt                   # the camera's elevation, degrees (battery.py: 8 unless said)
    spec = CLIPS[row][2](options) if callable(CLIPS[row][2]) else CLIPS[row][2]
    if isinstance(spec, tuple) and len(spec) > 2:
        loop['fit_top'] = spec[2]             # the frame is fitted to the figure and to the equipment below this height, metres
    return loop


if every:
    os.makedirs(sys.argv[2], exist_ok=True)
    firsts, others = [], []
    for row in rows:
        for place, (indexes, options) in enumerate(build.combos(table[row])):
            loop = loop_of(row, indexes, options)
            json.dump([loop], open(os.path.join(sys.argv[2], loop['stem'] + '.json'), 'w', encoding='utf-8'))
            (firsts if place == 0 else others).append({'stem': loop['stem'], 'row': row, 'frames': len(loop['phases'])})
    # the first variation of every exercise is drawn first: all the movements are there to look at before the rest
    json.dump(firsts + others, open(os.path.join(sys.argv[2], 'jobs.json'), 'w', encoding='utf-8'))
    print('variations', len(firsts) + len(others), 'exercises', len(firsts), 'failed', failed)
else:
    result = []
    for row in rows:
        indexes, options = build.combos(table[row])[0]
        result.append(loop_of(row, indexes, options))
    json.dump(result, open(sys.argv[2], 'w', encoding='utf-8'))
    print('exercises', len(result), 'failed', failed)
