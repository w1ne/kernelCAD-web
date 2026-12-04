// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/shell-outward-filleted/make-demo.mts
// Needs `npm run build` (dist/cli) and ffmpeg. Measures the fixture and the
// sleeve with the envelope dropped back in (verification.json), renders both
// with `kernelcad render`, and writes a two-scene demo.mp4 + poster.png.
// Settings: 1280x720, 24 fps, 3 s per scene, H.264 CRF 26, yuv420p.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const WIDTH = 1280;
const HEIGHT = 720;
const ENVELOPE = 'box(40, 30, 20).fillet(3)';
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const round = (n: number): number => Math.round(n * 1000) / 1000;
// A 34 x 24 x 14 core swept by a ball of radius r (Steiner formula).
const rounded = (r: number) =>
  34 * 24 * 14 + 2 * r * (34 * 24 + 24 * 14 + 14 * 34) + Math.PI * r * r * (34 + 24 + 14) + (4 / 3) * Math.PI * r ** 3;

async function measure(code: string) {
  const model = await buildModel({ code, fileName: 'rounded-fob-sleeve.kcad.ts' });
  const shape = model.rootShape as OcctBackend | undefined;
  const diagnostics = model.diagnostics.map((d) => ({ code: d.code, severity: d.severity }));
  if (!shape) return { built: false, diagnostics };
  const bb = shape.boundingBox();
  const result = {
    built: true,
    volumeMm3: round(shape.volume()),
    solids: shape.solidComponents().length,
    valid: isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped),
    bboxMm: { min: bb.min.map(round), max: bb.max.map(round) },
    diagnostics,
  };
  shape.dispose?.();
  return result;
}

await initOcct();
const fixture = await readFile(join(HERE, 'rounded-fob-sleeve.kcad.ts'), 'utf8');
const refilledCode = `export default ${ENVELOPE}.shell(1, { face: 'top', direction: 'outward' }).union(${ENVELOPE});\n`;
const v = {
  recordedDate: '2026-12-04',
  scope: 'Local OCCT recompute of the fixture; not deployed behavior or a printed part.',
  fixture: 'rounded-fob-sleeve.kcad.ts',
  fixtureSha256: sha256(fixture),
  sleeve: await measure(fixture),
  refilled: await measure(refilledCode),
  analytic: {
    // Offset body (R4) less the envelope (R3) less the 34 x 24 x 1 opening.
    sleeveMm3: round(rounded(4) - rounded(3) - 34 * 24),
    refilledMm3: round(rounded(4) - 34 * 24),
  },
  onDevelopBeforeChange: 'feature.kernel-failed: every MakeThickSolid join mode failed and an outward shell had no fallback.',
};
await writeFile(join(HERE, 'verification.json'), `${JSON.stringify(v, null, 2)}\n`);

const work = await mkdtemp(join(tmpdir(), 'kc-shell-outward-filleted-'));
const render = (name: string, args: string[]) =>
  execFileSync('node', [join(ROOT, 'dist/cli/index.js'), 'render', join(work, `${name}.kcad.ts`), ...args], { stdio: 'ignore' });
await writeFile(join(work, 'sleeve.kcad.ts'), fixture);
await writeFile(join(work, 'refilled.kcad.ts'), refilledCode);
render('sleeve', ['-o', join(work, 'sleeve-hero.png'), '--preset', 'studio', '--background', 'light']);
for (const name of ['sleeve', 'refilled']) {
  render(name, ['-o', join(work, `${name}.png`), '--separate', '--width', '560', '--height', '560']);
}

function caption(title: string, lines: string[]): Buffer {
  const text = lines
    .map((line, i) => `<text x="40" y="${640 + i * 30}" font-family="DejaVu Sans" font-size="22" fill="#1f2933">${xml(line)}</text>`)
    .join('');
  return Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${WIDTH}" height="64" fill="#ffffff" opacity="0.92"/>
    <text x="40" y="42" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#111827">${xml(title)}</text>
    <rect x="0" y="610" width="${WIDTH}" height="${HEIGHT - 610}" fill="#ffffff" opacity="0.92"/>${text}</svg>`);
}

const tile = (file: string) => sharp(join(work, file)).resize(440, 440).toBuffer();
const label = (text: string, x: number) =>
  `<text x="${x}" y="110" font-family="DejaVu Sans" font-size="24" fill="#111827">${xml(text)}</text>`;
const s = v.sleeve as { volumeMm3: number; bboxMm: { min: number[]; max: number[] } };
const size = s.bboxMm.max.map((hi, i) => Math.round(hi - s.bboxMm.min[i]!)).join(' x ');
const heroImage = await sharp(join(work, 'sleeve-hero.png')).resize(WIDTH, HEIGHT, { fit: 'cover' }).toBuffer();
const scenes = [
  await sharp(heroImage).composite([{ input: caption("R3-all-edges envelope .shell(1, { face: 'top', direction: 'outward' })", [
    'Every thick-solid join fails here. Before: feature.kernel-failed. Now: +1 mm offset less the envelope.',
    `Sleeve ${size} mm, ${s.volumeMm3} mm³ (analytic ${v.analytic.sleeveMm3}), one valid solid.`,
  ]) }]).png().toBuffer(),
  await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: '#f3f4f6' } })
    .composite([
      { input: await tile('sleeve.iso.png'), left: 120, top: 140 },
      { input: await tile('refilled.iso.png'), left: 720, top: 140 },
      { input: Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">${label('Sleeve', 120)}${label('Sleeve + envelope', 720)}</svg>`) },
      { input: caption('Fit check: drop the envelope back in', [
        `Union is one solid, ${(v.refilled as { volumeMm3: number }).volumeMm3} mm³ (analytic ${v.analytic.refilledMm3}).`,
        'No gap, no overlap: the pocket is the R3 envelope. The 1 mm step at the top is the open face.',
      ]) },
    ])
    .png()
    .toBuffer(),
];

const frames: string[] = [];
for (const [i, png] of scenes.entries()) {
  const path = join(work, `scene-${i}.png`);
  await writeFile(path, png);
  frames.push(path);
}
await writeFile(join(HERE, 'poster.png'), scenes[0]);
await writeFile(join(work, 'list.txt'), frames.map((f) => `file '${f}'\nduration 3`).join('\n') + `\nfile '${frames.at(-1)}'\n`);
const out = join(HERE, 'demo.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'),
  '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', '-crf', '26', '-movflags', '+faststart', out]);
const video = await readFile(out);
await writeFile(join(HERE, 'video-evidence.json'), `${JSON.stringify({
  settings: { width: WIDTH, height: HEIGHT, fps: 24, sceneSeconds: 3, scenes: scenes.length, codec: 'H.264 CRF 26 yuv420p' },
  renderer: 'kernelcad render (dist/cli), --preset studio and --separate',
  fixtureSha256: sha256(fixture),
  verificationSha256: sha256(JSON.stringify(v)),
  videoSha256: sha256(video),
  videoBytes: video.length,
}, null, 2)}\n`);
await rm(work, { recursive: true, force: true });
console.log(JSON.stringify({ sleeve: v.sleeve, refilled: v.refilled, analytic: v.analytic }));
