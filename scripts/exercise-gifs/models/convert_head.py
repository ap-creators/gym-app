"""Read the ICT Face Model OBJ files (plain text, treated as data) and write flat binary arrays.

Standard library only, so it can run isolated:  python -I convert.py <folder with obj files> <output folder>
Output: verts_<name>.f32 (x y z per vertex), tris.i32 (three vertex indices per triangle),
tri_mat.i32 (material number per triangle), meta.json (counts and material names).
"""
import json
import os
import sys
from array import array

source, target = sys.argv[1], sys.argv[2]
os.makedirs(target, exist_ok=True)


def read(path, with_faces):
    verts, tris, tri_mat, names = array('f'), array('i'), array('i'), []
    current = -1
    with open(path, encoding='utf-8', errors='replace') as handle:
        for line in handle:
            if line.startswith('v '):
                parts = line.split()
                verts.extend((float(parts[1]), float(parts[2]), float(parts[3])))
            elif with_faces and line.startswith('usemtl '):
                name = line.split()[1]
                if name not in names:
                    names.append(name)
                current = names.index(name)
            elif with_faces and line.startswith('f '):
                corners = [int(corner.split('/')[0]) - 1 for corner in line.split()[1:]]
                for k in range(1, len(corners) - 1):               # a fan: quads become two triangles
                    tris.extend((corners[0], corners[k], corners[k + 1]))
                    tri_mat.append(current)
    return verts, tris, tri_mat, names


shapes = sorted(name[:-4] for name in os.listdir(source) if name.endswith('.obj'))
verts, tris, tri_mat, names = read(os.path.join(source, 'generic_neutral_mesh.obj'), True)
count = len(verts) // 3
with open(os.path.join(target, 'tris.i32'), 'wb') as out:
    tris.tofile(out)
with open(os.path.join(target, 'tri_mat.i32'), 'wb') as out:
    tri_mat.tofile(out)
kept = []
for shape in shapes:
    points = verts if shape == 'generic_neutral_mesh' else read(os.path.join(source, shape + '.obj'), False)[0]
    if len(points) // 3 != count:
        print('skipped', shape, 'vertex count', len(points) // 3)
        continue
    with open(os.path.join(target, 'verts_%s.f32' % shape), 'wb') as out:
        points.tofile(out)
    kept.append(shape)
with open(os.path.join(target, 'meta.json'), 'w', encoding='utf-8') as out:
    json.dump({'vertices': count, 'triangles': len(tris) // 3, 'materials': names, 'shapes': kept}, out, indent=1)
print('vertices', count, 'triangles', len(tris) // 3, 'materials', names, 'shapes', len(kept))
