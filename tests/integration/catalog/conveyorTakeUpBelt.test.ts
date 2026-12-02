// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles } from '../../../scripts/lib/glbSoftwareRender';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const file = resolve(import.meta.dirname, '../../../catalog/kits/mining/conveyor-take-up-station.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([
  { travel: 'high', scale: 0.7, pulleyHeight: 4.8 },
  { travel: 'mid', scale: 1, pulleyHeight: 4.05 },
  { travel: 'low', scale: 1.3, pulleyHeight: 3.3 },
])('seats the 1200 mm return belt on every pulley at $travel travel', async ({ travel, scale, pulleyHeight }) => {
  const result = await runAndExport({
    code: sourceWithParamValues(source, { travel, scale, beltRubber: '#ff00ff' }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 4400 } },
  });
  expect(result.diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const triangles = await glbTriangles(result.bytes);
  expect(triangles.length).toBeLessThanOrEqual(4400);
  const rubberFaces = triangles.filter(({ color: [r, g, b] }) => r > 0.95 && g < 0.05 && b > 0.95)
    .map(({ v }) => v.map((point) => new Vector3(...point)));
  const nearFace = (x: number, height: number) => {
    // The exported low-poly mesh uses metres, Y up. Cast across the belt width.
    const ray = new Ray(new Vector3(x, height, 2).multiplyScalar(scale), new Vector3(0, 0, -1));
    let nearest = -Infinity;
    for (const [a, b, c] of rubberFaces) {
      const hit = ray.intersectTriangle(a!, b!, c!, false, new Vector3());
      if (hit) nearest = Math.max(nearest, hit.z / scale);
    }
    return nearest;
  };

  // Sample the belt mid-thickness on both sides of each straight-to-wrap join.
  // This is beyond the lagging radius, so the pulley alone cannot satisfy it.
  for (const side of [-1, 1]) {
    for (const offset of [-0.01, 0, 0.01]) {
      expect.soft(nearFace(side * (0.848 + offset), 6.524), 'horizontal run to bend wrap').toBeCloseTo(0.6, 4);
      expect.soft(nearFace(side * 0.524, 6.2 + offset), 'bend wrap to vertical strand').toBeCloseTo(0.6, 4);
      expect.soft(nearFace(side * 0.524, pulleyHeight + offset), 'vertical strand to take-up wrap').toBeCloseTo(0.6, 4);
    }
  }
  expect(nearFace(0, pulleyHeight - 0.524)).toBeCloseTo(0.6, 4);
}, 120_000);
