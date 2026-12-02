// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Ø8 outside, Ø6 bore, and a 6 mm centreline bend radius.
const outer = path().circle(0, 0, 4);
const bore = path().circle(0, 0, 3);
const section = await outer.subtract(bore);

return section.sweep([[0, 0, 0], [30, 0, 0], [30, 30, 0]], { bendRadius: 6 });
