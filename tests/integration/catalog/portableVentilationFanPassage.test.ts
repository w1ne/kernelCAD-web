// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/shipyard/portable-ventilation-fan.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('leaves axial passages between four enclosed blades at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);

  // The mesh reader converts the GLB to the authored millimetres and Z up.
  const parts = await readConnectionParts(bytes);
  const hub = parts.get('fan-hub')!;
  const axisHeight = (hub.min[2] + hub.max[2]) / 2;
  const triangles = [...parts.values()].flatMap(({ triangles }) => triangles);
  expect(triangles.length).toBeLessThanOrEqual(1800);
  const faces = triangles.map(([a, b, c]) => [new Vector3(...a), new Vector3(...b), new Vector3(...c)] as const);
  const inFront = Math.min(...[...parts.values()].map(({ min }) => min[1])) - 100;
  const hit = new Vector3();
  for (const [x, z] of [[100, 60], [-60, 100], [-100, -60], [60, -100]] as const) {
    const ray = new Ray(new Vector3(x * scale, inFront, axisHeight + z * scale), new Vector3(0, 1, 0));
    expect(faces.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) !== null), `axial passage at ${x}, ${z}`).toBe(false);
  }

  const shroud = parts.get('fan-shroud')!;
  expect(shroud).toBeDefined();
  expect(Math.min(...[...parts.values()].map(({ min }) => min[2]))).toBeCloseTo(0, 4);
  const radialDirections = [[1, 0], [0, -1], [-1, 0], [0, 1]] as const;
  for (const [i, [x, z]] of radialDirections.entries()) {
    expect(containsPoint(shroud, [223 * x * scale, 0, axisHeight + 223 * z * scale]), `duct wall ${i}`).toBe(true);
    expect(containsPoint(shroud, [210 * x * scale, 0, axisHeight + 210 * z * scale]), `inside duct ${i}`).toBe(false);
    const blade = parts.get(`fan-blade-${i}`)!;
    expect(blade.min[1]).toBeGreaterThan(shroud.min[1]);
    expect(blade.max[1]).toBeLessThan(shroud.max[1]);
    const root: [number, number, number] = [52 * x * scale, 0, axisHeight + 52 * z * scale];
    expect(containsPoint(blade, root), `blade root ${i}`).toBe(true);
    expect(containsPoint(hub, root), `hub at blade root ${i}`).toBe(true);
  }
}, 120_000);
