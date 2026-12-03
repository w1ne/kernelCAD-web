// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry.ts';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const baseline = process.argv.includes('--baseline');
const file = 'docs/demos/swept-refinement-moving-pairs-1680/coupled-arms.kcad.ts';
const request = { check: 'swept-collision', file, joint: 'input', range: [0, 90, 90] };
const controlRequest = { ...request, range: [45, 45, 1] };
const sweep = await callMcpTool('verify', request) as CheckSweptCollisionOutput;
const control = await callMcpTool('verify', controlRequest) as CheckSweptCollisionOutput;
assert.ok(!('error' in sweep) && !('error' in control));
const walk = sweep.walks?.[0];
assert.ok(walk);
assert.equal(sweep.posesSampled, 2);
assert.equal(walk.refinementSamples, 6);
assert.deepEqual(walk.unknown, []);
const pair = walk.overlaps.find(({ partA, partB }) => partA === 'output' && partB === 'output-stop');
const [controlPose] = control.collidingPoses;
assert.ok(controlPose);
assert.deepEqual(controlPose.pose, { input: 45 });
assert.equal(controlPose.contacts[0]?.partA, 'output');
assert.equal(controlPose.contacts[0]?.partB, 'output-stop');
assert.ok(Math.abs(controlPose.contacts[0].volumeMm3 - 48) < 1e-6);
if (baseline) {
  assert.equal(pair, undefined);
  assert.equal(walk.fixedPairs, 6);
} else {
  assert.ok(pair);
  assert.deepEqual(pair.worstPose, controlPose.pose);
  assert.deepEqual(sweep.collidingPoses.find((hit) => hit.pose.input === 45), controlPose);
  assert.equal(walk.fixedPairs, 3);
}

const hash = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
const evidence = {
  scope: 'local kernelCAD engine replay',
  mode: baseline ? 'baseline' : 'with fix',
  sourceSha256: Object.fromEntries(await Promise.all([
    file,
    'src/kinematic/sweptOverlapRefine.ts',
    'src/kinematic/checkSweptCollision.ts',
  ].map(async (path) => [path, await hash(path)]))),
  request,
  sweep,
  controlRequest,
  control,
};
const filename = baseline ? 'baseline.json' : 'verification.json';
await writeFile(new URL(filename, import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ filename, fixedPairs: walk.fixedPairs, measuredContact: controlPose, sweptContact: pair ?? null }, null, 2));
