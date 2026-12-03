"""Frames of a loop over the card colour of a theme, and the loop as GIF and WebP.
python compose.py sheet <frames dir> <out.png> name name ...       one frame on both themes, to look at
python compose.py loop <frames dir> <solve json> <number> <out dir> <file stem>"""
import json
import os
import sys

from PIL import Image

STAGE = {'light': (255, 255, 255), 'dark': (27, 28, 25)}
FRAME_MS = 85


def on_stage(path, theme):
    picture = Image.open(path).convert('RGBA')
    # the faintest of the shadow on the floor is the noise of the renderer, different in every frame: it is taken off
    alpha = picture.getchannel('A').point(lambda a: a if a >= 250 else max(0, int((a - 14) * 250 / 236)))
    picture.putalpha(alpha)
    back = Image.new('RGBA', picture.size, STAGE[theme] + (255,))
    back.alpha_composite(picture)
    return back.convert('RGB')


def save_gif(frames, path, colours, stage):
    picks = [frames[i * len(frames) // 6] for i in range(6)]
    w, h = frames[0].size
    sample = Image.new('RGB', (w * 3, h * 2))
    for i, frame in enumerate(picks):
        sample.paste(frame, (w * (i % 3), h * (i // 3)))
    palette = sample.quantize(colors=colours, method=Image.MEDIANCUT, dither=Image.Dither.NONE, kmeans=2)
    table = palette.getpalette()[:colours * 3]
    gaps = [max(abs(table[i * 3 + k] - stage[k]) for k in range(3)) for i in range(len(table) // 3)]
    near = gaps.index(min(gaps))
    table[near * 3:near * 3 + 3] = list(stage)            # the stage colour stays exact: the picture sits flush in its card
    palette.putpalette(table)
    out = [frame.quantize(palette=palette, dither=Image.Dither.FLOYDSTEINBERG) for frame in frames]
    out[0].save(path, save_all=True, append_images=out[1:], duration=FRAME_MS, loop=0, optimize=False, disposal=1)


if sys.argv[1] == 'final':
    # python compose.py final <frames dir> <solve json> <stem> <out dir>: the two files the app shows, <stem>-light.webp and <stem>-dark.webp
    folder, solved, stem, out_dir = sys.argv[2], json.load(open(sys.argv[3])), sys.argv[4], sys.argv[5]
    os.makedirs(out_dir, exist_ok=True)
    sizes = []
    for theme in ('light', 'dark'):
        drawn = {index: on_stage(os.path.join(folder, '%s-f%02d.png' % (stem, index)), theme) for index in sorted(set(solved['first']))}
        frames = [drawn[index] for index in solved['first']]
        path = os.path.join(out_dir, '%s-%s.webp' % (stem, theme))
        if len(drawn) == 1:
            frames[0].save(path + '.part', 'WEBP', quality=88, method=4)            # a hold: one picture, nothing moves
        else:
            frames[0].save(path + '.part', 'WEBP', save_all=True, append_images=frames[1:], duration=FRAME_MS, loop=0, quality=80, method=4)
        os.replace(path + '.part', path)
        sizes.append(os.path.getsize(path) // 1024)
    print('COMPOSED', stem, sizes[0], sizes[1], 'KB')
elif sys.argv[1] == 'sheet':
    folder, out, names = sys.argv[2], sys.argv[3], sys.argv[4:]
    cells = [(on_stage(os.path.join(folder, name), theme)) for theme in ('light', 'dark') for name in names]
    w, h = cells[0].size
    sheet = Image.new('RGB', (w * len(names), h * 2))
    for i, cell in enumerate(cells):
        sheet.paste(cell, (w * (i % len(names)), h * (i // len(names))))
    sheet.save(out)
else:
    folder, solved, number, out_dir, stem = sys.argv[2], json.load(open(sys.argv[3])), int(sys.argv[4]), sys.argv[5], sys.argv[6]
    os.makedirs(out_dir, exist_ok=True)
    for theme in ('light', 'dark'):
        drawn = {index: on_stage(os.path.join(folder, '%03d-f%02d.png' % (number, index)), theme) for index in sorted(set(solved['first']))}
        frames = [drawn[index] for index in solved['first']]
        for colours in (128,):
            path = os.path.join(out_dir, '%s-%s-%d.gif' % (stem, theme, colours))
            save_gif(frames, path, colours, STAGE[theme])
            print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')
        path = os.path.join(out_dir, '%s-%s.webp' % (stem, theme))
        frames[0].save(path, 'WEBP', save_all=True, append_images=frames[1:], duration=FRAME_MS, loop=0, quality=80, method=4)
        print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB')
