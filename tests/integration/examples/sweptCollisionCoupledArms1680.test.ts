// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { expect, it } from 'vitest';
import { checkSweptCollisionTool } from '../../../src/agent/mcp/tools/checkSweptCollision';

it('reports a driven arm collision when refinement disproves its fixed coarse pose (#1680)', async () => {
  const file = 'docs/demos/swept-refinement-moving-pairs-1680/coupled-arms.kcad.ts';
  const input = { file, joint: 'input' };
  const control = await checkSweptCollisionTool({ ...input, range: [45, 45, 1] });
  if ('error' in control) throw new Error(control.error);
  expect(control.collidingPoses).toEqual([{ pose: { input: 45 }, contacts: [
    { partA: 'output', partB: 'output-stop', volumeMm3: expect.closeTo(48, 6) },
  ] }]);

  const sweep = await checkSweptCollisionTool({ ...input, range: [0, 90, 90] });
  if ('error' in sweep) throw new Error(sweep.error);
  expect(sweep.posesSampled).toBe(2);
  const walk = sweep.walks?.[0];
  expect(walk?.refinementSamples).toBe(6);
  expect(walk?.overlaps).toContainEqual(expect.objectContaining({
    partA: 'output', partB: 'output-stop', worstPose: { input: 45 }, worstVolumeMm3: expect.closeTo(48, 6),
  }));
  expect(walk).toMatchObject({ movingPairs: 7, fixedPairs: 3, unknown: [] });
  expect(sweep.collidingPoses).toContainEqual(control.collidingPoses[0]);
}, 60_000);
