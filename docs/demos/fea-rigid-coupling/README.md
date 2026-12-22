# Rigid remote-load coupling

[Watch the 18-second local native demo](demo.mp4). The poster and video use actual structural mesh/displacement fields. Deformation is magnified 20 times. These static frames do not represent time integration.

The same filleted bracket is solved with distributed and ideal rigid load transfer. Both use the complete wrench at `[105, 20, 4]` mm: force `[0, 0, -200]` N and moment `[0, 400, 0]` N·mm. The fixed wall is X = 0. The native meshes have 9,401 structural nodes and 5,070 quadratic tetrahedra.

The rigid interface ties 117 nodes to an independent translation/rotation pair. Its reference lies outside the part, so its translation must not be mixed into the maximum structural displacement. The source exposes `coupling: 'rigid'` through the existing FEA load path; distributed remains the default.

## Reproduce

Run from the repository root with Node, Python with NumPy/Matplotlib, native Gmsh/CalculiX and FFmpeg installed:

```sh
node --import tsx docs/demos/fea-rigid-coupling/run-native.mts /tmp/fea-rigid-native
python docs/demos/fea-rigid-coupling/render.py /tmp/fea-rigid-native /tmp/fea-rigid-render
```

The native runner uses the existing `runFeaStudy` path and writes the raw fields, exact deck hashes and solver/mesher versions. `native-proof.json` records the accepted source commit and numerical results. `render-receipt.json` records input and encoded-video hashes and measured video dimensions. `meta.json` records the inspected decoded frames at 1, 6 and 14 seconds.

## Numerical evidence

| Quantity | Distributed | Ideal rigid |
| --- | ---: | ---: |
| Maximum structural displacement | 0.421770 mm | 0.420088 mm |
| Structural node count | 9,401 | 9,401 |
| Quadratic tetrahedra | 5,070 | 5,070 |

The rigid reference translation is `[-0.0007776697, -0.00000513108, -0.5395386]` mm. Its rotation is `[-1.797213e-7, 0.008049987, -5.340905e-8]` rad. Those values are separate from the structural field.

The focused source suite passed 77 tests. It includes actual native nonorigin/offset force-and-moment regression, the zero-requested-moment public caller regression, native rigid kinematics, reference output, invalid/overlapping load rejection and unchanged distributed output checks. Full source/CLI typechecks, targeted lint, example typecheck and quality/cycle ratchets passed.

## Limits

This is a local linear static isotropic analysis. The rigid mode assumes perfect kinematic transfer; it does not calibrate a real interface or guarantee a conservative result. The native stress-error estimate exceeds the trust threshold, so this demo does not accept stress or strength. It does not establish manufactured fit, physical durability, or hosted-service deployment.
