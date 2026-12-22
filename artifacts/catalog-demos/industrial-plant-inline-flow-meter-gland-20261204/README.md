# Inline flow meter cable entry

The existing cable-gland box was completely enclosed by the transmitter housing. The revised steel entry projects through its front face beside the display. Compare [before](before.png), [after](after.png), and the [side-by-side view](gland-closeup.png). The [21-second workflow video](demo.mp4) records the local source export and generated renders; [capture source](capture.ts), [recording settings](record-workflow.sh), and [video metadata](video-probe.json) are retained. The final comparison frame was visually inspected: the small dark entry is visible to the upper right of the cyan display. This is a local software-rendered scene prop, not deployed behavior, an electrical simulation, or hardware acceptance.

## Five-preview ledger

Inspected the repository previews at `aa8c0bcc9`; none of these five was targeted by an open issue or PR at selection. Observations are limited to the shown view and source, not a complete engineering review.

| Asset | Observation |
| --- | --- |
| Inline flow meter | Flanged pipe and display are visible; the advertised cable gland was hidden in the housing. Fixed here. Pipe ends appear solid; flow passages are not established. |
| Valve manifold station | Header, three risers, valves and supports are visible; the claimed isolation wheels and gauges do not read clearly as such and merit separate review. |
| Bulk loading spout | Frame, telescoping tube and dark flared dust skirt are visible; the view does not establish movement or dust containment. |
| Plate heat exchanger | Plate pack, tie bars and four port fittings are visible; the view does not establish fluid flow or pressure rating. |
| Weigh hopper | Open bin, tapered transition, frame and gate are visible; the view does not establish weighing operation. |

## Verification

The [exported-geometry regression](../../../tests/integration/catalog/inlineFlowMeterCableGland.test.ts) checks that the gland intersects the housing at its front face and extends outside it without overlapping the display width, at scales 0.65, 1 and 1.35. All three cases failed against the original source and pass with the correction. Kit and focused-test ESLint pass. The preview was regenerated using `npx tsx scripts/renderCatalogPreviews.ts inline-flow-meter`.

Native `kernelcad render inspect` was attempted with a 55-second bound against the already-running Chrome CDP endpoint at `127.0.0.1:9222`. The connection timed out after opening the WebSocket, so no native inspection bundle was produced; the user's browser was left running.

The full catalog integration run was stopped before the final index test could finish: that test had already captured the pre-rebuild index. The other 257 test files reported results, including the new meter test; the hose-barb and DIN-rail end-stop native-preview tests failed. An [isolated retry](native-preview-tests.txt) reproduced both failures because the configured renderer could not find Playwright Chromium; the other eight checks in those files passed. The full suite is not claimed to pass. The [baseline test output](baseline-test.txt) records the expected failures using the original `aa8c0bcc9` source; [focused test output](focused-test.txt) and [lint result](lint.txt) record the corrected source.

The full `scripts/buildAssetCatalog.ts` process exited without writing; the reason was not captured. The affected row was regenerated with `scripts/rebuildCatalogEntries.ts industrial-plant/inline-flow-meter`, which calls the canonical catalog asset builder and serializer. A [source-hash and local-preview check](index-hash-check.txt) found no mismatches across the index. The index now records 244 triangles against the existing 1,400 budget for this asset.

After the row regeneration, `KCAD_CATALOG_SHARD=12/16 npx vitest run tests/integration/catalog/catalogIndex.test.ts` passed both tests. That shard includes the industrial-plant kit and compares rebuilt catalog entries against the committed index; its [output](catalog-index-shard.txt) is retained.
