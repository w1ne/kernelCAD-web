// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Run from this directory with the adjacent 3MF fixture.
const assembly = await lib.from3MF('./sealed-cube.3mf');
// A 2 mm axial bore passes through the top and bottom walls and the sealed void.
const drilled = assembly.subtract(cylinder(30, 1).translate(5, 5, -10));
// Remove the y < 5 half to expose the sealed inner shell in the cutaway.
const sectionCutter = box(12, 6, 12).translate(-1, -1, -1);
const section = assembly.subtract(sectionCutter);
const drilledSection = drilled.subtract(sectionCutter);
return { assembly, drilled, section, drilledSection };
