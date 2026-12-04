// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// shell(t, { face, direction: 'outward' }) keeps the body as the cavity and
// grows the wall outside it. Before this option, shell() refused any
// direction key and a negative thickness, so a skin or sleeve that must fit an
// existing envelope needed a hand-built offset and boolean.
//
// Expected volumes are analytic. The outward wall extends every face by t
// (intersection join), so a W x D x H block opened at the top becomes a
// (W + 2t) x (D + 2t) x (H + t) block less the original W x D x H pocket.
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel, type BuiltModel } from '../../../src/modeling/buildModel';

async function modelOf(code: string): Promise<BuiltModel> {
  return buildModel({ code, fileName: 'shell-outward.kcad.ts' });
}

function solidOf(model: BuiltModel): OcctBackend {
  const errors = model.diagnostics.filter((d) => d.severity === 'error');
  expect(errors).toEqual([]);
  const shape = model.rootShape as OcctBackend | undefined;
  expect(shape).toBeDefined();
  expect(shape!.solidComponents()).toHaveLength(1);
  expect(isValidShape(getOC(), (shape!.getReplicadShape() as unknown as { wrapped: unknown }).wrapped)).toBe(true);
  return shape!;
}

function bounds(shape: OcctBackend): number[] {
  const b = shape.boundingBox();
  return [...b.min, ...b.max];
}

describe('shell direction outward', () => {
  beforeAll(async () => {
    await initOcct();
  }, 120_000);

  it('keeps a block as the pocket and grows a sharp-edged wall outside it', async () => {
    const shape = solidOf(await modelOf(
      "export default box(20, 20, 20).shell(1, { face: 'top', direction: 'outward' });",
    ));
    expect(shape.volume()).toBeCloseTo(22 * 22 * 21 - 8000, 6);
    bounds(shape).forEach((v, i) => expect(v).toBeCloseTo([-1, -1, -1, 21, 21, 20][i]!, 6));
  });

  it('leaves the original body as an exact cavity', async () => {
    // Dropping the body back into the pocket fills it exactly: the union is
    // the full outer block, so the wall neither overlaps nor gaps the body.
    const filled = solidOf(await modelOf(
      "export default box(20, 20, 20).shell(1, { face: 'top', direction: 'outward' }).union(box(20, 20, 20));",
    ));
    expect(filled.volume()).toBeCloseTo(22 * 22 * 21, 6);
  });

  it('offsets a cylinder radially and below its base', async () => {
    const shape = solidOf(await modelOf(
      "export default cylinder(20, 10).shell(1, { face: 'top', direction: 'outward' });",
    ));
    expect(shape.volume()).toBeCloseTo(Math.PI * (11 * 11 * 21 - 10 * 10 * 20), 6);
  });

  it('grows the corner fillets of a rounded block by the wall', async () => {
    const shape = solidOf(await modelOf(
      "export default box(40, 30, 20).fillet(3, { parallel: 'z' }).shell(1, { face: 'top', direction: 'outward' });",
    ));
    const inner = (40 * 30 - (4 - Math.PI) * 9) * 20;
    const outer = (42 * 32 - (4 - Math.PI) * 16) * 21;
    expect(shape.volume()).toBeCloseTo(outer - inner, 6);
  });

  it('keeps the default inward shell unchanged', async () => {
    const inward = solidOf(await modelOf("export default box(20, 20, 20).shell(1, { face: 'top' });"));
    const explicit = solidOf(await modelOf(
      "export default box(20, 20, 20).shell(1, { face: 'top', direction: 'inward' });",
    ));
    expect(inward.volume()).toBeCloseTo(8000 - 18 * 18 * 19, 6);
    expect(explicit.volume()).toBeCloseTo(inward.volume(), 9);
  });

  it('wraps a body filleted on every edge when every thick-solid join fails', async () => {
    // Every MakeThickSolid join mode returns an invalid solid here, so the
    // wall is the +1 offset less the body and the prism over the top face.
    // The body is a 34 x 24 x 14 core swept by a 3 mm ball; its offset is the
    // same core swept by a 4 mm ball. The opening removes 34 x 24 x 1.
    const model = await modelOf(
      "export default box(40, 30, 20).fillet(3).shell(1, { face: 'top', direction: 'outward' });",
    );
    const shape = solidOf(model);
    const rounded = (r: number): number =>
      34 * 24 * 14 + 2 * r * (34 * 24 + 24 * 14 + 14 * 34) + Math.PI * r * r * (34 + 24 + 14) + (4 / 3) * Math.PI * r ** 3;
    expect(shape.volume()).toBeCloseTo(rounded(4) - rounded(3) - 34 * 24, 3);
    bounds(shape).forEach((v, i) => expect(v).toBeCloseTo([-1, -1, -1, 41, 31, 21][i]!, 3));
    const fallback = model.diagnostics.filter((d) => d.code === 'feature.shell.boolean-fallback');
    expect(fallback).toHaveLength(1);
    expect(fallback[0]!.message).toContain('outward');
  });
});
