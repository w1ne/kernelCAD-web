// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { FittedLoop } from '../profileFit';
import type { BodyBlock } from './body';

type CircleLoop = Extract<FittedLoop, { kind: 'circle' }>;

/**
 * Round bosses standing on the base block, one block per distinct boss
 * profile (radius and height). Applies when every block above the base is
 * round profiles only and each circle continues one of the block below — so
 * every boss rises from the base top. Equal bosses share one block, so they
 * share one radius and one height param. Undefined when the stack is
 * anything else; then the blocks stay stacked as they were sectioned.
 */
export function bossColumns(blocks: BodyBlock[], tol: number): BodyBlock[] | undefined {
  const upper = blocks.slice(1);
  if (upper.length === 0 || !upper.every((b) => b.loops.every((l) => l.kind === 'circle'))) return undefined;
  const same = (a: CircleLoop, b: CircleLoop) => Math.abs(a.r - b.r) <= tol && Math.hypot(a.cx - b.cx, a.cy - b.cy) <= 2 * tol;
  for (let k = 1; k < upper.length; k++) {
    const below = upper[k - 1].loops as CircleLoop[];
    if (!(upper[k].loops as CircleLoop[]).every((c) => below.some((d) => same(c, d)))) return undefined;
  }
  const groups: BodyBlock[] = [];
  (upper[0].loops as CircleLoop[]).forEach((c, i) => {
    let top = 0;
    while (top + 1 < upper.length && (upper[top + 1].loops as CircleLoop[]).some((d) => same(c, d))) top++;
    const raw = upper[0].raw[i];
    const g = groups.find((x) => x.i1 === upper[top].i1 && same({ ...(x.loops[0] as CircleLoop), cx: c.cx, cy: c.cy }, c));
    if (g) {
      g.loops.push(c);
      g.raw.push(raw);
      return;
    }
    groups.push({
      z0: upper[0].z0,
      z1: upper[top].z1,
      i0: upper[0].i0,
      i1: upper[top].i1,
      bands: upper.slice(0, top + 1).flatMap((b) => b.bands),
      loops: [c],
      raw: [raw],
      boss: `boss${groups.length + 1}`,
    });
  });
  return groups;
}
