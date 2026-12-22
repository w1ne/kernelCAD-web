# Import an open PLY or OBJ surface mesh as a shell

The [8-second MP4](./demo.mp4) shows a local replay of `lib.fromPLY` and
`lib.fromOBJ` with `{ allowOpen: true }`. The input is an open tube exported by
Blender 4.0.2: 32 quads, radius 20 mm, height 30 mm, and no end caps. Scans and
surface exports often have open boundaries like this. Before this change, both
importers refused every open mesh and had no opt-in; `lib.fromSTL` already had
`allowOpen`. A call without the option still refuses the mesh, and the hint
now names `{ allowOpen: true }`.

With the option, the triangles are sewn into one open B-rep shell. The import
record has `isSolid: false`. Area, bounds and display tessellation work; volume
and booleans are undefined. A mesh without boundary edges must still pass every
closed-solid check, so `allowOpen` does not accept a closed mesh that is
non-manifold or wound inward.

Local OCCT recompute measured, for both files: 64 triangles from 32 quads, 64
B-rep faces, 64 free edges (two rims of 32), 40 × 40 × 30 mm bounds, and
3763.858 mm² surface area. The expected faceted area is
`32 × 2·20·sin(π/32) × 30` = 3763.858 mm²; the difference is below 2e-5 mm²
because Blender writes 8 significant digits. [Evidence](./evidence.json)
contains the measurements, the default-call refusal, and fixture and
implementation hashes; [geometry](./geometry.json) retains the captured
tessellation. These measurements apply to this fixture only.

The extracted [source frame](./source-frame.png) and [poster](./poster.png)
were visually inspected. The poster shows the tube with its outside in blue,
its inside in orange through the open top rim, and the background through the
open bottom rim.

Reproduce from the repository root:

```sh
blender -b --factory-startup -P docs/demos/fromply-open-scan/generate-fixture.py
node --import tsx docs/demos/fromply-open-scan/capture-demo.mts
node --import tsx docs/demos/fromply-open-scan/make-video.mts
npx --no-install vitest run src/modeling/backends/occt/fromPolygonMeshAllowOpen.test.ts
```

The [model script](./import-open-tube.kcad.ts) and
[video settings and hashes](./video-evidence.json) are retained. This is local
API replay and OCCT recompute, not solver simulation, deployed behavior or
hardware acceptance.
