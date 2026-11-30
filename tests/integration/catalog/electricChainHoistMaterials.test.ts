// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/industrial-plant/electric-chain-hoist.kcad.ts';

const parseHex = (hex: string): number[] => [0, 1, 2].map((index) =>
  Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255,
);

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('industrial-plant/electric-chain-hoist materials', () => {
  it('gives linked chain its own nickel color control and keeps a recognizable hook', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(asset.stats.triangles).toBeGreaterThan(0);
    expect(asset.stats.triangles).toBeLessThanOrEqual(asset.triangleBudget);
    expect(asset.triangleBudget).toBe(1800);
    expect(asset.stats.sizeM).toEqual([0.448, 0.441, 0.25]);
    expect(asset.stats.minUpM).toBeCloseTo(0, 6);
    expect(asset.params.find((param) => param.name === 'loadChain'))
      .toMatchObject({ type: 'color', default: '#b7c2c8', label: 'Nickel-plated load chain' });
    expect(asset.presets.weathered).toMatchObject({ loadChain: '#6a7479' });
    expect(asset.presets.highVisibility).toMatchObject({ loadChain: '#e2e9ec' });

    const steelParts = asset.palette.find((zone) => zone.name === 'steel')?.parts ?? [];
    const safetyPaintParts = asset.palette.find((zone) => zone.name === 'safetyPaint')?.parts ?? [];
    const loadChainParts = asset.palette.find((zone) => zone.name === 'loadChain')?.parts ?? [];
    expect(steelParts).not.toContain('chain-link-01');
    expect(safetyPaintParts).toContain('load-hook');
    expect(loadChainParts).toHaveLength(6);
    expect(loadChainParts).toEqual(expect.arrayContaining(
      Array.from({ length: 6 }, (_, index) => `chain-link-${String(index + 1).padStart(2, '0')}`),
    ));

    const document = await new NodeIO().readBinary(glb);
    const chainLinks = document.getRoot().listNodes().filter((node) => node.getName().startsWith('chain-link-'));
    expect(chainLinks).toHaveLength(6);
    const worldBounds = (node: typeof chainLinks[number]) => {
      const matrix = node.getWorldMatrix();
      const position = node.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!;
      const points = Array.from({ length: position.getCount() }, (_, index) => {
        const vertex = position.getElement(index, []);
        return [0, 1, 2].map((axis) =>
          matrix[axis]! * vertex[0]! + matrix[axis + 4]! * vertex[1]!
          + matrix[axis + 8]! * vertex[2]! + matrix[axis + 12]!,
        );
      });
      return [0, 1, 2].map((axis) => ({
        min: Math.min(...points.map((point) => point[axis]!)),
        max: Math.max(...points.map((point) => point[axis]!)),
      }));
    };
    // Exported GLB is metre-scaled and Y-up. Every link must stand vertically,
    // while its width alternates between X and Z so adjacent links are distinct.
    const chainBounds = chainLinks.map(worldBounds);
    for (const link of chainLinks) {
      const bounds = worldBounds(link);
      expect(bounds[1]!.max - bounds[1]!.min, `${link.getName()} should stand upright`)
        .toBeGreaterThan(0.013);
    }
    const horizontalPlanes = chainBounds.map((bounds) => {
      const xWidth = bounds[0]!.max - bounds[0]!.min;
      const zWidth = bounds[2]!.max - bounds[2]!.min;
      expect(Math.max(xWidth, zWidth) / Math.min(xWidth, zWidth))
        .toBeGreaterThan(3);
      return xWidth > zWidth ? 'x' : 'z';
    });
    for (let index = 1; index < horizontalPlanes.length; index += 1) {
      expect(horizontalPlanes[index]).not.toBe(horizontalPlanes[index - 1]);
    }
    const linkCenters = chainBounds.map((bounds) => {
      const vertical = bounds[1]!;
      return (vertical.min + vertical.max) / 2;
    });
    for (let index = 0; index < chainBounds.length; index += 1) {
      const bounds = chainBounds[index]!;
      const chainCenterX = (bounds[0]!.min + bounds[0]!.max) / 2;
      expect(chainCenterX, `chain-link-${index + 1} sits outside the case on the visible near side`)
        .toBeCloseTo(-0.145, 3);
    }
    for (let index = 1; index < linkCenters.length; index += 1) {
      expect(Math.abs(linkCenters[index]! - linkCenters[index - 1]!), 'load links follow an even vertical pitch')
        .toBeCloseTo(0.016, 3);
      const upper = chainBounds[index - 1]![1]!;
      const lower = chainBounds[index]![1]!;
      const overlap = Math.min(upper.max, lower.max) - Math.max(upper.min, lower.min);
      expect(overlap, 'neighboring load links overlap enough to read as a continuous chain')
        .toBeGreaterThan(0.002);
    }
    const loadHook = document.getRoot().listNodes().find((node) => node.getName() === 'load-hook');
    expect(loadHook).toBeDefined();
    const hookBounds = worldBounds(loadHook!);
    expect(hookBounds[0]!.max - hookBounds[0]!.min, 'forged load hook has a visible open-throat silhouette')
      .toBeGreaterThan(0.065);
    const colors = chainLinks.flatMap((link) => link.getMesh()?.listPrimitives().flatMap((primitive) => {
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
    }) ?? []);

    const nickel = parseHex('#b7c2c8');
    const matchesNickel = (color: number[]) => nickel.every((channel, index) =>
      Math.abs(channel - color[index]!) < 0.015,
    );
    expect(colors.length).toBeGreaterThan(0);
    expect(colors.every(matchesNickel)).toBe(true);
  }, 120_000);
});
