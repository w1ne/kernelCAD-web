// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Replays the public cookbook model with local OCCT, then software-renders its
// OCCT triangles. This does not start a browser or use a GPU.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { isTopologicallyValid } from '../../../src/kernel/backends/occt/edgeFeatureValidity';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { buildModel } from '../../../src/modeling/buildModel';
import { meshFeaturesPerFeature, type FeatureMesh } from '../../../src/modeling/capture/featureMeshing';
import { loadScriptFeatures } from '../../../scripts/lib/scriptLoader';

const MODEL = resolve('examples/cookbook-parity/oblique-plane-mirror.kcad.ts');
const OUTPUT = resolve('docs/demos/oblique-plane-mirror');
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 12;

type Bounds = { min: number[]; max: number[] };
type Point = { x: number; y: number; depth: number };

function meshBounds(mesh: FeatureMesh): Bounds {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const face of mesh.faces) {
    for (let i = 0; i + 2 < face.vertices.length; i += 3) {
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis]!, face.vertices[i + axis]!);
        max[axis] = Math.max(max[axis]!, face.vertices[i + axis]!);
      }
    }
  }
  return { min, max };
}

function camera(bounds: Bounds, azimuth: number) {
  const center = bounds.min.map((value, axis) => (value + bounds.max[axis]!) / 2);
  const span = Math.max(...bounds.max.map((value, axis) => value - bounds.min[axis]!));
  const scale = 405 / Math.max(1, span * 1.25);
  const cosAz = Math.cos(azimuth);
  const sinAz = Math.sin(azimuth);
  return (point: [number, number, number]): Point => {
    const x = point[0] - center[0]!;
    const y = point[1] - center[1]!;
    const z = point[2] - center[2]!;
    const rotatedX = cosAz * x - sinAz * y;
    const rotatedY = sinAz * x + cosAz * y;
    return {
      x: 390 + scale * rotatedX,
      y: 420 - scale * (rotatedY * 0.5 + z * 0.8660254),
      depth: z * 0.5 - rotatedY * 0.8660254,
    };
  };
}

function renderMesh(mesh: FeatureMesh, bounds: Bounds, azimuth: number): Buffer {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  const depthBuffer = new Float32Array(WIDTH * HEIGHT).fill(Number.NEGATIVE_INFINITY);
  const project = camera(bounds, azimuth);
  const light = [-0.35, -0.45, 0.82];
  const lightLength = Math.hypot(...light);
  const edge = (a: Point, b: Point, x: number, y: number) => (x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x);

  for (const face of mesh.faces) {
    let nx = face.plane?.normal[0] ?? 0;
    let ny = face.plane?.normal[1] ?? 0;
    let nz = face.plane?.normal[2] ?? 0;
    if (!face.plane) {
      for (let i = 0; i + 2 < face.normals.length; i += 3) {
        nx += face.normals[i]!;
        ny += face.normals[i + 1]!;
        nz += face.normals[i + 2]!;
      }
    }
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    const diffuse = Math.max(0, (nx * light[0]! + ny * light[1]! + nz * light[2]!) / (normalLength * lightLength));
    const brightness = 0.54 + diffuse * 0.46;
    const color = [67, 178, 204].map((channel) => Math.round(channel * brightness));

    for (let i = 0; i + 2 < face.indices.length; i += 3) {
      const points = [0, 1, 2].map((corner) => {
        const index = face.indices[i + corner]! * 3;
        return project([face.vertices[index]!, face.vertices[index + 1]!, face.vertices[index + 2]!]);
      }) as [Point, Point, Point];
      const [a, b, c] = points;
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
          const offset = y * WIDTH + x;
          const depth = wa * a.depth + wb * b.depth + wc * c.depth;
          if (depth <= depthBuffer[offset]!) continue;
          depthBuffer[offset] = depth;
          const byte = offset * 4;
          pixels[byte] = color[0]!;
          pixels[byte + 1] = color[1]!;
          pixels[byte + 2] = color[2]!;
          pixels[byte + 3] = 255;
        }
      }
    }
  }
  return pixels;
}

function escapeSvg(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function makePlaneOverlay(bounds: Bounds, azimuth: number): Buffer {
  const project = camera(bounds, azimuth);
  const a = project([1, 0, 8]);
  const b = project([13, -12, 8]);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><path d="M${a.x.toFixed(1)} ${a.y.toFixed(1)} L${b.x.toFixed(1)} ${b.y.toFixed(1)}" stroke="#ffad43" stroke-width="4" stroke-linecap="round"/></svg>`);
}

function makeSlide(stage: 'half' | 'result', volume: number, valid: boolean, azimuth: number, bounds: Bounds): string {
  const label = stage === 'half' ? '01 / SOURCE HALF' : '02 / MIRRORED RESULT';
  const metric = stage === 'half' ? 'half volume' : 'joined volume';
  const status = valid ? 'VALID B-REP · LOCAL CHECK' : 'B-REP CHECK FAILED';
  const code = [
    'const half = path()',
    '  .moveTo(1, 0).lineTo(13, -12)',
    '  .lineTo(21, -4).lineTo(21, 8)',
    '  .lineTo(1, 8).close().extrude(8);',
    'return half.mirror({',
    '  origin: [1, 0, 0],',
    '  normal: [2, 2, 0],',
    '});',
  ];
  const codeSvg = code.map((line, index) => `<text x="900" y="${290 + index * 27}" class="code">${escapeSvg(line)}</text>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="#152131"/><stop offset="1" stop-color="#0b111a"/></linearGradient></defs>
  <rect width="1280" height="720" fill="url(#bg)"/><path d="M0 84H1280" stroke="#2d3b4c"/>
  <text x="48" y="53" class="brand">KERNELCAD <tspan fill="#59cbe5">/</tspan> GEOMETRY</text>
  <text x="48" y="130" class="eyebrow">FOUNDATION FEATURE · LOCAL OCCT REPLAY</text>
  <text x="48" y="169" class="title">Mirror across an oblique plane</text>
  <text x="48" y="202" class="subtitle">A real extruded half-profile, reflected and fused into one solid</text>
  <rect x="842" y="104" width="392" height="486" rx="14" fill="#121d29" stroke="#2a3b4f"/>
  <text x="876" y="150" class="eyebrow">${label}</text>
  <text x="876" y="195" class="metric">${volume.toLocaleString('en-US')} mm³</text>
  <text x="876" y="223" class="small">${metric}</text>
  <path d="M876 246H1200" stroke="#344558"/>${codeSvg}
  <path d="M876 505H1200" stroke="#344558"/>
  <circle cx="890" cy="542" r="6" fill="${valid ? '#70d6ad' : '#f87171'}"/>
  <text x="908" y="547" class="status">${status}</text>
  <text x="876" y="573" class="small">Orange edge: intersection with x + y = 1</text>
  <text x="48" y="654" class="footer">mirror({ origin: [1, 0, 0], normal: [2, 2, 0] })</text>
  <text x="48" y="681" class="disclaimer">Replay and geometry validation only · not simulation, deployment, or hardware acceptance</text>
  <style>
    text { font-family: Inter, 'Segoe UI', sans-serif; }
    .brand { fill:#e6edf5; font-size:17px; font-weight:700; letter-spacing:2px; }
    .eyebrow { fill:#61c9e8; font-size:12px; font-weight:700; letter-spacing:1.5px; }
    .title { fill:#f4f7fb; font-size:32px; font-weight:650; }
    .subtitle { fill:#a5b5c7; font-size:16px; }
    .metric { fill:#63c8e4; font-size:29px; font-weight:650; }
    .small { fill:#a5b5c7; font-size:14px; }
    .code { fill:#d9e4ef; font:13px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .status { fill:#c9e8dc; font:700 13px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .footer { fill:#b6c4d2; font:14px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .disclaimer { fill:#8192a5; font-size:12px; }
  </style></svg>`;
}

async function main(): Promise<void> {
  mkdirSync(OUTPUT, { recursive: true });
  const frameDir = mkdtempSync(join(tmpdir(), 'kernelcad-oblique-mirror-'));
  try {
    await initOcct();
    const code = readFileSync(MODEL, 'utf8');
    const halfCode = code.replace(
      'return half.mirror({ origin: [1, 0, 0], normal: [2, 2, 0] });',
      'return half;',
    );
    if (halfCode === code) throw new Error('Could not derive the source half from the cookbook example');

    const halfModel = await buildModel({ fileName: 'oblique-plane-mirror-half.kcad.ts', code: halfCode, kernel: 'occt' });
    const model = await buildModel({ fileName: MODEL, code, kernel: 'occt' });
    for (const [name, built] of [['half', halfModel], ['result', model]] as const) {
      const errors = built.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
      if (errors.length || !built.tailShape) throw new Error(`${name} replay failed: ${JSON.stringify(errors)}`);
      const wrapped = built.tailShape.getReplicadShape().wrapped;
      if (!isTopologicallyValid(wrapped)) throw new Error(`${name} B-rep is not topologically valid`);
    }

    const halfShape = halfModel.tailShape!;
    const result = model.tailShape!;
    const halfValid = isTopologicallyValid(halfShape.getReplicadShape().wrapped);
    const resultValid = isTopologicallyValid(result.getReplicadShape().wrapped);
    const halfVolume = halfShape.volume();
    const resultVolume = result.volume();
    const resultBounds = result.boundingBox();
    const solidCount = result.solidComponents().length;
    if (Math.abs(halfVolume - 2368) > 1e-6 || Math.abs(resultVolume - 4736) > 1e-6 || solidCount !== 1) {
      throw new Error(`Geometry measurements differ from the regression: ${JSON.stringify({ halfVolume, resultVolume, solidCount })}`);
    }

    const loaded = await loadScriptFeatures(MODEL);
    const meshed = await meshFeaturesPerFeature(loaded.features.map((feature) => feature.record), loaded.paramTable, loaded.session);
    if (meshed.failedFeatureIds.length) throw new Error(`Meshing failed for ${meshed.failedFeatureIds.join(', ')}`);
    const halfMesh = meshed.features.find((feature) => feature.featureKind === 'extrude');
    const resultMesh = meshed.features.find((feature) => feature.featureKind === 'mirror');
    if (!halfMesh || !resultMesh) throw new Error('Expected extrude and mirror meshes in the feature history');

    const bounds = meshBounds(resultMesh);
    const verification = {
      capturedAtUtc: new Date().toISOString(),
      source: 'examples/cookbook-parity/oblique-plane-mirror.kcad.ts',
      sourceSha256: createHash('sha256').update(code).digest('hex'),
      kernel: 'local OCCT replay',
      browserOrGpuUsed: false,
      diagnostics: model.diagnostics.map(({ code: diagnosticCode, severity }) => ({ code: diagnosticCode, severity })),
      half: { volumeMm3: halfVolume, topologicallyValid: halfValid },
      result: {
        volumeMm3: resultVolume,
        expectedVolumeMm3: 4736,
        solidCount,
        topologicallyValid: resultValid,
        faceCount: result.faceHashes().length,
        exactBoundsMm: { min: resultBounds.min, max: resultBounds.max },
        meshBoundsMm: bounds,
      },
      meshedFeatureCount: meshed.features.length,
      failedFeatureIds: meshed.failedFeatureIds,
      renderer: 'software z-buffered triangle rasterizer using sharp; triangles from local OCCT feature meshing',
      settings: { width: WIDTH, height: HEIGHT, fps: FPS, durationSeconds: 8, codec: 'H.264', pixelFormat: 'yuv420p' },
      videoClaims: 'Local replay and geometry validation only. Not simulation, deployed behavior, or hardware acceptance.',
    };
    writeFileSync(join(OUTPUT, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);
    writeFileSync(join(OUTPUT, 'settings.json'), `${JSON.stringify({ width: WIDTH, height: HEIGHT, fps: FPS, stagesSeconds: { half: 2, result: 2, turntable: 4 }, codec: 'libx264', crf: 22, pixelFormat: 'yuv420p', renderer: verification.renderer }, null, 2)}\n`);

    const frames = FPS * 8;
    let resultStill = Buffer.alloc(0);
    for (let frame = 0; frame < frames; frame++) {
      const stage = frame < FPS * 2 ? 'half' : 'result';
      const azimuth = frame < FPS * 4 ? 0.62 : 0.62 + ((frame - FPS * 4) / (FPS * 4)) * Math.PI * 2;
      const mesh = stage === 'half' ? halfMesh : resultMesh;
      const volume = stage === 'half' ? halfVolume : resultVolume;
      const topologicallyValid = stage === 'half' ? halfValid : resultValid;
      const slide = await sharp(Buffer.from(makeSlide(stage, volume, topologicallyValid, azimuth, bounds))).png().toBuffer();
      const pixels = renderMesh(mesh, bounds, azimuth);
      const meshPng = await sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).png().toBuffer();
      const output = await sharp(slide).composite([
        { input: meshPng },
        { input: makePlaneOverlay(bounds, azimuth) },
      ]).png().toBuffer();
      const filename = join(frameDir, `frame-${String(frame).padStart(4, '0')}.png`);
      writeFileSync(filename, output);
      if (frame === FPS * 4) resultStill = output;
    }
    writeFileSync(join(OUTPUT, 'hero-frame.png'), resultStill);
    execFileSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-framerate', String(FPS), '-i', join(frameDir, 'frame-%04d.png'),
      '-c:v', 'libx264', '-crf', '22', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', join(OUTPUT, 'demo.mp4'),
    ]);
    execFileSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error', '-i', join(OUTPUT, 'demo.mp4'),
      '-vf', "select='not(mod(n,12))',scale=426:240,tile=4x2", '-frames:v', '1',
      join(OUTPUT, 'video-contact-sheet.png'),
    ]);
    console.log(JSON.stringify({ video: join(OUTPUT, 'demo.mp4'), frames, verification }, null, 2));
  } finally {
    rmSync(frameDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
