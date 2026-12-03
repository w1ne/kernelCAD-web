// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const [outline, hole] = await lib.fromDXF('./mounting-plate.dxf');
return outline.extrude(3).subtract(hole.extrude(3));
