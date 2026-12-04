// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// The default swept walk must not walk a coupleMates driven mate on its own:
// that holds the source still, a pose the mechanism cannot reach.

import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { enumeratePoses } from '../../../src/kinematic/sweptPoseEnumeration';

function gearPair() {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const arm = kcad.assembly('swept-coupled-pair');
  const axis = (x: number) => ({ type: 'axis' as const, origin: { kind: 'vec3' as const, value: [x, 0, 0] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] });
  arm.part('plate', kcad.box(60, 20, 2)).connector('in', axis(0)).connector('out', axis(24));
  arm.part('pinion', kcad.box(5, 5, 5)).connector('axis', axis(0));
  arm.part('gear', kcad.box(5, 5, 5)).connector('axis', axis(24));
  arm.mate('input', 'plate.in', 'pinion.axis', 'revolute', { limitsDeg: [-12, 12] });
  arm.mate('output', 'plate.out', 'gear.axis', 'revolute', { limitsDeg: [-4, 4] });
  arm.coupleMates('output', { source: 'input', ratio: -1 / 3 });
  return arm;
}

describe('enumeratePoses with a coupled mate', () => {
  it('walks the source only in the default sweep', () => {
    const { walks } = enumeratePoses(gearPair(), undefined);
    expect(walks.map((walk) => Object.keys(walk[0]!))).toEqual([['input']]);
    expect(walks[0]!.map((pose) => pose.input)).toEqual(Array.from({ length: 25 }, (_, i) => i - 12));
  });

  it('still walks a driven mate that the caller names', () => {
    const { walks } = enumeratePoses(gearPair(), { joint: 'output' });
    expect(walks.map((walk) => Object.keys(walk[0]!))).toEqual([['output']]);
  });
});

describe('enumeratePoses range boundaries', () => {
  it.each([
    { range: [0, 0.9, 0.3] as const, expected: [0, 0.3, 0.6, 0.9] },
    { range: [0, 0.3, 0.1] as const, expected: [0, 0.1, 0.2, 0.3] },
    { range: [2, 2.5, 1] as const, expected: [2, 2.5] },
    { range: [2, 2, 1] as const, expected: [2] },
    { range: [2.5, 0, -1] as const, expected: [2.5, 1.5, 0.5, 0] },
    { range: [2, 2, -1] as const, expected: [2] },
  ])('checks both limits exactly once for $range', ({ range, expected }) => {
    const { poses } = enumeratePoses(gearPair(), { joint: 'input', range });
    expect(poses.map((pose) => pose.input)).toEqual(expected);
  });

  it.each([
    { range: [2, 0, 1] as const },
    { range: [0, 2, -1] as const },
    { range: [0, 2, 0] as const },
    { range: [0, Infinity, 1] as const },
    { range: [0, 2, NaN] as const },
  ])('rejects invalid bounds or step in $range', ({ range }) => {
    expect(() => enumeratePoses(gearPair(), { joint: 'input', range })).toThrow(
      expect.objectContaining({ code: 'feature.invalid-args' }),
    );
  });

  it('uses explicit pose samples independently of joint and range options', () => {
    const samples = [{ input: 2 }, { input: 0 }];
    const { poses } = enumeratePoses(gearPair(), { samples, joint: 'missing', range: [2, 0, 1] });
    expect(poses).toEqual(samples);
  });

  it('rejects a range that requests billions of coarse poses before allocating them', () => {
    expect(() => enumeratePoses(gearPair(), { joint: 'input', range: [0, 1, 1e-10] }))
      .toThrow(expect.objectContaining({ code: 'feature.invalid-args' }));
  });

  it('counts the endpoint in the per-joint coarse-pose limit', () => {
    expect(enumeratePoses(gearPair(), { joint: 'input', range: [0, 1999, 1] }).poses).toHaveLength(2000);
    expect(enumeratePoses(gearPair(), { joint: 'input', range: [0, 1998.5, 1] }).poses.at(-1)).toEqual({ input: 1998.5 });
    expect(() => enumeratePoses(gearPair(), { joint: 'input', range: [0, 1999.5, 1] }))
      .toThrow(expect.objectContaining({ code: 'feature.invalid-args' }));
    expect(() => enumeratePoses(gearPair(), { joint: 'input', range: [2000, 0, -1] }))
      .toThrow(expect.objectContaining({ code: 'feature.invalid-args' }));
    expect(() => enumeratePoses(gearPair(), { joint: 'input', range: [-1e308, 1e308, 1e308] }))
      .toThrow(expect.objectContaining({ code: 'feature.invalid-args' }));
  });
});
