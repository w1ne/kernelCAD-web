// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/shipyard/portable-ventilation-fan.kcad.ts';
const file = join(root, source);
const base = '5769de251b724b486f2c1cad9be9d36a2de47614';
const repaired = readFileSync(file, 'utf8');
const original = execFileSync('git', ['show', `${base}:${source}`], { cwd: root, encoding: 'utf8' });

await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
const exportGlb = async (code: string) => {
  const { bytes, diagnostics } = await runAndExport({
    code, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return bytes;
};
const baseMesh = await glbTriangles(await exportGlb(original));
const defaultMesh = await glbTriangles(glb);
const palette = asset.presets['fresh-coat'];
if (!palette) throw new Error('missing fresh-coat preset');
const variant = sourceWithParamValues(repaired, { ...palette, scale: 0.85 }, file);
const variantMesh = await glbTriangles(await exportGlb(variant));
console.log(`Original: ${baseMesh.length}; corrected: ${defaultMesh.length}; preset: ${variantMesh.length} triangles`);

for (const { name, mesh, yawDeg, pitchDeg, label, frameHeightM } of [
  { name: 'before', mesh: baseMesh, yawDeg: 35, pitchDeg: 22, label: 'Original · solid face plate · 1180 mm wide' },
  { name: 'after', mesh: defaultMesh, yawDeg: 35, pitchDeg: 22, label: 'Corrected · open duct · 490 mm frame' },
  { name: 'front', mesh: defaultMesh, yawDeg: 0, pitchDeg: 0, frameHeightM: 0.60, label: 'Front · default finish and scale 1.00' },
  { name: 'rear', mesh: defaultMesh, yawDeg: 155, pitchDeg: 12, label: 'Rear · motor supported inside the duct' },
  { name: 'front-preset', mesh: variantMesh, yawDeg: 0, pitchDeg: 0, frameHeightM: 0.60, label: 'Front · fresh-coat preset · scale 0.85' },
]) {
  const png = await renderTrianglesPng(mesh, { yawDeg, pitchDeg, label, frameHeightM });
  writeFileSync(join(output, `${name}.png`), png);
}

const inputs = ['before', 'after', 'front', 'rear', 'front-preset'].flatMap((name) => [
  '-loop', '1', '-framerate', '24', '-t', '4', '-i', join(output, `${name}.png`),
]);
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error', ...inputs,
  '-filter_complex', '[2:v]split[front][default];[0:v][1:v]hstack[comparison];[front][3:v]hstack[detail];[default][4:v]hstack[preset];[comparison][detail][preset]concat=n=3:v=1:a=0',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
