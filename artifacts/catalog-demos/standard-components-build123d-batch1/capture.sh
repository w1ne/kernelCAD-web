#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
out=artifacts/catalog-demos/standard-components-build123d-batch1
ids=(u-bracket angle-bracket base-mounting-plate beam-coupling blind-flange bulkhead-adapter cable-clamp cable-gland caster-wheel clevis-pin din-rail-end-stop din-rail-terminal-block din-rail door-hinge)
for id in "${ids[@]}"; do
  KERNELCAD_CAD_PYTHON=/home/andrii/.venvs/cadgenbench/bin/python3 npx tsx scripts/checkCatalogAsset.ts "catalog/kits/standard-components/$id.py" --png "$out/$id.png" > "$out/$id.txt"
done
/home/andrii/.venvs/cadgenbench/bin/python3 "$out/make_demo.py"
