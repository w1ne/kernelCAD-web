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

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/steam-header-manifold.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

function firstSurface(part: MeshPart, x: number, y: number, z: number, direction: -1 | 1) {
  const ray = new Ray(new Vector3(x, y, z), new Vector3(0, 0, direction));
  const hit = new Vector3();
  let distance = Infinity;
  for (const [a, b, c] of part.triangles) {
    if (ray.intersectTriangle(new Vector3(...a), new Vector3(...b), new Vector3(...c), false, hit)) {
      distance = Math.min(distance, Math.abs(hit.z - z));
    }
  }
  return z + direction * distance;
}

it.each([0.65, 1, 1.35])('seats the steam header on both saddles at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const header = parts.get('main-header')!;
  const skid = parts.get('support-skid')!;
  expect([...parts.values()].reduce((total, { triangles }) => total + triangles.length, 0)).toBeLessThanOrEqual(1400);
  for (const [name, center] of [['left', -265], ['right', 265]] as const) {
    const saddle = parts.get(`header-saddle-${name}`);
    expect(saddle, `missing ${name} saddle between skid and header`).toBeDefined();
    for (const x of [center - 15, center + 15]) {
      for (const y of [-25, 0, 25]) {
        const saddleBottom = firstSurface(saddle!, x * scale, y * scale, 0, 1);
        const saddleTop = firstSurface(saddle!, x * scale, y * scale, 240 * scale, -1);
        const pipeBottom = firstSurface(header, x * scale, y * scale, 100 * scale, 1);
        expect(saddleBottom, `${name} foot sits on the skid`).toBeCloseTo(skid.max[2], 3);
        // The GLB tessellates the cylinder and the cut surface separately.
        expect(Math.abs(saddleTop - pipeBottom) / scale, `${name} seat matches the pipe profile`).toBeLessThan(1);
      }
    }
  }
}, 120_000);
