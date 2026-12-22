# Draft warns when it tapers walls you did not select

The [9-second MP4](./demo.mp4) shows a local OCCT recompute of
[`rounded-housing.kcad.ts`](./rounded-housing.kcad.ts). It does not show
deployed behavior or a moulded part. The frames come from `kernelcad render`
output.

## Result

`Shape.draft()` follows tangent edges. On a box with filleted vertical edges,
`draft(5, { face: 'front' })` also tapers the four fillets and the back, left
and right walls. The geometry is unchanged by this change. The new warning
`feature.draft.tangent-propagated` now names the extra faces. Before this
change, the build returned no diagnostic.

Measured values from [verification.json](./verification.json), 40 x 30 x 20 mm
box, R3 vertical corners, 5 degrees about the bottom plane, pull +Z:

| Build | Volume | Analytic | Diagnostic |
| --- | --- | --- | --- |
| `fillet(3)` then `draft(5, front)` | 21550.049 mm³ | 21550.049 mm³ (whole wall loop) | `feature.draft.tangent-propagated`: 7 unselected faces, 3 planar walls |
| `draft(5, front)` on a sharp box | 23300.091 mm³ | 23300.091 mm³ (front only) | none |
| `draft(5, front)` then `fillet(3)` | 23145.282 mm³ | not computed | none |

All three results are one valid solid.

## When the warning fires

It fires when a propagated face is a planar wall. Blends between selected walls
do not count: drafting all four walls of the rounded box tapers the fillets too,
and stays silent.

To taper only one wall, draft before you fillet the edges that join it to its
neighbours. To keep the whole loop drafted, select every wall of the loop.

## Reproduce

From the repository root:

```sh
npm run build
node --import tsx docs/demos/draft-tangent-propagation/capture.mts
node --import tsx docs/demos/draft-tangent-propagation/make-video.mts
npx vitest run tests/integration/modeling/draftTangentPropagation.test.ts
```

[`video-evidence.json`](./video-evidence.json) holds the video settings and
hashes. One frame per scene was inspected: the front view shows both side walls
tapered after fillet-then-draft and vertical after draft-then-fillet, the right
view shows the back wall tapered only in the first build, and the captions
match `verification.json`.
