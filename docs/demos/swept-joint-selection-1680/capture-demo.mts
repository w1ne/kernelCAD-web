// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const baseline = process.argv.includes('--baseline');
const ballFile = 'docs/demos/swept-joint-selection-1680/ball-pivot.kcad.ts';
const hingeFile = 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts';
const cli = 'dist/cli/index.js';
const client = new Client({ name: 'swept-joint-selection-replay', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'] }));

async function verify(file: string, joint: string) {
  const request = { check: 'swept-collision', file, joint, range: [0, 25, 15] };
  const response = await client.callTool({
    name: 'verify', arguments: request,
  }, undefined, { timeout: 30_000 });
  assert.ok(response.structuredContent);
  return { request, result: response.structuredContent as CheckSweptCollisionOutput };
}

try {
  const ball = await verify(ballFile, 'pivot');
  if (baseline) {
    assert.ok(ball.result.ok && 'posesSampled' in ball.result && ball.result.posesSampled === 0);
  } else {
    assert.ok(!ball.result.ok && 'errorCode' in ball.result);
    assert.equal(ball.result.errorCode, 'feature.invalid-args');
    assert.match(ball.result.error, /opts\.joint.*pivot/);
  }
  const hinge = await verify(hingeFile, 'swing');
  assert.ok(!hinge.result.ok && 'posesSampled' in hinge.result);
  assert.equal(hinge.result.posesSampled, 3);
  const [hit] = hinge.result.collidingPoses;
  assert.equal(hit?.pose.swing, 25);
  const [contact] = hit.contacts;
  assert.deepEqual([contact?.partA, contact?.partB], ['bar', 'pin']);
  assert.ok(Math.abs(contact.volumeMm3 - 6) < 1e-6);

  const paths = [ballFile, hingeFile, 'src/kinematic/sweptPoseEnumeration.ts'];
  const sourceSha256 = Object.fromEntries(await Promise.all(paths.map(async (path) => [
    path,
    createHash('sha256').update(await readFile(path)).digest('hex'),
  ])));
  const evidence = { scope: 'local kernelCAD MCP stdio replay', server: client.getServerVersion(),
    command: `node ${cli} mcp`, sourceSha256, ball, hinge };
  const filename = baseline ? 'baseline.json' : 'verification.json';
  await writeFile(new URL(filename, import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Captured ${filename}`);
} finally {
  await client.close();
}
