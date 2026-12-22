# Industrial Plant weigh hopper

The [before preview](before.png) shows a solid gold top. The [corrected
preview](after.png) shows a gold rim around the empty steel bin. The
[overhead view](cavity.png) and the [native top view](native-top.png) reveal
the tapered liner and closed slide blade.
The [underside view](outlet.png) shows the rectangular outlet above the floor
and the load-cell mounts at the tops of the legs.

[Watch the 12-second demo](demo.mp4). It compares the two catalog revisions,
looks into the corrected bin and under the outlet, then applies the
`weathered` preset and changes scale to 0.80 in the
[editable source](../../../catalog/kits/industrial-plant/weigh-hopper.kcad.ts).
At default scale the envelope is 561.6 × 475.2 × 581.3 mm in X, Y, Z. The
default and edited GLBs each use 612 of the 1,400 budgeted triangles.

## Five-preview audit

I inspected the checked-in color previews at
`01892e49734bb2dbb55d1eaf4348a04dab07dfa4` and found no open issue or PR
targeting these five assets when the audit began.

| Asset | Visible in the original preview |
| --- | --- |
| Weigh hopper | A gold slab seals the entire top. The taper and gate below suggest a batch hopper, but the bin has no opening to receive material. |
| Vibratory feeder | The long inclined pan and side motor read as a feeder. Its pan has a flat top and its four supports look like solid posts. |
| Grating walkway module | Handrails and crossbars read as an elevated walkway. The gold deck appears solid between the crossbars. |
| Steam header manifold | Five raised branches and a central gauge read as a manifold. A visible gap separates the header from the base. |
| Axial flow fan | Five blades and the central hub are visible inside the open faceted shroud. A post and two braces support it. |

## Reproduce the local evidence

```sh
npx tsx artifacts/catalog-demos/industrial-plant-weigh-hopper-20261203/capture.ts
npx tsx scripts/renderCatalogPreviews.ts weigh-hopper
npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/weigh-hopper
npx tsx scripts/checkChangedCatalogPreviews.ts --base 01892e49734bb2dbb55d1eaf4348a04dab07dfa4
npx vitest run tests/integration/catalog/weighHopperCavity.test.ts
node dist/cli/index.js interference --json catalog/kits/industrial-plant/weigh-hopper.kcad.ts
node dist/cli/index.js render inspect catalog/kits/industrial-plant/weigh-hopper.kcad.ts /tmp/hopper-native \
  --width 512 --height 512 --views front,right,top,iso --no-watermark --screenshot-timeout 12000
```

The [capture source](capture.ts) exports both revisions through the catalog GLB
pipeline. The corrected source SHA-256 is
`581b860773f943feb03ad8de1cd29a000a312ce8a038eb43e3542b5abb52903c`.
The original and corrected catalog views use 35° yaw and 22° pitch. The cavity
and underside views use 66° and −24° pitch. The scale comparison uses the same
0.95 m framing for both views. The H.264 recording is 1024 × 512 pixels at
24 fps. Frames at 2, 6, and 10 seconds showed the open rim, the blade at the
bottom of the taper, and the change in size and color.

The [GLB regression](../../../tests/integration/catalog/weighHopperCavity.test.ts)
checks where rays first meet solid geometry from the mouth and outlet at
scales 0.65, 1, and 1.35. It also checks the tapered wall, support seating,
outlet clearance, overall envelope, and triangle budget. On the original
model, all three cases hit the lid at 581.3 mm before reaching the gate.
The [native interference check](interference.json) reports zero penetrating
pairs across 34 comparisons of the 25 parts at default scale. The four support
pads follow the sloping exterior so their faces seat against the wall.
The named materials and presets pass the structural quality gate for this
asset. The before/after renders and measurements describe local scene
geometry. The demo is a replay of local exports.
