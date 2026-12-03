"""Read the BodyParts3D STL files (binary data) and write one light mesh of the chosen parts.

Run isolated, so that nothing next to the data can be imported:
    python -I convert_stl.py <stl folder> <chosen.tsv> <output folder> [cell, mm]
Each part is welded and thinned by clustering its vertices on a grid of `cell` millimetres.
Vertices that face different ways never merge, so the two sides of a thin sheet stay apart.
Output: verts.f32 (metres), tris.i32, tri_part.i32 (row of parts.tsv per triangle), parts.tsv.
"""
import os
import sys

sys.path.append(os.path.join(os.environ['APPDATA'], 'Python', 'Python%d%d' % sys.version_info[:2], 'site-packages'))   # numpy lives in the user site
import numpy as np

source, chosen, target = sys.argv[1], sys.argv[2], sys.argv[3]
cell = float(sys.argv[4]) if len(sys.argv) > 4 else 3.0
os.makedirs(target, exist_ok=True)
record = np.dtype([('normal', '<f4', 3), ('v', '<f4', (3, 3)), ('attr', '<u2')])


def unique_rows(values):
    """Row numbers of the first copies, and for every row the number of its copy."""
    packed = np.ascontiguousarray(values).view(np.dtype((np.void, values.dtype.itemsize * values.shape[1]))).reshape(-1)
    _, first, inverse = np.unique(packed, return_index=True, return_inverse=True)
    return first, inverse.reshape(-1)


verts, tris, tri_part, rows = [], [], [], []
offset = raw_total = 0
for line in open(chosen, encoding='utf-8'):
    fid, kind, name, size = line.rstrip('\n').split('\t')
    data = open(os.path.join(source, fid + '.stl'), 'rb').read()
    count = int(np.frombuffer(data, '<u4', 1, 80)[0])
    if 84 + count * 50 != len(data):
        print('skipped (not a binary STL of the stated size):', fid, name)
        continue
    corners = np.frombuffer(data, record, count, 84)['v'].reshape(-1, 3).astype(np.float64)
    raw_total += count
    # 1. weld the corners that are the same point
    first, same = unique_rows(np.round(corners * 1000.0).astype(np.int64))
    points = corners[first]
    faces = same.reshape(-1, 3)
    # 2. which way every point faces
    a, b, c = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
    face_normal = np.cross(b - a, c - a)
    normal = np.stack([np.bincount(faces.reshape(-1), np.repeat(face_normal[:, k], 3), len(points)) for k in range(3)], 1)
    octant = (normal[:, 0] > 0) * 1 + (normal[:, 1] > 0) * 2 + (normal[:, 2] > 0) * 4
    # 3. cluster on the grid, apart for every facing
    key = np.concatenate([np.round(points / cell).astype(np.int64), octant[:, None].astype(np.int64)], 1)
    first, cluster = unique_rows(key)
    sums = np.stack([np.bincount(cluster, points[:, k], len(first)) for k in range(3)], 1)
    merged = sums / np.bincount(cluster, minlength=len(first))[:, None]
    faces = cluster[faces]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])]
    turn = np.argmin(faces, 1)                                         # the same triangle, started from its smallest corner
    faces = np.stack([faces[np.arange(len(faces)), (turn + k) % 3] for k in range(3)], 1)
    faces = faces[unique_rows(faces.astype(np.int64))[0]]
    verts.append((merged * 0.001).astype(np.float32))
    tris.append((faces + offset).astype(np.int32))
    tri_part.append(np.full(len(faces), len(rows), np.int32))
    low, high = merged.min(0), merged.max(0)
    rows.append('%s\t%s\t%s\t%d\t%d\t%s\t%s' % (fid, kind, name, len(merged), len(faces),
                                             ' '.join('%.1f' % v for v in low), ' '.join('%.1f' % v for v in high)))
    offset += len(merged)

np.concatenate(verts).tofile(os.path.join(target, 'verts.f32'))
np.concatenate(tris).tofile(os.path.join(target, 'tris.i32'))
np.concatenate(tri_part).tofile(os.path.join(target, 'tri_part.i32'))
open(os.path.join(target, 'parts.tsv'), 'w', encoding='utf-8').write('\n'.join(rows) + '\n')
print('parts', len(rows), 'triangles before', raw_total, 'after', sum(len(t) for t in tris), 'vertices', offset)
