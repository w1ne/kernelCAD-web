// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import type { ReconstructResult } from '../../../src/agent/reconstruct/reconstruct';
import { lowerScriptRun } from '../../../src/agent/script-runtime/lowerScriptRun';
import { resolveRootId } from '../../../src/composition/buildModel';
import { runScript } from '../../../src/composition/runScript';
import { detectCylindricalHoles } from '../../../src/kernel/backends/occt/holeDetection';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { extractSectionProfile } from '../../../src/kernel/backends/occt/planarProfile';
import { exportNamed3mfFixture, guideBuild, placedGuideTriangleBudget, withPlacedGuideBuild } from './3mf-names-fixture.mts';

const video = { width: 1280, height: 720, fps: 24, secondsPerFrame: 5, crf: 24 };
const sectionZ = 25;
const round = (n: number) => Number(n.toFixed(3));
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const cli = fileURLToPath(new URL('../../../dist/cli/index.js', import.meta.url));
const archive = withPlacedGuideBuild(await exportNamed3mfFixture({ finePin: true }));
const modelXml = strFromU8(unzipSync(archive)['3D/3dmodel.model']);
const [guideTriangles, pinTriangles] = Array.from(modelXml.matchAll(/<triangles>([\s\S]*?)<\/triangles>/g),
  ([, triangles]) => [...triangles.matchAll(/<triangle\b/g)].length);
assert(guideTriangles <= placedGuideTriangleBudget && pinTriangles > placedGuideTriangleBudget);
const temp = await mkdtemp('dist/3mf-placement-');
const args = ['reconstruct', 'placed-guide.3mf', '--strict', '--json', '-o', 'rebuilt.kcad.ts'];
const mcpArgs = { file: 'placed-guide.3mf', max_triangles: placedGuideTriangleBudget };
const rebuilt = await (async (): Promise<ReconstructResult> => {
  try {
    const file = join(temp, mcpArgs.file);
    await writeFile(file, archive);
    const output = execFileSync(process.execPath, [cli, ...args], { cwd: temp, encoding: 'utf8' });
    const result = JSON.parse(output) as ReconstructResult;
    assert(result.ok, JSON.stringify(result));
    assert.equal(await readFile(join(temp, 'rebuilt.kcad.ts'), 'utf8'), result.script);
    const bounded = await callMcpTool('mesh_to_features', { ...mcpArgs, file }) as ReconstructResult;
    assert(bounded.ok, JSON.stringify(bounded));
    assert.equal(bounded.mesh.triangles, guideTriangles);
    assert.equal(bounded.script, result.script);
    assert.deepEqual(bounded.fidelity, result.fidelity);
    return result;
  } finally {
    await rm(temp, { recursive: true });
  }
})();
assert(rebuilt.ok);
assert.equal(rebuilt.fidelity.verdict, 'faithful');
const run = await runScript({ code: rebuilt.script, fileName: 'rebuilt.kcad.ts' });
const { shapes, diagnostics } = await lowerScriptRun(run);
assert(!diagnostics.some((d) => d.severity === 'error'), JSON.stringify(diagnostics));
const body = shapes.get(resolveRootId(run.returnValue, undefined)!);
assert(body instanceof OcctBackend);
const bounds = body.boundingBox();
const min = bounds.min.map(round);
const max = bounds.max.map(round);
assert.deepEqual({ min, max }, { min: [44, 30, 10], max: [80, 70, 40] });
const dimensions = max.map((value, axis) => value - min[axis]);
const [bore] = detectCylindricalHoles(body);
const hole = {
  kind: bore.kind, diameterMm: round(bore.diameterMm), depthMm: round(bore.depthMm), mouthMm: bore.axisOrigin.map(round),
};
assert.deepEqual(hole, { kind: 'blind', diameterMm: 6, depthMm: 10, mouthMm: [70, 70, 25] });
const cut = extractSectionProfile(body, { axis: 'z', at: sectionZ });
assert(cut.ok, cut.ok ? undefined : cut.reason);
const point = (x: number, y: number) => `${round(90 + (x - min[0]) * 9)} ${round(620 - (y - min[1]) * 9)}`;
const profile = cut.profile.loops.map((edges) => {
  assert(edges.every((edge) => !edge.bulge));
  const [first] = edges;
  return `M ${point(first.x0, first.y0)} ${edges.map((edge) => `L ${point(edge.x1, edge.y1)}`).join(' ')} Z`;
}).join(' ');

function frame(title: string, content: string) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${video.width}" height="${video.height}">
    <rect width="100%" height="100%" fill="#101b29"/>
    <g font-family="DejaVu Sans" fill="#ecf1f8">
      <text x="64" y="58" font-size="24" fill="#a5bdd6">kernelCAD · local CLI and MCP replay with OCCT recompute</text>
      <text x="64" y="131" font-size="44" font-weight="bold">${title}</text>
      ${content}
    </g>
  </svg>`)).png().toBuffer();
}

const frames = await Promise.all([
  frame('Rebuild a placed guide from a 3MF', `
    <text x="64" y="200" font-size="24" font-family="DejaVu Sans Mono">$ kernelcad reconstruct placed-guide.3mf --strict -o rebuilt.kcad.ts</text>
    <text x="64" y="246" font-size="24" font-family="DejaVu Sans Mono">mesh_to_features({ file, max_triangles: ${mcpArgs.max_triangles} })</text>
    <rect x="64" y="292" width="1152" height="305" rx="12" fill="#192b3e"/>
    <text x="96" y="352" font-size="29" fill="#a5bdd6">Centimetre 3MF · ${guideTriangles.toLocaleString('en-US')} triangles in the build</text>
    <text x="96" y="424" font-size="32">Guide component shifts +1 cm along its local X</text>
    <text x="96" y="489" font-size="32">Build item turns +90° about Z and moves to (8, 2, 1) cm</text>
    <text x="96" y="553" font-size="27" fill="#a5bdd6">Unused pin resource · ${pinTriangles.toLocaleString('en-US')} triangles</text>`),
  frame('The editable guide keeps its build placement', `
    <path d="${profile}" fill="#35609c" stroke="#9fcbff" stroke-width="3"/>
    <text x="90" y="670" font-size="22" fill="#a5bdd6">OCCT cross-section at Z = ${sectionZ} mm</text>
    <text x="490" y="281" font-size="33" fill="#83e3c1">${dimensions.join(' × ')} mm</text>
    <text x="490" y="359" font-size="27">Minimum XYZ (${min.join(', ')}) mm</text>
    <text x="490" y="413" font-size="27">Maximum XYZ (${max.join(', ')}) mm</text>
    <text x="490" y="488" font-size="27">Ø${hole.diameterMm} mm blind bore, ${hole.depthMm} mm deep</text>
    <text x="490" y="564" font-size="25" fill="#83e3c1">Fidelity verdict · ${rebuilt.fidelity.verdict}</text>`),
]);

const output = fileURLToPath(new URL('3mf-build-placement.mp4', import.meta.url));
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', `1/${video.secondsPerFrame}`,
  '-i', 'pipe:0', '-vf', `fps=${video.fps}`, '-c:v', 'libx264', '-crf', String(video.crf),
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
], { input: Buffer.concat(frames) });
await writeFile(new URL('3mf-build-placement-evidence.json', import.meta.url), JSON.stringify({
  archive: { sha256: hash(archive), unit: 'centimeter', ...guideBuild, guideTriangles, pinTriangles },
  args,
  mcp: { tool: 'mesh_to_features', args: mcpArgs, matchesCliScriptAndFidelity: true },
  sectionZ,
  recompute: { min, max, dimensions, hole, scriptSha256: hash(rebuilt.script) },
  fidelity: rebuilt.fidelity,
  video: { ...video, codec: 'H.264', pixelFormat: 'yuv420p', sha256: hash(await readFile(output)) },
}, null, 2) + '\n');
