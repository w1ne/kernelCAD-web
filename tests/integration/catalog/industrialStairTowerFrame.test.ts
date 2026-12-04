// SPDX-License-Identifier: MIT
// Scene geometry checks only: no code-compliance or structural-load claim.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/industrial-stair-tower.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('carries both flights and landings on the braced four-post frame at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  // Each joint needs one authored point inside both faceted meshes, not just touching boxes.
  const joints: [string, string, [number, number, number]][] = [];
  const corners = [[-215, -360], [215, -360], [-215, 360], [215, 360]];
  corners.forEach(([x, y], i) => joints.push([`post-${i}`, `base-plate-${i}`, [x!, y!, 5]]));
  [-215, 215].forEach((x, i) => {
    [440, 900].forEach((z, j) => joints.push([`girt-${i}-${j}`, `post-${i}`, [x, -360, z]], [`girt-${i}-${j}`, `post-${i + 2}`, [x, 360, z]]));
    [[30, 430], [450, 890]].forEach(([z0, z1], j) => {
      const near = (z: number, toward: number) => z + ((toward - z) * 5) / 710;
      joints.push(
        [`side-brace-${i}-${j}`, `post-${i}`, [x, -350, near(z0!, z1!)]], [`side-brace-${i}-${j}`, `post-${i + 2}`, [x, 350, near(z1!, z0!)]],
        [`side-brace-${i}-${j}`, `post-${i + 2}`, [x, 350, near(z0!, z1!)]], [`side-brace-${i}-${j}`, `post-${i}`, [x, -350, near(z1!, z0!)]],
      );
    });
  });
  joints.push(['end-brace', 'post-2', [-205, 360, 35]], ['end-brace', 'post-3', [205, 360, 35]]);
  [[1, 460, 'mid'], [-1, 920, 'top']].forEach(([d, z, name]) => {
    const dy = d as number, dz = z as number;
    joints.push(
      [`${name}-landing`, `girt-0-${dy > 0 ? 0 : 1}`, [-212, dy * 285, dz - 5]], [`${name}-landing`, `girt-1-${dy > 0 ? 0 : 1}`, [212, dy * 285, dz - 5]],
      [`${name}-landing`, `${name}-front-beam`, [0, dy * 216, dz - 5]], [`${name}-landing`, `${name}-rear-beam`, [0, dy * 357, dz - 5]],
      [`${name}-front-beam`, `girt-0-${dy > 0 ? 0 : 1}`, [-212, dy * 216, dz - 20]],
      [`${name}-rear-beam`, `post-${dy > 0 ? 2 : 0}`, [-210, dy * 360, dz - 20]], [`${name}-rear-beam`, `post-${dy > 0 ? 3 : 1}`, [210, dy * 360, dz - 20]],
      [`${name}-guard-rear`, `${name}-rear-beam`, [0, dy * 360, dz - 5]], [`${name}-guard-rear`, `post-${dy > 0 ? 3 : 1}`, [202, dy * 360, dz + 176]],
      [`${name}-guard-0`, `${name}-front-beam`, [-213, dy * 214, dz - 5]], [`${name}-guard-0`, `post-${dy > 0 ? 2 : 0}`, [-215, dy * 347, dz + 90]],
      [`${name}-guard-1`, `${name}-front-beam`, [213, dy * 214, dz - 5]], [`${name}-guard-1`, `post-${dy > 0 ? 3 : 1}`, [215, dy * 347, dz + 90]],
    );
  });
  joints.push(['top-guard-0', 'top-front-beam', [-4, -212, 915]]);
  // Flight a climbs +Y from grade on -X; flight b climbs -Y from the mid landing on +X.
  [['a', -1, 1, 0], ['b', 1, -1, 460]].forEach(([name, side, d, z0]) => {
    const sx = side as number, dy = d as number, base = z0 as number, y = (t: number) => dy * (t - 210);
    [20, 200].forEach((x, k) => {
      const inner = sx * (x - 5);
      joints.push(
        [`stringer-${name}-${k}`, `${base ? 'top' : 'mid'}-front-beam`, [inner, y(422), base + 430]],
        [`handrail-${name}-${k ? 1 : 0}`, `stringer-${name}-${k}`, [sx * (k ? 195 : 15), y(20), base + 20 * 57.5 / 60 + 12]],
      );
      if (base) joints.push([`stringer-${name}-${k}`, 'mid-landing', [inner, y(-10), base - 2]]);
    });
    for (let k = 1; k <= 7; k++) {
      const z = base + k * 57.5 - 6, t = (k - 0.5) * 60;
      joints.push([`tread-${name}-${k}`, `stringer-${name}-0`, [sx * 19.5, y(t), z]], [`tread-${name}-${k}`, `stringer-${name}-1`, [sx * 190.5, y(t), z]]);
    }
  });
  for (const [a, b, point] of joints) {
    const scaled = point.map((v) => v * scale) as [number, number, number];
    expect([a, b, point, containsPoint(parts.get(a), scaled), containsPoint(parts.get(b), scaled)]).toEqual([a, b, point, true, true]);
  }
  // Flight a starts at grade, every riser is equal up to each landing, and the landings stay level.
  expect(Math.abs(parts.get('stringer-a-0')!.min[2])).toBeLessThan(0.5);
  for (const [name, landing, base] of [['a', 'mid-landing', 0], ['b', 'top-landing', 460]] as const) {
    const treads = Array.from({ length: 7 }, (_, k) => parts.get(`tread-${name}-${k + 1}`)!.max[2] / scale);
    const levels = [base, ...treads, parts.get(landing)!.max[2] / scale];
    levels.slice(1).forEach((z, k) => expect(z - levels[k]!).toBeCloseTo(57.5, 1));
  }
}, 120_000);
