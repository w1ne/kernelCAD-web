// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/railway/curved-track.kcad.ts';

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('railway/curved-track sleepers and rails', () => {
  it('lays radial sleepers across two concentric rails at a 180 mm gauge, on the ballast', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(Object.keys(asset.presets)).toEqual(['weathered', 'freshService']);
    expect(asset.params.map((param) => param.name)).toEqual(['scale', 'ballast', 'railSteel', 'concrete']);
    expect(asset.stats.minUpM).toBeCloseTo(0, 6);

    const document = await new NodeIO().readBinary(glb);
    const meshNodes = document.getRoot().listNodes().filter((node) => node.getMesh() !== null);
    // World-space vertices in source millimetres, Z up (GLB is metres, Y up, -Z = +y).
    const vertices = (name: string) => {
      const node = meshNodes.find((candidate) => candidate.getName() === name);
      expect(node, `part ${name}`).toBeDefined();
      const m = node!.getWorldMatrix();
      return node!.getMesh()!.listPrimitives().flatMap((primitive) => {
        const position = primitive.getAttribute('POSITION')!;
        return Array.from({ length: position.getCount() }, (_, index) => {
          const [x, y, z] = position.getElement(index, []) as [number, number, number];
          const world = [0, 1, 2].map((axis) => m[axis]! * x + m[4 + axis]! * y + m[8 + axis]! * z + m[12 + axis]!);
          return { x: world[0]! * 1000, y: -world[2]! * 1000, z: world[1]! * 1000 };
        });
      });
    };
    const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
    const radius = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);

    // Rails: flat-bottom rings on centre-line radii 535 and 715 (180 mm gauge), foot 30 mm wide.
    expect(range(vertices('inner-rail').map(radius))).toEqual([expect.closeTo(535 - 15, 0), expect.closeTo(535 + 15, 0)]);
    expect(range(vertices('outer-rail').map(radius))).toEqual([expect.closeTo(715 - 15, 0), expect.closeTo(715 + 15, 0)]);
    const head = vertices('outer-rail').filter((v) => v.z > 84 + 0.01);
    expect(range(head.map(radius))).toEqual([expect.closeTo(715 - 11, 0), expect.closeTo(715 + 11, 0)]);
    const railFoot = Math.min(...vertices('inner-rail').map((v) => v.z));

    // Sleepers: each one lies across both rails. Its long side runs along the radius
    // (455 to 795 mm, 80 mm or more past each rail foot) and it is narrow along the rails.
    const sleeperNames = meshNodes.map((node) => node.getName()).filter((name) => /^sleeper-\d+$/.test(name));
    expect(sleeperNames.length).toBe(36);
    const shoulder = range(vertices('ballast-shoulder').map(radius));
    const shoulderTop = Math.max(...vertices('ballast-shoulder').map((v) => v.z));
    const centreAngles: number[] = [];
    for (const name of sleeperNames) {
      const sleeper = vertices(name);
      const radial = range(sleeper.map(radius));
      expect(radial[0], `${name} inner end`).toBeLessThan(535 - 15 - 60);
      expect(radial[1], `${name} outer end`).toBeGreaterThan(715 + 15 + 60);
      expect(radial[0] >= shoulder[0] && radial[1] <= shoulder[1], `${name} on the ballast shoulder`).toBe(true);
      // Width along the rails, measured as the tangential spread about the sleeper's own direction.
      const cx = sleeper.reduce((s, v) => s + v.x, 0) / sleeper.length;
      const cy = sleeper.reduce((s, v) => s + v.y, 0) / sleeper.length;
      const ux = cx / Math.hypot(cx, cy), uy = cy / Math.hypot(cx, cy);
      const across = range(sleeper.map((v) => -v.x * uy + v.y * ux));
      expect(across[1] - across[0], `${name} width along the rails`).toBeCloseTo(44, 0);
      centreAngles.push(Math.atan2(cy, cx));
      const z = range(sleeper.map((v) => v.z));
      expect(z[0], `${name} on the shoulder`).toBeCloseTo(shoulderTop, 3);
      expect(z[1], `${name} under the rail foot`).toBeCloseTo(railFoot, 3);
    }
    // Evenly spaced round the whole loop, 10 degrees apart.
    const sorted = centreAngles.map((a) => (a + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
    sorted.forEach((a, i) => expect(a).toBeCloseTo((i * Math.PI) / 18, 3));
  }, 120_000);
});
