// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/fromiges-cube/capture-demo.mts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getOC } from 'replicad';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { RecomputeEngine } from '../../../src/modeling/compute/recomputeEngine';
import { createOcctLowerer } from '../../../src/modeling/backends/occt/occtLowerer';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLE_DIR = join(HERE, '../../../examples/interoperability/iges-cube');
const SCRIPT = join(EXAMPLE_DIR, 'import-cube.kcad.ts');
const FIXTURE = join(EXAMPLE_DIR, 'cube-10x10mm.igs');
const INVOCATION = 'node --import tsx docs/demos/fromiges-cube/capture-demo.mts';
const IMPLEMENTATION_FILES = [
  'src/kernel/backends/occt/importIges.ts',
  'src/kernel/backends/occt/importPolygonMesh.ts',
  'src/modeling/parts/fromMeshFormats.ts',
  'src/modeling/parts/hostParts.ts',
  'src/modeling/apiPartsLib.ts',
  'src/modeling/api.ts',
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
const implementation = Object.fromEntries(await Promise.all(IMPLEMENTATION_FILES.map(async (file) => [
  file,
  sha256(await readFile(join(HERE, '../../../', file))),
])));
const capture = await runScript({ code, fileName: SCRIPT, scriptDir: EXAMPLE_DIR });
const returned = capture.returnValue as { parts?: Array<{ name: string; shape: { id: string } }> };
const evaluation = await new RecomputeEngine(createOcctLowerer(capture.session)).run(
  capture.records,
  { paramTable: capture.paramTable },
);
const shapeId = (label: string): string => {
  const id = returned.parts?.find(part => part.name === label)?.shape.id;
  assert(id, `the example must return '${label}'`);
  return id;
};
const backendOf = (id: string, label: string): OcctBackend => {
  const backend = evaluation.shapes.get(id) as OcctBackend | undefined;
  assert(backend, `'${label}' must lower to OCCT B-rep geometry`);
  return backend;
};
const importedId = shapeId('imported');
const drilledId = shapeId('drilled');
const imported = backendOf(importedId, 'imported');
const drilled = backendOf(drilledId, 'drilled');
const errors = evaluation.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
assert.equal(errors.length, 0, errors.map((diagnostic) => diagnostic.message).join('\n'));

const record = capture.records.find((candidate) => candidate.id === importedId);
assert.equal(record?.kind, 'importedStl');
assert.deepEqual({
  sourceFormat: record?.metadata?.sourceFormat,
  geometryKind: record?.metadata?.geometryKind,
  triangleCount: record?.metadata?.triangleCount,
  faceCount: record?.metadata?.faceCount,
  isSolid: record?.metadata?.isSolid,
  linearDeflectionMm: record?.metadata?.linearDeflectionMm,
  angularDeflectionRad: record?.metadata?.angularDeflectionRad,
}, expectMetadata());
assert.equal(count(imported, 'TopAbs_SOLID'), 1);
assert.equal(count(drilled, 'TopAbs_SOLID'), 1);
assert.equal(count(imported, 'TopAbs_SHELL'), 1);
assert(validBrep(imported), 'the imported B-rep must pass BRepCheck_Analyzer');
assert(validBrep(drilled), 'the boolean result must pass BRepCheck_Analyzer');
assert(Math.abs(imported.volume() - 1000) < 1e-6);
assert(Math.abs(imported.surfaceArea() - 600) < 1e-6);
assert.deepEqual(imported.boundingBox(), { min: [-5, 0, -5], max: [5, 10, 5] });
assert(Math.abs((imported.volume() - drilled.volume()) - 40 * Math.PI) < 0.05);

function expectMetadata() {
  return {
    sourceFormat: 'iges',
    geometryKind: 'mesh',
    triangleCount: 12,
    faceCount: 6,
    isSolid: true,
    linearDeflectionMm: 0.05,
    angularDeflectionRad: 0.5,
  };
}

const evidence = {
  scope: 'Local .kcad.ts API capture and OCCT B-rep recompute; no solver simulation, deployed behavior, or hardware acceptance.',
  invocation: INVOCATION,
  script: 'examples/interoperability/iges-cube/import-cube.kcad.ts',
  sourceSha256: sha256(code),
  implementation,
  fixture: 'examples/interoperability/iges-cube/cube-10x10mm.igs',
  fixtureSha256: sha256(fixtureBytes),
  fixtureSource: 'occt-import-js 0.0.23 test/testfiles/cube-10x10mm/Cube 10x10.igs',
  input: { sourceFaces: 6, triangles: record?.metadata?.triangleCount, outputUnit: 'mm' },
  expected: { volumeMm3: 1000, surfaceAreaMm2: 600, drilledVolumeMm3: 1000 - 40 * Math.PI },
  imported: {
    volumeMm3: imported.volume(), surfaceAreaMm2: imported.surfaceArea(), boundsMm: imported.boundingBox(),
    solidCount: count(imported, 'TopAbs_SOLID'), shellCount: count(imported, 'TopAbs_SHELL'), brepCheckValid: validBrep(imported),
  },
  drilled: {
    volumeMm3: drilled.volume(), removedVolumeMm3: imported.volume() - drilled.volume(),
    solidCount: count(drilled, 'TopAbs_SOLID'), brepCheckValid: validBrep(drilled),
  },
  checks: { metadata: true, oneSolid: true, exactCubeMeasures: true, booleanVolume: true, bothBRepsValid: true, noErrorDiagnostics: true },
  diagnostics: evaluation.diagnostics.map((diagnostic) => ({ severity: diagnostic.severity, message: diagnostic.message })),
  geometryFile: 'geometry.json',
  deployed: false,
  simulationRun: false,
  hardwareAccepted: false,
};

await writeFile(join(HERE, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
await writeFile(join(HERE, 'geometry.json'), `${JSON.stringify({ imported: meshData(imported), drilled: meshData(drilled) })}\n`);
console.log(JSON.stringify({ invocation: INVOCATION, imported: evidence.imported, drilled: evidence.drilled }, null, 2));
