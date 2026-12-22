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
const example = resolve('examples/interoperability/dxf-2d-polyline-elevation');
const fileName = join(example, 'import-mounting-plate.kcad.ts');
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
const work = await mkdtemp(resolve('.tmp/dxf-2d-polyline-replay-'));
try {
  const variants = [
    { entity: 'LWPOLYLINE', marker: '38\n0\n10\n', group: 38, elevation: 6 },
    { entity: 'POLYLINE', marker: '30\n0\n70\n1\n', group: 30, elevation: -4 },
  ];
  const refusals = [];
  for (const { entity, marker, group, elevation } of variants) {
    const name = `raised-${entity.toLowerCase()}.dxf`;
    const offPlane = drawing.replace(marker, marker.replace(`${group}\n0\n`, `${group}\n${elevation}\n`));
    assert.notEqual(offPlane, drawing);
    await writeFile(join(work, name), offPlane);
    let diagnostic = '';
    await assert.rejects(() => buildModel({
      code: code.replace('mounting-plate.dxf', name), fileName, scriptDir: work, kernel: 'occt',
    }), (error: unknown) => {
      if (!(error instanceof Error)) return false;
      diagnostic = error.message.match(new RegExp(`${entity} at line \\d+: elevation ${elevation}.*XY plane\\.`))?.[0] ?? '';
      return diagnostic.length > 0;
    });
    refusals.push({ name, group, elevation, diagnostic, sha256: sha256(offPlane) });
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
  const analyticVolumeMm3 = (56 * 32 - 8 * 8 / 2 - 14 * 6 - 18 * Math.PI) * 3;
  const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
  const openingPerimetersMm = caps.map(cap => cap.innerWires()
    .map(wire => wire.edges.reduce((sum, edge) => sum + edge.length, 0)).sort((a, b) => a - b));
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
  assert.ok(validBrep && solids === 1 && near(volumeMm3, analyticVolumeMm3));
  assert.ok(boundsMm.min.every(value => near(value, 0)));
  assert.ok(boundsMm.max.every((value, i) => near(value, [56, 32, 3][i])));
  assert.equal(openingPerimetersMm.length, 2);
  for (const lengths of openingPerimetersMm) {
    assert.equal(lengths.length, 2);
    assert.ok(near(lengths[0], 6 * Math.PI) && near(lengths[1], 28 + 6 * Math.PI));
  }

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
    card('Import the mounting plate outline', [
      'lib.fromDXF("./raised-lwpolyline.dxf")',
      'LWPOLYLINE at line 19 · elevation +6 mm',
      'Import refused because the outline sits above XY.',
    ]),
    card('Import the rounded slot', [
      'lib.fromDXF("./raised-polyline.dxf")',
      'POLYLINE at line 53 · elevation −4 mm',
      'Import refused because the slot sits below XY.',
    ]),
    card('Extrude the flat profile', [
      'Reset both elevations to zero and import again.',
      'One valid 56 × 32 × 3 mm solid',
      '6 mm wide slot and Ø6 mm bore pass through',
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
    scope: 'Local DXF diagnostics and OCCT B-rep replay',
    invocation: `node --import tsx ${relative(process.cwd(), import.meta.filename)}`,
    sha256: { drawing: sha256(drawing), model: sha256(code), capture: sha256(await readFile(import.meta.filename)),
      video: sha256(await readFile(video)) },
    refusals,
    measurements: { validBrep, solids, boundsMm, openingPerimetersMm, volumeMm3, analyticVolumeMm3 },
    meshSettings,
    renderSettings,
    videoSettings,
    probe,
  }, null, 2) + '\n');
} finally {
  await rm(work, { recursive: true, force: true });
}
