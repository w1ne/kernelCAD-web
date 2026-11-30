// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
const imported = await lib.fromIGES('./cube-10x10mm.igs');
const drilled = imported.subtract(cylinder(12, 2).translate(0, 5, -6));

return { imported, drilled };
