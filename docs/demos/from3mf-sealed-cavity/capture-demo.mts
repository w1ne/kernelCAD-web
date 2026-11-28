// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/from3mf-sealed-cavity/capture-demo.mts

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
const SCRIPT = join(HERE, 'import-sealed-cube.kcad.ts');
const FIXTURE = join(HERE, 'sealed-cube.3mf');
const INVOCATION = 'node --import tsx docs/demos/from3mf-sealed-cavity/capture-demo.mts';
const IMPLEMENTATION_FILES = [
  'src/modeling/api.ts',
  'src/kernel/backends/occt/import3mf.ts',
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
const assembly = backendOf('assembly');
const drilled = backendOf('drilled');
const section = backendOf('section');
const drilledSection = backendOf('drilledSection');
const errors = evaluation.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
assert.equal(errors.length, 0, errors.map((diagnostic) => diagnostic.message).join('\n'));

const expectedVolume = 10 ** 3 - 4 ** 3;
const expectedRemoved = 6 * Math.PI;
const measures = (backend: OcctBackend) => ({
  volumeMm3: backend.volume(),
  boundsMm: backend.boundingBox(),
  solidCount: count(backend, 'TopAbs_SOLID'),
  shellCount: count(backend, 'TopAbs_SHELL'),
  brepCheckValid: validBrep(backend),
});
assert(Math.abs(assembly.volume() - expectedVolume) < 1e-6, `expected ${expectedVolume} mm^3, got ${assembly.volume()}`);
assert.equal(count(assembly, 'TopAbs_SOLID'), 1, 'the imported mesh must be one solid');
assert.equal(count(assembly, 'TopAbs_SHELL'), 2, 'the cavity must remain an inner shell of the solid');
assert.deepEqual(assembly.boundingBox(), { min: [0, 0, 0], max: [10, 10, 10] });
assert(Math.abs(assembly.volume() - drilled.volume() - expectedRemoved) < 1e-6, 'the bore must remove 6π mm^3 of wall');
assert.equal(count(drilled, 'TopAbs_SOLID'), 1, 'the drilled part must stay one solid');
assert(Math.abs(section.volume() - expectedVolume / 2) < 1e-6, 'the cutaway must keep half the wall material');
assert(Math.abs(section.volume() - drilledSection.volume() - expectedRemoved / 2) < 1e-6, 'the half-section bore must remove half the wall material');
for (const backend of [assembly, drilled, section, drilledSection]) assert(validBrep(backend), 'every result must be a valid B-rep');

const evidence = {
  scope: 'Local .kcad.ts API capture and OCCT B-rep recompute; no solver simulation, deployed behavior, slicer acceptance, or hardware acceptance.',
  invocation: INVOCATION,
  script: 'import-sealed-cube.kcad.ts',
  sourceSha256: sha256(code),
  implementation,
  fixture: 'sealed-cube.3mf',
  fixtureSha256: sha256(fixtureBytes),
  fixtureSource: 'examples/interoperability/3mf-sealed-cavity/make-fixture.mjs',
  environment: { node: process.version, meshing: { toleranceMm: 0.05, angularToleranceRadians: 0.3 } },
  input: { format: '3mf', unit: 'millimeter', triangleCount: 24, meshObjects: 1, meshShells: 2, inwardFacingShells: 1 },
  expected: { volumeMm3: expectedVolume, axialBoreRemovedVolumeMm3: expectedRemoved },
  imported: measures(assembly),
  drilled: { ...measures(drilled), removedVolumeMm3: assembly.volume() - drilled.volume() },
  section: measures(section),
  drilledSection: { ...measures(drilledSection), removedVolumeMm3: section.volume() - drilledSection.volume() },
  checks: {
    oneMeshObject: true,
    cavityIsInnerShell: true,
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
await writeFile(join(HERE, 'geometry.json'), `${JSON.stringify({ section: meshData(section), drilledSection: meshData(drilledSection) })}\n`);
console.log(JSON.stringify({ invocation: INVOCATION, imported: evidence.imported, drilled: evidence.drilled }, null, 2));
