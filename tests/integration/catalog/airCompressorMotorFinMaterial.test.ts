// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/air-compressor.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([
  { motorPaint: '#e1a72f', receiverSteel: '#657c87' },
  { motorPaint: '#a77a32', receiverSteel: '#59605f' },
  { motorPaint: '#e65d27', receiverSteel: '#c5cbcd' },
  { motorPaint: '#2456cd', receiverSteel: '#ef3823' },
])('uses motor paint for all motor fins independently of receiver steel: $motorPaint', async (values) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, values, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 5200 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const nodes = (await new NodeIO().readBinary(bytes)).getRoot().listNodes();
  const colors = (name: string) => {
    const node = nodes.find((candidate) => candidate.getName() === name);
    expect(node, `${name} exists in exported GLB`).toBeDefined();
    return node!.getMesh()!.listPrimitives().flatMap((primitive) => {
      const vertices = primitive.getAttribute('COLOR_0');
      if (!vertices) return [primitive.getMaterial()!.getBaseColorFactor().slice(0, 3)];
      return Array.from({ length: vertices.getCount() }, (_, i) => vertices.getElement(i, []).slice(0, 3).map((v) =>
        v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055,
      ));
    });
  };
  const check = (name: string, hex: string) => {
    const expected = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const actual = colors(name);
    expect(actual.length).toBeGreaterThan(0);
    for (const rgb of actual) expected.forEach((value, i) => expect(rgb[i], name).toBeCloseTo(value, 2));
  };
  for (const name of ['motor-body', ...Array.from({ length: 9 }, (_, i) => `motor-cooling-fin-${i}`)]) check(name, values.motorPaint);
  check('horizontal-receiver', values.receiverSteel);
}, 120_000);
