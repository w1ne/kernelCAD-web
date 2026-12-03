// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const baseline = process.argv.includes('--baseline');
const file = 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts';
const request = { check: 'swept-collision', file, joint: 'swing' };
const cli = 'dist/cli/index.js';
const client = new Client({ name: 'swept-range-replay', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'] }));

async function verify(range: number[]) {
  try {
    const response = await client.callTool({ name: 'verify', arguments: { ...request, range } }, undefined, { timeout: 30_000 });
    assert.ok(response.structuredContent);
    return { range, result: response.structuredContent as CheckSweptCollisionOutput };
  } catch (error) {
    if (!baseline || !(error instanceof Error) || !error.message.includes('Invalid array length')) throw error;
    return { range, rpcError: error.message };
  }
}

try {
  const reversed = await verify([25, 0, 15]);
  const zeroStep = await verify([0, 25, 0]);
  const corrected = await verify([0, 25, 15]);
  const fixedPose = await verify([25, 25, 15]);
  const descending = baseline ? undefined : await verify([25, 0, -15]);

  if (baseline) {
    assert.ok(reversed.result?.ok && reversed.result.posesSampled === 0);
    assert.match(zeroStep.rpcError ?? '', /Invalid array length/);
  } else {
    for (const { result } of [reversed, zeroStep]) {
      assert.ok(result && 'errorCode' in result && !result.ok);
      assert.equal(result.errorCode, 'feature.invalid-args');
    }
  }
  for (const [{ result }, samples] of [[corrected, 3], [fixedPose, 1]] as const) {
    assert.ok(result && 'posesSampled' in result && !result.ok);
    assert.equal(result.posesSampled, samples);
    const hit = result.collidingPoses.find((entry) => entry.pose.swing === 25);
    const contact = hit?.contacts.find(({ partA, partB }) => partA === 'bar' && partB === 'pin');
    assert.ok(contact?.volumeMm3 !== undefined && Math.abs(contact.volumeMm3 - 6) < 1e-6);
  }
  if (descending) {
    const { result } = descending;
    assert.ok(result && 'posesSampled' in result && !result.ok);
    assert.ok(fixedPose.result && 'collidingPoses' in fixedPose.result);
    assert.equal(result.posesSampled, 3);
    assert.equal(result.walks?.[0]?.to, 0);
    assert.deepEqual(result.collidingPoses, fixedPose.result.collidingPoses);
  }

  const hash = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
  const evidence = {
    scope: 'local kernelCAD MCP stdio replay',
    server: client.getServerVersion(),
    command: `node ${cli} mcp`,
    request,
    sourceSha256: Object.fromEntries(await Promise.all([
      file,
      'src/kinematic/sweptPoseEnumeration.ts',
      'src/agent/mcp/tools/checkSweptCollision.ts',
    ].map(async (path) => [path, await hash(path)]))),
    reversed,
    zeroStep,
    corrected,
    fixedPose,
    descending,
  };
  const filename = baseline ? 'baseline.json' : 'verification.json';
  await writeFile(new URL(filename, import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Captured ${filename}`);
} finally {
  await client.close();
}
