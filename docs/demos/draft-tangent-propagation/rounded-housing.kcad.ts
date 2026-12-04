// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// A 40 x 30 x 20 mm moulded housing blank with R3 vertical corners. The call
// drafts only the front wall 5 degrees for mould release. Because the corner
// fillets are tangent to every wall, OCCT propagates the taper around the
// whole wall loop and the build reports feature.draft.tangent-propagated.
export default box(40, 30, 20)
  .fillet(3, { parallel: 'z' })
  .draft(5, { face: 'front' });
