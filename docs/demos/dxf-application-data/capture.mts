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

const example = resolve('examples/interoperability/dxf-block-elevation');
const fileName = join(example, 'import-block.kcad.ts');
const code = await readFile(fileName, 'utf8');
const drawing = await readFile(join(example, 'mounting-plate.dxf'), 'utf8');
const metadata = '102\n{PLACEMENT_NOTE\n10\n0\n20\n0\n30\n0\n102\n}\n';
const flat = drawing.replace('0\nINSERT\n', `0\nINSERT\n${metadata}`);
const raised = flat.replace('20\n50\n30\n0\n', '20\n50\n30\n5\n');
assert.notEqual(flat, drawing);
assert.notEqual(raised, flat);

const video = join(import.meta.dirname, 'demo.mp4');
const settings = { width: 1280, height: 720, secondsPerCard: 5, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 530, background: '#20343f', yawDeg: 18, pitchDeg: 56 };
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

async function card(title: string, lines: string[], preview?: Buffer) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${settings.width}" height="${settings.height}">
    <rect width="100%" height="100%" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="52" y="95" font-size="25" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="52" y="246" font-size="39" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="52" y="${322 + i * 49}" font-size="25">${line}</text>`).join('')}
    </g></svg>`;
  const frame = sharp(Buffer.from(svg));
  if (preview) frame.composite([{ input: preview, top: 100, left: 706 }]);
  return frame.png().toBuffer();
}

await mkdir('.tmp', { recursive: true });
const work = await mkdtemp(resolve('.tmp/dxf-appdata-replay-'));
try {
  const input = join(work, 'mounting-plate.dxf');
  const build = () => buildModel({ code, fileName, scriptDir: work, kernel: 'occt' });
  await writeFile(input, raised);
  let diagnostic = '';
  await assert.rejects(build, (error: unknown) => {
    if (!(error instanceof Error)) return false;
    diagnostic = error.message.split('\n')[0].replace(/^lib\.fromDXF: .*? — /, '');
    return /INSERT at line \d+: insertion point Z 5 leaves the XY plane/.test(diagnostic);
  });

  await writeFile(input, flat);
  const result = await build();
  assert.deepEqual(result.diagnostics, []);
  const shape = result.rootShape;
  assert.ok(shape instanceof OcctBackend);
  const brep = shape.getReplicadShape();
  const validBrep = isValidShape(getOC(), brep.wrapped);
  const solids = shape.solidComponents().length;
  const boundsMm = shape.boundingBox();
  const volumeMm3 = shape.volume();
  const analyticVolumeMm3 = (20 * 10 - 4 * Math.PI) * 3;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  assert.ok(validBrep && solids === 1 && near(volumeMm3, analyticVolumeMm3));
  assert.ok(boundsMm.min.every((value, i) => near(value, [100, 50, 0][i])));
  assert.ok(boundsMm.max.every((value, i) => near(value, [120, 60, 3][i])));

  const mesh = brep.mesh(meshSettings);
  const triangles: SoftTriangle[] = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const v: SoftTriangle['v'] = mesh.triangles.slice(i, i + 3).map(index => {
      const [x, y, z] = mesh.vertices.slice(index * 3, index * 3 + 3);
      return [x, z, -y]; // OCCT Z-up to the renderer's Y-up frame.
    });
    triangles.push({ v, color: [0.42, 0.79, 0.82] });
  }
  shape.dispose();

  const preview = await renderTrianglesPng(triangles, renderSettings);
  const frames = await Promise.all([
    card('Import the raised block', [
      'Application-data point (0, 0, 0)',
      'Authored INSERT (100, 50, 5) mm',
      diagnostic.split('. ')[0] + '.',
    ]),
    card('Extrude the flat block', [
      'Same application data · INSERT (100, 50, 0) mm',
      '20 × 10 × 3 mm plate · Ø4 mm through-hole',
      `Valid solid · measured volume ${volumeMm3.toFixed(3)} mm³`,
    ], preview),
  ]);
  await Promise.all(frames.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf', String(settings.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  await writeFile(join(import.meta.dirname, 'verification.json'), JSON.stringify({
    scope: 'Local lib.fromDXF and OCCT validation',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sha256: { drawing: sha256(drawing), flat: sha256(flat), raised: sha256(raised), model: sha256(code),
      capture: sha256(await readFile(import.meta.filename)), video: sha256(await readFile(video)) },
    diagnostic,
    measurements: { validBrep, solids, boundsMm, volumeMm3, analyticVolumeMm3 },
    meshSettings,
    renderSettings,
    settings,
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
