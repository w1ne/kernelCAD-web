# Cartridge filter housing lid davit

The original preview showed a 25 mm wide ladder standing 58 mm (nearest rail) to 73 mm (centreline) clear of a 380 mm diameter, 650 mm tall vessel, starting 61 mm above the floor with no brackets. A ladder of that width cannot be climbed, and nothing connected it to the vessel. It is replaced by a lid davit: a post on two shell brackets, with an arm and hook over a lid lug, to show how the quick-access lid is handled for cartridge changes. The hook position is illustrative; the lug is off the lid centre to clear the top nozzle. The description also claimed a drain that no part showed; a drop from the shell bottom now runs out under the davit side to a valve centred 25 mm outside the shell (its face 13 mm outside), where the preview shows it. The [before](before.png), [after](after.png), [weathered variant](variant.png) and [comparison](comparison.png) are local software renders. The [workflow video](demo.mp4) records a local source export and then shows its generated renders; [capture source](capture.ts), [recording settings](record-workflow.sh) and [video metadata](video-probe.json) are kept. The final comparison frame was inspected: the floating ladder is gone, the yellow davit post sits on the shell brackets with its arm over the lid, and the drain run and yellow valve show below the shell. This is a scene prop. It makes no pressure-rating, lifting-load or filtration claim.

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

The [geometry regression](../../../tests/integration/catalog/cartridgeFilterHousingDavit.test.ts) checks at scales 0.65, 1 and 1.35 that no ladder parts remain and that each of 11 joints has a witness point inside both exported faceted meshes: each bracket with the shell and the post, the arm with the post, the hook with the arm and the lug, the lug with the roof cap, the drain drop with the shell and the drain run, and the valve with the run. It also checks that the arm clears the cap by more than 50 mm (scaled) and that the valve stands outside the shell and above the floor. The brackets go about 3.3 mm into the faceted post (4 mm to the true circle) and at least 4 mm into the faceted shell. The lug goes 2 mm into the roof cap and the drain drop 3 mm into the shell base; both are flat-face overlaps. All three cases [fail on the original](baseline-test.txt) and pass after the change. An earlier revision passed weaker bounding-box checks with 1 mm bracket-to-post engagement; an independent review flagged that, the invisible drain and the hook wording, and this revision corrects them.

The existing `steel` and `safetyPaint` controls and the `weathered` and `highVisibility` presets still govern every part. The davit post and arm use safety paint; the brackets, hook, lug and drain pipes use steel; the drain valve uses safety paint. The asset entry was regenerated with `scripts/rebuildCatalogEntries.ts industrial-plant/cartridge-filter-housing` and its preview re-rendered. It has 616 triangles against its 1,400 budget.

On the first revision, the full `tests/integration/catalog/` run (260 files, 460 tests, 791 s) passed except `cartridgeFilterNozzleMaterials.test.ts`, which named the removed `ladder-left-rail` as a safety-paint part. That check now names `davit-post`; it and the new regression pass (2 files, 4 tests). The full-catalog index freshness test passed in that run. `checkCatalogQuality.py --kit industrial-plant` passes 59 of 60; the failing `roller-conveyor-line` is not changed here.
