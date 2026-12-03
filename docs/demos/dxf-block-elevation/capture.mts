// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const output = import.meta.dirname;
const example = resolve('examples/interoperability/dxf-block-elevation');
const fileName = join(example, 'import-block.kcad.ts');
const code = await readFile(fileName, 'utf8');
const drawing = await readFile(join(example, 'mounting-plate.dxf'), 'utf8');
const video = join(output, 'demo.mp4');
const videoSettings = { width: 1280, height: 720, secondsPerCard: 4, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 540, background: '#20343f', yawDeg: 18, pitchDeg: 56 };
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

function card(title: string, lines: string[], preview?: Buffer) {
  const { width, height } = videoSettings;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#14232d"/>
  <g font-family="DejaVu Sans" fill="#ecf4f6">
    <text x="52" y="95" font-size="25" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
    <text x="52" y="246" font-size="39" font-weight="bold">${title}</text>
    ${lines.map((line, i) => `<text x="52" y="${322 + i * 48}" font-size="24">${line}</text>`).join('')}
  </g></svg>`;
  const frame = sharp(Buffer.from(svg));
  if (preview) frame.composite([{ input: preview, top: 100, left: 690 }]);
  return frame.png().toBuffer();
}

await mkdir('.tmp', { recursive: true });
const work = await mkdtemp(resolve('.tmp/dxf-block-elevation-replay-'));
try {
  const refusals = [];
  for (const name of ['raised-insert.dxf', 'raised-hole.dxf']) {
    const raised = await readFile(join(example, name), 'utf8');
    await writeFile(join(work, name), raised);
    let diagnostic = '';
    await assert.rejects(() => buildModel({
      code: code.replace('mounting-plate.dxf', name), fileName, scriptDir: work, kernel: 'occt',
    }), (error: unknown) => {
      if (!(error instanceof Error)) return false;
      diagnostic = (error.message.split('\n')[0] ?? '').replace(/^lib\.fromDXF: .*? — /, '');
      return diagnostic.length > 0;
    });
    refusals.push({ name, diagnostic, sha256: sha256(raised) });
  }

  const result = await buildModel({ code, fileName, scriptDir: example, kernel: 'occt' });
  assert.deepEqual(result.diagnostics, []);
  const body = result.rootShape;
  assert.ok(body instanceof OcctBackend);
  const brep = body.getReplicadShape();
  const validBrep = isValidShape(getOC(), brep.wrapped);
  const solids = body.solidComponents().length;
  const boundsMm = body.boundingBox();
  const volumeMm3 = body.volume();
  const analyticVolumeMm3 = (20 * 10 - 4 * Math.PI) * 3;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  assert.ok(validBrep && solids === 1 && near(volumeMm3, analyticVolumeMm3));
  assert.ok(boundsMm.min.every((value, i) => near(value, [100, 50, 0][i])));
  assert.ok(boundsMm.max.every((value, i) => near(value, [120, 60, 3][i])));

  const mesh = brep.mesh(meshSettings);
  const triangles: SoftTriangle[] = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const v: SoftTriangle['v'] = mesh.triangles.slice(i, i + 3).map(vertex => {
      const [x, y, z] = mesh.vertices.slice(vertex * 3, vertex * 3 + 3);
      return [x, z, -y]; // OCCT Z-up to the renderer's Y-up frame.
    });
    triangles.push({ v, color: [0.42, 0.79, 0.82] });
  }
  body.dispose();

  const preview = await renderTrianglesPng(triangles, renderSettings);
  const frames = await Promise.all([
    card('A raised block reference', [
      'INSERT at line 77 · insertion Z = +5 mm',
      'lib.fromDXF refuses the block reference',
      'Before: the block silently imported at Z = 0',
    ]),
    card('A raised hole inside the block', [
      'CIRCLE at line 55 · centre Z = +6 mm',
      'Block-local elevation is refused too',
      'Before: the bore flattened into the plate',
    ]),
    card('Import the flat block', [
      'INSERT Z = 0 · CIRCLE centre Z = 0',
      'One valid 20 × 10 × 3 mm plate',
      `Measured volume ${volumeMm3.toFixed(3)} mm³`,
    ], preview),
  ]);
  await Promise.all(frames.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${videoSettings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${videoSettings.fps}`, '-c:v', 'libx264', '-crf', String(videoSettings.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  await writeFile(join(output, 'verification.json'), JSON.stringify({
    scope: 'Local DXF block-elevation diagnostics and OCCT B-rep replay',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sha256: { drawing: sha256(drawing), model: sha256(code), capture: sha256(await readFile(import.meta.filename)),
      video: sha256(await readFile(video)) },
    refusals,
    measurements: { validBrep, solids, boundsMm, volumeMm3, analyticVolumeMm3 },
    meshSettings,
    renderSettings,
    videoSettings,
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
