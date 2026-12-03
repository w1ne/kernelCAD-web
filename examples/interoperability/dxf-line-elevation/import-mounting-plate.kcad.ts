// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const [outline, ...bores] = await lib.fromDXF('./mounting-plate.dxf', { units: 'mm' });
let plate = outline.extrude(3);
for (const bore of bores) plate = plate.subtract(bore.extrude(3));
return plate;
