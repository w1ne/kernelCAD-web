# Conveyor take-up station belt repair

[Watch the 11-second MP4](demo.mp4) or compare the [original](before.png)
and [repaired](after.png) previews. The [original bend pulley](before-join.png)
shows the orange belt runs offset from the wrap. At the [repaired bend
pulley](after-join.png), the horizontal run curves into the vertical strand
without a break. The [high](high.png) and [low](low.png) views show how the
carriage and counterweight move with the belt loop when changing travel.

The video shows local GLB exports of the
[CC0 model](../../../catalog/kits/mining/conveyor-take-up-station.kcad.ts).
Travel settings give three static scene configurations. The close-ups hide
the frame and highlight the belt in orange and the pulleys in blue.

## Five-preview audit

| Asset | Visible features and observation |
| --- | --- |
| Conveyor take-up station | Braced tower, yellow access rails and green pulleys. The source and a focused re-render exposed gaps at the belt wraps. Repaired in this change. |
| Overband belt magnet separator | A cleated belt hangs crosswise above the ore conveyor, with a drive and a side chute. |
| Ore-pass grizzly | Steel screen bars span the concrete tipping point. The striped stop and pedestal breaker identify the loader side and oversize handling. |
| Radial stacker conveyor | A trussed boom rises from a pivot and wheeled support to the head and stockpile. |
| Mine sump pump | A red vertical spindle pump and valves stand over the pit, with a flanged riser and yellow rails. |

These observations use the checked-in Mining previews at `d9c839712`.

## Reproduce

From the repository root with Node and FFmpeg installed:

```sh
npx tsx artifacts/catalog-demos/mining-conveyor-take-up-20261202/capture.ts
npx tsx scripts/renderCatalogPreviews.ts conveyor-take-up-station
npx tsx scripts/buildAssetCatalog.ts
npx tsx scripts/checkChangedCatalogPreviews.ts --base d9c839712
npx vitest run tests/integration/catalog/conveyorTakeUpBelt.test.ts
```

The [capture source](capture.ts) exports both revisions through the low-poly
GLB exporter. The video starts with the catalog's 35° yaw and 22° pitch, then
uses a cropped orthographic view of the bend pulley, then shows the high and
low travel settings at 15° yaw and 10° pitch. The H.264 video is
1024 × 512 pixels at 24 fps. Frames at 1, 4 and 9 seconds were inspected for
readable captions, a visible belt wrap and the change in counterweight height.

## Local verification

The [exported mesh test](../../../tests/integration/catalog/conveyorTakeUpBelt.test.ts)
checks the 1,200 mm width at the straight-to-wrap transitions and the
underside of the take-up pulley. High, mid and low passed at scales 0.7, 1
and 1.3 respectively. All three cases failed on the original source.

The default preview is 2,872 triangles against a budget of 4,400. The
changed-preview gate measured zero changed pixels against a fresh render.
The hosted catalog binding check accepts the belt's `prismSideY` extrusion.
The revised source reproduced the preview and demo byte for byte.
The Mining kit scored 50/50 (100%) on the structural gate. The full catalog
scored 2,396/2,402 (99.75%). The generated asset page, preview, default STEP
and four GLB downloads were verified locally.
