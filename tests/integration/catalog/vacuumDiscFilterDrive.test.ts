// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { getBounds, NodeIO } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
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
  const bounds = (name: string) => {
    const node = nodes.find((candidate) => candidate.getName() === name);
    if (!node?.getMesh()) throw new Error(`Missing model geometry: ${name}`);
    return getBounds(node);
  };
  const gearbox = bounds('gearbox');
  const motor = bounds('drive-motor');
  const flange = bounds('motor-mounting-flange');
  // X is the shaft axis. GLB positions are in metres, with Y up.
  expect(flange.min[0]).toBeCloseTo(gearbox.max[0], 5);
  expect(flange.max[0]).toBeCloseTo(motor.min[0], 5);
  expect(flange.max[0] - flange.min[0]).toBeCloseTo(0.05 * values.scale, 5);
  for (const axis of [1, 2] as const) {
    expect(flange.min[axis]).toBeGreaterThan(gearbox.min[axis]);
    expect(flange.max[axis]).toBeLessThan(gearbox.max[axis]);
    expect(flange.max[axis] + flange.min[axis]).toBeCloseTo(motor.max[axis] + motor.min[axis], 5);
  }
  const motorCentre = (axis: 1 | 2) => (motor.min[axis] + motor.max[axis]) / 2;
  for (const [i, [y, z]] of ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).entries()) {
    const bolt = bounds(`motor-flange-bolt-${i}`);
    expect(bolt.min[0]).toBeCloseTo(flange.max[0], 5);
    expect(bolt.max[0]).toBeGreaterThan(flange.max[0]);
    expect(Math.abs((bolt.min[1] + bolt.max[1]) / 2 - motorCentre(1))).toBeCloseTo(0.205 * values.scale, 5);
    expect(Math.abs((bolt.min[2] + bolt.max[2]) / 2 - motorCentre(2))).toBeCloseTo(0.205 * values.scale, 5);
    expect(Math.sign((bolt.min[1] + bolt.max[1]) / 2 - motorCentre(1))).toBe(z);
    expect(Math.sign((bolt.min[2] + bolt.max[2]) / 2 - motorCentre(2))).toBe(-y);
  }
}, 120_000);
