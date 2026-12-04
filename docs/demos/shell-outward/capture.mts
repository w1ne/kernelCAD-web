// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Measure the module-sleeve fixture, the inward shell of the same envelope,
// and the sleeve with the envelope dropped back in, and write
// verification.json. Run from the repo root:
//   node --import tsx docs/demos/shell-outward/capture.mts
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const dir = resolve('docs/demos/shell-outward');
const fixture = await readFile(resolve(dir, 'module-sleeve.kcad.ts'), 'utf8');
const round = (n: number): number => Math.round(n * 1000) / 1000;
const ENVELOPE = "box(40, 30, 20).fillet(3, { parallel: 'z' })";
const W = 40, D = 30, H = 20, R = 3, T = 2;
const area = (w: number, d: number, r: number) => w * d - (4 - Math.PI) * r * r;

async function measure(code: string) {
  const model = await buildModel({ code, fileName: 'module-sleeve.kcad.ts' });
  const shape = model.rootShape as OcctBackend | undefined;
  const diagnostics = model.diagnostics.map((d) => ({ code: d.code, severity: d.severity, message: d.message }));
  if (!shape) return { built: false, diagnostics };
  const bb = shape.boundingBox();
  const result = {
    built: true,
    volumeMm3: round(shape.volume()),
    faces: shape.getReplicadShape().faces.length,
    solids: shape.solidComponents().length,
    valid: isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped),
    bboxMm: { min: bb.min.map(round), max: bb.max.map(round) },
    diagnostics,
  };
  shape.dispose?.();
  return result;
}

await initOcct();
const outward = await measure(fixture);
const inward = await measure(`export default ${ENVELOPE}.shell(2, { face: 'top' });`);
const refilled = await measure(
  `export default ${ENVELOPE}.shell(2, { face: 'top', direction: 'outward' }).union(${ENVELOPE});`,
);
const verification = {
  recordedDate: '2026-12-04',
  scope: 'Local OCCT recompute of the fixture; not deployed behavior or a printed part.',
  fixture: 'module-sleeve.kcad.ts',
  fixtureSha256: createHash('sha256').update(fixture).digest('hex'),
  outward,
  inward,
  refilled,
  analytic: {
    envelopeMm3: round(area(W, D, R) * H),
    // Walls and corners move out by T, the floor moves down by T.
    outwardMm3: round(area(W + 2 * T, D + 2 * T, R + T) * (H + T) - area(W, D, R) * H),
    // Outer skin kept, cavity inset by T, floor T thick.
    inwardMm3: round(area(W, D, R) * H - area(W - 2 * T, D - 2 * T, R - T) * (H - T)),
    refilledMm3: round(area(W + 2 * T, D + 2 * T, R + T) * (H + T)),
  },
  onDevelopBeforeChange:
    "shell(2, { face: 'top', direction: 'outward' }) threw feature.invalid-args (opts.direction is not a known key), " +
    'and shell(-2, ...) threw feature.invalid-args (thickness must be > 0).',
};
await writeFile(resolve(dir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
console.log(JSON.stringify({ analytic: verification.analytic, o: outward, i: inward.volumeMm3 ?? inward, r: refilled.volumeMm3 ?? refilled }));
