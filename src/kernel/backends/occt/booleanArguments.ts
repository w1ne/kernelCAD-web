// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kernel/backends/occt/booleanArguments.ts
//
// Boolean argument lists for a compound body.
//
// OCCT requires one boolean argument to be free of self-interference. A
// compound whose solids touch or overlap (an imported 3MF plate with
// standoffs on its top face, a multi-body mesh import) is self-interfering:
// the exact cut then raises a warning, keeps valid topology, and silently
// leaves some members uncut. Members of the same argument group may
// interfere, so a compound body goes in as one argument per solid. A fuse
// has the same fault: the touching solids stay unmerged, and the fuzzy-glue
// retry can then drop members of the compound. An intersect with a compound
// of overlapping solids returns no common volume at all.

import type { getOC } from 'replicad';

/** Append `body` to a boolean argument or tool list: one entry per solid of a compound
 *  made of two or more solids and nothing else, the shape itself otherwise
 *  (a plain solid, or a compound that also holds free shells, faces, edges
 *  or vertices). */
export function appendSolidArguments(oc: ReturnType<typeof getOC>, args: unknown, body: unknown): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = oc as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const list = args as any;
  if (!isSolidsOnlyCompound(o, body)) {
    list.Append_1(body);
    return;
  }
  const exp = new o.TopExp_Explorer_2(body, o.TopAbs_ShapeEnum.TopAbs_SOLID, o.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    // Append copies the handle, so the explorer's current shape is not kept.
    for (; exp.More(); exp.Next()) list.Append_1(exp.Current());
  } finally {
    exp.delete();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isSolidsOnlyCompound(o: any, body: unknown): boolean {
  const kinds = o.TopAbs_ShapeEnum;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((body as any).ShapeType() !== kinds.TopAbs_COMPOUND) return false;
  const free: [unknown, unknown][] = [
    [kinds.TopAbs_SHELL, kinds.TopAbs_SOLID],
    [kinds.TopAbs_FACE, kinds.TopAbs_SHELL],
    [kinds.TopAbs_EDGE, kinds.TopAbs_FACE],
    [kinds.TopAbs_VERTEX, kinds.TopAbs_EDGE],
  ];
  if (free.some(([find, avoid]) => count(o, body, find, avoid, 1) > 0)) return false;
  return count(o, body, kinds.TopAbs_SOLID, kinds.TopAbs_SHAPE, 2) >= 2;
}

/** Sub-shapes of type `find` not inside an `avoid`, counted up to `limit`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function count(o: any, shape: unknown, find: unknown, avoid: unknown, limit: number): number {
  const exp = new o.TopExp_Explorer_2(shape, find, avoid);
  let n = 0;
  try {
    for (; exp.More() && n < limit; exp.Next()) n++;
  } finally {
    exp.delete();
  }
  return n;
}
