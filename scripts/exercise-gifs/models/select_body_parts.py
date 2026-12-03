"""Choose the muscles and bones of the body from the BodyParts3D 3.0 lists.  python -I select_v3.py <v3 folder> [out file]"""
import collections, sys
src = sys.argv[1]
rows = [line.split('\t') for line in open(src + '/conventional_part_of.txt', encoding='utf-8').read().splitlines()[1:]]
children = collections.defaultdict(list)
name = {}
for pid, pname, cid, cname in rows:
    children[pid.strip('"')].append(cid)
    name[pid.strip('"')], name[cid] = pname, cname
for line in open(src + '/parts_list_e.txt', encoding='utf-8').read().splitlines():
    if '\t' in line:
        fid, label = line.split('\t')[:2]
        name.setdefault(fid, label)
size = {}
for line in open(src + '/stl_sizes.txt', encoding='utf-8').read().splitlines():
    f, s = line.split('\t')
    size[f[:-4]] = int(s)


def below(root):
    seen, stack = set(), [root]
    while stack:
        node = stack.pop()
        if node in seen:
            continue
        seen.add(node)
        stack.extend(children.get(node, []))
    return seen


by_name = collections.defaultdict(list)
for fid, label in name.items():
    by_name[label].append(fid)
if len(sys.argv) < 3:
    for key in ('muscular system', 'musculature', 'skeletal system', 'musculoskeletal system', 'set of muscles', 'muscle organ', 'human body'):
        for fid in by_name.get(key, []):
            leaves = [n for n in below(fid) if n in size]
            print(key, fid, 'nodes', len(below(fid)), 'with files', len(leaves), 'MB', round(sum(size[n] for n in leaves) / 1e6))
    print('top of the tree:', [(name[c], len([n for n in below(c) if n in size])) for c in children[by_name['human body'][0]]])
    print('files with no place in the tree:', len([f for f in size if f not in name]), [f for f in size if f not in name][:10])
    musc = by_name.get('muscular system', by_name.get('musculature', ['']))[0]
    if musc:
        print('muscular system children:', [(name[c], len([n for n in below(c) if n in size]), round(sum(size[n] for n in below(c) if n in size) / 1e6)) for c in children[musc]])
else:
    musc, skel = by_name['muscular system'][0], by_name['skeletal system'][0]
    drop = set()
    for key in ('musculature of head', 'muscle of hand', 'muscle of foot', 'skull', 'skeleton of hand', 'skeleton of foot', 'set of bones of hand', 'set of bones of foot', 'hyoid bone'):
        for fid in by_name.get(key, []):
            drop |= below(fid)
    extra = set()
    for key in ('iliotibial tract', 'linea alba', 'costal cartilage', 'calcaneal tendon', 'patellar ligament', 'inguinal ligament', 'rectus sheath'):
        for fid in by_name.get(key, []):
            extra |= below(fid)
    chosen = {}
    for fid in below(musc) - drop:
        if fid in size:
            chosen[fid] = 'muscle'
    for fid in below(skel) - drop:
        if fid in size:
            chosen.setdefault(fid, 'bone')
    for fid in extra:
        if fid in size:
            chosen.setdefault(fid, 'tissue')
    with open(sys.argv[2], 'w', encoding='utf-8') as out:
        for fid in sorted(chosen):
            out.write('%s\t%s\t%s\t%d\n' % (fid, chosen[fid], name[fid], size[fid]))
    for kind in ('muscle', 'bone', 'tissue'):
        ids = [f for f in chosen if chosen[f] == kind]
        print(kind, len(ids), 'files', round(sum(size[f] for f in ids) / 1e6), 'MB')
    print('dropped keys present:', [k for k in ('musculature of head', 'muscle of hand', 'muscle of foot', 'skull', 'skeleton of hand', 'skeleton of foot') if k in by_name])
    print('tissue:', sorted(name[f] for f in chosen if chosen[f] == 'tissue'))
