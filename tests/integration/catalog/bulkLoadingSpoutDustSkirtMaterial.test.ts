// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/industrial-plant/bulk-loading-spout.kcad.ts';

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

const readNodeZRange = (document: Awaited<ReturnType<NodeIO['readBinary']>>, name: string) => {
  const node = document.getRoot().listNodes().find((candidate) => candidate.getName() === name);
  expect(node, name).toBeDefined();
  const positions = node?.getMesh()?.listPrimitives().map((primitive) => primitive.getAttribute('POSITION'));
  const ranges = (positions ?? []).filter((position) => position !== null).map((position) => {
    const min = position!.getMin([]);
    const max = position!.getMax([]);
    return [min[2]!, max[2]!] as const;
  });
  expect(ranges.length, `${name} positions`).toBeGreaterThan(0);
  return [Math.min(...ranges.map((range) => range[0])), Math.max(...ranges.map((range) => range[1]))] as const;
};

// Smallest and largest horizontal distance from the Z axis over a node's
// vertices, in millimetres. The spout parts are all coaxial with Z.
const readNodeRadialRange = (document: Awaited<ReturnType<NodeIO['readBinary']>>, name: string) => {
  const node = document.getRoot().listNodes().find((candidate) => candidate.getName() === name);
  expect(node, name).toBeDefined();
  const radii = (node?.getMesh()?.listPrimitives() ?? []).flatMap((primitive) => {
    const position = primitive.getAttribute('POSITION');
    if (position === null) return [];
    return Array.from({ length: position.getCount() }, (_, index) => {
      const [x, y] = position.getElement(index, []);
      return Math.hypot(x!, y!);
    });
  });
  expect(radii.length, `${name} positions`).toBeGreaterThan(0);
  return [Math.min(...radii), Math.max(...radii)] as const;
};

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('industrial-plant/bulk-loading-spout dust skirt material', () => {
  it('uses a rubber control for the flexible skirt and keeps it on the outlet tube', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(asset.stats.triangles).toBe(612);
    expect(asset.stats.triangles).toBeLessThanOrEqual(asset.triangleBudget);
    [0.612, 0.8342, 0.279].forEach((expected, axis) => {
      expect(asset.stats.sizeM[axis]).toBeCloseTo(expected, 3);
    });
    expect(asset.params.filter((param) => param.type === 'color').map((param) => param.name)).toEqual([
      'steel', 'safetyPaint', 'dustSkirt',
    ]);
    expect(Object.keys(asset.presets)).toEqual(['weathered', 'highVisibility']);
    for (const preset of Object.values(asset.presets)) {
      expect(preset).toHaveProperty('dustSkirt');
    }

    const skirtParts = asset.palette.find((zone) => zone.name === 'dustSkirt')?.parts ?? [];
    expect(skirtParts).toEqual(['dust-skirt']);
    const safetyParts = asset.palette.find((zone) => zone.name === 'safetyPaint')?.parts ?? [];
    expect(safetyParts).not.toContain('dust-skirt');
    const steelParts = asset.palette.find((zone) => zone.name === 'steel')?.parts ?? [];
    expect(steelParts).toEqual(expect.arrayContaining(['telescoping-tube', 'dust-skirt-clamp']));

    const document = await new NodeIO().readBinary(glb);
    const matches = (expected: number[]) => (actual: number[]) => expected.every((channel, index) =>
      Math.abs(channel - actual[index]!) < 0.015,
    );
    for (const [part, color] of [
      ['dust-skirt', '#2b3032'],
      ['dust-skirt-clamp', '#76838a'],
      ['telescoping-tube', '#76838a'],
      ['fixed-chute', '#e0aa49'],
    ] as const) {
      const colors = readNodeColors(document, part);
      expect(colors.length, `${part} should be present in the exported GLB`).toBeGreaterThan(0);
      expect(colors.every(matches(parseHex(color))), `${part} material`).toBe(true);
    }

    const skirtZ = readNodeZRange(document, 'dust-skirt');
    const tubeZ = readNodeZRange(document, 'telescoping-tube');
    expect(skirtZ[1], 'skirt top should meet the outlet tube').toBeGreaterThan(tubeZ[0] + 5);
    expect(skirtZ[0], 'skirt should stay above the floor').toBeGreaterThanOrEqual(0);

    // Contact, not just height overlap: the skirt collar grips the tube and
    // the clamp band sits on the collar.
    const tubeR = readNodeRadialRange(document, 'telescoping-tube');
    const skirtR = readNodeRadialRange(document, 'dust-skirt');
    const clampR = readNodeRadialRange(document, 'dust-skirt-clamp');
    expect(Math.abs(skirtR[0] - tubeR[1]), 'skirt inner radius should meet the tube wall').toBeLessThan(0.5);
    expect(clampR[0], 'clamp should bear on the skirt collar').toBeLessThanOrEqual(52.5);
    expect(clampR[0], 'clamp should sit outside the tube').toBeGreaterThan(tubeR[1]);
  }, 120_000);
});
