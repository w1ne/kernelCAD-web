// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSweptCollisionTool } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const bundleDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(bundleDir, '../../..');
const sourcePath = resolve(repoRoot, 'src/agent/skills/kernelcad-kinematic/cookbook/06-over-center-latch-reachable.kcad.ts');
const source = await readFile(sourcePath);
const result = await checkSweptCollisionTool({
  file: relative(repoRoot, sourcePath),
  joint: 'handle',
  range: [-20, 120, 2],
});

const walk = result.walks?.find((item) => item.joint === 'handle');
const stop = result.diagnostics.find((item) => item.code === 'kinematic.loop.branch-flip');
const stopPose = stop?.poseContext?.handle;
const unknown = walk?.unknown.find((item) => item.pose.handle === stopPose);
if (result.ok || walk === undefined || typeof stopPose !== 'number' || unknown === undefined) {
  throw new Error(`Expected a stopped loop pose in the swept report: ${JSON.stringify(result)}`);
}

const evidence = {
  evidenceKind: 'local_in_process_engine_replay',
  createdAt: new Date().toISOString(),
  repoHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(),
  source: {
    path: relative(repoRoot, sourcePath),
    sha256: createHash('sha256').update(source).digest('hex'),
  },
  request: {
    kind: 'local_source_wrapper',
    entrypoint: 'checkSweptCollisionTool',
    joint: 'handle',
    range: [-20, 120, 2],
  },
  result,
  scope: {
    deployedBehaviorVerified: false,
    hardwareAcceptance: false,
  },
};

await writeFile(resolve(bundleDir, 'verification.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  source: evidence.source,
  posesSampled: result.posesSampled,
  reportSamples: walk.samples,
  stopPose,
  unknown: unknown.reason,
  diagnostics: result.diagnostics.map((item) => item.code),
}));
