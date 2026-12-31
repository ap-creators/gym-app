"""Builds the exercise GIFs from the legs sheet.

  python build.py --out <dir>            every exercise, every variation, both themes
  python build.py --out <dir> --rows 2 7 only these sheet rows
  python build.py --sheet <png> --rows 2 7 [--all] [--theme light]   contact sheet for checking poses
  python build.py --manifest <js file>   the list of rows and their variation axes for the app

Files that are already in <dir> are kept, so a stopped build goes on from where it was.
"""
import itertools
import json
import os
import sys
import time
from pathlib import Path
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from PIL import Image, ImageDraw
import render3d as r3
from catalog import CLIPS, SHEETS, PREFIX, WORDS, stem

DATA = os.path.join(HERE, '..', '..', 'data', 'exercise-catalog')
SOURCE = os.path.join(DATA, 'rebuilt-legs-from-sheet.json')
SOURCES = {'legs': None, 'chest': os.path.join(DATA, 'rebuilt-chest-from-sheet.json'),
           'back': os.path.join(DATA, 'rebuilt-back-from-sheet.json')}     # None: SOURCE
FRAMES = 28
WORKERS = 5               # more do not help: the frames are bound by memory, not by the number of cores
STILLS = (0.0, 0.25, 0.46)
FORMAT = 'webp'           # of the files and of the manifest: 'gif' or 'webp'


def frame_count(row, sheet='legs'):
    """Clips with two repetitions in one loop (walking lunges) get more frames."""
    spec = SHEETS[sheet][row]
    return spec[3] if len(spec) > 3 else FRAMES


def view(spec, options):
    """(yaw, camera elevation or None) of a catalogue entry for these options."""
    yaw = spec[2](options) if callable(spec[2]) else spec[2]
    return (yaw[0], yaw[1]) if isinstance(yaw, tuple) else (yaw, None)


def exercises(sheet='legs', source=None):
    with open(source or SOURCES[sheet] or SOURCE, encoding='utf-8') as file:
        return {item['source_row']: item for item in json.load(file)['exercises']}


def combos(exercise):
    """[(option indexes, {axis label: option label})] for every combination of the axes."""
    axes = exercise.get('variation_axes') or []
    result = []
    for indexes in itertools.product(*[range(len(axis['options'])) for axis in axes]):
        result.append((indexes, {axis['label']: axis['options'][i]['label'] for axis, i in zip(axes, indexes)}))
    return result


def file_name(row, indexes, theme):
    return stem('legs', row, indexes) + '-' + theme + '.' + FORMAT


class Clip:
    """One exercise in one variation: its scenes and the view that holds the whole loop."""
    def __init__(self, exercise, options):
        self.function, self.kwargs, yaw = CLIPS[exercise['source_row']][:3]
        self.options, self.count = options, frame_count(exercise['source_row'])
        self.muscles = {r3.MUSCLE_TAGS[tag]: (1 if index == 0 else 2) for index, tag in enumerate(exercise['muscle_tags'])}
        self.camera = r3.Camera(yaw(options) if callable(yaw) else yaw)
        samples = sorted(set(STILLS) | {k / 10 for k in range(10)})
        self.camera.fit([self.scene(t) for t in samples])

    def scene(self, t):
        scene = r3.Scene(self.camera, None, self.muscles)
        self.function(scene, t, self.options, **self.kwargs)
        return scene

    def frames(self, times, themes):
        """{theme: [picture for every time]}; moments of the loop that look the same are drawn once."""
        drawn, result = {}, {theme: [] for theme in themes}
        for t in times:
            scene = self.scene(t)
            mark = tuple(round(value, 5) for centre, radius in scene.spheres() for value in (*centre, radius))
            if mark not in drawn:
                layers = scene.layers()
                drawn[mark] = [scene.render(r3.THEMES[theme], layers) for theme in themes]
            for theme, picture in zip(themes, drawn[mark]):
                result[theme].append(picture)
        return result


def render_axes():
    """Keep the original file coordinates even where the live catalogue has changed."""
    rows = {}
    for sheet in ('legs', 'chest', 'back', 'arms', 'shoulders'):
        source = Path(DATA) / ('rebuilt-' + sheet + '-from-sheet.json')
        table = exercises(sheet, source)
        if sheet == 'back':
            # The retired duplicate remains playable in saved sessions (#189).
            table[29] = {'variation_axes': []}
        for row, item in sorted(table.items()):
            if sheet == 'shoulders' and row in (4, 11, 16, 25):
                continue  # merged exercises, without their own render keys
            key = ('' if sheet == 'legs' else sheet + '-') + str(row)
            axes = [[axis['label'], [opt['label'] for opt in axis['options']]] for axis in item.get('variation_axes') or []]
            if key == '12':
                axes = [a for a in axes if a[0] != 'Оборудование']
            if key in ('back-26', 'back-27', 'back-28'):
                widths = ['узкий', 'средний', 'широкий'] if row == 27 else ['средний', 'широкий']
                axes = [['Ширина хвата', widths], ['Количество рук', ['две', 'одна']]]
            if key == 'back-29':
                axes = [['Хват', ['прямой', 'параллельный']], ['Количество рук', ['две', 'одна']]]
            if key == 'back-31':
                axes = [a for a in axes if a[0] != 'Хват']
            rows[key] = axes
        if sheet == 'legs':
            rows['115'] = [['Рабочие ноги', ['две', 'одна']], ['Положение стоп', ['носки внутрь', 'параллельно', 'носки наружу']]]
            rows['12-machine'] = rows['12']
    # #366: an additional apparatus or angle must not renumber earlier media.
    rows['chest-70'] = [['Количество рук', ['две', 'одна']], ['Хват', ['прямой', 'параллельный']]]
    for row in (18, 19, 20):
        rows[str(row) + '-kettlebell'] = []
    for key in ('chest-47-smith', 'chest-48-platform', 'chest-49-platform', 'chest-50-parallettes',
                'chest-51-straps', 'back-31-parallel', 'back-28-block',
                'shoulders-15-upright', 'shoulders-18-upright', 'shoulders-20-upright'):
        rows[key] = rows[key.rsplit('-', 1)[0]]
    rows['back-26-block'] = [['Ширина хвата', ['широкий']]]
    rows['back-27-block'] = [['Ширина хвата', ['узкий', 'широкий']]]
    rows['shoulders-23-single'] = [['Хват', ['прямой', 'параллельный']]]
    return rows


def write_manifest(path):
    rows = render_axes()
    media = Path(HERE).parents[1] / 'public' / 'assets' / 'exercise-animations'
    def stems(theme):
        suffix = '-' + theme + '.' + FORMAT
        return {file.name[:-len(suffix)] for file in media.glob('*' + suffix)}
    available = stems('light')
    if not available or available != stems('dark'):
        raise ValueError('Missing files or unmatched animation themes')
    lines = ['// Written by `python scripts/exercise-gifs/build.py --manifest <this file>`: do not edit by hand.',
             '// Render key (the row of the sheet a clip was drawn from; legs: "2", other sheets with their prefix: "chest-2")',
             '// -> the variation axes it was drawn with [label, option labels], in the order of the file names.',
             "export const EXERCISE_ANIMATION_FORMAT = '%s';" % FORMAT,
             'export const EXERCISE_ANIMATIONS = ' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';', '']
    lines += ['// Verified shipped render coordinates (both themes). A drawn combination is not',
              '// necessarily shipped; never generate a URL to a nonexistent file.',
              'export const EXERCISE_ANIMATION_AVAILABLE = new Set(' + json.dumps(sorted(available), separators=(',', ':')) + ');', '']
    with open(path, 'w', encoding='utf-8', newline=chr(10)) as file:
        file.write(chr(10).join(lines))


def build_one(job):
    exercise, indexes, options, out_dir = job
    themes = list(r3.THEMES)
    paths = [os.path.join(out_dir, file_name(exercise['source_row'], indexes, theme)) for theme in themes]
    if all(os.path.exists(path) for path in paths):
        return sum(os.path.getsize(path) for path in paths)
    clip = Clip(exercise, options)
    frames = clip.frames([i / clip.count for i in range(clip.count)], themes)
    for theme, path in zip(themes, paths):
        palette = r3.THEMES[theme]
        if FORMAT == 'gif':
            r3.save_gif(frames[theme], path + '.part', colours=128, keep=(palette['stage'], palette['floor']))
        else:
            frames[theme][0].save(path + '.part', 'WEBP', save_all=True, append_images=frames[theme][1:], duration=85, loop=0, quality=80, method=6)
        os.replace(path + '.part', path)
    return sum(os.path.getsize(path) for path in paths)


def stills_of(job):
    exercise, indexes, options, theme = job
    row = exercise['source_row']
    try:
        stills = Clip(exercise, options).frames(STILLS, [theme])[theme]
    except Exception:                               # a broken exercise must not hide the rest of the sheet
        import traceback
        return row, indexes, None, traceback.format_exc()
    return row, indexes, stills, None


def contact_sheet(path, rows, every, theme, cell_width=360):
    table = exercises()
    jobs = []
    for row in rows:
        variants = combos(table[row])
        jobs += [(table[row], indexes, options, theme) for indexes, options in (variants if every else variants[:1])]
    with Pool(min(WORKERS, len(jobs))) as pool:
        done = pool.map(stills_of, jobs, chunksize=1)
    cell_height = cell_width * r3.HEIGHT // r3.WIDTH
    columns = 1 if len(done) < 4 else 2
    sheet = Image.new('RGB', (cell_width * 3 * columns, cell_height * ((len(done) + columns - 1) // columns)), r3.THEMES[theme]['stage'])
    draw = ImageDraw.Draw(sheet)
    for i, (row, indexes, stills, error) in enumerate(done):
        left, top = cell_width * 3 * (i % columns), cell_height * (i // columns)
        if error:
            print('row', row, indexes, error)
        else:
            for k, still in enumerate(stills):
                sheet.paste(still.resize((cell_width, cell_height), Image.LANCZOS), (left + cell_width * k, top))
        # the number the owner sees: exercises are counted from the first row of the sheet
        label = str(row - 1) + (' (' + '-'.join(str(i) for i in indexes) + ')' if every and indexes else '')
        draw.text((left + 6, top + 4), label, fill=(255, 80, 80), font_size=22)
    sheet.save(path)


def main(argv):
    rows = sorted(CLIPS)
    if '--rows' in argv:
        rows = []
        for value in argv[argv.index('--rows') + 1:]:
            if not value.isdigit():
                break
            rows.append(int(value))
    started = time.time()
    if '--manifest' in argv:
        return write_manifest(argv[argv.index('--manifest') + 1])
    if '--sheet' in argv:
        theme = argv[argv.index('--theme') + 1] if '--theme' in argv else 'dark'
        width = int(argv[argv.index('--width') + 1]) if '--width' in argv else 360
        contact_sheet(argv[argv.index('--sheet') + 1], rows, '--all' in argv, theme, width)
        return print('sheet', round(time.time() - started), 's')
    out_dir = argv[argv.index('--out') + 1]
    os.makedirs(out_dir, exist_ok=True)
    table = exercises()
    jobs = [(table[row], indexes, options, out_dir) for row in rows for indexes, options in combos(table[row])]
    with Pool(min(WORKERS, len(jobs))) as pool:
        sizes = pool.map(build_one, jobs, chunksize=1)
    print(len(sizes) * 2, 'files,', round(sum(sizes) / 1e6, 1), 'MB,', round(time.time() - started), 's')


if __name__ == '__main__':
    main(sys.argv[1:])
