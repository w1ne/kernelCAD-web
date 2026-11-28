// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/railway/platform-canopy.kcad.ts';

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('railway/platform-canopy structure', () => {
  it('carries a ridge beam along the platform on the posts, a roof pitched both ways, two gutters and a sheltered bench', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(Object.keys(asset.presets)).toEqual(['weathered', 'freshService']);
    expect(asset.params.map((param) => param.name)).toEqual(['scale', 'galvanizedSteel', 'paintedSteel', 'timber']);
    expect(asset.stats.minUpM).toBeCloseTo(0, 6);

    const document = await new NodeIO().readBinary(glb);
    const meshNodes = document.getRoot().listNodes().filter((node) => node.getMesh() !== null);
    const names = meshNodes.map((node) => node.getName());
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
    type V = { x: number; y: number; z: number };
    const bounds = (vs: V[]) => ({
      x: [Math.min(...vs.map((v) => v.x)), Math.max(...vs.map((v) => v.x))] as const,
      y: [Math.min(...vs.map((v) => v.y)), Math.max(...vs.map((v) => v.y))] as const,
      z: [Math.min(...vs.map((v) => v.z)), Math.max(...vs.map((v) => v.z))] as const,
    });

    // Ridge beam runs along the platform (X), on the ridge line, and the posts stop at its underside.
    const ridge = bounds(vertices('ridge'));
    expect(ridge.x[1] - ridge.x[0], 'ridge length along X').toBeGreaterThanOrEqual(1300);
    expect(ridge.y[1] - ridge.y[0], 'ridge width across Y').toBeLessThan(80);
    expect((ridge.y[0] + ridge.y[1]) / 2).toBeCloseTo(0, 3);
    for (const side of ['left', 'right']) {
      const post = bounds(vertices(`post-${side}`));
      expect(post.z[1], `post-${side} top at the ridge beam underside`).toBeCloseTo(ridge.z[0], 3);
      expect(post.x[0] >= ridge.x[0] && post.x[1] <= ridge.x[1], `post-${side} under the beam`).toBe(true);
      expect(post.z[0], `post-${side} on its base plate`).toBeCloseTo(bounds(vertices(`base-plate-${side}`)).z[1], 3);
    }

    // Two roof sheets fall from the ridge line to opposite eaves; neither is pierced by a post.
    const eaves: number[] = [];
    for (const [name, sign] of [['roof-front', -1], ['roof-back', 1]] as const) {
      const sheet = vertices(name);
      const b = bounds(sheet);
      expect(b.x[1] - b.x[0], `${name} length`).toBeGreaterThan(1300);
      const outer = sign < 0 ? b.y[0] : b.y[1];
      expect(Math.abs(outer), `${name} eave distance`).toBeGreaterThan(300);
      expect(sign < 0 ? b.y[1] : b.y[0], `${name} ridge edge`).toBeCloseTo(0, 3);
      const zAt = (y: number) => Math.min(...sheet.filter((v) => Math.abs(v.y - y) < 0.01).map((v) => v.z));
      expect(zAt(0) - zAt(outer), `${name} falls toward its eave`).toBeGreaterThan(40);
      expect(zAt(0), `${name} rests on the beam`).toBeGreaterThanOrEqual(ridge.z[1] - 0.01);
      eaves.push(zAt(outer));
      for (const side of ['left', 'right']) {
        const post = bounds(vertices(`post-${side}`));
        const postFace = Math.max(Math.abs(post.y[0]), Math.abs(post.y[1]));
        const roofOverPost = zAt(0) + ((zAt(outer) - zAt(0)) * postFace) / Math.abs(outer);
        expect(post.z[1], `post-${side} below ${name}`).toBeLessThan(roofOverPost);
      }
      // A gutter under this eave: open channel that the roof edge overhangs.
      const gutter = bounds(vertices(name === 'roof-front' ? 'gutter-front' : 'gutter-back'));
      expect(gutter.y[0] < outer && gutter.y[1] > outer, `${name} gutter under the eave`).toBe(true);
      expect(gutter.z[1], `${name} gutter below the eave`).toBeLessThan(zAt(outer));
      expect(gutter.x[1] - gutter.x[0]).toBeGreaterThan(1300);
    }
    expect(eaves[0]).toBeCloseTo(eaves[1]!, 3);

    // Rafters and knee braces on both sides of both posts.
    for (const side of ['left', 'right']) {
      for (const face of ['front', 'back']) {
        const sign = face === 'front' ? -1 : 1;
        const rafter = bounds(vertices(`rafter-${side}-${face}`));
        expect(Math.abs(sign < 0 ? rafter.y[0] : rafter.y[1]), `rafter-${side}-${face} reach`).toBeGreaterThan(300);
        const gutter = bounds(vertices(`gutter-${face}`));
        expect(Math.abs(sign < 0 ? rafter.y[0] : rafter.y[1]), `rafter-${side}-${face} clear of the gutter`)
          .toBeLessThan(Math.abs(sign < 0 ? gutter.y[1] : gutter.y[0]));
        const brace = bounds(vertices(`brace-${side}-${face}`));
        expect(Math.abs(sign < 0 ? brace.y[1] : brace.y[0]), `brace-${side}-${face} at the post face`).toBeCloseTo(25, 3);
        expect(brace.z[1], `brace-${side}-${face} reaches the rafter`).toBeGreaterThan(rafter.z[0]);
      }
    }

    // Bench: on the ground, between the posts, inside the roof plan and below the eaves.
    const benchParts = names.filter((name): name is string => !!name && name.startsWith('bench-'));
    expect(benchParts.length).toBeGreaterThanOrEqual(7);
    const bench = bounds(benchParts.flatMap((name) => vertices(name)));
    expect(bench.z[0]).toBeCloseTo(0, 3);
    expect(bench.z[1]).toBeLessThan(Math.min(...eaves) - 150);
    const postInner = bounds(vertices('post-right')).x[0];
    expect(bench.x[0] > -postInner && bench.x[1] < postInner, 'bench between the posts').toBe(true);
    expect(bench.y[0] > -300 && bench.y[1] < 300, 'bench under the roof').toBe(true);
  }, 120_000);
});
