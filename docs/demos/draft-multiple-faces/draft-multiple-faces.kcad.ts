// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Multi-face draft fixture: taper all four side walls in one draft() call.
// Every wall shares the bottom neutral plane and the +Z pull direction, so the
// top face shrinks by height * tan(5 deg) on each side.
const body = box(40, 30, 20);
return body.draft(5, {
  face: ['front', 'back', 'left', 'right'],
  neutralPlane: 'bottom',
  pullDir: [0, 0, 1],
});
