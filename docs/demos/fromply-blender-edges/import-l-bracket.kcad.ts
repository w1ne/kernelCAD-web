// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Blender's loose drill-axis edge is discarded; the closed faces import as a solid.
const bracket = await lib.fromPLY('./l-bracket.ply');
const drilled = bracket.subtract(cylinder(7, 2).translate(25, 5, -1));
return { bracket, drilled };
