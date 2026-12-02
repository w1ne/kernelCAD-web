// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { getOC } from 'replicad';
import sharp from 'sharp';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const output = dirname(import.meta.filename);
const fixtureDir = resolve('examples/interoperability/dxf-hatch');
const fixture = join(fixtureDir, 'hatch-spline-weight-plate.dxf');
const model = join(fixtureDir, 'import-hatch-spline-weight-plate.kcad.ts');
const invocation = 'PW_CDP_URL=<existing Chrome endpoint> node --import tsx docs/demos/dxf-hatch-spline-weight-defaults/capture.mts';
const renderSettings = ['--width', '560', '--height', '560', '--no-watermark', '--screenshot-timeout', '12000'];
const videoSettings = { width: 1280, height: 720, fps: 24, secondsPerCard: 5, crf: 21 };
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const cdpUrl = process.env.PW_CDP_URL;
assert.ok(cdpUrl, 'Set PW_CDP_URL to an already-running Chrome CDP endpoint.');
const browserStatus = await fetch(new URL('/json/version', cdpUrl), { signal: AbortSignal.timeout(3000) });
assert.ok(browserStatus.ok && (await browserStatus.json()).webSocketDebuggerUrl, 'Chrome CDP is unavailable.');

const code = await readFile(model, 'utf8');
const result = await buildModel({ code, fileName: model, scriptDir: fixtureDir, kernel: 'occt' });
assert.deepEqual(result.diagnostics, []);
const body = result.rootShape;
assert.ok(body instanceof OcctBackend);
const brep = body.getReplicadShape();
const validBrep = isValidShape(getOC(), brep.wrapped);
const solids = body.solidComponents().length;
const boundsMm = body.boundingBox();
const volumeMm3 = body.volume();
const analyticVolumeMm3 = (40 * 28 - 36 * Math.PI) * 3;
const caps = brep.faces.filter(face => face.geomType === 'PLANE' && Math.abs(face.normalAt().z) > 0.99);
const openingsPerCap = caps.map(face => face.innerWires().map(wire => ({
  edgeTypes: wire.edges.map(edge => edge.geomType).sort(),
  arcLengthMm: wire.edges.find(edge => edge.geomType === 'BSPLINE_CURVE')?.length,
})));
assert.ok(validBrep && solids === 1 && openingsPerCap.length === 2);
for (const openings of openingsPerCap) {
  assert.equal(openings.length, 1);
  assert.deepEqual(openings[0].edgeTypes, ['BSPLINE_CURVE', 'LINE', 'LINE']);
  assert.ok(Math.abs((openings[0].arcLengthMm ?? 0) - 6 * Math.PI) < 1e-5);
}
assert.ok(Math.abs(volumeMm3 - analyticVolumeMm3) < 0.00005);
body.dispose();

async function card(preview: string, title: string, lines: string[]): Promise<Buffer> {
  const { width, height } = videoSettings;
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#14232d"/>
    <g font-family="DejaVu Sans" fill="#ecf4f6">
      <text x="54" y="106" font-size="21" fill="#8adbd1">KernelCAD · Local OCCT replay</text>
      <text x="54" y="231" font-size="39" font-weight="bold">${title}</text>
      ${lines.map((line, i) => `<text x="54" y="${320 + i * 49}" font-size="25">${line}</text>`).join('')}
    </g>
  </svg>`;
  return sharp(Buffer.from(canvas)).composite([{ input: preview, top: 80, left: 664 }]).png().toBuffer();
}

const work = await mkdtemp(join(output, '.capture-'));
const inspect = join(work, 'inspect');
const video = join(output, 'demo.mp4');
let renderViews: string[];
try {
  execFileSync(process.execPath, ['dist/cli/index.js', 'render', 'inspect', model, inspect, ...renderSettings],
    { timeout: 65000, stdio: 'inherit' });
  const manifest = JSON.parse(await readFile(join(inspect, 'manifest.json'), 'utf8'));
  renderViews = manifest.views;
  assert.deepEqual(renderViews, ['front', 'right', 'top', 'iso']);
  const frameDir = join(inspect, 'channels', 'rgb');
  const cards = [
    await card(join(frameDir, 'top.png'), 'Import the DXF HATCH', [
      'lib.fromDXF(…) loads one sketch',
      'End weights default to 1',
      'The middle weight stays at √½',
    ]),
    await card(join(frameDir, 'iso.png'), 'Extrude and measure', [
      'plate.extrude(3) · 3 mm thickness',
      'One valid solid · 12 mm radius cutout',
      `Measured volume ${volumeMm3.toFixed(3)} mm³`,
    ]),
  ];
  await Promise.all(cards.map((frame, i) => writeFile(join(work, `${i}.png`), frame)));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', `1/${videoSettings.secondsPerCard}`,
    '-i', join(work, '%d.png'), '-vf', `fps=${videoSettings.fps}`, '-c:v', 'libx264', '-crf',
    String(videoSettings.crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { timeout: 30000 });
} finally {
  await rm(work, { recursive: true, force: true });
}

const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
  'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration', '-of', 'json', video], { encoding: 'utf8' }));
await writeFile(join(output, 'verification.json'), JSON.stringify({
  scope: 'Deterministic local model replay and B-rep validation',
  invocation,
  sourceSha256: { fixture: sha256(await readFile(fixture)), model: sha256(code), capture: sha256(await readFile(import.meta.filename)) },
  measurements: { validBrep, solids, boundsMm, openingsPerCap, volumeMm3, analyticVolumeMm3 },
  render: { command: ['node', 'dist/cli/index.js', 'render', 'inspect', relative(process.cwd(), model), '<temporary output>', ...renderSettings], views: renderViews },
  videoSettings,
  videoSha256: sha256(await readFile(video)),
  probe,
}, null, 2) + '\n');
