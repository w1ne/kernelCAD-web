# Fillet and chamfer refusals report the known edge limits

Watch the [20-second MP4](demo.mp4). It shows three local OCCT results on the
drafting-review mounting plate, followed by a controlled bounded-probe report:
an oversized chamfer, an oversized fillet on a different top edge, a corner
fillet where selected edges limit each other, and a 37-entry probe fixture
where one edge is known to fail alone and five edges remain unprobed.

A single-edge refusal carries that failing edge as a stable
`@kc[<base>/edge/s…]` selector in `refuse.location.edge` and
`details.failingEdgeRef`, with a locator and the largest size the same-edge
kernel probe built. For a multi-edge selection, the set limit and solo-edge
checks are reported separately: listed edges are confirmed solo failures at
the probe value. When the bounded scan is incomplete, the hint says that more
limiting edges may remain unreported.

The fourth slide is a deterministic diagnostic-path fixture, not a 37-edge CAD
model. It uses the real plate refusal's edge metadata and the production probe
and hint helpers. The first three slides are actual local evaluations of the
plate model.

## Reproduce

From the repository root:

```sh
npx vitest run tests/integration/examples/filletRefusalNamesEdge1588.test.ts \
  src/modeling/backends/occt/lowerers/limitingEdges.test.ts --reporter=dot
python3 docs/demos/fillet-refusal-names-edge-20261119/capture_demo.py
python3 docs/demos/fillet-refusal-names-edge-20261119/inspect_demo.py
```

`capture_demo.py` evaluates the seeded plate scripts and runs the deterministic
bounded-probe fixture through the production diagnostic helpers. It writes the
results to [refusals.json](verification/refusals.json). Every value on the
slides is read from that file. This is local OCCT validation and regression
evidence, not a deployed-runtime claim. See the
[verification record](verification/verification.txt) and the
[video inspection contact sheet](verification/video-contact-sheet.png).
