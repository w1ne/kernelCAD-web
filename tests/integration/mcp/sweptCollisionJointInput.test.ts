// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';

const ballFile = 'docs/demos/swept-joint-selection-1680/ball-pivot.kcad.ts';
const hingeFile = 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts';
const check = 'swept-collision';
const range = [0, 25, 15];

describe('verify swept-collision joint selection', () => {
  it.each([
    { file: ballFile, joint: 'pivot' },
    { file: hingeFile, joint: 'pin-seat' },
    { file: hingeFile, joint: 'missing' },
    { file: hingeFile, joint: '' },
  ])('returns an argument error for explicitly selecting "$joint"', async ({ file, joint }) => {
    const result = await callMcpTool('verify', { check, file, joint, range });
    expect(result).toMatchObject({
      ok: false,
      source: 'local',
      errorCode: 'feature.invalid-args',
      error: expect.stringContaining(`opts.joint — got ${JSON.stringify(joint)}`),
    });
  });

  it.each([
    { selection: 'by name', joint: 'swing' },
    { selection: 'by default', joint: undefined },
  ])('still measures the hinge when selected $selection', async ({ joint }) => {
    const result = await callMcpTool('verify', { check, file: hingeFile, joint, range });
    expect(result).toMatchObject({
      ok: false,
      posesSampled: 3,
      collidingPoses: [{
        pose: { swing: 25 },
        contacts: [{ partA: 'bar', partB: 'pin', volumeMm3: expect.closeTo(6, 6) }],
      }],
    });
  });
});
