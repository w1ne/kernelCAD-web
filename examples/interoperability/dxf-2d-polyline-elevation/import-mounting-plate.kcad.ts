// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const [outline, ...openings] = await lib.fromDXF('./mounting-plate.dxf');
const thickness = 3;
let plate = outline.extrude(thickness);
for (const opening of openings) {
  plate = plate.subtract(opening.extrude(thickness + 2).translate(0, 0, -1));
}
return plate;
