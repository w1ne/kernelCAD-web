// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Native static readout: fixed-set force totals plus explicitly requested
// reference-node displacements. Rotation-node U values encode radians.
import type { FeaDatResult } from './types';

const TOTAL_FORCE_RE = /total force \(fx,fy,fz\)/i;
const DISPLACEMENT_RE = /displacements\s*\(vx,vy,vz\)/i;
const numeric = (s: string): number => Number(s.replace(/[dD]/, 'E'));

function forceTotal(lines: readonly string[], start: number): [number, number, number] | undefined {
  for (let j = start + 1; j < Math.min(start + 5, lines.length); j++) {
    const tokens = lines[j].trim().split(/\s+/).filter(t => t.length > 0);
    if (tokens.length < 3) continue;
    const v = tokens.slice(0, 3).map(numeric);
    if (v.every(Number.isFinite)) return [v[0], v[1], v[2]];
  }
  return undefined;
}

function displacements(lines: readonly string[], start: number, out: Map<number, [number, number, number]>): void {
  let started = false;
  for (let j = start + 1; j < lines.length; j++) {
    const text = lines[j].trim();
    if (text.length === 0) {
      if (started) break;
      continue;
    }
    const tokens = text.split(/\s+/);
    if (tokens.length !== 4) break;
    const v = tokens.map(numeric);
    if (!Number.isSafeInteger(v[0]) || v[0] <= 0 || !v.every(Number.isFinite)) break;
    out.set(v[0], [v[1], v[2], v[3]]);
    started = true;
  }
}

/** Optional sections stay absent when the solver did not print them. A rigid
 * study separately rejects missing reference or rotation readout. */
export function parseDat(text: string): FeaDatResult {
  const lines = text.split('\n');
  let totalReactionForce: [number, number, number] | undefined;
  const values = new Map<number, [number, number, number]>();
  for (let i = 0; i < lines.length; i++) {
    if (TOTAL_FORCE_RE.test(lines[i]) && totalReactionForce === undefined) {
      totalReactionForce = forceTotal(lines, i);
    }
    if (DISPLACEMENT_RE.test(lines[i])) displacements(lines, i, values);
  }
  return {
    ...(totalReactionForce !== undefined ? { totalReactionForce } : {}),
    ...(values.size > 0 ? { nodeDisplacements: [...values].map(([node, displacement]) => ({ node, displacement })) } : {}),
  };
}
