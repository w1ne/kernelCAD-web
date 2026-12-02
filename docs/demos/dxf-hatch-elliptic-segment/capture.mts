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
const fixtureDir = resolve('examples/interoperability/dxf-hatch');
const fixture = join(fixtureDir, 'hatch-elliptic-segment-plate.dxf');
const model = join(fixtureDir, 'import-hatch-elliptic-segment-plate.kcad.ts');
const invocation = 'node --import tsx docs/demos/dxf-hatch-elliptic-segment/capture.mts';
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const videoSettings = { width: 1280, height: 720, fps: 24, secondsPerCard: 5, crf: 21 };
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

const code = await readFile(model, 'utf8');
const result = await buildModel({ code, fileName: model, scriptDir: fixtureDir, kernel: 'occt' });
assert.deepEqual(result.diagnostics.filter(({ severity }) => severity === 'error'), []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const solids = body.solidComponents().length;
const brep = body.getReplicadShape();
const validBrep = isValidShape(getOC(), brep.wrapped);
const boundsMm = body.boundingBox();
const volumeMm3 = body.volume();
const analyticVolumeMm3 = (44 * 24 - 75 * (2 * Math.PI / 3 - Math.sqrt(3) / 2)) * 3;
const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
const openings = caps.map(face => face.innerWires().map(wire => ({
  boundsMm: wire.boundingBox.bounds,
  edgeTypes: wire.edges.map(edge => edge.geomType).sort(),
})));
assert.ok(validBrep && solids === 1 && openings.length === 2);
for (const cap of openings) {
  assert.equal(cap.length, 1);
  assert.deepEqual(cap[0].edgeTypes, ['BSPLINE_CURVE', 'BSPLINE_CURVE', 'LINE']);
}
assert.ok(Math.abs(volumeMm3 - analyticVolumeMm3) < 0.0005);

const mesh = brep.mesh(meshSettings);
const triangles: SoftTriangle[] = [];
for (let i = 0; i < mesh.triangles.length; i += 3) {
  const v: SoftTriangle['v'] = mesh.triangles.slice(i, i + 3).map(vertex => {
    const [x, y, z] = mesh.vertices.slice(vertex * 3, vertex * 3 + 3);
    return [x!, z!, -y!];
  });
  triangles.push({ v, color: [0.42, 0.79, 0.82] });
}
body.dispose();

async function card(yawDeg: number, pitchDeg: number, title: string, lines: string[]) {
  const preview = await renderTrianglesPng(triangles, { size: 540, yawDeg, pitchDeg, background: '#182b36' });
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${videoSettings.width}" height="${videoSettings.height}">
    <rect width="1280" height="720" fill="#10202a"/>
    <g font-family="DejaVu Sans" fill="#edf6fa">
      <text x="54" y="82" font-size="21" fill="#8fe0dc">KernelCAD · Local OCCT replay</text>
      <text x="54" y="203" font-size="36" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="54" y="${290 + i * 51}" font-size="26">${line}</text>`).join('')}
    </g>
  </svg>`;
  return sharp(Buffer.from(canvas)).composite([{ input: preview, top: 90, left: 690 }]).png().toBuffer();
}

const frames = await mkdtemp(join(output, '.frames-'));
const video = join(output, 'demo.mp4');
try {
  const cards = [
    await card(0, 90, 'Import an elliptical HATCH', [
      'lib.fromDXF(…) loads one sketch',
      'The straight chord locates both arc ends',
      'The sketch retains the exact curve',
    ]),
    await card(18, 54, 'Extrude and measure', [
      'plate.extrude(3) · 3 mm thickness',
      'One valid solid with one through-opening',
      `Measured and analytic volume ${volumeMm3.toFixed(2)} mm³`,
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
  measurements: { validBrep, solids, boundsMm, openings, volumeMm3, analyticVolumeMm3 },
  meshSettings,
  videoSettings,
  videoSha256: sha256(await readFile(video)),
  probe,
}, null, 2) + '\n');
