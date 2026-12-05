# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
"""Evaluate one build123d catalog asset (catalog/kits/<kit>/<id>.py).

    python evalBuild123dCatalogAsset.py <source.py> --out <dir>
        [--params overrides.json] [--max-triangles N] [--step]

The source is a normal build123d script (millimetres, Z up) that also gets the
catalog prelude: meta(...), param(...), presets(...), emit_part(...). Writes
<dir>/asset.glb (flat-shaded, one vertex-coloured material, metres, Y up, the
same contract as the low-poly GLB of a .kcad.ts asset), <dir>/asset.step with
--step (named parts, no colours), and <dir>/result.json (meta, params, presets,
palette, stats).
Exit 0 on success. Exit 1 with a one-line `error: ...` on stderr otherwise.

Catalog sources are reviewed repository files, so this is not a sandbox.
"""

import argparse
import json
import math
import os
import re
import struct
import sys
import traceback

PALETTE_MATERIAL = "kernelcad-palette"
DEFAULT_COLOR = "#b4b8bd"
# Same coarse tessellation as the .kcad.ts low-poly profile: a facet angle of
# 30 degrees (OCCT wants twice that) and a loose relative linear deflection.
LINEAR_DEFLECTION, ANGULAR_RAD = 0.5, 2 * math.radians(30)
STEP_TIMESTAMP = "2000-01-01T00:00:00"
_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_COLOR = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
_META_KEYS = {"name", "license", "title", "description", "tags", "kit", "category", "origin", "compat",
              "triangleBudget", "authors", "sourceUrl"}
_PARAM_META = ("label", "description", "unit", "min", "max", "step", "choices")


class AssetError(Exception):
    pass


def require(ok, message):
    if not ok:
        raise AssetError(message)


def hex6(color):
    require(isinstance(color, str) and _COLOR.match(color), f"colour {color!r} must be #rgb or #rrggbb")
    body = color[1:].lower()
    return "#" + (body if len(body) == 6 else "".join(c * 2 for c in body))


class Prelude:
    """State behind meta/param/presets/emit_part for one evaluation."""

    def __init__(self, overrides):
        self.overrides, self.meta_value, self.params, self.preset_table, self.parts = overrides, None, {}, {}, []

    def meta(self, spec=None, **fields):
        require(self.meta_value is None, "meta() is declared twice")
        fields = {**(spec or {}), **fields}
        if "triangle_budget" in fields:
            fields["triangleBudget"] = fields.pop("triangle_budget")
        if "source_url" in fields:
            fields["sourceUrl"] = fields.pop("source_url")
        unknown = sorted(set(fields) - _META_KEYS)
        require(not unknown, f"meta(): unknown field(s) {', '.join(unknown)}")
        self.meta_value = fields

    def param(self, name, default, *, label=None, description=None, unit=None, min=None, max=None, step=None,
              choices=None):
        require(isinstance(name, str) and _NAME.match(name), f"param name {name!r} must match {_NAME.pattern}")
        require(name not in self.params, f"param '{name}' is declared twice")
        if choices is not None:
            choices = [str(c) for c in choices]
        ptype = ("boolean" if isinstance(default, bool) else "choice" if choices is not None
                 else "number" if isinstance(default, (int, float))
                 else "color" if isinstance(default, str) and _COLOR.match(default) else "string")
        default = str(default) if ptype == "choice" else hex6(default) if ptype == "color" else default
        value = self.overrides.get(name, default)
        if ptype == "number":
            require(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value),
                    f"param '{name}' needs a finite number, got {value!r}")
            require((min is None or value >= min) and (max is None or value <= max),
                    f"param '{name}' = {value} is outside [{min}, {max}]")
        elif ptype == "boolean":
            require(isinstance(value, bool), f"param '{name}' needs True or False, got {value!r}")
        else:
            require(isinstance(value, str), f"param '{name}' needs a string, got {value!r}")
            value = hex6(value) if ptype == "color" else value
            require(ptype != "choice" or value in choices, f"param '{name}': {value!r} is not one of {choices}")
        given = dict(label=label, description=description, unit=unit, min=min, max=max, step=step, choices=choices)
        self.params[name] = {"name": name, "type": ptype, "default": default,
                             **{key: given[key] for key in _PARAM_META if given[key] is not None}}
        return value

    def presets(self, spec):
        items = list(spec.items() if isinstance(spec, dict) else ((p.get("name"), p.get("values")) for p in spec))
        require(all(isinstance(n, str) and isinstance(v, dict) for n, v in items),
                "presets entries need a string name and a dict of values")
        self.preset_table = {name: dict(values) for name, values in items}

    def emit_part(self, name, shape, material=None, color=None, kind="made", **_engineering):
        import build123d as bd
        if not isinstance(shape, bd.Shape):
            shape = getattr(shape, "part", None)
        require(isinstance(shape, bd.Shape), f"emit_part('{name}'): shape must be a build123d Shape or BuildPart")
        require(kind in ("made", "purchased"), "emit_part kind must be 'made' or 'purchased'")
        require(all(part["name"] != name for part in self.parts), f"emit_part: duplicate part name '{name}'")
        self.parts.append({"name": str(name), "shape": shape, "material": material,
                           "color": hex6(color or DEFAULT_COLOR)})
        return shape

    def check(self):
        require(self.parts, "the script emitted no parts; call emit_part(name, shape, color=...)")
        unknown = sorted(set(self.overrides) - set(self.params))
        require(not unknown, f"override names undeclared param(s): {', '.join(unknown)}")
        for preset, values in self.preset_table.items():
            unknown = sorted(set(values) - set(self.params))
            require(not unknown, f"preset '{preset}' names undeclared param(s): {', '.join(unknown)}")


def facets(shape):
    """Triangles of a shape as ((x, y, z) * 3, normal), millimetres, Z up, wound outward."""
    from OCP.BRep import BRep_Tool
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.TopAbs import TopAbs_REVERSED
    from OCP.TopLoc import TopLoc_Location
    BRepMesh_IncrementalMesh(shape.wrapped, LINEAR_DEFLECTION, True, ANGULAR_RAD, False)
    out = []
    for face in shape.faces():
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face.wrapped, loc)
        if tri is None:
            continue
        trsf = loc.Transformation()
        pts = [(q.X(), q.Y(), q.Z()) for q in (tri.Node(i).Transformed(trsf) for i in range(1, tri.NbNodes() + 1))]
        flip = face.wrapped.Orientation() == TopAbs_REVERSED
        for t in range(1, tri.NbTriangles() + 1):
            a, b, c = (pts[k - 1] for k in tri.Triangle(t).Get())
            b, c = (c, b) if flip else (b, c)
            u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
            n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
            length = math.sqrt(sum(x * x for x in n))
            if length > 1e-12:
                out.append(((a, b, c), tuple(x / length for x in n)))
    return out


def y_up(v, scale):
    """CAD (x, y, z) to glTF (x, z, -y)."""
    return (v[0] * scale, v[2] * scale, -v[1] * scale)


def srgb_to_linear(hex_color):
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]


def round6(value):
    return round(value, 6) + 0.0


def build_glb(parts):
    """One mesh per emitted part, all on the shared palette material. Returns (bytes, stats, palette)."""
    blob, views, accessors, meshes, nodes, palette = bytearray(), [], [], [], [], {}
    low, high, triangles = [math.inf] * 3, [-math.inf] * 3, 0

    def accessor(values, extra=None):
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(values) * 4, "target": 34962})
        blob.extend(struct.pack(f"<{len(values)}f", *values))
        accessors.append({"bufferView": len(views) - 1, "componentType": 5126, "count": len(values) // 3,
                          "type": "VEC3", **(extra or {})})
        return len(accessors) - 1

    for part in parts:
        mesh = facets(part["shape"])
        palette.setdefault(part["color"], {"name": part["name"], "color": part["color"], "parts": []})
        palette[part["color"]]["parts"].append(part["name"])
        if not mesh:
            continue
        triangles += len(mesh)
        for corners, _ in mesh:
            for corner in corners:
                for k in range(3):
                    low[k], high[k] = min(low[k], corner[k]), max(high[k], corner[k])
        positions = [x for corners, _ in mesh for corner in corners for x in y_up(corner, 0.001)]
        normals = [x for _, normal in mesh for _ in range(3) for x in y_up(normal, 1.0)]
        packed = struct.unpack(f"<{len(positions)}f", struct.pack(f"<{len(positions)}f", *positions))
        bounds = {"min": [min(packed[k::3]) for k in range(3)], "max": [max(packed[k::3]) for k in range(3)]}
        attributes = {"POSITION": accessor(positions, bounds), "NORMAL": accessor(normals),
                      "COLOR_0": accessor(srgb_to_linear(part["color"]) * (len(mesh) * 3))}
        meshes.append({"name": part["name"], "primitives": [{"attributes": attributes, "material": 0, "mode": 4}]})
        nodes.append({"name": part["name"], "mesh": len(meshes) - 1})
    require(triangles > 0, "the emitted parts produced no triangles")
    size = [round6((high[k] - low[k]) * 0.001) for k in range(3)]
    stats = {"triangles": triangles, "sizeM": [size[0], size[2], size[1]], "minUpM": round6(low[2] * 0.001),
             "materials": 1, "drawCalls": len(meshes), "parts": len(parts), "hasRig": False, "hasIk": False}
    zones = list(palette.values())
    gltf = {
        "asset": {"version": "2.0", "generator": "kernelCAD build123d catalog",
                  "extras": {"kernelcad": {"stats": stats, "palette": zones}}},
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
        "materials": [{"name": PALETTE_MATERIAL,
                       "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0,
                                                "roughnessFactor": 1}}],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }
    text = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    glb = (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(text), b"JSON") + text
           + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    return glb, stats, zones


def write_step(parts, path):
    """Exact B-Rep of every part, named. Colours stay in the GLB: OCCT writes STEP
    colour styles in an order that changes from run to run, and catalog downloads
    must be byte-reproducible."""
    import build123d as bd
    for part in parts:
        part["shape"].label = part["name"]
    assembly = bd.Compound(children=[part["shape"] for part in parts])
    require(bd.export_step(assembly, path, timestamp=STEP_TIMESTAMP), "STEP export failed")


def run(args):
    import build123d  # noqa: F401  (fail early, before the script, when the engine is missing)
    overrides = {}
    if args.params:
        with open(args.params, encoding="utf-8") as fh:
            overrides = json.load(fh)
        require(isinstance(overrides, dict), "--params must hold a JSON object")
    with open(args.source, encoding="utf-8") as fh:
        code = fh.read()
    prelude = Prelude(overrides)
    namespace = {"__name__": "__kernelcad_catalog__", "__file__": os.path.abspath(args.source), "meta": prelude.meta,
                 "param": prelude.param, "presets": prelude.presets, "emit_part": prelude.emit_part}
    try:
        exec(compile(code, args.source, "exec"), namespace)
    except AssetError:
        raise
    except Exception as exc:
        line = next((frame.lineno for frame in reversed(traceback.extract_tb(exc.__traceback__))
                     if frame.filename == args.source), getattr(exc, "lineno", None))
        raise AssetError(f"line {line}: {type(exc).__name__}: {exc}") from exc
    prelude.check()
    glb, stats, palette = build_glb(prelude.parts)
    if args.max_triangles is not None:
        require(stats["triangles"] <= args.max_triangles,
                f"{stats['triangles']} triangles exceeds triangleBudget {args.max_triangles}")
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "asset.glb"), "wb") as fh:
        fh.write(glb)
    if args.step:
        write_step(prelude.parts, os.path.join(args.out, "asset.step"))
    result = {"meta": prelude.meta_value, "params": list(prelude.params.values()), "presets": prelude.preset_table,
              "palette": palette, "stats": stats}
    with open(os.path.join(args.out, "result.json"), "w", encoding="utf-8") as fh:
        json.dump(result, fh)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source")
    parser.add_argument("--out", required=True)
    parser.add_argument("--params")
    parser.add_argument("--max-triangles", type=int)
    parser.add_argument("--step", action="store_true")
    args = parser.parse_args()
    try:
        run(args)
    except AssetError as exc:
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)
    except ImportError as exc:
        print(f"error: build123d is not available in this Python ({exc}); set KERNELCAD_CAD_PYTHON", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
