// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// N-sided filled surface: one five-edge loop becomes one filled patch, then
// thickens into a solid. Before this change surfaceFromBoundary accepted
// exactly four boundary curves.
const p0 = [0, 0, 0] as const;
const p1 = [60, 0, 0] as const;
const p2 = [75, 30, 0] as const;
const p3 = [30, 60, 0] as const;
const p4 = [-20, 30, 0] as const;

const boundary = [
  nurbsCurve([p0, p1], { degree: 1 }),
  nurbsCurve([p1, p2], { degree: 1 }),
  nurbsCurve([p2, p3], { degree: 1 }),
  nurbsCurve([p3, p4], { degree: 1 }),
  nurbsCurve([p4, p0], { degree: 1 }),
];

return surfaceFromBoundary(boundary).thicken(3);
