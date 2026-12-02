// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles } from '../../../scripts/lib/glbSoftwareRender';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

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

  const doc = await new NodeIO().readBinary(bytes);
  const scene = doc.getRoot().listScenes()[0]!;
  const bounds = getBounds(scene);
  const nodes = doc.getRoot().listNodes();
  const part = (name: string) => {
    const node = nodes.find((candidate) => candidate.getName() === name);
    expect(node?.getMesh(), name).toBeDefined();
    return getBounds(node!);
  };
  const hub = part('fan-hub');
  // GLB is in metres with Y up and the front grille facing +Z.
  const axisHeight = (hub.min[1] + hub.max[1]) / 2;
  const triangles = await glbTriangles(bytes);
  expect(triangles.length).toBeLessThanOrEqual(1800);
  const faces = triangles.map(({ v: [a, b, c] }) => [new Vector3(...a!), new Vector3(...b!), new Vector3(...c!)] as const);
  const axialOffsets: [number, number][] = [[0.10, 0.06], [-0.06, 0.10], [-0.10, -0.06], [0.06, -0.10]];
  const hitsFan = (x: number, y: number) => {
    const ray = new Ray(new Vector3(x * scale, axisHeight + y * scale, bounds.max[2] + 0.1), new Vector3(0, 0, -1));
    const hit = new Vector3();
    return faces.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) !== null);
  };
  for (const [x, y] of axialOffsets) {
    expect(hitsFan(x, y), `axial passage at ${x}, ${y}`).toBe(false);
  }
  expect(hitsFan(0, 0), 'rotor hub').toBe(true);
  expect(hitsFan(0.223, 0), 'duct wall').toBe(true);

  const shroud = part('fan-shroud');
  const blades = nodes.filter((node) => /^fan-blade-[0-3]$/.test(node.getName()));
  expect(blades).toHaveLength(4);
  expect(bounds.min[1]).toBeCloseTo(0, 5);
  for (const blade of blades) {
    const { min, max } = getBounds(blade);
    expect(min[2]).toBeGreaterThan(shroud.min[2]);
    expect(max[2]).toBeLessThan(shroud.max[2]);
    for (const axis of [0, 1, 2] as const) {
      expect(min[axis]).toBeLessThan(hub.max[axis]);
      expect(max[axis]).toBeGreaterThan(hub.min[axis]);
    }
  }
}, 120_000);
