// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { CatalogIndexSchema } from '../../src/shared/assets/catalogSchema';
import { join, resolve } from 'node:path';
import { renderManufacturingCatalogPreview, MANUFACTURING_PREVIEW } from './manufacturingCatalogPreview';
import { evalBuild123dCatalogAsset } from '../../src/agent/catalog/build123dCatalogAsset';
import { renderMeshScenes } from '../../src/agent/render/meshScenesRender';
import { glbTriangles } from './glbSoftwareRender';

vi.mock('../../src/agent/catalog/build123dCatalogAsset');
vi.mock('../../src/agent/render/meshScenesRender');
vi.mock('./glbSoftwareRender');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/8J0AAAAASUVORK5CYII=', 'base64');

describe('manufacturing catalog preview source/provenance', () => {
  it('uses the gallery publish preset, 4:3 frame, and no baked labels', async () => {
    const calls: unknown[] = [];
    const result = await renderManufacturingCatalogPreview('catalog/kits/standard-components/angle-bracket.kcad.ts', async input => {
      calls.push(input);
      const file = join(input.out_dir!, 'hero.png');
      writeFileSync(file, png);
      return { ok: true, images: [{ name: 'hero', path: file, description: '' }] } as never;
    });
    expect(result).toEqual(png);
    expect(MANUFACTURING_PREVIEW.width / MANUFACTURING_PREVIEW.height).toBe(4 / 3);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      file: expect.stringContaining('standard-components/angle-bracket.kcad.ts'),
      preset: 'publish', background: '#F4ECD7', width: 720, height: 540, no_mechanism_check: true,
    });
    expect(JSON.stringify(calls[0])).not.toMatch(/label|caption|watermark/);
  });
  it('renders evaluated Python GLB triangles in the publish stage with source axes and colours', async () => {
    const glb = new Uint8Array([1, 2, 3]);
    vi.mocked(evalBuild123dCatalogAsset).mockResolvedValue({ glb } as never);
    vi.mocked(glbTriangles).mockResolvedValue([{ v: [[0.001, 0.002, 0.003], [0, 0, 0], [0, 0, 0]], color: [1, 0.5, 0] }]);
    vi.mocked(renderMeshScenes).mockResolvedValue({ hero: png });
    const result = await renderManufacturingCatalogPreview('catalog/kits/standard-components/test.py');
    expect(result).toEqual(png);
    expect(evalBuild123dCatalogAsset).toHaveBeenCalledWith(expect.any(String), 'catalog/kits/standard-components/test.py');
    expect(glbTriangles).toHaveBeenCalledWith(glb);
    expect(renderMeshScenes).toHaveBeenCalledWith([{ key: 'hero', bodies: [{
      name: 'palette-0', color: '#ff8000', positions: new Float32Array([1, -3, 2, 0, -0, 0, 0, -0, 0]),
    }] }], { publish: { background: '#F4ECD7', shadow: true }, width: 720, height: 540 });
  });
  it('refuses missing hero or failed CAD verification rather than publishing a false preview', async () => {
    await expect(renderManufacturingCatalogPreview('missing.kcad.ts', async () => ({ ok: false, mechanism: 'broken', images: [], error: 'geometry failure' }) as never))
      .rejects.toThrow('geometry failure');
  });
});


describe('committed manufacturing-component catalog renders', () => {
  it('publishes source-bound 4:3 PNGs with the same neutral backdrop for all 50 components', async () => {
    const root = resolve(import.meta.dirname, '../..');
    const index = CatalogIndexSchema.parse(JSON.parse(readFileSync(join(root, 'catalog/index.json'), 'utf8')));
    const rows = index.assets.filter(row => row.kit === 'standard-components');
    expect(rows.length).toBeGreaterThanOrEqual(50);
    for (const row of rows) {
      const source = readFileSync(join(root, row.source));
      expect(createHash('sha256').update(source).digest('hex'), row.id).toBe(row.sourceSha256);
      const png = readFileSync(join(root, 'catalog/kits', row.kit, 'previews', `${row.id}.png`));
      const metadata = await sharp(png).metadata();
      expect([metadata.width, metadata.height], row.id).toEqual([720, 540]);
      const topLeft = await sharp(png).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
      expect(Array.from(topLeft), row.id).toEqual([244, 236, 215]);
    }
  }, 30_000);
});
