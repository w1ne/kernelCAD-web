---
title: Choose an explicit rigid interface for a remote FEA load
summary: A native static study can hold selected load faces rigid about a reference point and report its translation and rotation.
date: 2026-12-03
kind: guide
status: draft
model: examples/fea/rigid-load-fixture.kcad.ts
video: docs/demos/fea-rigid-coupling/demo.mp4
---

# Rigid remote-load coupling

Set `coupling: 'rigid'` on a remote load when the selected faces should move as one ideal rigid body. The native CalculiX solver applies the total force at `pointMm` and the moment about that point. This adds a kinematic constraint to the selected faces.

```typescript
bracket.feaStudy({
  material: 'aluminum-6061',
  fixed: { atX: 0 },
  loads: [{
    name: 'fixture',
    faces: { atX: 90 },
    force: [0, 0, -200],
    pointMm: [105, 20, 4],
    momentNmm: [0, 400, 0],
    coupling: 'rigid',
  }],
  meshSize: 4,
});
```

The default `'distributed'` coupling preserves force and moment without constraining the patch to be rigid. It also preserves zero requested moment about an offset reference. Omit `pointMm` for the existing uniform face-traction behavior.

Run the [bracket example](../../examples/fea/rigid-load-fixture.kcad.ts) through `run_fea`. Use `refine: false` when comparing one declared mesh level. Compare both coupling assumptions if interface stiffness is uncertain. They are different boundary models; their results do not establish upper and lower bounds on a physical assembly.

## Read the reference motion

The native summary adds `rigidCouplings[]`. Each entry reports the load name, reference point, coupled node count, independent node IDs, reference translation in millimetres and rotation in radians.

The reference displacement can differ from the maximum structural displacement when the reference lies outside the solid. The structural field and maximum exclude the independent reference and rotation nodes. To find the motion of another point, add the reference translation to `rotation × (point - reference)`. This uses the linear small-rotation model.

The saved CalculiX deck uses one `*RIGID BODY` and two independent nodes. Translation-node loads are forces. Rotation-node translational DOFs encode rotations, and their loads are moments. Both readouts remain in the saved `.dat` file. Missing finite reference readout fails the study.

## Constraints and additional loads

A rigid selection needs at least three non-collinear nodes. It must not overlap fixed nodes or another rigid region. Combine wrenches on the same rigid region about one reference before declaring the load.

Each load is additive. A distinct distributed load may act on nodes already in a rigid region. An overlapping load with an equivalent force and global moment is rejected because it repeats the same resultant. To model an intentional repeated force, combine it explicitly. A rigid load cannot also provide an explicit distributed nodal-force list.

`loadsFrom: { motion, part, coupling: 'rigid' }` applies the same option to a recorded motion wrench.

## Scope

Rigid coupling is an opt-in native CalculiX capability. The voxel backend refuses it and does not substitute a distributed load. The selected faces and their load transfer are infinitely stiff. This does not model a finite-stiffness housing, fastener compliance, preload, clearance or contact.

Mesh quality, material assumptions, load cases and manufactured fit still require separate assessment. A converged algebraic solve alone is not physical acceptance.

The [native demonstration](../demos/fea-rigid-coupling/README.md) contains the exact source, invocation, measured output and video.
