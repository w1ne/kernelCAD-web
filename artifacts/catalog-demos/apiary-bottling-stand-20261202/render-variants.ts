// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/apiary/bottling-stand.kcad.ts';
const file = join(root, source);
const code = readFileSync(file, 'utf8');
await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);

const views = {
  front: { yawDeg: 0, pitchDeg: 0 },
  right: { yawDeg: 90, pitchDeg: 0 },
  top: { yawDeg: 0, pitchDeg: 90 },
  iso: { yawDeg: 35, pitchDeg: 22 },
};
const inspect = join(output, 'inspect');
mkdirSync(join(inspect, 'channels/rgb'), { recursive: true });
const triangles = await glbTriangles(glb);
for (const [view, camera] of Object.entries(views)) {
  const png = await renderTrianglesPng(triangles, { size: 512, ...camera });
  writeFileSync(join(inspect, 'channels/rgb', `${view}.png`), png);
}
writeFileSync(join(inspect, 'manifest.json'), JSON.stringify({
  renderer: 'Catalog software renderer (GLB mesh)',
  source, sourceSha256: asset.sourceSha256, pixels: 512, views,
}, null, 2) + '\n');

for (const [preset, jarHeight] of [['brightStainless', 85], ['warmHarvest', 135]] as const) {
  const values = { ...asset.presets[preset], jarHeight };
  const result = await runAndExport({
    code: sourceWithParamValues(code, values, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const failures = result.diagnostics.filter(({ severity }) => severity === 'error');
  if (failures.length > 0) throw new Error(JSON.stringify(failures));
  const variantTriangles = await glbTriangles(result.bytes);
  const png = await renderTrianglesPng(variantTriangles, { size: 512, yawDeg: 35, pitchDeg: 22, frameHeightM: 0.72 });
  writeFileSync(join(output, `${preset}.png`), png);
  console.log(JSON.stringify({ preset, values, triangles: variantTriangles.length }));
}
