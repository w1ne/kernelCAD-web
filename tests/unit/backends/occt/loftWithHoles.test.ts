// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Lofting a profile that carries holes (a tapered tube, duct or bushing) used
// to fail inside the kernel: replicad lifts a multi-loop drawing to several
// sketches, so the single-wire loft saw `first.loftWith is not a function`.
// The wall now lofts from the outer loops and each matching hole loops into a
// through-cutter. The second test pins the hole pairing: the 2D boolean reader
// can return the same two holes in the opposite order, and a raw loop-order
// pairing would loft each hole to the wrong one.
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct } from '../../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../../src/modeling/buildModel';

beforeAll(async () => {
  await initOcct();
}, 60_000);

function circleTubeScript(): string {
  return `
const lower = await path().circle(0, 0, 12).subtract(path().circle(0, 0, 8));
const upper = await path().circle(0, 0, 8).subtract(path().circle(0, 0, 4));
return lower.loft(upper, { spacing: 20 });
`;
}

function twoHoleScript(): string {
  return `
const square = (half: number) => path().moveTo(-half, -half).lineTo(half, -half).lineTo(half, half).lineTo(-half, half).close();
const hole = (x: number, radius: number) => path().circle(x, 0, radius);
const lower = await square(20).subtract([hole(-8, 3), hole(8, 3)]);
const upper = await square(16).subtract([hole(-6, 2), hole(6, 2)]);
return lower.loft(upper, { spacing: 10 });
`;
}

describe('loft sections with holes', () => {
  it('lofts a tapered circular tube as one valid solid', async () => {
    const model = await buildModel({ fileName: 'tube.kcad.ts', code: circleTubeScript() });
    expect(model.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const shape = model.rootShape;
    expect(shape).toBeDefined();

    // Conical frustum volumes: outer R12→R8 and bore R8→R4 over h = 20 mm.
    const expected = 1280 * Math.PI; // 4021.2385965949355 mm³
    expect(shape!.volume()).toBeCloseTo(expected, 3);

    const box = shape!.boundingBox();
    expect(box.min[2]).toBeCloseTo(0, 6);
    expect(box.max[2]).toBeCloseTo(20, 6);
    expect(box.max[0] - box.min[0]).toBeCloseTo(24, 6);
    expect(box.max[1] - box.min[1]).toBeCloseTo(24, 6);

    const raw = (shape!.getReplicadShape() as unknown as { wrapped: unknown }).wrapped;
    expect(isValidShape(getOC(), raw)).toBe(true);
  }, 120_000);

  it('pairs reordered holes by position, not raw loop order', async () => {
    const model = await buildModel({ fileName: 'two-holes.kcad.ts', code: twoHoleScript() });
    expect(model.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const shape = model.rootShape!;

    // Outer square frustum 40×40 → 32×32 over h = 10 mm, minus two
    // r3 → r2 holes. The 2D reader returns the upper holes right-then-left.
    const outer = (10 / 3) * (1600 + 1024 + Math.sqrt(1600 * 1024));
    const oneHole = (10 * Math.PI / 3) * (9 + 6 + 4);
    expect(shape.volume()).toBeCloseTo(outer - 2 * oneHole, 6);

    const raw = (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped;
    expect(isValidShape(getOC(), raw)).toBe(true);
  }, 120_000);

  it('refuses sections whose hole counts differ', async () => {
    const code = `
const square = (half: number) => path().moveTo(-half, -half).lineTo(half, -half).lineTo(half, half).lineTo(-half, half).close();
const lower = await square(10).subtract(path().circle(0, 0, 5));
const upper = square(8);
return lower.loft(upper, { spacing: 10 });
`;
    const model = await buildModel({ fileName: 'mismatch.kcad.ts', code });
    const errors = model.diagnostics.filter((d) => d.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('feature.invalid-args');
    expect(errors[0].message).toMatch(/closed-loop counts 2, 1/);
    expect(errors[0].message).toMatch(/the same number of closed loops/);
    expect(model.rootShape).toBeUndefined();
  }, 120_000);

  it('refuses a holed loft that terminates at a point', async () => {
    const code = `
const lower = await path().circle(0, 0, 12).subtract(path().circle(0, 0, 8));
const upper = await path().circle(0, 0, 8).subtract(path().circle(0, 0, 4));
return lower.loft(upper, { spacing: 20, startPoint: [0, 0, -5] });
`;
    const model = await buildModel({ fileName: 'pointed.kcad.ts', code });
    const errors = model.diagnostics.filter((d) => d.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('feature.invalid-args');
    expect(errors[0].message).toMatch(/holed sections to end on a section plane/);
  }, 120_000);

  it('refuses holes in a rail-guided loft instead of dropping them', async () => {
    const code = `
const lower = await path().circle(0, 0, 18).subtract(path().circle(0, 0, 14));
const upper = await path().circle(0, 0, 10).subtract(path().circle(0, 0, 6));
const rail = nurbsCurve([[18, 0, 0], [10, 0, 40]], { degree: 1 });
return lower.loft(upper, { spacing: 40, rails: [rail] });
`;
    const model = await buildModel({ fileName: 'rail-holes.kcad.ts', code });
    const errors = model.diagnostics.filter((d) => d.severity === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('feature.invalid-args');
    expect(errors[0].message).toMatch(/requires one closed loop per section when rails guide the loft/);
  }, 120_000);
});
