// SPDX-License-Identifier: MIT
// Scene geometry checks only: no capacity, pressure, code-compliance or structural-load claim.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/vertical-storage-tank.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('carries the ladder, cage, landing, roof and nozzles on the tank at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  // Each joint needs one authored point inside both faceted meshes, not just touching boxes.
  const joints: [string, string, [number, number, number]][] = [
    ['roof', 'shell', [0, 0, 918]], ['roof-lip', 'shell', [0, 0, 910]],
    ['roof-vent', 'roof', [0, 0, 990]], ['vent-hood', 'roof-vent', [0, 0, 1034]],
    ['stiffener-0', 'shell', [0, 0, 350]], ['stiffener-1', 'shell', [0, 0, 638]],
    ['side-nozzle', 'shell', [290, 0, 515]], ['side-flange', 'side-nozzle', [380.5, 0, 515]],
    ['manway-neck', 'shell', [0, 280, 210]], ['manway-cover', 'manway-neck', [0, 329, 210]],
    ['ladder-cage', 'ladder', [45, -361, 434]], ['top-landing', 'roof', [0, -284, 928]],
    ['top-landing', 'ladder', [45, -357, 931]], ['top-landing', 'roof-lip', [50, -292, 910]],
    ['landing-guard-0', 'top-landing', [-56, -346, 933]], ['landing-guard-1', 'top-landing', [56, -346, 933]],
  ];
  [[216, 0], [0, 216], [-216, 0], [0, -216]].forEach(([x, y], i) => joints.push(
    [`support-leg-${i}`, 'shell', [x, y, 60]], [`support-leg-${i}`, `foot-${i}`, [x, y, 12]],
  ));
  [250, 550, 850].forEach((z, i) => joints.push(
    [`ladder-bracket-${i}`, 'shell', [45, -285, z]], [`ladder-bracket-${i}`, 'ladder', [45, -360, z]],
    [`ladder-bracket-${i}`, 'shell', [-45, -285, z]], [`ladder-bracket-${i}`, 'ladder', [-45, -360, z]],
  ));
  for (const [a, b, point] of joints) {
    const scaled = point.map((v) => v * scale) as [number, number, number];
    expect([a, b, containsPoint(parts.get(a), scaled), containsPoint(parts.get(b), scaled)]).toEqual([a, b, true, true]);
  }
  // The ladder starts at grade, its rails rise past the landing as handholds, the cage stands well
  // behind the rungs up to the landing, and the roof cone stays under the landing grating.
  const ladder = parts.get('ladder')!, landing = parts.get('top-landing')!, cage = parts.get('ladder-cage')!;
  expect(ladder.min[2]).toBeLessThan(1);
  expect(ladder.max[2] - landing.max[2]).toBeGreaterThan(60 * scale);
  expect(ladder.min[1] - cage.min[1]).toBeGreaterThan(80 * scale);
  expect(cage.max[2]).toBeGreaterThan(880 * scale);
  const gratingTop = landing.max[2] - 0.5 * scale;
  for (const x of [-55, 0, 55]) expect(containsPoint(parts.get('roof'), [x * scale, -281 * scale, gratingTop])).toBe(false);
}, 120_000);
