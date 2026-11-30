# Keep fixed overlaps out of a swept-collision report

This local replay checks the same authored assembly in two ways. The static
interference check reports a 180 mm³ overlap between the base and clamp. The
90° joint sweep measures the moving pairs, reports no moving collision, and
leaves the base/clamp pair to the static result.

## Reproduce

From the repository root:

```sh
sh docs/demos/swept-static-pairs-20261130/render-demo.sh
```

The capture runs `checkInterference` and the local `checkSweptCollisionTool`
against [`static-pair-sweep.kcad.ts`](static-pair-sweep.kcad.ts). The sweep
uses `swing` over `[0, 90, 2]` degrees and a `0.01 mm³` cutoff. The renderer
creates a 7-second, 1280×720 H.264 explanation from the measured result. The
moving-bar drawing is schematic; it does not claim a physics simulation.

## Evidence

- `static-pair-sweep.kcad.ts`: three-part fixed-overlap and hinged-bar fixture.
- `settings.json`: exact tool and video settings.
- `capture-demo.mts`: both local engine invocations and measured assertions.
- `verification.json`: source hash, request, static volume, swept-pair counts,
  diagnostics, and verification limits.
- `render-demo.py` and `render-demo.sh`: video source and invocation.
- `swept-static-pairs.mp4`: annotated local replay.
- `visual-inspection.png` and `video.json`: inspected frames and encoded video
  properties.

The replay verifies local static and swept geometry checks. It does not verify
dynamic physics, deployed behavior, or hardware acceptance.
