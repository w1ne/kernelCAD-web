// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Run from this directory with the adjacent PLY fixture.
// The PLY caps are non-convex hexagons; lib.fromPLY ear-clips them in plane.
const bracket = await lib.fromPLY('./l-bracket.ply');
// A 4 mm through hole in the long leg, 15 mm from its end.
const drilled = bracket.subtract(cylinder(7, 2).translate(25, 5, -1));
return { bracket, drilled };
