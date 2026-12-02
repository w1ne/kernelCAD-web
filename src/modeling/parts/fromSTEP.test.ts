// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/lib/parts/fromSTEP.test.ts
//
// Round-trip smoke for the `lib.fromSTEP(path)` global. Generates a STEP
// blob in-process (export a box from OcctBackend), writes it to a tmp file,
// then imports it via the runtime API and asserts the resulting Shape
// composes with translate / color / volume.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getOC, makeBox, makeCompound } from 'replicad';
import { CaptureSession } from '../capture/captureSession';
import { createModelingApi } from '../api';
import { OcctBackend, initOcct } from '../../kernel/backends/occt/occtBackend';
import { RecomputeEngine } from '../compute/recomputeEngine';
import { OcctLowerer } from '../backends/occt/occtLowerer';

let stepPath: string;
let tmpDir: string;

beforeAll(async () => {
  await initOcct();
  const box = OcctBackend.box(20, 30, 40, false);
  const bytes = await box.exportSTEPAsync();
  tmpDir = mkdtempSync(join(tmpdir(), 'kcad-fromstep-'));
  stepPath = join(tmpDir, 'box.step');
  writeFileSync(stepPath, bytes);
  // A multi-body STEP part: two 20 mm cubes that overlap by 10 x 20 x 20.
  const overlapping = new OcctBackend(
    makeCompound([makeBox([0, 0, 0], [20, 20, 20]), makeBox([10, 0, 0], [30, 20, 20])]) as never,
  );
  writeFileSync(join(tmpDir, 'overlapping-bodies.step'), await overlapping.exportSTEPAsync());
});

function validBrep(backend: OcctBackend): boolean {
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(backend.getReplicadShape().wrapped, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('lib.fromSTEP', () => {
  it('imports a STEP file and returns a Shape with positive volume', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });

    const shape = await api.lib.fromSTEP('box.step');
    expect(shape).toBeDefined();

    const records = session.getRecords();
    expect(records).toHaveLength(1);
    expect(records[0].kind).toBe('importedStep');

    const lowerer = new OcctLowerer();
    lowerer.importedGeometry = session.importedGeometry;
    const engine = new RecomputeEngine(lowerer);
    const result = await engine.run(records, { paramTable: session.paramTable });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);

    const lowered = result.shapes.get(records[0].id);
    expect(lowered).toBeDefined();
    const backend = lowered as OcctBackend;
    expect(backend.volume()).toBeGreaterThan(0);
    // 20 * 30 * 40 = 24000 mm³ — leave headroom for STEP rounding.
    expect(backend.volume()).toBeGreaterThan(23000);
    expect(backend.volume()).toBeLessThan(25000);
  });

  it('composes with .translate and .color', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });

    const shape = await api.lib.fromSTEP('box.step');
    const moved = shape.translate(10, 20, 30).color('servo');
    expect(moved).toBeDefined();

    const lowerer = new OcctLowerer();
    lowerer.importedGeometry = session.importedGeometry;
    const engine = new RecomputeEngine(lowerer);
    const result = await engine.run(session.getRecords(), { paramTable: session.paramTable });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });

  it('accepts absolute paths', async () => {
    const session = new CaptureSession();
    // Note: scriptDir omitted on purpose — abs path should work without it.
    const api = createModelingApi({ session });
    const shape = await api.lib.fromSTEP(stepPath);
    expect(shape).toBeDefined();
  });

  it('emits a structured diagnostic for missing files', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });
    await expect(api.lib.fromSTEP('does-not-exist.step')).rejects.toThrowError(/cannot read STEP/);
  });

  it('keeps native SolidWorks parts off the STEP reader and points to the native importer', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });
    await expect(api.lib.fromSTEP('body.sldprt')).rejects.toMatchObject({
      code: 'feature.invalid-args',
      message: expect.stringContaining('lib.fromNativeCAD'),
      hint: expect.stringContaining('lib.fromNativeCAD'),
    });
    expect(session.getRecords()).toHaveLength(0);
  });

  it('intersects an imported compound of overlapping solids', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });
    const imported = await api.lib.fromSTEP('overlapping-bodies.step');
    // [5, 25] x [5, 15] x [5, 15] lies inside the union of the two cubes and crosses both.
    const common = imported.intersect(api.box(20, 10, 10, false).translate(5, 5, 5));

    const lowerer = new OcctLowerer();
    lowerer.importedGeometry = session.importedGeometry;
    const result = await new RecomputeEngine(lowerer).run(session.getRecords(), { paramTable: session.paramTable });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);

    const backend = result.shapes.get(common.id) as OcctBackend;
    expect(backend.volume()).toBeCloseTo(20 * 10 * 10, 3);
    const box = backend.boundingBox();
    expect(box.min.map((v) => Number(v.toFixed(3)))).toEqual([5, 5, 5]);
    expect(box.max.map((v) => Number(v.toFixed(3)))).toEqual([25, 15, 15]);
    expect(validBrep(backend)).toBe(true);
  });

  it('rejects empty path', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: tmpDir });
    await expect(api.lib.fromSTEP('')).rejects.toThrowError(/non-empty string/);
  });
});
