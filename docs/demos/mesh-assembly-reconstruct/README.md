# Rebuild a Blender multi-object export as one assembly script

[demo.mp4](./demo.mp4) shows `mesh_to_features({ assembly: true })` (CLI
`kernelcad reconstruct <file> --assembly`) on two OBJ exports from Blender
4.0.2:

1. `revolute_joint.obj`: 3 `o` objects (ClevisBracket, Link, Pin).
2. The rebuilt `assembly()` script: all 3 parts are parametric and faithful
   (volume IoU 1.0000 / 0.9999 / 0.9985, max deviation 0.004 mm each). The
   pin is measured coaxial with both Ø6.2 bores at 0.101 mm radial clearance,
   and the tool emits the shared param `fit1Clearance` = 0.1 mm.
3. `set_param clevisBracke_crossHole1Diameter 8`, then re-evaluate: the pin
   volume goes from 1413.717 mm³ to 2389.181 mm³ (π · 3.9² · 50), and the
   clevis volume goes from 17402.092 mm³ to 17161.195 mm³.
4. `grip_housing.obj`: the knob is parametric. The housing and the organic
   grip are `lib.fromSTL` mesh fallbacks with
   `reconstruct.assembly.part-unsupported`. The tool measures 72.0696 mm³ of
   housing/grip interference.

## Replay and verification

- Inputs and generator: [`examples/reconstruct/blender-assembly/`](../../../examples/reconstruct/blender-assembly/)
- Replay: `node --import tsx docs/demos/mesh-assembly-reconstruct/make-demo.mts`
- Measured results: [`evidence.json`](./evidence.json)
- Video settings and hashes: [`video-evidence.json`](./video-evidence.json)
- Final frame: [`poster.png`](./poster.png)
- Tests: `npx vitest run tests/integration/fast/meshToFeaturesAssembly.test.ts tests/unit/reconstruct/meshObjects.test.ts`

The script calls the registered MCP tools (`mesh_to_features`, `set_param`)
and evaluates the scripts through the local OCCT recompute. The views are
flat-shaded, z-buffered rasters of the source triangles (scene 1) and of the
evaluated parts (scenes 2–4). One frame from each scene was extracted from
the MP4 and checked by eye after generation.

This is a local tool and OCCT recompute replay. It does not show a solver
simulation, deployed behavior or hardware acceptance.

## Editing a block with a blind bore

[Watch the blind-bore replay](./blind-bore.mp4). Assembly reconstruction keeps
an interior blind-bore floor at its measured position when an outer-dimension
edit moves the entry face. The emitted depth parameter still lets you adjust
the floor directly. A bore that terminates at a driven face follows that face.

In the replay, `set_param` lengthens the reconstructed block from 40 to 45 mm.
The bore depth grows from 10 to 15 mm, its floor stays at X = 30 mm, and the
seated pin has zero solid overlap. Before the fix, the same edit moved the
floor to X = 35 mm and produced 132.104 mm³ of overlap.

- [Fixture source](./blind-bore-fixture.kcad.ts) and [measured evidence](./blind-bore-evidence.json).
- Replay with Node.js 24 and FFmpeg using `node --import tsx docs/demos/mesh-assembly-reconstruct/make-blind-bore-demo.mts`.
- Both frames show OCCT cross-sections at Z = 15 mm from the locally rebuilt solids.

## Recovering 3MF object labels

[Watch the 3MF round trip](./3mf-names.mp4). Assembly reconstruction returns
the decoded 3MF object label as `sourceName`. It derives a unique script
identifier from that label. In the replay, `Guide &amp; Seat` in the archive
returns as `Guide & Seat` and becomes `guide_Seat` in the rebuilt script.

- [Fixture source](./3mf-names-fixture.mts) and [measured evidence](./3mf-names-evidence.json).
- Replay with Node.js 24 and FFmpeg using `node --import tsx docs/demos/mesh-assembly-reconstruct/make-3mf-names-demo.mts`.
- Both frames show actual values from the local 3MF export and OCCT reconstruction.

## Preserving 3MF dimensions

[Watch the 3MF scale replay](./3mf-units.mp4). Export the guide and pin in
centimetres. Put an optional XML attribute containing `A > B` before
`unit = 'centimeter'`, and put the guide label `Guide & Seat > id='999'`
before its real object ID. Pass the archive to `mesh_to_features` with
`assembly: true`. The guide keeps its full label and the two rebuilt
editable solids measure 40 × 36 × 30 mm and 16 × 5.8 × 5.8 mm.

- [Fixture generator](./3mf-names-fixture.mts) and [measured evidence](./3mf-units-evidence.json).
- Replay with Node.js 24 and FFmpeg using `node --import tsx docs/demos/mesh-assembly-reconstruct/make-3mf-units-demo.mts`.
- The frame shows an OCCT cross-section at Z = 15 mm from the locally rebuilt solids.

## Selecting the primary 3MF model

[Watch the primary model replay](./3mf-primary-model.mp4). The fixture adds a
second model at `3D/3dmodel.model`, then points the package's StartPart
relationship at `3D/primary.model`. With `assembly: true`, `mesh_to_features`
rebuilds the guide and pin from the primary model. The replay shows their
OCCT cross-section and measured dimensions in millimetres.

- [Fixture generator](./3mf-names-fixture.mts) and [measured evidence](./3mf-primary-model-evidence.json).
- Replay from the repository root with Node.js and FFmpeg using `node --import tsx docs/demos/mesh-assembly-reconstruct/make-3mf-primary-model-demo.mts`.

## Preserving 3MF build placement

[Watch the single-part replay](./3mf-build-placement.mp4). The centimetre 3MF
places the guide through a component and a rotated build item. The pin remains
an unused resource and exceeds the MCP tool's 1,200-triangle limit on its own.
The local CLI and MCP tool both rebuild the 1,020-triangle guide. The editable
guide measures 36 × 40 × 30 mm at minimum XYZ (44, 30, 10) mm. Its OCCT
cross-section shows the Ø6 mm, 10 mm deep blind bore opening toward +Y.

- [Fixture generator](./3mf-names-fixture.mts) and [measured evidence](./3mf-build-placement-evidence.json).
- From the repository root with Node.js 24 and FFmpeg, run `npm run build:cli:bundle` and then `node --import tsx docs/demos/mesh-assembly-reconstruct/make-3mf-build-placement-demo.mts`.

## Reconstructing a 3MF assembly from separate model parts

[Watch the Production 3MF replay](./3mf-production.mp4). The centimetre
archive stores the guide and pin meshes in separate model parts. The guide
is placed through a component and rotated 90° about Z by its build item.
The pin's build item references its mesh directly. The local CLI and MCP
tool rebuild both as named, editable parts. The OCCT cross-section at
Z = 25 mm shows the guide's blind-bore opening and the separate pin at their build
positions.

- [Fixture generator](./3mf-names-fixture.mts), [capture source](./make-3mf-production-demo.mts), and [measured evidence](./3mf-production-evidence.json).
- From the repository root with Node.js 24 and FFmpeg, run `npm run build:cli:bundle` and then `node --import tsx docs/demos/mesh-assembly-reconstruct/make-3mf-production-demo.mts`.
