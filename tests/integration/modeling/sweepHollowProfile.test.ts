// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFile } from 'node:fs/promises';
import { getOC, measureArea } from 'replicad';
import { expect, it } from 'vitest';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

it('sweeps an annular section into a hollow 90-degree elbow', async () => {
  const fixture = new URL('../../../docs/demos/sweep-hollow-profile/elbow.kcad.ts', import.meta.url);
  const model = await buildModel({
    code: await readFile(fixture, 'utf8'),
    fileName: 'hollow-elbow.kcad.ts',
  });

  expect(model.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const shape = model.rootShape as OcctBackend;
  const brep = shape.getReplicadShape();
  expect(shape.solidComponents()).toHaveLength(1);
  expect(isValidShape(getOC(), brep.wrapped)).toBe(true);

  const expectedVolume = Math.PI * (4 ** 2 - 3 ** 2) * (48 + 3 * Math.PI);
  expect(Math.abs(shape.volume() / expectedVolume - 1)).toBeLessThan(0.005);
  const ends = brep.faces.filter((face) => face.geomType === 'PLANE');
  expect(ends).toHaveLength(2);
  for (const end of ends) {
    expect(measureArea(end)).toBeCloseTo(7 * Math.PI, 5);
    expect(end.innerWires()).toHaveLength(1);
  }
});

it('keeps two offset openings relative to a smooth rail away from the origin', async () => {
  const model = await buildModel({
    code: `
      const section = await path().circle(0, 0, 6).subtract([
        path().circle(2, 0, 1.5), path().circle(-2, 0, 1),
      ]);
      return section.sweep([[10, 4, 8], [11, 4, 18], [14, 4, 28], [19, 4, 38], [26, 4, 48]], { spine: 'smooth' });
    `,
    fileName: 'two-bore-sweep.kcad.ts',
  });
  expect(model.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const shape = model.rootShape as OcctBackend;
  const brep = shape.getReplicadShape();
  expect(shape.solidComponents()).toHaveLength(1);
  expect(isValidShape(getOC(), brep.wrapped)).toBe(true);
  const sectionArea = Math.PI * (6 ** 2 - 1.5 ** 2 - 1 ** 2);
  // The points sample x = 10 + ((z - 8) / 10)². With unequal off-centre
  // openings the centroid path differs slightly from the fitted spine.
  const centrelineLength = 20 * (Math.hypot(1, 0.8) + Math.asinh(0.8) / 0.8);
  expect(Math.abs(shape.volume() / (sectionArea * centrelineLength) - 1)).toBeLessThan(0.005);

  const caps = brep.faces.filter((face) => face.geomType === 'PLANE');
  expect(caps).toHaveLength(2);
  for (const cap of caps) {
    expect(measureArea(cap)).toBeCloseTo(sectionArea, 5);
    const holes = cap.innerWires().sort((a, b) => a.length - b.length);
    expect(holes).toHaveLength(2);
    expect(holes[0]!.length).toBeCloseTo(2 * Math.PI, 5);
    expect(holes[1]!.length).toBeCloseTo(3 * Math.PI, 5);
  }
});
