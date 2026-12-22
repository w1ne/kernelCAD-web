// SPDX-License-Identifier: MIT
// Scene geometry checks only: no electrical or sealing acceptance.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/inline-flow-meter.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('exposes a connected cable gland at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const housing = parts.get('meter-housing')!;
  const gland = parts.get('cable-gland')!;
  const junction = [57 * scale, -68.5 * scale, 265 * scale] as [number, number, number];
  expect(containsPoint(housing, junction)).toBe(true);
  expect(containsPoint(gland, junction)).toBe(true);
  expect(gland.min[1] / scale).toBeLessThan(housing.min[1] / scale - 20);
  expect(gland.min[0] / scale).toBeGreaterThan(47.15);
}, 120_000);
