# Close-wound springs build with spring()

The [9-second MP4](./demo.mp4) shows a local OCCT recompute of
[`spring.kcad.ts`](./spring.kcad.ts). It does not show deployed behavior or a
fabricated part. The frames come from `kernelcad render` output.

## Result

`spring()` now sweeps a round wire along an exact helix. Before this change it
swept a 16-gon wire along a B-spline fitted through sampled helix points. From
about ten turns at a 2–3 mm pitch that sweep failed with
`feature.kernel-failed: OCCT sweep failed: <pointer>` (a bare OCCT exception
pointer that changes per run, for example `9790768`). Springs that built came
out 2.55 % under their round-wire volume.

Measured values from [verification.json](./verification.json). The analytic
volume is π·r² × wire length:

| Spring | Before | Measured now | Analytic |
| --- | --- | --- | --- |
| 10 turns, length 20, R5, wire Ø1 (fixture) | refused | 247.239 mm³ | 247.240 mm³ |
| 12 turns, length 30, R5, wire Ø1 | refused | 297.024 mm³ | 297.024 mm³ |
| 4 turns, length 16, R8, wire Ø2 | 2.55 % under | 633.653 mm³ | 633.652 mm³ |

Each result is one valid solid with the expected outer diameter.

## Construction and limits

The wire section lies in the axial plane through the helix start, as an
ellipse with semi-axes r (radial) and r / cos(helix angle) (axial). A screw
motion carries it along the helix. This is the same exact sweep that
`threadedRod` uses. `segments: n` facets that section into an inscribed
n-gon on request. `pointsPerTurn` is still accepted but only sets the
sampling of the recorded rail. It no longer changes the solid.

## Reproduce

From the repository root:

```sh
npm run build
node --import tsx docs/demos/spring-exact-helix/capture.mts
node --import tsx docs/demos/spring-exact-helix/make-video.mts
npx vitest run tests/unit/capture/springPrimitive.test.ts
```

[`video-evidence.json`](./video-evidence.json) holds the video settings and
hashes. The [poster](./poster.png) and one frame per scene of the MP4 were
inspected. The 10-turn spring shows round wire ends and even gaps, the top
view shows one coil diameter, the closed variant shows both end bars, and the
captions match `verification.json`.
