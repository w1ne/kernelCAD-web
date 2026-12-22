// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getOC } from 'replicad';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { RecomputeEngine } from '../../../src/modeling/compute/recomputeEngine';
import { createOcctLowerer } from '../../../src/modeling/backends/occt/occtLowerer';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';

const HERE = process.env.KCAD_PLY_DEMO_DIR ? resolve(process.env.KCAD_PLY_DEMO_DIR) : dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'import-l-bracket.kcad.ts');
const FIXTURE = join(HERE, 'l-bracket.ply');
const INVOCATION = `${process.env.KCAD_PLY_DEMO_DIR ? `KCAD_PLY_DEMO_DIR=${process.env.KCAD_PLY_DEMO_DIR} ` : ''}node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts`;
const IMPLEMENTATION_FILES = [
  'src/modeling/api.ts',
  'src/modeling/parts/fromMeshFormats.ts',
  'src/modeling/apiPartsLib.ts',
  'src/modeling/parts/hostParts.ts',
  'src/kernel/backends/occt/importPly.ts',
  'src/kernel/backends/occt/importPolygonMesh.ts',
  'src/kernel/backends/occt/import3mfShells.ts',
  'src/kernel/backends/occt/stlCavities.ts',
  'src/kernel/backends/occt/stlTopology.ts',
];
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

function count(backend: OcctBackend, kind: 'TopAbs_SOLID' | 'TopAbs_SHELL'): number {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const explorer = new oc.TopExp_Explorer_2(
    backend.getReplicadShape().wrapped,
    oc.TopAbs_ShapeEnum[kind],
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  let n = 0;
  try {
    for (; explorer.More(); explorer.Next()) n++;
    return n;
  } finally {
    explorer.delete?.();
  }
}

function validBrep(backend: OcctBackend): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(backend.getReplicadShape().wrapped, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

function meshData(backend: OcctBackend) {
  const mesh = backend.getMesh();
  return { positions: Array.from(mesh.positions), indices: Array.from(mesh.indices) };
}

const code = await readFile(SCRIPT, 'utf8');
const fixtureBytes = await readFile(FIXTURE);
const plyHeader = fixtureBytes.subarray(0, fixtureBytes.indexOf('end_header')).toString('ascii');
const implementation = Object.fromEntries(await Promise.all(IMPLEMENTATION_FILES.map(async (file) => [
  file,
  sha256(await readFile(join(HERE, '../../../', file))),
])));
const capture = await runScript({ code, fileName: SCRIPT, scriptDir: HERE });
const returned = capture.returnValue as { parts?: Array<{ name: string; shape: { id: string } }> };
const evaluation = await new RecomputeEngine(createOcctLowerer(capture.session)).run(
  capture.records,
  { paramTable: capture.paramTable },
);
const backendOf = (name: string): OcctBackend => {
  const id = returned?.parts?.find((part) => part.name === name)?.shape?.id;
  assert(id, `the .kcad.ts script must return '${name}'`);
  const backend = evaluation.shapes.get(id) as OcctBackend | undefined;
  assert(backend, `'${name}' must lower to OCCT B-rep geometry`);
  return backend;
};
const bracket = backendOf('bracket');
const drilled = backendOf('drilled');
const errors = evaluation.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
assert.equal(errors.length, 0, errors.map((diagnostic) => diagnostic.message).join('\n'));

// 40 x 30 mm L profile with 10 mm legs, 5 mm thick.
const expectedVolume = (40 * 10 + 10 * 20) * 5;
const expectedArea = 2 * 600 + 140 * 5;
const expectedRemoved = 4 * Math.PI * 5;
const measures = (backend: OcctBackend) => ({
  volumeMm3: backend.volume(),
  surfaceAreaMm2: backend.surfaceArea(),
  boundsMm: backend.boundingBox(),
  solidCount: count(backend, 'TopAbs_SOLID'),
  shellCount: count(backend, 'TopAbs_SHELL'),
  brepCheckValid: validBrep(backend),
});
assert(Math.abs(bracket.volume() - expectedVolume) < 1e-6, `expected ${expectedVolume} mm^3, got ${bracket.volume()}`);
assert(Math.abs(bracket.surfaceArea() - expectedArea) < 1e-6, `expected ${expectedArea} mm^2, got ${bracket.surfaceArea()}`);
assert.equal(count(bracket, 'TopAbs_SOLID'), 1, 'the imported mesh must be one solid');
assert.deepEqual(bracket.boundingBox(), { min: [0, 0, 0], max: [40, 30, 5] });
assert(Math.abs(bracket.volume() - drilled.volume() - expectedRemoved) < 0.05, 'the hole must remove about 20π mm^3');
assert.equal(count(drilled, 'TopAbs_SOLID'), 1, 'the drilled part must stay one solid');
for (const backend of [bracket, drilled]) assert(validBrep(backend), 'every result must be a valid B-rep');
const record = capture.records.find((candidate) => candidate.kind === 'importedStl');
assert(record, 'the import must be recorded');

const evidence = {
  scope: 'Local .kcad.ts API capture and OCCT B-rep recompute; no solver simulation, deployed behavior, slicer acceptance, or hardware acceptance.',
  invocation: INVOCATION,
  script: 'import-l-bracket.kcad.ts',
  sourceSha256: sha256(code),
  implementation,
  fixture: 'l-bracket.ply',
  fixtureSha256: sha256(fixtureBytes),
  fixtureSource: !process.env.KCAD_PLY_DEMO_DIR ? 'examples/interoperability/ply-l-bracket/l-bracket.ply (hand-written)'
    : plyHeader.includes('Created in Blender') ? 'generate-fixture.py (Blender export of the retained ASCII L-bracket)'
      : 'generate-fixture.mjs (converted from the retained ASCII L-bracket)',
  environment: { node: process.version, meshing: { toleranceMm: 0.05, angularToleranceRadians: 0.3 } },
  input: { format: 'ply', encoding: fixtureBytes.subarray(0, 100).toString('ascii').includes('binary_big_endian') ? 'binary big-endian' : 'ASCII', faceTexcoords: plyHeader.includes('property list uchar float texcoord'), skippedElements: [...plyHeader.matchAll(/^element (\S+) (\d+)$/gm)].filter(([, name]) => name !== 'vertex' && name !== 'face').map(([, name, count]) => ({ name, count: Number(count) })), unit: 'none (read as millimetre)', polygonFaces: 8, nonConvexHexagonCaps: 2, quadSides: 6, importedTriangles: record.metadata?.triangleCount, importedFaces: record.metadata?.faceCount, isSolid: record.metadata?.isSolid },
  expected: { volumeMm3: expectedVolume, surfaceAreaMm2: expectedArea, throughHoleRemovedVolumeMm3: expectedRemoved },
  imported: measures(bracket),
  drilled: { ...measures(drilled), removedVolumeMm3: bracket.volume() - drilled.volume() },
  checks: {
    oneSolid: true,
    capsKeepLShape: true,
    importedBrepValid: true,
    drilledBrepValid: true,
    noErrorDiagnostics: true,
    volumeMatches: true,
  },
  diagnostics: evaluation.diagnostics.map((diagnostic) => ({ severity: diagnostic.severity, message: diagnostic.message })),
  geometryFile: 'geometry.json',
  deployed: false,
  simulationRun: false,
  hardwareAccepted: false,
};
await writeFile(join(HERE, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
await writeFile(join(HERE, 'geometry.json'), `${JSON.stringify({ bracket: meshData(bracket), drilled: meshData(drilled) })}\n`);
console.log(JSON.stringify({ invocation: INVOCATION, imported: evidence.imported, drilled: evidence.drilled }, null, 2));
