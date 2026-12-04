// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';

const request = {
  check: 'swept-collision',
  file: 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts',
  joint: 'swing',
  range: [25, 25, 1],
};

describe('verify swept-collision overlap cutoff', () => {
  it.each([Number.POSITIVE_INFINITY, Number.NaN, -1, null])('rejects %s', async (cutoff) => {
    const result = await callMcpTool('verify', { ...request, collision_tolerance_mm3: cutoff });
    expect(result).toMatchObject({
      ok: false,
      source: 'local',
      errorCode: 'feature.invalid-args',
      error: expect.stringContaining('finite nonnegative number'),
    });
    expect(result).not.toHaveProperty('posesSampled');
  });

  it('reports the measured overlap with a cutoff of zero', async () => {
    const result = await callMcpTool('verify', { ...request, collision_tolerance_mm3: 0 });
    expect(result).toMatchObject({
      ok: false,
      posesSampled: 1,
      collidingPoses: [{
        pose: { swing: 25 },
        contacts: [{ partA: 'bar', partB: 'pin', volumeMm3: expect.closeTo(6, 6) }],
      }],
      walks: [{ collisionToleranceMm3: 0 }],
    });
  });

  it('honors a finite cutoff above the measured overlap', async () => {
    const result = await callMcpTool('verify', { ...request, collision_tolerance_mm3: 7 });
    expect(result).toMatchObject({
      ok: true,
      posesSampled: 1,
      collidingPoses: [],
      walks: [{ collisionToleranceMm3: 7 }],
    });
  });

  it('retains full-turn contacts through verify and the single-position control', async () => {
    const code = `
      const arm = assembly('full-turn');
      const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [10, 10, 8] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
      const base = box(52, 52, 4).translate(0, 0, -4)
        .union(box(20, 20, 8.2).translate(0, 0, -0.2))
        .union(box(8, 8, 20.2).translate(28, 28, -0.2));
      arm.part('base', base).connector('hinge', axis);
      arm.part('bar', box(40, 6, 6).translate(10, 7, 8)).connector('hinge', axis);
      arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', { limitsDeg: [0, 450] });
      return arm.model();
    `;
    const input = { check: 'swept-collision', code, joint: 'swing' };
    const single = await callMcpTool('verify', { ...input, range: [45, 45, 1] });
    if (typeof single === 'object' && single !== null && 'error' in single) throw new Error(String(single.error));
    expect(single).toMatchObject({ ok: false, collidingPoses: [{
      pose: { swing: 45 }, contacts: [expect.objectContaining({ partA: 'base', partB: 'bar' })],
    }] });

    const sweep = await callMcpTool('verify', { ...input, range: [45, 405, 360] });
    expect(sweep).toMatchObject({ ok: false, collidingPoses: [
      { pose: { swing: 45 }, contacts: [expect.objectContaining({ partA: 'base', partB: 'bar' })] },
      { pose: { swing: 405 }, contacts: [expect.objectContaining({ partA: 'base', partB: 'bar' })] },
    ], walks: [{ fixedPairs: 0 }] });
  }, 60_000);

  it('retains coupled contacts through verify above the density floor', async () => {
    const code = `
      const arm = assembly('coupled-alias');
      const hinge = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [10, 10, 8] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
      const driverAxis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [-50, 0, 0] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
      const baseShape = box(52, 52, 4).translate(0, 0, -4)
        .union(box(20, 20, 8.2).translate(0, 0, -0.2))
        .union(box(8, 8, 20.2).translate(28, 28, -0.2));
      const base = arm.part('base', baseShape).connector('hinge', hinge);
      arm.part('bar', box(40, 6, 6).translate(10, 7, 8)).connector('hinge', hinge);
      arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', { pose: 45, limitsDeg: [0, 13050] });
      arm.part('driver', box(2, 2, 2).translate(-50, 0, 0)).connector('axis', driverAxis);
      base.connector('driver', driverAxis);
      arm.mate('drive', 'base.driver', 'driver.axis', 'revolute', { limitsDeg: [0, 400] });
      arm.coupleMates('swing', { source: 'drive', ratio: 36 });
      return arm.model();
    `;
    const input = { check: 'swept-collision', code, joint: 'drive' };
    for (const position of [1.25, 361.25]) {
      const single = await callMcpTool('verify', { ...input, range: [position, position, 1] });
      if (typeof single === 'object' && single !== null && 'error' in single) throw new Error(String(single.error));
      expect(single).toMatchObject({ ok: false, collidingPoses: [expect.objectContaining({
        pose: { drive: position },
        contacts: expect.arrayContaining([expect.objectContaining({ partA: 'base', partB: 'bar' })]),
      })] });
    }
    const sweep = await callMcpTool('verify', { ...input, range: [1.25, 361.25, 10] });
    expect(sweep).toMatchObject({
      ok: false,
      posesSampled: 37,
      collidingPoses: expect.arrayContaining([expect.objectContaining({ pose: { drive: 1.25 } }), expect.objectContaining({ pose: { drive: 361.25 } })]),
      diagnostics: expect.not.arrayContaining([expect.objectContaining({ code: 'kinematic.collision.swept.sample-density-warning' })]),
      walks: [expect.objectContaining({ fixedPairs: 0 })],
    });
  }, 60_000);
});
