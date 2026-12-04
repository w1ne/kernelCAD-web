# Swept refinement unmeasured diagnostic: local validation

Run `python3 docs/demos/swept-refinement-unmeasured-20261204/capture.py` from the repository root. The script runs the two focused tests, records the actual test output in `verification.txt`, and renders `demo.mp4` as H.264, 1280 × 720, 24 fps. `video.json` records the resulting stream properties.

The tests use real assembly geometry and deliberately inject failures at the refinement midpoint. They check that the walk report and top-level diagnostic identify that pose. This is local test evidence; it does not demonstrate deployed behavior or hardware acceptance.
