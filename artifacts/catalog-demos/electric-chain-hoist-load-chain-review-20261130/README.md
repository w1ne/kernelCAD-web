# Electric chain hoist semantic and material review — 30 November 2026

The five-preview industrial-plant audit selected `electric-chain-hoist`. Its
load chain used the same gray control as the case and rendered as a smooth rod;
the hook also lacked a clear open-throat silhouette. The revised native
kernelCAD asset has six overlapping alternating rings along the near side of the
case, a dedicated nickel-plated material control, two chain-finish preset values,
and a larger extruded load-hook profile.

The final preview shows the hoist case and trolley, six linked load-chain rings,
separate hook block, and open-throat load hook. The model contains 1,376 triangles under an
honest 1,800-triangle budget. No asset IDs or catalog counts changed. The four
other audited previews needed no correction; the dated ledger records all five.

## Review evidence

- [`preview-review.md`](preview-review.md): five-preview semantic and material ledger.
- [`before/`](before/) and [`after/`](after/): source, PNG preview, and catalog-row snapshots.
- [`samples/`](samples/): audit-sheet previews.
- [`electric-chain-hoist-load-chain-review.mp4`](electric-chain-hoist-load-chain-review.mp4): readable 15-second local workflow demo.
- [`demo-settings.json`](demo-settings.json), [`make_demo.py`](make_demo.py), and [`build-demo.sh`](build-demo.sh): demo source and exact settings/invocation.
- [`verification/`](verification/): source/index hashes, preview checks, quality and test logs, and local page inspection. The final 236-file catalog-suite pass is recorded in `verification/catalog-integration.txt`; `catalog-integration-first-attempt.txt` documents two resource timeouts from the first run and their isolated passes.

## Reproduce

From the repository root:

```bash
npx tsx scripts/renderCatalogPreviews.ts electric-chain-hoist
npx tsx scripts/buildAssetCatalog.ts
npx eslint catalog/kits/industrial-plant/ tests/integration/catalog/electricChainHoistMaterials.test.ts
npx vitest run tests/integration/catalog/
bash artifacts/catalog-demos/electric-chain-hoist-load-chain-review-20261130/build-demo.sh
```

The demo presents the five-preview audit, before preview, native source change,
after preview, and local verification summary. The video caption distinguishes
the local source render from deployment and hardware acceptance. The artifact
does not claim load simulation, rated capacity, manufacturing validation, or
physical hardware acceptance. The feature branch is not deployed.
