# SPDX-License-Identifier: MIT
"""Breakout modules (sensor, driver and radio boards) built from measured data.

`module_specs.json` holds one record per catalog id: the product it models, the drawings,
board files or photographs it was measured from, and what is assumed. This file turns a
record into solids. Header pins are soldered through the board at their real position and
the whole module must fuse into ONE solid, so nothing can fall off in a gravity check.

Record frame: origin at the centre of the board outline, component side up. `frame` moves
that centre to where the body this one replaced had it, so saved placements still hold.
Usage: python module_board.py <id> out.step
"""
import json
import math
import os
import sys

from _body import BLACK, DENSITY, GOLD, METAL, PIN, PITCH, WHITE, Body, bd, box

DENSITY.update({"aluminium": 2.7, "sensor": 1.5})
SPECS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "module_specs.json")
LOW = (bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN)
SCREW = "#c9ccd1"


def cyl(x, y, z0, z1, d):
    return bd.Pos(x, y, z0) * bd.Cylinder(d / 2, z1 - z0, align=LOW)


def cyl_x(x0, x1, y, z, d):
    return bd.Pos((x0 + x1) / 2, y, z) * bd.Rot(0, 90, 0) * bd.Cylinder(d / 2, x1 - x0)


def edge(solid, r, axis=bd.Axis.Z):
    return solid.fillet(r, solid.edges().filter_by(axis))


class Module:
    """Solids in placing order. A later solid gives way where it meets an earlier one."""

    def __init__(self, name, thick):
        self.name, self.t, self.parts, self.under = name, thick, [], False

    def add(self, name, shape, color, material):
        if self.under:   # drawn on the top face, then turned over to the underside
            shape = shape.mirror(bd.Plane.XY).moved(bd.Location((0, 0, self.t)))
        b = shape.bounding_box()
        hit = [s for _, s, _, _ in self.parts if near(b, s.bounding_box())]
        before = shape.volume
        if hit:
            shape = shape.cut(*hit)
        if shape is None or shape.volume < 0.35 * before:
            raise ValueError(f"{self.name}: {name} lies inside another part")
        self.parts.append((name, shape, color, material))


def near(a, b):
    return all(getattr(a.min, k) < getattr(b.max, k) and getattr(b.min, k) < getattr(a.max, k) for k in "XYZ")


OUT = {"-X": (-1, 0), "+X": (1, 0), "-Y": (0, -1), "+Y": (0, 1)}


def header(m, i, h):
    """Soldered 2.54 mm header. `right_angle` is the kind these modules ship with: the plastic
    stands over the solder holes and the pins bend above it, out past the board edge."""
    t, p, half = m.t, h.get("pitch", PITCH), PIN / 2
    ux, uy = (1, 0) if h["along"] == "x" else (0, 1)
    rows = h.get("rows", 1)
    pts = [(h["x"] + a * p * ux + b * p * uy, h["y"] + a * p * uy + b * p * ux)
           for b in range(rows) for a in range(h["n"])]
    xs, ys = [q[0] for q in pts], [q[1] for q in pts]
    down = h["style"] == "straight_down"
    z = (-2.5, 0) if down else (t, t + 2.5)
    pins = []
    for x, y in pts:
        lo, hi = (-8.5, t + 1.2) if down else (-1.2, t + 8.5)
        if h["style"] == "right_angle":
            dx, dy = OUT[h["facing"]]
            hi = t + 3.6
            reach = h["reach"]   # from the solder hole to the pin tip
            arm = box(min(x, x + dx * reach) - (half if dx == 0 else 0), min(y, y + dy * reach) - (half if dy == 0 else 0),
                      hi - PIN, max(x, x + dx * reach) + (half if dx == 0 else 0),
                      max(y, y + dy * reach) + (half if dy == 0 else 0), hi)
        pin = box(x - half, y - half, lo, x + half, y + half, hi)
        pins.append(pin.fuse(arm) if h["style"] == "right_angle" else pin)
    m.under = h.get("side") == "bottom"
    m.add(f"header{i}_pins", bd.Compound(pins), GOLD, "brass")
    m.add(f"header{i}_housing", box(min(xs) - p / 2, min(ys) - p / 2, z[0], max(xs) + p / 2, max(ys) + p / 2, z[1]),
          h.get("color", BLACK), "pbt")
    m.under = False


def wires(p, t, z):
    """Bare leads from a part that hangs past the board back to its solder holes at x = root."""
    n, gap, root = p.get("n", 2), p.get("gap", PITCH), p["root"]
    back, s = p["x"] - p["sx"] / 2, 0.25
    out = []
    for i in range(n):
        y = p["y"] + (i - (n - 1) / 2) * gap
        out.append(box(root - s, y - s, z - s, back + 0.8, y + s, z + s).fuse(box(root - s, y - s, -1, root + s, y + s, z + s)))
    return bd.Compound(out)


def gull(p, t):
    """IC package: body between two rows of leads. `leads` = [low side, high side]."""
    along, pitch, leads = p["rows"], p["pitch"], p["leads"]
    span = p["span"] / 2   # tip to tip across the two rows
    across = (p["sy"] if along == "x" else p["sx"]) / 2
    out, w = [], min(0.42 if pitch < 2 else 0.5, pitch * 0.45)
    for side, count in ((-1, leads[0]), (1, leads[1])):
        for i in range(count):
            a = (i - (count - 1) / 2) * pitch * (2 if count == 2 and max(leads) == 3 else 1)
            foot, knee = sorted((side * across, side * span)), sorted((side * across, side * (across + 0.3)))
            if along == "x":
                c = p["x"] + a
                out.append(box(c - w / 2, p["y"] + foot[0], t, c + w / 2, p["y"] + foot[1], t + 0.2).fuse(
                    box(c - w / 2, p["y"] + knee[0], t, c + w / 2, p["y"] + knee[1], t + p["h"] * 0.55)))
            else:
                c = p["y"] + a
                out.append(box(p["x"] + foot[0], c - w / 2, t, p["x"] + foot[1], c + w / 2, t + 0.2).fuse(
                    box(p["x"] + knee[0], c - w / 2, t, p["x"] + knee[1], c + w / 2, t + p["h"] * 0.55)))
    return bd.Compound(out)


def part(m, i, p):
    on = p.get("on", 0)   # height of the daughterboard this part is soldered to
    t, x, y, sx, sy, h = m.t + on, p["x"], p["y"], p["sx"], p["sy"], p["h"] - on
    x0, x1, y0, y1, top = x - sx / 2, x + sx / 2, y - sy / 2, y + sy / 2, t + h
    z0 = t + p.get("z0", 0)
    kind, color, name = p["kind"], p["color"], f"{p['kind']}{i}"
    m.under = p.get("side") == "bottom"
    if kind == "chip":     # two-terminal SMD part with metal ends
        c = 0.18 * max(sx, sy)
        lx, ly = (c, 0) if sx >= sy else (0, c)
        m.add(name, box(x0 + lx, y0 + ly, t, x1 - lx, y1 - ly, top), color, "ceramic")
        for s, e in ((0, box(x0, y0, t, x0 + c, y1, top) if lx else box(x0, y0, t, x1, y0 + c, top)),
                     (1, box(x1 - c, y0, t, x1, y1, top) if lx else box(x0, y1 - c, t, x1, y1, top))):
            m.add(f"{name}_end{s}", e, METAL, "steel")
    elif kind == "ic":
        m.add(name, box(x0, y0, t, x1, y1, top), color, "epoxy")
        if "leads" in p:
            m.add(f"{name}_leads", gull(p, t), METAL, "steel")
        else:
            m.add(f"{name}_mark", cyl(x0 + sx * 0.16, y1 - sy * 0.16, top, top + 0.02, min(sx, sy) * 0.12), WHITE, "epoxy")
    elif kind == "mq":     # nickel base ring, shoulder and steel mesh dome
        m.add(name, cyl(x, y, t, t + 5.3, sx).fuse(cyl(x, y, t + 5.3, t + 7.4, 16)), color, "sensor")
        dome = bd.Pos(x, y, t + 7.4) * bd.Cone(7.6, 5.2, h - 7.4, align=LOW)
        m.add(f"{name}_mesh", dome.fillet(1.5, dome.edges().group_by(bd.Axis.Z)[-1]), "#80848a", "sensor")
    elif kind in ("led_x", "cyl_x", "mic_x"):   # lying along X on its own leads
        z = t + (h / 2 if kind == "mic_x" else p.get("zc", 2.6))
        m.add(f"{name}_wires", wires(p, t, z), METAL, "steel")
        if kind == "led_x":
            r = sy / 2
            body = cyl_x(x0 + 1, x1 - r, y, z, sy).fuse(bd.Pos(x1 - r, y, z) * bd.Sphere(r), cyl_x(x0, x0 + 1, y, z, sy + 0.8))
        else:
            body = cyl_x(x0, x1, y, z, sy)
        m.add(name, body, color, "epoxy" if kind == "led_x" else "aluminium")
        if kind == "mic_x":
            m.add(f"{name}_felt", cyl_x(x1, x1 + 0.2, y, z, sy * 0.72), BLACK, "pbt")
    elif kind == "flat_x":  # TO-92 lying down on its own leads
        m.add(f"{name}_wires", wires(p, t, t + 1.6), METAL, "steel")
        m.add(name, box(x0, y0, t + 1.6 - h / 2, x1, y1, t + 1.6 + h / 2), color, "epoxy")
    elif kind == "to92":
        body = cyl(x, y, t + h - 4.6, top, max(sx, sy)).cut(box(x - 9, y - 9, 0, x - sx / 2 + 0.4, y + 9, 99))
        m.add(f"{name}_legs", bd.Compound([box(x - 0.2, y + d - 0.2, -1, x + 0.2, y + d + 0.2, t + h - 4) for d in (-1.27, 0, 1.27)]),
              METAL, "steel")
        m.add(name, body, color, "epoxy")
    elif kind == "standing":   # power package on its legs, metal tab at `tab` (+Y or +X)
        n, wide = p["n"], p["tab"] == "+Y"
        gap, foot = p["pitch"], t + 4
        legs = [(x + (k - (n - 1) / 2) * gap, y) if wide else (x + (0.0 if k % 2 else -2.0), y + (k - (n - 1) / 2) * gap) for k in range(n)]
        m.add(f"{name}_legs", bd.Compound([box(a - 0.3, b - 0.3, -1, a + 0.3, b + 0.3, foot + 1) for a, b in legs]), METAL, "steel")
        body = p.get("body_h", h - 4)
        if wide:
            m.add(f"{name}_tab", box(x0, y1 - 1.3, foot, x1, y1, top).cut(
                bd.Pos(x, y1, top - 3) * bd.Rot(90, 0, 0) * bd.Cylinder(1.8, 9)), METAL, "aluminium")
        m.add(name, box(x0, y0, foot, x1, y1, foot + body), color, "epoxy")
    elif kind == "trimpot":
        m.add(name, box(x0, y0, t, x1, y1, top), color, "pbt")
        big = min(sx, sy) > 6
        d, cx = (3.4, x) if big else (2.4, x1 - 1.8)
        slot = box(cx - d, y - 0.25, top + 0.1, cx + d, y + 0.25, top + 1)
        m.add(f"{name}_screw", cyl(cx, y, top, top + 0.5, d).cut(slot), GOLD, "brass")
    elif kind == "screw_terminal":
        ox, oy = OUT[p["facing"]]
        n = p["n"]
        width = sx if ox == 0 else sy
        shell, screws = box(x0, y0, t, x1, y1, top), []
        for k in range(n):
            a = (k - (n - 1) / 2) * width / n
            cx, cy = (x + a, y) if ox == 0 else (x, y + a)
            r = width / n * 0.36
            shell = shell.cut(cyl(cx, cy, top - 2.2, top + 1, 2 * r))
            mx, my = cx + ox * sx / 2, cy + oy * sy / 2
            shell = shell.cut(box(mx - (r if ox == 0 else 2.5), my - (r if oy == 0 else 2.5), t + 1,
                                  mx + (r if ox == 0 else 2.5), my + (r if oy == 0 else 2.5), t + 1 + 2 * r))
            slot = box(cx - r, cy - 0.3, top - 1.2, cx + r, cy + 0.3, top)
            screws.append(cyl(cx, cy, top - 2.2, top - 0.7, 2 * r).cut(slot))
        m.add(name, shell, color, "terminal")
        m.add(f"{name}_screws", bd.Compound(screws), SCREW, "steel")
    elif kind == "relay":
        m.add(name, edge(box(x0, y0, t, x1, y1, top), 0.8), color, "relay")
    elif kind == "electrolytic":
        m.add(name, box(x0, y0, t, x1, y1, t + 1).fuse(cyl(x, y, t + 1, top, sx - 0.3)), color, "aluminium")
        m.add(f"{name}_mark", cyl(x, y, top, top + 0.02, sx - 1).cut(box(x0, y0, 0, x + sx * 0.2, y1, 99)), BLACK, "pbt")
    elif kind == "crystal":
        m.add(name, edge(box(x0, y0, t, x1, y1, top), min(sx, sy) / 2 - 0.05), color, "steel")
    elif kind == "sd_slot":
        m.add(name, box(x0, y0, t, x1, y1, top).cut(box(x - sx * 0.38, y0 + 2, t + 0.45, x + sx * 0.38, y1 + 1, t + 1.25)), color, "aluminium")
    elif kind == "button":
        m.add(name, box(x0, y0, t, x1, y1, t + h * 0.7), "#b9bcc0", "steel")
        m.add(f"{name}_cap", cyl(x, y, t + h * 0.7, top, min(sx, sy) * 0.55), color, "pbt")
    elif kind == "heatsink":   # fins run upright, plate toward the package
        plate = box(x0, y0, t, x0 + 2, y1, top)
        n = 8
        fins = [box(x0 + 2, y0 + k * (sy - 1.2) / (n - 1), t, x1, y0 + k * (sy - 1.2) / (n - 1) + 1.2, top) for k in range(n)]
        m.add(name, plate.fuse(*fins), color, "aluminium")
    elif kind == "coin_cell":
        m.add(name, cyl(x, y, t, t + h * 0.45, sx), BLACK, "pbt")
        m.add(f"{name}_cell", cyl(x, y, t + h * 0.45, top, sx - 2), color, "steel")
    elif kind == "jst":
        shell = box(x0, y0, t, x1, y1, top).cut(box(x0 + 0.9, y0 + 0.9, t + 1.5, x1 - 0.9, y1 - 0.9, top + 1))
        ux, uy = (1, 0) if sx > sy else (0, 1)
        q = [((k - (p["n"] - 1) / 2) * p.get("pitch", 2.5)) for k in range(p["n"])]
        m.add(f"{name}_pins", bd.Compound([box(x + a * ux - 0.3, y + a * uy - 0.3, -1, x + a * ux + 0.3, y + a * uy + 0.3, top - 1.5)
                                           for a in q]), GOLD, "brass")
        m.add(name, shell, color, "pbt")
    elif kind == "jst_side":   # JST SH, cable enters level with the board
        ox, oy = OUT[p["facing"]]
        lx, ly = (sx / 2 - 0.5, sy / 2 - 0.5)
        mouth = box(x - lx, y - ly, t + 0.6, x + lx, y + ly, top - 0.5).moved(bd.Location((ox * 1.0, oy * 1.0, 0)))
        m.add(name, box(x0, y0, t, x1, y1, top).cut(mouth), color, "pbt")
        pins = []
        for k in range(p["n"]):
            a = k - (p["n"] - 1) / 2
            cx, cy = (x + a, y - oy * (ly - 1)) if ox == 0 else (x - ox * (lx - 1), y + a)
            wx, wy = (0.15, 1.3) if ox == 0 else (1.3, 0.15)
            pins.append(box(cx - wx, cy - wy, t + 1.3, cx + wx, cy + wy, t + 1.6))
        m.add(f"{name}_pins", bd.Compound(pins), GOLD, "brass")
    elif kind == "cap_stem":   # thumb stick: cap on a stem that stands on the gimbal
        stem = cyl(x, y, t + p["stem_from"], z0 + 1, 7)
        cap = cyl(x, y, z0, top, sx)
        m.add(name, stem.fuse(cap.fillet(1.8, cap.edges())), color, "pbt")
    elif kind == "cyl":
        m.add(name, cyl(x, y, z0, top, sx), color, p.get("material", "epoxy"))
    elif kind == "board":      # daughterboard or module soldered on top
        m.add(name, box(x0, y0, z0, x1, y1, top), color, "fr4")
    else:                      # shields, jumper caps, gimbals and other plain boxes
        m.add(name, box(x0, y0, z0, x1, y1, top), color, {"shield": "aluminium", "metal": "steel"}.get(kind, "pbt"))
    m.under = False


def build(spec):
    b = spec["pcb"]
    m = Module(spec["id"], b["t"])
    if b["t"]:
        for i, h in enumerate(spec["headers"]):
            header(m, i, h)
        plate = bd.Pos(0, 0, 0) * bd.Box(b["x"], b["y"], b["t"], align=LOW)
        r = b.get("corner_r", 0)
        if r:
            plate = edge(plate, min(r, min(b["x"], b["y"]) / 2 - 0.01))
        cuts = [cyl(h["x"], h["y"], -1, b["t"] + 1, h["d"]) for h in spec["holes"]]
        cuts += [box(x0, y0, -1, x1, y1, b["t"] + 1) for x0, y0, x1, y1 in b.get("cuts", [])]
        m.add("pcb", plate.cut(*cuts) if cuts else plate, b["color"], "fr4")
    for i, p in enumerate(spec["parts"]):
        part(m, i, p)
    dx, dy, turn = spec["frame"]
    at = bd.Pos(dx, dy, 0) * bd.Rot(0, 0, turn)
    body = Body(spec["id"])
    body.parts = [(n, at * s, c, k) for n, s, c, k in m.parts]
    solids = [s for _, p, _, _ in body.parts for s in p.solids()]
    fused = solids[0].fuse(*solids[1:]).solids()
    if len(fused) != 1:
        loose = [[round(v, 2) for v in (*s.bounding_box().min, *s.bounding_box().max)] for s in sorted(fused, key=lambda s: -s.volume)[1:]]
        raise ValueError(f"{spec['id']}: {len(fused)} separate pieces, loose at {loose}")
    if not math.isclose(fused[0].volume, sum(s.volume for s in solids), rel_tol=1e-3):
        raise ValueError(f"{spec['id']}: parts overlap")
    return body


if __name__ == "__main__":
    with open(SPECS) as f:
        records = {s["id"]: s for s in json.load(f)}
    build(records[sys.argv[1]]).write(sys.argv[2] if len(sys.argv) > 2 else f"{sys.argv[1]}.step")
