// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Regression fixture: the clamp overlaps the fixed base while the bar sweeps clear.

const arm = assembly('swept-static-pair-demo');

arm.part('base', box(20, 20, 8))
  .connector('hinge', {
    type: 'axis',
    origin: { kind: 'vec3', value: [10, 10, 8] },
    axis: [0, 0, 1],
  });
arm.part('bar', box(40, 6, 6).translate(10, 7, 8))
  .connector('hinge', {
    type: 'axis',
    origin: { kind: 'vec3', value: [10, 10, 8] },
    axis: [0, 0, 1],
  });
arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', {
  pose: 0,
  limitsDeg: [0, 90],
});
arm.part('clamp', box(6, 6, 6).translate(2, 2, 3));

return arm.model();
