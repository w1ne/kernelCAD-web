// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/industrial-plant/forklift-truck.kcad.ts';

const parseHex = (hex: string): number[] => [0, 1, 2].map((index) =>
  Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255,
);

const readNodeColors = (document: Awaited<ReturnType<NodeIO['readBinary']>>, name: string) => {
  const node = document.getRoot().listNodes().find((candidate) => candidate.getName() === name);
  expect(node, name).toBeDefined();
  return node?.getMesh()?.listPrimitives().flatMap((primitive) => {
    const vertexColors = primitive.getAttribute('COLOR_0');
    if (vertexColors !== null) {
      return Array.from({ length: vertexColors.getCount() }, (_, index) => {
        const color = vertexColors.getElement(index, []);
        return color.slice(0, 3).map((channel) =>
          channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055,
        );
      });
    }
    const material = primitive.getMaterial();
    return material === null ? [] : [material.getBaseColorFactor().slice(0, 3)];
  }) ?? [];
};

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('industrial-plant/forklift-truck seat vinyl material', () => {
  it('separates vinyl upholstery from rubber and retains silver metal fittings', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(asset.stats.triangles).toBe(3388);
    expect(asset.stats.triangles).toBeLessThanOrEqual(asset.triangleBudget);
    [3.11, 2.35, 1.14].forEach((expected, axis) => {
      expect(asset.stats.sizeM[axis]).toBeCloseTo(expected, 2);
    });
    expect(asset.params.filter((param) => param.type === 'color').map((param) => param.name)).toEqual([
      'body', 'frameSteel', 'rubber', 'seatVinyl',
    ]);
    expect(Object.keys(asset.presets)).toEqual(['weathered', 'highVisibility', 'electric-blue']);
    for (const preset of Object.values(asset.presets)) {
      expect(preset).toHaveProperty('seatVinyl');
    }

    const vinylParts = asset.palette.find((zone) => zone.name === 'seatVinyl')?.parts ?? [];
    expect(vinylParts).toEqual(['seat-cushion', 'seat-back']);
    const rubberParts = asset.palette.find((zone) => zone.name === 'rubber')?.parts ?? [];
    expect(rubberParts).toContain('drive--1-tyre');
    expect(rubberParts).toContain('floor-plate');
    expect(rubberParts).not.toContain('seat-cushion');
    expect(rubberParts).not.toContain('seat-back');
    const frameSteelParts = asset.palette.find((zone) => zone.name === 'frameSteel')?.parts ?? [];
    expect(frameSteelParts).toEqual(expect.arrayContaining([
      'guard-post-front--1', 'mast-outer--1', 'fork--1',
    ]));
    expect(frameSteelParts).not.toContain('lpg-bottle');
    const metalFittingsParts = asset.palette.find((zone) => zone.color === '#c9ccc8')?.parts ?? [];
    expect(metalFittingsParts).toEqual(expect.arrayContaining(['drive--1-rim', 'lpg-bottle']));
    expect(asset.palette.find((zone) => zone.name === 'fittings')).toBeUndefined();

    const document = await new NodeIO().readBinary(glb);
    const matches = (expected: number[]) => (actual: number[]) => expected.every((channel, index) =>
      Math.abs(channel - actual[index]!) < 0.015,
    );
    for (const [part, color] of [
      ['seat-cushion', '#3e4144'],
      ['seat-back', '#3e4144'],
      ['drive--1-tyre', '#1c1e20'],
      ['drive--1-rim', '#c9ccc8'],
      ['lpg-bottle', '#c9ccc8'],
      ['guard-post-front--1', '#2c3135'],
    ] as const) {
      const colors = readNodeColors(document, part);
      expect(colors.length, `${part} should be present in the exported GLB`).toBeGreaterThan(0);
      expect(colors.every(matches(parseHex(color))), `${part} material`).toBe(true);
    }
  }, 120_000);
});
