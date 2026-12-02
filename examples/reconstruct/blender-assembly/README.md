# Blender assembly → one editable kernelCAD assembly

`make_assemblies.py` builds three multi-object scenes in Blender and exports
each one as an OBJ with one `o <name>` per object. `kernelcad reconstruct
--assembly` (MCP: `mesh_to_features({ file, out, assembly: true })`) rebuilds
every object on its own and writes ONE `assembly()` script per scene.

## Commands

Run from this directory. Blender 4.0.2, Node 22, CLI built from this branch.

```sh
blender -b --python make_assemblies.py -- .
kernelcad reconstruct revolute_joint.obj --assembly -o revolute_joint.kcad.ts
kernelcad reconstruct enclosure.obj      --assembly -o enclosure.kcad.ts
kernelcad reconstruct grip_housing.obj   --assembly -o grip_housing.kcad.ts
kernelcad evaluate revolute_joint.kcad.ts   # OK
kernelcad evaluate enclosure.kcad.ts        # OK
kernelcad evaluate grip_housing.kcad.ts     # OK
```

The generator gives the same bytes each run. Each reconstruction took 2–10 s
on the development machine. A mesh-fallback part is written to
`<stem>.parts/<name>.stl` next to the script, and the script loads it with
`lib.fromSTL`.

## Measured results (2026-12-01)

Thresholds for a faithful part: volume IoU ≥ 0.98 and max deviation ≤
max(0.25 mm, 0.1 % of the part diagonal).

### 1. Revolute joint (clevis bracket + link + pin): verdict `faithful`

| Part | Status | Verdict | Volume IoU | Max deviation |
|---|---|---|---|---|
| clevisBracket | parametric | faithful | 1.0000 | 0.004 mm |
| link | parametric | faithful | 0.9999 | 0.004 mm |
| pin | parametric | faithful | 0.9985 | 0.004 mm |

Relationships:
- coaxial clevisBracket Ø6.2 bore / link Ø6.2 bore, axial overlap 27 mm.
- coaxial clevisBracket Ø6.2 bore / pin Ø5.998 (measured on the 64-facet pin), radial clearance 0.101 mm. The design value is 0.1 mm.
- coaxial link Ø6.2 bore / pin, radial clearance 0.101 mm.
- clearance: clevisBracket/link 0.5 mm, clevisBracket/pin 0.0997 mm, link/pin 0.0997 mm. No interference.
- Fit param `fit1Clearance` = 0.1 mm: `pin.radius = clevisBracke_crossHole1Diameter / 2 − fit1Clearance`. The clevis prefix is shortened to `clevisBracke` because `clevisBracket_crossHoles2Diameter` would be longer than the 32-character `param()` name limit.
- Fit param `fit2Clearance` = 0.1 mm: the link bore follows the pin, `link.crossHole1Diameter = 2 × (pin.radius + fit2Clearance)`. The link bore has no `param()` of its own.

Edit check: each bore is placed with `at` from the part's profile origin, and
the clevis cross bore depth is `crossHole1Depth.add(length).subtract(40)`, so
it still runs to the far prong. With `link_width` 52 → 60 and
`clevisBracke_length` 40 → 48, `kernelcad interference` reports no
interferences, and both Ø6.2 bores stay on the pin axis. Before this
placement, the width edit alone moved the link bore 4 mm off the axis
(link/pin interference 582 mm³), and the length edit failed to evaluate.

Bore edit check: with `clevisBracke_crossHole1Diameter` 6.2 → 8, the pin
grows to Ø7.8 and the link bore regenerates to Ø8, and the assembly check of
`verify` reports no interference. Before `fit2Clearance`, the link bore stayed
Ø6.2 and the same edit gave 475 mm³ of link/pin interference.

### 2. Enclosure (base + lid + 4 screw stand-ins): verdict `partial`

| Part | Status | Verdict | Volume IoU | Max deviation |
|---|---|---|---|---|
| base | mesh-fallback | approximate | 0.9975 | 4.585 mm |
| lid | parametric | faithful | 1.0000 | 0.002 mm |
| screw1–screw4 | parametric | faithful | 0.9986 | 0.004 mm |

Relationships:
- planar-contact base/lid: gap 0 mm, footprint 4800 mm².
- planar-contact lid/screwN (head on lid): gap 0 mm, footprint 36 mm² each.
- coaxial base bores / lid holes (4 × Ø3.4).
- coaxial base bore / screw shank and lid hole / screw shank: radial clearance 0.2006–0.2008 mm. The design value is 0.2 mm. The Ø6 screw heads are coaxial with the bores but have no axial overlap, so no clearance is reported for them.
- clearance: base/screwN 0.1975 mm (the base is facets, and its 64-gon bore is inscribed in the Ø3.4 circle), lid/screwN 0 mm (head contact), base/lid 0 mm.
- Fit params `fit1Clearance`–`fit4Clearance` = 0.2 mm link each screw shank radius to `lid_holes1Diameter`. No fit links to the base, because the base is not parametric.

Why the base falls back: the single-part rebuild emits `holes1Depth` 25 mm
for the four blind Ø3.4 bores. The bores are 20 mm deep in the source, so the
largest deviation is 4.585 mm at the bore bottoms.

### 3. Housing + knob + organic grip: verdict `partial`

| Part | Status | Verdict | Volume IoU | Max deviation |
|---|---|---|---|---|
| housing | parametric | faithful | 0.9999 | 0.006 mm |
| knob | parametric | faithful | 0.9983 | 0.010 mm |
| grip | mesh-fallback | refused (best pass `failed`) | 0.6482 | 7.197 mm |

Relationships:
- coaxial housing Ø10 bore / knob Ø9.8 shaft: radial clearance 0.1 mm.
- planar-contact housing/knob (cap on the top face): gap 0 mm, footprint 256 mm².
- clearance housing/grip: INTERFERENCE, overlap volume 72.07 mm³. The grip is pressed into the housing face in the source scene; the overlap is real.
- clearance knob/grip: 41.76 mm.
- Fit param `fit1Clearance` = 0.1 mm: `knob.step1Radius = housing_hole1Diameter / 2 − fit1Clearance`.

The housing has two holes of different sizes on one face. The default
single-part rebuild places them with `{ u, v }` from the face centroid and
puts the Ø5 hole 0.433 mm off (max deviation 0.434 mm, verdict
`approximate`). Assembly mode places each bore with `at` from the profile
origin, so the housing rebuilds `faithful`. The single-part default output is
unchanged.

Why the grip falls back: it is a freeform surface. No plane, cylinder or
supported feature represents it.

## What is not rebuilt as features

These parts fall back to `lib.fromSTL` facets with
`reconstruct.assembly.part-unsupported`:

- freeform and organic surfaces;
- variable-radius blends and chamfers;
- threads;
- lofts and sweeps;
- bores and bosses not parallel to one of the three axes of the part's own
  extrusion frame, and tilted planes;
- any part whose rebuild is not `faithful`, including the blind-depth
  defect of the enclosure base above.

Relationships are measured, never turned into mates. Add connectors and
mates yourself where the design needs them.
