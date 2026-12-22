// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// End to end: a build123d (.py) catalog asset through the same entry point the
// catalog build, check, preview and download scripts use. Needs a Python with
// build123d (KERNELCAD_CAD_PYTHON, else python3); skipped when there is none.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build123dAvailable, evalBuild123dCatalogAsset } from '../../../src/agent/catalog/build123dCatalogAsset';
import { buildCatalogAssetWithGlb, CatalogBuildError } from '../../../src/agent/catalog/buildCatalog';
import { CatalogAssetSchema } from '../../../src/shared/assets/catalogSchema';
import { glbTriangleCount } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles } from '../../../scripts/lib/glbSoftwareRender';

const repoRoot = resolve(import.meta.dirname, '../../..');
const SOURCE = 'catalog/kits/demo-kit/demo-crate.py';
const fixture = readFileSync(join(repoRoot, 'tests/fixtures/catalog/build123d/demo-crate.py'), 'utf8');

describe.skipIf(!build123dAvailable())('build123d catalog asset, end to end', () => {
  let root: string;
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };

  beforeAll(() => {
    // A temporary repo root: the real evaluator plus one fixture kit, so the
    // committed catalog is not touched.
    root = mkdtempSync(join(tmpdir(), 'kcad-catalog-py-'));
    mkdirSync(join(root, 'scripts'));
    copyFileSync(join(repoRoot, 'scripts/evalBuild123dCatalogAsset.py'), join(root, 'scripts/evalBuild123dCatalogAsset.py'));
    write(SOURCE, fixture);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('builds a schema-valid catalog row and a low-poly GLB', async () => {
    const { asset, glb } = await buildCatalogAssetWithGlb(root, SOURCE);
    expect(CatalogAssetSchema.parse(asset)).toEqual(asset);
    expect(asset).toMatchObject({
      id: 'demo-crate', kit: 'demo-kit', category: 'prop', origin: 'base', license: 'CC0-1.0', source: SOURCE,
      triangleBudget: 300, presets: { painted: { body: '#2f6f8f', size: 'large' } },
    });
    expect(asset.params.map((p) => `${p.name}:${p.type}`)).toEqual(['body:color', 'lid:color', 'size:choice']);
    // Colour zones take the name of the colour knob that drives them.
    expect(asset.palette).toEqual([
      { name: 'body', color: '#8a5a33', parts: ['body', 'knob'], param: 'body' },
      { name: 'lid', color: '#c9a36b', parts: ['lid'], param: 'lid' },
    ]);

    // Valid GLB: magic, version, length and a triangle count that matches the row.
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(glb.byteLength);
    const triangles = glbTriangleCount(glb);
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBe(asset.stats.triangles);
    expect(triangles).toBeLessThanOrEqual(asset.triangleBudget);
    expect(asset.stats.materials).toBe(1);

    // Metres, Y up, standing on the origin: 525 mm lid, 400 + 30 + 50 mm tall.
    expect(asset.stats.sizeM).toEqual([0.525, 0.48, 0.525]);
    expect(asset.stats.minUpM).toBe(0);
    const soft = await glbTriangles(glb);
    expect(soft).toHaveLength(triangles);
    const ys = soft.flatMap((t) => t.v.map((v) => v[1]));
    expect(Math.min(...ys)).toBeCloseTo(0, 6);
    expect(Math.max(...ys)).toBeCloseTo(0.48, 6);
  }, 120_000);

  it('applies preset values as param overrides and exports a STEP file', async () => {
    const base = await evalBuild123dCatalogAsset(root, SOURCE);
    const preset = await evalBuild123dCatalogAsset(root, SOURCE, {
      params: { body: '#2f6f8f', size: 'large' }, maxTriangles: 300, step: true,
    });
    expect(preset.result.stats.sizeM).toEqual([0.84, 0.72, 0.84]);
    expect(preset.result.palette[0]).toMatchObject({ color: '#2f6f8f' });
    expect(Buffer.from(preset.glb).equals(Buffer.from(base.glb))).toBe(false);
    expect(base.step).toBeUndefined();
    expect(new TextDecoder().decode(preset.step!.subarray(0, 12))).toBe('ISO-10303-21');
  }, 120_000);

  it('is deterministic for the same source', async () => {
    const a = await evalBuild123dCatalogAsset(root, SOURCE, { step: true });
    const b = await evalBuild123dCatalogAsset(root, SOURCE, { step: true });
    expect(Buffer.from(a.glb).equals(Buffer.from(b.glb))).toBe(true);
    expect(Buffer.from(a.step!).equals(Buffer.from(b.step!))).toBe(true);
  }, 120_000);

  it('fails with the reason when meta, the budget or an override is wrong', async () => {
    write('catalog/kits/demo-kit/wrong-name.py', fixture);
    await expect(buildCatalogAssetWithGlb(root, 'catalog/kits/demo-kit/wrong-name.py'))
      .rejects.toThrow(/meta\.name 'demo-crate' must equal the file name 'wrong-name'/);
    write('catalog/kits/demo-kit/demo-crate-tight.py', fixture.replace('"demo-crate"', '"demo-crate-tight"').replace('triangle_budget=300', 'triangle_budget=20'));
    await expect(buildCatalogAssetWithGlb(root, 'catalog/kits/demo-kit/demo-crate-tight.py')).rejects.toThrow(CatalogBuildError);
    await expect(buildCatalogAssetWithGlb(root, 'catalog/kits/demo-kit/demo-crate-tight.py')).rejects.toThrow(/above triangleBudget 20/);
    await expect(evalBuild123dCatalogAsset(root, SOURCE, { params: { colour: '#ffffff' } }))
      .rejects.toThrow(/undeclared param\(s\): colour/);
    write('catalog/kits/demo-kit/no-parts.py', 'from build123d import *\nBox(1, 1, 1)\n');
    await expect(buildCatalogAssetWithGlb(root, 'catalog/kits/demo-kit/no-parts.py')).rejects.toThrow(/emitted no parts/);
  }, 120_000);
});
