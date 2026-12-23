"""Shared pieces of the exercise definitions: sheet options, grips and loads."""
import math
import os

from rig import add, sub, mul, norm, length, perpendicular, ARM, SIDES, TRUNK
from render3d import Chain

# «Отягощение» option label -> load key.
LOADS = {
    'штанга': 'bar', 'гиря': 'kb', 'гантели': 'db', 'гантель': 'db1', 'гиря или гантели': 'db',
    'без отягощения': 'none', 'пояс с блином': 'belt', 'трап-гриф': 'trap', 'резинка': 'band', 'диск': 'plate',
}
STANCE = {'шире плеч': (0.30, 28.0), 'на ширине плеч': (0.19, 12.0)}


def load_of(o, default):
    return LOADS[o['Отягощение']] if 'Отягощение' in o else default


def stance(o, default='на ширине плеч'):
    """(half width, toe-out) from «Постановка ног» and «Направление стоп»."""
    half, toe = STANCE[o.get('Постановка ног', default)]
    if 'Направление стоп' in o:
        toe = {'параллельно': 0.0, 'носки наружу': 32.0}[o['Направление стоп']]
    return half, toe


def heel_rise(o):
    return {'на полу': 0.0, 'на возвышении': 0.05}[o.get('Пятки', 'на полу')]


def grip(centre, spread, pole=None, back=None):
    """Both hands on something centred at `centre`, `spread` to each side.
    `back`: where the backs of the hands face when the fingers close round a bar that runs across."""
    arms = {}
    for side, sign in SIDES:
        arms[side] = {'hand': add(centre, (0.0, 0.0, sign * spread))}
        if pole:
            arms[side]['pole'] = pole(sign)
        if back:
            arms[side]['grip'] = ((0.0, 0.0, 1.0), back)
    return arms


def hang(body, x, spread, reach=0.97):
    """Hand points for straight arms that hold something at world x, below the shoulders."""
    points = {}
    # The hands hang either side of the body, wherever the body is: in a side lunge the hips go half a metre off the middle
    # line, and hands left either side of that line would be out of the reach of one arm.
    middle = 0.5 * (body.shoulder(1.0)[2] + body.shoulder(-1.0)[2])
    if abs(middle) < 1e-9:
        middle = 0.0
    for side, sign in SIDES:
        shoulder = body.shoulder(sign)
        dz = spread - abs(shoulder[2] - middle)
        drop = math.sqrt(max(0.01, (ARM * reach) ** 2 - (x - shoulder[0]) ** 2 - dz * dz))
        points[side] = (x, shoulder[1] - drop, middle + sign * spread)
    return points


def arms_of(points, pole=None, hold=None):
    """`hold(sign)` = (axis of the handle, where the back of the hand faces) closes the fingers round a handle."""
    arms = {side: ({'hand': points[side], 'pole': pole(sign)} if pole else {'hand': points[side]}) for side, sign in SIDES}
    if hold:
        for side, sign in SIDES:
            arms[side]['grip'] = hold(sign)
    return arms


def weight_stack(s, x, z, lift=0.0, height=1.3, wide=(1.0, 0.0, 0.0), cable_to=None, low=0.1):
    """A selectorised weight stack in its tower: separate plates threaded on two guide rods, the top ones lifted by
    `lift` on the cable; the selector pin, the pulley on top and, with `cable_to`, the cable that runs from the top
    pulley down the tower, under a pulley at height `low` and on to the moving part of the machine."""
    frame = s.fresh()
    thin = (-wide[2], 0.0, wide[0])
    at = lambda along, y, out=0.0: (x + wide[0] * along + thin[0] * out, y, z + wide[2] * along + thin[2] * out)
    for off in (-0.17, 0.17):
        s.beam(at(off, 0.0), at(off, height), 0.045, mat='frame', obj=frame)
        s.tube(at(off * 0.44, 0.06), at(off * 0.44, height), 0.008, 'steel', obj=frame)                 # guide rod
    s.beam(at(-0.17, height), at(0.17, height), 0.05, mat='frame', obj=frame)
    s.beam(at(-0.27, 0.03), at(0.27, 0.03), 0.13, depth=0.05, mat='frame', obj=frame)
    plate, gap, count, picked = 0.031, 0.006, 12, 4
    for k in range(count):
        y = 0.075 + (plate + gap) * k + plate / 2 + (lift if k >= count - picked else 0.0)
        s.block(at(0.0, y), (mul(wide, 0.115), (0.0, plate / 2, 0.0), mul(thin, 0.042)), 'stack', 0.004, obj=frame)
    top = 0.075 + (plate + gap) * count + lift
    pin = 0.075 + (plate + gap) * (count - picked) + plate / 2 + lift
    s.tube(at(0.0, pin, 0.04), at(0.0, pin, 0.085), 0.006, 'steel', obj=frame)                           # selector pin
    s.tube(at(0.0, 0.08), at(0.0, top), 0.011, 'knurl', obj=frame)                                       # the rod the pin goes through
    s.block(at(0.0, top + 0.012), (mul(wide, 0.07), (0.0, 0.012, 0.0), mul(thin, 0.03)), 'prop', 0.003, obj=frame)
    wheel = lambda where: s.tube(add(where, mul(thin, -0.012)), add(where, mul(thin, 0.012)), 0.042, 'prop', obj=frame)
    crown = at(0.0, height - 0.075)
    s.tube(at(0.0, top + 0.024), add(crown, (0.0, -0.04, 0.0)), 0.0035, 'knurl', obj=frame)              # the cable up from the stack
    wheel(crown)
    if cable_to:
        side = 1.0 if (cable_to[0] - x) * wide[0] + (cable_to[2] - z) * wide[2] >= 0 else -1.0
        over, under = at(side * 0.21, height - 0.075), at(side * 0.21, low)
        wheel(over)
        wheel(under)
        if low > 0.2:                                                                                    # a high pulley stands on a bracket of the tower
            s.beam(at(side * 0.17, low), under, 0.03, mat='frame', obj=frame)
        s.tube(add(crown, (0.0, 0.04, 0.0)), add(over, (0.0, 0.04, 0.0)), 0.0035, 'knurl', obj=frame)
        s.tube(add(over, mul(wide, side * 0.04)), add(under, mul(wide, side * 0.04)), 0.0035, 'knurl', obj=frame)
        s.rod(add(under, (0.0, -0.04, 0.0)), cable_to, 0.0035, 'knurl')
    return frame


def hack_machine(s, body, rail=(0.0, 1.0, 0.0), behind=True, cushion=True, top=1.85, off=0.3):
    """A hack machine round the athlete: two rails, and on them a carriage with the shoulder cushions, the back
    (or chest) cushion and two handles. `rail` is the way the carriage slides; the rails stand 0.3 m off the
    shoulders, behind the athlete or in front, so they keep their place while the shoulders move along `rail`.
    Returns the arms that hold the handles."""
    side = -1.0 if behind else 1.0
    across = (rail[1], -rail[0], 0.0)                                  # square to the rails, toward the athlete's front
    shoulders = body.at(TRUNK - 0.045)
    at = lambda up, out=0.0, z=0.0: add(add(shoulders, mul(rail, up)), add(mul(across, out), (0.0, 0.0, z)))
    wide, reach, off = 0.33, off, side * off
    frame, moving = s.fresh(), s.fresh()
    feet_of_rails = []
    for sign in (1.0, -1.0):
        on_rail = at(0.0, off, sign * wide)
        foot = add(on_rail, mul(rail, -on_rail[1] / rail[1]))
        head = add(foot, mul(rail, top / rail[1]))
        feet_of_rails.append(foot)
        s.tube(foot, head, 0.02, 'steel', obj=frame)
        s.beam((foot[0] - side * 0.1, 0.03, foot[2]), (foot[0] - side * (0.65 + reach), 0.03, foot[2]), 0.06, mat='frame', obj=frame)     # floor skid under the athlete
        if abs(rail[0]) > 0.2:
            s.beam(head, (head[0], 0.0, head[2]), 0.05, mat='frame', obj=frame)                                               # leaning rails stand on a post
            s.beam((foot[0], 0.03, foot[2]), (head[0], 0.03, head[2]), 0.06, mat='frame', obj=frame)
        s.tube(add(foot, mul(rail, 0.2 / rail[1])), add(foot, mul(rail, 0.27 / rail[1])), 0.034, 'pad', obj=frame)                # rubber stop
        if abs(rail[0]) <= 0.2:                                                                                               # upright rails are braced from behind
            s.beam(add(foot, mul(rail, 1.25 / rail[1])), (foot[0] + side * 0.6, 0.03, foot[2]), 0.045, mat='frame', obj=frame)
            s.beam((foot[0], 0.03, foot[2]), (foot[0] + side * 0.66, 0.03, foot[2]), 0.06, mat='frame', obj=frame)
        # the carriage: two sleeves on every rail
        for up in (0.03, -0.36):
            s.tube(at(up - 0.07, off, sign * wide), at(up + 0.07, off, sign * wide), 0.036, 'prop', obj=moving)
        # the plates hang on a horn on each side of the carriage
        horn = at(-0.2, off + side * 0.05, sign * (wide + 0.03))
        s.tube(horn, add(horn, (0.0, 0.0, sign * 0.24)), 0.024, 'steel', obj=moving)
        s.beam(at(-0.2, off, sign * wide), horn, 0.04, up=rail, mat='prop', obj=moving)
        for out in (0.1, 0.16):
            s.disc(add(horn, (0.0, 0.0, sign * out)), (0, 0, 1), 0.19)
        s.beam(at(0.03, off, sign * wide), at(-0.36, off, sign * wide), 0.035, up=across, mat='prop', obj=moving)
        # shoulder cushion on an arm from the carriage
        s.shapes.append(Chain([(at(0.09, -side * 0.1, sign * 0.17), 0.05), (at(0.09, side * 0.09, sign * 0.17), 0.05)], 'pad', moving))
        s.beam(at(0.09, side * 0.1, sign * 0.17), at(0.03, off, sign * 0.17), 0.03, up=rail, mat='prop', obj=moving)
    for end in (0, 1):
        level = (0.03, -0.36)[end]
        s.beam(at(level, off, wide), at(level, off, -wide), 0.04, up=rail, mat='prop', obj=moving)
    s.beam(feet_of_rails[0], feet_of_rails[1], 0.06, mat='frame', obj=frame)
    top_ends = [add(foot, mul(rail, top / rail[1])) for foot in feet_of_rails]
    s.beam(top_ends[0], top_ends[1], 0.05, mat='frame', obj=frame)
    if cushion:
        if behind:      # a long cushion under the back
            low, high, half = at(-0.42, side * 0.15), at(-0.05, side * 0.15), 0.17
        else:           # a small cushion against the chest, clear of the shoulders and the belly
            low, high, half = at(-0.3, side * 0.155), at(-0.12, side * 0.155), 0.12
        s.slab([add(p, (0.0, 0.0, z)) for p in (low, high) for z in (half, -half)], 'pad', 0.03)
        for up in (-0.36, -0.14 if not behind else -0.1):
            for sign in (1.0, -1.0):
                s.beam(at(up, side * 0.18, sign * 0.09), at(up if not behind or up < -0.2 else 0.03, off, sign * 0.09), 0.025, up=rail, mat='prop', obj=moving)
    # handles: upright grips in front of the shoulders, on arms from the shoulder cushions
    arms = {}
    for name, sign in SIDES:
        grip_at = at(-0.05, 0.16 if behind else 0.12, sign * 0.27)
        s.tube(add(grip_at, mul(rail, -0.07)), add(grip_at, mul(rail, 0.07)), 0.014, 'knurl', obj=moving)
        s.beam(add(grip_at, mul(rail, 0.07)), at(0.09, -side * 0.1 if behind else side * 0.09, sign * 0.2), 0.02, up=rail, mat='prop', obj=moving)
        arms[name] = {'hand': grip_at, 'pole': (0.2, -1.0, sign * 0.7), 'grip': (rail, (0.0, 0.0, sign))}
    return arms


def shoulder_sled(s, body, behind=True, rail_x=None, top=1.85, off=0.3):
    """Shoulder cushions on a carriage that slides on two upright rails, as in a hack machine; returns the arms.
    `off`: how far the rails stand from the shoulders (further for a lunge, where a foot steps toward them)."""
    arms = hack_machine(s, body, (0.0, 1.0, 0.0), behind, cushion=False, top=top, off=off)
    span = sorted((body.at(TRUNK - 0.045)[0] + (-off if behind else off), body.at(TRUNK - 0.045)[0] + (0.75 if behind else -0.75)))
    s.box((span[0] - 0.1, 0.0, -0.42), (span[1], 0.02, 0.42), 'prop')
    return arms


RACK_SPREAD = float(os.environ.get('RACK_SPREAD', 0.285))


def rack(body, bar, share=1.0, spread=RACK_SPREAD, drop=0.45):
    """A bar that lies on the front of the shoulders, the way a weightlifter holds it: the fists closed round it from below
    just outside the shoulders, the palms up, the wrists bent back, the elbows straight in front of the hands and as high
    as the wrists let them. The forearm goes straight back from the elbow to the hand, over the upper arm; it does not
    lean out to the side. The script that poses the model does the rest on the model itself (the keys `rack` and `rest`):
    it lays the bar on the model's shoulders, which are not where the shoulders of this figure are, so that the bar only
    touches them, and puts the elbow as far to the side as the wrist is."""
    arms = {}
    for side, sign in SIDES:
        arms[side] = {'hand': add(bar, (0.0, 0.0, sign * spread)),
                      'pole': add(body.front, mul(body.spine, -drop)),
                      'grip': ((0.0, 0.0, 1.0), mul(body.spine, -1.0)),
                      'rack': 1.0, 'rest': bar}
    return arms


def bosu_top(r):
    """Height of the dome of a BOSU at `r` metres from its middle: the feet stand on it, not above it."""
    return 0.035 + 0.155 * math.sqrt(max(0.0, 1.0 - (r / 0.3) ** 2)) - 0.012


def link_chain(s, a, b, link=0.046):
    """A taut chain from a to b: oval links, every other one turned a quarter about the line of the chain."""
    way = sub(b, a)
    line, size = norm(way), length(way)
    count = max(2, round(size / (link * 0.74)))
    step, half, obj = size / count, link / 2 - 0.004, s.fresh()
    flat = (0.0, 0.0, 1.0)
    for k in range(count):
        centre, out = add(a, mul(line, step * (k + 0.5))), mul(flat if k % 2 else perpendicular((1.0, 0.0, 0.0), line), 0.0105)
        corners = [add(add(centre, mul(line, u * half)), mul(out, v)) for u, v in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        for p, q in zip(corners, corners[1:] + corners[:1]):
            s.tube(p, q, 0.005, 'steel', obj=obj)


# The lever belt squat (row 12, «тренажёр»), after the plate-loaded machine of the owner's photo. All in metres.
BELT_BASE = 0.12               # the top of the two foot plates over the floor
BELT_HINGE = (1.42, 0.55)      # the axle of the lever between the uprights of the tower
BELT_LEVER = 1.30              # from the axle to the hole the chain hangs in
BELT_CHAIN = 0.42              # from the ring of the belt to that hole
BELT_HANDLE = (0.46, 1.14)     # the upper crossbar of the frame in front of the athlete: the hands are on it
BELT_HORN = (0.46, -0.07)      # the bar with the plates on the lever: this far from the axle, this far under the line of the lever


def belt_ring(s, body):
    """A flat strap around the top of the shorts. The model's waist is forward of the hip joint."""
    strap, points = s.fresh(), []
    for i in range(32):
        ahead, side = math.cos(i * math.pi / 16), math.sin(i * math.pi / 16)
        # A rounded rectangle follows the sides and the small of the back in both stances.
        points.append(body.at(0.101 - 0.007 * ahead, 0.041 + 0.12 * ahead * (1 + 0.24 * side ** 2),
                              0.17 * side * (1 + 0.18 * ahead ** 2)))
    for a, b in zip(points, points[1:] + points[:1]):
        overlap = mul(norm(sub(b, a)), 0.002)
        s.beam(sub(a, overlap), add(b, overlap), 0.017, depth=0.068, up=body.spine, mat='pad', round=0.002, obj=strap)
    return body.at(0.085, 0.178)


def belt_lever(ring):
    """Where the hole at the end of the lever is when the chain from `ring` is taut: the lever is rigid and only turns about
    its axle, the chain keeps its length, so the hole is where the two circles meet (the lower of the two points)."""
    dx, dy = BELT_HINGE[0] - ring[0], BELT_HINGE[1] - ring[1]
    far = math.hypot(dx, dy)
    along = (BELT_CHAIN ** 2 - BELT_LEVER ** 2 + far ** 2) / (2 * far)
    off = math.sqrt(BELT_CHAIN ** 2 - along ** 2)
    ux, uy = dx / far, dy / far
    return min(((ring[0] + along * ux + k * off * uy, ring[1] + along * uy - k * off * ux, 0.0) for k in (1.0, -1.0)), key=lambda p: p[1])


def belt_squat_machine(s, body):
    """The lever belt squat round the athlete, who stands on it facing its tower: two foot plates with a slot between them, a
    frame with crossbars at two heights in front, the tower with the axle, and the lever that comes from the axle between
    the posts of the frame and between the legs to the chain of the belt. Only the lever moves, about its axle."""
    (hx, hy), top = BELT_HINGE, 1.42
    frame, lever = s.fresh(), s.fresh()
    # the foot plates and the base
    for sign in (1.0, -1.0):
        s.box((-0.27, BELT_BASE - 0.022, sign * 0.075) if sign > 0 else (-0.27, BELT_BASE - 0.022, -0.47),
              (0.36, BELT_BASE, 0.47) if sign > 0 else (0.36, BELT_BASE, -0.075))
        s.beam((0.3, 0.05, sign * 0.36), (hx + 0.08, 0.05, sign * 0.36), 0.06, mat='frame', obj=frame)          # side rails
        for x in (-0.2, hx):
            s.tube((x, 0.0, sign * 0.36), (x, 0.02, sign * 0.36), 0.05, 'pad', obj=frame)                       # rubber feet
    for x in (-0.2, 0.3, hx):
        s.beam((x, 0.055, -0.39), (x, 0.055, 0.39), 0.06, depth=0.09, mat='frame', obj=frame)
    s.beam((-0.24, 0.055, 0.0), (hx, 0.055, 0.0), 0.08, depth=0.06, mat='frame', obj=frame)                     # along the slot
    # the tower: two uprights joined by an arch, a column in the middle behind the axle, short pegs for spare plates
    for sign in (1.0, -1.0):
        arch = [(hx, 0.05, sign * 0.36), (hx, 1.16, sign * 0.36), (hx, 1.33, sign * 0.29), (hx, top, sign * 0.15), (hx, top, 0.0)]
        for a, b in zip(arch, arch[1:]):
            s.beam(a, b, 0.055, up=(1.0, 0.0, 0.0), depth=0.07, mat='frame', obj=frame)
        for y in (0.33, 1.08):
            s.tube((hx + 0.02, y, sign * 0.38), (hx + 0.02, y, sign * 0.52), 0.021, 'pad', obj=frame)
        s.tube((hx, hy, sign * 0.27), (hx, hy, sign * 0.335), 0.042, 'prop', obj=frame)                         # bearings
    s.beam((hx + 0.07, 0.05, 0.0), (hx + 0.07, top, 0.0), 0.1, up=(1.0, 0.0, 0.0), depth=0.05, mat='frame', obj=frame)
    # the frame of the handles: two posts, one on each side of the lever, with crossbars at two heights
    bx, by = BELT_HANDLE
    s.beam((bx - 0.03, 0.055, -0.36), (bx - 0.03, 0.055, 0.36), 0.06, mat='frame', obj=frame)
    for sign in (1.0, -1.0):
        post = [(bx - 0.03, 0.08, sign * 0.085), (bx - 0.05, 0.72, sign * 0.085), (bx, by, sign * 0.085)]
        for a, b in zip(post, post[1:]):
            s.beam(a, b, 0.04, up=(1.0, 0.0, 0.0), depth=0.05, mat='frame', obj=frame)
    for x, y in (BELT_HANDLE, (bx - 0.026, by - 0.24)):
        s.tube((x, y, -0.12), (x, y, 0.12), 0.024, 'frame', obj=frame)
        for sign in (1.0, -1.0):
            s.tube((x, y, sign * 0.12), (x, y, sign * 0.335), 0.0165, 'pad', obj=frame)                         # the grips
            s.tube((x, y, sign * 0.335), (x, y, sign * 0.352), 0.022, 'steel', obj=frame)
    # the belt, the chain and the lever
    ring = belt_ring(s, body)
    s.tube(add(ring, (0.0, 0.0, -0.03)), add(ring, (0.0, 0.0, 0.03)), 0.009, 'steel')
    for sign in (1.0, -1.0):
        s.tube(body.at(0.1, 0.16, sign * 0.035), add(ring, (0.0, 0.0, sign * 0.026)), 0.009, 'pad')             # the straps to the ring
    end = belt_lever(ring)
    link_chain(s, ring, end)
    u = norm((end[0] - hx, end[1] - hy, 0.0))                          # from the axle to the hole
    n = (u[1], -u[0], 0.0)                                             # square to it, up
    at = lambda out, up=0.0, z=0.0: (hx + u[0] * out + n[0] * up, hy + u[1] * out + n[1] * up, z)
    out, drop = BELT_HORN
    s.beam(at(BELT_LEVER - 0.2), at(BELT_LEVER + 0.02), 0.012, up=n, depth=0.05, mat='steel', obj=lever)        # the flat end with the hole
    s.tube(at(out, drop), at(BELT_LEVER - 0.16), 0.032, 'prop', obj=lever)
    s.tube(at(out, drop, -0.3), at(out, drop, 0.3), 0.03, 'prop', obj=lever)
    s.tube(at(0.0, 0.0, -0.33), at(0.0, 0.0, 0.33), 0.02, 'steel', obj=lever)                                   # the axle
    for sign in (1.0, -1.0):
        s.tube(at(0.0, 0.0, sign * 0.25), at(out, drop, sign * 0.25), 0.028, 'prop', obj=lever)
        s.tube(at(out, drop, sign * 0.3), at(out, drop, sign * 0.54), 0.024, 'steel', obj=lever)                # the horns
        s.disc(at(out, drop, sign * 0.38), (0.0, 0.0, 1.0), 0.2)
    return end


def carry(s, body, load, x=None, spread=None, hands=None):
    """Put the load into the scene and return the arms that hold it.

    `x` is the world x of a hanging load (bar in front of the legs and so on).
    `hands` is the sheet's «Хват» for a bar that hangs in the hands: «Прямой хват» both hands from above, «Разнохват» one
    from above and one from below, «Параллельный» the palms toward each other (on handles that run forward).
    """
    if load in ('bar_back', 'smith_back'):
        bar = body.at(0.47, -0.085)
        (s.smith if load == 'smith_back' else s.barbell)(bar)
        return grip(bar, 0.37, lambda sign: (-0.5, -1.0, sign * 0.25), mul(body.front, -1.0))
    if load == 'bar_front':
        # The bar lies on the front of the shoulders, by the throat; the hands hold it there from below, the elbows up in front.
        bar = body.at(0.535, 0.085)
        s.barbell(bar)
        return rack(body, bar)
    if load == 'reach':
        arms = arms_of({side: add(body.shoulder(sign), (0.545, 0.0, -sign * 0.04)) for side, sign in SIDES})
        for side in arms:
            arms[side]['palm'] = (0.0, -1.0, 0.0)          # arms held out in front, palms down
        return arms
    if load == 'hips':
        return arms_of({side: body.at(0.07, 0.03, sign * 0.17) for side, sign in SIDES}, lambda sign: (-0.8, 0.2, sign))
    if load in ('goblet_kb', 'goblet_db', 'plate'):
        centre = body.at(0.33, 0.2)
        if load == 'goblet_kb':
            s.kettlebell(add(centre, (0.0, 0.12, 0.0)), bias=0.3)
        elif load == 'goblet_db':
            s.dumbbell(centre, (0.0, 1.0, 0.0), bias=0.3)
        else:
            s.disc(add(centre, mul(body.front, 0.02)), body.front, 0.17, bias=0.3, thick=0.04)
        if load == 'goblet_kb':        # the hands close round the horns of the handle
            arms = grip(add(centre, (0.0, 0.075, 0.0)), 0.056, lambda sign: (0.1, -1.0, sign * 0.9))
            for side, sign in SIDES:
                arms[side]['grip'] = ((0.0, 1.0, 0.0), (0.0, 0.0, sign))
            return arms
        return grip(centre, 0.075 if load == 'goblet_db' else 0.175, lambda sign: (0.1, -1.0, sign * 0.9))        # open hands on its sides
    if load in ('bar_hang', 'smith_hang', 'kb_hang', 'trap', 'db', 'band', 'lever', 'bar_behind'):
        x = body.shoulder(1.0)[0] + 0.02 if x is None else x
        spread = spread or {'bar_hang': 0.26, 'smith_hang': 0.26, 'bar_behind': 0.26, 'kb_hang': 0.056, 'trap': 0.31, 'db': 0.29, 'band': 0.2, 'lever': 0.3}[load]
        points = hang(body, x, spread, 0.9 if load == 'kb_hang' else 0.97)
        centre = (x, points['r'][1], 0.5 * (points['r'][2] + points['l'][2]))
        if load in ('bar_hang', 'bar_behind'):
            s.barbell(centre)
        elif load == 'smith_hang':
            s.smith(centre)
        elif load == 'kb_hang':
            s.kettlebell(centre, bias=0.25)
        elif load == 'db':
            for side, sign in SIDES:
                s.dumbbell(points[side], bias=sign * 0.2)
        elif load == 'trap':
            # A trap bar is a closed six-sided frame round the athlete: a member across in front of the legs and one behind
            # them, four slanting members to the roots of the two sleeves, and a handle between the slanting members on
            # each side. The athlete stands inside it.
            deep, wide = 0.34, 0.25
            for sign in (1.0, -1.0):
                reach = deep * (0.5 - 0.31) / (0.5 - wide)                # where a slanting member passes the line of the handle
                s.rod(add(centre, (-reach, 0, sign * 0.31)), add(centre, (reach, 0, sign * 0.31)), 0.014, 'steel', sign * 0.2)
                for end in (-deep, deep):
                    s.rod(add(centre, (end, 0, sign * wide)), add(centre, (0, 0, sign * 0.5)), 0.014, 'steel', sign * 0.2)
                s.rod(add(centre, (0, 0, sign * 0.5)), add(centre, (0, 0, sign * 0.86)), 0.018, 'steel', sign * 0.3)
                s.disc(add(centre, (0, 0, sign * 0.66)), (0, 0, 1), 0.225, sign * 0.3, thick=0.06)
            for end in (-deep, deep):
                s.rod(add(centre, (end, 0, -wide)), add(centre, (end, 0, wide)), 0.014, 'steel', 0.25 if end > 0 else -0.25)
        elif load == 'band':
            for side, sign in SIDES:
                s.rod(points[side], (0.06, 0.02, sign * 0.16), 0.012, 'band', sign * 0.2)
            s.rod((0.06, 0.02, 0.16), (0.06, 0.02, -0.16), 0.012, 'band', -0.4)
        elif load == 'lever':
            # A lever machine: two long arms on an axle behind the athlete, a handle on the end of each, plates on horns half way.
            frame = s.fresh()
            axle = (-1.0, 0.32)
            for side, sign in SIDES:
                z = sign * 0.3
                hand = points[side]
                if hands in ('Прямой хват', 'Разнохват'):
                    # handles that lie across: each on the inner side of the end of its arm, the arm outside the hand
                    z = sign * 0.42
                    s.tube((hand[0], hand[1], sign * 0.2), (hand[0], hand[1], z), 0.015, 'knurl', obj=frame)
                    s.beam((hand[0] + 0.02, hand[1], z), (axle[0], axle[1], z), 0.04, depth=0.05, mat='frame', obj=frame)
                else:
                    s.tube(add(hand, (-0.07, 0, 0)), add(hand, (0.07, 0, 0)), 0.015, 'knurl', obj=frame)
                    s.beam((hand[0] - 0.07, hand[1], z), (axle[0], axle[1], z), 0.04, depth=0.05, mat='frame', obj=frame)
                s.tube((axle[0], axle[1], z - 0.04), (axle[0], axle[1], z + 0.04), 0.045, 'prop', obj=frame)
                s.beam((axle[0], axle[1], z), (axle[0], 0.03, z), 0.06, mat='frame', obj=frame)
                s.beam((axle[0] - 0.2, 0.03, z), (0.35, 0.03, z), 0.07, depth=0.06, mat='frame', obj=frame)
                horn = (0.45 * (hand[0] - 0.07) + 0.55 * axle[0], 0.45 * hand[1] + 0.55 * axle[1], z)
                s.tube(horn, add(horn, (0.0, 0.0, sign * 0.24)), 0.024, 'steel', obj=frame)
                s.disc(add(horn, (0.0, 0.0, sign * 0.12)), (0, 0, 1), 0.2)
            wide = 0.46 if hands in ('Прямой хват', 'Разнохват') else 0.34
            s.tube((axle[0], axle[1], -wide), (axle[0], axle[1], wide), 0.018, 'steel', obj=frame)
            s.beam((axle[0] - 0.2, 0.03, -0.3), (axle[0] - 0.2, 0.03, 0.3), 0.07, depth=0.06, mat='frame', obj=frame)
            s.box((-0.3, 0.0, -0.26), (0.35, 0.02, 0.26), 'prop')
        along = load in ('db', 'trap', 'band') or (load == 'lever' and hands not in ('Прямой хват', 'Разнохват'))      # the handle runs forward, the back of the hand faces out
        # A bar across: both hands take it from above; in a mixed grip the near hand takes it from below, its palm forward.
        under = hands == 'Разнохват' and load in ('bar_hang', 'smith_hang', 'lever')
        hold = (lambda sign: ((1.0, 0.0, 0.0), (0.0, 0.0, sign))) if along else (lambda sign: ((0.0, 0.0, 1.0), (-1.0 if under and sign > 0 else 1.0, 0.0, 0.0)))
        return arms_of(points, (lambda sign: (0.0, -0.3, sign)) if load == 'kb_hang' else (lambda sign: (-0.6, -0.2, sign * 0.6)), hold)
    if load == 'belt':
        # A weight belt round the waist, a chain from its front and the plate hanging between the legs.
        ring = [(body.at(0.13, 0.012 + 0.128 * math.cos(i * math.pi / 8), 0.178 * math.sin(i * math.pi / 8)), 0.026) for i in range(16)]
        s.blob(ring, 'pad', 0.32)                                       # a broad belt round the waist
        hook = body.at(0.1, 0.165)
        s.rod(body.at(0.13, 0.15, 0.03), body.at(0.13, 0.15, -0.03), 0.012, 'steel')         # the ring on its front
        plate = (body.pelvis[0] + 0.03, max(0.2, body.pelvis[1] - 0.44), 0.0)
        s.rod(hook, add(plate, (0.0, 0.03, 0.0)), 0.007, 'steel', 0.3)                       # the chain goes through the hole of the plate
        s.rod(add(plate, (0.0, 0.03, -0.04)), add(plate, (0.0, 0.03, 0.04)), 0.01, 'steel')  # and ends in a pin across it
        s.disc(plate, (0.0, 0.0, 1.0), 0.18, bias=0.0, thick=0.05)
        return arms_of({side: body.at(0.1, 0.05, sign * 0.2) for side, sign in SIDES}, lambda sign: (-0.8, 0.2, sign))
    # 'none': arms crossed on the chest, each hand on the opposite shoulder.
    arms = {}
    for side, sign in SIDES:
        # Each hand is cupped on the front of the other shoulder, its fingers over the top of it. The right forearm lies over
        # the left one: its hand is a little farther from the chest and its elbow farther forward.
        outer = 0.5 + 0.5 * sign
        arms[side] = {'hand': body.at(0.365 + 0.012 * sign, 0.122 + 0.022 * outer, -sign * 0.15),
                      'pole': (0.5 + 0.5 * outer, -1.0, sign * 0.25),
                      'palm': add(mul(body.front, -0.8), (0.0, 0.0, sign * 0.5)),
                      'fingers': add(add(mul(body.spine, 0.5), mul(body.front, -0.4)), (0.0, 0.0, -sign * 0.75)), 'curl': 1.0}
    return arms
