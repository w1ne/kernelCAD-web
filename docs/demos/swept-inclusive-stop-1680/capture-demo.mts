// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry.ts';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const request = {
  check: 'swept-collision',
  file: 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts',
  joint: 'swing',
  range: [0, 25, 15],
};
const result = await callMcpTool('verify', request) as CheckSweptCollisionOutput;
assert.ok(!('error' in result), JSON.stringify(result));
assert.equal(result.ok, false);
assert.equal(result.posesSampled, 3);
const walk = result.walks?.[0];
assert.ok(walk);
assert.equal(walk.to, request.range[1]);
assert.deepEqual(walk.unknown, []);
const namedPair = ({ partA, partB }: { partA: string; partB: string }) =>
  [partA, partB].sort().join('/') === 'bar/pin';
const row = result.collidingPoses.find(({ pose }) => pose.swing === walk.to);
const contact = row?.contacts.find(namedPair);
assert.ok(contact?.volumeMm3 !== undefined && Math.abs(contact.volumeMm3 - 6) < 1e-6);
const stretch = walk.overlaps.find(namedPair)?.stretches[0];
assert.ok(stretch?.endsAtLastSample);
assert.equal(stretch.startResolution, (request.range[1] - request.range[2]) / 64);

const hash = async (file: string | URL) => createHash('sha256').update(await readFile(file)).digest('hex');
const evidence = {
  scope: 'local kernelCAD engine replay',
  entrypoint: 'verify',
  request,
  modelSha256: await hash(request.file),
  enumerationSourceSha256: await hash(new URL('../../../src/kinematic/sweptPoseEnumeration.ts', import.meta.url)),
  result,
};
await writeFile(new URL('verification.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ samples: result.posesSampled, to: walk.to, row, stretch }, null, 2));
