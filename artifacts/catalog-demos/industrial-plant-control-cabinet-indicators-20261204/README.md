# Electrical control cabinet indicator lenses

The three indicators on the left cabinet door were upright steel cylinders. They now have front-facing steel bezels and contrasting lenses controlled by the existing display-and-indicator-glass parameter. Compare the [original](before.png), [corrected](after.png), and [isolated edge-on comparison](indicator-closeup.png). The [local workflow recording](demo.mp4) captures the actual source export and a high-visibility variant at scale 0.8; [capture source](capture.ts), [recording settings](record-workflow.sh), and [video metadata](video-probe.json) are retained. The export wait is accelerated. These are local software renders, not simulation, deployed behavior, or hardware acceptance.

## Five-preview ledger

Repository previews inspected at `3c040ea99`; none was targeted by an open issue or PR at selection. Observations are limited to the visible view.

| Asset | Observation |
| --- | --- |
| Air compressor | Receiver, finned pump, belt guard, and gauge are visible; the view does not establish pressure capability. |
| Bridge crane | Two girders, runway supports, trolley, and suspended hook are visible; no lifting capacity is established. |
| Bucket elevator | The tall casing and exposed buckets are recognizable; the view does not establish belt motion or containment. |
| Electrical control cabinet | The door had three dark steel projections where the description promised indicator lamps; this change adds front-facing lenses. |
| Process water silo | A tank, side nozzle and separate-looking ladder are visible; the apparent ladder attachment needs independent assessment. |

## Verification

The [exported-geometry regression](../../../tests/integration/catalog/controlCabinetIndicators.test.ts) tests the three lenses and bezels at scales 0.65, 1, and 1.35. It checks mesh overlap at the door and bezel, outward extent, and distinct exported vertex colors using contrasting parameter values. The same checks against the original source at `3c040ea99` failed at all three scales because the bezels are absent. They do not simulate lamps or assess electrical compliance. The inspected preview shows three small cyan lenses beside the larger display; the video shows the local export followed by a high-visibility variant and an edge-on comparison.

The structural quality checker reports 2,396/2,402 (99.75%) assets passing, including 59/60 (98.33%) in industrial-plant. This mechanical gate is not a semantic realism score.

Native `kernelcad render inspect` was attempted with `PW_CDP_URL=http://127.0.0.1:9222` against the already-running Chrome, with a 55-second process timeout and 45-second screenshot deadline. CDP attachment timed out; no native inspection bundle was produced. The user's browser was left running. Kit and changed-file ESLint pass. The preview was regenerated using `npx tsx scripts/renderCatalogPreviews.ts electrical-control-cabinet`; `npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/electrical-control-cabinet` uses the canonical builder to refresh the row, and its source SHA and preview path were checked.

The full `npx tsx scripts/buildAssetCatalog.ts` was stopped by its 180-second timeout before it wrote an index; the targeted canonical rebuild above remains in place. The full catalog integration run was also stopped at 180 seconds without a final summary. Before timeout it reported failures in the unrelated hose-barb and DIN-rail end-stop native-preview tests; the new indicator tests passed. No full-suite pass is claimed.
