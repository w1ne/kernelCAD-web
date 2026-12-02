# Shipyard portable ventilation fan

[Watch the 12-second demo](demo.mp4). The [original preview](before.png)
shows a solid square panel behind the hub. The [corrected preview](after.png)
shows a circular duct with four pitched blades recessed inside. The
[front view](front.png) shows daylight between the blades and two grilles.
The [rear view](rear-preset.png) shows the central motor and its steel
supports after applying `fresh-coat` and setting scale to 0.85.

The [editable CC0 model](../../../catalog/kits/shipyard/portable-ventilation-fan.kcad.ts)
has a 490 mm frame at default scale. Frame and shroud paint, grille steel,
and impeller aluminum have separate color controls. The low-poly export
uses 1,704 of its 1,800-triangle budget.

## Five-preview audit

The original catalog previews were inspected at
`5769de251b724b486f2c1cad9be9d36a2de47614`. GitHub had no open issue
or PR targeting these five assets when the audit began.

| Shipyard asset | Observation |
| --- | --- |
| Plate rolling machine | Three polished rolls sit between painted end housings, with a curved plate visible above the rear of the rolls. |
| Pipe spool rotator | The long flanged spool reads on two pairs of orange turning rolls. Its dark near end reads as a cap in the preview. |
| Portable ventilation fan | A solid panel fills the entire air passage. The raised blade shapes and hub are on the outside of that panel. |
| Dockside service hose reel | The two circular flanges and central drum read as a reel, with a plain winding surface and an adjacent guide. |
| Electrode storage oven | The cabinet reads as a two-door oven with a side control box and top vent cap. |

## Reproduce the local evidence

```sh
npx tsx artifacts/catalog-demos/shipyard-portable-ventilation-fan-20261202/capture.ts
npx tsx scripts/renderCatalogPreviews.ts portable-ventilation-fan
npx tsx scripts/buildAssetCatalog.ts
npx tsx scripts/checkChangedCatalogPreviews.ts --base 5769de251b724b486f2c1cad9be9d36a2de47614
npx vitest run tests/integration/catalog/portableVentilationFanPassage.test.ts
```

The [capture source](capture.ts) exports both revisions through the catalog
GLB pipeline. It renders the catalog views at 35° yaw and 22° pitch, the
front at 0° yaw and pitch, and the rear at 155° yaw and 12° pitch. The
recording is H.264 at 1024 × 512 pixels and 24 fps. Frames at 2 and 9
seconds were inspected for visible blade gaps, a legible grille and labels,
and the change from gold to silver blades with the preset.

The [GLB regression](../../../tests/integration/catalog/portableVentilationFanPassage.test.ts)
checks clear axial rays in four sectors, the enclosing duct and seated
blade roots at the minimum, default and maximum scale. The original slab
blocked the axial rays at all three scales. The views and tests show
local scene geometry. Airflow and physical guard performance were outside
the scope of the checks.
