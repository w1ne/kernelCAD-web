// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// scripts/parts/stepPieces.ts
//
// How many separate pieces a multi-solid STEP falls into. Two solids belong to one piece
// when their boolean union is a single solid, so they share a face or overlap. Contact
// along an edge or at a point does not hold a part on, and does not count.
import * as replicad from 'replicad';
import { importStepShape } from '../../src/kernel/import/inspectStep';

const GAP_MM = 1e-3;

export async function countStepPieces(bytes: Uint8Array): Promise<number> {
  const whole = await importStepShape(bytes);
  const solids = whole.solidComponents();
  const boxes = solids.map((solid) => solid.boundingBox({ exact: true }));
  const parent = solids.map((_, index) => index);
  const root = (index: number): number => (parent[index] === index ? index : root(parent[index]));
  try {
    for (let a = 0; a < solids.length; a++) {
      for (let b = a + 1; b < solids.length; b++) {
        if (root(a) === root(b) || apart(boxes[a], boxes[b])) continue;
        const gap = replicad.measureDistanceBetween(solids[a].getReplicadShape(), solids[b].getReplicadShape());
        if (gap > GAP_MM) continue;
        const joined = solids[a].union(solids[b]);
        const parts = joined.solidComponents();
        if (parts.length === 1) parent[root(a)] = root(b);
        for (const part of parts) if (part !== joined) part.dispose();
        joined.dispose();
      }
    }
    return parent.filter((up, index) => up === index).length;
  } finally {
    for (const solid of solids) if (solid !== whole) solid.dispose();
    whole.dispose();
  }
}

type Bounds = { min: readonly number[]; max: readonly number[] };

function apart(a: Bounds, b: Bounds): boolean {
  return [0, 1, 2].some((k) => a.min[k] > b.max[k] + GAP_MM || b.min[k] > a.max[k] + GAP_MM);
}
