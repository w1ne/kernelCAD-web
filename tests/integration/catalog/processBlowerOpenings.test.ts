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

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/process-blower.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('keeps the inlet and discharge open into the housing at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const point = (x: number, y: number, z: number): [number, number, number] => [x * scale, y * scale, z * scale];
  const inlet = parts.get('inlet')!;
  const flange = parts.get('inlet-flange')!;
  const housing = parts.get('volute-housing')!;
  const outlet = parts.get('outlet-stack')!;
  expect(containsPoint(inlet, point(0, -180, 207))).toBe(false);
  expect(containsPoint(flange, point(0, -140, 207))).toBe(false);
  expect(containsPoint(housing, point(0, -125, 207))).toBe(false);
  expect(containsPoint(housing, point(0, 0, 207))).toBe(false);
  expect(containsPoint(housing, point(105, 0, 343))).toBe(false);
  expect(containsPoint(outlet, point(105, 0, 500))).toBe(false);
  // Positive controls: the passage is bounded by the surrounding material.
  expect(containsPoint(inlet, point(70, -180, 207))).toBe(true);
  expect(containsPoint(housing, point(160, 0, 200))).toBe(true);
  expect(containsPoint(outlet, point(154, 0, 500))).toBe(true);
  // Check continuous unobstructed centerlines across each housing connection.
  for (const [names, start, direction, length] of [
    [['inlet', 'inlet-flange', 'volute-housing'], point(0, -200, 207), [0, 1, 0], 110],
    [['outlet-stack', 'volute-housing'], point(105, 0, 300), [0, 0, 1], 230],
  ] as const) {
    const ray = new Ray(new Vector3(...start), new Vector3(...direction));
    const hit = new Vector3();
    for (const name of names) {
      for (const [a, b, c] of parts.get(name)!.triangles) {
        const intersection = ray.intersectTriangle(new Vector3(...a), new Vector3(...b), new Vector3(...c), false, hit);
        expect(intersection === null || intersection.distanceTo(ray.origin) > length * scale, `${name} blocks ${direction}`).toBe(true);
      }
    }
  }
}, 120_000);
