// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

beforeAll(async () => { await initOcct(); }, 120_000);

it('exports four rubber isolation pads independent of the compressor paint', async () => {
  const { asset, glb } = await buildCatalogAssetWithGlb(resolve(import.meta.dirname, '../../..'),
    'catalog/kits/industrial-plant/centrifugal-chiller.kcad.ts');
  expect(asset.stats.triangles).toBeLessThanOrEqual(asset.triangleBudget);
  const filename = resolve(import.meta.dirname, '../../..', asset.source);
  const variant = await runAndExport({
    code: sourceWithParamValues(readFileSync(filename, 'utf8'), asset.presets.highVisibility!, filename),
    fileName: basename(filename), scriptDir: dirname(filename), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  expect(variant.diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  for (const bytes of [glb, variant.bytes]) {
    const document = await new NodeIO().readBinary(bytes);
    const pads = document.getRoot().listNodes().filter((node) => node.getName().startsWith('isolation-pad-'));
    expect(pads).toHaveLength(4);
    for (const pad of pads) {
      const primitives = pad.getMesh()?.listPrimitives() ?? [];
      expect(primitives.length).toBeGreaterThan(0);
      for (const primitive of primitives) {
        const colors = primitive.getAttribute('COLOR_0');
        expect(colors).not.toBeNull();
        for (let i = 0; i < colors!.getCount(); i++) {
          const rgb = colors!.getElement(i, []).slice(0, 3).map((channel) =>
            channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055,
          );
          const expected = [0x2b, 0x30, 0x30].map((channel) => channel / 255);
          expect(rgb.every((channel, index) => Math.abs(channel - expected[index]!) < 0.015)).toBe(true);
        }
      }
    }
  }
}, 120_000);
