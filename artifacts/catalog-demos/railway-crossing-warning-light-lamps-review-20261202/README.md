# Railway: crossing warning light with separate hooded lamps (2026-12-02)

**Demo:** [20-second local review MP4](review-demo.mp4) · [before preview](before/crossing-warning-light.png) · [after preview](after/crossing-warning-light.png) · [inspection views](inspect/) · [six-preview audit ledger](preview-review.md)

## Result

`railway/crossing-warning-light` now reads as a level-crossing road signal. Before, a red lamp and
an amber lamp, each 144 mm across, sat on 110 mm centres. They overlapped by 99 442 mm³ and
overhung the 230 mm backplate. The two hoods merged into one bar over both lamps, and the
mounting block and the post ran through the backplate. `kernelcad interference` found 12 clashes.

After (UK-style signal: twin red lamps that flash in turn, steady amber lamp below):

- Two red lenses, 96 mm across, sit 190 mm apart on one horizontal line, symmetric about the post.
- A steady amber lens is centred below the red pair.
- Each lens stands on the front of the backboard under its own half-round visor hood.
- The black backboard has a stadium outline round the red pair and a lobe round the amber lamp.
  A high-visibility border plate, 10 mm larger, sits behind it.
- Two clamp brackets on the round post bear on the back of the border plate. A cable junction box
  sits low on the back of the post. The post stands on a round base plate.

Controls: `scale`, `galvanizedSteel`, `signalRedGlass`, `signalAmberGlass`, `safetyPaint` and both
presets are kept. `backboardPaint` is added and both presets set it. Both red lamps now use
`signalRedGlass`; `signalAmberGlass` drives the amber lamp. Part names `post`, `base`, `backplate`,
`mount`, `lamp-left`, `lamp-right`, `hood-left` and `hood-right` are kept. New parts are
`post-cap`, `mount-lower`, `junction-box`, `border`, `lamp-amber` and `hood-amber`.
Triangles: 224 -> 1666 (budget 1800, unchanged).

## Evidence

- `tests/integration/catalog/crossingWarningLightLamps.test.ts` passes. It reads the exported GLB
  and checks: controls and presets; the red lenses are more than 50 mm apart, level and symmetric;
  both red lenses have the same colour and the amber lens a different one; the amber lens is
  centred and below the red pair; every lens lies inside the backboard outline and on its front
  face; each hood starts at its lens centre, clears the lens top, spans one lens only and
  projects forward; the hoods stay apart; and base -> post -> clamps -> border -> backboard touch.
  On the original source it fails (`verification/test-before.txt`): first on the controls (no
  `backboardPaint`), then, with that assertion removed, on `gap between the red lenses: expected
  -34 to be greater than 50`. The before runs used a temporary copy of the test pointed at a copy
  of the asset under `/tmp`, so the repository file was not swapped.
- `kernelcad interference` (`verification/interference.txt`): 12 clashes before;
  `No interferences detected (14 parts, 17 comparisons)` after. `kernelcad validate`: clean.
- `kernelcad render inspect` front, right, top and iso views, before and after: `inspect/`.
- Preview re-rendered with `npx tsx scripts/renderCatalogPreviews.ts crossing-warning-light`. The
  console line printed `224 tris` from the index row that was not yet rebuilt; the rendered label
  reads `1666 tris`. A first rebuild had 90 mm hoods; in the preview camera they hid most of each
  lens, so they were shortened to 55 mm (red) and 45 mm (amber).
- `catalog/index.json` regenerated with `npx tsx scripts/buildAssetCatalog.ts`; only the
  `crossing-warning-light` row changed.
- Quality gate (railway 40/40), catalog integration tests and eslint: `verification/`.
- Six-preview audit: `preview-review.md`. Best next fix: `rail-sleeper` (a square slab, not a
  sleeper).

## Limits

Local source and software-rendered preview only. Not deployed. The signal keeps the kit's
stylised scale (about 0.9 m tall, 96 mm lenses); it is not sized to a road-signal standard (real
lenses are 200 to 300 mm; not checked against a source). It models the UK arrangement only; US
signals have two red lamps and a crossbuck, and other countries differ. No lamp lighting or
flash animation. No crossbuck, bell or "STOP" plate.
