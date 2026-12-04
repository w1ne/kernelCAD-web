// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { readConnectionParts, type MeshPart } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/screw-conveyor.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

function surface(part: MeshPart, x: number, z: number, direction: -1 | 1) {
  const ray = new Ray(new Vector3(x, 0, z), new Vector3(0, 0, direction));
  const hit = new Vector3();
  let nearest = Infinity;
  for (const [a, b, c] of part.triangles) {
    if (ray.intersectTriangle(new Vector3(...a), new Vector3(...b), new Vector3(...c), false, hit)) {
      nearest = Math.min(nearest, Math.abs(hit.z - z));
    }
  }
  return z + direction * nearest;
}

it.each([0.65, 1, 1.35])('connects each conveyor leg to its foot and tube at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const tube = parts.get('conveyor-tube')!;
  for (const [i, center] of [[0, -178.2], [1, 243]] as const) {
    const leg = parts.get(`saddle-leg-${i}`)!;
    const foot = parts.get(`support-foot-${i}`)!;
    expect(foot.min[2]).toBeCloseTo(0, 5);
    const x = (center - 15) * scale;
    const legTop = surface(leg, x, 200 * scale, -1);
    const tubeBottom = surface(tube, x, 100 * scale, 1);
    const footX = (center + 15) * scale;
    const legBottom = surface(leg, footX, 0, 1);
    const footTop = surface(foot, footX, 100 * scale, -1);
    expect(Number.isFinite(legTop) && Number.isFinite(tubeBottom) && Number.isFinite(legBottom) && Number.isFinite(footTop)).toBe(true);
    expect(legTop / scale).toBeGreaterThan(tubeBottom / scale + 1);
    expect(legBottom / scale).toBeLessThan(footTop / scale - 1);
  }
}, 120_000);
