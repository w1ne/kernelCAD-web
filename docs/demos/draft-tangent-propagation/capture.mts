// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Measure the rounded-housing fixture, the same draft on a sharp box, and the
// draft-then-fillet order, and write verification.json. Run from the repo root:
//   node --import tsx docs/demos/draft-tangent-propagation/capture.mts
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const dir = resolve('docs/demos/draft-tangent-propagation');
const fixture = await readFile(resolve(dir, 'rounded-housing.kcad.ts'), 'utf8');
const round = (n: number): number => Math.round(n * 1000) / 1000;
const W = 40, D = 30, H = 20, R = 3;
const T = Math.tan((5 * Math.PI) / 180);

async function measure(code: string) {
  const model = await buildModel({ code, fileName: 'rounded-housing.kcad.ts' });
  const shape = model.rootShape as OcctBackend;
  const bb = shape.boundingBox();
  const result = {
    volumeMm3: round(shape.volume()),
    faces: shape.getReplicadShape().faces.length,
    solids: shape.solidComponents().length,
    valid: isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped),
    bboxMm: { min: bb.min.map(round), max: bb.max.map(round) },
    diagnostics: model.diagnostics.map((d) => ({ code: d.code, severity: d.severity, message: d.message, details: d.details })),
  };
  shape.dispose?.();
  return result;
}

await initOcct();
const filletThenDraft = await measure(fixture);
const sharpDraft = await measure("export default box(40, 30, 20).draft(5, { face: 'front' });");
const draftThenFillet = await measure(
  "export default box(40, 30, 20).draft(5, { face: 'front' }).fillet(3, { parallel: 'z' });",
);
const verification = {
  recordedDate: '2026-12-04',
  scope: 'Local OCCT recompute of the fixture; not deployed behavior or a moulded part.',
  fixture: 'rounded-housing.kcad.ts',
  fixtureSha256: createHash('sha256').update(fixture).digest('hex'),
  filletThenDraft,
  sharpDraft,
  draftThenFillet,
  analytic: {
    // All four walls and fillets offset inward by z tan(5 deg) about z = 0.
    wallLoopDraftedMm3: round(
      W * D * H - T * (W + D) * H * H + (4 * T * T * H ** 3) / 3
      - (4 - Math.PI) * (R * R * H - R * T * H * H + (T * T * H ** 3) / 3),
    ),
    // Only the front wall tapered.
    sharpFrontDraftedMm3: round(W * D * H - (T * W * H * H) / 2),
  },
  onDevelopBeforeChange: 'Same geometry; the fillet-then-draft build returned no diagnostic.',
};
await writeFile(resolve(dir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
console.log(JSON.stringify({ analytic: verification.analytic, f: [filletThenDraft.volumeMm3, filletThenDraft.diagnostics.map((d) => d.code)], s: sharpDraft.volumeMm3, d: [draftThenFillet.volumeMm3, draftThenFillet.faces, draftThenFillet.diagnostics.length] }));
