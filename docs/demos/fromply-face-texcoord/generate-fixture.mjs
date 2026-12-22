// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Add per-corner UV values to the retained closed L-bracket without changing geometry.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = await readFile(join(here, '../../../examples/interoperability/ply-l-bracket/l-bracket.ply'), 'utf8');
const [header, data] = source.split('end_header\n');
const records = data.trim().split('\n');
const faces = records.slice(12).map((line) => {
  const fields = line.split(' ');
  const corners = Number(fields[0]);
  const uv = Array.from({ length: corners }, (_, i) => `${i / corners} ${1 - i / corners}`).join(' ');
  return [...fields.slice(0, corners + 1), String(corners * 2), uv, ...fields.slice(corners + 1)].join(' ');
});
const texturedHeader = header.replace('property list uchar int vertex_indices',
  'property list uchar int vertex_indices\nproperty list uchar float texcoord');
await writeFile(join(here, 'l-bracket.ply'), `${texturedHeader}end_header\n${[...records.slice(0, 12), ...faces].join('\n')}\n`);
