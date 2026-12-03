// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const output = dirname(import.meta.filename);
const fixtureDir = resolve('examples/interoperability/dxf-line-elevation');
const model = join(fixtureDir, 'import-mounting-plate.kcad.ts');
const plate = await readFile(join(fixtureDir, 'mounting-plate.dxf'), 'utf8');
const code = await readFile(model, 'utf8');
const raised = plate.replace('\n31\n0\n', '\n31\n6\n');
const settings = { width: 1280, height: 720, secondsPerCard: 5, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 530, background: '#20343f', yawDeg: 25, pitchDeg: 49 };
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

async function card(title: string, lines: string[], preview?: Buffer) {
  const { width, height } = settings;
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="54" y="106" font-size="21" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="54" y="236" font-size="38" font-weight="bold">${escapeText(title)}</text>
      ${lines.map((line, i) => `<text x="54" y="${318 + i * 49}" font-size="25">${escapeText(line)}</text>`).join('')}
    </g>
  </svg>`;
  const frame = sharp(Buffer.from(canvas));
  if (preview) frame.composite([{ input: preview, top: 95, left: 698 }]);
  return frame.png().toBuffer();
}

await mkdir('.tmp', { recursive: true });
const work = await mkdtemp(resolve('.tmp/dxf-line-elevation-'));
const video = join(output, 'demo.mp4');
try {
  assert.notEqual(raised, plate);
  await writeFile(join(work, 'raised-edge.dxf'), raised);
  let refusal = '';
  await assert.rejects(() => buildModel({
    code: code.replace('mounting-plate.dxf', 'raised-edge.dxf'), fileName: model, scriptDir: work, kernel: 'occt',
  }), (error: unknown) => {
    if (!(error instanceof Error)) return false;
    refusal = error.message.match(/LINE at line 5:.*XY plane\./)?.[0] ?? '';
    return refusal.includes('Z values (0, 6)');
  });

  const result = await buildModel({ code, fileName: model, scriptDir: fixtureDir, kernel: 'occt' });
  assert.deepEqual(result.diagnostics, []);
  const body = result.rootShape;
  assert.ok(body instanceof OcctBackend);
  const brep = body.getReplicadShape();
  const validBrep = isValidShape(getOC(), brep.wrapped);
  const solids = body.solidComponents().length;
  const boundsMm = body.boundingBox();
  const volumeMm3 = body.volume();
  const analyticVolumeMm3 = (64 * 36 - 50 - 18 * Math.PI) * 3;
  const holesPerCap = brep.faces
    .filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99)
    .map(face => face.innerWires().length);
  assert.ok(validBrep && solids === 1 && Math.abs(volumeMm3 - analyticVolumeMm3) < 1e-5);
  assert.deepEqual(holesPerCap, [2, 2]);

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
    card('Import the mounting plate DXF', [
      'lib.fromDXF("./raised-edge.dxf")',
      'One endpoint is 6 mm above the neighboring edge.',
      refusal,
    ]),
    card('Import the corrected drawing', [
      'Set the endpoint back to Z = 0 in the drawing.',
      'Extrude 3 mm and cut both Ø6 mm bores.',
      'One valid 64 × 36 × 3 mm solid',
      `Measured volume ${volumeMm3.toFixed(3)} mm³`,
    ], preview),
  ]);
  await Promise.all(frames.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf',
    String(settings.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  await writeFile(join(output, 'verification.json'), JSON.stringify({
    scope: 'Local DXF diagnostic and OCCT B-rep replay',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sourceSha256: {
      dxf: sha256(plate), raisedDxf: sha256(raised), model: sha256(code), capture: sha256(await readFile(import.meta.filename)),
    },
    refusal,
    measurements: { validBrep, solids, boundsMm, holesPerCap, volumeMm3, analyticVolumeMm3 },
    meshSettings,
    renderSettings,
    settings,
    videoSha256: sha256(await readFile(video)),
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
