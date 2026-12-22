// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../capture/captureSession';
import { createModelingApi } from '../../api';
import { RecomputeEngine } from '../../compute/recomputeEngine';
import { createOcctLowerer } from './occtLowerer';
import type { OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import { importObjBytes } from '../../../kernel/backends/occt/importObj';

// Blender 4.0.2 open tube: 32 sides, radius 20 mm, height 30 mm, no end caps.
const FIXTURE_DIR = resolve(process.cwd(), 'docs/demos/fromply-open-scan');
const SIDES = 32;
const TUBE_AREA = SIDES * 2 * 20 * Math.sin(Math.PI / SIDES) * 30;

const SHELL = 3; // TopAbs_ShapeEnum.TopAbs_SHELL

function shapeType(backend: OcctBackend): number {
  const raw = backend.getReplicadShape().wrapped.ShapeType() as number | { value: number };
  return typeof raw === 'number' ? raw : raw.value;
}

/** Each interior edge borders two triangles and each boundary edge one: B = 2E - 3F. */
function boundaryEdgeCount(backend: OcctBackend): number {
  const shape = backend.getReplicadShape();
  return 2 * shape.edges.length - 3 * shape.faces.length;
}

describe.each([
  ['fromPLY', 'open-tube.ply', 'ply'],
  ['fromOBJ', 'open-tube.obj', 'obj'],
] as const)('lib.%s allowOpen', (method, file, format) => {
  it('refuses the open mesh by default', async () => {
    const api = createModelingApi({ session: new CaptureSession(), scriptDir: FIXTURE_DIR });
    await expect(api.lib[method](file)).rejects.toMatchObject({ hint: expect.stringMatching(/allowOpen: true/) });
  });

  it('imports the open mesh as one open shell with the source area and bounds', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: dirname(resolve(FIXTURE_DIR, file)) });
    const shell = await api.lib[method](file, { allowOpen: true });
    const result = await new RecomputeEngine(createOcctLowerer(session)).run(
      session.getRecords(),
      { paramTable: session.paramTable },
    );
    const record = session.getRecords().find(candidate => candidate.id === shell.id)!;
    expect(record.metadata).toMatchObject({
      sourceFormat: format,
      geometryKind: 'mesh',
      triangleCount: 64,
      faceCount: 32,
      isSolid: false,
    });
    const shellBackend = result.shapes.get(shell.id)! as OcctBackend;
    expect(shapeType(shellBackend)).toBe(SHELL);
    // Blender writes 8 significant digits, so the facet area differs from the analytic value by ~1e-8 relative.
    expect(shellBackend.surfaceArea()).toBeCloseTo(TUBE_AREA, 3);
    const box = shellBackend.boundingBox();
    expect(box.min[2]).toBeCloseTo(0, 6);
    expect(box.max[2]).toBeCloseTo(30, 6);
    expect(box.max[1]).toBeCloseTo(20, 5);
    expect(shellBackend.getReplicadShape().faces).toHaveLength(64);
    expect(boundaryEdgeCount(shellBackend)).toBe(2 * SIDES);

    expect(result.diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toHaveLength(0);
  });
});

describe('allowOpen keeps the closed-mesh checks', () => {
  it('still refuses a closed OBJ cube wound inward', () => {
    const corners = ['0 0 0', '10 0 0', '10 10 0', '0 10 0', '0 0 10', '10 0 10', '10 10 10', '0 10 10'];
    // Clockwise seen from outside: every face points into the cube.
    const faces = ['1 2 3 4', '5 8 7 6', '1 5 6 2', '2 6 7 3', '3 7 8 4', '4 8 5 1'];
    const obj = [...corners.map(corner => `v ${corner}`), ...faces.map(face => `f ${face}`)].join('\n');
    expect(() => importObjBytes(new TextEncoder().encode(obj), { allowOpen: true })).toThrow(/inward/);
  });
});
