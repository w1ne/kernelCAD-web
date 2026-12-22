// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const file = 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts';
const request = { check: 'swept-collision', file, joint: 'swing' };
const client = new Client({ name: 'swept-range-budget-replay', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/cli/index.js', 'mcp'] }));
try {
  async function verify(range: number[]) {
    const response = await client.callTool({ name: 'verify', arguments: { ...request, range } }, undefined, { timeout: 30_000 });
    assert.ok(response.structuredContent);
    return { range, result: response.structuredContent as Record<string, any> };
  }
  const rejected = await verify([0, 1, 1e-10]);
  const corrected = await verify([0, 25, 15]);
  assert.equal(rejected.result.errorCode, 'feature.invalid-args');
  assert.match(JSON.stringify(rejected.result), /2000 coarse poses/);
  assert.equal(corrected.result.posesSampled, 3);
  const hit = corrected.result.collidingPoses.find((p: any) => p.pose.swing === 25);
  assert.ok(hit?.contacts.some((p: any) => p.partA === 'bar' && p.partB === 'pin' && Math.abs(p.volumeMm3 - 6) < 1e-6));
  const hash = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
  const evidence = { scope: 'local kernelCAD MCP stdio replay', command: 'node dist/cli/index.js mcp', server: client.getServerVersion(), request,
    sourceSha256: Object.fromEntries(await Promise.all([file, 'src/kinematic/sweptPoseEnumeration.ts'].map(async path => [path, await hash(path)]))), rejected, corrected };
  await writeFile(new URL('verification.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log('Captured verification.json');
} finally { await client.close(); }
