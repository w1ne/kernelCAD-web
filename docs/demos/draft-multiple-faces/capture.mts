// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Rebuild the multi-face draft evidence from the real lowered model:
// verification.json and three 1280x720 frames. Run from the repository root:
//   npx tsx docs/demos/draft-multiple-faces/capture.mts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const outputDir = resolve('docs/demos/draft-multiple-faces');
const frameDir = resolve(outputDir, 'frames');
const fixturePath = resolve(outputDir, 'draft-multiple-faces.kcad.ts');

const W = 40;
const D = 30;
const H = 20;
const ANGLE_DEG = 5;
const T = Math.tan((ANGLE_DEG * Math.PI) / 180);
const BOX_VOLUME = W * D * H;
const FOUR_FACE_VOLUME = BOX_VOLUME - 2 * T * (W + D) * (H * H) / 2 + 4 * T * T * (H * H * H) / 3;
const TOP_INSET = H * T;

const SEQUENTIAL = `
  let body = box(${W}, ${D}, ${H});
  for (const face of ['front', 'back', 'left', 'right']) {
    body = body.draft(${ANGLE_DEG}, { face, neutralPlane: 'bottom', pullDir: [0, 0, 1] });
  }
  return body;
`;

function wrapped(shape: OcctBackend): unknown {
  return (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped;
}

async function measure(code: string) {
  const model = await buildModel({ code, fileName: 'draft-multiple-faces.kcad.ts' });
  const errors = model.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join('\n'));
  const shape = model.rootShape as OcctBackend;
  const box = shape.boundingBox();
  const result = {
    volumeMm3: shape.volume(),
    bboxMm: { min: [...box.min], max: [...box.max] },
    solidComponents: shape.solidComponents().length,
    valid: isValidShape(getOC(), wrapped(shape)),
  };
  shape.dispose?.();
  return result;
}

export async function captureDraftMultipleFacesDemo() {
  await mkdir(frameDir, { recursive: true });
  await initOcct();

  const fixture = await readFile(fixturePath, 'utf8');
  const before = await measure(`return box(${W}, ${D}, ${H});`);
  const after = await measure(fixture);
  const sequential = await measure(SEQUENTIAL);

  const checks = {
    beforeVolumeMm3: Number(before.volumeMm3.toFixed(4)),
    multiFaceVolumeMm3: Number(after.volumeMm3.toFixed(4)),
    analyticVolumeMm3: Number(FOUR_FACE_VOLUME.toFixed(4)),
    volumeMatchesAnalytic: Math.abs(after.volumeMm3 - FOUR_FACE_VOLUME) < 1e-3,
    volumeMatchesSequential: Math.abs(after.volumeMm3 - sequential.volumeMm3) < 1e-6,
    topInsetMm: Number(TOP_INSET.toFixed(4)),
    bottomFootprintUnchanged: Math.abs(after.bboxMm.max[0]! - W) < 1e-6 &&
      Math.abs(after.bboxMm.max[1]! - D) < 1e-6 &&
      Math.abs(after.bboxMm.min[2]!) < 1e-6,
    oneValidSolid: after.solidComponents === 1 && after.valid,
    sequentialOneValidSolid: sequential.solidComponents === 1 && sequential.valid,
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (typeof ok === 'boolean' && !ok) throw new Error(`${name} failed`);
  }

  const verification = {
    recordedDate: '2026-12-03',
    kernel: 'Local OCCT model geometry',
    fixture: 'draft-multiple-faces.kcad.ts',
    input: {
      boxMm: [W, D, H],
      draftedFaces: ['front', 'back', 'left', 'right'],
      neutralPlane: 'bottom',
      pullDir: [0, 0, 1],
      angleDeg: ANGLE_DEG,
    },
    before: {
      volumeMm3: Number(before.volumeMm3.toFixed(4)),
    },
    afterMultiFace: {
      volumeMm3: Number(after.volumeMm3.toFixed(4)),
      bboxMm: after.bboxMm,
      solidComponents: after.solidComponents,
      valid: after.valid,
    },
    afterSequential: {
      volumeMm3: Number(sequential.volumeMm3.toFixed(4)),
      solidComponents: sequential.solidComponents,
      valid: sequential.valid,
    },
    checks,
    scope: 'Local model validation only; not a deployed-behavior or hardware-acceptance claim.',
  };
  await writeFile(resolve(outputDir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`);

  const PX = 1280;
  const PY = 720;
  const text = (x: number, y: number, value: string, size = 20, fill = '#d8e1e8', weight = 500) =>
    `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" font-family="Inter, Arial, sans-serif">${value}</text>`;

  // Isometric projection. World x/y are the footprint; z is up.
  const COS30 = Math.cos(Math.PI / 6);
  const SIN30 = 0.5;
  const SCALE = 5.2;
  const CX = 372;
  const CY = 326;
  const project = ([x, y, z]: [number, number, number]): [number, number] => [
    CX + (x - y) * COS30 * SCALE,
    CY + ((x + y) * SIN30 - z) * SCALE,
  ];
  const poly = (points: Array<[number, number, number]>, fill: string, stroke: string, opacity = 1, dashed = false) =>
    `<polygon points="${points.map((p) => project(p).join(',')).join(' ')}" fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-width="2.5"${dashed ? ' stroke-dasharray="9 7"' : ''}/>`;
  const line = (a: [number, number, number], b: [number, number, number], stroke: string, width = 2, dashed = false) => {
    const [x1, y1] = project(a);
    const [x2, y2] = project(b);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}"${dashed ? ' stroke-dasharray="9 7"' : ''}/>`;
  };

  const boxCorners = {
    b: [[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]] as Array<[number, number, number]>,
  };
  const inset = TOP_INSET;
  const taperedTop = [
    [inset, inset, H],
    [W - inset, inset, H],
    [W - inset, D - inset, H],
    [inset, D - inset, H],
  ] as Array<[number, number, number]>;

  function solid(phase: 0 | 1 | 2): string {
    const top = phase === 0 ? boxCorners.b.map(([x, y]) => [x, y, H] as [number, number, number]) : taperedTop;
    const bottom = boxCorners.b;
    const edges: string[] = [];
    for (let i = 0; i < 4; i++) {
      edges.push(line(bottom[i]!, bottom[(i + 1) % 4]!, '#4e6679', 2.5));
      edges.push(line(top[i]!, top[(i + 1) % 4]!, '#52e0c4', 3));
      edges.push(line(bottom[i]!, top[i]!, '#4e6679', 2.5));
    }
    const sideFill = phase === 0 ? '#1b2c3a' : '#1f3341';
    return `${poly(bottom, '#172531', '#4e6679', 0.85)}
      ${poly([bottom[0]!, bottom[1]!, top[1]!, top[0]!], sideFill, '#4e6679', 0.7)}
      ${poly([bottom[1]!, bottom[2]!, top[2]!, top[1]!], sideFill, '#4e6679', 0.55)}
      ${poly([bottom[2]!, bottom[3]!, top[3]!, top[2]!], sideFill, '#4e6679', 0.4)}
      ${poly([bottom[3]!, bottom[0]!, top[0]!, top[3]!], sideFill, '#4e6679', 0.5)}
      ${poly(top, phase === 0 ? '#22394a' : '#2b4d5f', phase === 0 ? '#4e6679' : '#52e0c4', 0.95)}
      ${edges.join('\n')}`;
  }

  function frame(phase: 0 | 1 | 2): string {
    const copy = [
      ['01 / BEFORE', `A ${W} × ${D} × ${H} box: ${BOX_VOLUME.toFixed(0)} mm³. Every side wall is vertical.`],
      ['02 / FOUR WALLS, ONE FEATURE', `draft(${ANGLE_DEG}, { face: ['front', 'back', 'left', 'right'] }). The top face shrinks ${(2 * inset).toFixed(3)} mm per axis.`],
      ['03 / ONE CALL EQUALS FOUR CALLS', `The multi-face feature builds the same ${after.volumeMm3.toFixed(1)} mm³ solid as four single-face draft() calls.`],
    ][phase];
    const measurement = phase === 0
      ? `${text(760, 250, 'SIDE WALLS', 16, '#9fb2c2', 700)}
         ${text(760, 292, 'vertical', 34, '#ffca82', 700)}
         ${text(760, 336, `${W} × ${D} × ${H} mm`, 18, '#aebdca', 500)}
         ${text(760, 398, 'VOLUME', 16, '#9fb2c2', 700)}
         ${text(760, 436, `${before.volumeMm3.toFixed(1)} mm³`, 26, '#f3f7fa', 700)}
         ${text(760, 468, 'one valid solid', 17, '#aebdca', 500)}`
      : phase === 1
        ? `${text(760, 250, 'VOLUME', 16, '#9fb2c2', 700)}
         ${text(760, 292, `${after.volumeMm3.toFixed(1)} mm³`, 30, '#52e0c4', 700)}
         ${text(760, 336, `${(after.volumeMm3 - before.volumeMm3).toFixed(1)} mm³`, 18, '#aebdca', 500)}
         ${text(760, 380, `analytic: ${FOUR_FACE_VOLUME.toFixed(1)} mm³`, 16, '#aebdca', 500)}
         ${text(760, 430, 'TOP FACE', 16, '#9fb2c2', 700)}
         ${text(760, 468, `${(W - 2 * inset).toFixed(3)} × ${(D - 2 * inset).toFixed(3)} mm`, 22, '#f3f7fa', 700)}
         ${text(760, 500, `inset ${inset.toFixed(3)} mm per side`, 16, '#52e0c4', 500)}`
        : `${text(760, 248, 'ONE draft() CALL', 15, '#9fb2c2', 700)}
         ${text(760, 282, `${after.volumeMm3.toFixed(1)} mm³`, 24, '#52e0c4', 700)}
         ${text(760, 306, 'face, face_2, face_3, face_4', 14, '#aebdca', 500)}
         ${text(760, 356, 'FOUR SINGLE-CALL LOOP', 15, '#9fb2c2', 700)}
         ${text(760, 390, `${sequential.volumeMm3.toFixed(1)} mm³`, 24, '#ffb85c', 700)}
         ${text(760, 414, 'same valid solid', 14, '#aebdca', 500)}
         ${text(760, 462, 'one pull direction,', 15, '#aebdca', 500)}
         ${text(760, 484, 'one neutral plane', 15, '#aebdca', 500)}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PY}" viewBox="0 0 ${PX} ${PY}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#111b26"/><stop offset="1" stop-color="#1d2b38"/></linearGradient>
      </defs>
      <rect width="${PX}" height="${PY}" fill="url(#bg)"/>
      <rect x="40" y="34" width="8" height="34" rx="4" fill="#52e0c4"/>
      ${text(66, 58, 'KERNELCAD  /  MULTI-FACE DRAFT', 16, '#9fb2c2', 700)}
      ${text(60, 116, 'Taper four walls in one feature.', 34, '#f3f7fa', 700)}
      ${text(60, 151, 'draft() accepts an array of faces and applies one pull direction and neutral plane.', 18, '#aebdca', 500)}
      <rect x="60" y="184" width="640" height="330" rx="18" fill="#172531" stroke="#344655"/>
      ${text(86, 218, phase === 2 ? 'ISOMETRIC VIEW  ·  one call' : 'ISOMETRIC VIEW  ·  bottom plane fixed', 14, '#9fb2c2', 700)}
      ${solid(phase)}
      <rect x="730" y="184" width="490" height="330" rx="18" fill="#172531" stroke="#344655"/>
      ${text(756, 218, 'MEASURED', 14, '#9fb2c2', 700)}
      ${measurement}
      <rect x="60" y="546" width="1160" height="92" rx="16" fill="#223442" stroke="#344655"/>
      ${text(88, 582, copy[0], 17, '#52e0c4', 700)}
      ${text(88, 610, copy[1], 16, '#c7d3dd', 500)}
      ${text(1090, 610, 'local OCCT', 13, '#9fb2c2', 600)}
    </svg>`;
  }

  for (const phase of [0, 1, 2] as const) {
    const svg = frame(phase);
    await sharp(Buffer.from(svg)).png().toFile(resolve(frameDir, `frame-${String(phase + 1).padStart(2, '0')}.png`));
  }
  return { verification, frameDir };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  captureDraftMultipleFacesDemo()
    .then(({ verification }) => console.log(JSON.stringify(verification, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
