// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/industrial-plant/process-blower.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `a51a737a0:${source}`], { cwd: root, encoding: 'utf8' });
await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
async function exportGlb(code: string) {
  const { bytes, diagnostics } = await runAndExport({
    code, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length) throw new Error(JSON.stringify(errors));
  return bytes;
}
console.log('Exporting original and corrected catalog source...');
const before = await glbTriangles(await exportGlb(original));
const after = await glbTriangles(glb);
const highVisibility = asset.presets.highVisibility;
if (!highVisibility) throw new Error('Missing highVisibility preset');
console.log('Exporting highVisibility preset at scale 0.8...');
const variant = await glbTriangles(await exportGlb(sourceWithParamValues(
  readFileSync(file, 'utf8'), { ...highVisibility, scale: 0.8 }, file,
)));
const renders = await Promise.all([
  { mesh: before, label: 'Original · capped ports' },
  { mesh: after, label: 'Corrected · open ports' },
  { mesh: variant, label: 'High visibility · scale 0.8' },
].map(({ mesh, label }) => renderTrianglesPng(mesh, { size: 512, yawDeg: 52, pitchDeg: 24, label })));
for (const [index, name] of ['before.png', 'after.png', 'variant.png'].entries()) writeFileSync(join(output, name), renders[index]);
writeFileSync(join(output, 'comparison.png'), await sharp({
  create: { width: 1024, height: 512, channels: 3, background: '#eef3f8' },
}).composite(renders.slice(0, 2).map((input, index) => ({ input, left: index * 512, top: 0 }))).png().toBuffer());
console.log(`${asset.sourceSha256} · ${before.length} → ${after.length}/${asset.triangleBudget} triangles · variant ${variant.length}`);
