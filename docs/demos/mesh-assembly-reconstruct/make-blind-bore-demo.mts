// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { runScript } from '../../../src/composition/runScript';
import { detectCylindricalHoles } from '../../../src/kernel/backends/occt/holeDetection';
import { initOcct, OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { extractSectionProfile } from '../../../src/kernel/backends/occt/planarProfile';
import { OBJ_ZIP_ENTRY } from '../../../src/kernel/export/meshFormats';

const here = import.meta.dirname;
const fileName = 'blind-bore-fixture.kcad.ts';
const video = { width: 1280, height: 720, fps: 24, secondsPerFrame: 5, crf: 24 };
const sectionZ = 15;
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const round = (v: number) => Number(v.toFixed(3));
const x = (mm: number) => round(64 + mm * 12);
const y = (mm: number) => round(635 - mm * 12);

function sectionPath(body: OcctBackend): string {
  const cut = extractSectionProfile(body, { axis: 'z', at: sectionZ });
  assert(cut.ok, cut.ok ? undefined : cut.reason);
  return cut.profile.loops.map(([first, ...rest]) => {
    const edges = [first, ...rest]; // The centerline intersects the bore and pin as straight edges.
    assert(edges.every((edge) => !edge.bulge));
    return `M ${x(first.x0)} ${y(first.y0)} ${edges.map((edge) => `L ${x(edge.x1)} ${y(edge.y1)}`).join(' ')} Z`;
  }).join(' ');
}

async function measure(code: string) {
  const { scene, diagnostics } = await lowerScriptScene(await runScript({ code, fileName }));
  assert(scene, JSON.stringify(diagnostics));
  const parts = new Map(scene.parts.map((part) => [part.name, (part.shape as OcctBackend).located(part.worldTransform)]));
  const block = parts.get('block')!;
  const pin = parts.get('pin')!;
  const [bore] = detectCylindricalHoles(block);
  assert.equal(bore.kind, 'blind');
  const mouthX = round(bore.axisOrigin[0]);
  const floorX = round(bore.axisOrigin[0] + bore.axisDirection[0] * bore.depthMm);
  return {
    metrics: {
      mouthX,
      floorX,
      depthMm: round(bore.depthMm),
      pinStartX: round(pin.boundingBox().min[0]),
      overlapMm3: round(block.intersectionVolume(pin)),
    },
    blockPath: sectionPath(block),
    pinPath: sectionPath(pin),
  };
}

function slide(result: Awaited<ReturnType<typeof measure>>, command: string): Buffer {
  const m = result.metrics;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
    <rect width="100%" height="100%" fill="#101b29"/>
    <g font-family="DejaVu Sans" fill="#ecf1f8">
      <text x="64" y="58" font-size="24" fill="#a5bdd6">kernelCAD · local OCCT replay</text>
      <text x="64" y="116" font-size="42" font-weight="bold">Blind bore and seated pin</text>
      <text x="64" y="157" font-size="23" font-family="DejaVu Sans Mono">${command}</text>
      <path d="${result.blockPath}" fill="#366898" stroke="#92bfeb" stroke-width="1.5" fill-rule="evenodd"/>
      <path d="${result.pinPath}" fill="#f3c375" stroke="#ffe8b5" stroke-width="1.5" fill-rule="evenodd"/>
      <path d="M ${x(m.floorX)} 197 V 671" stroke="#e1efff" stroke-dasharray="6 6" opacity="0.75"/>
      <text x="${x(m.floorX) + 10}" y="230" font-size="22">Bore floor</text>
      <text x="64" y="681" font-size="21">Section at Z = ${sectionZ} mm</text>
      <rect x="689" y="241" width="520" height="370" rx="14" fill="#1c2d40"/>
      <text x="726" y="300" font-size="24" fill="#a5bdd6">Measured from rebuilt solids</text>
      <text x="726" y="359" font-size="32">Bore opening at X = ${m.mouthX} mm</text>
      <text x="726" y="419" font-size="32">Bore floor at X = ${m.floorX} mm</text>
      <text x="726" y="479" font-size="32">Depth ${m.depthMm} mm</text>
      <text x="726" y="559" font-size="32" fill="#f3c375">Pin overlap ${m.overlapMm3} mm³</text>
    </g>
  </svg>`);
}

await initOcct();
const fixture = await readFile(join(here, fileName), 'utf8');
const exported = await runAndExport({ code: fixture, fileName, format: 'obj' });
assert(!exported.diagnostics.some((d) => d.severity === 'error'), JSON.stringify(exported.diagnostics));
const obj = unzipSync(exported.bytes)[OBJ_ZIP_ENTRY];
const rebuilt = await callMcpTool('mesh_to_features', {
  data: Buffer.from(obj).toString('base64'), format: 'obj', assembly: true,
}) as AssemblyResult;
assert(rebuilt.ok, JSON.stringify(rebuilt));
assert.equal(rebuilt.fidelity.verdict, 'faithful');
const edited = await callMcpTool('set_param', {
  code: rebuilt.script, param_name: 'block_length', new_value: 45,
}) as { new_code?: string; error?: string };
assert(edited.new_code, edited.error);

const before = await measure(rebuilt.script);
const after = await measure(edited.new_code);
assert.deepEqual(before.metrics, { mouthX: 40, floorX: 30, depthMm: 10, pinStartX: 30, overlapMm3: 0 });
assert.deepEqual(after.metrics, { mouthX: 45, floorX: 30, depthMm: 15, pinStartX: 30, overlapMm3: 0 });

const dir = await mkdtemp(join(here, '.blind-bore-'));
const output = join(here, 'blind-bore.mp4');
try {
  const frames = [join(dir, 'reconstructed.png'), join(dir, 'edited.png')];
  await Promise.all([
    sharp(slide(before, 'mesh_to_features({ assembly: true })')).png().toFile(frames[0]),
    sharp(slide(after, 'set_param block_length 45')).png().toFile(frames[1]),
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
await writeFile(join(here, 'blind-bore-evidence.json'), JSON.stringify({
  fixtureSha256: sha256(fixture),
  objSha256: sha256(obj),
  fidelity: rebuilt.fidelity.verdict,
  parametricParts: rebuilt.parts.map(({ name, status }) => ({ name, status })),
  before: before.metrics,
  after: after.metrics,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: sha256(await readFile(output)) },
}, null, 2) + '\n');
