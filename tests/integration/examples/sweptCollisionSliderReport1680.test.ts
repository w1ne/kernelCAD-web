// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { expect, it } from 'vitest';
import { checkSweptCollisionTool } from '../../../src/agent/mcp/tools/checkSweptCollision';

it('splits a slider overlap at a clear probe in a coarse hit-to-clear step (#1680)', async () => {
  const file = 'docs/demos/swept-measured-clear-gap-1680/slider-stops.kcad.ts';
  const input = { file, joint: 'slide' };
  const clearance = await checkSweptCollisionTool({ ...input, range: [7.5, 7.5, 1] });
  expect(clearance.ok).toBe(true);

  const result = await checkSweptCollisionTool({ ...input, range: [0, 30, 30] });
  if ('error' in result) throw new Error(result.error);
  expect(result.ok).toBe(false);
  expect(result.posesSampled).toBe(2);
  const walk = result.walks?.[0];
  expect(walk).toMatchObject({ refinementSamples: 12, unknown: [] });
  const rail = walk?.overlaps.find(({ partA, partB }) => partA === 'rail' && partB === 'slider');
  expect(rail?.stretches).toEqual([
    { start: 0, end: 0, startResolution: 0, endResolution: 7.5, startsAtFirstSample: true, endsAtLastSample: false },
    { start: 15, end: 15.9375, startResolution: 3.75, endResolution: 0.46875, startsAtFirstSample: false, endsAtLastSample: false },
  ]);
}, 60_000);
