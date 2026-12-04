# Shell outward: the body becomes the cavity

The [9-second MP4](./demo.mp4) shows a local OCCT recompute of
[`module-sleeve.kcad.ts`](./module-sleeve.kcad.ts). It does not show deployed
behavior or a printed part. The frames come from `kernelcad render` output.

## Result

`Shape.shell(t, { face, direction: 'outward' })` keeps the body as the cavity
and grows the wall outside it. Before this change, `shell()` refused the
`direction` key (`feature.invalid-args`, `opts.direction`) and any thickness
≤ 0, so a sleeve around a known envelope needed a hand-built offset and a
boolean.

Measured values from [verification.json](./verification.json), 40 x 30 x 20 mm
envelope, R3 vertical corners, 2 mm wall, top face open:

| Build | Volume | Analytic | Bounding box |
| --- | --- | --- | --- |
| `shell(2, { face: 'top', direction: 'outward' })` | 8594.389 mm³ | 8594.389 mm³ | 44 x 34 x 22 mm |
| `shell(2, { face: 'top' })` (default inward) | 7012.938 mm³ | 7012.938 mm³ | 40 x 30 x 20 mm |
| outward sleeve `.union(envelope)` | 32439.876 mm³ | 32439.876 mm³ | 44 x 34 x 22 mm |

All three results are one valid solid. The union equals the full outer block,
so the pocket has no gap and no overlap with the envelope.

## Behavior

- The outward wall uses the intersection join first: each face moves out by
  `t`, so a sharp body edge stays a sharp outer edge and an R3 corner becomes
  R5. This mirrors the inward cavity, whose corners are also sharp. The arc
  join (rounded outer edges) is the fallback.
- The default stays `'inward'`. An outward shell needs `face`. `closed: true`
  with `direction: 'outward'` is refused.
- Limit: when every join mode fails, the build reports
  `feature.kernel-failed`. A 40 x 30 x 20 mm box filleted on all edges is such
  a case. The inward offset-and-subtract fallback is not used outward.

## External reference

Documentation coverage only, not measured behavior: the Onshape Shell help
(https://cad.onshape.com/help/Content/shell.htm, read 2026-12-04) says "Click
the Opposite direction arrow to form the shell outside the part face." It does
not state how outer edges are formed.

## Reproduce

From the repository root:

```sh
npm run build
node --import tsx docs/demos/shell-outward/capture.mts
node --import tsx docs/demos/shell-outward/make-video.mts
npx vitest run tests/integration/modeling/shellOutward.test.ts tests/integration/shell-option-keys.test.ts
```

[`video-evidence.json`](./video-evidence.json) holds the video settings and
hashes. One frame per scene was inspected: the hero shows the open-top sleeve
with a uniform rim and rounded outer corners; the top views show the inward
pocket inset from the outer edge and the outward pocket at full envelope size;
the fit view shows the sleeve open and the union as a closed block. Each
`--separate` view is fit to its own frame, so the two top views are not at the
same scale; the captions give the measured sizes.
