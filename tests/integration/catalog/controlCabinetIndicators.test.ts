// SPDX-License-Identifier: MIT
// The indicator faces are scene geometry, not an electrical model.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { readConnectionParts, containsPoint } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/electrical-control-cabinet.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('mounts three contrasting indicator lenses on the door at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale, steel: '#222222', gaugeGlass: '#ff00ff' }, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const doc = await new NodeIO().readBinary(bytes);
  const color = (name: string) => doc.getRoot().listNodes().find((node) => node.getName() === name)
    ?.getMesh()?.listPrimitives()[0]?.getAttribute('COLOR_0')?.getElement(0, []);
  for (const [i, x] of [-129, -98, -67].entries()) {
    const bezel = parts.get(`indicator-bezel-${i}`)!;
    const lens = parts.get(`indicator-lens-${i}`)!;
    expect(containsPoint(parts.get('door-0'), [x * scale, -123.8 * scale, 588 * scale])).toBe(true);
    expect(containsPoint(bezel, [x * scale, -123.8 * scale, 588 * scale])).toBe(true);
    expect(containsPoint(bezel, [x * scale, -127.8 * scale, 588 * scale])).toBe(true);
    expect(containsPoint(lens, [x * scale, -127.8 * scale, 588 * scale])).toBe(true);
    expect(lens.min[1] / scale).toBeCloseTo(-131.3, 1);
    expect(lens.max[2] - lens.min[2]).toBeGreaterThan(15 * scale);
    expect(color(`indicator-lens-${i}`)).toBeDefined();
    expect(color(`indicator-lens-${i}`)).toEqual(color('display'));
    expect(color(`indicator-lens-${i}`)).not.toEqual(color(`indicator-bezel-${i}`));
  }
}, 120_000);
