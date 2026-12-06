# Electronics catalog: local build123d validation

The twelve MP4s in this directory replay the actual local catalog check invocation and its captured result, followed by the corresponding default GLB preview rendered by the checker. They show OCCT-evaluated catalog geometry and a software-rendered GLB preview; they do not show deployment, simulation, or hardware acceptance. Each video uses two three-second screens, 1280 × 720, 12 fps, H.264. The Python source and command output, interpreter path, source hashes and reported triangle counts are retained in `capture.py` and `checks.json`.

From the repository root, reproduce the bundle with:

```sh
/home/andrii/.venvs/cadgenbench/bin/python3 docs/demos/electronics-build123d/capture.py
```

The capture script runs the catalog checker independently for each asset with `KERNELCAD_CAD_PYTHON` set to the shown interpreter and writes its captured output to `checks.json`. The checker renders each preview directly from its evaluated default model; the committed catalog previews are generated separately by `scripts/renderCatalogPreviews.ts`.

`check_choices.py` and `choice-checks.txt` record a separate OCCT validity, grounding and triangle-budget check for each declared choice and each preset, applied one at a time to the defaults. This is local model validation, not a physical fit or electrical test.

`video-probe.txt` records the codec, frame dimensions and duration of each clip. Both the command and result frames were visually inspected locally.

The `variants/` images show the rotary phone, retro console with two controllers, and full-size keyboard. Each PNG was rendered from an evaluator-produced GLB using its adjacent JSON overrides and `variants/render.ts`; these views were also visually inspected.

For example, from the repository root:

```sh
/home/andrii/.venvs/cadgenbench/bin/python3 scripts/evalBuild123dCatalogAsset.py catalog/kits/electronics/desk-phone.py --out /tmp/phone-variant --params docs/demos/electronics-build123d/variants/phone.json
KERNELCAD_CAD_PYTHON=/home/andrii/.venvs/cadgenbench/bin/python3 npx tsx docs/demos/electronics-build123d/variants/render.ts /tmp/phone-variant/asset.glb 'desk-phone variant' /tmp/phone-variant.png
```

Those three variants respectively produce 800, 480, and 1,540 triangles, each with one material and minimum up coordinate 0 m.
