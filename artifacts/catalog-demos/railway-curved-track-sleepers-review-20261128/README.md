# Railway: curved track with sleepers across the rails (2026-11-28)

**Demo:** [20-second local review MP4](review-demo.mp4) · [before preview](before/curved-track.png) · [after preview](after/curved-track.png) · [inspection views](inspect/) · [six-preview audit ledger](preview-review.md)

## Result

`railway/curved-track` now reads as a track loop. Before, each of the 12 sleepers was a 340 x 40 mm
box with its long side tangent to the ring, so the sleepers formed a 12-sided chain under the rails
and along them. No sleeper crossed the track: `sleeper-1` came no closer than 628 mm to the centre,
and the inner rail lies at 540-590 mm. The sleepers were hidden in the default preview, and the
rails were 50 mm wide flat rings at a 120 mm gauge.

After:

- 36 concrete sleepers, 10 degrees apart. Each one points at the loop centre, so it is square to
  both rails. It runs from radius 455 to 795 mm, more than 60 mm past the inner edge of the inner
  rail foot and the outer edge of the outer rail foot, and is 44 mm wide along the rails.
- Two flat-bottom rails (foot, web, head) on centre-line radii 535 and 715 mm: a 180 mm gauge, the
  same as `turnout-track`. The rail foot sits on the sleeper tops.
- A two-step ballast ring under the sleepers, wider than the sleepers are long.
- The rings are built from explicit 48-facet (rails) and 36-facet (ballast) polygons. Before, the
  OCCT cylinders tessellated as 16-facet rings.

The three colour controls (`ballast`, `railSteel`, `concrete`), the two presets and the part names
(`ballast-ring`, `outer-rail`, `inner-rail`, `sleeper-N`) are kept; `ballast-shoulder` and
`sleeper-13` to `sleeper-36` are added. The description and header comment are updated. Triangles:
432 -> 3312 (budget 1800 -> 3600).

## Evidence

- `tests/integration/catalog/curvedTrackSleepers.test.ts` passes. It reads the exported GLB and
  checks: controls and presets; both rails on radii 535 and 715 mm (foot 30 mm, head 22 mm wide);
  36 sleepers, each extending more than 60 mm beyond the track's inner and outer rail-foot edges,
  inside the ballast shoulder, 44 mm wide along the rails, between the shoulder top and the rail
  foot, and spaced 10 degrees apart.
  On the original source it fails (`verification/test-before.txt`): first on the rail radii
  (`expected [ 539.99…, 590 ] to deeply equal [ NumberCloseTo 520, … ]` for `inner-rail`), then, with the control, rail and count
  assertions removed and the shoulder read from `ballast-ring`, on
  `sleeper-1 inner end: expected 628.43 to be less than 460`. The before runs used a temporary copy
  of the test pointed at a copy of the kit under `/tmp`, so the repository file was not swapped.
- `kernelcad render inspect` front, right, top and iso views, before and after: `inspect/`. The top
  view shows the sleeper chain under the rails before and the radial sleepers after. The
  `mechanism.interpenetration` badge is present before and absent after.
- Preview re-rendered with `npx tsx scripts/renderCatalogPreviews.ts curved-track`. The script's
  console line printed `432 tris` from the index row that was not yet rebuilt; the rendered label
  reads `3312 tris`.
- `catalog/index.json` regenerated with `npx tsx scripts/buildAssetCatalog.ts`.
- Quality gate, catalog integration tests and eslint: `verification/`.

## Limits

Local source and software-rendered preview only. Not deployed. The loop keeps the kit's stylised
scale (625 mm track radius, 180 mm gauge); it is not built to a track standard, has no
superelevation or gauge widening, and does not join `straight-track` (168 mm gauge). There are no
rail fastenings, tie plates or rail joints. No vehicle running or track-geometry check.
