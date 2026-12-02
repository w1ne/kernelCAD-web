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

const file = resolve(import.meta.dirname, '../../../catalog/kits/recycling-facility/infeed-hopper.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.7, 1, 1.3])('carries the apron through the hopper outlet at scale %s', async (scale) => {
  const result = await runAndExport({
    code: sourceWithParamValues(source, { scale, load: 'empty' }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } },
  });
  expect(result.diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const triangles = await glbTriangles(result.bytes);
  expect(triangles.length).toBeLessThanOrEqual(1800);
  const faces = triangles.map(({ v }) => v.map((point) => new Vector3(...point)));
  const firstHit = (origin: Vector3, direction: Vector3) => {
    const ray = new Ray(origin.multiplyScalar(scale), direction);
    let distance = Infinity;
    for (const [a, b, c] of faces) {
      const hit = ray.intersectTriangle(a!, b!, c!, false, new Vector3());
      if (hit) distance = Math.min(distance, hit.distanceTo(ray.origin) / scale);
    }
    return distance;
  };

  // The GLB uses metres, Y up, with the discharge facing +Z.
  const towardBunker = new Vector3(0, 0, -1);
  for (const x of [-0.65, 0, 0.65]) {
    for (const height of [1.12, 1.31]) {
      expect.soft(firstHit(new Vector3(x, height, 2.52), towardBunker), `outlet at ${x}, ${height}`)
        .toBeGreaterThan(1.12); // Clear through the front wall and into the bunker.
    }
  }
  // The upper front wall still retains the load above the metering head.
  expect(firstHit(new Vector3(0, 2.65, 2.52), towardBunker)).toBeCloseTo(0.72, 4);

  const down = new Vector3(0, -1, 0);
  for (const z of [-2.86, 0, 1.80, 2.46, 2.58]) {
    expect.soft(firstHit(new Vector3(0, 1.15, z), down), `apron height at ${z}`).toBeCloseTo(0.05, 4);
  }
  // The wear strips bridge the gap between each moving pan edge and the flared wall.
  for (const x of [-0.705, 0.705]) {
    for (const z of [-2.4, 0.1, 1.3]) {
      expect.soft(firstHit(new Vector3(x, 1.15, z), down), `wear strip at ${x}, ${z}`).toBeCloseTo(0.075, 4);
    }
  }
  // The apron forms the floor. There is no shell slab below the pans.
  expect(firstHit(new Vector3(0, 1.045, 0), new Vector3(0, 1, 0))).toBeCloseTo(0.025, 4);
}, 120_000);
