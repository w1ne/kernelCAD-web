// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Gallery source from eval/tasks/grid-heat-sink-fin-array/solution-expert.kcad.ts at
// 6a05156153d47399c5930bf11a577582d2764dc2, with one editable dimension.
const baseWidth = param('baseWidth', 100, { min: 90, max: 120, label: 'Base width', unit: 'mm', step: 5 });
const base = box(baseWidth, 100, 3);
const fin = box(3, 25, 12).translate(0, 0, 3);
const fins = fin.patternGrid({
  x: { count: 8, direction: [1, 0, 0], spacing: 12 },
  y: { count: 3, direction: [0, 1, 0], spacing: 30 },
});
return base.union(fins);
