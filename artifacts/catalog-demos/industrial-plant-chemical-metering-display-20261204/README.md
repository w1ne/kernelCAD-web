# Chemical metering skid display

The control-box display was wholly inside the cabinet. Its existing `gaugeGlass` color is now visible on the front face. See the [original](before.png), [corrected](after.png), [side-by-side comparison](display-closeup.png), and [contrasting-color variant](variant.png). The [local workflow recording](demo.mp4) captures the actual source export and software renders; its [capture source](capture.ts), [recording settings](record-workflow.sh), and [video metadata](video-probe.json) are retained. The generated render stills follow the recorded export. These are local renders, not deployed behavior, electrical simulation, or hardware acceptance.

## Five-preview ledger

Repository previews at `12ced7c7a` were inspected. No asset was targeted by an open issue or PR at selection. Observations are limited to the displayed view.

| Asset | Visible observation |
| --- | --- |
| Axial flow fan | Faceted shroud, hub, blades, base and braces read as a fan; the view does not establish aerodynamic performance or guarding. |
| Chemical metering skid | Gold control box had no visible glass display; the cyan panel was buried. The pump heads and lines also appear disconnected and need separate assessment. |
| Burner management skid | Cabinet, header and three valves are visible; elevated bars appear disconnected from the valves and need separate assessment. |
| Positive displacement pump | Motor, guarded coupling, pump casing, bolts and flanged ports are recognizable; fluid passages are not established by this view. |
| Diesel generator set | Enclosure, louvers, control panel and exhaust are visible; the view does not establish a generator's internal machinery. |

## Verification

The [exported-geometry regression](../../../tests/integration/catalog/chemicalMeteringSkidDisplay.test.ts) checks that the display overlaps the box face, extends beyond it, and has a distinct exported color when controls are set to contrasting values at scales 0.65, 1 and 1.35; a separate check changes the glass color without changing the cabinet. The same placement test failed at all three scales on the original source. The corrected preview shows a small cyan rectangle on the gold box. The asset remains a simplified scene prop; the check does not validate dosing operation or fluid connections.

The kit preview was regenerated using `npx tsx scripts/renderCatalogPreviews.ts chemical-metering-skid`. The catalog row was regenerated with the canonical `scripts/rebuildCatalogEntries.ts` builder after rendering. The source hash and preview path must match the generated index. Kit and focused-test ESLint pass.

Native `kernelcad render inspect` was attempted with `PW_CDP_URL=http://127.0.0.1:9222` against the existing Chrome, bounded by a 55-second timeout. The CDP connection timed out; no native inspection bundle was produced and the user's browser was left running.

The full catalog integration run was terminated with status 143 before its final summary; it did not establish a full-suite pass. The new focused regression passes separately. An initial full index rebuild was likewise terminated before writing; the generated targeted row above remains hash-checked.

A separate full-suite retry reported failures in the hose-barb and DIN-rail end-stop native-preview tests. Each was reproduced independently: the renderer reported that Playwright Chromium was unavailable. The remaining geometry checks for those assets passed in the full run. The retry was stopped after confirming these unrelated failures and has no final suite summary; the full catalog suite is not claimed to pass.
