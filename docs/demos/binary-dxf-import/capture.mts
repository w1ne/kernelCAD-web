// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Replays the binary DXF example through local KernelCAD + OCCT, then renders
// the resulting mesh into a short MP4. No browser or GPU context is used.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { isTopologicallyValid } from '../../../src/kernel/backends/occt/edgeFeatureValidity';
import { buildModel } from '../../../src/modeling/buildModel';
import { loadScriptFeatures } from '../../../scripts/lib/scriptLoader';
import { meshFeaturesPerFeature, type FeatureMesh } from '../../../src/modeling/capture/featureMeshing';

const OUTPUT = resolve('docs/demos/binary-dxf-import');
const MODEL = resolve('examples/interoperability/dxf-binary/import-round-plate.kcad.ts');
const DXF = resolve('examples/interoperability/dxf-binary/round-plate.dxf');
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 12;
const INVOCATION = 'timeout 180s npx tsx docs/demos/binary-dxf-import/capture.mts';
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

interface Triangle {
  points: Array<{ x: number; y: number; depth: number }>;
  color: [number, number, number];
}

function renderMesh(mesh: FeatureMesh, azimuth: number, bounds: { min: number[]; max: number[] }): Buffer {
  const triangles: Triangle[] = [];
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  const zBuffer = new Float32Array(WIDTH * HEIGHT);
  zBuffer.fill(Number.NEGATIVE_INFINITY);
  const elevation = 0.58;
  const cosAz = Math.cos(azimuth);
  const sinAz = Math.sin(azimuth);
  const center = bounds.min.map((value, index) => (value + bounds.max[index]!) / 2);
  const maxSpan = Math.max(...bounds.max.map((value, index) => value - bounds.min[index]!));
  const scale = 590 / Math.max(1, maxSpan * 1.65);
  const light: [number, number, number] = [-0.35, -0.45, 0.82];
  const lightLength = Math.hypot(...light);
  const project = (point: [number, number, number]) => {
    const x = point[0] - center[0]!;
    const y = point[1] - center[1]!;
    const z = point[2] - center[2]!;
    const rotatedX = cosAz * x - sinAz * y;
    const rotatedY = sinAz * x + cosAz * y;
    return {
      x: 430 + scale * rotatedX,
      y: 418 - scale * (rotatedY * Math.sin(elevation) - z * Math.cos(elevation)),
      depth: rotatedY * Math.cos(elevation) + z * Math.sin(elevation),
    };
  };

  for (const face of mesh.faces) {
    let nx = face.plane?.normal[0] ?? 0;
    let ny = face.plane?.normal[1] ?? 0;
    let nz = face.plane?.normal[2] ?? 0;
    if (!face.plane) {
      const count = Math.floor(face.normals.length / 3);
      for (let vertex = 0; vertex < count; vertex++) {
        nx += face.normals[vertex * 3] ?? 0;
        ny += face.normals[vertex * 3 + 1] ?? 0;
        nz += face.normals[vertex * 3 + 2] ?? 0;
      }
    }
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    const brightness = 0.54 + 0.46 * Math.max(0, (nx * light[0] + ny * light[1] + nz * light[2]) / (normalLength * lightLength));
    for (let index = 0; index + 2 < face.indices.length; index += 3) {
      const vertices = [face.indices[index]!, face.indices[index + 1]!, face.indices[index + 2]!];
      const points = vertices.map((vertex) => project([
        face.vertices[vertex * 3]!, face.vertices[vertex * 3 + 1]!, face.vertices[vertex * 3 + 2]!,
      ]));
      triangles.push({
        points,
        color: [68, 183, 215].map((channel) => Math.round(channel * brightness)) as [number, number, number],
      });
    }
  }

  for (const triangle of triangles) {
    const [a, b, c] = triangle.points as [typeof triangle.points[number], typeof triangle.points[number], typeof triangle.points[number]];
    const edge = (p: typeof a, q: typeof a, x: number, y: number) => (x - p.x) * (q.y - p.y) - (y - p.y) * (q.x - p.x);
    const area = edge(a, b, c.x, c.y);
    if (Math.abs(area) < 0.001) continue;
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(WIDTH - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(HEIGHT - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const wa = edge(b, c, px, py) / area;
        const wb = edge(c, a, px, py) / area;
        const wc = edge(a, b, px, py) / area;
        if (wa < -0.0001 || wb < -0.0001 || wc < -0.0001) continue;
        const depth = wa * a.depth + wb * b.depth + wc * c.depth;
        const offset = y * WIDTH + x;
        if (depth <= zBuffer[offset]!) continue;
        zBuffer[offset] = depth;
        const byte = offset * 4;
        pixels[byte] = triangle.color[0];
        pixels[byte + 1] = triangle.color[1];
        pixels[byte + 2] = triangle.color[2];
        pixels[byte + 3] = 255;
      }
    }
  }
  return pixels;
}

function frameSvg(stage: number, volume: number, valid: boolean): string {
  const stageTitle = stage === 0 ? 'Decode the binary pairs' : stage === 1 ? 'Build the plate profile' : 'Extrude and cut the hole';
  const code = [
    'const [outline, hole] =',
    "  await lib.fromDXF('./round-plate.dxf');",
    'const plate = outline.extrude(2);',
    'return plate.subtract(hole.extrude(2));',
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#0b1320"/><stop offset="1" stop-color="#131e2c"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#bg)"/><path d="M0 84H1280" stroke="#26374a"/>
    <text x="48" y="53" fill="#e6edf5" font-family="Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="2">KERNELCAD / INTEROPERABILITY</text>
    <text x="48" y="124" fill="#62d1eb" font-family="Arial,sans-serif" font-size="13" font-weight="700" letter-spacing="2">BINARY DXF · LOCAL OCCT REPLAY</text>
    <text x="48" y="169" fill="#f4f7fb" font-family="Arial,sans-serif" font-size="34" font-weight="650">${stageTitle}</text>
    <rect x="798" y="105" width="434" height="469" rx="14" fill="#111c29" stroke="#2a3b4f"/>
    <text x="832" y="151" fill="#62d1eb" font-family="Arial,sans-serif" font-size="12" font-weight="700" letter-spacing="1.5">EXISTING GENERIC API</text>
    ${code.map((line, index) => `<text x="832" y="${202 + index * 36}" fill="#dbe7f2" font-family="monospace" font-size="13">${line.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</text>`).join('')}
    <path d="M832 348H1198" stroke="#344558"/>
    <text x="832" y="387" fill="#9eafc2" font-family="Arial,sans-serif" font-size="13">DXF HEADER</text>
    <text x="832" y="415" fill="#f3f6fa" font-family="monospace" font-size="16">$INSUNITS = 4 · millimetres</text>
    <text x="832" y="461" fill="#9eafc2" font-family="Arial,sans-serif" font-size="13">MEASURED B-REP</text>
    <text x="832" y="489" fill="#63c8e4" font-family="monospace" font-size="18">${volume.toFixed(3)} mm³</text>
    <circle cx="841" cy="531" r="6" fill="${valid ? '#70d6ad' : '#f87171'}"/>
    <text x="859" y="536" fill="#c9e8dc" font-family="monospace" font-size="13">${valid ? 'VALID SOLID · LOCAL CHECK' : 'B-REP CHECK FAILED'}</text>
    <text x="48" y="670" fill="#9eafc2" font-family="monospace" font-size="14">30 × 20 mm plate · Ø6 mm through-hole · 2 mm extrusion</text>
    <text x="48" y="696" fill="#718397" font-family="Arial,sans-serif" font-size="12">Local replay + B-rep validation only · no deployed behavior, simulation, or hardware acceptance.</text>
  </svg>`;
}

async function main(): Promise<void> {
  mkdirSync(OUTPUT, { recursive: true });
  const frames = mkdtempSync(join(tmpdir(), 'kernelcad-binary-dxf-demo-'));
  try {
    await initOcct();
    const code = readFileSync(MODEL, 'utf8');
    const model = await buildModel({ fileName: MODEL, code, scriptDir: dirname(MODEL), kernel: 'occt' });
    const errors = model.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    if (errors.length || !model.tailShape) throw new Error(`Local OCCT build failed: ${JSON.stringify(errors)}`);
    const wrapped = (model.tailShape as unknown as { getReplicadShape(): { wrapped: unknown } }).getReplicadShape().wrapped;
    const bounds = model.tailShape.boundingBox();
    const volumeMm3 = model.tailShape.volume();
    const valid = isTopologicallyValid(wrapped);
    const expectedVolume = (30 * 20 - Math.PI * 3 ** 2) * 2;
    if (!valid || Math.abs(volumeMm3 - expectedVolume) > 1e-5) {
      throw new Error(`Unexpected result: valid=${valid}, volume=${volumeMm3}, expected=${expectedVolume}`);
    }

    const loaded = await loadScriptFeatures(MODEL);
    const meshed = await meshFeaturesPerFeature(loaded.features.map((feature) => feature.record), loaded.paramTable, loaded.session);
    if (meshed.failedFeatureIds.length) throw new Error(`Demo meshing failed: ${meshed.failedFeatureIds.join(', ')}`);
    const finalMesh = meshed.features.at(-1);
    if (!finalMesh) throw new Error('The example did not produce a final meshed result');

    const verification = {
      checkedAt: new Date().toISOString(),
      source: 'examples/interoperability/dxf-binary/import-round-plate.kcad.ts',
      inputDxf: 'examples/interoperability/dxf-binary/round-plate.dxf',
      sourceSha256: {
        model: sha256(MODEL),
        dxf: sha256(DXF),
        fixtureGenerator: sha256(resolve('examples/interoperability/dxf-binary/make-fixture.mjs')),
        decoder: sha256(resolve('src/kernel/import/dxfBinary.ts')),
        profileImporter: sha256(resolve('src/kernel/import/importDxf.ts')),
        apiAdapter: sha256(resolve('src/modeling/parts/fromVectorFormats.ts')),
        capture: sha256(resolve('docs/demos/binary-dxf-import/capture.mts')),
      },
      invocation: INVOCATION,
      kernel: 'occt',
      localBuild: 'passed',
      diagnostics: model.diagnostics.map((diagnostic) => ({ code: diagnostic.code, severity: diagnostic.severity })),
      topologicallyValid: valid,
      volumeMm3,
      expectedVolumeMm3: expectedVolume,
      boundsMm: { min: bounds.min, max: bounds.max },
      meshedFeatureCount: meshed.features.length,
      failedFeatureIds: meshed.failedFeatureIds,
      renderer: 'Software z-buffered triangle rasterizer using sharp; triangles from meshFeaturesPerFeature.',
      videoSettings: { width: WIDTH, height: HEIGHT, fps: FPS, durationSeconds: 6, codec: 'H.264 libx264', crf: 22, pixelFormat: 'yuv420p' },
      provenance: 'Local script replay and OCCT B-rep validation. Not a simulation, deployed behavior, or hardware acceptance test.',
    };
    const box = { min: bounds.min as number[], max: bounds.max as number[] };
    let frame = 0;
    const writeFrames = async (stage: number, count: number, rotate: boolean) => {
      for (let index = 0; index < count; index++) {
        const angle = rotate ? Math.PI / 5 + (2 * Math.PI * index) / count : Math.PI / 5;
        const background = await sharp(Buffer.from(frameSvg(stage, volumeMm3, valid))).png().toBuffer();
        const mesh = await sharp(renderMesh(finalMesh, angle, box), { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).png().toBuffer();
        const filename = join(frames, `frame-${String(frame).padStart(4, '0')}.png`);
        frame++;
        await sharp(background).composite([{ input: mesh }]).png().toFile(filename);
      }
    };
    await writeFrames(0, FPS * 2, false);
    await writeFrames(1, FPS * 2, false);
    await writeFrames(2, FPS * 2, true);

    const mp4 = join(OUTPUT, 'demo.mp4');
    execFileSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'frame-%04d.png'),
      '-c:v', 'libx264', '-crf', '22', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4,
    ]);
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '1.0', '-i', mp4, '-frames:v', '1', join(OUTPUT, 'review-frame-import.png')]);
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '5.0', '-i', mp4, '-frames:v', '1', join(OUTPUT, 'review-frame-result.png')]);
    const probe = JSON.parse(execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt', '-of', 'json', mp4,
    ], { encoding: 'utf8' }));
    Object.assign(verification, {
      video: { path: 'demo.mp4', sha256: sha256(mp4), probe },
      inspectedFrames: ['review-frame-import.png', 'review-frame-result.png'],
    });
    writeFileSync(join(OUTPUT, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
    console.log(JSON.stringify({ output: mp4, verification }, null, 2));
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
