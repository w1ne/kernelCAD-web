// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getOC, measureArea } from 'replicad';
import sharp from 'sharp';
import { renderTrianglesPng, type SoftTriangle } from '../../../scripts/lib/glbSoftwareRender';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';

const directory = dirname(fileURLToPath(import.meta.url));
const resolution = { width: 1280, height: 720 };
const meshSettings = { tolerance: 0.02, angularTolerance: 0.15 };
const background = '#172d3a';

async function build(code: string): Promise<OcctBackend> {
  const model = await buildModel({ code, fileName: 'elbow.kcad.ts' });
  assert.deepEqual(model.diagnostics.filter((entry) => entry.severity === 'error'), []);
  assert.ok(model.rootShape instanceof OcctBackend);
  return model.rootShape;
}

function render(body: OcctBackend, yawDeg: number, pitchDeg: number): Promise<Buffer> {
  const mesh = body.getReplicadShape().mesh(meshSettings);
  const triangles: SoftTriangle[] = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const v: SoftTriangle['v'] = mesh.triangles.slice(i, i + 3).map((vertex) => {
      const [x, y, z] = mesh.vertices.slice(vertex * 3, vertex * 3 + 3);
      return [x!, z!, -y!];
    });
    triangles.push({ v, color: [0.48, 0.84, 0.88] });
  }
  return renderTrianglesPng(triangles, { size: 540, yawDeg, pitchDeg, background });
}

async function card(title: string, lines: string[], preview: Buffer): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">
    <rect width="1280" height="720" fill="#0d202a"/>
    <rect x="680" y="100" width="548" height="548" rx="8" fill="${background}"/>
    <g font-family="DejaVu Sans" fill="#edf5fa">
      <text x="56" y="65" font-size="19" fill="#72dfdd">KernelCAD · Local OCCT workflow</text>
      <text x="56" y="151" font-size="35" font-weight="bold">${title}</text>
      ${lines.map((line, index) => `<text x="56" y="${243 + index * 48}" font-size="24">${line}</text>`).join('')}
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).composite([{ input: preview, left: 684, top: 104 }]).png().toBuffer();
}

const source = await readFile(join(directory, 'elbow.kcad.ts'), 'utf8');
const profile = await build(source.slice(0, source.lastIndexOf('return ')) + 'return section.extrude(0.5);');
const elbow = await build(source);
const volume = elbow.volume();
const expected = 7 * Math.PI * (48 + 3 * Math.PI);
const brep = elbow.getReplicadShape();
assert.ok(isValidShape(getOC(), brep.wrapped));
assert.equal(elbow.solidComponents().length, 1);
assert.ok(Math.abs(volume / expected - 1) < 0.005);
const ends = brep.faces.filter((face) => face.geomType === 'PLANE').map((face) => ({
  sectionAreaMm2: measureArea(face),
  openings: face.innerWires().length,
}));
assert.equal(ends.length, 2);
assert.ok(ends.every((end) => end.openings === 1 && Math.abs(end.sectionAreaMm2 - 7 * Math.PI) < 1e-6));

const frameDirectory = await mkdtemp(join(tmpdir(), 'kcad-hollow-sweep-'));
const duration = [4, 4, 4];
const video = join(directory, 'demo.mp4');
try {
  const frames = await Promise.all([
    card('Cut the bore in the section', ['await outer.subtract(bore)', 'Outer diameter 8 mm', 'Bore diameter 6 mm', 'Wall thickness 1 mm'], await render(profile, 0, 68)),
    card('Sweep the annular region', ['section.sweep(rail, { bendRadius: 6 })', 'Two 30 mm legs', '6 mm centreline radius', 'The bore follows the bend'], await render(elbow, 145, 22)),
    card('Check the elbow', ['One valid B-rep solid', 'One opening at each end', `Measured volume ${volume.toFixed(2)} mm³`, `Analytic volume ${expected.toFixed(2)} mm³`], await render(elbow, 107, 18)),
  ]);
  const inputs = [];
  for (const [index, frame] of frames.entries()) {
    const path = join(frameDirectory, `${index}.png`);
    await writeFile(path, frame);
    inputs.push('-loop', '1', '-framerate', '24', '-t', String(duration[index]), '-i', path);
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', 'concat=n=3:v=1:a=0',
    '-r', '24', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video]);
} finally {
  await rm(frameDirectory, { recursive: true, force: true });
  profile.dispose();
  elbow.dispose();
}

const result = {
  scope: 'Deterministic local model replay and rendered tessellation.',
  invocation: 'node --import tsx docs/demos/sweep-hollow-profile/capture-demo.mts',
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  measurements: { validBrep: true, solids: 1, ends, volumeMm3: volume, analyticVolumeMm3: expected },
  meshSettings,
  settings: { ...resolution, fps: 24, durationSeconds: 12, codec: 'H.264', pixelFormat: 'yuv420p' },
  videoSha256: createHash('sha256').update(await readFile(video)).digest('hex'),
};
await writeFile(join(directory, 'verification.json'), `${JSON.stringify(result, null, 2)}\n`);
