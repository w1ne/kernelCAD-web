// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// #1986: the default swept walk skips articulated mates without limits. When
// that leaves nothing to sample, the result is unknown, not clear.

import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { checkSweptCollision } from '../../../src/kinematic/checkSweptCollision';
import { enumeratePoses } from '../../../src/kinematic/sweptPoseEnumeration';

function wheelOnAxle() {
  const kcad = createModelingApi({ session: new CaptureSession() });
  const arm = kcad.assembly('unbounded-wheel');
  const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] }, axis: [0, 1, 0] as [number, number, number] };
  arm.part('chassis', kcad.box(40, 20, 4, true)).connector('axle', axis);
  arm.part('wheel', kcad.cylinder(4, 10)).connector('hub', axis);
  arm.mate('spin', 'chassis.axle', 'wheel.hub', 'revolute');
  return arm;
}

describe('checkSweptCollision with only unbounded mates (#1986)', () => {
  it.each([
    { label: 'default walk', opts: undefined },
    { label: 'range without a joint', opts: { range: [0, 90, 5] as [number, number, number] } },
  ])('fails closed and names the skipped mate for the $label', async ({ opts }) => {
    const result = await checkSweptCollision(wheelOnAxle(), opts);
    expect(result.posesSampled).toBe(0);
    expect(result.ok).toBe(false);
    const diagnostic = result.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
    expect(diagnostic).toMatchObject({ severity: 'error', element: 'spin' });
    expect(diagnostic?.message).toContain("'spin'");
    expect(diagnostic?.message).toContain('opts.joint');
  });

  it('warns about the skipped mate when another mate was walked', async () => {
    const kcad = createModelingApi({ session: new CaptureSession() });
    const arm = kcad.assembly('mixed');
    const axisAt = (y: number) => ({ type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, y, 0] as [number, number, number] }, axis: [0, 1, 0] as [number, number, number] });
    arm.part('chassis', kcad.box(40, 20, 4, true)).connector('left', axisAt(30)).connector('right', axisAt(-30));
    arm.part('arm', kcad.cylinder(4, 10)).connector('hub', axisAt(0));
    arm.part('wheel', kcad.cylinder(4, 10)).connector('hub', axisAt(0));
    arm.mate('lift', 'chassis.left', 'arm.hub', 'revolute', { limitsDeg: [0, 90] });
    arm.mate('spin', 'chassis.right', 'wheel.hub', 'revolute');
    const result = await checkSweptCollision(arm, { range: [0, 90, 45] });
    expect(result.posesSampled).toBe(3);
    const diagnostic = result.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
    expect(diagnostic).toMatchObject({ severity: 'warn', element: 'spin' });
    expect(diagnostic?.message).toContain("skipped mate(s) 'spin'");
  });

  it('walks the unbounded mate when the caller names it', () => {
    const { poses, unwalked } = enumeratePoses(wheelOnAxle(), { joint: 'spin', range: [0, 90, 45] });
    expect(poses).toEqual([{ spin: 0 }, { spin: 45 }, { spin: 90 }]);
    expect(unwalked).toEqual([]);
  });

  it('keeps the empty-assembly envelope clear', async () => {
    const kcad = createModelingApi({ session: new CaptureSession() });
    const result = await checkSweptCollision(kcad.assembly('empty'));
    expect(result).toMatchObject({ ok: true, posesSampled: 0, diagnostics: [] });
  });
});
