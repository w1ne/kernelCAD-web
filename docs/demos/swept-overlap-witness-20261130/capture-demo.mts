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
const modelPath = resolve(bundleDir, 'nonconvex-overlap.kcad.ts');
const source = await readFile(modelPath);
const range: [number, number, number] = [0, 1, 0.04];
const result = await checkSweptCollisionTool({
  file: relative(repoRoot, modelPath),
  assembly: 'nonconvex-overlap-witness',
  joint: 'plunge',
  range,
  collision_tolerance_mm3: 0.01,
});

const walk = result.walks?.find((item) => item.joint === 'plunge');
const overlap = walk?.overlaps.find((item) => [item.partA, item.partB].sort().join('/') === 'l-plate/square');
const witness = overlap?.witness;
if (result.ok || walk === undefined || overlap === undefined || witness === undefined) {
  throw new Error(`Expected a measured overlap with an exact witness: ${JSON.stringify(result)}`);
}

const [x, y, z] = witness;
const witnessInsideLPlate =
  (x >= 0 && x <= 10 && y >= 0 && y <= 2 && z >= 0 && z <= 2)
  || (x >= 0 && x <= 2 && y >= 0 && y <= 10 && z >= 0 && z <= 2);
const witnessInsideSquare = x >= 0 && x <= 10 && y >= 0 && y <= 10 && z >= 1 && z <= 3;
const witnessInsideCommon = witnessInsideLPlate && witnessInsideSquare && z <= 2;
if (!witnessInsideCommon) throw new Error(`Exact common-B-rep witness is outside the measured shared region: ${JSON.stringify(witness)}`);

const evidence = {
  evidenceKind: 'local_in_process_engine_replay',
  createdAt: new Date().toISOString(),
  repoHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(),
  source: {
    path: relative(repoRoot, modelPath),
    sha256: createHash('sha256').update(source).digest('hex'),
  },
  request: {
    entrypoint: 'checkSweptCollisionTool',
    assembly: 'nonconvex-overlap-witness',
    joint: 'plunge',
    range,
    collision_tolerance_mm3: 0.01,
  },
  measurements: {
    source: result.source,
    ok: result.ok,
    posesSampled: result.posesSampled,
    reportSamples: walk.samples,
    worstVolumeMm3: overlap.worstVolumeMm3,
    worstPose: overlap.worstPose,
    overlapBounds: overlap.overlapBounds,
    witness,
    witnessInsideLPlate,
    witnessInsideCommon,
    stretches: overlap.stretches,
    unknown: walk.unknown,
    diagnosticCodes: result.diagnostics.map((item) => item.code),
  },
  result,
  scope: {
    localGeometryValidation: true,
    dynamicPhysicsSimulation: false,
    deployedBehaviorVerified: false,
    hardwareAcceptance: false,
  },
};

await writeFile(resolve(bundleDir, 'verification.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  source: evidence.source,
  posesSampled: result.posesSampled,
  worstVolumeMm3: overlap.worstVolumeMm3,
  worstPose: overlap.worstPose,
  overlapBounds: overlap.overlapBounds,
  witness,
  witnessInsideCommon,
  diagnostics: evidence.measurements.diagnosticCodes,
}));
