// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry.ts';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const sourceFile = new URL('hinge-stop.kcad.ts', import.meta.url);
const engineFile = new URL('../../../src/kinematic/checkSweptCollision.ts', import.meta.url);
const request = {
  check: 'swept-collision',
  file: 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts',
  joint: 'swing',
  range: [0, 90, 15] as [number, number, number],
  collision_tolerance_mm3: 0.01,
};
const result = await callMcpTool('verify', request) as CheckSweptCollisionOutput;
if ('error' in result) {
  console.error(result.error);
  process.exit(1);
}
const walk = result.walks?.[0];
const namedPair = ({ partA, partB }: { partA: string; partB: string }) =>
  [partA, partB].sort().join('/') === 'bar/pin';
const overlap = walk?.overlaps.find(namedPair);
const row = result.collidingPoses.find((item) => item.pose.swing === overlap?.worstPose.swing);
const contact = row?.contacts.find(namedPair);
if (result.ok || result.posesSampled !== 7 || walk?.unknown.length !== 0 || overlap === undefined
  || overlap.worstPose.swing <= 15 || overlap.worstPose.swing >= 30 || Math.abs(overlap.worstVolumeMm3 - 6) > 1e-6
  || contact?.volumeMm3 !== overlap.worstVolumeMm3) {
  console.error('Expected the bar–pin contact between 15° and 30° in the walk and summary.');
  console.error(JSON.stringify({ result, overlap, row }, null, 2));
  process.exit(1);
}

const sha256 = async (file: URL) => createHash('sha256').update(await readFile(file)).digest('hex');
const evidence = {
  scope: 'local kernelCAD engine replay',
  entrypoint: 'verify',
  request,
  modelSha256: await sha256(sourceFile),
  engineSourceSha256: await sha256(engineFile),
  result,
};
await writeFile(new URL('verification.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ posesSampled: result.posesSampled, refinementSamples: walk.refinementSamples, row }, null, 2));
