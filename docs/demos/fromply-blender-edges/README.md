# Import a Blender PLY export that contains a loose edge

The [8-second MP4](./demo.mp4) shows a local `lib.fromPLY` replay of a closed
L-bracket exported by Blender 4.0.2, followed by a 4 mm through-hole. The mesh
also has one loose drill-axis edge. Blender writes loose edges as an
`element edge` block after the faces; earlier `lib.fromPLY` refused any element
other than `vertex` and `face`. The importer now reads that block in declaration
order and discards it. A loose edge has no volume and does not become solid
geometry. The visuals use the OCCT tessellation captured during the replay. The
extracted [source frame](./source-frame.png) and [result frame](./poster.png)
were visually inspected: the L shape and the drilled hole are visible, with
faint triangulation seams near the hole in the software rendering.

The [fixture generator](./generate-fixture.py) imports the retained ASCII
L-bracket into Blender, adds the loose edge from (25, 5, -1) to (25, 5, 6), and
exports [ASCII](./l-bracket.ply) and [binary little-endian](./l-bracket-binary.ply)
PLY. Local OCCT recompute measured one valid solid, 40 × 30 × 5 mm bounds,
3000 mm³ volume and 1900 mm² surface area. The drilled solid was also valid and
removed 62.83185 mm³. [Evidence](./evidence.json) contains the measurements,
fixture and implementation hashes; [geometry](./geometry.json) retains the
captured tessellation. These measurements apply to this fixture only.

Reproduce from the repository root:

```sh
blender -b --factory-startup -P docs/demos/fromply-blender-edges/generate-fixture.py
KCAD_PLY_DEMO_DIR=docs/demos/fromply-blender-edges node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts
KCAD_PLY_DEMO_DIR=docs/demos/fromply-blender-edges node --import tsx docs/demos/fromply-l-bracket/make-video.mts
npx --no-install vitest run src/kernel/backends/occt/importPly.test.ts src/modeling/backends/occt/fromPLY.test.ts
```

The [model script](./import-l-bracket.kcad.ts) and
[video settings and hash](./video-evidence.json) are retained. The capture and
video programs are shared with the [original bracket replay](../fromply-l-bracket/README.md).
This is local API replay and OCCT recompute, not solver simulation, deployed
behavior or hardware acceptance.
