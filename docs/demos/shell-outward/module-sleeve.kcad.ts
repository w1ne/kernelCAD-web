// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// A 2 mm sleeve around a 40 x 30 x 20 mm module envelope with R3 vertical
// corners, open at the top. The envelope is the design input, so the shell
// grows outward: the pocket is the envelope itself and the sleeve is
// 44 x 34 x 22 mm with R5 corners.
export default box(40, 30, 20)
  .fillet(3, { parallel: 'z' })
  .shell(2, { face: 'top', direction: 'outward' });
