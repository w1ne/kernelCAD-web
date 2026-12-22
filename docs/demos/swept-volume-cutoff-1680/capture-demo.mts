// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import type { CheckSweptCollisionOutput } from '../../../src/agent/mcp/tools/checkSweptCollision.ts';

const baseline = process.argv.includes('--baseline');
const cli = 'dist/cli/index.js';
const file = 'docs/demos/swept-refinement-only-contacts-1680/hinge-stop.kcad.ts';
const request = { check: 'swept-collision', file, joint: 'swing', range: [25, 25, 1] };
const child = spawn(process.execPath, [cli, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 30_000 });
const closed = once(child, 'close');
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
let id = 0;

async function rpc(method: string, params: string) {
  child.stdin.write(`{"jsonrpc":"2.0","id":${++id},"method":${JSON.stringify(method)},"params":${params}}\n`);
  const line = await lines.next();
  assert.ok(!line.done, `MCP server closed while handling ${method}`);
  const response = JSON.parse(line.value);
  assert.equal(response.id, id);
  assert.equal(response.error, undefined, JSON.stringify(response.error));
  return response.result;
}

async function verify(cutoffLiteral: string) {
  // Send the original JSON numeric token so 1e309 reaches the server parser.
  const args = `${JSON.stringify(request).slice(0, -1)},"collision_tolerance_mm3":${cutoffLiteral}}`;
  const response = await rpc('tools/call', `{"name":"verify","arguments":${args}}`);
  assert.ok(response.structuredContent, JSON.stringify(response));
  return { cutoffLiteral, result: response.structuredContent as CheckSweptCollisionOutput };
}

try {
  const { serverInfo } = await rpc('initialize', JSON.stringify({
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'swept-cutoff-replay', version: '1' },
  }));
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const overflow = await verify('1e309');
  const zero = await verify('0');
  const seven = await verify('7');

  if (baseline) {
    assert.ok(overflow.result.ok && 'posesSampled' in overflow.result);
    assert.equal(overflow.result.posesSampled, 1);
    assert.deepEqual(overflow.result.collidingPoses, []);
  } else {
    assert.ok(!overflow.result.ok && 'errorCode' in overflow.result);
    assert.equal(overflow.result.errorCode, 'feature.invalid-args');
  }
  assert.ok(!zero.result.ok && 'posesSampled' in zero.result);
  assert.equal(zero.result.posesSampled, 1);
  assert.equal(zero.result.walks?.[0]?.collisionToleranceMm3, 0);
  const [hit] = zero.result.collidingPoses;
  assert.deepEqual(hit.pose, { swing: 25 });
  const [contact] = hit.contacts;
  assert.equal(contact.partA, 'bar');
  assert.equal(contact.partB, 'pin');
  assert.ok(contact.volumeMm3 !== undefined && Math.abs(contact.volumeMm3 - 6) < 1e-6);
  assert.ok(seven.result.ok && 'posesSampled' in seven.result);
  assert.equal(seven.result.posesSampled, 1);
  assert.equal(seven.result.walks?.[0]?.collisionToleranceMm3, 7);
  assert.deepEqual(seven.result.collidingPoses, []);

  const sourceSha256 = Object.fromEntries(await Promise.all(
    [file, 'src/kinematic/checkSweptCollision.ts'].map(async (path) => [
      path, createHash('sha256').update(await readFile(path)).digest('hex'),
    ]),
  ));
  const evidence = { scope: 'local kernelCAD MCP stdio replay', command: `node ${cli} mcp`,
    serverInfo, request, sourceSha256, overflow, zero, seven };
  const filename = baseline ? 'baseline.json' : 'verification.json';
  await writeFile(new URL(filename, import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Captured ${filename}`);
} finally {
  child.stdin.end();
  const [code] = await closed;
  assert.equal(code, 0, 'MCP replay server exited unsuccessfully');
}
