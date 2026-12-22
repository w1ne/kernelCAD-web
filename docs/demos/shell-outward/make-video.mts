// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/shell-outward/make-video.mts
// Needs `npm run build` (dist/cli) and ffmpeg. Renders the outward sleeve, the
// inward shell of the same envelope, and the sleeve with the envelope dropped
// back in with `kernelcad render`, captions three 3-second scenes with the
// numbers in verification.json, and writes demo.mp4 + poster.png.
// Settings: 1280x720, 24 fps, H.264 CRF 26, yuv420p.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const WIDTH = 1280;
const HEIGHT = 720;
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

const v = JSON.parse(await readFile(join(HERE, 'verification.json'), 'utf8'));
const fixture = await readFile(join(HERE, 'module-sleeve.kcad.ts'), 'utf8');
const work = await mkdtemp(join(tmpdir(), 'kc-shell-outward-'));
const ENVELOPE = "box(40, 30, 20).fillet(3, { parallel: 'z' })";

function render(name: string, args: string[]): void {
  execFileSync('node', [join(ROOT, 'dist/cli/index.js'), 'render', join(work, `${name}.kcad.ts`), ...args], { stdio: 'ignore' });
}

await writeFile(join(work, 'outward.kcad.ts'), fixture);
await writeFile(join(work, 'inward.kcad.ts'), `export default ${ENVELOPE}.shell(2, { face: 'top' });\n`);
await writeFile(join(work, 'refilled.kcad.ts'),
  `export default ${ENVELOPE}.shell(2, { face: 'top', direction: 'outward' }).union(${ENVELOPE});\n`);
render('outward', ['-o', join(work, 'outward-hero.png'), '--preset', 'studio', '--background', 'light']);
for (const name of ['outward', 'inward', 'refilled']) {
  render(name, ['-o', join(work, `${name}.png`), '--separate', '--width', '560', '--height', '560']);
}

function caption(title: string, lines: string[]): Buffer {
  const text = lines
    .map((line, i) => `<text x="40" y="${640 + i * 30}" font-family="DejaVu Sans" font-size="22" fill="#1f2933">${xml(line)}</text>`)
    .join('');
  return Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${WIDTH}" height="64" fill="#ffffff" opacity="0.92"/>
    <text x="40" y="42" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#111827">${xml(title)}</text>
    <rect x="0" y="${610}" width="${WIDTH}" height="${HEIGHT - 610}" fill="#ffffff" opacity="0.92"/>${text}</svg>`);
}

async function hero(file: string, title: string, lines: string[]): Promise<Buffer> {
  const image = await sharp(join(work, file)).resize(WIDTH, HEIGHT, { fit: 'cover' }).toBuffer();
  return sharp(image).composite([{ input: caption(title, lines) }]).png().toBuffer();
}

async function sideBySide(files: [string, string], labels: [string, string], title: string, lines: string[]): Promise<Buffer> {
  const tile = (file: string) => sharp(join(work, file)).resize(440, 440).toBuffer();
  const label = (text: string, x: number) =>
    `<text x="${x}" y="110" font-family="DejaVu Sans" font-size="24" fill="#111827">${xml(text)}</text>`;
  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: '#f3f4f6' } })
    .composite([
      { input: await tile(files[0]), left: 120, top: 140 },
      { input: await tile(files[1]), left: 720, top: 140 },
      { input: Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">${label(labels[0], 120)}${label(labels[1], 720)}</svg>`) },
      { input: caption(title, lines) },
    ])
    .png()
    .toBuffer();
}

const size = (r: { bboxMm: { min: number[]; max: number[] } }) =>
  r.bboxMm.max.map((hi, i) => Math.round(hi - r.bboxMm.min[i]!)).join(' x ');
const scenes = [
  await hero('outward-hero.png', "shell(2, { face: 'top', direction: 'outward' })", [
    'A 2 mm sleeve around a 40 x 30 x 20 mm R3 module envelope, open at the top.',
    `The envelope is the pocket. Sleeve ${size(v.outward)} mm, ${v.outward.volumeMm3} mm³ (analytic ${v.analytic.outwardMm3}).`,
  ]),
  await sideBySide(['inward.top.png', 'outward.top.png'], ['Default: inward', "direction: 'outward'"], 'Same envelope, same 2 mm wall, top view', [
    `Inward keeps the 40 x 30 outside and shrinks the pocket: ${v.inward.volumeMm3} mm³ (analytic ${v.analytic.inwardMm3}).`,
    `Outward keeps the 40 x 30 pocket; the outside grows to ${size(v.outward)} mm. Each view is fit to its frame.`,
  ]),
  await sideBySide(['outward.iso.png', 'refilled.iso.png'], ['Sleeve', 'Sleeve + envelope'], 'Fit check: drop the envelope back in', [
    `Union with the envelope is one solid block, ${v.refilled.volumeMm3} mm³ (analytic ${v.analytic.refilledMm3}).`,
    'No gap and no overlap: the pocket is the envelope. Before this change, opts.direction was refused.',
  ]),
];

const frames: string[] = [];
for (const [i, png] of scenes.entries()) {
  const path = join(work, `scene-${i}.png`);
  await writeFile(path, png);
  frames.push(path);
}
await writeFile(join(HERE, 'poster.png'), scenes[1]);
const list = frames.map((f) => `file '${f}'\nduration 3`).join('\n') + `\nfile '${frames.at(-1)}'\n`;
await writeFile(join(work, 'list.txt'), list);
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
console.log(`wrote ${out} (${video.length} bytes)`);
