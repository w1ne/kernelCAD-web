# Native FEA wrench and curved-mesh validation

This recorded local demonstration covers two numerical fixes in KernelCAD's native FEA path. It does not show a deployment, a material qualification or a hardware test.

[Watch the 22-second demonstration](native_fea_wrench_mesh_validation.mp4)

![Recorded regression results](preview.png)

An offset pure force must preserve both its total force and its moment about the requested remote point. The original uniform split introduced a −100 N·mm moment in this four-node case. The corrected helper returns a residual of about 3.55×10⁻¹³ N·mm.

The original native driver produced inverted quadratic elements around a generic counterbore. Curvature sizing and high-order optimization produce positive Jacobians in the same example. The driver also rejects empty, nonfinite and nonpositive Jacobian/scaled-Jacobian results. The video displays boundary triangles; the quality check uses the quadratic volume elements and their midside nodes.

## Reproduce the actual helper outputs

The baseline comparison uses public commit `cd5f071d0d22fd63bf69c761047efaf22fcd4880`. It must be available in the local Git repository. The native mesher requires a Python environment with Gmsh 4.15.2. The integration checks also use CalculiX.

```bash
KERNELCAD_REQUIRE_FEA_TOOLCHAIN=1 \
KERNELCAD_FEA_PYTHON=/path/to/gmsh/python \
node --import tsx docs/demos/fea-wrench-mesh-safety/run.mts /tmp/fea-wrench-mesh-demo

python docs/demos/fea-wrench-mesh-safety/render_demo.py \
  /tmp/fea-wrench-mesh-demo /tmp/fea-wrench-mesh-video
```

The renderer requires NumPy, Matplotlib, FFmpeg and ffprobe. It replays saved numerical outputs and does not synthesize a solver trajectory. `recorded_inputs.tar.xz` contains the exact recorded generic geometry, before/after meshes, native drivers and receipt used for the included video. `render_receipt.json` records its hashes, encoding invocation and measured ffprobe duration. The included file contains 528 frames at 24 fps and lasts 22.0 seconds; duration is measured from the encoded file, not inferred from slide timings.

## Validation

The offset-force and curved-mesh regressions fail on the original code and pass after the correction. The focused set has 17 passing tests. The analytical cantilever/refinement set has three passing tests. The changed production source passed lint and both TypeScript checks.

```bash
KERNELCAD_REQUIRE_FEA_TOOLCHAIN=1 KERNELCAD_FEA_PYTHON=/path/to/gmsh/python \
npx vitest run src/kernel/fea/remoteLoad.resultant.test.ts \
  tests/unit/fea/curvedMesh.integration.test.ts tests/unit/fea/inpWriter.test.ts \
  tests/unit/fea/cantilever.integration.test.ts
```
