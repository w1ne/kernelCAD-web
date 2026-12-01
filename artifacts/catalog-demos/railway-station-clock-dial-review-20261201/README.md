# Railway: station clock with pivoted hands, recessed dials and a seated cap (2026-12-01)

**Demo:** [20-second local review MP4](review-demo.mp4) · [before preview](before/station-clock.png) · [after preview](after/station-clock.png) · [inspection views](inspect/) · [five-preview audit ledger](preview-review.md)

## Result

`railway/station-clock` now reads as a station clock that shows a time. Before, each hand was a
box centred on the dial centre, so both hands ran through the pivot and the pair read as an "X",
not as a time. The enamel dial stood 10 mm in front of its brass bezel, so the bezel did not frame
it. The `top-cap` was a 240 x 180 mm box that hung 120 mm behind the clock and touched only the
top of the bezel. There was one dial with 4 marks. The 48 mm square post ran down through the base.
`kernelcad interference` found 13 clashes.

After (double-sided pillar clock, the common platform type):

- A round case drum (400 mm diameter, 120 mm deep) carries a dial on each face. Each dial is
  recessed 11 mm behind a brass bezel.
- Each face has 12 hour marks (longer marks at 12, 3, 6 and 9), a tapered hour hand and a longer
  minute hand. Each hand pivots near its tail. The hour hand lies on the dial, the minute hand
  lies on the hour hand, and a brass cap nut sits on the minute hand.
- New `hour` (0 to 11) and `minute` (0 to 55, 5-minute steps) controls set the hands. The default is
  10:10. The hour hand moves between hours with the minutes. The back face is the front face
  turned 180 degrees about the vertical axis, so both faces read clockwise and show the same time.
- A saddle shaped to the drum seats the case on a round post. The post stands on the base. A
  top cap shaped to the drum carries a brass finial.

Controls: `scale`, `paintedSteel`, `enamel`, `brass` and both presets are kept. `hour` and `minute`
are added. Part names `post`, `base`, `face`, `rim`, `hour-hand`, `minute-hand`, `top-cap` and
`dial-mark-top/right/bottom/left` are kept for the front face. New parts are `saddle`, `case`,
`finial`, `centre-boss`, `dial-mark-1` ... `dial-mark-11` and a `-back` copy of every dial part.
Triangles: 248 -> 992 (budget 1800, unchanged).

## Evidence

- `tests/integration/catalog/stationClockDial.test.ts` passes. It reads the exported GLB and
  checks: controls and presets; on each face, the bezel stands more than 8 mm in front of the dial;
  the hour and minute hand tips point at 305 and 60 degrees (10:10) as seen by that face's viewer;
  each hand's tail is less than 40 % of its tip reach (pivoted, not centred); the minute hand is
  more than 30 mm longer; the hour hand lies on the dial and the minute hand on the hour hand,
  both behind the bezel front; 12 marks per face; and base -> post -> saddle -> case -> top cap ->
  finial all touch.
  On the original source it fails (`verification/test-before.txt`): first on the controls (no
  `hour` or `minute`), then, with that assertion removed, on `rim proud of the dial: expected -10
  to be greater than 8`. The before runs used a temporary copy of the test pointed at a copy of the
  asset under `/tmp`, so the repository file was not swapped.
- `kernelcad interference` (`verification/interference.txt`): 13 clashes before (face/rim
  365 229 mm³, rim/top-cap 86 138 mm³, post/base, hands through the face and through each other);
  `No interferences detected (40 parts, 71 comparisons)` after. A first rebuild had the centre
  boss through both hands (930 and 706 mm³ per face); the boss became a cap nut on the minute hand.
  `kernelcad validate`: clean (40 parts).
- `kernelcad render inspect` front, right, top and iso views, before and after: `inspect/`.
- Preview re-rendered with `npx tsx scripts/renderCatalogPreviews.ts station-clock`. The console
  line printed `248 tris` from the index row that was not yet rebuilt; the rendered label reads
  `992 tris`.
- `catalog/index.json` regenerated with `npx tsx scripts/buildAssetCatalog.ts`; only the
  `station-clock` row changed.
- Quality gate (railway 40/40), catalog integration tests and eslint: `verification/`.
- Five-preview audit: `preview-review.md`. Best next fix: `crossing-warning-light` (lamps overlap and
  overhang the backplate).

## Limits

Local source and software-rendered preview only. Not deployed. The clock keeps the kit's stylised
scale (dial centre at z 700, case 400 mm across); it is not sized to a station standard (platform
clocks are usually mounted above head height with larger dials; not checked against a source). No
glass, no seconds hand, no lighting. The low-poly catalog export draws the round case as a 12-sided drum.
