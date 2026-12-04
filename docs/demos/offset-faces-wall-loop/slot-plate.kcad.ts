// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// A 90 x 40 x 8 mounting plate with a 30 x 12 mm R4 adjustment slot through it
// and a 10 mm tall 30 x 12 mm R4 obround locating boss on top. `slotGrow`
// offsets every slot wall at once (negative widens the slot); `bossGrow`
// offsets every boss wall at once (positive grows the boss).
const slotGrow = param('slotGrow', -1, { min: -3, max: 3 });
const bossGrow = param('bossGrow', 1, { min: -3, max: 3 });

let plate = box(90, 40, 8);
plate = plate.subtract(extrudeRoundedRect(30, 12, 4, 20).translate(25, 20, -5));
plate = plate.union(extrudeRoundedRect(30, 12, 4, 10).translate(65, 20, 8));
plate = plate.offsetFaces({ boundingBoxIn: { min: [9, 13, -1], max: [41, 27, 9] } }, slotGrow);
const boss = { min: [49, 13, 7.9], max: [81, 27, 18.1] } as const;
return plate.offsetFaces([
  { boundingBoxIn: boss, ofSurfaceType: 'CYLINDER' },
  { boundingBoxIn: boss, byNormal: 'X' }, { boundingBoxIn: boss, byNormal: '-X' },
  { boundingBoxIn: boss, byNormal: 'Y' }, { boundingBoxIn: boss, byNormal: '-Y' },
], bossGrow);
