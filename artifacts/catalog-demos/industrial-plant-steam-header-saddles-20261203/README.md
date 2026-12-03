# Industrial Plant steam header saddles

The [before preview](before.png) shows an empty gap under the distribution
header. In the [corrected preview](after.png), two dark steel saddles sit on
the gold skid and cradle the underside of the pipe. Both saddles use the
existing `steel` control. At default scale the scene measures
920 × 310 × 373.8 mm in X, Y, Z and uses 1,124 of 1,400 budgeted triangles.
The [native front view](native-front.png) shows both support contacts.

The [10-second MP4](demo.mp4) replays local GLB exports. It compares the
original and corrected models, then switches to the `weathered` preset and
sets scale to 0.80. The second comparison uses fixed framing so the size
change is visible. The [capture source](capture.ts) pins the original model
revision, exports both revisions and the edited variant, and records the
camera and FFmpeg settings. The clip is 1024 × 512 pixels at 24 fps.

## Five-preview audit

Reviewed the checked-in color previews at
`f28d45a361771bf8c957cc02510bd0ab41052c6c`. A GitHub search found no open
issue or PR targeting any of the five assets at the start of this audit.

| Asset | Visible in the original preview |
| --- | --- |
| Steam header manifold | Five raised branches and a central gauge read as a manifold. A clear gap leaves the header floating over its painted skid. |
| Vertical cage ladder | Hoops wrap around the ladder, with open space between them and visible rungs. |
| Steel access gate | Two posts flank gold rails, vertical infill and a kick plate. The fill reads as backed by a dark panel. |
| Cartridge filter housing | The lid ring, side nozzle and small feet identify a process vessel. A visible gap separates the ladder from the shell. |
| Machine guard enclosure | Four posts, opaque side and rear panels and a dark door mark out a machine guard. The panels have no visible mesh openings. |

## Reproduce the local checks

```sh
npx tsx artifacts/catalog-demos/industrial-plant-steam-header-saddles-20261203/capture.ts
npx tsx scripts/renderCatalogPreviews.ts steam-header-manifold
npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/steam-header-manifold
npx tsx scripts/checkChangedCatalogPreviews.ts --base f28d45a361771bf8c957cc02510bd0ab41052c6c
npx vitest run tests/integration/catalog/steamHeaderSaddles.test.ts
node dist/cli/index.js interference --json catalog/kits/industrial-plant/steam-header-manifold.kcad.ts
node dist/cli/index.js render inspect catalog/kits/industrial-plant/steam-header-manifold.kcad.ts /tmp/steam-header-native \
  --width 512 --height 512 --views front,right,top,iso --no-watermark --screenshot-timeout 12000
```

The [GLB regression](../../../tests/integration/catalog/steamHeaderSaddles.test.ts)
checks where rays hit the skid, both feet, both seats and the header underside at
scales 0.65, 1 and 1.35. All three cases fail against the original model because
the saddles are absent. The [native BREP comparison](interference-summary.json)
finds zero penetrations involving either saddle. The 25 existing intersections
among the header and valve components account for the interpenetration badge in
the native view. The side view also shows the separate gauge disc offset from
the pipe. This evidence covers visual geometry and contact for a catalog scene
asset.
