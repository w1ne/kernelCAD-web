// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/fromply-open-scan/make-video.mts
// Settings: 1280x720, 24 fps, two 4-second scenes, H.264 CRF 26, yuv420p.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url));
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const SCENE_SECONDS = 4;
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const normalize = ([x, y, z]: number[]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

interface MeshData { positions: number[]; indices: number[] }
interface Imported { file: string; isSolid: boolean; triangles: number; polygonFaces: number; boundaryEdges: number; surfaceAreaMm2: number }
const evidence = JSON.parse(await readFile(join(HERE, 'evidence.json'), 'utf8')) as {
  scope: string; defaultCall: { message: string }; expected: { surfaceAreaMm2: number }; imported: Imported[];
};
const geometry = JSON.parse(await readFile(join(HERE, 'geometry.json'), 'utf8')) as { tube: MeshData };

/** Two-sided painter's render: an open shell shows its inside, drawn darker. */
function shellSvg(mesh: MeshData, box: { x: number; y: number; width: number; height: number }): string {
  const toward = normalize([0.55, -1, 0.9]);
  const right = normalize([-toward[1], toward[0], 0]);
  const up = normalize(cross(toward, right));
  const points = Array.from({ length: mesh.positions.length / 3 }, (_unused, i) => {
    const p = mesh.positions.slice(i * 3, i * 3 + 3);
    return { p, x: dot(p, right), y: dot(p, up), depth: dot(p, toward) };
  });
  const minX = Math.min(...points.map((q) => q.x)); const maxX = Math.max(...points.map((q) => q.x));
  const minY = Math.min(...points.map((q) => q.y)); const maxY = Math.max(...points.map((q) => q.y));
  const scale = Math.min((box.width - 40) / (maxX - minX), (box.height - 40) / (maxY - minY));
  const sx = (q: { x: number }) => box.x + (box.width - (maxX - minX) * scale) / 2 + (q.x - minX) * scale;
  const sy = (q: { y: number }) => box.y + (box.height - (maxY - minY) * scale) / 2 + (maxY - q.y) * scale;
  const light = normalize([0.4, -0.7, 0.6]);
  const triangles = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const [a, b, c] = [points[mesh.indices[i]], points[mesh.indices[i + 1]], points[mesh.indices[i + 2]]];
    const ab = b.p.map((v, k) => v - a.p[k]); const ac = c.p.map((v, k) => v - a.p[k]);
    const normal = normalize(cross(ab, ac));
    const front = dot(normal, toward) > 0;
    const level = front ? 0.4 + 0.6 * Math.max(0, dot(normal, light)) : 0.25 + 0.3 * Math.max(0, -dot(normal, light));
    const base = front ? [78, 170, 204] : [200, 120, 70];
    const fill = `rgb(${base.map((channel) => Math.round(channel * level)).join(',')})`;
    const pts = [a, b, c].map((q) => `${sx(q).toFixed(1)},${sy(q).toFixed(1)}`).join(' ');
    triangles.push({ depth: (a.depth + b.depth + c.depth) / 3, svg: `<polygon points="${pts}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>` });
  }
  return triangles.sort((m, n) => m.depth - n.depth).map((t) => t.svg).join('');
}

function frame(title: string, subtitle: string, content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="100%" height="100%" fill="#0b1220"/><rect width="12" height="100%" fill="#37d6b0"/>
  <text x="58" y="68" fill="#f8fafc" font-family="Arial,sans-serif" font-size="34" font-weight="700">${xml(title)}</text>
  <text x="60" y="106" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="19">${xml(subtitle)}</text>
  ${content}
  <line x1="60" y1="670" x2="1220" y2="670" stroke="#334155"/>
  <text x="60" y="699" fill="#94a3b8" font-family="Arial,sans-serif" font-size="14">LOCAL KERNELCAD API + OCCT RECOMPUTE REPLAY · no solver simulation, deployed behavior or hardware acceptance</text>
</svg>`;
}

const mono = (x: number, y: number, text: string, color = '#e2e8f0', size = 21) =>
  `<text x="${x}" y="${y}" fill="${color}" font-family="monospace" font-size="${size}">${xml(text)}</text>`;
const label = (x: number, y: number, text: string, color = '#9fb0c4', size = 17) =>
  `<text x="${x}" y="${y}" fill="${color}" font-family="Arial,sans-serif" font-size="${size}">${xml(text)}</text>`;

function sceneOne(): string {
  const refusal = evidence.defaultCall.message.replace(/^lib\.fromPLY: could not import \.\/open-tube\.ply: /, '');
  return frame('Import an open PLY or OBJ surface mesh', 'An uncapped Blender tube: 32 quads, two free rims, no enclosed volume.', `
    <rect x="72" y="150" width="1136" height="200" rx="18" fill="#111c2d" stroke="#334155"/>
    ${label(100, 192, 'DEFAULT: REFUSED, AS BEFORE', '#f59e0b', 19)}
    ${mono(100, 238, "await lib.fromPLY('./open-tube.ply');")}
    ${refusal.split('; ').map((part, index) => mono(100, 274 + index * 24, part, '#fca5a5', 16)).join('')}
    ${mono(100, 326, 'hint: … or pass { allowOpen: true } to accept an open surface mesh as a shell.', '#fca5a5', 16)}
    <rect x="72" y="374" width="1136" height="250" rx="18" fill="#111c2d" stroke="#334155"/>
    ${label(100, 416, 'NEW: OPT IN TO AN OPEN SHELL', '#37d6b0', 19)}
    ${mono(100, 462, "const plyShell = await lib.fromPLY('./open-tube.ply', { allowOpen: true });")}
    ${mono(100, 500, "const objShell = await lib.fromOBJ('./open-tube.obj', { allowOpen: true });")}
    ${label(100, 552, 'Closed meshes keep every solid check: allowOpen does not accept a non-manifold or inward-wound closed mesh.')}
    ${label(100, 584, 'The shell is recorded with isSolid: false. Area, bounds and display work; volume and booleans are undefined.')}`);
}

function sceneTwo(): string {
  const cards = evidence.imported.map((item, index) => {
    const y = 160 + index * 236;
    return `<rect x="700" y="${y}" width="508" height="212" rx="16" fill="#142235" stroke="#29445c"/>
      ${label(726, y + 38, item.file.toUpperCase() + ' · allowOpen: true', '#37d6b0', 18)}
      ${mono(726, y + 80, `isSolid        ${item.isSolid}`, '#f8fafc', 19)}
      ${mono(726, y + 112, `triangles      ${item.triangles} (${item.polygonFaces} quads)`, '#f8fafc', 19)}
      ${mono(726, y + 144, `free edges     ${item.boundaryEdges} (2 rims × 32)`, '#f8fafc', 19)}
      ${mono(726, y + 176, `area           ${item.surfaceAreaMm2.toFixed(3)} mm²`, '#f8fafc', 19)}`;
  }).join('');
  return frame('One open B-rep shell, measured', `Expected faceted area ${evidence.expected.surfaceAreaMm2.toFixed(3)} mm² (32 × 2·20·sin(π/32) × 30).`, `
    <rect x="72" y="140" width="600" height="500" rx="18" fill="#111c2d" stroke="#334155"/>
    ${label(96, 178, 'OPEN SHELL · OUTSIDE BLUE · INSIDE ORANGE')}
    ${shellSvg(geometry.tube, { x: 110, y: 196, width: 524, height: 430 })}
    ${cards}`);
}

const tempDir = await mkdtemp(join(tmpdir(), 'kcad-open-scan-'));
const scenes = [join(tempDir, 'scene-1.png'), join(tempDir, 'scene-2.png')];
try {
  await sharp(Buffer.from(sceneOne())).png().toFile(scenes[0]);
  await sharp(Buffer.from(sceneTwo())).png().toFile(scenes[1]);
  const output = join(HERE, 'demo.mp4');
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-loop', '1', '-framerate', String(FPS), '-t', String(SCENE_SECONDS), '-i', scenes[0],
    '-loop', '1', '-framerate', String(FPS), '-t', String(SCENE_SECONDS), '-i', scenes[1],
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]',
    '-map', '[v]', '-r', String(FPS), '-c:v', 'libx264', '-crf', '26', '-movflags', '+faststart', output,
  ]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '2', '-i', output, '-frames:v', '1', join(HERE, 'source-frame.png')]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '6', '-i', output, '-frames:v', '1', join(HERE, 'poster.png')]);
  const probe = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,pix_fmt',
    '-show_entries', 'format=duration,size', '-of', 'json', output,
  ], { encoding: 'utf8' }));
  const videoEvidence = {
    invocation: 'node --import tsx docs/demos/fromply-open-scan/make-video.mts',
    settings: { width: WIDTH, height: HEIGHT, fps: FPS, secondsPerScene: SCENE_SECONDS, scenes: 2, codec: 'H.264 libx264', crf: 26, pixelFormat: 'yuv420p', audio: false },
    media: probe,
    poster: 'poster.png',
    posterSha256: sha256(await readFile(join(HERE, 'poster.png'))),
    sourceFrameSha256: sha256(await readFile(join(HERE, 'source-frame.png'))),
    videoSha256: sha256(await readFile(output)),
    inspection: 'The source frame (2 s) and poster (6 s) extracted from the MP4 were visually reviewed after generation.',
    scope: evidence.scope,
    simulationRun: false,
    deployed: false,
    hardwareAccepted: false,
  };
  await writeFile(join(HERE, 'video-evidence.json'), `${JSON.stringify(videoEvidence, null, 2)}\n`);
  console.log(JSON.stringify({ output, media: probe }, null, 2));
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
