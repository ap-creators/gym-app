"""Shared machines of the back exercises: the real-size cable crossover and the real-size Smith machine.

The figure faces +x. Usage (all points in generator metres, y up):
    # both high pulleys, kneeling between the towers (row 23): towers at z = +-1.5 on the line x = 0
    w = cross_pulley(1.0, 2.12); lift = stack_lift(w, hand_r, rest_r)
    crossover(s, {1.0: {'height': 2.12, 'end': ring_r, 'rest': rest_r}, -1.0: {'height': 2.12, 'end': ring_l, 'rest': rest_l}})
    # one tower straight ahead, pulley at any height, one cable (rows 26-28, 39, 44, 46, 48): turn=90 puts the towers on
    # the line z = 0, tower +1 at x = at[0] + 1.5 (its pulley at at[0] + 1.185), tower -1 behind the athlete
    w = cross_pulley(1.0, 0.45, at=(-0.6, 0.0), turn=90.0)
    crossover(s, {1.0: {'height': 0.45, 'end': ring, 'rest': rest}}, at=(-0.6, 0.0), turn=90.0)   # side -1: idle, low
    # both low pulleys, standing between the towers (row 54)
    crossover(s, {1.0: {'height': 0.12, 'end': ring_r, 'rest': rest_r}, -1.0: {'height': 0.12, 'end': ring_l, 'rest': rest_l}})
    # Smith machine round a bar at (x, y) (rows 41, 53): the frame stands round the bar, which moves only up and down
    smith_machine(s, (bar_x, bar_y))
The cable end ('end') is the ring of the caller's handle (chest_kit.d_handle) or the middle of a rope / bar attachment
(two hands, one cable); the caller draws the handle, back_kit draws the cable to it and the whole machine."""
import math

from rig import add, sub, mul, dot, norm, length, perpendicular
from chest_kit import cable, pulley

# ---------------------------------------------------------------------------------------------- the cable crossover
# The machine of the chest edit round 176 (gym-app-chest chest_kit.cable_crossover), unchanged in size and look: sized
# after commercial dual-stack crossovers (Body-Solid 164" x 29" x 84" = 4.17 x 0.74 x 2.13 m; a 4.24 x 0.75 x 2.39 m
# unit; 2:1 cable ratio). Two towers 2.3 m tall whose stacks stand CROSS_HALF to each side of the middle (3.0 m apart),
# joined by a top beam. Each tower: front and back posts round the weight stack on its guide rods, a cap with the crown
# pulley, a rail on its inner side with the pulley carriage that pins anywhere from CROSS_LOW to CROSS_HIGH. The cable
# runs stack -> crown -> along the cap -> down the rail -> carriage -> handle; the picked plates rise by CROSS_RATIO of
# the cable's travel out of the carriage, the rest stay down. Built in a local frame (towers at local z = +-half, the
# machine's front toward local +x) and turned about the vertical by `turn` degrees onto `at` (world x, z).
CROSS_HALF = 1.5            # the middle of each stack off the middle line
CROSS_TOP = 2.3
CROSS_RAIL = 0.24           # the carriage rail this far inside the stack's middle
CROSS_WHEEL = 0.075         # the carriage pulley this far inside the rail
CROSS_LOW, CROSS_HIGH = 0.12, 2.12
CROSS_IDLE = 1.6            # an idle carriage stands here: at CROSS_LOW its hanging handle went under the floor
CROSS_RATIO = 0.5
CROSS_PLATES, CROSS_PICKED = 14, 5
CROSS_PLATE, CROSS_GAP = 0.031, 0.006
CROSS_MAX_LIFT = 1.2        # the picked plates never reach the cap


class _Turned:
    """The scene seen through a turn about the vertical and a shift: local points in, world shapes out."""
    def __init__(self, s, at, turn):
        self.s, self.x, self.z = s, at[0], at[1]
        a = math.radians(turn)
        self.c, self.n = math.cos(a), math.sin(a)

    def V(self, v):
        return (v[0] * self.c + v[2] * self.n, v[1], -v[0] * self.n + v[2] * self.c)

    def P(self, p):
        v = self.V(p)
        return (v[0] + self.x, v[1], v[2] + self.z)

    def local(self, p):
        x, z = p[0] - self.x, p[2] - self.z
        return (x * self.c - z * self.n, p[1], x * self.n + z * self.c)

    def fresh(self):
        return self.s.fresh()

    def tube(self, a, b, radius, mat='steel', paint=None, obj=None):
        return self.s.tube(self.P(a), self.P(b), radius, mat, paint, obj)

    def block(self, centre, axes, mat='frame', round=0.0, paint=None, obj=None):
        return self.s.block(self.P(centre), tuple(self.V(v) for v in axes), mat, round, paint, obj)

    def beam(self, a, b, width=0.05, depth=None, up=(0.0, 1.0, 0.0), mat='frame', round=0.005, obj=None):
        if abs(dot(up, norm(sub(b, a)))) >= 0.95:           # render3d's fallback for an upright beam is world z: keep it local
            up = (0.0, 0.0, 1.0)
        return self.s.beam(self.P(a), self.P(b), width, depth, self.V(up), mat, round, obj)

    def rod(self, a, b, radius=0.014, colour='steel', bias=0.0):
        return self.s.rod(self.P(a), self.P(b), radius, colour, bias)


def _wheel(sign, height, half):
    y = max(CROSS_LOW, min(CROSS_HIGH, height))
    return (0.0, y, sign * (half - CROSS_RAIL - CROSS_WHEEL))


def cross_pulley(sign, height, at=(0.0, 0.0), turn=0.0, half=CROSS_HALF):
    """World middle of the carriage pulley of tower `sign` (+1 / -1), the carriage pinned at `height` m (clamped to
    0.12-2.12). `at`: world (x, z) of the machine's middle; `turn` 0: towers at z = at[1] +- half on the line
    x = at[0], front toward +x; 90: towers on the line z = at[1], tower +1 at x = at[0] + half, front toward -z; -90:
    tower +1 at x = at[0] - half, front toward +z. The pulley swivels; its middle does not move with the pull."""
    return _Turned(None, at, turn).P(_wheel(sign, height, half))


def stack_lift(wheel, hand, rest):
    """Metres the picked plates stand up: CROSS_RATIO x (hand-to-pulley distance now - at rest), never below 0.
    `rest`: a point, a list of points (the nearest to the pulley counts, e.g. both ends of the path) or a number (the
    cable travel in metres). Pull the hand away from the pulley -> the stack rises; let it come back -> it sets down."""
    if isinstance(rest, (int, float)):
        travel = max(0.0, rest)
    else:
        points = [rest] if isinstance(rest[0], (int, float)) else list(rest)
        travel = max(0.0, length(sub(hand, wheel)) - min(length(sub(p, wheel)) for p in points))
    return min(CROSS_MAX_LIFT, CROSS_RATIO * travel)


def _stack(s, x, z, lift, obj, wide=(1.0, 0.0, 0.0)):
    """Plates on two guide rods, the top CROSS_PICKED lifted by `lift` with the selector rod and pin; returns where the
    cable leaves the top of the stack."""
    thin = (-wide[2], 0.0, wide[0])
    at = lambda along, y, out=0.0: (x + wide[0] * along + thin[0] * out, y, z + wide[2] * along + thin[2] * out)
    for off in (-0.075, 0.075):
        s.tube(at(off, 0.05), at(off, CROSS_TOP - 0.1), 0.009, 'steel', obj=obj)                    # guide rods
    count, picked = CROSS_PLATES, CROSS_PICKED
    for k in range(count):
        y = 0.08 + (CROSS_PLATE + CROSS_GAP) * k + CROSS_PLATE / 2 + (lift if k >= count - picked else 0.0)
        s.block(at(0.0, y), (mul(wide, 0.13), (0.0, CROSS_PLATE / 2, 0.0), mul(thin, 0.05)), 'stack', 0.004, obj=obj)
    top = 0.08 + (CROSS_PLATE + CROSS_GAP) * count + lift
    pin = 0.08 + (CROSS_PLATE + CROSS_GAP) * (count - picked) + CROSS_PLATE / 2 + lift
    s.tube(at(0.0, pin, 0.045), at(0.0, pin, 0.095), 0.006, 'steel', obj=obj)                         # selector pin
    s.tube(at(0.0, 0.09 + lift), at(0.0, top), 0.011, 'knurl', obj=obj)                              # selector rod
    s.block(at(0.0, top + 0.014), (mul(wide, 0.08), (0.0, 0.014, 0.0), mul(thin, 0.035)), 'prop', 0.003, obj=obj)
    return at(0.0, top + 0.028)


def _tower(s, sign, wheel, ring, lift, half):
    """One tower in the local frame (line x = 0): posts, base, cap, crown and rail pulleys, the stack, the rail with the
    carriage at the wheel's height, the swivel pulley turned to the handle, the cable from the stack to `ring` (None:
    a handle hangs from the pulley)."""
    x = 0.0
    frame = s.fresh()
    z, rail = sign * half, sign * (half - CROSS_RAIL)
    out = sign * (half + 0.13)
    for px in (x - 0.2, x + 0.2):                                                                     # stack posts
        s.beam((px, 0.05, z), (px, CROSS_TOP - 0.06, z), 0.07, mat='frame', obj=frame)
    s.beam((x - 0.42, 0.025, z), (x + 0.42, 0.025, z), 0.6, depth=0.05, mat='frame', obj=frame)        # base plate
    s.beam((x, 0.05, rail), (x, CROSS_TOP - 0.06, rail), 0.07, depth=0.07, mat='frame', obj=frame)    # carriage rail
    s.beam((x, CROSS_TOP - 0.03, out), (x, CROSS_TOP - 0.03, rail - sign * 0.04), 0.46, depth=0.07, mat='frame', obj=frame)
    s.beam((x - 0.2, 0.05, out), (x - 0.2, CROSS_TOP - 0.06, out), 0.06, mat='frame', obj=frame)
    s.beam((x - 0.2, 0.9, out), (x - 0.2, 0.9, z), 0.04, mat='frame', obj=frame)
    top = _stack(s, x, z, lift, frame)
    crown, corner = (x, CROSS_TOP - 0.115, z), (x, CROSS_TOP - 0.115, rail - sign * 0.045)
    for at in (crown, corner):
        s.tube(add(at, (-0.014, 0.0, 0.0)), add(at, (0.014, 0.0, 0.0)), 0.045, 'prop', obj=frame)
    y = wheel[1]                                                       # the carriage: sleeve, pin knob, bracket
    s.block((x, y, rail), ((0.06, 0.0, 0.0), (0.0, 0.075, 0.0), (0.0, 0.0, 0.055)), 'prop', 0.01, obj=frame)
    s.tube((x + 0.06, y + 0.03, rail), (x + 0.1, y + 0.03, rail), 0.012, 'steel', obj=frame)
    s.tube((x + 0.1, y + 0.03, rail), (x + 0.11, y + 0.03, rail), 0.02, 'pad', obj=frame)
    s.beam((x, y, rail), (x, y, wheel[2] - sign * 0.03), 0.03, mat='prop', obj=frame)
    end = ring if ring is not None else (wheel[0], wheel[1] - 0.3, wheel[2])
    pull = sub(end, wheel)
    flat = (pull[0], 0.0, pull[2])
    axis = norm((-flat[2], 0.0, flat[0])) if length(flat) > 0.05 else (1.0, 0.0, 0.0)
    pulley(s, wheel, axis, obj=frame)
    s.block(wheel, (mul(axis, 0.024), (0.0, 0.055, 0.0), mul(norm(perpendicular((0.0, 0.0, 1.0) if abs(axis[2]) < 0.9 else (1.0, 0.0, 0.0), axis)), 0.05)),
            'prop', 0.01, obj=frame)                                                                 # pulley housing
    down = (x + 0.055, CROSS_TOP - 0.115, rail - sign * 0.045)
    cable(s, top, add(crown, (0.0, -0.04, 0.0)))
    cable(s, add(crown, (0.0, 0.045, 0.0)), add(corner, (0.0, 0.045, 0.0)))
    cable(s, down, (x + 0.055, y + 0.08, rail - sign * 0.045))
    cable(s, (x + 0.055, y + 0.08, rail - sign * 0.045), wheel)
    cable(s, wheel, end)
    if ring is None:
        s.tube(add(end, (0.0, 0.0, -0.065)), add(end, (0.0, 0.0, 0.065)), 0.015, 'knurl', obj=frame)
        for k in (-1.0, 1.0):
            s.tube(add(end, (0.0, 0.0, k * 0.072)), add(end, (0.0, 0.075, k * 0.02)), 0.006, 'prop', obj=frame)
    return frame


def crossover(s, sides, at=(0.0, 0.0), turn=0.0, half=CROSS_HALF, chin_bar=True):
    """The whole cable crossover, always both towers and the top beam (one machine). `sides` = {sign: {'height':
    carriage height m, 'end': world point the cable runs to this frame (the handle's ring / attachment middle) or None
    (an idle handle hangs from the pulley), 'rest': hand point(s) or travel at which the stack rests (see stack_lift),
    or 'lift': metres given directly}}; a side missing from `sides` is idle with its carriage at CROSS_IDLE. `at`,
    `turn`: where the machine stands (see cross_pulley). `chin_bar`: the pull-up bar under the top beam, on the front.
    Moves: the picked plates of each stack by its lift. Returns {sign: world pulley point} (the same as cross_pulley)."""
    t = _Turned(s, at, turn)
    wheels = {}
    for sign in (1.0, -1.0):
        c = sides.get(sign) or {'height': CROSS_IDLE, 'end': None}
        local = _wheel(sign, c['height'], half)
        wheel = t.P(local)
        end = c.get('end')
        if end is None:
            lift = 0.0
        elif 'lift' in c:
            lift = min(CROSS_MAX_LIFT, max(0.0, c['lift']))
        else:
            lift = stack_lift(wheel, end, c['rest']) if 'rest' in c else 0.0
        _tower(t, sign, local, t.local(end) if end is not None else None, lift, half)
        wheels[sign] = wheel
    rail = half - CROSS_RAIL
    t.beam((0.0, CROSS_TOP - 0.03, -rail), (0.0, CROSS_TOP - 0.03, rail), 0.08, depth=0.1, mat='frame', obj=s.fresh())
    if chin_bar:
        t.tube((0.25, CROSS_TOP - 0.12, -rail + 0.3), (0.25, CROSS_TOP - 0.12, rail - 0.3), 0.016, 'knurl')
        for z in (-0.6, 0.6):
            t.beam((0.0, CROSS_TOP - 0.06, z), (0.25, CROSS_TOP - 0.12, z), 0.03, mat='frame')
    return wheels


# ---------------------------------------------------------------------------------------------- the Smith machine
# A commercial Smith machine (about 2.1-2.2 m tall, 2.1 m wide over the bar ends, 1.5 m deep): four uprights joined by a
# top frame and a floor frame; on each side a vertical guide rod in the plane of the bar, held top and bottom by
# brackets from the side beams; the bar's carriage (a bearing block with the bar locked through it) slides on the rod;
# behind each rod a slotted hook strip that the carriage's hook locks into at any height; an adjustable safety collar
# on each rod below the carriage and a rubber bumper at its foot; plates on the bar ends outside the frame.
SMITH_TOP = 2.2
SMITH_ROD = 0.76            # the guide rods at z = +-SMITH_ROD (1.52 m apart, the hands always inside)
SMITH_SIDE = 0.82           # the uprights, side beams and skids at z = +-SMITH_SIDE
SMITH_DEEP = 0.6            # the front and rear uprights this far in front of / behind the rods
SMITH_HALF, SMITH_PLATES = 1.12, 0.92     # bar half-length (2.24 m bar) and where its plates start (outside the frame)


def smith_machine(s, bar, safety=0.18, radius=0.2, rear=SMITH_DEEP):
    """The full Smith machine round a bar whose middle is at `bar` = (x, y) (bar along z, centred on z = 0), y from
    0.3 to 1.8 m. Moves: the bar, its plates and the two carriages (all at height y); the frame, rods, hook strips and
    safety collars (top at `safety` m) stay. `radius`: the big plates' radius. `rear`: the rear uprights this far behind
    the rods (row 41 seen from behind: a shallower rear keeps the near rear upright off the head). Returns the frame."""
    x, y = bar[0], bar[1]
    s.barbell((x, y, 0.0), half=SMITH_HALF, plate_at=SMITH_PLATES, radius=radius)
    frame, steel = s.fresh(), s.fresh()
    back, ahead = x - rear, x + SMITH_DEEP
    strip = x - 0.11
    for sign in (1.0, -1.0):
        z, r = sign * SMITH_SIDE, sign * SMITH_ROD
        for post in (back, ahead):
            s.beam((post, 0.0, z), (post, SMITH_TOP, z), 0.075, mat='frame', obj=frame)                  # upright
        s.beam((back - 0.15, 0.03, z), (ahead + 0.15, 0.03, z), 0.08, depth=0.06, mat='frame', obj=frame)    # floor skid
        s.beam((back, SMITH_TOP - 0.035, z), (ahead, SMITH_TOP - 0.035, z), 0.075, depth=0.07, mat='frame', obj=frame)
        s.beam((back, SMITH_TOP - 0.45, z), (back + 0.35, SMITH_TOP - 0.07, z), 0.045, mat='frame', obj=frame)   # gussets
        s.beam((ahead, SMITH_TOP - 0.45, z), (ahead - 0.35, SMITH_TOP - 0.07, z), 0.045, mat='frame', obj=frame)
        s.tube((x, 0.06, r), (x, SMITH_TOP - 0.07, r), 0.016, 'steel', obj=steel)                         # guide rod
        for h in (0.06, SMITH_TOP - 0.07):                                                                  # rod brackets
            s.beam((strip - 0.02, h, r), (x + 0.03, h, r), 0.05, depth=0.04, mat='frame', obj=frame)
            s.beam((x, h, r), (x, h, z), 0.05, depth=0.04, mat='frame', obj=frame)
        s.beam((strip, 0.06, r), (strip, SMITH_TOP - 0.07, r), 0.045, depth=0.03, mat='frame', obj=frame)   # hook strip
        for k in range(10):                                                                                 # its slots
            s.block((strip + 0.0235, 0.42 + 0.15 * k, r), ((0.002, 0.0, 0.0), (0.0, 0.02, 0.0), (0.0, 0.0, 0.009)), 'knurl', obj=steel)
        s.tube((x, 0.06, r), (x, 0.12, r), 0.03, 'pad', obj=frame)                                          # bumper
        s.tube((x, safety - 0.035, r), (x, safety, r), 0.032, 'prop', obj=frame)                            # safety collar
        s.tube((x - 0.032, safety - 0.018, r), (strip + 0.022, safety - 0.018, r), 0.009, 'steel', obj=steel)    # its pin
        # the carriage on the rod, the bar locked through it, the hook toward the strip
        s.block((x, y, r), ((0.04, 0.0, 0.0), (0.0, 0.085, 0.0), (0.0, 0.0, 0.034)), 'prop', 0.01, obj=frame)
        s.tube((x, y, r - sign * 0.034), (x, y, r + sign * 0.07), 0.03, 'steel', obj=steel)
        s.beam((x - 0.04, y + 0.03, r), (x - 0.075, y - 0.02, r), 0.022, mat='prop', obj=frame)
        s.tube((x - 0.02, y + 0.07, r), (x - 0.02, y + 0.15, r), 0.011, 'knurl', obj=steel)               # hook lever
    for post, off in ((back, -0.1), (ahead, 0.1)):              # floor cross beams outside the uprights: clear of the feet
        s.beam((post, SMITH_TOP - 0.035, -SMITH_SIDE), (post, SMITH_TOP - 0.035, SMITH_SIDE), 0.075, depth=0.07, mat='frame', obj=frame)
        s.beam((post + off, 0.03, -SMITH_SIDE), (post + off, 0.03, SMITH_SIDE), 0.08, depth=0.06, mat='frame', obj=frame)
    return frame
