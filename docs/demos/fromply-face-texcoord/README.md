# Import a PLY bracket with face texture coordinates

The [8-second MP4](./demo.mp4) shows a local `lib.fromPLY` replay of a closed
L-bracket whose faces carry UV lists, followed by a 4 mm through-hole. UV values
are read and discarded; the imported solid does not retain texture data. The
visuals use the OCCT tessellation captured during the replay. The extracted
[source frame](./source-frame.png) and [result frame](./poster.png) were visually
inspected: the L shape and the drilled hole are visible, with faint triangulation
seams near the hole in the software rendering.

The generated ASCII fixture retains eight polygon faces, including two concave
caps. Local OCCT recompute measured one valid solid, 40 × 30 × 5 mm bounds,
3000 mm³ volume and 1900 mm² surface area. The drilled solid was also valid and
removed 62.83185 mm³. [Evidence](./evidence.json) contains the measurements,
fixture and implementation hashes; [geometry](./geometry.json) retains the
captured tessellation. These measurements apply to this fixture only.

Reproduce from the repository root:

```sh
node docs/demos/fromply-face-texcoord/generate-fixture.mjs
KCAD_PLY_DEMO_DIR=docs/demos/fromply-face-texcoord node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts
KCAD_PLY_DEMO_DIR=docs/demos/fromply-face-texcoord node --import tsx docs/demos/fromply-l-bracket/make-video.mts
npx --no-install vitest run src/kernel/backends/occt/importPly.test.ts src/modeling/backends/occt/fromPLY.test.ts
```

The [fixture generator](./generate-fixture.mjs), [PLY input](./l-bracket.ply),
[model script](./import-l-bracket.kcad.ts), and [video settings and hash](./video-evidence.json)
are retained. The capture and video programs are shared with the
[original bracket replay](../fromply-l-bracket/README.md). This is local API
replay and OCCT recompute, not solver simulation, deployed behavior or hardware
acceptance.
