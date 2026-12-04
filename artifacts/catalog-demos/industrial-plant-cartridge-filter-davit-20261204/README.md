# Cartridge filter housing lid davit

The original preview showed a 25 mm wide ladder standing about 70 mm clear of a 380 mm diameter, 650 mm tall vessel, starting 61 mm above the floor with no brackets. A ladder of that width cannot be climbed, and nothing connected it to the vessel. It is replaced by a lid davit: a post on two shell brackets, with an arm and hook over a lid lug, so the quick-access lid can be lifted for cartridge changes. The description also claimed a drain that no part showed; a bottom drain stub and valve now make that text true. The [before](before.png), [after](after.png), [weathered variant](variant.png) and [comparison](comparison.png) are local software renders. The [workflow video](demo.mp4) records a local source export and then shows its generated renders; [capture source](capture.ts), [recording settings](record-workflow.sh) and [video metadata](video-probe.json) are kept. The final comparison frame was inspected: the floating ladder is gone and the yellow davit post sits on the shell brackets with its arm over the lid. This is a scene prop. It makes no pressure-rating, lifting-load or filtration claim.

## Five-preview ledger

The local previews at `c06b61762` were inspected on 2026-12-04. None was the subject of an open issue or PR at selection. These observations are limited to the shown view and source.

| Asset | Observation |
| --- | --- |
| Cartridge filter housing | Detached, unclimbable ladder; described drain missing. Corrected here. The lid clamp ring top is coplanar with the cap base and shows z-fighting stripes; not changed. |
| Centrifugal process pump | Motor with fins and fan cowl, coupling guard, volute with suction and discharge flanges, baseplate. Plausible. |
| Flare stack | Platform floats at mid-height on crossed braces, the side ladder stands clear of the stack, and no flare tip or pilot is shown. Best next fix. |
| Forklift truck | Overhead guard, mast, forks, LPG cylinder, counterweight and tyres are visible. Plausible. |
| Industrial distribution transformer | Tank with radiator fins, bushings and base are visible. Plausible; no conservator, which is normal for sealed units. |

## Verification

The [geometry regression](../../../tests/integration/catalog/cartridgeFilterHousingDavit.test.ts) checks at scales 0.65, 1 and 1.35 that no ladder parts remain, that both davit brackets reach both the shell and the post, that the arm clears the cap by more than 50 mm (scaled), that the hook runs from the cap to the arm, and that the drain pipe and valve hang from the shell bottom above the floor. All three cases [fail on the original](baseline-test.txt) and pass after the change. `kernelcad interference` reports only intended joins for the new parts: brackets into the shell (5,281 mm³ each), brackets into the post (140 mm³ each), post into arm, and hook into lug.

The existing `steel` and `safetyPaint` controls and the `weathered` and `highVisibility` presets still govern every part. The davit post and arm use safety paint; the brackets, hook, lug and drain pipe use steel; the drain valve uses safety paint. The asset entry was regenerated with `scripts/rebuildCatalogEntries.ts industrial-plant/cartridge-filter-housing` and its preview re-rendered. It has 572 triangles against its 1,400 budget.

The full `tests/integration/catalog/` run (260 files, 460 tests, 791 s) passed except `cartridgeFilterNozzleMaterials.test.ts`, which named the removed `ladder-left-rail` as a safety-paint part. That check now names `davit-post`; it and the new regression pass (2 files, 4 tests). The full-catalog index freshness test passed in that run. `checkCatalogQuality.py --kit industrial-plant` passes 59 of 60; the failing `roller-conveyor-line` is not changed here.
