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

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/weigh-hopper.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('keeps the receiving cavity open down to the closed gate at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const meshes = [...parts.values()];
  const triangles = meshes.flatMap(({ triangles }) => triangles);
  expect(triangles.length).toBeLessThanOrEqual(1400);
  for (const [axis, dimension] of [561.6, 475.2, 581.3].entries()) {
    const min = Math.min(...meshes.map((part) => part.min[axis]!));
    const max = Math.max(...meshes.map((part) => part.max[axis]!));
    expect((max - min) / scale).toBeCloseTo(dimension, 2);
  }
  const faces = triangles.map(([a, b, c]) => [new Vector3(...a), new Vector3(...b), new Vector3(...c)] as const);
  const firstHit = (x: number, y: number, z: number, direction: number) => {
    const ray = new Ray(new Vector3(x * scale, y * scale, z * scale), new Vector3(0, 0, direction));
    const hit = new Vector3();
    return Math.min(...faces.map(([a, b, c]) =>
      ray.intersectTriangle(a, b, c, false, hit) ? ray.origin.distanceTo(hit) / scale : Infinity,
    ));
  };
  // Several rays see the closed blade and both sides of the outlet are open up to it.
  for (const [x, y] of [[0, 0], [42, 27], [-42, -27]] as const) {
    expect(650 - firstHit(x, y, 650, -1), 'gate visible from the mouth').toBeCloseTo(87, 2);
    expect(firstHit(x, y, 0, 1), 'open outlet below the blade').toBeCloseTo(81, 2);
  }
  // The receiving opening is wide and narrows to a real shell, leaving a clean interior.
  const taperHit = 650 - firstHit(160, 150, 650, -1);
  expect(taperHit).toBeGreaterThan(180);
  expect(taperHit).toBeLessThan(260);
  expect(650 - firstHit(265, 0, 650, -1)).toBeCloseTo(581.3, 2);
  expect(containsPoint(parts.get('upper-bin'), [256 * scale, 0, 420 * scale])).toBe(true);
  expect(containsPoint(parts.get('hopper-transition'), [0, 138 * scale, 190 * scale])).toBe(true);
  expect(parts.get('outlet')?.min[2]).toBeCloseTo(46 * scale, 3);
  for (const [i, [x, y]] of [[-156, -207], [-156, 207], [156, -207], [156, 207]].entries()) {
    const leg = parts.get(`support-leg-${i}`)!;
    const cell = parts.get(`load-cell-${i}`)!;
    const pad = parts.get(`hopper-mount-${i}`)!;
    expect(leg.max[2]).toBeCloseTo(cell.min[2], 3);
    expect(cell.max[2]).toBeCloseTo(pad.min[2], 3);
    const padSide: [number, number, number] = [x * scale, Math.sign(y) * 196.4 * scale, 245.5 * scale];
    const wallSide: [number, number, number] = [x * scale, Math.sign(y) * 196 * scale, 245.5 * scale];
    const taper = parts.get('hopper-transition');
    expect(containsPoint(pad, padSide)).toBe(true);
    expect(containsPoint(taper, padSide)).toBe(false);
    expect(containsPoint(pad, wallSide)).toBe(false);
    expect(containsPoint(taper, wallSide)).toBe(true);
  }
}, 120_000);
