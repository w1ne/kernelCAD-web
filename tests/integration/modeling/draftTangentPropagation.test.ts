// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// BRepOffsetAPI_DraftAngle propagates a draft along tangent edges. On a box
// whose vertical edges are filleted, draft(2, { face: 'front' }) therefore
// tapers the fillets and all four walls, not the one wall the call named. The
// geometry is OCCT's (and matches the usual CAD "tangent propagation"), but it
// used to ship with no diagnostic. These tests pin the warning and the volume.
//
// Expected volumes are analytic. Drafting a wall loop by angle a about the
// bottom plane with pull +Z offsets the cross-section inward by d = z tan(a),
// so a rounded rectangle keeps area (W - 2d)(D - 2d) - (4 - pi)(r - d)^2.
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel, type BuiltModel } from '../../../src/modeling/buildModel';

const W = 40;
const D = 30;
const H = 20;
const R = 3;
const T = Math.tan((2 * Math.PI) / 180);
const ROUNDED_BOX = W * D * H - (4 - Math.PI) * R * R * H;
// integral over z in [0, H] of (W - 2tz)(D - 2tz) - (4 - pi)(R - tz)^2
const ROUNDED_LOOP_DRAFTED =
  W * D * H - T * (W + D) * H * H + (4 * T * T * H ** 3) / 3
  - (4 - Math.PI) * (R * R * H - R * T * H * H + (T * T * H ** 3) / 3);
const PLAIN_FRONT_DRAFTED = W * D * H - (T * W * H * H) / 2;

async function modelOf(code: string): Promise<BuiltModel> {
  return buildModel({ code, fileName: 'draft-tangent-propagation.kcad.ts' });
}

function propagation(model: BuiltModel) {
  return model.diagnostics.filter((d) => d.code === 'feature.draft.tangent-propagated');
}

function root(model: BuiltModel): OcctBackend {
  const shape = model.rootShape as OcctBackend | undefined;
  expect(shape).toBeDefined();
  expect(shape!.solidComponents()).toHaveLength(1);
  expect(isValidShape(getOC(), (shape!.getReplicadShape() as unknown as { wrapped: unknown }).wrapped)).toBe(true);
  return shape!;
}

describe('draft tangent propagation', () => {
  beforeAll(async () => {
    await initOcct();
  }, 120_000);

  it('warns when one wall of a rounded box drafts the whole wall loop', async () => {
    const model = await modelOf(
      "export default box(40, 30, 20).fillet(3, { parallel: 'z' }).draft(2, { face: 'front' });",
    );
    const shape = root(model);
    expect(ROUNDED_LOOP_DRAFTED).toBeLessThan(ROUNDED_BOX);
    expect(shape.volume()).toBeCloseTo(ROUNDED_LOOP_DRAFTED, 3);
    const warnings = propagation(model);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.severity).toBe('warn');
    expect(warnings[0]!.details).toEqual({ selectedFaces: 1, propagatedFaces: 7, propagatedPlanarFaces: 3 });
    expect(warnings[0]!.message).toContain('3 of them planar walls');
  }, 60_000);

  it('stays silent when every wall of the tangent loop is selected', async () => {
    const model = await modelOf(
      "export default box(40, 30, 20).fillet(3, { parallel: 'z' })" +
        ".draft(2, { face: ['front', 'back', 'left', 'right'] });",
    );
    expect(root(model).volume()).toBeCloseTo(ROUNDED_LOOP_DRAFTED, 3);
    expect(propagation(model)).toHaveLength(0);
  }, 60_000);

  it('stays silent on a sharp box where nothing propagates', async () => {
    const model = await modelOf("export default box(40, 30, 20).draft(2, { face: 'front' });");
    expect(root(model).volume()).toBeCloseTo(PLAIN_FRONT_DRAFTED, 3);
    expect(propagation(model)).toHaveLength(0);
  }, 60_000);
});
