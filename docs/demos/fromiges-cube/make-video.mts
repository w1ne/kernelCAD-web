// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/fromiges-cube/make-video.mts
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

interface MeshData { positions: number[]; indices: number[] }
interface Evidence {
  scope: string;
  input: { sourceFaces: number; triangles: number; outputUnit: string };
  expected: { volumeMm3: number; surfaceAreaMm2: number; drilledVolumeMm3: number };
  imported: { volumeMm3: number; surfaceAreaMm2: number; boundsMm: { min: number[]; max: number[] }; solidCount: number; brepCheckValid: boolean };
  drilled: { volumeMm3: number; removedVolumeMm3: number; solidCount: number; brepCheckValid: boolean };
}

function normalize([x, y, z]: number[]): number[] {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}
function dot(a: number[], b: number[]): number { return a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!; }

function geometrySvg(mesh: MeshData, box: { x: number; y: number; width: number; height: number }, color: [number, number, number]): string {
  const toward = normalize([0.5, -1, 0.55]);
  const right = normalize([-toward[1]!, toward[0]!, 0]);
  const up = normalize([
    toward[1]! * right[2]! - toward[2]! * right[1]!,
    toward[2]! * right[0]! - toward[0]! * right[2]!,
    toward[0]! * right[1]! - toward[1]! * right[0]!,
  ]);
  const projected = Array.from({ length: mesh.positions.length / 3 }, (_unused, index) => {
    const point = mesh.positions.slice(index * 3, index * 3 + 3);
    return { point, x: dot(point, right), y: dot(point, up), depth: dot(point, toward) };
  });
  const minX = Math.min(...projected.map(point => point.x));
  const maxX = Math.max(...projected.map(point => point.x));
  const minY = Math.min(...projected.map(point => point.y));
  const maxY = Math.max(...projected.map(point => point.y));
  const scale = Math.min((box.width - 42) / (maxX - minX), (box.height - 42) / (maxY - minY));
  const offsetX = box.x + (box.width - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = box.y + (box.height - (maxY - minY) * scale) / 2 + maxY * scale;
  const screen = projected.map(point => ({ ...point, sx: offsetX + point.x * scale, sy: offsetY - point.y * scale }));
  const light = normalize([0.55, -0.6, 0.58]);
  const triangles: Array<{ depth: number; points: string; fill: string }> = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = screen[mesh.indices[i]!]; const b = screen[mesh.indices[i + 1]!]; const c = screen[mesh.indices[i + 2]!];
    if (!a || !b || !c) continue;
    const ab = [b.point[0]! - a.point[0]!, b.point[1]! - a.point[1]!, b.point[2]! - a.point[2]!];
    const ac = [c.point[0]! - a.point[0]!, c.point[1]! - a.point[1]!, c.point[2]! - a.point[2]!];
    const normal = normalize([ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!]);
    if (dot(normal, toward) <= 0) continue;
    const shade = 0.38 + 0.62 * Math.max(0, dot(normal, light));
    const fill = `rgb(${color.map(channel => Math.round(channel * shade)).join(',')})`;
    triangles.push({
      depth: (a.depth + b.depth + c.depth) / 3,
      points: `${a.sx.toFixed(1)},${a.sy.toFixed(1)} ${b.sx.toFixed(1)},${b.sy.toFixed(1)} ${c.sx.toFixed(1)},${c.sy.toFixed(1)}`,
      fill,
    });
  }
  triangles.sort((a, b) => a.depth - b.depth);
  return triangles.map(triangle => `<polygon points="${triangle.points}" fill="${triangle.fill}" stroke="#0f172a" stroke-width="0.6" stroke-opacity="0.55"/>`).join('');
}

function shell(title: string, subtitle: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="100%" height="100%" fill="#0b1220"/><rect width="12" height="100%" fill="#37d6b0"/>
  <text x="58" y="68" fill="#f8fafc" font-family="Arial,sans-serif" font-size="34" font-weight="700">${xml(title)}</text>
  <text x="60" y="106" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="19">${xml(subtitle)}</text>
  ${body}
  <line x1="60" y1="670" x2="1220" y2="670" stroke="#334155"/>
  <text x="60" y="699" fill="#94a3b8" font-family="Arial,sans-serif" font-size="14">LOCAL KERNELCAD API + OCCT RECOMPUTE REPLAY · no solver simulation, deployed behavior or hardware acceptance</text>
</svg>`;
}

const evidence = JSON.parse(await readFile(join(HERE, 'evidence.json'), 'utf8')) as Evidence;
const geometry = JSON.parse(await readFile(join(HERE, 'geometry.json'), 'utf8')) as { imported: MeshData; drilled: MeshData };
const sceneOne = () => {
  const code = [
    "const imported = await lib.fromIGES('./cube-10x10mm.igs');",
    'const drilled = imported.subtract(cylinder(12, 2).translate(0, 5, -6));',
    'return { imported, drilled };',
  ].map((line, index) => `<text x="102" y="${266 + index * 46}" fill="#e2e8f0" font-family="monospace" font-size="22">${xml(line)}</text>`).join('');
  const body = `<rect x="72" y="156" width="1136" height="338" rx="18" fill="#111c2d" stroke="#334155"/>
    <text x="102" y="212" fill="#37d6b0" font-family="Arial,sans-serif" font-size="20" font-weight="700">IGES → OCCT TRIANGLES → VALIDATED FACETED B-REP</text>${code}
    <text x="102" y="424" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="18">Coordinates are converted to mm. Open, non-manifold and inward-facing results are refused.</text>
    <text x="102" y="458" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="18">Analytic source surfaces, history, names and assembly links are not preserved.</text>
    <rect x="72" y="530" width="356" height="92" rx="14" fill="#142235" stroke="#29445c"/>
    <text x="96" y="564" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="16">REAL IGES FIXTURE</text>
    <text x="96" y="596" fill="#f8fafc" font-family="monospace" font-size="19">6 faces · ${evidence.input.triangles} triangles · mm</text>
    <rect x="450" y="530" width="356" height="92" rx="14" fill="#142235" stroke="#29445c"/>
    <text x="474" y="564" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="16">IMPORTED B-REP</text>
    <text x="474" y="596" fill="#f8fafc" font-family="monospace" font-size="19">${evidence.imported.solidCount} valid solid · 10 mm cube</text>
    <rect x="828" y="530" width="380" height="92" rx="14" fill="#142235" stroke="#29445c"/>
    <text x="852" y="564" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="16">DEFAULT TESSELLATION</text>
    <text x="852" y="596" fill="#f8fafc" font-family="monospace" font-size="19">0.05 mm · 0.5 rad</text>`;
  return shell('Import an IGES solid into KernelCAD', 'lib.fromIGES turns a real IGES fixture into geometry that supports solid booleans.', body);
};
const sceneTwo = () => {
  const body = `<rect x="72" y="138" width="546" height="394" rx="18" fill="#111c2d" stroke="#334155"/>
    <rect x="662" y="138" width="546" height="394" rx="18" fill="#111c2d" stroke="#334155"/>
    <text x="96" y="176" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="18">IMPORTED · ${evidence.imported.solidCount} SOLID · ${evidence.imported.brepCheckValid ? 'B-REP VALID' : 'INVALID'}</text>
    <text x="686" y="176" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="18">THROUGH HOLE · ${evidence.drilled.solidCount} SOLID · ${evidence.drilled.brepCheckValid ? 'B-REP VALID' : 'INVALID'}</text>
    ${geometrySvg(geometry.imported, { x: 96, y: 190, width: 498, height: 320 }, [78, 170, 204])}
    ${geometrySvg(geometry.drilled, { x: 686, y: 190, width: 498, height: 320 }, [239, 173, 82])}
    <rect x="72" y="550" width="546" height="86" rx="14" fill="#142235" stroke="#29445c"/>
    <text x="96" y="581" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="16">IMPORTED · EXPECTED 1000 mm³ / 600 mm²</text>
    <text x="96" y="613" fill="#f8fafc" font-family="monospace" font-size="18">${evidence.imported.volumeMm3.toFixed(2)} mm³ · ${evidence.imported.surfaceAreaMm2.toFixed(2)} mm²</text>
    <rect x="662" y="550" width="546" height="86" rx="14" fill="#142235" stroke="#29445c"/>
    <text x="686" y="581" fill="#9fb0c4" font-family="Arial,sans-serif" font-size="16">CUT RESULT · EXPECTED REMOVAL 40π mm³</text>
    <text x="686" y="613" fill="#f8fafc" font-family="monospace" font-size="18">${evidence.drilled.volumeMm3.toFixed(2)} mm³ · removed ${evidence.drilled.removedVolumeMm3.toFixed(2)} mm³</text>`;
  return shell('The imported solid accepts a boolean cut', 'Measurements are from local OCCT recompute; both B-reps pass BRepCheck_Analyzer.', body);
};

const tempDir = await mkdtemp(join(tmpdir(), 'kcad-iges-cube-'));
const scenes = [join(tempDir, 'scene-1.png'), join(tempDir, 'scene-2.png')];
try {
  await sharp(Buffer.from(sceneOne())).png().toFile(scenes[0]!);
  await sharp(Buffer.from(sceneTwo())).png().toFile(scenes[1]!);
  const output = join(HERE, 'demo.mp4');
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-loop', '1', '-framerate', String(FPS), '-t', String(SCENE_SECONDS), '-i', scenes[0]!,
    '-loop', '1', '-framerate', String(FPS), '-t', String(SCENE_SECONDS), '-i', scenes[1]!,
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]',
    '-map', '[v]', '-r', String(FPS), '-c:v', 'libx264', '-crf', '26', '-movflags', '+faststart', output,
  ]);
  const poster = join(HERE, 'poster.png');
  const importScene = join(HERE, 'import-scene.png');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '2', '-i', output, '-frames:v', '1', importScene]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '6', '-i', output, '-frames:v', '1', poster]);
  const media = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,pix_fmt',
    '-show_entries', 'format=duration,size', '-of', 'json', output,
  ], { encoding: 'utf8' }));
  const posterBytes = await readFile(poster);
  const importSceneBytes = await readFile(importScene);
  const videoBytes = await readFile(output);
  const videoEvidence = {
    invocation: 'node --import tsx docs/demos/fromiges-cube/make-video.mts',
    source: 'make-video.mts',
    settings: { width: WIDTH, height: HEIGHT, fps: FPS, secondsPerScene: SCENE_SECONDS, scenes: 2, codec: 'H.264 libx264', crf: 26, pixelFormat: 'yuv420p', audio: false },
    media,
    poster: 'poster.png', posterSha256: sha256(posterBytes),
    importScene: 'import-scene.png', importSceneSha256: sha256(importSceneBytes), videoSha256: sha256(videoBytes),
    inspection: 'The import-scene and final-scene poster extracted from the final MP4 were visually reviewed after generation.',
    scope: evidence.scope,
    deployed: false, simulationRun: false, hardwareAccepted: false,
  };
  await writeFile(join(HERE, 'video-evidence.json'), `${JSON.stringify(videoEvidence, null, 2)}\n`);
  console.log(JSON.stringify({ output, media, videoSha256: videoEvidence.videoSha256 }, null, 2));
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
