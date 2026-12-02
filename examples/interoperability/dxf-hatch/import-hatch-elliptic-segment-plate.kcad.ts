// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const [plate] = await lib.fromDXF('./hatch-elliptic-segment-plate.dxf');
return plate.extrude(3);
