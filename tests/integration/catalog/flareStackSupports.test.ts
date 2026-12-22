// SPDX-License-Identifier: MIT
// Scene geometry checks only: no flare capacity, radiation or structural-load claim.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/flare-stack.kcad.ts');
const source = readFileSync(file, 'utf8');
const polar = (r: number, deg: number, z: number): [number, number, number] =>
  [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180), z];
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('carries the platform, ladder, braces and pilots on the stack at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 2400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  // Each joint needs one authored point inside both faceted meshes, not just touching boxes.
  const joints: [string, string, [number, number, number]][] = [
    ['base-plate', 'foundation', [100, 0, 49]], ['stack', 'base-plate', [0, 0, 61]],
    ['inlet-header', 'stack', [-30, 0, 170]], ['inlet-flange', 'inlet-header', [-248, 0, 170]],
    ['inlet-stand', 'inlet-header', [-165, 0, 136]], ['inlet-stand', 'foundation', [-165, 0, 49]],
    ['tip-reducer', 'stack', [0, 0, 1207]], ['tip', 'tip-reducer', [0, 0, 1232]],
    ['tip-windshield', 'tip', [0, 0, 1310]],
    ['guardrail', 'platform-deck', polar(212, 22.5, 1018)],
    ['ladder', 'foundation', [26, -150, 47]],
  ];
  [45, 135, 225, 315].forEach((deg, i) => joints.push(
    [`brace-${i}`, 'foundation', polar(171, deg, 47.5)], [`brace-${i}`, 'stack', polar(58, deg, 455.6)],
    [`deck-knee-${i}`, 'stack', polar(60, deg, 864.5)], [`deck-knee-${i}`, 'platform-deck', polar(186, deg, 1005.5)],
  ));
  [300, 600, 900].forEach((z, i) => joints.push(
    [`ladder-bracket-${i}`, 'stack', [0, -60, z]], [`ladder-bracket-${i}`, 'ladder', [26, -150, z]],
  ));
  [0, 120, 240].forEach((deg, i) => joints.push(
    [`pilot-line-${i}`, 'stack', polar(66.5, deg, 600)], [`pilot-nozzle-${i}`, `pilot-line-${i}`, polar(71, deg, 1340)],
  ));
  for (const [a, b, point] of joints) {
    const scaled = point.map((v) => v * scale) as [number, number, number];
    expect([a, b, containsPoint(parts.get(a), scaled), containsPoint(parts.get(b), scaled)]).toEqual([a, b, true, true]);
  }
  // The ladder rises through the deck opening as a handhold; the pilot nozzles stand above the tip rim.
  const deck = parts.get('platform-deck')!, ladder = parts.get('ladder')!, tip = parts.get('tip')!;
  expect(ladder.max[2] - deck.max[2]).toBeGreaterThan(80 * scale);
  for (const i of [0, 1, 2]) expect(parts.get(`pilot-nozzle-${i}`)!.max[2]).toBeGreaterThan(tip.max[2] + 15 * scale);
}, 120_000);
