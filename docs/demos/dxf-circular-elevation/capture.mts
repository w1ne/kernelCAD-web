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
const fixture = resolve('examples/interoperability/dxf-circular-elevation');
const fileName = join(fixture, 'import-bearing-plate.kcad.ts');
const code = await readFile(fileName, 'utf8');
const drawing = await readFile(join(fixture, 'bearing-plate.dxf'), 'utf8');
const video = join(output, 'demo.mp4');
const settings = { width: 1280, height: 720, secondsPerCard: 4, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 530, background: '#20343f', yawDeg: 25, pitchDeg: 49 };
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

async function card(title: string, lines: string[], preview?: Buffer) {
  const { width, height } = settings;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="52" y="100" font-size="24" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="52" y="240" font-size="38" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="52" y="${323 + i * 48}" font-size="25">${line}</text>`).join('')}
    </g>
  </svg>`;
  const frame = sharp(Buffer.from(svg));
  if (preview) frame.composite([{ input: preview, top: 95, left: 698 }]);
  return frame.png().toBuffer();
}

await mkdir('.tmp', { recursive: true });
const work = await mkdtemp(resolve('.tmp/dxf-circular-replay-'));
try {
  const variants = [
    { entity: 'ARC', name: 'raised-arc.dxf', group: '30\n0\n40\n15\n', elevation: 6 },
    { entity: 'CIRCLE', name: 'raised-circle.dxf', group: '30\n0\n40\n3\n210\n', elevation: -6 },
  ];
  const refusals = [];
  for (const { entity, name, group, elevation } of variants) {
    const text = drawing.replace(group, group.replace('30\n0\n', `30\n${elevation}\n`));
    assert.notEqual(text, drawing);
    await writeFile(join(work, name), text);
    let diagnostic = '';
    await assert.rejects(() => buildModel({
      code: code.replace('bearing-plate.dxf', name), fileName, scriptDir: work, kernel: 'occt',
    }), (error: unknown) => {
      if (!(error instanceof Error)) return false;
      diagnostic = error.message.match(new RegExp(`${entity} at line \\d+:.*XY plane\\.`))?.[0] ?? '';
      return diagnostic.includes(`center Z ${elevation}`);
    });
    refusals.push({ name, diagnostic, sha256: sha256(text) });
  }

  const result = await buildModel({ code, fileName, scriptDir: fixture, kernel: 'occt' });
  assert.deepEqual(result.diagnostics, []);
  const body = result.rootShape;
  assert.ok(body instanceof OcctBackend);
  const brep = body.getReplicadShape();
  const validBrep = isValidShape(getOC(), brep.wrapped);
  const solids = body.solidComponents().length;
  const boundsMm = body.boundingBox();
  const volumeMm3 = body.volume();
  const analyticVolumeMm3 = (46 * 30 + (15 ** 2 / 2 - 2 * 3 ** 2) * Math.PI) * 3;
  const boresPerCap = brep.faces
    .filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99)
    .map(face => face.innerWires().length);
  assert.ok(validBrep && solids === 1 && Math.abs(volumeMm3 - analyticVolumeMm3) < 1e-5);
  assert.deepEqual(boresPerCap, [2, 2]);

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
    card('Import the rounded outline', [
      'lib.fromDXF("./raised-arc.dxf")',
      'The edge meets the outline in the top view, but is 6 mm higher.',
      refusals[0].diagnostic,
    ]),
    card('Import the bore circles', [
      'lib.fromDXF("./raised-circle.dxf")',
      'One bore circle sits 6 mm above the sketch plane.',
      refusals[1].diagnostic,
    ]),
    card('Extrude the corrected profile', [
      'Set both circular centers to Z = 0 in the drawing.',
      'Extrude 3 mm and cut both Ø6 mm bores.',
      'One valid 61 × 30 × 3 mm solid',
      `Measured volume ${volumeMm3.toFixed(3)} mm³`,
    ], preview),
  ]);
  await Promise.all(frames.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf', String(settings.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  await writeFile(join(output, 'verification.json'), JSON.stringify({
    scope: 'Local DXF diagnostics and OCCT B-rep replay',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sha256: { drawing: sha256(drawing), model: sha256(code), capture: sha256(await readFile(import.meta.filename)),
      video: sha256(await readFile(video)) },
    refusals,
    measurements: { validBrep, solids, boundsMm, boresPerCap, volumeMm3, analyticVolumeMm3 },
    meshSettings,
    renderSettings,
    settings,
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
