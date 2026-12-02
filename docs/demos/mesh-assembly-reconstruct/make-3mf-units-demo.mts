// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runScript } from '../../../src/composition/runScript';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { extractSectionProfile } from '../../../src/kernel/backends/occt/planarProfile';
import { exportNamed3mfFixture, withMixedAttributeQuotes } from './3mf-names-fixture.mts';

const video = { width: 1280, height: 720, fps: 24, seconds: 8, crf: 24 };
const sectionZ = 15;
const round = (n: number) => Number(n.toFixed(3));
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function sectionPath(body: OcctBackend): string {
  const cut = extractSectionProfile(body, { axis: 'z', at: sectionZ });
  assert(cut.ok, cut.ok ? undefined : cut.reason);
  const point = (x: number, y: number) => `${round(68 + x * 10)} ${round(609 - y * 10)}`;
  return cut.profile.loops.map((edges) => {
    assert(edges.every((edge) => !edge.bulge));
    const [first] = edges;
    return `M ${point(first.x0, first.y0)} ${edges.map((edge) => `L ${point(edge.x1, edge.y1)}`).join(' ')} Z`;
  }).join(' ');
}

const archive = withMixedAttributeQuotes(await exportNamed3mfFixture());
const xml = strFromU8(unzipSync(archive)['3D/3dmodel.model']);
const unitAttribute = xml.match(/\bunit\s*=\s*'centimeter'/)?.[0];
const modelNote = xml.match(/\bexample:note="A > B"/)?.[0];
const guideAttributes = xml.match(/<object (name="Guide &amp; Seat > id='999'" id="\d+")/)?.[1];
assert(unitAttribute && modelNote && guideAttributes);
const rebuilt = await callMcpTool('mesh_to_features', {
  data: Buffer.from(archive).toString('base64'), format: '3mf', assembly: true,
}) as AssemblyResult;
assert(rebuilt.ok, JSON.stringify(rebuilt));
assert.equal(rebuilt.fidelity.verdict, 'faithful');
assert.equal(rebuilt.fidelity.parametricParts, 2);
const sourceNames = rebuilt.parts.map(({ sourceName }) => sourceName);
assert.deepEqual(sourceNames, ["Guide & Seat > id='999'", "Pin's Tip <6 mm>"]);
const { scene, diagnostics } = await lowerScriptScene(await runScript({ code: rebuilt.script, fileName: 'reconstructed.kcad.ts' }));
assert(scene, JSON.stringify(diagnostics));
assert(!diagnostics.some((d) => d.severity === 'error'), JSON.stringify(diagnostics));
const parts = scene.parts.map((part) => {
  const body = (part.shape as OcctBackend).located(part.worldTransform);
  const { min, max } = body.boundingBox();
  return { name: part.name, dimensionsMm: max.map((value, axis) => round(value - min[axis])), path: sectionPath(body) };
});
assert.deepEqual(parts.map(({ name, dimensionsMm }) => [name, dimensionsMm]), [
  ['guide_Seat_id_999', [40, 36, 30]], ['pin_s_Tip_6_mm', [16, 5.8, 5.8]],
]);

const frame = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
  <rect width="100%" height="100%" fill="#101b29"/>
  <g font-family="DejaVu Sans" fill="#ecf1f8">
    <text x="68" y="58" font-size="24" fill="#a5bdd6">kernelCAD · local OCCT replay</text>
    <text x="68" y="120" font-size="42" font-weight="bold">Rebuild a 3MF assembly at its authored scale</text>
    <text x="68" y="168" font-size="25" font-family="DejaVu Sans Mono">mesh_to_features({ format: '3mf', assembly: true })</text>
    <path d="${parts[0].path}" fill="#366898" stroke="#92bfeb" stroke-width="0.7" fill-rule="evenodd"/>
    <path d="${parts[1].path}" fill="#f3c375" stroke="#ffe8b5" stroke-width="0.7" fill-rule="evenodd"/>
    <text x="68" y="655" font-size="23">Rebuilt cross-section at Z = ${sectionZ} mm</text>
    <rect x="590" y="249" width="622" height="360" rx="14" fill="#1c2d40"/>
    <text x="630" y="301" font-size="24" fill="#a5bdd6">3MF model XML</text>
    <text x="630" y="338" font-size="20" font-family="DejaVu Sans Mono">${modelNote.replaceAll('>', '&gt;')} ${unitAttribute}</text>
    <text x="630" y="380" font-size="20" font-family="DejaVu Sans Mono">${guideAttributes.replaceAll('&', '&amp;').replaceAll('>', '&gt;')}</text>
    <text x="630" y="454" font-size="24" fill="#a5bdd6">Measured after rebuilding both editable parts</text>
    <text x="630" y="505" font-size="30" fill="#b9ddff">Guide · ${parts[0].dimensionsMm.join(' × ')} mm</text>
    <text x="630" y="556" font-size="30" fill="#ffe8b5">Pin · ${parts[1].dimensionsMm.join(' × ')} mm</text>
  </g>
</svg>`)).png().toBuffer();
const output = join(import.meta.dirname, '3mf-units.mp4');
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'image2pipe', '-i', 'pipe:0', '-vf', `loop=loop=-1:size=1,setpts=N/(${video.fps}*TB)`,
  '-r', String(video.fps), '-t', String(video.seconds), '-c:v', 'libx264', '-crf', String(video.crf),
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
], { input: frame });
await writeFile(join(import.meta.dirname, '3mf-units-evidence.json'), JSON.stringify({
  archive: { sha256: hash(archive), unitAttribute, modelNote, guideAttributes },
  sectionZ, parts: parts.map(({ name, dimensionsMm }, index) => ({ sourceName: sourceNames[index], name, dimensionsMm })), fidelity: rebuilt.fidelity,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: hash(await readFile(output)) },
}, null, 2) + '\n');
