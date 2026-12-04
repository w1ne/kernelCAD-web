// SPDX-License-Identifier: MIT
// Local source exports and software-rendered evidence; no capacity, pressure, code-compliance or structural-load claim.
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
const source = 'catalog/kits/industrial-plant/vertical-storage-tank.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `47314bc75:${source}`], { cwd: root, encoding: 'utf8' });
await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
async function exportGlb(code: string) {
  const { bytes, diagnostics } = await runAndExport({ code, fileName: basename(file), scriptDir: dirname(file),
    format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } } });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length) throw new Error(JSON.stringify(errors));
  return bytes;
}
console.log('Exporting original and corrected vertical storage tank...');
const before = await exportGlb(original);
const variant = await exportGlb(sourceWithParamValues(readFileSync(file, 'utf8'), {
  scale: 0.8, steel: '#575851', safetyPaint: '#9e722f',
}, file));
const closeups = await Promise.all([
  { bytes: before, label: 'Original: detached ladder' },
  { bytes: glb, label: 'Corrected: bracketed caged ladder, cone roof' },
].map(async ({ bytes, label }) => renderTrianglesPng(await glbTriangles(bytes), { size: 512, yawDeg: 52, pitchDeg: 24, label })));
writeFileSync(join(output, 'comparison.png'), await sharp({
  create: { width: 1024, height: 512, channels: 3, background: '#eef3f8' },
}).composite(closeups.map((input, i) => ({ input, left: i * 512, top: 0 }))).png().toBuffer());
for (const [name, bytes, label] of [
  ['before.png', before, 'Original vertical storage tank'],
  ['after.png', glb, 'Corrected vertical storage tank'],
  ['variant.png', variant, 'Vertical storage tank, scale 0.8, weathered'],
] as const) {
  writeFileSync(join(output, name), await renderTrianglesPng(await glbTriangles(bytes), { yawDeg: 52, pitchDeg: 24, label }));
}
console.log(`Source ${asset.sourceSha256}; ${asset.stats.triangles}/${asset.triangleBudget} triangles. Local exports complete.`);
