// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/modules/sdf/marchingCubes.ts
//
// Thin wrapper around the `isosurface.surfaceNets` library. Adapts the
// library's `{ positions, cells }` return shape to our `{ vertices, indices }`
// triangle-soup contract.
//
// isosurface@1.0.0 returns `cells` as triangle 3-tuples; the quad-to-triangle
// shim is defensive in case a future version returns quads.
//
// surfaceNets samples `lo + i·(hi − lo)/dims` for i = 0..dims−1, so it never
// reaches `hi`, and a surface lying on the sampled boundary yields no crossing.
// A field's aabb is tight (sphere(10) spans exactly ±10), so passing it as-is
// cut the max side off and shrank sphere(10) at resolution 30 by 12 % in
// volume. The grid now spans the aabb plus one cell on each side, and `hi` is
// stretched one cell so the last sample lands on the padded max.

import iso from 'isosurface';
import type { SdfField } from './index';

export function runMarchingCubes(
  field: SdfField,
  resolution: number,
): { vertices: Float32Array; indices: Uint32Array } {
  const { min, max } = field.aabb;
  const dims: [number, number, number] = [resolution, resolution, resolution];
  // Library passes (x, y, z); our SdfField wants a Vec3 tuple.
  const potential = (x: number, y: number, z: number): number => field([x, y, z]);
  const lo: [number, number, number] = [0, 0, 0];
  const hi: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    // resolution samples: aabb + 1 cell pad each side → resolution − 1 cells.
    const step = (max[i] - min[i]) / (resolution - 3);
    lo[i] = min[i] - step;
    hi[i] = lo[i] + step * resolution;
  }
  const bounds: [[number, number, number], [number, number, number]] = [lo, hi];

  const result = (iso as unknown as {
    surfaceNets(
      dims: [number, number, number],
      potential: (x: number, y: number, z: number) => number,
      bounds: [[number, number, number], [number, number, number]],
    ): { positions: number[][]; cells: number[][] };
  }).surfaceNets(dims, potential, bounds);

  const positions = result.positions;
  const cells = result.cells;

  const triangleIndices: number[] = [];
  for (const c of cells) {
    if (c.length === 3) {
      triangleIndices.push(c[0], c[1], c[2]);
    } else if (c.length === 4) {
      // Defensive: fan triangulation.
      triangleIndices.push(c[0], c[1], c[2]);
      triangleIndices.push(c[0], c[2], c[3]);
    }
  }

  const vertices = new Float32Array(positions.length * 3);
  for (let i = 0; i < positions.length; i++) {
    vertices[3 * i]     = positions[i][0];
    vertices[3 * i + 1] = positions[i][1];
    vertices[3 * i + 2] = positions[i][2];
  }
  return { vertices, indices: new Uint32Array(triangleIndices) };
}
