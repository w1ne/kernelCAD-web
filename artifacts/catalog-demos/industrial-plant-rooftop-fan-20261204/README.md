# Rooftop air-handler fan faces

Three upright, partially buried discs in the original preview have been replaced by upward-facing decorative fan faces with swept blades. The [before](before.png), [after](after.png), and [comparison](comparison.png) are local software renders. The [workflow video](demo.mp4) records a local source export and displays its generated renders; [capture source](capture.ts), [recording settings](record-workflow.sh), and [video metadata](video-probe.json) are retained. The final comparison frame was visually inspected: the vertical half-discs become dark circular roof faces with light blades. The casing below remains solid; this is a scene prop, not an airflow simulation, equipment specification, deployed result, or hardware acceptance.

## Five-preview ledger

The local previews at `931e50920` were inspected on 2026-12-04. None was the subject of an open issue or PR at selection. These observations are limited to the shown view and source.

| Asset | Observation |
| --- | --- |
| Rooftop air handler | Service doors and three roof discs are visible; the discs are vertical and half embedded, so they do not read as exhaust fans. Corrected here. The solid casing and claimed raised feet remain simplified. |
| Axial flow fan | Ring shroud, hub, blades and base are visible. The view does not establish rotation or airflow. |
| Cartridge filter housing | Vertical vessel, side connection, cap, supports and separate ladder are visible; the ladder appears detached and remains outside this fix. |
| Positive displacement pump | Motor, coupling cover, pump head and flanged features are visible; the view does not establish internal flow. |
| Pressure relief valve | Body, side outlet and lever are visible; the view does not establish functional passages or pressure relief. |

## Verification

The [geometry regression](../../../tests/integration/catalog/rooftopAirHandlerFans.test.ts) checks three horizontal fan faces above the roof and four blades per face at scales 0.65, 1 and 1.35. All three cases [fail on the original](baseline-test.txt) and pass after the change. The retained material controls and presets still govern the same colors; blades use steel and the fan faces use fan hardware. These checks do not prove airflow, blade performance, or fabrication.

The kit and regression-test ESLint checks pass. The full catalog-index build was stopped by its 180-second timeout without writing; the affected entry was regenerated with `scripts/rebuildCatalogEntries.ts industrial-plant/rooftop-air-handler`, using the canonical asset builder. A source-hash and local-preview check found no mismatches across the index. The rebuilt asset has 644 triangles against its 1,400 budget.

Native `render inspect` was attempted against the existing Chrome CDP endpoint at `127.0.0.1:9222` with a 40-second bound. The [connection timed out](native-inspect.txt), so no native inspection bundle was produced; the existing browser was left running.

`KCAD_CATALOG_SHARD=12/16 npx vitest run tests/integration/catalog/catalogIndex.test.ts` passed both tests, including the shard containing industrial-plant. The unsharded catalog integration run was interrupted after 258 of 259 files reported: [256 passed and two failed](catalog-suite-files.txt); the remaining full-catalog index build was still running. The two failures were reproduced in an [isolated retry](native-preview-tests.txt): their native preview renderer could not find Playwright Chromium. The full catalog suite is therefore not claimed to pass.
