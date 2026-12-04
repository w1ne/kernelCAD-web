// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Measure the wall-loop offset fixture before and after the edit and write
// verification.json. Run from the repository root:
//   node --import tsx docs/demos/offset-faces-wall-loop/capture.mts
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { readCylinderAxis } from '../../../src/kernel/backends/occt/cylindricalFaceOffset';
import { buildModel } from '../../../src/modeling/buildModel';

const dir = resolve('docs/demos/offset-faces-wall-loop');
const fixture = await readFile(resolve(dir, 'slot-plate.kcad.ts'), 'utf8');
const rounded = (w: number, h: number, r: number): number => w * h - (4 - Math.PI) * r * r;
const round = (n: number): number => Math.round(n * 1000) / 1000;

async function measure(slotGrow: number, bossGrow: number) {
  const code = fixture
    .replace(/param\('slotGrow', -?\d+/, `param('slotGrow', ${slotGrow}`)
    .replace(/param\('bossGrow', -?\d+/, `param('bossGrow', ${bossGrow}`);
  const model = await buildModel({ code, fileName: 'slot-plate.kcad.ts' });
  const errors = model.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);
  const shape = model.rootShape as OcctBackend;
  const radii = shape.getReplicadShape().faces.flatMap((face) => {
    const axis = readCylinderAxis(face);
    return axis ? [round(axis.radius)] : [];
  });
  const result = {
    slotGrowMm: slotGrow,
    bossGrowMm: bossGrow,
    errors,
    volumeMm3: round(shape.volume()),
    faces: shape.getReplicadShape().faces.length,
    cornerRadiiMm: radii.sort((a, b) => a - b),
    solids: shape.solidComponents().length,
    valid: isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped),
  };
  shape.dispose?.();
  return result;
}

await initOcct();
const ring = (rounded(32, 14, 5) - rounded(30, 12, 4));
const before = await measure(0, 0);
const slotOnly = await measure(-1, 0);
const after = await measure(-1, 1);
const verification = {
  recordedDate: '2026-12-04',
  scope: 'Local OCCT recompute of the fixture; not deployed behavior or a fabricated part.',
  fixture: 'slot-plate.kcad.ts',
  fixtureSha256: createHash('sha256').update(fixture).digest('hex'),
  before,
  slotOnly,
  after,
  analytic: {
    // Slot 30 x 12 R4 -> 32 x 14 R5 through 8 mm; boss 30 x 12 R4 -> 32 x 14 R5, 10 mm tall.
    slotDeltaMm3: round(-ring * 8),
    bossDeltaMm3: round(ring * 10),
  },
  measured: {
    slotDeltaMm3: round(slotOnly.volumeMm3 - before.volumeMm3),
    bossDeltaMm3: round(after.volumeMm3 - slotOnly.volumeMm3),
  },
  onDevelopBeforeChange: 'offsetFaces threw feature.face-edit.rejected (FACE_EDIT_INCONSISTENT: select one cylindrical face at a time)',
};
await writeFile(resolve(dir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
console.log(JSON.stringify({ analytic: verification.analytic, measured: verification.measured, before: [before.volumeMm3, before.faces, before.solids, before.valid, before.errors], after: [after.volumeMm3, after.faces, after.solids, after.valid, after.errors, after.cornerRadiiMm] }));
