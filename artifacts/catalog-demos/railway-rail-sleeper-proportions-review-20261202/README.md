# Railway: rail sleeper at real proportions with fitted rail seats (2026-12-02)

**Demo:** [20-second local review MP4](review-demo.mp4) · [before preview](before/rail-sleeper.png) · [after preview](after/rail-sleeper.png) · [inspection views](inspect/) · [six-preview audit ledger](preview-review.md)

## Result

`railway/rail-sleeper` now reads as a concrete railway sleeper. Before, it was a 300 x 250 x 48 mm
slab, longer along the rails (300 mm) than across them (250 mm). Its two rail seats were 168 mm
apart, so the preview showed a square pad with two plates, not a sleeper. The fastenings were four
"stainless steel" bolt heads.

After (prestressed concrete monobloc, B70-type proportions, at about real size):

- The beam is 2,600 mm long and 300 mm wide at the base (8.7 : 1). Its cross-section tapers to
  about 220 mm at the top. It is 214 mm deep under the rail seats, 175 mm at the waist and falls
  to 195 mm at the ends.
- The two rail seats are 1,500 mm apart between rail centres: standard gauge (1,435 mm) plus a
  rail head.
- Each seat carries a polymer rail pad, two cast-in iron shoulders (one each side of the rail
  foot) with an eye along the rail direction, an insulator on the pad at each rail-foot edge and a
  spring clip in each shoulder. Each clip leg goes into the shoulder eye; its loop tilts down
  so the toe bears on the insulator.

Controls: `scale`, `concrete` and both presets (`weathered`, `freshService`) are kept. The
fastening controls are renamed to their materials: `railSteel` -> `shoulderIron`,
`stainlessSteel` -> `clipSteel` (no stainless parts remain), and `railPad` is added. Both presets
set all four colours. Part `beam` is kept; `seat-*`, `plate-*` and `bolt-*` are replaced by
`pad-*`, `shoulder-*`, `insulator-*` and `clip-*`. Triangles: 236 -> 1580 (budget 1800, unchanged).

## Evidence

- `tests/integration/catalog/railSleeperProportions.test.ts` passes. It reads the exported GLB
  and checks: controls and presets; beam length > 2,400 mm, length/width > 7, depth > 180 mm and
  less than the width; rail seat centres 1,450 to 1,550 mm apart and symmetric; each pad on the
  beam top; one shoulder each side of the pad, seated on the beam; each insulator on its pad,
  inside its shoulder; each clip spans its shoulder eye, has its toe at the insulator, stands in
  front of the shoulder and clears the concrete. On the original source it fails
  (`verification/test-before.txt`): first on the controls, then, with that assertion removed, on
  `sleeper length: expected 300 to be greater than 2400`. The before runs used a temporary copy of
  the test pointed at a copy of the asset under `/tmp`, so the repository file was not swapped.
- `kernelcad interference` (`verification/interference.txt`): none before (9 parts) and none
  after (15 parts, 14 comparisons). `kernelcad validate`: clean.
- `kernelcad render inspect` front, right, top and iso views, before and after: `inspect/`.
- Preview re-rendered with `npx tsx scripts/renderCatalogPreviews.ts rail-sleeper`. The first
  rebuild had the clip loops upright; in the preview they read as small wheels, so they were laid
  flat and tilted onto the insulators.
- `catalog/index.json` regenerated with `npx tsx scripts/buildAssetCatalog.ts`.
- Quality gate (railway 40/40), catalog integration tests and eslint: `verification/`.
- MP4 checked with `inspect_video.py` (`video-review/ffprobe.json`, `video-review/contact-sheet.png`).
- Six-preview audit: `preview-review.md`. Best next fix: `apiary/bottling-stand` (no bucket,
  honey gate or jar).

## Limits

Local source and software-rendered preview only. Not deployed. Dimensions are B70-type values
from general knowledge, not checked against a manufacturer drawing. The rail seats have no 1:40
cant. The clips are low-poly loops, not the exact Pandrol e-clip shape. At real size the sleeper
is about eight times the sleepers in the kit's reduced-scale track sections (kit README notes
this). No rails, ballast or lifting points.
