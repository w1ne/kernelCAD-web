# Centrifugal chiller isolation pad material

The four isolation pads in the [original](before.png) shared the compressor paint; the [corrected preview](after.png) gives them a fixed dark rubber appearance. The four existing material controls and presets are preserved. The [local workflow recording](demo.mp4) captures the actual source export and its high-visibility variant, followed by isolated before/after pad renders. [Capture source](capture.ts) pins the baseline and export settings; [recording source](record-workflow.sh) captures the command in a private X display. The export wait is accelerated. These are local software GLB renders, not simulation, a deployed page, or physical acceptance.

## Five-preview ledger

Checked the repository previews at `29ef983ae`; no open issue or PR targeted these items at selection time.

| Asset | Visible observation |
| --- | --- |
| Air compressor | Horizontal receiver, twin heads and a belt guard read as a compressor; the small pipework cannot be verified from this view. |
| Centrifugal chiller | Paired shells and a compressor are visible. The pads used compressor paint, corrected here. The near-side pipes appear disconnected from their intended branches; this material-only change does not address flow or support design. |
| Industrial boiler | Horizontal blue shell, burner housing, stack and control piping read as a packaged boiler; the image does not establish internal passages. |
| Process reactor vessel | A vertical vessel and platform are visible, but the stated bolted head and braced supports are not evident; the ladder is extremely narrow. |
| Screw conveyor | A horizontal tube and drive are visible; the stated incline is absent and the solid block labeled feed hopper sits below the tube. One support appears detached. |

## Verification

The [GLB regression](../../../tests/integration/catalog/centrifugalChillerIsolationMaterial.test.ts) failed against the original source and passes for default and high-visibility exports. It checks all four pad node colors and the triangle budget. An illustrative rubber color is not a material or vibration specification.

```sh
npx vitest run tests/integration/catalog/centrifugalChillerIsolationMaterial.test.ts
npx eslint catalog/kits/industrial-plant/ tests/integration/catalog/centrifugalChillerIsolationMaterial.test.ts
npx tsx scripts/renderCatalogPreviews.ts centrifugal-chiller
npx tsx scripts/buildAssetCatalog.ts
bash artifacts/catalog-demos/industrial-plant-chiller-isolation-20261204/record-workflow.sh
npx vitest run tests/integration/catalog/ --maxWorkers=2
```

Visual inspection of the 22-second recording: the command and local export results are legible, the high-visibility chiller remains recognizable, and the isolated pad changes from green to dark charcoal. The full-equipment thumbnail makes the pads small. Native `kernelcad render inspect` was attempted with the existing Chrome CDP endpoint at port 9222 and a 60-second timeout; it timed out without an inspection bundle. No browser was started or stopped for that check.

The structural quality checker reports 2,396/2,402 (99.75%) catalog assets passing, including 59/60 (98.33%) in industrial-plant. These mechanical checks are not a semantic realism score. The source remains an illustrative prop, not a certified chiller or isolation design.

The full index build was terminated before writing output. `npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/centrifugal-chiller` then regenerated the changed row with the canonical catalog builder. The result changes one row, whose source SHA-256 matches and whose published preview path has a corresponding source PNG.

ESLint for the kit, regression and capture script passed. The full catalog integration run was interrupted after the unrelated hose-barb and DIN-rail end-stop native preview checks failed; their geometry checks passed. An isolated hose-barb preview retry failed because Playwright timed out after connecting to Chrome CDP on both ports 9222 and 9223. The full suite is not claimed to pass.
