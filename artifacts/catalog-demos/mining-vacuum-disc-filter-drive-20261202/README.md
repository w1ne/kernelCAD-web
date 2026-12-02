# Vacuum disc filter drive

[Watch the 12-second demo](demo.mp4). The
[original side view](before-drive.png) shows daylight between the yellow
gearbox and blue motor. The [repaired side view](after-drive.png) shows
the flange seated against both faces. The [angled view](flange.png) shows
the bolt heads around the motor housing.

The demo also compares the [original](before.png) and [repaired](after.png)
default models, then switches to [eight discs with clean cloth](eight-discs.png).
These views show static GLB exports of the
[CC0 model](../../../catalog/kits/mining/vacuum-disc-filter.kcad.ts).

## Five-preview audit

| Mining asset | Observation |
| --- | --- |
| Heavy-duty apron feeder | The orange hopper feeds onto a row of steel apron pans between dark side skirts. The motor and drive are visible beside the discharge. |
| Crusher transfer chute | A tapering orange chute and dust duct mark the transfer between the upper and lower conveyors. The platform and ladder read clearly. |
| Conveyor metal detector arch | A blue detector arch straddles the conveyor, with a screen and three-colour signal tower on the operator side. |
| Spiral concentrator bank | Three helical troughs read as separate spirals, each fed from the elevated distributor. |
| Vacuum disc filter | A common shaft carries the discs above a row of cake chutes. A focused render and the GLB geometry confirmed that the outboard motor stopped 50 mm short of its gearbox. |

The five source previews came from `b53baccba0c00b05cdfb438b4a6b29bbe7c8238d`.

## Reproduce the local evidence

```sh
npx tsx artifacts/catalog-demos/mining-vacuum-disc-filter-drive-20261202/capture.ts
npx tsx scripts/renderCatalogPreviews.ts vacuum-disc-filter
npx tsx scripts/buildAssetCatalog.ts
npx tsx scripts/checkChangedCatalogPreviews.ts --base b53baccba0c00b05cdfb438b4a6b29bbe7c8238d
npx vitest run tests/integration/catalog/vacuumDiscFilterDrive.test.ts
```

The [capture source](capture.ts) exports both revisions through the low-poly
GLB exporter. It uses a 35° yaw and 22° pitch for the catalog views, 0° yaw
and pitch for the side-by-side joint measurement, and −35° yaw and 12° pitch
for the flange detail. The H.264 recording is 1024 × 512 pixels at 24 fps.
Frames at 1, 5 and 10 seconds were inspected for readable captions, a visible
gap before repair, and a seated flange with visible bolt heads after repair.

The [mesh regression](../../../tests/integration/catalog/vacuumDiscFilterDrive.test.ts)
failed on the original model and passed on the repair in three configurations
spanning both disc counts, both cloth settings and scales 0.7, 1 and 1.3.
It checks the gearbox, flange, motor and fan-cowl mating planes. A ray
through each bolt head verifies that its mounting point reaches the flange face.
The default preview is 5,320 triangles under the 7,000-triangle budget and
matched a fresh render pixel for pixel. The eight-disc clean export uses
6,008 triangles.

Hosted OCCT built both revisions without errors. Its contact review flagged
the original motor and fan cowl as disconnected and cleared both on the
repair. The whole-scene review still reports the existing rear platform and
trough-rim contacts. The measurements describe catalog geometry.
