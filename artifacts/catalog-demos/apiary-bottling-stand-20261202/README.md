# Honey bottling stand review

[MP4 walkthrough](review-demo.mp4) · [Current model source](../../../catalog/kits/apiary/bottling-stand.kcad.ts) · [Previous preview](before.png) · [Current preview](../../../catalog/kits/apiary/previews/bottling-stand.png) · [Inspection manifest](inspect/manifest.json)

The local walkthrough shows the rebuilt catalog render, views of the dispensing
clearance, and two exports with different jar heights and color presets. The
first review used the catalog sources at `b32a7bd7501c54407fd649da087418f2ea6e1954`.
The model uses approximate dimensions for a tabletop scene prop. The gate is
static and its internal passage and jar clearance are modeled as geometry.

## Five-preview audit

The [contact sheet](audit.png) uses the committed Apiary PNGs from the baseline
revision. The sample had no matching open catalog issue or PR on 2026-12-02.

| Asset | What the preview shows | Disposition |
| --- | --- | --- |
| `bottling-stand` | A timber T-post, two guide blocks and a stop. The stand has no visible place to hold a pail over a receiving jar. | Rebuilt as a two-level gravity bottling stand. |
| `uncapping-tank` | Rectangular tank with end supports. The flat gray surface reads as a solid insert at preview size. | Separate candidate for inspecting the draining screen and uncapping rail. |
| `honey-extractor` | Hand crank above an open cylindrical drum, with elevated legs and a low drain. | Recognizable manual extractor in this view. |
| `honey-settling-tank` | Lidded cylindrical vessel, sight glass and a low valve on support feet. | Recognizable settling vessel in this view. |
| `solar-wax-melter` | Raised wooden cabinet with a glazed lid propped over an angled tray and wax pieces. | Recognizable solar melter in this view. |

## Reproduce the local evidence

From the repository root with Node 24, Python/Pillow and FFmpeg installed. The
views come from the exported GLB and the catalog software renderer. The Studio
inspection command timed out attaching to the existing Chrome sessions.

```bash
bundle=artifacts/catalog-demos/apiary-bottling-stand-20261202
source=catalog/kits/apiary/bottling-stand.kcad.ts
npx tsx scripts/renderCatalogPreviews.ts bottling-stand
npx tsx scripts/buildAssetCatalog.ts
node dist/cli/index.js interference "$source" --json
node dist/cli/index.js validate "$source"
npx tsx "$bundle/render-variants.ts"
python3 "$bundle/make-demo.py"
npx vitest run tests/integration/catalog/
```

[Verification records](verification/) capture the local checks. The index and
re-rendered catalog PNG ship with the model source. Publication is checked
separately against the live [catalog detail page](https://kernelcad.com/catalog/apiary/bottling-stand/).
