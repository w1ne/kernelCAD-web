// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Report-only native FEA of a bracket carrying a remote fixture.
// The rigid option is an explicit infinitely stiff interface assumption.
// Compare coupling:'distributed' with the same geometry and wrench.
// Run with run_fea({ file: 'examples/fea/rigid-load-fixture.kcad.ts', refine: false }).
const bracket = box(8, 40, 65)
  .union(box(90, 40, 8))
  .fillet(4, { parallel: [0, 1, 0], concave: true });
bracket.feaStudy({
  name: 'remote-fixture',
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
return bracket;
