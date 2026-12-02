// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/mining/conveyor-take-up-station.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `d9c839712ef0e1e9da6fda0f5b5246f774b486b0:${source}`], {
  cwd: root, encoding: 'utf8',
});
const repaired = readFileSync(file, 'utf8');

await initOcct();
async function mesh(code: string, values: Record<string, string> = {}) {
  const result = await runAndExport({
    code: sourceWithParamValues(code, values, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 4400 } },
  });
  const errors = result.diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return glbTriangles(result.bytes);
}

for (const [name, code, label] of [
  ['before', original, 'Original · default travel'],
  ['after', repaired, 'Repaired · default travel'],
] as const) {
  const triangles = await mesh(code);
  writeFileSync(join(output, `${name}.png`), await renderTrianglesPng(triangles, { label }));
  console.log(`${name}: ${triangles.length} triangles`);
}

async function beltView(code: string, travel: string) {
  const triangles = await mesh(code, { travel, beltRubber: inspectionRubber, pulleyPaint: '#2779a3' });
  const pulleyColor: SoftTriangle['color'] = [0.15, 0.47, 0.64];
  return triangles.flatMap((triangle) => {
    const [r, g, b] = triangle.color;
    if (r < 0.3 && g > 0.4 && b > 0.6) return [triangle];
    if (r < 0.95 || g < 0.5 || b > 0.2) return [];
    // Both materials share one color knob. Tint the 1.28 m wide lagging blue
    // in the inspection view so it reads with the pulley rather than the belt.
    const touchesLaggingEdge = triangle.v.some((point) => Math.abs(Math.abs(point[2]) - 0.64) < 0.0001);
    return [touchesLaggingEdge ? { ...triangle, color: pulleyColor } : triangle];
  });
}

const inspectionRubber = '#ff9b13';
const side = { yawDeg: 0, pitchDeg: 0, frameHeightM: 8.6 };
for (const [name, code, label] of [
  ['before-join', original, 'Original · gaps at the bend pulley'],
  ['after-join', repaired, 'Repaired · continuous belt'],
] as const) {
  const full = await renderTrianglesPng(await beltView(code, 'mid'), { ...side, size: 2400 });
  const crop = await sharp(full).extract({ left: 914, top: 651, width: 240, height: 240 })
    .resize(458, 458).png().toBuffer();
  const caption = Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><text x="256" y="488" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" fill="#33445c">${label}</text></svg>`);
  await sharp({ create: { width: 512, height: 512, channels: 3, background: '#eef3f8' } })
    .composite([{ input: crop, top: 4, left: 27 }, { input: caption }])
    .png().toFile(join(output, `${name}.png`));
}

for (const travel of ['high', 'low']) {
  const triangles = await mesh(repaired, { travel, beltRubber: inspectionRubber });
  writeFileSync(join(output, `${travel}.png`), await renderTrianglesPng(triangles, {
    yawDeg: 15, pitchDeg: 10, label: `Take-up travel set to ${travel}`,
  }));
}

const frames = ['before', 'after', 'before-join', 'after-join', 'high', 'low'];
const inputs = frames.flatMap((name, i) => [
  '-loop', '1', '-framerate', '24', '-t', i < 2 ? '3' : '4', '-i', join(output, `${name}.png`),
]);
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error', ...inputs,
  '-filter_complex', '[0:v][1:v]hstack[default];[2:v][3:v]hstack[detail];[4:v][5:v]hstack[travel];[default][detail][travel]concat=n=3:v=1:a=0',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
