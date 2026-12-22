// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

// The outline is a closed 3D POLYLINE whose five vertices all lie in world XY.
const [outline, ...bores] = await lib.fromDXF('./mounting-plate.dxf');
let plate = outline.extrude(4);
for (const bore of bores) plate = plate.subtract(bore.extrude(4));
return plate;
