// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/fromply-open-scan/capture-demo.mts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { RecomputeEngine } from '../../../src/modeling/compute/recomputeEngine';
import { createOcctLowerer } from '../../../src/modeling/backends/occt/occtLowerer';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'import-open-tube.kcad.ts');
const IMPLEMENTATION_FILES = [
  'src/modeling/parts/fromMeshFormats.ts',
  'src/kernel/backends/occt/importObj.ts',
  'src/kernel/backends/occt/importPly.ts',
  'src/kernel/backends/occt/importPolygonMesh.ts',
  'src/kernel/backends/occt/surfaceSewLowerer.ts',
];
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const SIDES = 32;
const expectedArea = SIDES * 2 * 20 * Math.sin(Math.PI / SIDES) * 30;

// The default call must still refuse the open mesh and name the opt-in.
const refusal = await runScript({ code: "return await lib.fromPLY('./open-tube.ply');", fileName: join(HERE, 'refused.kcad.ts'), scriptDir: HERE })
  .then(() => undefined, (error: { message: string; hint?: string }) => ({ message: error.message.replace(HERE, '.'), hint: error.hint }));
assert(refusal?.hint?.includes('allowOpen: true'), 'the default import must refuse the open mesh');

const code = await readFile(SCRIPT, 'utf8');
const capture = await runScript({ code, fileName: SCRIPT, scriptDir: HERE });
const returned = capture.returnValue as { parts?: Array<{ name: string; shape: { id: string } }> };
const evaluation = await new RecomputeEngine(createOcctLowerer(capture.session)).run(capture.records, { paramTable: capture.paramTable });
const errors = evaluation.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
assert.equal(errors.length, 0, errors.map((diagnostic) => diagnostic.message).join('\n'));

const measure = (name: string, file: string) => {
  const id = returned?.parts?.find((part) => part.name === name)?.shape?.id;
  assert(id, `the .kcad.ts script must return '${name}'`);
  const backend = evaluation.shapes.get(id) as OcctBackend;
  const shape = backend.getReplicadShape();
  const record = capture.records.find((candidate) => candidate.id === id)!;
  const result = {
    file,
    isSolid: record.metadata?.isSolid,
    polygonFaces: record.metadata?.faceCount,
    triangles: record.metadata?.triangleCount,
    brepFaces: shape.faces.length,
    boundaryEdges: 2 * shape.edges.length - 3 * shape.faces.length,
    surfaceAreaMm2: backend.surfaceArea(),
    boundsMm: backend.boundingBox(),
  };
  assert.equal(result.isSolid, false);
  assert.equal(result.boundaryEdges, 2 * SIDES, 'both open rims must remain free edges');
  assert(Math.abs(result.surfaceAreaMm2 - expectedArea) < 1e-3, `expected ${expectedArea} mm^2, got ${result.surfaceAreaMm2}`);
  const mesh = backend.getMesh();
  return { result, mesh: { positions: Array.from(mesh.positions), indices: Array.from(mesh.indices) } };
};
const ply = measure('plyShell', 'open-tube.ply');
const obj = measure('objShell', 'open-tube.obj');

const evidence = {
  scope: 'Local .kcad.ts API capture and OCCT B-rep recompute; no solver simulation, deployed behavior or hardware acceptance.',
  invocation: 'node --import tsx docs/demos/fromply-open-scan/capture-demo.mts',
  script: 'import-open-tube.kcad.ts',
  sourceSha256: sha256(code),
  implementation: Object.fromEntries(await Promise.all(IMPLEMENTATION_FILES.map(async (file) => [file, sha256(await readFile(join(HERE, '../../../', file)))]))),
  fixtures: Object.fromEntries(await Promise.all(['open-tube.ply', 'open-tube.obj'].map(async (file) => [file, sha256(await readFile(join(HERE, file)))]))),
  fixtureSource: 'generate-fixture.py (Blender 4.0.2 cylinder, 32 sides, r 20 mm, h 30 mm, no end caps)',
  defaultCall: refusal,
  expected: { surfaceAreaMm2: expectedArea, boundaryEdges: 2 * SIDES },
  imported: [ply.result, obj.result],
  diagnostics: evaluation.diagnostics.map((diagnostic) => ({ severity: diagnostic.severity, message: diagnostic.message })),
  geometryFile: 'geometry.json',
  deployed: false,
  simulationRun: false,
  hardwareAccepted: false,
};
await writeFile(join(HERE, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
await writeFile(join(HERE, 'geometry.json'), `${JSON.stringify({ tube: ply.mesh })}\n`);
console.log(JSON.stringify({ defaultCall: refusal, imported: evidence.imported }, null, 2));
