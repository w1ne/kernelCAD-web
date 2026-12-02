// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { exportNamed3mfFixture } from './3mf-names-fixture.mts';

const here = import.meta.dirname;
const video = { width: 1280, height: 720, fps: 24, secondsPerFrame: 5, crf: 24 };
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function writeFrame(path: string, title: string, context: string, lines: string[]) {
  const rows = lines.map((line, i) => `<text x="88" y="${293 + i * 58}">${encode(line)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
    <rect width="100%" height="100%" fill="#101b29"/>
    <text x="62" y="64" fill="#abc7e2" font-family="DejaVu Sans" font-size="24">kernelCAD · local OCCT replay</text>
    <text x="62" y="132" fill="#ecf1f8" font-family="DejaVu Sans" font-weight="bold" font-size="46">${encode(title)}</text>
    <text x="62" y="183" fill="#abc7e2" font-family="DejaVu Sans Mono" font-size="24">${encode(context)}</text>
    <rect x="62" y="227" width="1156" height="415" rx="14" fill="#1c2d40"/>
    <g fill="#ecf1f8" font-family="DejaVu Sans Mono" font-size="26">${rows}</g>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path);
}

const archive = await exportNamed3mfFixture();
const model = strFromU8(unzipSync(archive)['3D/3dmodel.model']);
const archivedLabels = Array.from(model.matchAll(/<object\s[^>]*\sname="([^"]*)"/g), (match) => match[1]);
assert.deepEqual(archivedLabels, ['Guide &amp; Seat', 'Pin&apos;s Tip &lt;6 mm&gt;']);

const rebuilt = await callMcpTool('mesh_to_features', {
  format: '3mf', data: Buffer.from(archive).toString('base64'), assembly: true,
}) as AssemblyResult;
assert(rebuilt.ok, JSON.stringify(rebuilt));
assert.equal(rebuilt.fidelity.verdict, 'faithful');
const parts = rebuilt.parts.map(({ sourceName, name, status }) => ({ sourceName, name, status }));
assert.deepEqual(parts, [
  { sourceName: 'Guide & Seat', name: 'guide_Seat', status: 'parametric' },
  { sourceName: "Pin's Tip <6 mm>", name: 'pin_s_Tip_6_mm', status: 'parametric' },
]);
const partCalls = rebuilt.script.split('\n').filter((line) => line.startsWith('asm.part('));
assert.equal(partCalls.length, parts.length);

const dir = await mkdtemp(join(here, '.3mf-names-'));
const output = join(here, '3mf-names.mp4');
try {
  const frames = [join(dir, 'archive.png'), join(dir, 'rebuilt.png')];
  await writeFrame(frames[0], 'Export the guide and pin to 3MF', 'export3mfAsync  |  printUnit: cm', [
    '3D/3dmodel.model',
    ...archivedLabels.map((label) => `name="${label}"`),
  ]);
  await writeFrame(frames[1], 'Recover the original object labels', "mesh_to_features  |  format: '3mf', assembly: true", [
    ...parts.map(({ sourceName, name }) => `${sourceName}  →  ${name}`),
    ...partCalls,
    `OCCT fidelity: ${rebuilt.fidelity.verdict}  |  ${rebuilt.fidelity.parametricParts} editable parts`,
  ]);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    ...frames.flatMap((frame) => ['-loop', '1', '-framerate', String(video.fps), '-t', String(video.secondsPerFrame), '-i', frame]),
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0', '-c:v', 'libx264', '-crf', String(video.crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
  ]);
} finally {
  await rm(dir, { recursive: true, force: true });
}
await writeFile(join(here, '3mf-names-evidence.json'), JSON.stringify({
  archive: { bytes: archive.length, sha256: sha256(archive), printUnit: 'cm', archivedLabels },
  parts, partCalls, fidelity: rebuilt.fidelity,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: sha256(await readFile(output)) },
}, null, 2) + '\n');
