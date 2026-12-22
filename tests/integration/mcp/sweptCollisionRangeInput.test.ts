// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';

const request = {
  check: 'swept-collision',
  file: 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts',
  joint: 'swing',
};

describe('verify swept-collision range input', () => {
  it.each([
    { range: [25, 0, 15] },
    { range: [0, 25, -15] },
    { range: [0, 25, 0] },
    { range: [0, 25] },
  ])('returns an argument error for $range', async ({ range }) => {
    const result = await callMcpTool('verify', { ...request, range });
    expect(result).toMatchObject({
      ok: false,
      source: 'local',
      errorCode: 'feature.invalid-args',
      error: expect.stringContaining('[start, end, step]'),
    });
  });

  it('measures a single pose when the two bounds are equal', async () => {
    const result = await callMcpTool('verify', { ...request, range: [25, 25, 15] });
    expect(result).toMatchObject({
      ok: false,
      posesSampled: 1,
      collidingPoses: [{
        pose: { swing: 25 },
        contacts: [{ partA: 'bar', partB: 'pin', volumeMm3: expect.closeTo(6, 6) }],
      }],
    });
  });

  it('walks an explicit descending range through its final pose', async () => {
    const result = await callMcpTool('verify', { ...request, range: [25, 0, -15] });
    expect(result).toMatchObject({
      ok: false,
      posesSampled: 3,
      collidingPoses: [{
        pose: { swing: 25 },
        contacts: [{ partA: 'bar', partB: 'pin', volumeMm3: expect.closeTo(6, 6) }],
      }],
      walks: [{ from: 25, to: 0, step: -15 }],
    });
  });
});
