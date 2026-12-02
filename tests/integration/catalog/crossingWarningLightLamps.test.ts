// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/railway/crossing-warning-light.kcad.ts';

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('railway/crossing-warning-light lamps', () => {
  it('sets two separate red lamps over an amber lamp, each hooded, on a backboard clamped to the post', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(Object.keys(asset.presets)).toEqual(['weathered', 'freshService']);
    expect(asset.params.map((param) => param.name))
      .toEqual(['scale', 'galvanizedSteel', 'signalRedGlass', 'signalAmberGlass', 'safetyPaint', 'backboardPaint']);
    expect(asset.stats.minUpM).toBeCloseTo(0, 6);

    const document = await new NodeIO().readBinary(glb);
    const meshNodes = document.getRoot().listNodes().filter((node) => node.getMesh() !== null);
    const node = (name: string) => {
      const found = meshNodes.find((candidate) => candidate.getName() === name);
      expect(found, `part ${name}`).toBeDefined();
      return found!;
    };
    // World-space bounds in source millimetres, Z up (GLB is metres, Y up, -Z = +y).
    const bounds = (name: string) => {
      const n = node(name);
      const m = n.getWorldMatrix();
      const vs = n.getMesh()!.listPrimitives().flatMap((primitive) => {
        const position = primitive.getAttribute('POSITION')!;
        return Array.from({ length: position.getCount() }, (_, index) => {
          const [x, y, z] = position.getElement(index, []) as [number, number, number];
          const world = [0, 1, 2].map((axis) => m[axis]! * x + m[4 + axis]! * y + m[8 + axis]! * z + m[12 + axis]!);
          return { x: world[0]! * 1000, y: -world[2]! * 1000, z: world[1]! * 1000 };
        });
      });
      const range = (k: 'x' | 'y' | 'z') => [Math.min(...vs.map((v) => v[k])), Math.max(...vs.map((v) => v[k]))] as const;
      return { x: range('x'), y: range('y'), z: range('z') };
    };
    // Low-poly parts carry their colour in the COLOR_0 vertex attribute.
    const colour = (name: string) => {
      const colours = node(name).getMesh()!.listPrimitives()[0]!.getAttribute('COLOR_0')!;
      return (colours.getElement(0, []) as number[]).slice(0, 3).map((c) => c.toFixed(3)).join(',');
    };
    const centre = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

    const left = bounds('lamp-left');
    const right = bounds('lamp-right');
    const board = bounds('backplate');

    // The red pair sit apart on one horizontal line, symmetric about the post.
    expect(right.x[0] - left.x[1], 'gap between the red lenses').toBeGreaterThan(50);
    expect(centre(left.z)).toBeCloseTo(centre(right.z), 3);
    expect(centre(left.x)).toBeCloseTo(-centre(right.x), 3);
    // Both flashing lamps are red; the steady lamp is amber.
    expect(colour('lamp-left')).toBe(colour('lamp-right'));
    const amber = bounds('lamp-amber');
    expect(colour('lamp-amber')).not.toBe(colour('lamp-left'));
    // The amber lamp is centred below the red pair and does not touch them.
    expect(centre(amber.x)).toBeCloseTo(0, 3);
    expect(amber.z[1], 'amber lens below the red lenses').toBeLessThan(left.z[0]);

    for (const [lamp, hoodName] of [['lamp-left', 'hood-left'], ['lamp-right', 'hood-right'], ['lamp-amber', 'hood-amber']] as const) {
      const lens = bounds(lamp);
      const hood = bounds(hoodName);
      // Every lens lies inside the backboard outline and stands on its front face.
      expect(lens.x[0], `${lamp} inside the backboard`).toBeGreaterThan(board.x[0]);
      expect(lens.x[1], `${lamp} inside the backboard`).toBeLessThan(board.x[1]);
      expect(lens.z[0], `${lamp} inside the backboard`).toBeGreaterThan(board.z[0]);
      expect(lens.z[1], `${lamp} inside the backboard`).toBeLessThan(board.z[1]);
      expect(lens.y[1], `${lamp} on the backboard front`).toBeCloseTo(board.y[0], 3);
      // Its own hood shades the upper half and projects forward of the lens.
      expect(hood.z[0], `${hoodName} over the lens centre`).toBeCloseTo(centre(lens.z), 3);
      expect(hood.z[1], `${hoodName} clears the lens top`).toBeGreaterThan(lens.z[1]);
      expect(hood.x[1] - hood.x[0], `${hoodName} spans one lens only`).toBeLessThan(2.5 * (lens.x[1] - lens.x[0]));
      expect(hood.y[1]).toBeCloseTo(board.y[0], 3);
      expect(hood.y[0], `${hoodName} projects forward`).toBeLessThan(lens.y[0] - 30);
    }
    // The hoods stay apart.
    expect(bounds('hood-right').x[0]).toBeGreaterThan(bounds('hood-left').x[1]);

    // Load path: base -> post -> clamp brackets -> border plate -> backboard, every joint touching.
    const base = bounds('base');
    const post = bounds('post');
    const border = bounds('border');
    expect(post.z[0]).toBeCloseTo(base.z[1], 3);
    expect(post.y[0], 'post behind the border plate').toBeGreaterThan(border.y[1]);
    for (const clamp of ['mount', 'mount-lower']) {
      const mount = bounds(clamp);
      expect(mount.y[0], `${clamp} pad bears on the border plate`).toBeCloseTo(border.y[1], 3);
      expect(mount.x[1] - mount.x[0], `${clamp} wraps the post`).toBeGreaterThan(post.x[1] - post.x[0]);
    }
    expect(board.y[1]).toBeCloseTo(border.y[0], 3);
    expect(border.x[1] - border.x[0], 'border frames the backboard').toBeGreaterThan(board.x[1] - board.x[0]);
  }, 120_000);
});
