// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runScript } from '../../../src/composition/runScript';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { extractSectionProfile } from '../../../src/kernel/backends/occt/planarProfile';
import { exportNamed3mfFixture, withAlternate3mfPayload } from './3mf-names-fixture.mts';

const video = { width: 1280, height: 720, fps: 24, secondsPerFrame: 4, crf: 24 };
const sectionZ = 15;
const round = (n: number) => Number(n.toFixed(3));
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const xmlText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function svgFrame(title: string, contents: string) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
    <rect width="100%" height="100%" fill="#101b29"/>
    <g font-family="DejaVu Sans" fill="#ecf1f8">
      <text x="64" y="60" font-size="24" fill="#a5bdd6">kernelCAD · local reconstruction and OCCT recompute</text>
      <text x="64" y="130" font-size="44" font-weight="bold">${title}</text>
      ${contents}
    </g>
  </svg>`)).png().toBuffer();
}

const archive = withAlternate3mfPayload(await exportNamed3mfFixture());
const entries = unzipSync(archive);
const models = Object.keys(entries).filter((path) => path.endsWith('.model'));
const startPart = strFromU8(entries['_rels/.rels']).match(/Target="([^"]+)"/)?.[1];
assert.deepEqual(models, ['3D/3dmodel.model', '3D/primary.model']);
assert.equal(startPart, `/${models[1]}`);

const args = { format: '3mf', assembly: true } as const;
const rebuilt = await callMcpTool('mesh_to_features', {
  ...args, data: Buffer.from(archive).toString('base64'),
}) as AssemblyResult;
assert(rebuilt.ok, JSON.stringify(rebuilt));
assert.equal(rebuilt.fidelity.verdict, 'faithful');
assert.equal(rebuilt.fidelity.parametricParts, 2);
const { scene, diagnostics } = await lowerScriptScene(await runScript({ code: rebuilt.script, fileName: 'reconstructed.kcad.ts' }));
assert(scene, JSON.stringify(diagnostics));
assert(!diagnostics.some((d) => d.severity === 'error'), JSON.stringify(diagnostics));
const parts = rebuilt.parts.map(({ name, sourceName }) => {
  const part = scene.parts.find((candidate) => candidate.name === name);
  assert(part, name);
  const body = (part.shape as OcctBackend).located(part.worldTransform);
  const { min, max } = body.boundingBox();
  const cut = extractSectionProfile(body, { axis: 'z', at: sectionZ });
  assert(cut.ok, cut.ok ? undefined : cut.reason);
  const point = (x: number, y: number) => `${round(68 + x * 10)} ${round(620 - y * 10)}`;
  const section = cut.profile.loops.map((edges) => {
    assert(edges.every((edge) => !edge.bulge));
    const [first] = edges;
    return `M ${point(first.x0, first.y0)} ${edges.map((edge) => `L ${point(edge.x1, edge.y1)}`).join(' ')} Z`;
  }).join(' ');
  return { name, sourceName, dimensionsMm: max.map((value, axis) => round(value - min[axis])), minMm: min.map(round), section };
});
assert.deepEqual(parts.map(({ sourceName, dimensionsMm }) => [sourceName, dimensionsMm]), [
  ['Guide & Seat', [40, 36, 30]], ["Pin's Tip <6 mm>", [16, 5.8, 5.8]],
]);

const frames = await Promise.all([
  svgFrame('Two model files in one 3MF package', `
    <rect x="64" y="195" width="1152" height="310" rx="12" fill="#192b3e"/>
    <text x="98" y="245" font-size="23" fill="#a5bdd6">ZIP model entries in archive order</text>
    <g font-family="DejaVu Sans Mono" font-size="34">
      <text x="98" y="309">${models[0]}</text>
      <text x="98" y="366" fill="#83e3c1">${models[1]}</text>
      <text x="98" y="461" fill="#83e3c1">StartPart → ${startPart}</text>
    </g>
    <text x="64" y="590" font-size="27">kernelCAD opens the model named in the package relationship.</text>`),
  svgFrame('The primary guide and pin rebuild at full scale', `
    <text x="64" y="186" font-size="25" font-family="DejaVu Sans Mono">mesh_to_features({ format: '3mf', assembly: true })</text>
    <path d="${parts[0].section}" fill="#35609c" stroke="#9fcbff" stroke-width="2"/>
    <path d="${parts[1].section}" fill="#388d75" stroke="#83e3c1" stroke-width="2"/>
    <text x="68" y="666" font-size="22" fill="#a5bdd6">OCCT cross-section at Z = ${sectionZ} mm</text>
    <text x="604" y="300" font-size="33" fill="#9fcbff">${xmlText(parts[0].sourceName)}</text>
    <text x="604" y="347" font-size="27">${parts[0].dimensionsMm.join(' × ')} mm</text>
    <text x="604" y="442" font-size="33" fill="#83e3c1">${xmlText(parts[1].sourceName)}</text>
    <text x="604" y="489" font-size="27">${parts[1].dimensionsMm.join(' × ')} mm</text>
    <text x="604" y="590" font-size="25">${rebuilt.fidelity.parametricParts} editable parts · ${rebuilt.fidelity.verdict}</text>`),
]);

const output = new URL('3mf-primary-model.mp4', import.meta.url).pathname;
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `1/${video.secondsPerFrame}`,
  '-i', 'pipe:0', '-vf', `fps=${video.fps}`, '-c:v', 'libx264', '-crf', String(video.crf),
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
], { input: Buffer.concat(frames) });
await writeFile(new URL('3mf-primary-model-evidence.json', import.meta.url), JSON.stringify({
  archive: { sha256: hash(archive), models, startPart },
  args, sectionZ,
  parts: parts.map(({ section: _section, ...part }) => part),
  fidelity: rebuilt.fidelity,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: hash(await readFile(output)) },
}, null, 2) + '\n');
