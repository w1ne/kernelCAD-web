// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/mesh-assembly-reconstruct/make-demo.mts
// Settings: 1280x720, 24 fps, four 4-second scenes, H.264 CRF 26, yuv420p.
//
// Runs mesh_to_features({ assembly: true }) on the Blender OBJ exports in
// examples/reconstruct/blender-assembly, edits one hole-diameter param with
// set_param, re-evaluates, writes evidence.json, and renders the source
// objects and the evaluated assemblies into demo.mp4 + poster.png.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { initOcct, OcctBackend, meshShapeForExport } from '../../../src/kernel/backends/occt/occtBackend';
import { runScript } from '../../../src/composition/runScript';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import { splitMeshObjects } from '../../../src/agent/reconstruct/meshObjects';
import type { AssemblyResult } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLE = resolve(HERE, '../../../examples/reconstruct/blender-assembly');
const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const SCENE_SECONDS = 4;
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const xml = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const r3 = (v: number) => Math.round(v * 1000) / 1000;

type V3 = [number, number, number];
interface Body { name: string; positions: ArrayLike<number>; indices?: ArrayLike<number>; color: V3 }

const PALETTE: V3[] = [[70, 130, 200], [110, 170, 90], [210, 150, 60], [160, 100, 190], [80, 170, 170], [200, 90, 90]];
const PARAMETRIC: V3 = [70, 140, 210];
const FALLBACK: V3 = [225, 140, 50];

const norm = (v: number[]) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const VIEW = { x: 20, y: 110, w: 780, h: 590 };
const SS = 2;

/** Flat-shaded, z-buffered raster of closed bodies (RGBA, supersampled SS x). */
function rasterBodies(bodies: Body[]): { data: Buffer; width: number; height: number } {
  const W = VIEW.w * SS;
  const H = VIEW.h * SS;
  const toward = norm([0.9, -1, 0.7]);
  const right = norm([-toward[1], toward[0], 0]);
  const up = norm([toward[1] * right[2] - toward[2] * right[1], toward[2] * right[0] - toward[0] * right[2], toward[0] * right[1] - toward[1] * right[0]]);
  const light = norm([0.4, -0.5, 0.8]);
  const tris: Array<{ p: number[][]; rgb: number[] }> = [];
  for (const b of bodies) {
    const n = b.indices ? b.indices.length / 3 : b.positions.length / 9;
    const vtx = (t: number, k: number) => {
      const i = b.indices ? b.indices[t * 3 + k] * 3 : t * 9 + k * 3;
      return [b.positions[i], b.positions[i + 1], b.positions[i + 2]];
    };
    for (let t = 0; t < n; t++) {
      const [a, c, d] = [vtx(t, 0), vtx(t, 1), vtx(t, 2)];
      const ab = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const ad = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const nn = norm([ab[1] * ad[2] - ab[2] * ad[1], ab[2] * ad[0] - ab[0] * ad[2], ab[0] * ad[1] - ab[1] * ad[0]]);
      if (dot(nn, toward) <= 0) continue;
      const lv = 0.35 + 0.65 * Math.max(0, dot(nn, light));
      tris.push({ p: [a, c, d].map((q) => [dot(q, right), dot(q, up), dot(q, toward)]), rgb: b.color.map((ch) => Math.round(ch * lv)) });
    }
  }
  const all = tris.flatMap((t) => t.p);
  const [minX, maxX] = [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0]))];
  const [minY, maxY] = [Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))];
  const s = Math.min((W - 40 * SS) / (maxX - minX), (H - 40 * SS) / (maxY - minY));
  const ox = (W - (maxX - minX) * s) / 2 - minX * s;
  const oy = (H - (maxY - minY) * s) / 2 + maxY * s;
  const data = Buffer.alloc(W * H * 4);
  const depth = new Float64Array(W * H).fill(-Infinity);
  for (const t of tris) {
    const v = t.p.map((q) => [ox + q[0] * s, oy - q[1] * s, q[2]]);
    const area = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(v[0][0], v[1][0], v[2][0])));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(v[0][0], v[1][0], v[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(v[0][1], v[1][1], v[2][1])));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(v[0][1], v[1][1], v[2][1])));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((v[1][0] - px) * (v[2][1] - py) - (v[2][0] - px) * (v[1][1] - py)) / area;
        const w1 = ((v[2][0] - px) * (v[0][1] - py) - (v[0][0] - px) * (v[2][1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * v[0][2] + w1 * v[1][2] + w2 * v[2][2];
        const i = y * W + x;
        if (z <= depth[i]) continue;
        depth[i] = z;
        data[i * 4] = t.rgb[0];
        data[i * 4 + 1] = t.rgb[1];
        data[i * 4 + 2] = t.rgb[2];
        data[i * 4 + 3] = 255;
      }
    }
  }
  return { data, width: W, height: H };
}

function textSvg(title: string, subtitle: string, lines: string[]): string {
  const legend = lines.map((l, i) => `<text x="820" y="${150 + i * 30}" font-size="19" fill="#1d2430">${xml(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="DejaVu Sans, sans-serif">
<rect width="100%" height="100%" fill="#f4f6f9"/>
<text x="40" y="58" font-size="30" font-weight="bold" fill="#1d2430">${xml(title)}</text>
<text x="40" y="96" font-size="20" fill="#3b4656">${xml(subtitle)}</text>
${legend}
<text x="40" y="${HEIGHT - 18}" font-size="14" fill="#6b7686">Local replay: mesh_to_features assembly mode + OCCT recompute. Not a simulation, deployment or hardware test.</text>
</svg>`;
}

interface Scene { title: string; subtitle: string; bodies: Body[]; lines: string[] }

async function renderScene(scene: Scene, file: string): Promise<void> {
  const raster = rasterBodies(scene.bodies);
  const view = await sharp(raster.data, { raw: { width: raster.width, height: raster.height, channels: 4 } }).resize(VIEW.w, VIEW.h).png().toBuffer();
  await sharp(Buffer.from(textSvg(scene.title, scene.subtitle, scene.lines))).composite([{ input: view, left: VIEW.x, top: VIEW.y }]).png().toFile(file);
}

async function evaluatedBodies(code: string, scriptDir: string, colorOf: (name: string) => V3): Promise<{ bodies: Body[]; volumes: Record<string, number> }> {
  const run = await runScript({ code, fileName: join(scriptDir, 'demo.kcad.ts'), scriptDir });
  const { scene, diagnostics } = await lowerScriptScene(run);
  const fatal = diagnostics.find((d) => d.severity === 'error');
  if (fatal || !scene) throw new Error(`evaluate failed: ${fatal?.message ?? 'no scene'}`);
  const bodies: Body[] = [];
  const volumes: Record<string, number> = {};
  for (const p of scene.parts) {
    const shape = p.shape as OcctBackend;
    const m = meshShapeForExport(shape.getReplicadShape());
    bodies.push({ name: p.name, positions: m.vertices, indices: m.triangles, color: colorOf(p.name) });
    volumes[p.name] = r3(shape.volume());
  }
  return { bodies, volumes };
}

async function reconstruct(file: string): Promise<Extract<AssemblyResult, { ok: true }>> {
  const r = (await callMcpTool('mesh_to_features', { file, assembly: true })) as AssemblyResult;
  if (!r.ok) throw new Error(r.error);
  return r;
}

await initOcct();
const jointObj = join(EXAMPLE, 'revolute_joint.obj');
const gripObj = join(EXAMPLE, 'grip_housing.obj');
const jointSource = splitMeshObjects(await readFile(jointObj), 'obj');
const joint = await reconstruct(jointObj);
const grip = await reconstruct(gripObj);
const statusColor = (r: typeof joint) => (name: string) => (r.parts.find((p) => p.name === name)?.status === 'parametric' ? PARAMETRIC : FALLBACK);

const jointEval = await evaluatedBodies(joint.script, EXAMPLE, statusColor(joint));
const holeParam = 'clevisBracke_crossHole1Diameter';
const edited = (await callMcpTool('set_param', { code: joint.script, param_name: holeParam, new_value: 8 })) as { new_code?: string; error?: string };
if (!edited.new_code) throw new Error(`set_param failed: ${edited.error}`);
const editedEval = await evaluatedBodies(edited.new_code, EXAMPLE, statusColor(joint));
const gripEval = await evaluatedBodies(grip.script, EXAMPLE, statusColor(grip));

const coax = joint.relationships.filter((r) => r.kind === 'coaxial' && r.radialClearanceMm !== undefined);
const interference = grip.relationships.find((r) => r.kind === 'clearance' && r.interference);
const evidence = {
  scope: 'Local mesh_to_features({ assembly: true }) and OCCT recompute on Blender 4.0.2 OBJ exports; no simulation, deployment or hardware acceptance.',
  revoluteJoint: {
    input: 'examples/reconstruct/blender-assembly/revolute_joint.obj',
    sourceObjects: jointSource.map((o) => ({ name: o.sourceName, triangles: o.soup.positions.length / 9 })),
    verdict: joint.fidelity.verdict,
    parts: joint.parts.map((p) => ({ name: p.name, status: p.status, volumeIoU: r3(p.fidelity?.volumeIoU ?? NaN), maxDeviationMm: r3(p.fidelity?.maxDeviationMm ?? NaN) })),
    coaxialClearancesMm: coax.map((r) => ({ a: r.a, b: r.b, radialClearanceMm: r.kind === 'coaxial' ? r.radialClearanceMm : undefined })),
    fits: joint.fits.map((f) => ({ name: f.name, value: f.value, roundPart: f.roundPart, roundParam: f.roundParam, holePart: f.holePart, holeParam: f.holeParam })),
    volumesMm3: jointEval.volumes,
    paramEdit: { param: holeParam, from: 6.2, to: 8, volumesMm3: editedEval.volumes },
  },
  gripHousing: {
    input: 'examples/reconstruct/blender-assembly/grip_housing.obj',
    verdict: grip.fidelity.verdict,
    parts: grip.parts.map((p) => ({ name: p.name, status: p.status, reason: p.reason })),
    diagnostics: grip.diagnostics.map((d) => d.code),
    interference: interference && interference.kind === 'clearance' ? { a: interference.a, b: interference.b, overlapVolumeMm3: interference.overlapVolumeMm3 } : null,
  },
};
await writeFile(join(HERE, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n');

const scene = (title: string, subtitle: string, bodies: Body[], lines: string[]): Scene => ({ title, subtitle, bodies, lines });
const partLine = (p: (typeof joint.parts)[number]) => `${p.name}: ${p.status}${p.fidelity ? `, IoU ${p.fidelity.volumeIoU.toFixed(4)}, dev ${p.fidelity.maxDeviationMm.toFixed(3)} mm` : ''}`;
const pinBefore = jointEval.volumes.pin;
const pinAfter = editedEval.volumes.pin;
const scenes: Scene[] = [
  scene('Blender export: revolute_joint.obj', `${jointSource.length} OBJ objects: ${jointSource.map((o) => o.sourceName).join(', ')}`,
    jointSource.map((o, i) => ({ name: o.name, positions: o.soup.positions, color: PALETTE[i % PALETTE.length] })),
    ['Input: one triangle soup per', '`o <name>` object.', '', ...jointSource.map((o) => `${o.sourceName}: ${o.soup.positions.length / 9} triangles`)]),
  scene('kernelcad reconstruct --assembly', `One assembly() script, verdict ${joint.fidelity.verdict}; blue = parametric part`,
    jointEval.bodies,
    [...joint.parts.map((p) => partLine(p).replace(/^clevisBracket/, 'clevis')), '', 'Measured (not mates):', ...coax.map((r) => `coaxial ${r.a}/${r.b}: clearance ${r.kind === 'coaxial' ? r.radialClearanceMm?.toFixed(3) : ''} mm`), `fit param ${joint.fits[0]?.name} = ${joint.fits[0]?.value} mm`]),
  scene(`set_param ${holeParam}: 6.2 -> 8`, 'Re-evaluated: the pin follows the bore through fit1Clearance',
    editedEval.bodies,
    [`pin volume ${pinBefore.toFixed(1)} -> ${pinAfter.toFixed(1)} mm³`, `clevis volume ${jointEval.volumes.clevisBracket.toFixed(1)} ->`, `  ${editedEval.volumes.clevisBracket.toFixed(1)} mm³`, '', 'pin radius = bore / 2 - fit1Clearance', '= 8 / 2 - 0.1 = 3.9 mm']),
  scene('grip_housing.obj: partial', 'Orange = mesh fallback (lib.fromSTL), no features invented',
    gripEval.bodies,
    [...grip.parts.map((p) => `${p.name}: ${p.status}`), '', `${grip.diagnostics.length} x reconstruct.assembly.part-unsupported`, interference && interference.kind === 'clearance' ? `${interference.a}/${interference.b}: interference ${interference.overlapVolumeMm3} mm³` : 'no interference']),
];

const work = await mkdtemp(join(tmpdir(), 'kcad-assembly-demo-'));
try {
  const pngs: string[] = [];
  for (const [i, sc] of scenes.entries()) {
    const png = join(work, `scene${i}.png`);
    await renderScene(sc, png);
    pngs.push(png);
  }
  const list = pngs.map((p) => `file '${p}'\nduration ${SCENE_SECONDS}`).join('\n') + `\nfile '${pngs[pngs.length - 1]}'\n`;
  await writeFile(join(work, 'list.txt'), list);
  const mp4 = join(HERE, 'demo.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-crf', '26', '-pix_fmt', 'yuv420p', '-an', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-sseof', '-1', '-i', mp4, '-frames:v', '1', join(HERE, 'poster.png')]);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration,size', '-of', 'json', mp4]).toString());
  await writeFile(join(HERE, 'video-evidence.json'), JSON.stringify({
    invocation: 'node --import tsx docs/demos/mesh-assembly-reconstruct/make-demo.mts',
    settings: { width: WIDTH, height: HEIGHT, fps: FPS, secondsPerScene: SCENE_SECONDS, scenes: scenes.length, codec: 'H.264 libx264', crf: 26, pixelFormat: 'yuv420p', audio: false },
    media: probe,
    videoSha256: sha256(await readFile(mp4)),
    posterSha256: sha256(await readFile(join(HERE, 'poster.png'))),
    scope: evidence.scope,
    simulationRun: false,
    deployed: false,
    hardwareAccepted: false,
  }, null, 2) + '\n');
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await rm(work, { recursive: true, force: true });
}
