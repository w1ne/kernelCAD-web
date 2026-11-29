// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/native-brep-export-20261129/capture-demo.mts

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { importBrepBytes } from '../../../src/kernel/backends/occt/importBrep';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { isTopologicallyValid } from '../../../src/kernel/backends/occt/edgeFeatureValidity';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, 'motor-mount-plate.source.txt');
const INVOCATION = 'node --import tsx docs/demos/native-brep-export-20261129/capture-demo.mts';
const IMPLEMENTATION_FILES = [
  'src/agent/script-runtime/export.ts',
  'src/agent/script-runtime/exportPhases.ts',
  'src/agent/cli/commands/export.ts',
  'src/agent/mcp/registry/referenceExportTools.ts',
  'src/kernel/backends/occt/occtBackend.ts',
  'src/kernel/backends/occt/sceneBrepExport.ts',
  'src/kernel/backends/occt/importBrep.ts',
];
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const round = (value: number, digits = 6) => Number(value.toFixed(digits)) + 0;
const faceCount = (shape: ReturnType<typeof importBrepBytes>): number => {
  let count = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const _face of (shape as any).shape.faces) count++;
  return count;
};

await initOcct();
const code = await readFile(SOURCE, 'utf8');
const exported = await runAndExport({
  code,
  fileName: 'motor-mount-plate.kcad.ts',
  format: 'brep',
});
assert.deepEqual(exported.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'), []);
assert.ok(exported.bytes.length > 0);

const brepPath = join(HERE, 'motor-mount-plate.brep');
await writeFile(brepPath, exported.bytes);
const imported = importBrepBytes(exported.bytes);
try {
  const wrapped = imported.getReplicadShape().wrapped;
  const valid = isTopologicallyValid(wrapped);
  const volumeMm3 = imported.volume();
  const surfaceAreaMm2 = imported.surfaceArea();
  const bounds = imported.boundingBox();
  const mesh = imported.getMesh();
  const expectedVolumeMm3 = 50 * 40 * 8 - 2 * Math.PI * 1.7 ** 2 * 8;
  const expectedSurfaceAreaMm2 = 2 * (50 * 40) + 2 * (50 * 8) + 2 * (40 * 8) - 4 * Math.PI * 1.7 ** 2 + 4 * Math.PI * 1.7 * 8;
  assert.equal(valid, true);
  assert.ok(Math.abs(volumeMm3 - expectedVolumeMm3) < 1e-6);
  assert.ok(Math.abs(surfaceAreaMm2 - expectedSurfaceAreaMm2) < 1e-6);
  assert.equal(faceCount(imported), 8);

  const geometry = {
    positions: Array.from(mesh.positions, (value) => round(value, 5)),
    indices: Array.from(mesh.indices),
  };
  await writeFile(join(HERE, 'geometry.json'), `${JSON.stringify(geometry)}\n`);
  const implementationHashes = Object.fromEntries(await Promise.all(
    IMPLEMENTATION_FILES.map(async (file) => [file, sha256(await readFile(file))] as const),
  ));
  const evidence = {
    scope: 'Local kernelCAD Node API: export a machined plate to native OCCT BREP, then re-import those exact bytes and measure the returned shape.',
    invocation: INVOCATION,
    source: 'docs/demos/native-brep-export-20261129/motor-mount-plate.source.txt',
    sourceSha256: sha256(code),
    implementationSha256: implementationHashes,
    output: {
      file: 'motor-mount-plate.brep',
      bytes: exported.bytes.length,
      sha256: sha256(exported.bytes),
      header: new TextDecoder().decode(exported.bytes.slice(0, 32)).trim(),
    },
    measuredAfterImport: {
      topologicallyValid: valid,
      volumeMm3: round(volumeMm3, 6),
      expectedVolumeMm3: round(expectedVolumeMm3, 6),
      surfaceAreaMm2: round(surfaceAreaMm2, 6),
      expectedSurfaceAreaMm2: round(expectedSurfaceAreaMm2, 6),
      faceCount: faceCount(imported),
      boundsMm: {
        min: bounds.min.map((value) => round(value, 8)),
        max: bounds.max.map((value) => round(value, 8)),
      },
    },
    checks: {
      topologyValid: true,
      volumeErrorMm3: round(Math.abs(volumeMm3 - expectedVolumeMm3), 9),
      surfaceAreaErrorMm2: round(Math.abs(surfaceAreaMm2 - expectedSurfaceAreaMm2), 9),
      faceCountIsEight: true,
    },
    limits: [
      'This is a local kernelCAD export and OCCT read-back; another CAD system did not open the file.',
      'BREP contains geometry and topology, not part names, colours, mates, or product structure.',
      'No deployed behavior or hardware acceptance is demonstrated.',
    ],
    replayed: true,
    simulationRun: false,
    deployed: false,
    hardwareAccepted: false,
  };
  await writeFile(join(HERE, 'evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify({ output: evidence.output, measuredAfterImport: evidence.measuredAfterImport, checks: evidence.checks }, null, 2));
} finally {
  imported.dispose();
}
