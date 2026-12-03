// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Gallery source from eval/tasks/raised-logo-extrusion/solution-expert.kcad.ts at
// 6a05156153d47399c5930bf11a577582d2764dc2, with one editable dimension.
const logoSize = param('logoSize', 20, { min: 16, max: 24, label: 'Logo text size', unit: 'mm', step: 1 });
const base = extrudeRect(60, 60, 2);
const logo = sketch
  .text("KC", { size: logoSize, align: 'center', position: [0, 0], rotation: 15 })
  .extrude(1.5);
return base.union(logo.translate(0, 0, 2));
