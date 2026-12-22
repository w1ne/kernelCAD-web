# Vacuum pump gauge case material

The [baseline preview](before.png) shows the whole gauge in the glass color. The [updated preview](after.png) shows a steel-colored case surrounding a smaller glass-colored face. The existing controls and presets are retained. The [local workflow recording](demo.mp4) shows the actual export command, its weathered preset result and an [isolated gauge comparison](gauge-closeup.png). The export wait is accelerated; the result views play at normal speed. [Capture source](capture.ts) pins the baseline commit and export settings; [recording source](record-workflow.sh) captures the command in a private X display. These are software GLB renders, not simulation, deployment or hardware acceptance.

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
bash artifacts/catalog-demos/industrial-plant-vacuum-pump-gauge-20261204/record-workflow.sh
npx vitest run tests/integration/catalog/ --maxWorkers=2
```

Video inspection: the terminal shows the actual local export, followed by the weathered full-equipment view and an enlarged isolated gauge comparison. The gauge remains small in the full-equipment view; in isolation, the dark steel-colored rim surrounds the contrasting lens. At the default settings the export has 380 triangles against the 1,400 budget. The recording uses a private X display and does not attach to or replace the user's browser.

Native inspection was attempted with `PW_CDP_URL=http://127.0.0.1:9222` and a 50-second process timeout, after confirming the existing Chrome CDP endpoint. The WebSocket connected but Playwright's CDP attachment timed out; no native inspection views were obtained. The checked-in images and replay above are software GLB renders.

The structural quality checker reports 2,396/2,402 (99.75%) catalog assets passing, including 59/60 (98.33%) in industrial-plant. Its one industrial-plant finding is the unrelated `roller-conveyor-line`. These are mechanical checks, not evidence that the assets depict functioning equipment.

The full index rebuild was attempted but terminated before writing output. The targeted generator rebuilt the changed row from the canonical builder; its recorded SHA-256 matches the source and its preview path is present. The full catalog test run exited 143 before completion; two standard-component native-preview checks failed because their renderer reported Playwright Chromium unavailable. No full-suite pass is claimed.

After the targeted index rebuild, the focused gauge regression and catalog Studio-link suite both passed (2 files, 5 tests). The changed-preview parity check also passed against the base commit.
