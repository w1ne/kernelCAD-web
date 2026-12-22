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
const fixture = resolve('examples/interoperability/dxf-flat-3d-polyline');
const fileName = join(fixture, 'import-mounting-plate.kcad.ts');
const drawing = join(fixture, 'mounting-plate.dxf');
const video = join(output, 'demo.mp4');
const settings = { width: 1280, height: 720, secondsPerCard: 5, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 530, background: '#20343f', yawDeg: 25, pitchDeg: 49 };

async function card(title: string, lines: string[], preview?: Buffer) {
  const { width, height } = settings;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="52" y="100" font-size="24" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="52" y="235" font-size="39" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="52" y="${318 + i * 49}" font-size="25">${line}</text>`).join('')}
    </g>
  </svg>`;
  const frame = sharp(Buffer.from(svg));
  if (preview) frame.composite([{ input: preview, top: 95, left: 698 }]);
  return frame.png().toBuffer();
}

const code = await readFile(fileName, 'utf8');
const result = await buildModel({ code, fileName, scriptDir: fixture, kernel: 'occt' });
assert.deepEqual(result.diagnostics, []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const brep = body.getReplicadShape();
const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
const measurements = {
  validBrep: isValidShape(getOC(), brep.wrapped),
  solids: body.solidComponents().length,
  boundsMm: body.boundingBox(),
  boresPerCap: caps.map(face => face.clone().innerWires().length),
  outerEdgesPerCap: caps.map(face => face.outerWire().edges.length),
  volumeMm3: body.volume(),
  analyticVolumeMm3: (52 * 33 - 17 * 14 / 2 - 25 * Math.PI) * 4,
};
assert.ok(measurements.validBrep && measurements.solids === 1);
assert.deepEqual(measurements.boresPerCap, [2, 2]);
assert.deepEqual(measurements.outerEdgesPerCap, [5, 5]);
assert.ok(Math.abs(measurements.volumeMm3 - measurements.analyticVolumeMm3) < 1e-5);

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
    'await lib.fromDXF("./mounting-plate.dxf")',
    'The outline is stored as a closed 3D POLYLINE.',
    'All five vertices lie at world Z = 0.',
    'The import returns the outline and two bore profiles.',
  ]),
  card('Extrude and cut the plate', [
    '4 mm thick · Ø6 and Ø8 mm through-bores',
    'One valid 52 × 33 × 4 mm solid',
    `Measured volume ${measurements.volumeMm3.toFixed(3)} mm³`,
  ], preview),
]);

await mkdir('.tmp', { recursive: true });
const work = await mkdtemp(resolve('.tmp/dxf-flat-3d-replay-'));
try {
  await Promise.all(frames.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf', String(settings.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  const hashes = await Promise.all([drawing, fileName, import.meta.filename, video].map(async path =>
    [relative(process.cwd(), path), createHash('sha256').update(await readFile(path)).digest('hex')]));
  await writeFile(join(output, 'verification.json'), JSON.stringify({
    scope: 'Local DXF import, extrusion and OCCT B-rep validation',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sha256: Object.fromEntries(hashes),
    measurements, meshSettings, renderSettings, settings, probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
