// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { containsPoint, readConnectionParts, type MeshPart } from './fiveConnectionsGeometry';

const root = resolve(import.meta.dirname, '../../..');
const source = 'catalog/kits/apiary/bottling-stand.kcad.ts';

beforeAll(async () => { await initOcct(); }, 120_000);

function centre(part: MeshPart, axis: 0 | 1): number {
  return (part.min[axis] + part.max[axis]) / 2;
}

async function checkBottlingStation(glb: Uint8Array, jarHeight: number, scale: number) {
  const parts = await readConnectionParts(glb);
  const part = (name: string) => {
    const mesh = parts.get(name);
    expect(mesh, `${name} must be present in the exported scene`).toBeDefined();
    return mesh!;
  };
  const pail = part('bottling-pail');
  const platform = part('pail-platform');
  const shelf = part('jar-shelf');
  const jar = part('open-jar');
  const gate = part('honey-gate');
  const spout = part('gate-spout');

  expect(pail.min[2], 'pail sits on its platform').toBeCloseTo(platform.max[2], 2);
  expect(jar.min[2], 'jar sits on its shelf').toBeCloseTo(shelf.max[2], 2);
  expect(jar.max[2] - jar.min[2], 'jar follows the height control').toBeCloseTo(jarHeight * scale, 2);
  expect(jar.max[1], 'the jar clears the upper platform when lifted').toBeLessThan(platform.min[1]);
  expect(spout.min[2] - jar.max[2], 'jar rim fits beneath the outlet').toBeGreaterThan(10 * scale);
  expect(pail.min[1], 'gate mounts to the pail port').toBeCloseTo(gate.max[1], 2);
  expect(spout.max[2], 'spout seats against the gate').toBeCloseTo(gate.min[2], 2);

  const x = centre(spout, 0), y = centre(spout, 1);
  expect(centre(jar, 0), 'the jar and spout share the same centreline').toBeCloseTo(x, 2);
  expect(centre(jar, 1), 'the jar and spout share the same centreline').toBeCloseTo(y, 2);

  const gateAxisZ = 322 * scale;
  const inletY = (gate.max[1] + y) / 2;
  expect(containsPoint(gate, [x, inletY, gateAxisZ]), 'the gate inlet carries an open bore').toBe(false);
  expect(containsPoint(gate, [x + 15 * scale, inletY, gateAxisZ]), 'gate stock surrounds the inlet bore').toBe(true);
  expect(containsPoint(gate, [x, y, gateAxisZ]), 'the inlet bore opens into the downward leg').toBe(false);

  const outletMid = (spout.min[2] + spout.max[2]) / 2;
  expect(containsPoint(spout, [x, y, outletMid]), 'outlet bore is empty').toBe(false);
  expect(containsPoint(spout, [x + 15 * scale, y, outletMid]), 'the bore has a surrounding spout wall').toBe(true);
  expect(containsPoint(jar, [x, y, jar.max[2] - 3 * scale]), 'jar mouth is open').toBe(false);
  expect(containsPoint(jar, [x + 30 * scale, y, jar.max[2] - 3 * scale]), 'jar has a rim around the opening').toBe(true);
}

it('seats a bottling pail above an open jar with an aligned, bored outlet', async () => {
  const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
  await checkBottlingStation(glb, 115, 1);
  expect(asset.stats.minUpM).toBeCloseTo(0, 6);
  expect(asset.params.filter(({ type }) => type === 'color').map(({ name }) => name))
    .toEqual(['timber', 'stainless', 'rubber', 'glass']);
  expect(Object.keys(asset.presets)).toEqual(['brightStainless', 'warmHarvest']);
}, 120_000);

it.each([[85, 0.7], [135, 1.3]])('keeps the %i mm jar usable at scale %f', async (jarHeight, scale) => {
  const file = resolve(root, source);
  const code = sourceWithParamValues(readFileSync(file, 'utf8'), { jarHeight, scale }, file);
  const exported = await runAndExport({
    code, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly' },
  });
  expect(exported.diagnostics.filter(({ severity }) => severity === 'error')).toEqual([]);
  await checkBottlingStation(exported.bytes, jarHeight, scale);
}, 120_000);
