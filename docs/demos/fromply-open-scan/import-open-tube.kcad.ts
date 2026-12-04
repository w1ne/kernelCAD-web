// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Run from this directory with the adjacent PLY and OBJ fixtures.
// The tube has no end caps, so it cannot be a solid; allowOpen keeps it as a shell.
const plyShell = await lib.fromPLY('./open-tube.ply', { allowOpen: true });
const objShell = await lib.fromOBJ('./open-tube.obj', { allowOpen: true });
return { plyShell, objShell };
