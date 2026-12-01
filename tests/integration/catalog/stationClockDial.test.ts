// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/railway/station-clock.kcad.ts';

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('railway/station-clock dial', () => {
  it('shows the time on two recessed dials with pivoted hands, and seats the case on the post and cap', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(Object.keys(asset.presets)).toEqual(['weathered', 'freshService']);
    expect(asset.params.map((param) => param.name)).toEqual(['scale', 'hour', 'minute', 'paintedSteel', 'enamel', 'brass']);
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

    const face = bounds(vertices('face'));
    const cx = (face.x[0] + face.x[1]) / 2;
    const cz = (face.z[0] + face.z[1]) / 2;
    // Clockwise angle from 12 o'clock as seen by a viewer of the given dial (front dial faces -Y).
    const dialAngle = (v: V, side: '' | '-back') => {
      const right = side === '' ? v.x - cx : cx - v.x;
      return (((Math.atan2(right, v.z - cz) * 180) / Math.PI) + 360) % 360;
    };
    const reach = (v: V) => Math.hypot(v.x - cx, v.z - cz);

    for (const side of ['', '-back'] as const) {
      const sign = side === '' ? -1 : 1;
      const dial = bounds(vertices(`face${side}`));
      const rim = bounds(vertices(`rim${side}`));
      const outer = (b: ReturnType<typeof bounds>) => (sign < 0 ? b.y[0] : b.y[1]);
      const inner = (b: ReturnType<typeof bounds>) => (sign < 0 ? b.y[1] : b.y[0]);
      // The bezel stands in front of the dial and frames it.
      expect(Math.abs(outer(rim)) - Math.abs(outer(dial)), `rim${side} proud of the dial`).toBeGreaterThan(8);

      // Default time is 10:10: hour hand at 305 degrees, minute hand at 60 degrees.
      for (const [hand, expected] of [['hour-hand', 305], ['minute-hand', 60]] as const) {
        const vs = vertices(`${hand}${side}`);
        const tip = vs.reduce((a, b) => (reach(b) > reach(a) ? b : a));
        const tail = Math.max(...vs.filter((v) => Math.abs(((dialAngle(v, side) - expected + 540) % 360) - 180) > 90).map(reach));
        expect(dialAngle(tip, side), `${hand}${side} points at the time`).toBeCloseTo(expected, 0);
        expect(tail, `${hand}${side} is pivoted near its tail, not centred`).toBeLessThan(reach(tip) * 0.4);
        const b = bounds(vs);
        expect(Math.abs(inner(b)), `${hand}${side} in front of the dial`).toBeGreaterThanOrEqual(Math.abs(outer(dial)) - 0.01);
        expect(Math.abs(outer(b)), `${hand}${side} behind the bezel front`).toBeLessThan(Math.abs(outer(rim)));
      }
      expect(reach(vertices(`minute-hand${side}`).reduce((a, b) => (reach(b) > reach(a) ? b : a))))
        .toBeGreaterThan(reach(vertices(`hour-hand${side}`).reduce((a, b) => (reach(b) > reach(a) ? b : a))) + 30);
      // The hour hand lies on the dial and the minute hand on the hour hand.
      expect(Math.abs(inner(bounds(vertices(`hour-hand${side}`))))).toBeCloseTo(Math.abs(outer(dial)), 3);
      expect(Math.abs(inner(bounds(vertices(`minute-hand${side}`))))).toBeCloseTo(Math.abs(outer(bounds(vertices(`hour-hand${side}`)))), 3);

      const marks = names.filter((name): name is string => !!name && name.startsWith('dial-mark-') && name.endsWith('-back') === (side === '-back'));
      expect(marks.length, `hour marks on face${side}`).toBe(12);
    }

    // Load path: base -> post -> saddle -> case -> top cap -> finial, every joint touching.
    const base = bounds(vertices('base'));
    const post = bounds(vertices('post'));
    const saddle = bounds(vertices('saddle'));
    const drum = bounds(vertices('case'));
    const cap = bounds(vertices('top-cap'));
    const finial = bounds(vertices('finial'));
    expect(post.z[0]).toBeCloseTo(base.z[1], 3);
    expect(saddle.z[0]).toBeCloseTo(post.z[1], 3);
    expect(saddle.z[1], 'saddle wraps the case underside').toBeGreaterThan(drum.z[0] + 5);
    expect(cap.z[0], 'top cap wraps the case top').toBeLessThan(drum.z[1] - 2);
    expect(cap.y[1] - cap.y[0], 'top cap within the case depth').toBeLessThanOrEqual(drum.y[1] - drum.y[0]);
    expect(finial.z[0]).toBeCloseTo(cap.z[1], 3);
  }, 120_000);
});
