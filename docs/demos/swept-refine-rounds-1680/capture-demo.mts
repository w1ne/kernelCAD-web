// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { checkSweptCollision } from '../../../src/kinematic/checkSweptCollision';

const session = new CaptureSession();
const k = createModelingApi({ session });
const arm = k.assembly('hinge');
const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [10, 10, 8] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
arm.part('base', k.box(20, 20, 8).union(k.box(8, 8, 20).translate(28, 28, 0))).connector('hinge', axis);
arm.part('bar', k.box(40, 6, 6).translate(10, 7, 8)).connector('hinge', axis);
arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', { pose: 0, limitsDeg: [0, 90] });
const request = { joint: 'swing', range: [15, 30, 15] as const };
let rejected: { code: string; message: string } | undefined;
try {
  await checkSweptCollision(arm, { ...request, refineRounds: Infinity });
} catch (error) {
  const e = error as { code: string; message: string };
  rejected = { code: e.code, message: e.message };
}
assert.equal(rejected?.code, 'feature.invalid-args');
const result = await checkSweptCollision(arm, { ...request, refineRounds: 2 });
const walk = result.walks?.[0];
assert.equal(walk?.refinementSamples, 2);
assert.equal(walk?.overlaps[0].stretches[0].startResolution, 3.75);
assert.equal(result.ok, false);
const sourceSha256 = Object.fromEntries(await Promise.all(
  ['src/kinematic/checkSweptCollision.ts', 'docs/demos/swept-refine-rounds-1680/capture-demo.mts']
    .map(async (path) => [path, createHash('sha256').update(await readFile(path)).digest('hex')]),
));
await writeFile(new URL('verification.json', import.meta.url), JSON.stringify({
  scope: 'local in-process CAD geometry', command: 'npx tsx docs/demos/swept-refine-rounds-1680/capture-demo.mts',
  node: process.version, sourceSha256, request, invalid: 'Infinity', rejected, valid: { refineRounds: 2, result },
}, null, 2) + '\n');
console.log('Captured local rejection and measured hinge sweep');
