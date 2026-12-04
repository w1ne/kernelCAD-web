// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/industrial-plant/electrical-control-cabinet.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `3c040ea99:${source}`], {
  cwd: root,
  encoding: 'utf8',
});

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
const beforeGlb = await exportGlb(original);
const before = await glbTriangles(beforeGlb);
const after = await glbTriangles(glb);
const highVisibility = asset.presets.highVisibility;
if (!highVisibility) throw new Error('Missing highVisibility preset');
console.log('Exporting highVisibility preset with scale 0.8...');
const variant = await glbTriangles(await exportGlb(sourceWithParamValues(
  readFileSync(file, 'utf8'), { ...highVisibility, scale: 0.8 }, file,
)));

async function indicatorOnly(bytes: Uint8Array) {
  const io = new NodeIO();
  const document = await io.readBinary(bytes);
  for (const node of document.getRoot().listNodes()) {
    if (!['door-0', 'indicator-0', 'indicator-1', 'indicator-2', 'indicator-bezel-0', 'indicator-bezel-1', 'indicator-bezel-2', 'indicator-lens-0', 'indicator-lens-1', 'indicator-lens-2'].includes(node.getName())) node.dispose();
  }
  return glbTriangles(await io.writeBinary(document));
}
const closeups = await Promise.all([
  { bytes: beforeGlb, label: 'Original steel projections' },
  { bytes: glb, label: 'Corrected indicator lenses' },
].map(async ({ bytes, label }) => renderTrianglesPng(await indicatorOnly(bytes), {
  size: 512, yawDeg: 0, pitchDeg: 0, label,
})));
writeFileSync(join(output, 'indicator-closeup.png'), await sharp({
  create: { width: 1024, height: 512, channels: 3, background: '#eef3f8' },
}).composite(closeups.map((input, index) => ({ input, left: index * 512, top: 0 }))).png().toBuffer());

await Promise.all([
  { path: join(output, 'before.png'), mesh: before, label: 'Original · steel indicators' },
  { path: join(output, 'after.png'), mesh: after, label: 'Corrected · glass indicators' },
  { path: join(output, 'variant.png'), mesh: variant, label: 'High visibility preset · scale 0.80' },
].map(async ({ path, mesh, ...options }) => {
  writeFileSync(path, await renderTrianglesPng(mesh, { yawDeg: 52, pitchDeg: 24, ...options }));
}));
console.log(`${asset.sourceSha256} · ${before.length} → ${after.length}/${asset.triangleBudget} triangles · variant ${variant.length}`);
