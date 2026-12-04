# Vacuum pump gauge case material

The [baseline preview](before.png) shows the whole gauge in the glass color. The [updated preview](after.png) shows a steel-colored case surrounding a smaller glass-colored face. The existing controls and presets are retained. The [10-second local export replay](demo.mp4) compares the baseline and corrected source, then shows the default and weathered palette at different scales. [Capture source](capture.ts) pins the baseline commit and records the render and video settings. It is a software export replay, not a simulation, deployment or hardware acceptance.

## Five-preview audit

The checked-in colored previews were inspected at `5e006d39b63b48f235413d0dc701bb38bd67618f`; no open issue or PR targeted these five at selection time.

| Asset | Observation |
| --- | --- |
| Axial flow fan | Five blades and a round shroud identify the fan; the braces cross its lower opening. |
| Pressure relief valve | A flanged body, upper cap, lever and side outlet are visible; the preview does not establish flow passages. |
| Inline flow meter | Steel pipe and flanges support a painted instrument housing with a contrasting display; this asset had an earlier flange material correction. |
| Vacuum pump unit | The pressure gauge body is glass-colored throughout; corrected here. Its existing gap from the head is tracked separately in [issue #1966](https://github.com/w1ne/kernelCAD-web/issues/1966). |
| Plate heat exchanger | A plate pack, tie bars and four face-mounted ports are visible; this view does not prove internal flow. |

## Local verification

The [focused regression](../../../tests/integration/catalog/vacuumPumpGaugeMaterial.test.ts) failed on the original glass-colored case and passed after the correction. It examines the actual exported GLB material colors. This is a low-poly scene prop; it does not establish the gauge's real material specification or pump performance.

```sh
npx vitest run tests/integration/catalog/vacuumPumpGaugeMaterial.test.ts
npx eslint catalog/kits/industrial-plant/ tests/integration/catalog/vacuumPumpGaugeMaterial.test.ts
npx tsx scripts/renderCatalogPreviews.ts vacuum-pump-unit
npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/vacuum-pump-unit
npx tsx artifacts/catalog-demos/industrial-plant-vacuum-pump-gauge-20261204/capture.ts
npx vitest run tests/integration/catalog/ --maxWorkers=2
```

Video inspection: H.264, 1,024 × 512, 24 fps, 10 seconds. Frames sampled at 1 and 7 seconds show the side-by-side case correction and the weathered preset; both captions are legible, though the gauge remains small in the full-equipment view. At the default settings the export has 380 triangles against the 1,400 budget.

Native inspection was attempted with `PW_CDP_URL=http://127.0.0.1:9222` and a 50-second process timeout, after confirming the existing Chrome CDP endpoint. The WebSocket connected but Playwright's CDP attachment timed out; no native inspection views were obtained. The checked-in images and replay above are software GLB renders.

The structural quality checker reports 2,396/2,402 (99.75%) catalog assets passing, including 59/60 (98.33%) in industrial-plant. Its one industrial-plant finding is the unrelated `roller-conveyor-line`. These are mechanical checks, not evidence that the assets depict functioning equipment.

The full index rebuild was attempted but terminated before writing output. The targeted generator rebuilt the changed row from the canonical builder; its recorded SHA-256 matches the source and its preview path is present. The full catalog test run exited 143 before completion; two standard-component native-preview checks failed because their renderer reported Playwright Chromium unavailable. No full-suite pass is claimed.

After the targeted index rebuild, the focused gauge regression and catalog Studio-link suite both passed (2 files, 5 tests). The changed-preview parity check also passed against the base commit.
