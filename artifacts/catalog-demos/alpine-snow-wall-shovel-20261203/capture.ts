// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/alpine-expedition/snow-wall-shovel.kcad.ts';
const file = join(root, source);
const baseline = 'fd9e5713c9a9c8c4860041052b2a0a584e6e9c2f';
const original = execFileSync('git', ['show', `${baseline}:${source}`], { cwd: root, encoding: 'utf8' });
const code = readFileSync(file, 'utf8');

await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
async function exportModel(model: string) {
  const result = await runAndExport({
    code: model, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const errors = result.diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return result.bytes;
}

const highVisibility = sourceWithParamValues(code, asset.presets.highVisibility!, file);
const frames = [
  { name: 'before', model: await exportModel(original), label: 'Original · detached blade and shaft' },
  { name: 'after', model: glb, label: 'Candidate · connected blade and shaft' },
  { name: 'high-visibility', model: await exportModel(highVisibility), label: 'High visibility · local catalog export' },
];
for (const { name, model, label } of frames) {
  const triangles = await glbTriangles(model);
  writeFileSync(join(output, `${name}.png`), await renderTrianglesPng(triangles, { label }));
  console.log(`${name}: ${triangles.length} triangles`);
}

const inputArgs = frames.flatMap(({ name }, i) => [
  '-loop', '1', '-framerate', '24', '-t', i < 2 ? '5' : '4', '-i', join(output, `${name}.png`),
]);
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error', ...inputArgs,
  '-filter_complex', '[0:v][1:v]hstack[comparison];[2:v]pad=1024:512:256:0:0xeef3f8[preset];[comparison][preset]concat=n=2:v=1:a=0',
  '-threads', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
console.log(`source SHA-256: ${asset.sourceSha256}`);
