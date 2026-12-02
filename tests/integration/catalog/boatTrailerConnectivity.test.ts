// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { createHash } from 'node:crypto';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';

const file = resolve(process.env.KCAD_BOAT_TRAILER_SOURCE
  ?? resolve(import.meta.dirname, '../../../catalog/kits/marine/boat-trailer.kcad.ts'));
const source = readFileSync(file, 'utf8');
const intersections: Array<{ parts: [string, string]; point: [number, number, number] }> = [
  { parts: ['main-beam', 'coupler'], point: [0.580, 0.475, 0] },
  { parts: ['main-beam', 'jack-post'], point: [0.570, 0.433, 0] },
];
for (const x of [-300, 300]) {
  const lowerFace = 544 + Math.tan(7 * Math.PI / 180) * (x - 60) - 22.5 / Math.cos(7 * Math.PI / 180);
  intersections.push({ parts: ['main-beam', `bunk-crossmember-${x}`], point: [x / 1000, 0.438, 0] });
  for (const side of [-1, 1]) {
    const support = `bunk-support-${x}-${side}`;
    intersections.push({ parts: [`bunk-crossmember-${x}`, support], point: [x / 1000, 0.438, -side * 0.165] });
    intersections.push({ parts: [support, side === -1 ? 'bunk-left' : 'bunk-right'], point: [x / 1000, (lowerFace + 2) / 1000, -side * 0.165] });
  }
}

beforeAll(async () => { await initOcct(); }, 120_000);

async function verify(code: string, scale: number) {
  const result = await runAndExport({
    fileName: basename(file), scriptDir: dirname(file), code, format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } },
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
  expect(metadata.stats.triangles).toBe(396);
  expect(metadata.stats.minUpM).toBeCloseTo(0, 6);
  [1.38, 0.858, 0.912].forEach((dimension, index) => expect(metadata.stats.sizeM[index]).toBeCloseTo(dimension * scale, 5));
  return metadata;
}

describe('boat trailer has connected coupler and bunk supports', () => {
  it.each([0.65, 1, 1.35])('connects coupler, jack and bunk supports at scale %s', async (scale) => {
    await verify(sourceWithParamValues(source, { scale }, file), scale);
  }, 120_000);

  it('preserves both authored palettes without changing connections', async () => {
    const index = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../catalog/index.json'), 'utf8'));
    const asset = index.assets.find((row: { kit: string; id: string }) => row.kit === 'marine' && row.id === 'boat-trailer');
    for (const values of Object.values(asset.presets) as Record<string, string>[]) {
      const metadata = await verify(sourceWithParamValues(source, values, file), 1);
      for (const zone of asset.palette) for (const part of zone.parts) {
        const actual = metadata.palette.find((entry: { parts: string[] }) => entry.parts.includes(part));
        expect(actual?.color.toLowerCase(), part).toBe((values[zone.name] ?? zone.color).toLowerCase());
      }
    }
  }, 120_000);
});

// Verify the committed preview against the native source, including catalog metadata.
it('matches the catalog metadata and committed native preview', async () => {
  const result = await runAndExport({ fileName: basename(file), scriptDir: dirname(file), code: source,
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 1800 } } });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const index = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../catalog/index.json'), 'utf8'));
  const asset = index.assets.find((row: { kit: string; id: string }) => row.kit === 'marine' && row.id === 'boat-trailer');
  expect(asset.sourceSha256).toBe(createHash('sha256').update(source).digest('hex'));
  const preview = await renderTrianglesPng(await glbTriangles(result.bytes), { label: `${asset.title} · ${asset.stats.triangles} tris` });
  expect(preview.equals(readFileSync(resolve(import.meta.dirname, '../../../catalog/kits/marine/previews/boat-trailer.png')))).toBe(true);
}, 120_000);
