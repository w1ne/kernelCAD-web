# Full-turn swept-collision regression: local reproduction

Run `python3 docs/demos/swept-full-turn-regression-1965/capture.py` from the repository root. The script runs a temporary copy of the real B-rep tests with the expected-failure markers removed, captures the actual passing control and both failing assertions, and renders `demo.mp4` as H.264 at 1280 × 720, 24 fps. `verification.txt` and `video.json` retain the output and encoding properties.

The bar overlaps the base at both 45° and 405°; explicit pose checks detect both in either order. The range sweep incorrectly reports success after treating the pair as fixed, in both forward and reverse travel. [Issue #1965](https://github.com/w1ne/kernelCAD-web/issues/1965) tracks the unresolved regression. This is local geometry validation, not deployed behavior or hardware acceptance.
