# Robotics COTS elements demo

`demo.mp4` is a 16-second annotated sequence based on local renders and
local `evaluate_script` / `review_cad` verification of the committed robotics
assembly example (`examples/parts/robotics-cots-assembly.kcad.ts`). It demonstrates
six parametric COTS element families: NEMA17 motor bracket, 4mm flanged hub,
TT 65x24 drive wheel, Pololu 3/8" ball caster, M3 hex standoff, and 18650 2S battery holder.

[Watch the demo](demo.mp4).

## Reproduce

From the repository root:

```sh
npx tsx src/agent/cli/index.ts render examples/parts/robotics-cots-assembly.kcad.ts --preset studio --background dark --width 1800 --height 1200 --no-watermark -o docs/demos/robotics-cots-elements/assembly.hero.png
npx tsx src/agent/cli/index.ts render inspect examples/parts/robotics-cots-assembly.kcad.ts docs/demos/robotics-cots-elements/inspect --channels rgb --views iso,right,top --width 1200 --height 900 --no-watermark
npx tsx docs/demos/robotics-cots-elements/verify.mts
python3 docs/demos/robotics-cots-elements/capture-demo.py
```

`verification.json` records source hash, evaluated part names, diagnostics,
and interference pairs. `video-evidence.json` records render and encoding settings,
source and input hashes, and MP4 checksums. The RGB inspection views and manifest
are under `inspect/`.

The local review reports zero error diagnostics and zero clash/interference pairs.
Every resolved COTS part carries typed mate connectors and multi-vendor sourcing metadata
(`vendor`, `buy_url`, `sku`/`mpn`, `moq`, `provenance`) verified across Pololu, DigiKey,
McMaster-Carr, AliExpress, RobotShop, and Amazon.

## Scope

The rendered model is local geometry from `examples/parts/robotics-cots-assembly.kcad.ts`.
The results verify local evaluation and assembly review only. The video does not
show deployed behavior, hardware operation, manufacturing, or hardware acceptance.
