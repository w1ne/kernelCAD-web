# Shell outward on a body rounded on every edge

`box(40, 30, 20).fillet(3).shell(1, { face: 'top', direction: 'outward' })`
now builds a 1 mm sleeve. Before this change, every
`BRepOffsetAPI_MakeThickSolid` join mode returned an invalid solid on this
body, an outward shell had no fallback, and the build reported
`feature.kernel-failed`.

![Sleeve](poster.png)

[demo.mp4](demo.mp4) (6 s, two scenes).

## Measured

From [`verification.json`](./verification.json) (local OCCT recompute; not a
deployed run or a printed part):

| Model | Measured | Analytic | Bounding box |
| --- | --- | --- | --- |
| [`rounded-fob-sleeve.kcad.ts`](./rounded-fob-sleeve.kcad.ts) | 4178.348 mm³ | 4178.348 mm³ | 42 x 32 x 22 mm |
| sleeve `.union(envelope)` | 27519.197 mm³ | 27519.197 mm³ | 42 x 32 x 22 mm |

The envelope is a 34 x 24 x 14 mm core swept by an R3 ball. Its +1 mm offset
is the same core swept by an R4 ball (Steiner formula). The sleeve is the
offset less the envelope less the 34 x 24 x 1 mm opening over the top face.
Both results are one valid solid and report `feature.shell.boolean-fallback`
(info).

## Behavior

- The fallback runs only after every thick-solid join mode fails. Bodies that
  built before (for example R3 on the vertical edges only) are unchanged.
- The wall is `offset(body, +t) − (body ∪ prism)`, where each prism is an open
  face extruded `3·t` along its normal. It mirrors the inward
  offset-and-subtract fallback.
- The outer skin is the arc-join offset, so every convex edge of the body
  gets an outer radius of `r + t`. The rim at the opening follows the offset
  blend, so it rises `t` above the open face.

## Reproduce

```sh
npm run build
node --import tsx docs/demos/shell-outward-filleted/make-demo.mts
npx vitest run tests/integration/modeling/shellOutward.test.ts
```

[`video-evidence.json`](./video-evidence.json) holds the video settings and
hashes. One frame per scene was inspected: the hero shows the open-top sleeve
with a uniform rounded rim; the fit view shows the sleeve open and the union
as a closed rounded block with a 1 mm step at the top opening.
