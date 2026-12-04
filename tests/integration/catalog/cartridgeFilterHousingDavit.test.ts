// SPDX-License-Identifier: MIT
// Scene geometry checks only: no pressure, lifting-load or filtration claim.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts } from './fiveConnectionsGeometry';

const file = resolve(import.meta.dirname, '../../../catalog/kits/industrial-plant/cartridge-filter-housing.kcad.ts');
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120_000);

it.each([0.65, 1, 1.35])('carries the lid davit on shell brackets and shows the drain at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  expect([...parts.keys()].filter((name) => name.startsWith('ladder-'))).toEqual([]);
  // Each joint needs one authored point inside both faceted meshes, not just touching boxes.
  const joints: [string, string, [number, number, number]][] = [
    ['davit-bracket-0', 'shell', [0, -178, 380]], ['davit-bracket-0', 'davit-post', [0, -220, 380]],
    ['davit-bracket-1', 'shell', [0, -178, 560]], ['davit-bracket-1', 'davit-post', [0, -220, 560]],
    ['davit-arm', 'davit-post', [0, -232, 760]], ['davit-hook', 'davit-arm', [0, -90, 750]],
    ['davit-hook', 'lid-lug', [0, -90, 665]], ['lid-lug', 'roof-cap', [0, -90, 655]],
    ['drain-pipe', 'shell', [0, 0, 56]], ['drain-pipe', 'drain-run', [0, -2, 35]],
    ['drain-valve', 'drain-run', [0, -215, 30]],
  ];
  for (const [a, b, point] of joints) {
    const scaled = point.map((v) => v * scale) as [number, number, number];
    expect([a, b, containsPoint(parts.get(a), scaled), containsPoint(parts.get(b), scaled)]).toEqual([a, b, true, true]);
  }
  const shell = parts.get('shell')!, arm = parts.get('davit-arm')!, cap = parts.get('roof-cap')!;
  expect(arm.min[2] - cap.max[2]).toBeGreaterThan(50 * scale);
  // The drain valve stands clear of the shell so it shows in the preview, and above the floor.
  const valve = parts.get('drain-valve')!;
  expect(valve.max[1]).toBeLessThan(shell.min[1]);
  expect(valve.min[2]).toBeGreaterThan(0);
}, 120_000);

it.each([0.65, 1, 1.35])('carries the lid davit on shell brackets and shows the drain at scale %s', async (scale) => {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(source, { scale }, file), fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1400 } },
  });
  expect(diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  const parts = await readConnectionParts(bytes);
  expect([...parts.keys()].filter((name) => name.startsWith('ladder-'))).toEqual([]);
  const shell = parts.get('shell')!, post = parts.get('davit-post')!, arm = parts.get('davit-arm')!;
  const cap = parts.get('roof-cap')!, hook = parts.get('davit-hook')!;
  for (const name of ['davit-bracket-0', 'davit-bracket-1']) {
    const bracket = parts.get(name)!;
    expect(bracket.max[1]).toBeGreaterThan(shell.min[1]);
    expect(bracket.min[1]).toBeLessThan(post.max[1]);
    expect(bracket.min[2]).toBeGreaterThanOrEqual(post.min[2]);
  }
  expect(arm.min[2]).toBeLessThan(post.max[2]);
  expect(arm.min[2] - cap.max[2]).toBeGreaterThan(50 * scale);
  expect(arm.max[1]).toBeGreaterThan(hook.min[1]);
  expect(hook.min[2]).toBeLessThanOrEqual(cap.max[2] + 0.5);
  expect(hook.max[2]).toBeGreaterThanOrEqual(arm.min[2] - 0.5);
  const pipe = parts.get('drain-pipe')!, valve = parts.get('drain-valve')!;
  expect(pipe.max[2]).toBeGreaterThanOrEqual(shell.min[2] - 0.5);
  expect(valve.max[2]).toBeGreaterThanOrEqual(pipe.min[2] - 0.5);
  expect(valve.min[2]).toBeGreaterThan(0);
}, 120_000);
