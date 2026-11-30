// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkInterference } from '../../../src/agent/script-runtime/checkInterference.ts';
import { checkSweptCollisionTool } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend.ts';

const bundleDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(bundleDir, '../../..');
const modelPath = resolve(bundleDir, 'static-pair-sweep.kcad.ts');
const source = await readFile(modelPath);
const code = source.toString('utf8');
const file = relative(repoRoot, modelPath);
const range: [number, number, number] = [0, 90, 2];
await initOcct();
const [staticResult, sweepResult] = await Promise.all([
  checkInterference({ code, fileName: file, scriptDir: bundleDir }),
  checkSweptCollisionTool({
    file,
    assembly: 'swept-static-pair-demo',
    joint: 'swing',
    range,
    collision_tolerance_mm3: 0.01,
  }),
]);

const staticPair = staticResult.pairs.find((pair) => [pair.a, pair.b].sort().join('/') === 'base/clamp');
const walk = sweepResult.walks?.find((item) => item.joint === 'swing');
if (
  staticResult.partial || staticPair === undefined || walk === undefined || !sweepResult.ok
  || sweepResult.collidingPoses.length !== 0 || walk.fixedPairs !== 1 || walk.unknown.length !== 0
) {
  throw new Error(`Expected the static overlap to remain outside the moving-pair sweep: ${JSON.stringify({ staticResult, sweepResult })}`);
}

const evidence = {
  evidenceKind: 'local_in_process_engine_replay',
  createdAt: new Date().toISOString(),
  repoHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(),
  source: {
    path: file,
    sha256: createHash('sha256').update(source).digest('hex'),
  },
  request: {
    sweptEntrypoint: 'checkSweptCollisionTool',
    staticEntrypoint: 'checkInterference',
    assembly: 'swept-static-pair-demo',
    joint: 'swing',
    range,
    collision_tolerance_mm3: 0.01,
  },
  measurements: {
    static: {
      partial: staticResult.partial,
      partCount: staticResult.partCount,
      comparisonCount: staticResult.comparisonCount,
      baseClampOverlapVolumeMm3: staticPair.volumeMm3,
    },
    swept: {
      source: sweepResult.source,
      ok: sweepResult.ok,
      posesSampled: sweepResult.posesSampled,
      movingPairs: walk.movingPairs,
      fixedPairs: walk.fixedPairs,
      collidingPoses: sweepResult.collidingPoses,
      overlaps: walk.overlaps,
      unknown: walk.unknown,
      diagnosticCodes: sweepResult.diagnostics.map((item) => item.code),
    },
  },
  scope: {
    localStaticGeometryCheck: true,
    localSweptGeometryCheck: true,
    dynamicPhysicsSimulation: false,
    deployedBehaviorVerified: false,
    hardwareAcceptance: false,
  },
};

await writeFile(resolve(bundleDir, 'verification.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  source: evidence.source,
  staticBaseClampOverlapVolumeMm3: staticPair.volumeMm3,
  posesSampled: sweepResult.posesSampled,
  movingPairs: walk.movingPairs,
  fixedPairs: walk.fixedPairs,
  collidingPoses: sweepResult.collidingPoses.length,
  ok: sweepResult.ok,
  diagnostics: evidence.measurements.swept.diagnosticCodes,
}));
