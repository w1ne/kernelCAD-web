// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Real cookbook mechanism acceptance for the refined swept-collision report
// in issue #1680. A coarse walk must retain the distinct lid/base and lid/table
// overlap bands and report their measured worst poses without reading unknown
// poses as clear.

import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { checkSweptCollisionTool } from '../../../src/agent/mcp/tools/checkSweptCollision';

const EXAMPLE = 'src/agent/skills/kernelcad-kinematic/cookbook/05-clamshell-hinge-swept.kcad.ts';

describe('clamshell swept-collision report (#1680)', () => {
  it('refines distinct lid overlap bands from a coarse real-model walk', async () => {
    const code = await readFile(EXAMPLE, 'utf8');
    const result = await checkSweptCollisionTool({ code, joint: 'hinge', range: [-15, 135, 15] });

    expect(result.source).toBe('local');
    expect(result.ok).toBe(false);
    expect(result.posesSampled).toBe(11);
    if (!('walks' in result) || result.walks === undefined) {
      throw new Error('Expected a refined single-joint walk report.');
    }

    const [walk] = result.walks;
    expect(walk.unknown).toEqual([]);
    expect(walk.refinementSamples).toBe(12);
    expect(walk.clearNote).toContain('An overlap shorter than one step with no state change at a sample can be missed');

    const byPair = new Map(walk.overlaps.map((pair) => [[pair.partA, pair.partB].sort().join('/'), pair]));
    expect([...byPair.keys()].sort()).toEqual(['base/lid', 'lid/table']);

    const baseLid = byPair.get('base/lid')!;
    expect(baseLid.stretches).toHaveLength(1);
    expect(baseLid.stretches[0]).toMatchObject({
      start: -15,
      endResolution: 0.234375,
      startsAtFirstSample: true,
      endsAtLastSample: false,
    });
    expect(baseLid.stretches[0].end).toBeGreaterThan(-1);
    expect(baseLid.stretches[0].end).toBeLessThan(0);
    expect(baseLid.worstPose.hinge).toBeGreaterThan(-15);
    expect(baseLid.worstPose.hinge).toBeLessThan(0);
    const initialBaseLidVolume = result.collidingPoses[0].contacts.find(
      (contact) => [contact.partA, contact.partB].sort().join('/') === 'base/lid',
    )!.volumeMm3;
    expect(baseLid.worstVolumeMm3).toBeGreaterThan(initialBaseLidVolume);
    expect(baseLid.witness).toBeDefined();

    const lidTable = byPair.get('lid/table')!;
    expect(lidTable.stretches).toHaveLength(1);
    expect(lidTable.stretches[0].end).toBeGreaterThan(-5);
    expect(lidTable.stretches[0].end).toBeLessThan(-4);
    expect(lidTable.stretches[0].endResolution).toBe(0.234375);
    const initialLidTableVolume = result.collidingPoses[0].contacts.find(
      (contact) => [contact.partA, contact.partB].sort().join('/') === 'lid/table',
    )!.volumeMm3;
    expect(lidTable.worstVolumeMm3).toBeGreaterThan(initialLidTableVolume);
  }, 60_000);
});
