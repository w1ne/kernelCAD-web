// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runScript } from '../../../src/composition/runScript';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { extractSectionProfile } from '../../../src/kernel/backends/occt/planarProfile';
import { exportNamed3mfFixture, withProductionBuild } from './3mf-names-fixture.mts';

const video = { width: 1280, height: 720, fps: 24, secondsPerFrame: 5, crf: 24 };
const sectionZ = 25;
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const round = (n: number) => Number(n.toFixed(3));
const xmlText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const archive = withProductionBuild(await exportNamed3mfFixture());
const models = Object.keys(unzipSync(archive)).filter((path) => path.endsWith('.model'));
assert.deepEqual(models, ['3D/3dmodel.model', '3D/Objects/guide.model', '3D/Objects/pin.model']);
const args = ['reconstruct', 'production.3mf', '--assembly', '--strict', '--json', '-o', 'rebuilt.kcad.ts'];
const mcpArgs = { file: 'production.3mf', out: 'rebuilt.kcad.ts', format: '3mf', assembly: true } as const;
const cli = fileURLToPath(new URL('../../../dist/cli/index.js', import.meta.url));
const temp = await mkdtemp('dist/3mf-production-');
const rebuilt = await (async () => {
  try {
    const file = resolve(temp, mcpArgs.file);
    const out = resolve(temp, mcpArgs.out);
    await writeFile(file, archive);
    const result = JSON.parse(execFileSync(process.execPath, [cli, ...args], { cwd: temp, encoding: 'utf8' })) as AssemblyResult;
    assert(result.ok, JSON.stringify(result));
    assert.equal(await readFile(out, 'utf8'), result.script);
    const mcp = await callMcpTool('mesh_to_features', { ...mcpArgs, file, out }) as AssemblyResult;
    assert(mcp.ok, JSON.stringify(mcp));
    assert.equal(mcp.script, result.script);
    assert.deepEqual(mcp.fidelity, result.fidelity);
    return result;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
})();
assert.equal(rebuilt.fidelity.verdict, 'faithful');
assert.equal(rebuilt.fidelity.parametricParts, 2);
const { scene, diagnostics } = await lowerScriptScene(await runScript({ code: rebuilt.script, fileName: 'rebuilt.kcad.ts' }));
assert(scene && !diagnostics.some(({ severity }) => severity === 'error'), JSON.stringify(diagnostics));
const parts = rebuilt.parts.map(({ name, sourceName }) => {
  const part = scene.parts.find((candidate) => candidate.name === name);
  assert(part?.shape instanceof OcctBackend, name);
  const body = part.shape.located(part.worldTransform);
  const { min, max } = body.boundingBox();
  const cut = extractSectionProfile(body, { axis: 'z', at: sectionZ });
  body.dispose();
  assert(cut.ok, cut.ok ? undefined : cut.reason);
  const point = (x: number, y: number) => `${round(66 + x * 6)} ${round(660 - y * 6)}`;
  const section = cut.profile.loops.map((edges) => {
    assert(edges.every((edge) => !edge.bulge));
    const [first] = edges;
    return `M ${point(first.x0, first.y0)} ${edges.map((edge) => `L ${point(edge.x1, edge.y1)}`).join(' ')} Z`;
  }).join(' ');
  return { name, sourceName, minMm: min.map(round), maxMm: max.map(round), sizeMm: max.map((value, axis) => round(value - min[axis])), section };
});
assert.deepEqual(parts.map(({ sourceName, minMm, maxMm }) => [sourceName, minMm, maxMm]), [
  ['Guide & Seat', [44, 30, 10], [80, 70, 40]], ["Pin's Tip <6 mm>", [10, 27.1, 22.1], [26, 32.9, 27.9]],
]);

function frame(title: string, content: string) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
    <rect width="100%" height="100%" fill="#101b29"/>
    <g font-family="DejaVu Sans" fill="#ecf1f8">
      <text x="64" y="58" font-size="24" fill="#a5bdd6">kernelCAD · local CLI and MCP replay with OCCT recompute</text>
      <text x="64" y="130" font-size="44" font-weight="bold">${title}</text>
      ${content}
    </g>
  </svg>`)).png().toBuffer();
}

const frames = await Promise.all([
  frame('Rebuild an assembly from a Production 3MF', `
    <text x="64" y="204" font-size="25" font-family="DejaVu Sans Mono">$ kernelcad ${args.filter((arg) => arg !== '--json').join(' ')}</text>
    <rect x="64" y="260" width="1152" height="352" rx="12" fill="#192b3e"/>
    <text x="98" y="322" font-size="29">${models[0]} · centimetre build</text>
    <text x="98" y="397" font-size="27" fill="#9fcbff">Guide component → ${models[1]} · object 1</text>
    <text x="98" y="465" font-size="27" fill="#83e3c1">Pin build item → ${models[2]} · object 1</text>
    <text x="98" y="551" font-size="24" fill="#a5bdd6">The first item places its guide component with a 90° turn about Z.</text>`),
  frame('Both editable parts keep their placement', `
    <path d="${parts[0].section}" fill="#35609c" stroke="#9fcbff" stroke-width="3"/>
    <path d="${parts[1].section}" fill="#388d75" stroke="#83e3c1" stroke-width="3"/>
    <text x="64" y="666" font-size="23" fill="#a5bdd6">OCCT cross-section at Z = ${sectionZ} mm</text>
    <text x="620" y="260" font-size="33" fill="#9fcbff">${xmlText(parts[0].sourceName)}</text>
    <text x="620" y="306" font-size="26">${parts[0].sizeMm.join(' × ')} mm · min XYZ (${parts[0].minMm.join(', ')})</text>
    <text x="620" y="407" font-size="33" fill="#83e3c1">${xmlText(parts[1].sourceName)}</text>
    <text x="620" y="453" font-size="26">${parts[1].sizeMm.join(' × ')} mm · min XYZ (${parts[1].minMm.join(', ')})</text>
    <text x="620" y="568" font-size="27">${rebuilt.fidelity.parametricParts} editable parts · ${rebuilt.fidelity.verdict}</text>`),
]);

const output = fileURLToPath(new URL('3mf-production.mp4', import.meta.url));
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `1/${video.secondsPerFrame}`,
  '-i', 'pipe:0', '-vf', `fps=${video.fps}`, '-c:v', 'libx264', '-crf', String(video.crf),
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
], { input: Buffer.concat(frames) });
await writeFile(new URL('3mf-production-evidence.json', import.meta.url), JSON.stringify({
  archive: { sha256: hash(archive), models, unit: 'centimeter' },
  args, mcp: { tool: 'mesh_to_features', args: mcpArgs, matchesCliScriptAndFidelity: true },
  sectionZ, scriptSha256: hash(rebuilt.script), parts: parts.map(({ section: _section, ...part }) => part),
  fidelity: rebuilt.fidelity,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: hash(await readFile(output)) },
}, null, 2) + '\n');
