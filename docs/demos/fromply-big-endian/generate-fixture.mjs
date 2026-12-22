// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Convert the retained ASCII L-bracket to a big-endian PLY without changing its geometry.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = await readFile(join(here, '../../../examples/interoperability/ply-l-bracket/l-bracket.ply'), 'utf8');
const [header, data] = source.split('end_header\n');
const lines = data.trim().split('\n').map(line => line.split(/\s+/).map(Number));
const body = [];
for (const vertex of lines.slice(0, 12)) {
  const row = Buffer.alloc(15);
  for (let i = 0; i < 3; i++) row.writeFloatBE(vertex[i], i * 4);
  for (let i = 0; i < 3; i++) row.writeUInt8(vertex[i + 3], 12 + i);
  body.push(row);
}
for (const face of lines.slice(12)) {
  const count = face[0];
  const row = Buffer.alloc(2 + count * 4);
  row.writeUInt8(count, 0);
  for (let i = 0; i < count; i++) row.writeInt32BE(face[i + 1], 1 + i * 4);
  row.writeUInt8(face[count + 1], row.length - 1);
  body.push(row);
}
await writeFile(join(here, 'l-bracket.ply'), Buffer.concat([
  Buffer.from(header.replace('format ascii 1.0', 'format binary_big_endian 1.0') + 'end_header\n'),
  ...body,
]));
