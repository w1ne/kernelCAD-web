// SPDX-License-Identifier: MIT
// Scene geometry checks only: no airflow or equipment performance claim.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/rooftop-air-handler.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('places three horizontal fan faces above the roof at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const roof = parts.get('main-casing')!;
  for (let i = 0; i < 3; i++) {
    const fan = parts.get(`exhaust-fan-${i}`)!;
    expect(fan).toBeDefined();
    const [dx, dy, dz] = fan.max.map((v, axis) => (v - fan.min[axis]!) / scale);
    expect(dx).toBeGreaterThan(100);
    expect(dy).toBeGreaterThan(100);
    expect(dz).toBeLessThan(10);
    expect((fan.max[2] - roof.max[2]) / scale).toBeGreaterThan(3);
    for (let blade = 0; blade < 4; blade++) {
      const part = parts.get(`fan-${i}-blade-${blade}`);
      expect(part).toBeDefined();
      expect(part!.min[2]).toBeGreaterThan(roof.max[2]);
    }
  }
}, 120_000);
