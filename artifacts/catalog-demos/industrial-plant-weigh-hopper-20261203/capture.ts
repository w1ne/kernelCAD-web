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
const source = 'catalog/kits/industrial-plant/weigh-hopper.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `01892e49734bb2dbb55d1eaf4348a04dab07dfa4:${source}`], {
  cwd: root,
  encoding: 'utf8',
});

await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
const exportGlb = async (code: string) => {
  const { bytes, diagnostics } = await runAndExport({
    code, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return glbTriangles(bytes);
};
const before = await exportGlb(original);
const after = await glbTriangles(glb);
const palette = asset.presets.weathered;
if (!palette) throw new Error('Missing weathered preset');
const edit = sourceWithParamValues(readFileSync(file, 'utf8'), { ...palette, scale: 0.8 }, file);
const variant = await exportGlb(edit);

for (const { name, mesh, ...options } of [
  { name: 'before', mesh: before, label: 'Original · solid cap' },
  { name: 'after', mesh: after, label: 'Corrected · open receiving mouth' },
  { name: 'cavity', mesh: after, pitchDeg: 66, label: 'Tapered cavity · closed blade at the bottom' },
  { name: 'outlet', mesh: after, yawDeg: -28, pitchDeg: -24, label: 'Raised outlet · four load-cell mounts' },
  { name: 'default', mesh: after, pitchDeg: 23, frameHeightM: 0.95, label: 'Default materials · scale 1.00' },
  { name: 'weathered', mesh: variant, pitchDeg: 23, frameHeightM: 0.95, label: 'weathered preset · scale 0.80' },
]) {
  writeFileSync(join(output, `${name}.png`), await renderTrianglesPng(mesh, options));
}

const frames = ['before', 'after', 'cavity', 'outlet', 'default', 'weathered'];
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error',
  ...frames.flatMap((name) => ['-loop', '1', '-framerate', '24', '-t', '4', '-i', join(output, `${name}.png`)]),
  '-filter_complex', '[0:v][1:v]hstack[comparison];[2:v][3:v]hstack[details];[4:v][5:v]hstack[edit];[comparison][details][edit]concat=n=3:v=1:a=0',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
console.log(`${asset.sourceSha256} · ${before.length} → ${after.length}/${asset.triangleBudget} triangles · variant ${variant.length}`);
