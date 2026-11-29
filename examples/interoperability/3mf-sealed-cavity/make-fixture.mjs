// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Add a 4 mm inward-wound cube shell inside the 10 mm cube in the base 3MF.
// Run: node examples/interoperability/3mf-sealed-cavity/make-fixture.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const source = resolve('docs/demos/3mf-resource-ids/generic-cube.3mf');
const target = resolve('examples/interoperability/3mf-sealed-cavity/sealed-cube.3mf');
const parts = unzipSync(readFileSync(source));
const modelPath = Object.keys(parts).find((path) => path.toLowerCase() === '3d/3dmodel.model');
if (modelPath === undefined) throw new Error('The source 3MF has no root model part.');

const xml = new TextDecoder().decode(parts[modelPath]);
const vertices = [
  [3, 3, 3], [7, 3, 3], [7, 7, 3], [3, 7, 3],
  [3, 3, 7], [7, 3, 7], [7, 7, 7], [3, 7, 7],
].map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}" />`).join('');
const outwardFaces = [
  [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
  [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
  [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
];
const inwardTriangles = outwardFaces
  .map(([a, b, c]) => `<triangle v1="${a + 8}" v2="${c + 8}" v3="${b + 8}" />`)
  .join('');

if (!xml.includes('</vertices>') || !xml.includes('</triangles>')) {
  throw new Error('The source 3MF model does not have a core mesh to extend.');
}
parts[modelPath] = new TextEncoder().encode(
  xml.replace('</vertices>', `${vertices}</vertices>`)
    .replace('</triangles>', `${inwardTriangles}</triangles>`),
);
writeFileSync(target, zipSync(parts));
