// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Replay: node --import tsx docs/demos/spring-exact-helix/make-video.mts
// Needs `npm run build` (dist/cli) and ffmpeg. Renders the fixture and a
// closed-end variant with `kernelcad render`, captions three 3-second scenes
// with the numbers in verification.json, and writes demo.mp4 + poster.png.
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
const fixture = await readFile(join(HERE, 'spring.kcad.ts'), 'utf8');
const work = await mkdtemp(join(tmpdir(), 'kc-spring-'));

function render(name: string, args: string[]): void {
  execFileSync('node', [join(ROOT, 'dist/cli/index.js'), 'render', join(work, `${name}.kcad.ts`), ...args], { stdio: 'ignore' });
}

const closed = fixture.replace("turns: 10 }", "turns: 10, endStyle: 'closed' }");
await writeFile(join(work, 'spring.kcad.ts'), fixture);
await writeFile(join(work, 'closed.kcad.ts'), closed);
render('spring', ['-o', join(work, 'spring-hero.png'), '--preset', 'studio', '--background', 'light']);
render('spring', ['-o', join(work, 'spring.png'), '--separate', '--width', '560', '--height', '560']);
render('closed', ['-o', join(work, 'closed-hero.png'), '--preset', 'studio', '--background', 'light']);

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
  const image = await sharp(join(work, file)).resize(WIDTH, 530, { fit: 'contain', background: '#f3f4f6' }).toBuffer();
  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: '#f3f4f6' } })
    .composite([{ input: image, left: 0, top: 72 }, { input: caption(title, lines) }])
    .png()
    .toBuffer();
}

async function views(title: string, lines: string[]): Promise<Buffer> {
  const tile = (file: string) => sharp(join(work, file)).resize(560, 440, { fit: 'contain', background: '#f3f4f6' }).toBuffer();
  const label = (text: string, x: number) =>
    `<text x="${x}" y="110" font-family="DejaVu Sans" font-size="24" fill="#111827">${xml(text)}</text>`;
  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: '#f3f4f6' } })
    .composite([
      { input: await tile('spring.front.png'), left: 60, top: 130 },
      { input: await tile('spring.top.png'), left: 660, top: 130 },
      { input: Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">${label('Front view', 60)}${label('Top view', 660)}</svg>`) },
      { input: caption(title, lines) },
    ])
    .png()
    .toBuffer();
}

const f = v.fixtureResult;
const scenes = [
  await hero('spring-hero.png', 'spring(): 10 turns, 2 mm pitch, wire Ø1 mm', [
    'Before this change: feature.kernel-failed, "OCCT sweep failed: <pointer>".',
    `Now: 1 valid solid, ${f.volumeMm3} mm³ (round-wire analytic ${f.analyticVolumeMm3}). Local OCCT recompute.`,
  ]),
  await views('The wire follows an exact helix', [
    `Outer diameter ${f.outerDiameterMm} mm; 1 mm gap between coils.`,
    'The wire is round by default; segments: n facets it only on request.',
  ]),
  await hero('closed-hero.png', "endStyle: 'closed' adds end bars; other springs match too", [
    `12 turns at 2.5 mm pitch: ${v.otherSprings[0].volumeMm3} mm³ (analytic ${v.otherSprings[0].analyticVolumeMm3}); was refused.`,
    `4 turns, R8, wire Ø2: ${v.otherSprings[1].volumeMm3} mm³ (analytic ${v.otherSprings[1].analyticVolumeMm3}); was 2.55 % under.`,
  ]),
];

const frames: string[] = [];
for (const [i, png] of scenes.entries()) {
  const path = join(work, `scene-${i}.png`);
  await writeFile(path, png);
  frames.push(path);
}
await writeFile(join(HERE, 'poster.png'), scenes[0]);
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
