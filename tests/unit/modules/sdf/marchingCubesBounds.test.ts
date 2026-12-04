// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// sdf.materialize meshed each field on its tight aabb. surfaceNets never
// samples the max bound and finds no crossing on a surface that lies on the
// grid boundary, so sphere(10) at the default resolution 30 lost 12 % of its
// volume and its +X/+Y/+Z extent stopped at 9.5. The grid is now padded by a
// cell on each side.
//
// Oracles: analytic volume and aabb of each primitive; a closed mesh has
// every edge shared by exactly two triangles.

import { describe, it, expect } from 'vitest';
import { sphere, box, cylinder, torus } from '../../../../src/modeling/sdf/primitives';
import { runMarchingCubes } from '../../../../src/modeling/sdf/marchingCubes';
import type { SdfField } from '../../../../src/modeling/sdf/index';

function measure(field: SdfField, resolution: number) {
  const { vertices: p, indices: t } = runMarchingCubes(field, resolution);
  let volume = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  const edges = new Map<string, number>();
  for (let f = 0; f < t.length; f += 3) {
    const [a, b, c] = [3 * t[f], 3 * t[f + 1], 3 * t[f + 2]];
    volume += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
    for (const [u, v] of [[t[f], t[f + 1]], [t[f + 1], t[f + 2]], [t[f + 2], t[f]]]) {
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const openEdges = [...edges.values()].filter((n) => n !== 2).length;
  return { volume: Math.abs(volume), min, max, openEdges };
}

const CASES: Array<[string, SdfField, number, number[]]> = [
  ['sphere(10)', sphere(10), (4 / 3) * Math.PI * 1000, [10, 10, 10]],
  ['box([20, 10, 6])', box([20, 10, 6]), 1200, [10, 5, 3]],
  ['cylinder(5, 12)', cylinder(5, 12), Math.PI * 25 * 12, [5, 5, 6]],
  ['torus(10, 3)', torus(10, 3), 2 * Math.PI * Math.PI * 10 * 9, [13, 13, 3]],
];

describe('sdf marching-cubes grid covers the whole field', () => {
  for (const [name, field, volume, half] of CASES) {
    it(`${name} at resolution 30 keeps its volume, extent and a closed mesh`, () => {
      const m = measure(field, 30);
      expect(Math.abs(m.volume - volume) / volume).toBeLessThan(0.03);
      for (let i = 0; i < 3; i++) {
        // Sharp box edges round off by under a cell; faces sit on the surface.
        expect(m.max[i]).toBeCloseTo(half[i], 0);
        expect(m.min[i]).toBeCloseTo(-half[i], 0);
        expect(m.max[i] + m.min[i]).toBeCloseTo(0, 1);
      }
      expect(m.openEdges).toBe(0);
    });
  }
});
