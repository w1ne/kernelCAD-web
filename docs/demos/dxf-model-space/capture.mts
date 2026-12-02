// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { importDxfBytes } from '../../../src/kernel/import/importDxf';
import { buildModel } from '../../../src/modeling/buildModel';

const output = dirname(import.meta.filename);
const fixtureDir = resolve('examples/interoperability/dxf-model-space');
const model = join(fixtureDir, 'import-mounting-plate.kcad.ts');
const fixture = await readFile(join(fixtureDir, 'mounting-plate.dxf'));
const code = await readFile(model, 'utf8');
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const renderSettings = { size: 540, background: '#20343f' };
const views = [{ yawDeg: 0, pitchDeg: 90 }, { yawDeg: 30, pitchDeg: 43 }];
const settings = { width: 1280, height: 720, fps: 24, secondsPerCard: 5, crf: 21 };
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

const { regions, ignoredEntities } = importDxfBytes(fixture);
assert.deepEqual(regions.map(region => Math.round(region.areaMm2)), [2400, 79]);
const result = await buildModel({ code, fileName: model, scriptDir: fixtureDir, kernel: 'occt' });
assert.deepEqual(result.diagnostics, []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const brep = body.getReplicadShape();
const validBrep = isValidShape(getOC(), brep.wrapped);
const solids = body.solidComponents().length;
const boundsMm = body.boundingBox();
const volumeMm3 = body.volume();
const analyticVolumeMm3 = (60 * 40 - 25 * Math.PI) * 3;
const borePerimetersMm = brep.faces
  .filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99)
  .map(face => {
    const openings = face.innerWires();
    assert.equal(openings.length, 1);
    return openings[0].edges.reduce((length, edge) => length + edge.length, 0);
  });
assert.ok(validBrep && solids === 1 && borePerimetersMm.length === 2);
assert.ok(borePerimetersMm.every(length => Math.abs(length - 10 * Math.PI) < 1e-5));
assert.ok(Math.abs(volumeMm3 - analyticVolumeMm3) < 1e-5);

const mesh = brep.mesh(meshSettings);
const triangles: SoftTriangle[] = [];
for (let i = 0; i < mesh.triangles.length; i += 3) {
  const v = mesh.triangles.slice(i, i + 3).map((vertex): [number, number, number] => {
    const [x, y, z] = mesh.vertices.slice(vertex * 3, vertex * 3 + 3);
    return [x, z, -y]; // Convert from OCCT's Z-up frame to the software renderer's Y-up frame.
  });
  triangles.push({ v, color: [0.42, 0.79, 0.82] });
}
body.dispose();

function card(preview: Buffer, title: string, lines: string[], view: string) {
  const { width, height } = settings;
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="54" y="106" font-size="21" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="54" y="230" font-size="38" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="54" y="${318 + i * 47}" font-size="25">${line}</text>`).join('')}
      <text x="680" y="664" font-size="19" fill="#8adbd1">${view}</text>
    </g>
  </svg>`;
  return sharp(Buffer.from(canvas)).composite([{ input: preview, top: 90, left: 680 }]).png().toBuffer();
}

const work = await mkdtemp(join(output, '.capture-'));
const video = join(output, 'demo.mp4');
try {
  const [top, angled] = await Promise.all(views.map(view => renderTrianglesPng(triangles, { ...renderSettings, ...view })));
  const cards = [
    await card(top, 'Import the mounting plate', [
      'lib.fromDXF("./mounting-plate.dxf")',
      '2 model-space profiles',
      'Sheet border and title block skipped',
    ], 'Top view of the resulting plate'),
    await card(angled, 'Extrude and cut the bore', [
      '60 × 40 × 3 mm · Ø10 mm through-hole',
      'One valid OCCT solid',
      `Measured volume ${volumeMm3.toFixed(3)} mm³`,
    ], 'Angled view'),
  ];
  await Promise.all(cards.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${settings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${settings.fps}`, '-c:v', 'libx264', '-crf',
    String(settings.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30000 });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
  await writeFile(join(output, 'verification.json'), JSON.stringify({
    scope: 'Local model replay and B-rep validation',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sourceSha256: { fixture: sha256(fixture), model: sha256(code), capture: sha256(await readFile(import.meta.filename)) },
    importedAreasMm2: regions.map(region => region.areaMm2),
    ignoredEntities,
    measurements: { validBrep, solids, boundsMm, borePerimetersMm, volumeMm3, analyticVolumeMm3 },
    render: { meshSettings, renderSettings, views },
    viewSha256: { top: sha256(top), angled: sha256(angled) },
    settings,
    videoSha256: sha256(await readFile(video)),
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
