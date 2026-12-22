// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// A 1 mm sleeve around a 40 x 30 x 20 mm fob envelope rounded R3 on every
// edge, open at the top. Every MakeThickSolid join mode fails on this body,
// so the wall is the +1 mm offset of the envelope less the envelope itself.
export default box(40, 30, 20)
  .fillet(3)
  .shell(1, { face: 'top', direction: 'outward' });
