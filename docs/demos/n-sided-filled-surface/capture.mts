// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Rebuild the N-sided filled-surface evidence from the real lowered model:
// verification.json and three 1280x720 frames. Run from the repository root:
//   npx tsx docs/demos/n-sided-filled-surface/capture.mts
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel } from '../../../src/modeling/buildModel';

const outputDir = resolve('docs/demos/n-sided-filled-surface');
const frameDir = resolve(outputDir, 'frames');
const fixturePath = resolve(outputDir, 'n-sided-filled-surface.kcad.ts');

type P = [number, number, number];
const PENTAGON: P[] = [
  [0, 0, 0],
  [60, 0, 0],
  [75, 30, 0],
  [30, 60, 0],
  [-20, 30, 0],
];
const THICKNESS = 3;

function shoelaceArea(points: P[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(twice) / 2;
}

function wrapped(shape: OcctBackend): unknown {
  return (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped;
}

async function measure(code: string) {
  const model = await buildModel({ code, fileName: 'n-sided-filled-surface.kcad.ts' });
  const errors = model.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join('\n'));
  const shape = model.rootShape as OcctBackend;
  const box = shape.boundingBox();
  const result = {
    surfaceAreaMm2: Number(shape.surfaceArea().toFixed(6)),
    volumeMm3: Number(shape.volume().toFixed(6)),
    bboxMm: { min: [...box.min], max: [...box.max] },
    solidComponents: shape.solidComponents().length,
    valid: isValidShape(getOC(), wrapped(shape)),
  };
  shape.dispose?.();
  return result;
}

export async function captureNSidedFilledSurfaceDemo() {
  await mkdir(frameDir, { recursive: true });
  await initOcct();

  const fixture = await readFile(fixturePath, 'utf8');
  const patchCode = fixture.replace(
    'return surfaceFromBoundary(boundary).thicken(3);',
    'return surfaceFromBoundary(boundary).toShape();',
  );
  if (patchCode === fixture) throw new Error('fixture return line changed; update capture.mts');

  const patch = await measure(patchCode);
  const solid = await measure(fixture);
  const expectedArea = shoelaceArea(PENTAGON);
  const expectedVolume = expectedArea * THICKNESS;

  const checks = {
    patchAreaMatchesShoelace: Math.abs(patch.surfaceAreaMm2 - expectedArea) < 0.01,
    solidVolumeMatchesAreaTimesThickness: Math.abs(solid.volumeMm3 - expectedVolume) < 0.01,
    oneValidSolid: solid.solidComponents === 1 && solid.valid,
    bottomAtZeroAndThicknessApplied:
      Math.abs(solid.bboxMm.min[2]!) < 1e-6 && Math.abs(solid.bboxMm.max[2]! - THICKNESS) < 1e-6,
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) throw new Error(`${name} failed`);
  }

  const verification = {
    recordedDate: '2026-12-03',
    kernel: 'Local OCCT model geometry',
    fixture: 'n-sided-filled-surface.kcad.ts',
    input: {
      boundaryCurves: PENTAGON.length,
      vertices: PENTAGON,
      thicknessMm: THICKNESS,
    },
    patch: {
      surfaceAreaMm2: patch.surfaceAreaMm2,
      analyticShoelaceAreaMm2: expectedArea,
    },
    solid: {
      volumeMm3: solid.volumeMm3,
      analyticVolumeMm3: expectedVolume,
      bboxMm: solid.bboxMm,
      solidComponents: solid.solidComponents,
      valid: solid.valid,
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
  const SCALE = 3.8;
  const CX = 360;
  const CY = 292;
  const project = ([x, y, z]: P): [number, number] => [
    CX + (x - y) * COS30 * SCALE,
    CY + ((x + y) * SIN30 - z) * SCALE,
  ];
  const poly = (points: P[], fill: string, stroke: string, opacity = 1) =>
    `<polygon points="${points.map((p) => project(p).join(',')).join(' ')}" fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-width="2.5"/>`;
  const line = (a: P, b: P, stroke: string, width = 2, dashed = false) => {
    const [x1, y1] = project(a);
    const [x2, y2] = project(b);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}"${dashed ? ' stroke-dasharray="9 7"' : ''}/>`;
  };

  const bottom = PENTAGON;
  const top = PENTAGON.map(([x, y]) => [x, y, THICKNESS] as P);

  function renderShape(phase: 0 | 1 | 2): string {
    if (phase === 0) {
      const outline = bottom.map((p, i) => line(p, bottom[(i + 1) % bottom.length]!, '#52e0c4', 3)).join('\n');
      return `${outline}
        ${bottom.map((p, i) => {
          const [x, y] = project(p);
          return `<circle cx="${x}" cy="${y}" r="6" fill="#111b26" stroke="#52e0c4" stroke-width="2.5"/>
            ${text(x + 12, y - 10, `B${i + 1}`, 14, '#9fb2c2', 700)}`;
        }).join('\n')}`;
    }
    if (phase === 1) {
      const outline = bottom.map((p, i) => line(p, bottom[(i + 1) % bottom.length]!, '#52e0c4', 2.5)).join('\n');
      return `${poly(bottom, '#2b4d5f', '#52e0c4', 0.95)}${outline}`;
    }
    const sides = bottom.map((p, i) => {
      const next = (i + 1) % bottom.length;
      const fill = ['#1f3341', '#1b2c3a', '#22394a', '#1d3040', '#203644'][i]!;
      return poly([p, bottom[next]!, top[next]!, top[i]!], fill, '#4e6679', 0.78);
    });
    const edges = [
      ...bottom.map((p, i) => line(p, bottom[(i + 1) % bottom.length]!, '#4e6679', 2.5)),
      ...top.map((p, i) => line(p, top[(i + 1) % top.length]!, '#52e0c4', 3)),
      ...bottom.map((p, i) => line(p, top[i]!, '#4e6679', 2.5)),
    ];
    return `${sides.join('\n')}${poly(top, '#2b4d5f', '#52e0c4', 0.95)}${edges.join('\n')}`;
  }

  function frame(phase: 0 | 1 | 2): string {
    const copy = [
      ['01 / BEFORE', `${PENTAGON.length} boundary curves close one five-sided loop. surfaceFromBoundary used to accept only 4.`],
      ['02 / FILLED PATCH', `One filled NURBS face closes the loop. Measured area ${patch.surfaceAreaMm2.toFixed(3)} mm², the polygon's shoelace area.`],
      ['03 / THICKENED SOLID', `thicken(${THICKNESS}) yields one valid ${solid.volumeMm3.toFixed(3)} mm³ solid = ${expectedArea.toFixed(1)} mm² x ${THICKNESS} mm.`],
    ][phase];
    const measurement = phase === 0
      ? `${text(760, 250, 'BOUNDARY CURVES', 16, '#9fb2c2', 700)}
         ${text(760, 292, String(PENTAGON.length), 40, '#ffca82', 700)}
         ${text(760, 336, 'closed loop, walk order', 18, '#aebdca', 500)}
         ${text(760, 398, 'OLD CONTRACT', 16, '#9fb2c2', 700)}
         ${text(760, 436, 'exactly 4', 26, '#f3f7fa', 700)}
         ${text(760, 468, '5 curves rejected', 17, '#aebdca', 500)}`
      : phase === 1
        ? `${text(760, 250, 'PATCH AREA', 16, '#9fb2c2', 700)}
         ${text(760, 292, `${patch.surfaceAreaMm2.toFixed(3)} mm²`, 30, '#52e0c4', 700)}
         ${text(760, 336, `shoelace: ${expectedArea.toFixed(3)} mm²`, 18, '#aebdca', 500)}
         ${text(760, 398, 'ONE FACE', 16, '#9fb2c2', 700)}
         ${text(760, 436, '3 ≤ N ≤ 64', 26, '#f3f7fa', 700)}
         ${text(760, 468, 'C0 / C1 / C2 per edge', 17, '#aebdca', 500)}`
        : `${text(760, 248, 'VOLUME', 15, '#9fb2c2', 700)}
         ${text(760, 282, `${solid.volumeMm3.toFixed(3)} mm³`, 26, '#52e0c4', 700)}
         ${text(760, 306, `analytic: ${expectedVolume.toFixed(3)} mm³`, 14, '#aebdca', 500)}
         ${text(760, 356, 'SOLID', 15, '#9fb2c2', 700)}
         ${text(760, 390, '1 valid body', 24, '#f3f7fa', 700)}
         ${text(760, 414, `${solid.solidComponents} solid component`, 14, '#aebdca', 500)}
         ${text(760, 462, `z = 0 to ${THICKNESS} mm`, 15, '#aebdca', 500)}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PY}" viewBox="0 0 ${PX} ${PY}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#111b26"/><stop offset="1" stop-color="#1d2b38"/></linearGradient>
      </defs>
      <rect width="${PX}" height="${PY}" fill="url(#bg)"/>
      <rect x="40" y="34" width="8" height="34" rx="4" fill="#52e0c4"/>
      ${text(66, 58, 'KERNELCAD  /  N-SIDED FILLED SURFACE', 16, '#9fb2c2', 700)}
      ${text(60, 116, 'Fill a loop that is not a quad.', 34, '#f3f7fa', 700)}
      ${text(60, 151, 'surfaceFromBoundary accepts 3 or more boundary curves, in walk order.', 18, '#aebdca', 500)}
      <rect x="60" y="184" width="640" height="330" rx="18" fill="#172531" stroke="#344655"/>
      ${text(86, 218, phase === 0 ? 'ISOMETRIC VIEW  ·  five open edges' : phase === 1 ? 'ISOMETRIC VIEW  ·  filled patch' : 'ISOMETRIC VIEW  ·  thickened solid', 14, '#9fb2c2', 700)}
      ${renderShape(phase)}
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
  captureNSidedFilledSurfaceDemo()
    .then(({ verification }) => console.log(JSON.stringify(verification, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
