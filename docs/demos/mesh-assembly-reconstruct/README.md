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
