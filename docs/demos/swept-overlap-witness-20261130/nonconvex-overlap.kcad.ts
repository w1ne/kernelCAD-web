// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Regression fixture: the common volume is an L, whose AABB midpoint is outside it.

const arm = assembly('nonconvex-overlap-witness');
const slideAxis = {
  type: 'axis',
  origin: { kind: 'vec3', value: [0, 0, 0] },
  axis: [0, 0, 1],
};

arm.part('l-plate', box(10, 2, 2).union(box(2, 10, 2)))
  .connector('slide', slideAxis);
arm.part('square', box(10, 10, 2).translate(0, 0, 1))
  .connector('slide', slideAxis);
arm.mate('plunge', 'l-plate.slide', 'square.slide', 'prismatic', {
  pose: 0,
  limitsMm: [0, 1],
});

return arm.model();
