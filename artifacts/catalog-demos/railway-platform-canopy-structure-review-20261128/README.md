# Railway: platform canopy with a supported ridge, two gutters and a bench (2026-11-28)

**Demo:** [20-second local review MP4](review-demo.mp4) · [before preview](before/platform-canopy.png) · [after preview](after/platform-canopy.png) · [inspection views](inspect/) · [six-preview audit ledger](preview-review.md)

## Result

`railway/platform-canopy` now reads as a platform shelter. Before, the two roof panels were pitched
along X (high in the middle, low at the ends), but the `ridge` bar also ran along X, across both
panels and above them, so it was not at the apex. The posts (top z 620) rose through the roof
underside (about z 594). There was one gutter, on one eave only. The description named a
"sheltered bench bay", but the asset had no bench. `kernelcad interference` found 10 clashes.

After (centre-column canopy, the common type on island platforms):

- Two posts on galvanized base plates. Each post top (z 700) carries the `ridge` beam, which runs
  along the platform (X).
- Two roof sheets (`roof-front`, `roof-back`) fall at 10 degrees from the ridge line across the
  platform (Y) to eaves 340 mm out. They rest on the beam edges and on four tapered cantilever
  rafters. A ridge-cap flashing covers the joint.
- Four knee braces join the post faces to the rafter undersides.
- Box gutters (`gutter-front`, `gutter-back`) under both eaves; each roof edge overhangs into its
  gutter.
- A bench between the posts, under the roof: two painted end frames (front leg, seat rail,
  reclined back upright), three timber seat slats and two timber back slats.

Controls: `scale`, `galvanizedSteel` and `paintedSteel` are kept; `timber` (bench slats) is added,
and both presets set it. Part names: `post-left`, `post-right` and `ridge` are kept. `roof-left`,
`roof-right`, `brace-left`, `brace-right` and `gutter` are replaced by side-named parts (`roof-front`,
`roof-back`, `brace-<post>-<side>`, `gutter-front`, `gutter-back`), because the roof now slopes
across Y, not along X. Triangles: 96 -> 388 (budget 1800, unchanged).

## Evidence

- `tests/integration/catalog/platformCanopyStructure.test.ts` passes. It reads the exported GLB and
  checks: controls and presets; ridge beam along X on the ridge line; each post top at the beam
  underside and its foot on its base plate; both roof sheets from the ridge line to eaves more than
  300 mm out, falling more than 40 mm, resting on the beam, and above the posts; a gutter under each
  eave, below the roof edge; rafters that reach past 300 mm and stop short of the gutters; knee
  braces from the post faces to the rafters; a bench on the ground, between the posts, inside the
  roof plan and more than 150 mm below the eaves.
  On the original source it fails (`verification/test-before.txt`): first on the controls (no
  `timber`), then, with that assertion removed, on `post-left top at the ridge beam underside:
  expected 620 to be close to 687`. The before runs used a temporary copy of the test pointed at a
  copy of the kit under `/tmp`, so the repository file was not swapped. To reach the geometric
  check, the ridge-length check accepts 1300 mm, the original length.
- `kernelcad interference` (`verification/interference.txt`): 10 clashes before (post/roof
  50 888 mm³ each side, roof/ridge 71 996 mm³ each side, roof/gutter 26 640 mm³ each side,
  post/brace, roof/brace); `No interferences detected (25 parts, 39 comparisons)` after. A first
  rebuild had the rafter tips in the gutters (2 500 mm³ each); the rafters were shortened.
- `kernelcad render inspect` front, right, top and iso views, before and after: `inspect/`. The
  `mechanism.interpenetration` badge is present before and absent after.
- Preview re-rendered with `npx tsx scripts/renderCatalogPreviews.ts platform-canopy`. The console
  line printed `96 tris` from the index row that was not yet rebuilt; the rendered label reads
  `388 tris`.
- `catalog/index.json` regenerated with `npx tsx scripts/buildAssetCatalog.ts`; only the
  `platform-canopy` row changed.
- Quality gate, catalog integration tests and eslint: `verification/`.

## Limits

Local source and software-rendered preview only. Not deployed. The canopy keeps the kit's stylised
scale (eaves at about z 695, bench seat at z 248 to 270); it is not sized to a station standard and does not
match `station-platform` (no gutter outlets or downpipes, no lighting, no signage). No structural,
wind-load, drainage or accessibility check.
