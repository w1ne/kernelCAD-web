// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/industrial-plant/cyclone-separator.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `dff1e9550af446f489302f98d0e370177dcf4b3d:${source}`], {
  cwd: root,
  encoding: 'utf8',
});

await initOcct();
const { asset, glb } = await buildCatalogAssetWithGlb(root, source);
async function exportTriangles(code: string) {
  const { bytes, diagnostics } = await runAndExport({
    code, fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: asset.triangleBudget } },
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length) throw new Error(JSON.stringify(errors));
  return glbTriangles(bytes);
}

const before = await exportTriangles(original);
const after = await glbTriangles(glb);
const weathered = asset.presets.weathered;
if (!weathered) throw new Error('Missing weathered preset');
const variant = await exportTriangles(sourceWithParamValues(
  readFileSync(file, 'utf8'), { ...weathered, scale: 0.8 }, file,
));

const temporary = mkdtempSync(join(tmpdir(), 'kcad-cyclone-demo-'));
try {
  const frames = await Promise.all([
    { path: join(output, 'before.png'), mesh: before, label: 'Original · capped side nozzle', yawDeg: -52 },
    { path: join(output, 'after.png'), mesh: after, label: 'Corrected · open rectangular duct' },
    { path: join(output, 'before-plan.png'), mesh: before, label: 'Plan · inlet points at the axis', yawDeg: 0, pitchDeg: 90 },
    { path: join(output, 'after-plan.png'), mesh: after, label: 'Plan · duct approaches along the wall', yawDeg: 0, pitchDeg: 90 },
    { path: join(temporary, 'default.png'), mesh: after, label: 'Default materials · scale 1.00', frameHeightM: 1.38 },
    { path: join(temporary, 'weathered.png'), mesh: variant, label: 'Weathered preset · scale 0.80', frameHeightM: 1.38 },
  ].map(async ({ path, mesh, ...options }) => {
    writeFileSync(path, await renderTrianglesPng(mesh, { yawDeg: 52, pitchDeg: 24, ...options }));
    return path;
  }));
  execFileSync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...frames.flatMap(path => ['-loop', '1', '-framerate', '24', '-t', '4', '-i', path]),
    '-filter_complex', '[0:v][1:v]hstack[shape];[2:v][3:v]hstack[plan];[4:v][5:v]hstack[preset];' +
      '[shape][plan][preset]concat=n=3:v=1:a=0,drawtext=font=DejaVu Sans:text=Local catalog export replay:' +
      'fontsize=19:fontcolor=0x304660:x=(w-tw)/2:y=24',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
  ]);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
console.log(`${asset.sourceSha256} · ${before.length} → ${after.length}/${asset.triangleBudget} triangles · variant ${variant.length}`);
