// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { loadMujocoSession } from '../../../src/modeling/runtime/mujocoSession';

const out = dirname(fileURLToPath(import.meta.url));
const base = await readFile(new URL('../../../examples/physics/two-wheel-mechanical-port.xml', import.meta.url), 'utf8');
const xml = base.replace(/(name="(?:left|right)_wheel" type="hinge")/g,
    '$1 armature="0.00004" damping="0.00001" frictionloss="0.006"');
const expected = ['left_wheel', 'right_wheel'].map((name, i) => ({ name, kind: 'hinge', dofAdr: 6 + i,
    armature: 0.00004, damping: 0.00001, frictionloss: 0.006 }));
const session = await loadMujocoSession(xml, ['chassis', 'wheel_left', 'wheel_right'], []);
let actual: ReturnType<typeof session.scalarJointMechanicalParameters>;
let inertia: readonly number[];
try {
    actual = session.scalarJointMechanicalParameters();
    assert.deepEqual(actual, expected);
    inertia = session.compiledBodies().find(body => body.name === 'wheel_left')!.principalKgM2;
    assert.equal(session.timeSeconds, 0);
} finally { session.dispose(); }
const hash = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
const proof = { scope: 'Actual MuJoCo 3.9.0 compiled parameter read. No simulation step, MCU or hardware claim.',
    sourceSha256: hash(await readFile(new URL('../../../src/modeling/runtime/mujocoSessionCore.ts', import.meta.url))),
    modelSha256: hash(xml), requested: expected, actual, wheelBodyPrincipalKgM2: inertia,
    simulatedTimeSecondsBefore: 0, simulatedTimeSecondsAfter: 0, exactMatch: true };
await writeFile(join(out, 'fixture.xml'), xml);
await writeFile(join(out, 'verification.json'), JSON.stringify(proof, null, 2) + '\n');
function render(checked: boolean): string {
    const rows = checked ? actual : expected;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">
      <rect width="1280" height="720" fill="#eff4f9"/><rect width="1280" height="8" fill="#246c96"/>
      <text x="45" y="62" class="title">${checked ? '2. Verify the actual compiled joint mechanics' : '1. Compile the declared mechanical model'}</text>
      <text x="45" y="106" class="subtitle">MuJoCo 3.9.0 · named scalar DOFs after a free root · typed observation</text>
      <text x="45" y="143" class="small">STATIC METADATA CHECK · no integration, firmware, calibration or balance claim</text>
      <rect x="45" y="181" width="1190" height="410" rx="16" fill="white" stroke="#ccd9e6"/>
      <text x="70" y="224" class="section">${checked ? 'Compiled values match every declared transfer' : 'Requested additional shaft inertia and losses'}</text>
      <text x="70" y="276" class="small">Joint</text><text x="310" y="276" class="small">DOF</text>
      <text x="425" y="276" class="small">Armature [kg·m²]</text><text x="680" y="276" class="small">Damping [N·m·s/rad]</text>
      <text x="1000" y="276" class="small">Friction loss [N·m]</text>
      ${rows.map((r, i) => `<text x="70" y="${323 + i * 62}" class="mono">${r.name}</text><text x="310" y="${323 + i * 62}" class="mono">${r.dofAdr}</text>
      <text x="425" y="${323 + i * 62}" class="mono">${r.armature.toExponential(1)}</text><text x="680" y="${323 + i * 62}" class="mono">${r.damping.toExponential(1)}</text>
      <text x="1000" y="${323 + i * 62}" class="mono">${r.frictionloss.toFixed(3)}</text>`).join('')}
      <line x1="70" y1="415" x2="1210" y2="415" stroke="#d7e1ec"/>
      <text x="70" y="458" class="section">Rigid wheel inertia remains separate</text>
      <text x="70" y="497" class="mono">Iyy = ${inertia[1].toExponential(8)} kg·m²</text>
      <text x="70" y="542" class="small">Native mechanics must be zero after an exactly verified transfer.</text>
      <text x="45" y="642" class="section">${checked ? 'PASS: exact compiled match; simulated time remains 0.000 s' : 'Compile only. No motor, joint or body advances.'}</text>
      <text x="45" y="687" class="small">Assumed generic shaft parameters · actual engine reads · source, XML and evidence retained</text>
      <style>text{font-family:'DejaVu Sans',sans-serif;fill:#203149}.title{font-size:34px;font-weight:700}.subtitle{font-size:23px}.section{font-size:23px;font-weight:700}.small{font-size:18px;fill:#465b76}.mono{font-size:24px;font-family:'DejaVu Sans Mono',monospace}</style></svg>`;
}
const temp = await mkdtemp(join(tmpdir(), 'kcad-mechanical-params-'));
try {
    for (const [i, checked] of [false, true].entries()) await sharp(Buffer.from(render(checked))).png().toFile(join(temp, `stage${i}.png`));
    for (let frame = 0; frame < 60; frame++) await copyFile(join(temp, `stage${frame < 20 ? 0 : 1}.png`), join(temp, `frame-${String(frame).padStart(3, '0')}.png`));
    await copyFile(join(temp, 'stage1.png'), join(out, 'poster.png'));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', '20', '-i', join(temp, 'frame-%03d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', join(out, 'demo.mp4')]);
    execFileSync('ffmpeg', ['-v', 'error', '-i', join(out, 'demo.mp4'), '-f', 'null', '-']);
    await writeFile(join(out, 'capture.json'), JSON.stringify({ invocation: 'npx tsx docs/demos/mechanical-joint-parameters-20261125/capture-demo.ts',
        fps: 20, durationSeconds: 3, width: 1280, height: 720, videoSha256: hash(await readFile(join(out, 'demo.mp4'))),
        decode: 'passed', visualInspection: 'pending' }, null, 2) + '\n');
} finally { await rm(temp, { recursive: true, force: true }); }
console.log(JSON.stringify(proof));
