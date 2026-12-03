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
});
