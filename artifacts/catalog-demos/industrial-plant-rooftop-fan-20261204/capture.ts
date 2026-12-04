// SPDX-License-Identifier: MIT
// Local source exports and software-rendered evidence; no airflow simulation.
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
const source = 'catalog/kits/industrial-plant/rooftop-air-handler.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `931e50920:${source}`], { cwd: root, encoding: 'utf8' });
await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
async function exportGlb(code: string) {
  const { bytes, diagnostics } = await runAndExport({ code, fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } } });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length) throw new Error(JSON.stringify(errors));
  return bytes;
}
console.log('Exporting original and corrected rooftop air handler...');
const before = await exportGlb(original);
const variant = await exportGlb(sourceWithParamValues(readFileSync(file, 'utf8'), {
  scale: 0.8, steel: '#c4ccd0', fanHardware: '#20282d',
}, file));
const closeups = await Promise.all([
  { bytes: before, label: 'Original: vertical discs' },
  { bytes: glb, label: 'Corrected: roof fans' },
].map(async ({ bytes, label }) => renderTrianglesPng(await glbTriangles(bytes), { size: 512, yawDeg: 52, pitchDeg: 24, label })));
writeFileSync(join(output, 'comparison.png'), await sharp({
  create: { width: 1024, height: 512, channels: 3, background: '#eef3f8' },
}).composite(closeups.map((input, i) => ({ input, left: i * 512, top: 0 }))).png().toBuffer());
for (const [name, bytes, label] of [
  ['before.png', before, 'Original air handler'],
  ['after.png', glb, 'Corrected air handler'],
  ['variant.png', variant, 'Air handler, scale 0.8'],
] as const) {
  writeFileSync(join(output, name), await renderTrianglesPng(await glbTriangles(bytes), { yawDeg: 52, pitchDeg: 24, label }));
}
console.log(`Source ${asset.sourceSha256}; ${asset.stats.triangles}/${asset.triangleBudget} triangles. Local exports complete.`);
