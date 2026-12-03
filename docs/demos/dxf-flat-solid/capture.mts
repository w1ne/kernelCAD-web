// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const example = resolve('examples/interoperability/dxf-flat-solid');
const drawing = join(example, 'mounting-plate.dxf');
const model = join(example, 'import-mounting-plate.kcad.ts');
const video = join(import.meta.dirname, 'demo.mp4');
const settings = { width: 1280, height: 720, secondsPerCard: 5, fps: 24, crf: 21 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 540, background: '#142532' };

const result = await buildModel({ code: await readFile(model, 'utf8'), fileName: model, scriptDir: example, kernel: 'occt' });
assert.deepEqual(result.diagnostics, []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const brep = body.getReplicadShape();
const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
const measurements = {
  validBrep: isValidShape(getOC(), brep.wrapped),
  solids: body.solidComponents().length,
  boundsMm: body.boundingBox(),
  outerEdgesPerCap: caps.map(face => face.clone().outerWire().edges.length),
  boreDiametersMmPerCap: caps.map(face => face.innerWires()
    .map(wire => wire.edges.reduce((sum, edge) => sum + edge.length, 0) / Math.PI)
    .sort((a, b) => a - b)),
  volumeMm3: body.volume(),
  analyticVolumeMm3: (670 - 25 * Math.PI) * 4,
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
assert.ok(measurements.validBrep && measurements.solids === 1);
assert.deepEqual(measurements.outerEdgesPerCap, [4, 4]);
assert.ok(measurements.boreDiametersMmPerCap.every(ds => ds.length === 2 && near(ds[0], 6) && near(ds[1], 8)));
assert.ok(measurements.boundsMm.min.every((x, i) => near(x, [-45, 4, 0][i])));
assert.ok(measurements.boundsMm.max.every((x, i) => near(x, [-5, 24, 4][i])));
assert.ok(near(measurements.volumeMm3, measurements.analyticVolumeMm3));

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

const cards = [
  { view: { yawDeg: 0, pitchDeg: 90 }, title: 'Import the DXF profiles', lines: [
    'await lib.fromDXF("./mounting-plate.dxf")',
    'DXF SOLID outline and two bore circles',
    '−Z places the trapezoid in negative X',
  ] },
  { view: { yawDeg: 23, pitchDeg: 48 }, title: 'Extrude and cut the bores', lines: [
    '40 × 20 × 4 mm · Ø6 and Ø8 mm bores',
    `One valid solid · ${measurements.volumeMm3.toFixed(3)} mm³`,
  ] },
];
const work = await mkdtemp(join(import.meta.dirname, '.capture-'));
try {
  for (const [index, { view, title, lines }] of cards.entries()) {
    const preview = await renderTrianglesPng(triangles, { ...renderSettings, ...view });
    const { width, height } = settings;
    const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="#142532"/>
      <g font-family="DejaVu Sans" fill="#eef5f7">
        <text x="54" y="100" font-size="24" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
        <text x="54" y="242" font-size="39" font-weight="bold">${title}</text>
        ${lines.map((line, i) => `<text x="54" y="${318 + i * 48}" font-size="25">${line}</text>`).join('')}
      </g>
    </svg>`;
    await sharp(Buffer.from(card)).composite([{ input: preview, top: 90, left: 700 }]).png().toFile(join(work, `${index}.png`));
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf', String(settings.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30_000 });
} finally {
  await rm(work, { recursive: true, force: true });
}

const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
  'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
const hashes = await Promise.all([drawing, model, import.meta.filename, video].map(async file =>
  [relative(process.cwd(), file), createHash('sha256').update(await readFile(file)).digest('hex')]));
await writeFile(join(import.meta.dirname, 'verification.json'), JSON.stringify({
  scope: 'Local lib.fromDXF, extrusion, software render, and OCCT B-rep validation',
  invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
  sha256: Object.fromEntries(hashes),
  measurements, meshSettings, renderSettings, views: cards.map(card => card.view), settings, probe,
}, null, 2) + '\n');
