// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/industrial-plant/horizontal-pressure-vessel.kcad.ts';
const pressureBoundaryParts = ['left-head', 'right-head', 'top-port-0', 'top-port-1'];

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

describe('industrial-plant/horizontal-pressure-vessel materials', () => {
  it('uses steel for the heads and carbon-steel nozzle necks', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(asset.stats.triangles).toBeGreaterThan(468);
    expect(asset.stats.triangles).toBeLessThanOrEqual(asset.triangleBudget);
    expect(asset.params.filter((param) => param.type === 'color').map((param) => param.name)).toEqual([
      'steel', 'safetyPaint', 'gaugeCase', 'gaugeGlass',
    ]);
    expect(Object.keys(asset.presets)).toEqual(['weathered', 'highVisibility']);

    const steelParts = asset.palette.find((zone) => zone.name === 'steel')?.parts ?? [];
    const safetyPaintParts = asset.palette.find((zone) => zone.name === 'safetyPaint')?.parts ?? [];
    const caseParts = asset.palette.find((zone) => zone.name === 'gaugeCase')?.parts ?? [];
    const glassParts = asset.palette.find((zone) => zone.name === 'gaugeGlass')?.parts ?? [];
    for (const part of pressureBoundaryParts) {
      expect(steelParts, part).toContain(part);
      expect(safetyPaintParts, part).not.toContain(part);
    }
    expect(steelParts).toContain('gauge-stem');
    expect(caseParts).toEqual(expect.arrayContaining(['pressure-gauge-case', 'pressure-gauge-hub']));
    expect(glassParts).toEqual(['pressure-gauge-glass-rim']);

    const document = await new NodeIO().readBinary(glb);
    const nodes = document.getRoot().listNodes();
    const steel = parseHex('#607986');
    const matchesSteel = (color: number[]) => steel.every((channel, index) =>
      Math.abs(channel - color[index]!) < 0.015,
    );
    for (const part of pressureBoundaryParts) {
      const colors = readNodeColors(document, part);
      expect(colors.length, part).toBeGreaterThan(0);
      expect(colors.every(matchesSteel), part).toBe(true);
    }

    const gaugeCase = parseHex('#68747a');
    const gaugeGlass = parseHex('#91c6c8');
    const dial = parseHex('#f2f1ea');
    const needle = parseHex('#bd4738');
    const matches = (expected: number[]) => (color: number[]) => expected.every((channel, index) =>
      Math.abs(channel - color[index]!) < 0.015,
    );
    for (const [part, expected] of [
      ['gauge-stem', steel],
      ['pressure-gauge-case', gaugeCase],
      ['pressure-gauge-hub', gaugeCase],
      ['pressure-gauge-dial', dial],
      ['pressure-gauge-glass-rim', gaugeGlass],
      ['pressure-gauge-needle', needle],
    ] as const) {
      const colors = readNodeColors(document, part);
      expect(colors.length, part).toBeGreaterThan(0);
      expect(colors.every(matches(expected)), `${part} material`).toBe(true);
    }

    const worldPoints = (part: string) => {
      const node = nodes.find((candidate) => candidate.getName() === part);
      expect(node, part).toBeDefined();
      const world = node!.getWorldMatrix();
      return node!.getMesh()!.listPrimitives().flatMap((primitive) => {
        const position = primitive.getAttribute('POSITION');
        if (position === null) return [];
        return Array.from({ length: position.getCount() }, (_, index) => {
          const point = position.getElement(index, []);
          return [
            world[0]! * point[0]! + world[4]! * point[1]! + world[8]! * point[2]! + world[12]!,
            world[1]! * point[0]! + world[5]! * point[1]! + world[9]! * point[2]! + world[13]!,
            world[2]! * point[0]! + world[6]! * point[1]! + world[10]! * point[2]! + world[14]!,
          ];
        });
      });
    };
    const gaugeCaseOutward = worldPoints('pressure-gauge-case').map((point) => point[2]!);
    expect(Math.min(...gaugeCaseOutward)).toBeCloseTo(0.22, 2);
    expect(Math.max(...gaugeCaseOutward)).toBeGreaterThan(0.24);

    const gaugeStemOutward = worldPoints('gauge-stem').map((point) => point[2]!);
    expect(Math.min(...gaugeStemOutward)).toBeLessThan(0.22);
    expect(Math.max(...gaugeStemOutward)).toBeGreaterThan(0.22);
  }, 120_000);
});
