# Boat trailer support repair

[Watch the 9-second MP4](demo.mp4) or open the [original](before.png),
[repaired](after.png), and [high-visibility](high-visibility.png) renders.
Two galvanized crossmembers and four posts join the bunks to the steel chassis.
The extended tongue reaches the coupler and the jack post. The orange preset
makes the chassis and galvanized supports easy to distinguish.

The video shows locally evaluated geometry from the [CC0 asset source](../../../catalog/kits/marine/boat-trailer.kcad.ts).
The prop's jack foot sits below the wheel contact plane. This repair covers
the chassis connections and provides visual evidence for a scene prop.

## Reproduce

Run from the repository root with Node and FFmpeg installed.

```sh
npx tsx artifacts/catalog-demos/marine-boat-trailer-20261202/capture.ts
npx tsx scripts/renderCatalogPreviews.ts boat-trailer
npx tsx scripts/buildAssetCatalog.ts
npx tsx scripts/checkChangedCatalogPreviews.ts --base 31d1cb2c6
npx vitest run tests/integration/catalog/boatTrailerConnectivity.test.ts
```

The [capture source](capture.ts) records the baseline commit and selects the
authored preset. It exports GLB with the 1,800-triangle budget, renders the meshes
at 512 × 512 with the catalog's 35° yaw and 22° pitch, then encodes a 1024 × 512
H.264 video at 24 fps. Frames at 2 and 7 seconds were inspected for visible
contacts and readable captions.

## Verification

- The local catalog preview gate measured zero changed pixels against a fresh
  render. Applying the same comparison to the original trunk preview failed
  the gate with a mean channel difference of 1.125/255.
- All four [mesh regressions](../../../tests/integration/catalog/boatTrailerConnectivity.test.ts)
  passed. The original source failed the scale-1 checks at the tongue and jack
  and lacked the bunk crossmembers. Both repaired finishes and the three scale
  cases export inside the budget at 396 triangles.
- The Marine quality gate reported 40/40 (100%). The catalog-wide structural
  gate reported 2,396/2,402 (99.75%), with the same six flagged sources as trunk.
