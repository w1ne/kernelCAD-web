// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// #1986: a revolute joint on the joint graph with no authored limits must be
// swept over the ±180° default range — never silently reported as a pass with
// zero sampled poses.

import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { checkSweptCollision } from '../../../src/kinematic/checkSweptCollision';
import { enumeratePoses } from '../../../src/kinematic/sweptPoseEnumeration';

function jointTree(limitsDeg?: [number, number]) {
  const kcad = createModelingApi({ session: new CaptureSession() });
  const arm = kcad.assembly('joint-tree');
  const base = arm.part('base', kcad.box(40, 20, 4, true));
  const link = arm.part('link', kcad.box(4, 4, 4, true).translate(100, 0, 0));
  arm.revolute('pivot', base, link, {
    axis: [0, 0, 1],
    origin: [0, 0, 0],
    ...(limitsDeg !== undefined ? { limitsDeg } : {}),
  });
  return arm;
}

describe('swept-collision on a limit-less joint-graph revolute (#1986)', () => {
  it('falls back to the full ±180° walk instead of sampling nothing', () => {
    const { poses, unwalked } = enumeratePoses(jointTree(), undefined);
    expect(unwalked).toEqual([]);
    expect(poses).toHaveLength(361);
    expect(poses[0]).toEqual({ pivot: -180 });
    expect(poses[poses.length - 1]).toEqual({ pivot: 180 });
  });

  it('never reports a pass with zero sampled poses', async () => {
    const result = await checkSweptCollision(jointTree());
    expect(result.posesSampled).toBe(361);
    expect(result.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(false);
    expect(result.ok).toBe(true);
  });

  it('honours authored limits as the positive control', async () => {
    expect(enumeratePoses(jointTree([-90, 90]), undefined).poses).toHaveLength(181);
    const result = await checkSweptCollision(jointTree([-90, 90]));
    expect(result.posesSampled).toBe(181);
  });
});
