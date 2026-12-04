// SPDX-License-Identifier: MIT
// The display is scene geometry, not an electrical model.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/chemical-metering-skid.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('exposes the contrasting display on the control box at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale, safetyPaint: '#222222', gaugeGlass: '#ff00ff' }, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  const display = parts.get('control-display')!;
  const box = parts.get('control-box')!;
  const center = [273.6 * scale, -164.3 * scale, 275.2 * scale] as [number, number, number];
  expect(containsPoint(box, center)).toBe(true);
  expect(containsPoint(display, center)).toBe(true);
  expect(display.min[1] / scale).toBeLessThan(box.min[1] / scale - 5);
  const doc = await new NodeIO().readBinary(bytes);
  const color = (name: string) => doc.getRoot().listNodes().find((node) => node.getName() === name)
    ?.getMesh()?.listPrimitives()[0]?.getAttribute('COLOR_0')?.getElement(0, []);
  expect(color('control-display')).toBeDefined();
  expect(color('control-display')).not.toEqual(color('control-box'));
}, 120_000);

it('changes display color independently of the cabinet', async () => {
  const colors = [];
  for (const gaugeGlass of ['#ff00ff', '#00ff00']) {
    const { bytes, diagnostics } = await runAndExport({
      code: sourceWithParamValues(source, { safetyPaint: '#222222', gaugeGlass }, file),
      fileName: basename(file), scriptDir: dirname(file), format: 'glb',
      options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
    });
    expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
    const doc = await new NodeIO().readBinary(bytes);
    const color = (name: string) => doc.getRoot().listNodes().find((node) => node.getName() === name)
      ?.getMesh()?.listPrimitives()[0]?.getAttribute('COLOR_0')?.getElement(0, []);
    colors.push({ display: color('control-display'), cabinet: color('control-box') });
  }
  expect(colors[0]!.display).toBeDefined();
  expect(colors[1]!.display).toBeDefined();
  expect(colors[0]!.display).not.toEqual(colors[1]!.display);
  expect(colors[0]!.cabinet).toEqual(colors[1]!.cabinet);
}, 120_000);
