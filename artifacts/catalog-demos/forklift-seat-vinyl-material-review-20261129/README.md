# Forklift seat vinyl review

This bundle records a semantic material correction to the existing industrial
plant forklift asset. The seat cushion and back used to share the rubber control
with tyres and the floor plate. They now have a separate dark vinyl control.
The LPG bottle, wheel rims and other fittings retain their silver metal finish.
The forklift silhouette and 3,388-triangle geometry are unchanged.

The asset exposes four editable material colors: `body`, `frameSteel`, `rubber`
and `seatVinyl`. The `weathered`, `highVisibility` and `electric-blue` presets
set the upholstery color alongside the other finish controls.

## Review evidence

- [`preview-review.md`](preview-review.md) records the five industrial previews
  checked, why the forklift was selected, and the catalog quality-gate result.
  `verification/kit-quality-full.txt` shows the forklift passing at 7 color
  calls, 1 preset and 16 geometry calls; the kit’s remaining thin asset is
  `roller-conveyor-line`.
- [`before-after.png`](before-after.png) compares the original and regenerated
  512 × 512 catalog renders. The final preview is also retained in `after/`.
- [`tests/integration/catalog/forkliftSeatVinylMaterial.test.ts`](../../../tests/integration/catalog/forkliftSeatVinylMaterial.test.ts)
  checks the exported GLB materials, presets, dimensions and triangle budget.
- `verification/` retains lint, test, preview, catalog-index and open-target
  search results.
- [`make_demo.py`](make_demo.py), [`demo-settings.json`](demo-settings.json),
  the [12-second MP4](forklift-seat-vinyl-material-review.mp4) and
  [`verification/video-inspection.png`](verification/video-inspection.png)
  retain the demo source, settings and decoded-frame review evidence.

The preview and GLB regression are local catalog evidence. They do not claim
simulation, deployment, manufacturing or hardware acceptance. The branch is
not deployed.
