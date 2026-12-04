// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Face UV data is discarded; the imported solid remains usable for a boolean.
const bracket = await lib.fromPLY('./l-bracket.ply');
const drilled = bracket.subtract(cylinder(7, 2).translate(25, 5, -1));
return { bracket, drilled };
