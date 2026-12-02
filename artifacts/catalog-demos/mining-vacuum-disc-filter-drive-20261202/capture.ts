// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

const output = import.meta.dirname;
const root = resolve(output, '../../..');
const source = 'catalog/kits/mining/vacuum-disc-filter.kcad.ts';
const file = join(root, source);
const original = execFileSync('git', ['show', `b53baccba0c00b05cdfb438b4a6b29bbe7c8238d:${source}`], {
  cwd: root, encoding: 'utf8',
});
const repaired = readFileSync(file, 'utf8');

await initOcct();
const io = new NodeIO();
const driveParts = /^(gearbox|drive-motor|motor-fan-cowl|motor-mounting-flange|motor-flange-bolt-[0-3])$/;
for (const { name, code, label, values } of [
  { name: 'before', code: original, label: 'Original · six discs', values: {} },
  { name: 'after', code: repaired, label: 'Repaired · six discs', values: {} },
  { name: 'eight-discs', code: repaired, label: 'Repaired · eight discs · clean cloth', values: { discs: '8', cake: 'clean' } },
]) {
  const { bytes, diagnostics } = await runAndExport({
    code: sourceWithParamValues(code, values, file),
    fileName: basename(file), scriptDir: dirname(file), format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 7000 } },
  });
  const errors = diagnostics.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  const triangles = await glbTriangles(bytes);
  writeFileSync(join(output, `${name}.png`), await renderTrianglesPng(triangles, { label }));
  console.log(`${name}: ${triangles.length} triangles`);

  const doc = await io.readBinary(bytes);
  const nodes = doc.getRoot().listNodes();
  for (const node of nodes) {
    if (node.getMesh() && !driveParts.test(node.getName())) node.dispose();
  }
  const x = (part: string) => getBounds(doc.getRoot().listNodes().find((node) => node.getName() === part)!);
  const gearbox = x('gearbox');
  const motor = x('drive-motor');
  const mm = (metres: number) => (metres * 1000).toFixed(2);
  if (name === 'before') {
    console.log(`  Unfilled gap: ${mm(motor.min[0] - gearbox.max[0])} mm`);
  } else {
    const flange = x('motor-mounting-flange');
    console.log(`  Gearbox-to-flange gap: ${mm(flange.min[0] - gearbox.max[0])} mm`);
    console.log(`  Flange-to-motor gap: ${mm(motor.min[0] - flange.max[0])} mm`);
  }
  if (name === 'eight-discs') continue;
  const focus = await glbTriangles(await io.writeBinary(doc));
  const detail = name === 'before' ? 'Original · 50 mm air gap' : 'Repaired · four-bolt flange';
  writeFileSync(join(output, `${name}-drive.png`), await renderTrianglesPng(focus, { yawDeg: 0, pitchDeg: 0, label: detail }));
  if (name === 'after') {
    writeFileSync(join(output, 'flange.png'), await renderTrianglesPng(focus, {
      yawDeg: -35, pitchDeg: 12, label: 'Motor-side flange and bolt heads',
    }));
  }
}

const frames = ['before', 'after', 'before-drive', 'after-drive', 'eight-discs', 'flange'];
const inputs = frames.flatMap((name, i) => [
  '-loop', '1', '-framerate', '24', '-t', i < 2 ? '3' : i < 4 ? '5' : '4', '-i', join(output, `${name}.png`),
]);
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error', ...inputs,
  '-filter_complex', '[0:v][1:v]hstack[default];[2:v][3:v]hstack[detail];[4:v][5:v]hstack[variant];[default][detail][variant]concat=n=3:v=1:a=0',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(output, 'demo.mp4'),
]);
