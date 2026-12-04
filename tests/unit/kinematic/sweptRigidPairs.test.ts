// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { sweptRigidPairs } from '../../../src/kinematic/sweptRigidPairs';
import { pairKey } from '../../../src/kinematic/sweptOverlapRefine';

describe('swept rigid pairs', () => {
  it('distinguishes rooted components, moving followers, and a loop-closing edge', () => {
    const api = createModelingApi({ session: new CaptureSession() });
    const arm = api.assembly('rigid-forest');
    const frame = { type: 'frame' as const, origin: { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] } };
    const axis = { type: 'axis' as const, origin: frame.origin, axis: [0, 0, 1] as [number, number, number] };
    for (const name of ['ground', 'arm', 'follower', 'otherRoot', 'otherFollower', 'free']) {
      arm.part(name, api.box(1, 1, 1)).connector('frame', frame).connector('axis', axis);
    }
    arm.mate('swing', 'ground.axis', 'arm.axis', 'revolute');
    arm.mate('attach', 'arm.frame', 'follower.frame', 'fastened');
    arm.mate('otherAttach', 'otherRoot.frame', 'otherFollower.frame', 'fastened');
    // Closing a loop must not make its articulated tree edge rigid.
    arm.mate('loop', 'ground.axis', 'follower.axis', 'revolute');
    const pairs = sweptRigidPairs(arm);
    expect(pairs.has(pairKey('ground', 'arm'))).toBe(false);
    expect(pairs.has(pairKey('ground', 'follower'))).toBe(false);
    // The loop edge reaches follower before the fastened edge in this BFS,
    // so the conservative spanning-tree proof need not classify that pair.
    expect(pairs.has(pairKey('otherRoot', 'otherFollower'))).toBe(true);
    expect(pairs.has(pairKey('ground', 'otherFollower'))).toBe(true);
    expect(pairs.has(pairKey('ground', 'free'))).toBe(true);
  });

  it('preserves collisions when a hybrid model has no rigid-pair proof', () => {
    const api = createModelingApi({ session: new CaptureSession() });
    const arm = api.assembly('hybrid');
    const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
    const base = arm.part('base', api.box(1, 1, 1)).connector('axis', axis);
    const link = arm.part('link', api.box(1, 1, 1)).connector('axis', axis);
    arm.mate('mate', 'base.axis', 'link.axis', 'revolute');
    arm.revolute('joint', base, link, { axis: [0, 0, 1], origin: [0, 0, 0] });
    expect(sweptRigidPairs(arm)).toEqual(new Set());
  });

  it('does not use a fastened loop-closure edge to classify moving tree pairs as fixed', () => {
    const api = createModelingApi({ session: new CaptureSession() });
    const arm = api.assembly('fixed-loop-closure');
    const origin = { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] };
    const axis = { type: 'axis' as const, origin, axis: [0, 0, 1] as [number, number, number] };
    const frame = { type: 'frame' as const, origin };
    for (const name of ['base', 'link', 'follower']) {
      arm.part(name, api.box(1, 1, 1)).connector('axis', axis).connector('frame', frame);
    }
    arm.mate('swing', 'base.axis', 'link.axis', 'revolute');
    arm.mate('follower-joint', 'link.axis', 'follower.axis', 'revolute');
    arm.mate('closure', 'link.frame', 'follower.frame', 'fastened');

    const pairs = sweptRigidPairs(arm);
    expect(pairs.has(pairKey('base', 'link'))).toBe(false);
    expect(pairs.has(pairKey('link', 'follower'))).toBe(false);
    expect(pairs.has(pairKey('base', 'follower'))).toBe(false);
  });

  it('uses explicit world roots even when a moving part was declared first', () => {
    const api = createModelingApi({ session: new CaptureSession() });
    const arm = api.assembly('world-roots');
    const origin = { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] };
    const axis = { type: 'axis' as const, origin, axis: [0, 0, 1] as [number, number, number] };
    const frame = { type: 'frame' as const, origin };
    for (const name of ['moving', 'base', 'follower', 'secondBase']) {
      arm.part(name, api.box(1, 1, 1)).connector('axis', axis).connector('frame', frame);
    }
    arm.mate('swing', 'base.axis', 'moving.axis', 'revolute');
    arm.mate('attach', 'moving.frame', 'follower.frame', 'fastened');
    arm.virtualJoint('world-base', { type: 'fixed', parentFrame: 'world', childLink: 'base' });
    arm.virtualJoint('world-second', { type: 'fixed', parentFrame: 'world', childLink: 'secondBase' });

    const pairs = sweptRigidPairs(arm);
    expect(pairs.has(pairKey('base', 'secondBase'))).toBe(true);
    expect(pairs.has(pairKey('moving', 'follower'))).toBe(true);
    expect(pairs.has(pairKey('base', 'moving'))).toBe(false);
    expect(pairs.has(pairKey('secondBase', 'follower'))).toBe(false);
  });

  it('does not use a fastened closure to join a moving link to multiple grounded roots', () => {
    const api = createModelingApi({ session: new CaptureSession() });
    const arm = api.assembly('grounded-loop');
    const origin = { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] };
    const axis = { type: 'axis' as const, origin, axis: [0, 0, 1] as [number, number, number] };
    const frame = { type: 'frame' as const, origin };
    for (const name of ['base', 'secondBase', 'link']) {
      arm.part(name, api.box(1, 1, 1)).connector('axis', axis).connector('frame', frame);
    }
    arm.mate('swing', 'base.axis', 'link.axis', 'revolute');
    arm.mate('closure', 'secondBase.frame', 'link.frame', 'fastened');
    arm.virtualJoint('world-base', { type: 'fixed', parentFrame: 'world', childLink: 'base' });
    arm.virtualJoint('world-second', { type: 'fixed', parentFrame: 'world', childLink: 'secondBase' });

    const pairs = sweptRigidPairs(arm);
    expect(pairs.has(pairKey('base', 'secondBase'))).toBe(true);
    expect(pairs.has(pairKey('base', 'link'))).toBe(false);
    expect(pairs.has(pairKey('secondBase', 'link'))).toBe(false);
  });
});
