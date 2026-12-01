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
  puck. Its upper collar has an inner radius equal to the tube radius
  (44.2 mm), so it grips the outlet tube.
- A steel `dust-skirt-clamp` band sits on the collar.
- The telescoping tube is longer and extends 10 mm into the collar.
- The `weathered` and `highVisibility` presets set `dustSkirt` as well.
- The model exposes `scale`, `steel`, `safetyPaint` and `dustSkirt`.
- Triangles: 224 -> 612, budget 1,400 unchanged and still comfortable.

The asset ID, title, kit and catalog count are unchanged.

## Evidence

- `tests/integration/catalog/bulkLoadingSpoutDustSkirtMaterial.test.ts`
  passes. It checks the exported GLB colours for the skirt, clamp, tube and
  fixed chute; the three material controls; both presets; the palette zones;
  the triangle count and size; that the skirt top overlaps the tube while
  the skirt stays above the floor; and radial contact: the skirt inner radius
  is within 0.5 mm of the tube wall and the clamp bears on the collar. On the
  original source the test fails at `expected 224 to be 612`
  (`verification/before-test.txt`).
- Review follow-up (2026-12-01): the first revision of this fix left the
  skirt and clamp 3.8 to 8 mm clear of the tube. The contact check fails on
  that revision with `expected 3.79... to be less than 0.5`
  (`verification/review-gap-test.txt`). `inspect/skirt-contact-front.png`
  and `inspect/skirt-contact-iso.png` are `kernelcad render inspect` views
  focused on the tube, skirt and clamp. They show a
  `mechanism.interpenetration` badge. The develop source shows the same badge
  (the cross-brace passes through the fixed chute). This change adds one
  intended overlap: the clamp band (inner radius 51 mm) presses 1 mm into the
  rubber collar (outer radius 52 mm). The bundle does not isolate which pair
  sets the badge.
- `npx eslint catalog/kits/industrial-plant ...` is clean
  (`verification/eslint.txt`).
- `python3 scripts/checkCatalogQuality.py --kit industrial-plant` reports the
  edited asset passing at 3 colour knobs. The checker counts `presets()`
  blocks, so it prints `presets=1` for the one block with two presets. The kit remains 59/60
  because `roller-conveyor-line` is outside this selection
  (`verification/kit-quality-full.txt`).
- The preview was re-rendered with
  `npx tsx scripts/renderCatalogPreviews.ts bulk-loading-spout`.
- `catalog/index.json` was regenerated with
  `npx tsx scripts/buildAssetCatalog.ts`; only the `bulk-loading-spout` row
  changed (`verification/index-build.txt`).
- The catalog integration suite result is in
  `verification/catalog-integration.txt`.
- `verification/video-probe.txt` holds the ffprobe result for the MP4. The
  decoded frames under `video-review/` are gitignored and not committed.

## Limits

Local source, software-rendered preview and exported-GLB material checks only.
The asset is not deployed, and this review makes no loading, dust-control,
structural or manufacturing acceptance claim. The skirt profile is a generic
visual cuff; it is not sized to a real spout or duct standard.
