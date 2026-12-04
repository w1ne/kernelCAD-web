# Offset a rounded slot or obround boss with offsetFaces

The [9-second MP4](./demo.mp4) shows a local OCCT recompute of
[`slot-plate.kcad.ts`](./slot-plate.kcad.ts). It does not show deployed
behavior or a fabricated part. The frames come from `kernelcad render` output.

## Result

`Shape.offsetFaces(faces, distance)` now offsets every wall of a closed loop of
planes and partial cylinders as one ring. Before this change, a selection with a
cylinder and other faces threw `feature.face-edit.rejected`
(`FACE_EDIT_INCONSISTENT: select one cylindrical face at a time`).

The fixture is a 90 x 40 x 8 mm plate with a 30 x 12 mm R4 through slot and a
10 mm tall 30 x 12 mm R4 obround boss. Measured values from
[verification.json](./verification.json):

| Edit | Measured volume change | Analytic |
| --- | --- | --- |
| Slot walls, `-1` mm (slot widens to 32 x 14 R5) | -642.195 mm³ | -642.195 mm³ |
| Boss walls, `+1` mm (boss grows to 32 x 14 R5) | +802.744 mm³ | +802.743 mm³ |

All eight corners measure R5 after the edit. The part has 23 faces before and
after and stays one valid solid. The boss top face stays at z = 18 mm.

## Limits

The walls must be parallel to one cylinder axis, span the same height and close
into one loop. Corners selected without their straight walls, walls of different
heights, walls that end on a fillet or chamfer instead of a flat face square to
the axis, and a distance that collapses the profile are refused by name.
`moveFaces` and the SMLib path are unchanged.

## Reproduce

From the repository root:

```sh
npm run build
node --import tsx docs/demos/offset-faces-wall-loop/capture.mts
node --import tsx docs/demos/offset-faces-wall-loop/make-video.mts
npx vitest run tests/integration/modeling/wallLoopOffset.test.ts
```

[`video-evidence.json`](./video-evidence.json) holds the video settings and
hashes. The [poster](./poster.png) and one frame per scene of the MP4 were
inspected: the slot is wider in the top view, the boss is larger in the 3/4
view, and the captions match `verification.json`.
