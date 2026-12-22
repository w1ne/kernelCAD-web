# Screw conveyor support connection

The original low-poly conveyor has two support legs that stop below the tube. The corrected legs reach the tube and overlap their feet. See the [original](before.png), [corrected](after.png), and [isolated comparison](support-closeup.png). The [local workflow recording](demo.mp4) captures the actual source export and a high-visibility variant; [capture source](capture.ts), [recording settings](record-workflow.sh), and [video metadata](video-probe.json) are retained here. The export wait is accelerated. These are local software renders, not simulation, deployed behavior, or hardware acceptance.

## Five-preview ledger

Repository previews inspected at `a4b313a3`; the five were not targeted by an open issue or PR at selection time. These observations are limited to the shown view.

| Asset | Observation |
| --- | --- |
| Pressure relief valve | A flanged body, bonnet and lever are visible; the view cannot establish internal relief passages or a pressure rating. |
| Axial flow fan | A shroud and blades read as a fan; the view does not establish blade rotation, clearances or performance. |
| Inline flow meter | A flanged pipe with a display reads as an instrument; the display and internals are only schematic. |
| Screw conveyor | A near support stopped below the tube. This repair closes both leg-to-tube gaps. The tube is horizontal and the block labelled as a hopper sits below it, despite the description; these separate defects are tracked in [issue #1970](https://github.com/w1ne/kernelCAD-web/issues/1970). |
| Chemical metering skid | A frame, boxes and header are visible; the pump-to-header plumbing is not evident in this view. |

## Verification

The [geometry regression](../../../tests/integration/catalog/screwConveyorSupports.test.ts) exports the source at scales 0.65, 1 and 1.35, and samples the actual GLB mesh to check each leg overlaps both tube and foot, and each foot is on the floor plane. Before the fix it measured a roughly 29 mm vertical gap at the sampled section at scale 1; after the fix all three checks pass. The overlap represents a visual connection, not a weld, support rating or physical validation. The video was inspected: the isolated comparison makes the original gap and corrected contact visible; the model still contains the separate limitations listed above.

The structural quality checker reports 2,396/2,402 (99.75%) assets passing, including 59/60 (98.33%) in industrial-plant. This mechanical gate is not a semantic realism score.

Native `kernelcad render inspect` was attempted against the already-running Chrome CDP endpoint at port 9222, with a 55-second process timeout and 45-second screenshot timeout. The CDP connection timed out; no native inspection bundle was produced. No additional browser was launched for the check.

Kit and changed-test/capture ESLint passed. `npx tsx scripts/renderCatalogPreviews.ts screw-conveyor` refreshed the preview. The full `npx tsx scripts/buildAssetCatalog.ts` process ended without producing an index or a completion message. `npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/screw-conveyor` rebuilt the changed row with the canonical catalog builder; its recorded SHA-256 matches the source and its preview path is present.

The full catalog integration run was interrupted after the unrelated hose-barb and DIN-rail end-stop native-preview tests failed. Their geometry checks passed; the native inspection attempt above independently reproduced the Chrome attachment timeout. The full suite is not claimed to pass.
