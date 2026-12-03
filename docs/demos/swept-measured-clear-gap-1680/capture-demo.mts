// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry.ts';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const request = {
  check: 'swept-collision',
  file: 'docs/demos/swept-measured-clear-gap-1680/slider-stops.kcad.ts',
  joint: 'slide',
  range: [0, 30, 30],
};
const controlRequest = { ...request, range: [7.5, 7.5, 1] };
const sweep = await callMcpTool('verify', request) as CheckSweptCollisionOutput;
const control = await callMcpTool('verify', controlRequest) as CheckSweptCollisionOutput;
assert.ok(!('error' in sweep) && !('error' in control));
assert.equal(sweep.ok, false);
assert.equal(control.ok, true);
assert.equal(control.posesSampled, 1);
assert.deepEqual(control.collidingPoses, []);
assert.deepEqual(control.walks?.[0]?.unknown, []);
const walk = sweep.walks?.[0];
assert.ok(walk);
assert.deepEqual(walk.unknown, []);
assert.equal(sweep.posesSampled, 2);
assert.equal(walk.refinementSamples, 12);
const pair = walk.overlaps.find(({ partA, partB }) => partA === 'rail' && partB === 'slider');
assert.ok(pair);
assert.deepEqual(pair.stretches.map(({ start, end }) => [start, end]), [[0, 0], [15, 15.9375]]);

const hash = async (file: string | URL) => createHash('sha256').update(await readFile(file)).digest('hex');
const evidence = {
  scope: 'local kernelCAD engine replay',
  entrypoint: 'verify',
  modelSha256: await hash(request.file),
  refineSourceSha256: await hash(new URL('../../../src/kinematic/sweptOverlapRefine.ts', import.meta.url)),
  request,
  sweep,
  controlRequest,
  control,
};
await writeFile(new URL('verification.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ samples: sweep.posesSampled, refinementSamples: walk.refinementSamples, pair }, null, 2));
