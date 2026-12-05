# Authoring catalog assets

> **ALL NEW Asset Library assets MUST be authored in build123d Python:
> `catalog/kits/<kit>/<id>.py`.** Do not add a new `.kcad.ts` asset. CI fails a
> pull request that adds a `.kcad.ts` file under `catalog/kits/`
> (`npm run catalog:check-new-format -- --base origin/develop`).
>
> The `.kcad.ts` assets that already exist stay supported for backwards
> compatibility only. You can still edit and fix them; the build, check,
> preview and download pipeline handles both formats. See
> [Legacy `.kcad.ts` assets](#legacy-kcadts-assets-existing-assets-only).

Catalog assets are original, parametric low-poly models for games and three.js
scenes. Each new one is a build123d Python script in
`catalog/kits/<kit>/<id>.py` that exports as a flat-shaded GLB in metres with
one shared vertex-coloured material. `catalog/index.json` is generated from
the sources; never edit it by hand. `npm run catalog:site` emits one static
page per asset, source-generated GLB and STEP downloads, and a GLB for each
authored preset.
`npm run catalog:pages` remains the HTML-only page generator.

## Provenance

Model every asset from scratch in its source file. No downloaded, traced,
converted or decimated meshes, textures or palettes from any other asset store
or product. Real-world references (photos of real benches, real tree species,
standard furniture sizes) are fine. Every kit README states this.

Catalog kits are dedicated to the public domain under CC0 1.0 so game
developers can ship them without attribution: set `license="CC0-1.0"` in
`meta()` (the schema default is CC-BY-4.0) and keep the kit README's Licence
section.

The generated index records `preview: "/assets/<kit>-<id>.png"` whenever the
matching PNG exists under `catalog/kits/<kit>/previews/`. Render every new or
changed asset before rebuilding the index so preview-backed assets stay visible
in the homepage rail.

## File contract (build123d Python)

A catalog asset is a normal build123d script. The catalog evaluator
(`scripts/evalBuild123dCatalogAsset.py`) adds four functions; do not import
them.

```python
from build123d import *

meta(
    name="park-bench",             # must equal the file name
    license="CC0-1.0",             # catalog kits are public domain (CC0)
    title="Park bench",
    description="One sentence a search can match: what it is and its knobs.",
    tags=["bench", "seat", "park", "street"],
    kit="city-street",             # must equal the folder name
    category="furniture",          # prop|furniture|building|structure|vehicle|nature|terrain|item|attachment|character|animal
    origin="base",                 # base (default) | center | wall | ceiling
    compat=["outdoor", "street"],  # matching tags shared across kits
    triangle_budget=400,           # the build fails above this
)

seat = param("seat", "#8a5a33", label="Seat")
frame = param("frame", "#3a3e45", label="Frame")
slats = int(param("slats", "4", choices=["3", "4", "5"], label="Slats"))
presets({"painted": {"seat": "#2f6f8f"}})

for i in range(slats):
    slat = Box(1500, 90, 30, align=(Align.CENTER, Align.CENTER, Align.MIN))
    emit_part(f"slat-{i + 1}", slat.moved(Location((0, (i - (slats - 1) / 2) * 110, 420))), color=seat)
for side in (-1, 1):
    leg = Box(60, 400, 420, align=(Align.CENTER, Align.CENTER, Align.MIN))
    emit_part(f"leg-{'left' if side < 0 else 'right'}", leg.moved(Location((side * 650, 0, 0))), color=frame)
```

| Call | Effect |
|---|---|
| `meta(name=, kit=, category=, triangle_budget=, ...)` | Declares the catalog row. `name`, `kit`, `category` and `triangle_budget` are required. |
| `param(name, default, label=, description=, unit=, min=, max=, step=, choices=)` | Declares a knob and returns its value: the default, or the preset value when a preset is built. |
| `presets({name: {knob: value}})` | Declares 1–3 named looks. Every knob named in a preset must be declared with `param()`. |
| `emit_part(name, shape, color=None, material=None)` | Adds one body. `shape` is a build123d `Shape` or a `BuildPart`. Only emitted parts are exported. |

- Model in **millimetres, Z up**, at real size. With `origin="base"` the model
  stands on z = 0, centred on x = y = 0. The GLB converts to metres and Y up.
- **Knobs**: a `#rrggbb` default makes a colour knob; pass its value to
  `emit_part(..., color=...)`. `choices=[...]` makes a choice knob with string
  options; convert with `int(...)` or a lookup table. A number default makes a
  numeric knob, and `param()` returns a plain Python number, so normal
  arithmetic works. Give every knob a `label`.
- Each distinct part colour becomes a palette zone. A zone takes the name of
  the colour knob whose default is that colour.
- The public static page switches among the default and the pre-rendered
  presets. The selected preset controls the GLB download. STEP is generated
  from default values and holds the exact named parts without colours.
- **Low-poly look**: use `Box`, `Cylinder`, `Cone`, extruded polygons and lofts
  between polygons. Curved faces are faceted at export with a 30 degree facet
  angle (a full circle is about 12 segments). Avoid fillets, threads and text:
  they cost triangles and read as CAD, not as a game asset.
- Budgets that keep scenes cheap: small props 40–300, furniture 100–600, trees
  and large props 80–600, building pieces up to 1500.
- Only a file directly inside `catalog/kits/<kit>/` is an asset. Helper scripts
  in deeper folders are ignored. One asset id cannot have both a `.py` and a
  `.kcad.ts` source.

## Check and preview

The `.py` commands need a Python with build123d. Set `KERNELCAD_CAD_PYTHON` to
that interpreter; without it the tools run `python3`.

```sh
python3 -m venv ~/.venvs/kernelcad-cad && ~/.venvs/kernelcad-cad/bin/pip install build123d==0.12.0
export KERNELCAD_CAD_PYTHON=~/.venvs/kernelcad-cad/bin/python

npx tsx scripts/checkCatalogAsset.ts catalog/kits/<kit>/<id>.py --png /tmp/<id>.png
npm run catalog:check-new-format -- --base origin/develop   # no new .kcad.ts assets
npm run catalog:build      # rebuild catalog/index.json
npm run catalog:previews   # rebuild catalog/kits/<kit>/previews/*.png
```

`checkCatalogAsset.ts` also accepts an existing `.kcad.ts` source.

Look at the preview. A test fails when the index is stale, an asset is over
budget, needs a second opaque material, or does not stand on y = 0.

CI also re-renders every asset whose source or preview changed and fails when
the committed preview does not match the source. Run the same check locally:

```sh
npx tsx scripts/checkChangedCatalogPreviews.ts --base origin/develop
```

To fix a failure, re-render the preview with
`npx tsx scripts/renderCatalogPreviews.ts <id>`. A preview that intentionally
uses another camera needs a reviewed entry in `catalog/preview-exceptions.json`.
The entry holds the source and preview pixel hashes that the failure message
prints. The exception stops applying when either one changes.

## Legacy `.kcad.ts` assets (existing assets only)

This section is for maintenance of the assets that already exist as
`catalog/kits/<kit>/<id>.kcad.ts`. Do not use it for a new asset.

```ts
meta({
  name: 'park-bench',            // must equal the file name
  license: 'CC0-1.0',            // catalog kits are public domain (CC0)
  title: 'Park bench',
  description: 'One sentence a search can match: what it is and its knobs.',
  tags: ['bench', 'seat', 'park', 'street'],
  kit: 'city-street',            // must equal the folder name
  category: 'furniture',         // prop|furniture|building|structure|vehicle|nature|terrain|item|attachment|character|animal
  origin: 'base',                // base (default) | center | wall | ceiling
  compat: ['outdoor', 'street'], // matching tags shared across kits
  triangleBudget: 400,           // the build fails above this
});
```

- Model in **millimetres, Z up**, at real size. With `origin: 'base'` the
  model stands on z = 0, centred on x = y = 0. The GLB converts to metres and
  Y up.
- **Knobs**: colours are `param('seat', '#8a5a33', { label: 'Seat' })` and
  pass straight to `.color(ref)`. Counts, sizes that drive loops, and styles
  are **choice** params with string options (`param('slats', '4', { choices:
  ['3', '4', '5'] })`, then `Number(slats.value)`). Numeric params are
  symbolic: use them only where an API accepts a ParamRef, with
  `.add/.multiply`, never JS arithmetic. Give every knob a `label`.
- Add `presets({ name: { knob: value } })` for 1–3 useful looks when they make
  sense (autumn, night, worn, painted).
- The public static page switches among the default and these pre-rendered
  presets. The selected preset controls the GLB download. STEP is generated
  from default values; visitors can open the source in Studio to change any
  knob before exporting custom STEP geometry.
- Build with an `assembly()` and one `part()` per colour zone or moving piece
  when that helps. Each distinct colour becomes a palette zone named after its
  colour knob.
- **Low-poly look**: use polygon profiles (`path().moveTo().lineTo()…close()`
  then `.extrude()` or `.loft(other, { spacing, ruled: true })`), boxes,
  `extrudePolygon`, `cylinder(h, r)` (faceted at export), and `sphere(r)`
  scaled with `.scale([sx, sy, sz])` for rocks and bushes. Avoid fillets,
  threads and text: they cost triangles and read as CAD, not as a game asset.
- **Build a fresh shape for every copy.** `translate`, `rotate`, `scale`,
  `reflect` and `color` modify the shape they are called on and return it, so
  `const leaf = box(…); a = leaf.rotate(…); b = leaf.rotate(…)` gives two
  handles to ONE shape carrying both rotations. Use a factory
  (`const leaf = () => box(…)`) and call it per copy.
- Budgets that keep scenes cheap: small props 40–300, furniture 100–600, trees
  and large props 80–600, building pieces up to 1500.
