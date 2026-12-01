# Bulk loading spout: flexible dust-skirt material (2026-11-30)

**Demo:** [15-second local review MP4](bulk-loading-spout-dust-skirt-material-review.mp4) · [before preview](before/bulk-loading-spout.png) · [after preview](after/bulk-loading-spout.png) · [before/after comparison](before-after.png) · [five-preview audit sheet](preview-review-five-assets.png) · [audit ledger](preview-review.md)

## Result

`industrial-plant/bulk-loading-spout` had one clear material mismatch. Its
dust skirt, the flexible cuff that contains dust at the discharge outlet, used
the `safetyPaint` control. It rendered as a solid yellow cylinder. The same
part also stopped below the telescoping tube, so the outlet and skirt did not
touch.

After:

- The skirt has its own `dustSkirt` rubber control (`#2b3032`).
- The skirt is a hollow, flared cuff made from a revolved profile, not a solid
  puck.
- A steel `dust-skirt-clamp` band holds the cuff at the top.
- The telescoping tube is longer and extends down to overlap the skirt.
- The `weathered` and `highVisibility` presets set `dustSkirt` as well.
- The model exposes `scale`, `steel`, `safetyPaint` and `dustSkirt`.
- Triangles: 224 -> 564, budget 1,400 unchanged and still comfortable.

The asset ID, title, kit and catalog count are unchanged.

## Evidence

- `tests/integration/catalog/bulkLoadingSpoutDustSkirtMaterial.test.ts`
  passes. It checks the exported GLB colours for the skirt, clamp, tube and
  fixed chute; the three material controls; both presets; the palette zones;
  the triangle count and size; and that the skirt top overlaps the tube while
  the skirt stays above the floor. On the original source the same test fails
  at `expected 224 to be 564` (`verification/before-test.txt`); the before run
  used a temporary copy of the source under `/data/tmp`.
- `npx eslint catalog/kits/industrial-plant ...` is clean
  (`verification/eslint.txt`).
- `python3 scripts/checkCatalogQuality.py --kit industrial-plant` reports the
  edited asset passing at 3 colour knobs and 1 preset. The kit remains 59/60
  because `roller-conveyor-line` is outside this selection
  (`verification/kit-quality-full.txt`).
- The preview was re-rendered with
  `npx tsx scripts/renderCatalogPreviews.ts bulk-loading-spout`.
- `catalog/index.json` was regenerated with
  `npx tsx scripts/buildAssetCatalog.ts`; only the `bulk-loading-spout` row
  changed (`verification/index-build.txt`).
- The catalog integration suite result is in
  `verification/catalog-integration.txt`.
- `video-review/` retains decoded frames, a contact sheet and the ffprobe
  result for the MP4.

## Limits

Local source, software-rendered preview and exported-GLB material checks only.
The asset is not deployed, and this review makes no loading, dust-control,
structural or manufacturing acceptance claim. The skirt profile is a generic
visual cuff; it is not sized to a real spout or duct standard.
