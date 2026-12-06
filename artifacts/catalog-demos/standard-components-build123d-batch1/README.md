# Standard components: build123d Batch 1 local evaluation

[Evaluation replay (MP4)](batch1-local-evaluation.mp4) walks through the existing U bracket and the 13 Batch 1 conversions. Each frame presents the actual output of `scripts/checkCatalogAsset.ts` alongside its software-rendered GLB. This is a replay assembled from local validation output, not a live Studio capture or a demonstration of deployed behavior, simulation, or hardware acceptance.

The editable sources are in `catalog/kits/standard-components/*.py`. The corresponding `.txt` files contain the catalog evaluator's recorded default-parameter results, and each `.png` is the generated GLB preview. `capture.sh` records these again with the required Python interpreter; `make_demo.py` assembles 14 three-second frames at 1280×720 and encodes H.264 at 24 fps. Frames can be regenerated for inspection. Run from the repository root:

```sh
artifacts/catalog-demos/standard-components-build123d-batch1/capture.sh
```

`brep-validation.txt` records OpenCascade shape validity for each of the 13 new models. `variant-validation.txt` records the installed 4/8 bolt configurations and the cable-gland diameter choices across all housing sizes. The corresponding Python scripts can be run with the same interpreter from the repository root:

```sh
KERNELCAD_CAD_PYTHON=/home/andrii/.venvs/cadgenbench/bin/python3 /home/andrii/.venvs/cadgenbench/bin/python3 artifacts/catalog-demos/standard-components-build123d-batch1/validate_brep.py
KERNELCAD_CAD_PYTHON=/home/andrii/.venvs/cadgenbench/bin/python3 /home/andrii/.venvs/cadgenbench/bin/python3 artifacts/catalog-demos/standard-components-build123d-batch1/validate_variants.py
```

`compare_bounds.py` and `bounds-comparison.txt` compare each default envelope with the catalog index at the migration base commit; all reported differences round to zero millimetres. This comparison checks envelopes only; the geometric fidelity tests cover additional holes, profiles and clearances.
