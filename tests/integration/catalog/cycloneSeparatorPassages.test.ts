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

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/cyclone-separator.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('keeps the tangential inlet and axial outlets open at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file),
    fileName: basename(file),
    scriptDir: dirname(file),
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const meshes = [...(await readConnectionParts(bytes)).values()];
  const triangles = meshes.flatMap(({ triangles }) => triangles);
  expect(triangles.length).toBeLessThanOrEqual(1400);

  const faces = triangles.map(([a, b, c]) => [new Vector3(...a), new Vector3(...b), new Vector3(...c)] as const);
  function crossesSurface(from: [number, number, number], to: [number, number, number]) {
    const start = new Vector3(...from).multiplyScalar(scale);
    const end = new Vector3(...to).multiplyScalar(scale);
    const ray = new Ray(start, end.clone().sub(start).normalize());
    const hit = new Vector3();
    return faces.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) &&
      start.distanceToSquared(hit) < start.distanceToSquared(end));
  }

  for (const [y, z] of [[-192, 610], [-221, 570], [-161, 655]] as const) {
    expect(crossesSurface([-420, y, z], [0, y, z]), 'side duct enters the chamber off-axis').toBe(false);
  }
  expect(crossesSurface([-420, 0, 610], [-200, 0, 610]), 'radial approach meets the intact shell').toBe(true);
  expect(crossesSurface([120, 0, 740], [120, 0, 690]), 'roof seals the chamber around the tube').toBe(true);

  for (const [x, y] of [[0, 0], [24, 16], [-19, -20]] as const) {
    expect(crossesSurface([x, y, 1080], [x, y, 500]), 'top tube is open below the lid').toBe(false);
    expect(crossesSurface([x, y, 70], [x, y, 500]), 'dust opening is open into the taper').toBe(false);
  }

  for (const point of [[-360, -243, 610], [-360, -135, 610], [-360, -192, 545],
    [-360, -192, 673], [245, 0, 500], [54, 0, 840], [84, 0, 90]] as const) {
    const witness = point.map(value => value * scale) as [number, number, number];
    expect(meshes.some(part => containsPoint(part, witness)), `steel wall at ${point.join(', ')}`).toBe(true);
  }
}, 120_000);
