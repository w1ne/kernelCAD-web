// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { getBounds, NodeIO } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { glbTriangleCount, sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const file = resolve(import.meta.dirname, '../../../catalog/kits/mining/vacuum-disc-filter.kcad.ts');
const source = readFileSync(file, 'utf8');

beforeAll(async () => { await initOcct(); }, 120_000);

it.each([
  { discs: '6', cake: 'loaded', scale: 1 },
  { discs: '8', cake: 'loaded', scale: 0.7 },
  { discs: '8', cake: 'clean', scale: 1.3 },
])('seats the motor on the gearbox with $discs discs at scale $scale', async (values) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, values, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 7000 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  expect(glbTriangleCount(bytes)).toBeLessThanOrEqual(7000);
  const nodes = (await new NodeIO().readBinary(bytes)).getRoot().listNodes();
  const part = (name: string) => {
    const node = nodes.find((candidate) => candidate.getName() === name);
    if (!node?.getMesh()) throw new Error(`Missing model geometry: ${name}`);
    return node;
  };
  const bounds = (name: string) => getBounds(part(name));
  const gearbox = bounds('gearbox');
  const motor = bounds('drive-motor');
  const cowl = bounds('motor-fan-cowl');
  const flangePart = part('motor-mounting-flange');
  const flange = getBounds(flangePart);
  // X is the shaft axis. GLB positions are in metres, with Y up.
  expect(flange.min[0]).toBeCloseTo(gearbox.max[0], 5);
  expect(flange.max[0]).toBeCloseTo(motor.min[0], 5);
  expect(cowl.min[0]).toBeCloseTo(motor.max[0], 5);
  expect(flange.max[0] - flange.min[0]).toBeCloseTo(0.05 * values.scale, 5);
  for (const axis of [1, 2] as const) {
    expect(flange.min[axis]).toBeGreaterThan(gearbox.min[axis]);
    expect(flange.max[axis]).toBeLessThan(gearbox.max[axis]);
    expect(flange.max[axis] + flange.min[axis]).toBeCloseTo(motor.max[axis] + motor.min[axis], 5);
    expect(cowl.max[axis] + cowl.min[axis]).toBeCloseTo(motor.max[axis] + motor.min[axis], 5);
  }

  const matrix = new Matrix4().fromArray(flangePart.getWorldMatrix());
  const flangeFaces = flangePart.getMesh()!.listPrimitives().flatMap((primitive) => {
    const positions = primitive.getAttribute('POSITION')!;
    const indices = primitive.getIndices();
    const vertex = (i: number) => new Vector3()
      .fromArray(positions.getElement(indices?.getScalar(i) ?? i, [])).applyMatrix4(matrix);
    const count = indices?.getCount() ?? positions.getCount();
    return Array.from({ length: count / 3 }, (_, i) =>
      [vertex(i * 3), vertex(i * 3 + 1), vertex(i * 3 + 2)] as const);
  });
  const motorCentre = (axis: 1 | 2) => (motor.min[axis] + motor.max[axis]) / 2;
  for (const [i, [y, z]] of ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).entries()) {
    const bolt = bounds(`motor-flange-bolt-${i}`);
    const boltUp = (bolt.min[1] + bolt.max[1]) / 2;
    const boltAcross = (bolt.min[2] + bolt.max[2]) / 2;
    expect(bolt.min[0]).toBeCloseTo(flange.max[0], 5);
    expect(bolt.max[0]).toBeGreaterThan(flange.max[0]);
    expect(boltUp - motorCentre(1)).toBeCloseTo(z * 0.205 * values.scale, 5);
    expect(boltAcross - motorCentre(2)).toBeCloseTo(-y * 0.205 * values.scale, 5);
    // Coplanar bounds alone allow a bolt head outside the flange perimeter.
    const ray = new Ray(new Vector3(bolt.min[0] + 0.1, boltUp, boltAcross), new Vector3(-1, 0, 0));
    const seated = flangeFaces.some(([a, b, c]) => {
      const hit = ray.intersectTriangle(a, b, c, false, new Vector3());
      return hit !== null && Math.abs(hit.x - bolt.min[0]) < 1e-5;
    });
    expect(seated, `bolt ${i} must seat on the flange face`).toBe(true);
  }
}, 120_000);
