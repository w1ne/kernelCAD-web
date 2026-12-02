// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const repoRoot = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/railway/rail-sleeper.kcad.ts';

beforeAll(async () => {
  await initOcct();
}, 120_000);

describe('railway/rail-sleeper proportions', () => {
  it('is a long narrow beam with two standard-gauge rail seats, each with pad, shoulders, insulators and clips', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(repoRoot, source);

    expect(Object.keys(asset.presets)).toEqual(['weathered', 'freshService']);
    expect(asset.params.map((param) => param.name)).toEqual(['scale', 'concrete', 'shoulderIron', 'clipSteel', 'railPad']);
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
    const span = (r: readonly [number, number]) => r[1] - r[0];
    const centre = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

    // A sleeper is a long narrow beam: about 2.6 m by 0.3 m, about 0.2 m deep.
    const beam = bounds('beam');
    expect(span(beam.x), 'sleeper length').toBeGreaterThan(2400);
    expect(span(beam.x) / span(beam.y), 'length to width').toBeGreaterThan(7);
    expect(span(beam.z), 'depth at the rail seat').toBeGreaterThan(180);
    expect(span(beam.z)).toBeLessThan(span(beam.y));

    // Rail seats across the beam on standard gauge (1,435 mm plus a rail head).
    const left = bounds('pad-left');
    const right = bounds('pad-right');
    expect(centre(right.x) - centre(left.x), 'rail seat centres').toBeGreaterThan(1450);
    expect(centre(right.x) - centre(left.x), 'rail seat centres').toBeLessThan(1550);
    expect(centre(left.x)).toBeCloseTo(-centre(right.x), 3);

    for (const [side, pad] of [['left', left], ['right', right]] as const) {
      // The pad lies on the beam top, within its width.
      expect(pad.z[0], `pad-${side} on the beam`).toBeCloseTo(beam.z[1], 3);
      expect(span(pad.y)).toBeLessThan(span(beam.y));
      const shoulders = ['a', 'b'].map((end) => bounds(`shoulder-${side}-${end}`));
      const [outer, inner] = shoulders as [ReturnType<typeof bounds>, ReturnType<typeof bounds>];
      // One shoulder either side of the rail foot, both cast in at the seat level.
      expect(outer.x[1], `shoulder-${side}-a clears the pad`).toBeLessThan(pad.x[0]);
      expect(inner.x[0], `shoulder-${side}-b clears the pad`).toBeGreaterThan(pad.x[1]);
      for (const [end, shoulder] of [['a', outer], ['b', inner]] as const) {
        expect(shoulder.z[0], `shoulder-${side}-${end} seated`).toBeCloseTo(beam.z[1], 3);
        // The insulator rests on the pad between the shoulder and the rail-foot line.
        const insulator = bounds(`insulator-${side}-${end}`);
        expect(insulator.z[0], `insulator-${side}-${end} on the pad`).toBeCloseTo(pad.z[1], 3);
        expect(Math.abs(centre(insulator.x) - centre(pad.x))).toBeLessThan(Math.abs(centre(shoulder.x) - centre(pad.x)));
        // The clip's leg sits in its own shoulder eye; its loop reaches past the shoulder face
        // toward the rail foot and stands in front of the shoulder.
        const clip = bounds(`clip-${side}-${end}`);
        expect(clip.x[0], `clip-${side}-${end} spans its shoulder eye`).toBeLessThan(centre(shoulder.x));
        expect(clip.x[1], `clip-${side}-${end} spans its shoulder eye`).toBeGreaterThan(centre(shoulder.x));
        const towardRail = Math.abs(centre(insulator.x) - centre(pad.x)) + 7;
        expect(Math.min(...clip.x.map((x) => Math.abs(x - centre(pad.x)))), `clip-${side}-${end} toe at the insulator`).toBeLessThan(towardRail);
        expect(clip.y[0], `clip-${side}-${end} loop in front`).toBeLessThan(shoulder.y[0]);
        expect(clip.y[1], `clip-${side}-${end} leg in the eye`).toBeGreaterThan(shoulder.y[0]);
        expect(clip.z[0], `clip-${side}-${end} clear of the concrete`).toBeGreaterThan(beam.z[1]);
      }
    }
  }, 120_000);
});
