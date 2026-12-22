// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Measure the spring fixture and two other springs against the round-wire
// volume pi*r^2*L and write verification.json. Run from the repository root:
//   node --import tsx docs/demos/spring-exact-helix/capture.mts
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const dir = resolve('docs/demos/spring-exact-helix');
const fixture = await readFile(resolve(dir, 'spring.kcad.ts'), 'utf8');
const round = (n: number): number => Math.round(n * 1000) / 1000;

async function measure(code: string, s: { length: number; coilRadius: number; wireRadius: number; turns: number }) {
  const model = await buildModel({ code, fileName: 'spring.kcad.ts' });
  const errors = model.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);
  const shape = model.tailShape as OcctBackend | undefined;
  const wireLength = s.turns * Math.hypot(2 * Math.PI * s.coilRadius, s.length / s.turns);
  const analytic = Math.PI * s.wireRadius ** 2 * wireLength;
  if (!shape) return { spec: s, errors, analyticVolumeMm3: round(analytic) };
  const bb = shape.boundingBox();
  const result = {
    spec: s,
    errors,
    volumeMm3: round(shape.volume()),
    analyticVolumeMm3: round(analytic),
    relativeError: Number(((shape.volume() - analytic) / analytic).toExponential(2)),
    outerDiameterMm: round(bb.max[0] - bb.min[0]),
    solids: shape.solidComponents().length,
    valid: isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped),
  };
  shape.dispose?.();
  return result;
}

const call = (s: Record<string, number>) => `return spring(${JSON.stringify(s).replace(/"/g, '')});`;
await initOcct();
const fixtureSpec = { length: 20, coilRadius: 5, wireRadius: 0.5, turns: 10 };
const others = [
  { length: 30, coilRadius: 5, wireRadius: 0.5, turns: 12 },
  { length: 16, coilRadius: 8, wireRadius: 1, turns: 4 },
];
const verification = {
  recordedDate: '2026-12-04',
  scope: 'Local OCCT recompute of the fixture; not deployed behavior or a fabricated part.',
  fixture: 'spring.kcad.ts',
  fixtureSha256: createHash('sha256').update(fixture).digest('hex'),
  fixtureResult: await measure(fixture, fixtureSpec),
  otherSprings: await Promise.all(others.map((s) => measure(call(s), s))),
  onDevelopBeforeChange: {
    fixture: 'feature.kernel-failed: OCCT sweep failed: 9790768 (a bare OCCT exception pointer)',
    turns12Length30: 'feature.kernel-failed: OCCT sweep failed: 11428056',
    coil8Wire1Turns4: 'built, 2.55 % under the round-wire volume (16-gon wire)',
  },
};
await writeFile(resolve(dir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
console.log(JSON.stringify(verification, null, 1));
