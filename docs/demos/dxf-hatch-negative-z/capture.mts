// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const output = dirname(import.meta.filename);
const fixture = resolve('examples/interoperability/dxf-hatch/hatch-negative-z-plate.dxf');
const model = resolve('examples/interoperability/dxf-hatch/import-hatch-negative-z-plate.kcad.ts');
const invocation = 'node --import tsx docs/demos/dxf-hatch-negative-z/capture.mts';
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const videoSettings = { width: 1280, height: 720, fps: 24, secondsPerCard: 5, crf: 21 };
const background = '#162d39';
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

async function card(triangles: SoftTriangle[], pitchDeg: number, title: string, lines: string[]) {
  const preview = await renderTrianglesPng(triangles, { size: 540, yawDeg: 20, pitchDeg, background });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">
    <rect width="1280" height="720" fill="#0d202a"/>
    <rect x="686" y="92" width="548" height="548" rx="8" fill="${background}"/>
    <g font-family="DejaVu Sans" fill="#edf5fa">
      <text x="54" y="72" font-size="21" fill="#72dfdd">KernelCAD · Local OCCT replay</text>
      <text x="54" y="180" font-size="39" font-weight="bold">${title}</text>
      ${lines.map((line, index) => `<text x="54" y="${266 + index * 49}" font-size="25">${line}</text>`).join('')}
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).composite([{ input: preview, top: 96, left: 690 }]).png().toBuffer();
}

const code = await readFile(model, 'utf8');
const result = await buildModel({ code, fileName: model, scriptDir: dirname(model), kernel: 'occt' });
assert.deepEqual(result.diagnostics.filter(({ severity }) => severity === 'error'), []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const solids = body.solidComponents().length;
const brep = body.getReplicadShape();
const validBrep = isValidShape(getOC(), brep.wrapped);
const boundsMm = body.boundingBox();
const volumeMm3 = body.volume();
const analyticVolumeMm3 = (800 + 31 * Math.PI) * 3;
const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
const openingsByCap = caps.map(face => face.innerWires().map(wire => wire.boundingBox.center));
assert.ok(validBrep && solids === 1 && openingsByCap.length === 2);
assert.ok(openingsByCap.every(openings => openings.length === 2));
assert.ok(Math.abs(volumeMm3 - analyticVolumeMm3) < 0.01);
const mesh = brep.mesh(meshSettings);
const triangles: SoftTriangle[] = [];
for (let i = 0; i < mesh.triangles.length; i += 3) {
  const v: SoftTriangle['v'] = mesh.triangles.slice(i, i + 3).map(vertex => {
    const [x, y, z] = mesh.vertices.slice(vertex * 3, vertex * 3 + 3);
    return [x!, z!, -y!];
  });
  triangles.push({ v, color: [0.48, 0.84, 0.88] });
}
body.dispose();

const frames = await mkdtemp(join(output, '.frames-'));
const video = join(output, 'demo.mp4');
try {
  const cards = [
    await card(triangles, 89, 'Import the DXF HATCH', [
      'lib.fromDXF(…) reads one filled profile', 'Extrusion direction (0, 0, −1)',
      'Object X becomes negative world X', 'World X bounds −60 to −10 mm',
    ]),
    await card(triangles, 42, 'Extrude and measure', [
      'plate.extrude(3) · 3 mm thickness', 'One valid solid with two through-holes',
      `Measured volume ${volumeMm3.toFixed(2)} mm³`, `Analytic volume ${analyticVolumeMm3.toFixed(2)} mm³`,
    ]),
  ];
  await Promise.all(cards.map((frame, i) => writeFile(join(frames, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${videoSettings.secondsPerCard}`,
    '-i', join(frames, '%d.png'), '-vf', `fps=${videoSettings.fps}`, '-c:v', 'libx264', '-crf',
    String(videoSettings.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video]);
} finally {
  await rm(frames, { recursive: true, force: true });
}
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
  'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
await writeFile(join(output, 'verification.json'), JSON.stringify({
  scope: 'Deterministic local model replay and B-rep validation',
  invocation,
  sourceSha256: { fixture: sha256(await readFile(fixture)), model: sha256(code), capture: sha256(await readFile(import.meta.filename)) },
  measurements: { validBrep, solids, boundsMm, openingsByCap, volumeMm3, analyticVolumeMm3 },
  meshSettings,
  videoSettings,
  videoSha256: sha256(await readFile(video)),
  probe,
}, null, 2) + '\n');
