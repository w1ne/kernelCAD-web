// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';

const file = resolve(process.env.KCAD_SNOW_SHOVEL_SOURCE
  ?? resolve(import.meta.dirname, '../../../catalog/kits/alpine-expedition/snow-wall-shovel.kcad.ts'));
const source = readFileSync(file, 'utf8');
// Source witness coordinates are transformed to world metres: (x, z - baseZ, -y)/1000.
// These points lie strictly inside both adjacent authored solids, not only their AABBs.
const intersections: Array<{ parts: [string, string]; point: [number, number, number] }> = [
  { parts: ['shovel-blade', 'shaft'], point: [0, 0.4094103360615531, 0.1987581232486615] },
  { parts: ['shaft', 'grip-center'], point: [0, 1.174567016731333, 0.002564102564102569] },
  { parts: ['grip-center', 'grip'], point: [0, 1.204567016731333, 0] },
  { parts: ['shovel-blade', 'blade-rib'], point: [0, 0.10456701673133287, 0.284] },
];

beforeAll(async () => { await initOcct(); }, 120_000);

async function verify(code: string, scale: number) {
  const result = await runAndExport({
    fileName: basename(file), scriptDir: dirname(file), code, format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 2400 } },
  });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const root = (await new NodeIO().readBinary(result.bytes)).getRoot();
  const inside = (name: string, point: Vector3) => {
    const node = root.listNodes().find((candidate) => candidate.getName() === name);
    if (!node?.getMesh()) throw new Error('Missing native body: ' + name);
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    const ray = new Ray(point, new Vector3(1, Math.SQRT2 / 4, Math.sqrt(3) / 5).normalize());
    const distances: number[] = [];
    for (const primitive of node.getMesh()!.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');
      if (!positions) throw new Error('Missing vertices: ' + name);
      const indices = primitive.getIndices()?.getArray();
      const vertex = (i: number) => new Vector3().fromArray(positions.getElement(i, [])).applyMatrix4(matrix);
      for (let i = 0; i < (indices?.length ?? positions.getCount()); i += 3) {
        const hit = ray.intersectTriangle(vertex(indices?.[i] ?? i),
          vertex(indices?.[i + 1] ?? i + 1), vertex(indices?.[i + 2] ?? i + 2), false, new Vector3());
        if (hit) distances.push(hit.distanceTo(point));
      }
    }
    distances.sort((a, b) => a - b);
    return distances.filter((distance, index) => index === 0 || distance - distances[index - 1]! > 1e-8).length % 2 === 1;
  };
  // A shared interior point establishes actual mesh overlap, not just overlapping bounds.
  for (const joint of intersections) {
    const point = new Vector3(...joint.point).multiplyScalar(scale);
    for (const part of joint.parts) expect.soft(inside(part, point), joint.parts.join(' / ') + ': ' + part).toBe(true);
  }
  const header = new DataView(result.bytes.buffer, result.bytes.byteOffset, result.bytes.byteLength);
  const metadata = JSON.parse(new TextDecoder().decode(result.bytes.subarray(20, 20 + header.getUint32(12, true)))).asset.extras.kernelcad;
  expect(metadata.stats.triangles).toBeGreaterThan(0);
  expect(metadata.stats.triangles).toBeLessThanOrEqual(2400);
  expect(metadata.stats.minUpM).toBeCloseTo(0, 6);
  [0.39, 1.244567, 0.344264].forEach((dimension, index) => expect(metadata.stats.sizeM[index]).toBeCloseTo(dimension * scale, 5));
  return metadata;
}

describe('snow wall shovel has a connected angled shaft', () => {
  it.each([0.75, 1, 1.25])('connects blade, shaft, rib and grip at scale %s', async (scale) => {
    await verify(sourceWithParamValues(source, { scale }, file), scale);
  }, 120_000);

  it('preserves both authored palettes without changing connections', async () => {
    const index = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../catalog/index.json'), 'utf8'));
    const asset = index.assets.find((row: { kit: string; id: string }) => row.kit === 'alpine-expedition' && row.id === 'snow-wall-shovel');
    for (const values of Object.values(asset.presets) as Record<string, string>[]) {
      const metadata = await verify(sourceWithParamValues(source, values, file), 1);
      for (const zone of asset.palette) for (const part of zone.parts) {
        const actual = metadata.palette.find((entry: { parts: string[] }) => entry.parts.includes(part));
        expect(actual?.color.toLowerCase(), part).toBe((values[zone.name] ?? zone.color).toLowerCase());
      }
    }
  }, 120_000);
});
