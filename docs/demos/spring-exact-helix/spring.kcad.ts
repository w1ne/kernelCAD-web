// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// A close-wound compression spring: 10 turns at a 2 mm pitch, wire Ø1 mm, so
// a 1 mm gap between coils. Before the exact-helix sweep this refused with
// "OCCT sweep failed: <pointer>".
return spring({ length: 20, coilRadius: 5, wireRadius: 0.5, turns: 10 });
