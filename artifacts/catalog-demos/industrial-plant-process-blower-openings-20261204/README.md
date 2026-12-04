# Process blower openings

The process blower's inlet and discharge were capped cylinders and the housing was solid. The illustrative scene prop now has an open inlet and discharge into a hollow casing. Compare the [original](before.png) and [corrected](after.png), or watch the [local workflow recording](demo.mp4). The [capture source](capture.ts), [recording settings](record-workflow.sh), [comparison](comparison.png), [variant](variant.png), and [video metadata](video-probe.json) are retained. The export wait is accelerated. These are local software renders, not airflow simulation, deployed behavior, or hardware acceptance. No impeller or vendor-specific scroll geometry is represented.

## Five-preview ledger

Repository previews at `a51a737a0` were checked against their source and the open issue and PR lists. Observations are limited to the visible view; they do not establish operation or manufacturing readiness.

| Asset | Observation |
| --- | --- |
| Axial flow fan | Shroud, hub and blades are visible; the view does not establish rotation or airflow. |
| Pressure relief valve | Bonnet, lift lever and side outlet are visible; the view does not establish pressure relief or rated connections. |
| Inline flow meter | Pipe, flanges and display are visible; the view does not establish fluid flow or measurement. |
| Process blower | The inlet and discharge were visibly capped; this repair opens them and the housing. |
| Air compressor | Receiver, drive guard, finned pump and gauge are visible; pressure capability is not established. |

## Verification

The [exported-geometry regression](../../../tests/integration/catalog/processBlowerOpenings.test.ts) tests the openings, casing walls and unobstructed centerlines at scales 0.65, 1 and 1.35; the existing motor-color regression also passes. The software preview shows both openings, with 564 triangles within the 1,400 triangle budget. The inspected video shows the actual local export, a high-visibility variant at scale 0.8, and a side-by-side comparison. Its 1280 × 720 H.264 recording is approximately 21 seconds long.

As a negative control, the same opening checks were run against the original source at `a51a737a0`: all three scale cases failed at the solid inlet. The temporary baseline test was removed after the run. Kit and changed-file ESLint pass.

The structural quality checker reports 2,396/2,402 (99.75%) assets passing, including 59/60 (98.33%) in industrial-plant. This gate checks material controls and presets, not semantic realism.

Native `kernelcad render inspect` was attempted against the already-running Chrome CDP endpoint at port 9222, with a 55-second process timeout and 45-second screenshot deadline. CDP attachment timed out, so no native inspection bundle was produced; the browser was left running. The views above are software GLB renders.

The full `scripts/buildAssetCatalog.ts` process was terminated before producing an index. `scripts/rebuildCatalogEntries.ts industrial-plant/process-blower` regenerated the changed row with the canonical builder; a subsequent SHA-256 check found no stale source hashes across all 2,402 index rows and confirmed the local preview and public preview route. This is not a full metadata rebuild.

The catalog index shard containing industrial-plant (`KCAD_CATALOG_SHARD=12/50`) and Studio-link tests passed 6/6. The catalog-wide integration run encountered two unrelated native-preview failures for the hose barb and DIN rail end stop: the renderer reported Playwright Chromium unavailable. It was stopped after confirming those failures, so there is no full-suite result. CI and deployed verification are pending.
