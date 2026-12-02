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
const source = 'catalog/kits/recycling-facility/infeed-hopper.kcad.ts';
const file = join(root, source);
const baseline = '6c215d7e1bcf0d39117c0bda6b1880dbe59162ab';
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

const empty = { load: 'empty' };
const outletView = { yawDeg: 8, pitchDeg: 8 };
const repairedEmpty = await exportModel(sourceWithParamValues(code, empty, file));
const frames = [
  { name: 'before', model: await exportModel(original), label: 'Original · mixed load' },
  { name: 'after', model: glb, label: 'Repaired · mixed load' },
  { name: 'before-empty', model: await exportModel(sourceWithParamValues(original, empty, file)),
    label: 'Original · wall across discharge', ...outletView },
  { name: 'after-empty', model: repairedEmpty,
    label: 'Repaired · apron crosses the outlet', ...outletView },
];
const top = await glbTriangles(repairedEmpty);
writeFileSync(join(output, 'after-empty-top.png'), await renderTrianglesPng(top, {
  yawDeg: 0, pitchDeg: 90, label: 'Repaired · empty hopper from above',
}));
for (const { name, model, ...settings } of frames) {
  const triangles = await glbTriangles(model);
  writeFileSync(join(output, `${name}.png`), await renderTrianglesPng(triangles, settings));
  console.log(`${name}: ${triangles.length} triangles`);
}

const inputArgs = frames.flatMap(({ name }, i) => [
  '-loop', '1', '-framerate', '24', '-t', i < 2 ? '4' : '5', '-i', join(output, `${name}.png`),
]);
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error', ...inputArgs,
  '-filter_complex', '[0:v][1:v]hstack[loaded];[2:v][3:v]hstack[empty];[loaded][empty]concat=n=2:v=1:a=0',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
console.log(`source SHA-256: ${asset.sourceSha256}`);
