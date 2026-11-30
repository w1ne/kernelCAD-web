// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { dirname, resolve } from 'node:path';
import { getOC } from 'replicad';
import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../capture/captureSession';
import { createModelingApi } from '../../api';
import { RecomputeEngine } from '../../compute/recomputeEngine';
import { createOcctLowerer } from './occtLowerer';
import type { OcctBackend } from '../../../kernel/backends/occt/occtBackend';

const fixture = resolve(process.cwd(), 'examples/interoperability/iges-cube/cube-10x10mm.igs');

function validBrep(backend: OcctBackend): boolean {
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(backend.getReplicadShape().wrapped, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

describe('lib.fromIGES', () => {
  it('imports a closed IGES solid as a valid faceted B-rep that accepts a boolean', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: dirname(fixture) });
    const imported = await api.lib.fromIGES('cube-10x10mm.igs');
    const drilled = imported.subtract(api.cylinder(12, 2).translate(0, 5, -6));
    const result = await new RecomputeEngine(createOcctLowerer(session)).run(
      session.getRecords(),
      { paramTable: session.paramTable },
    );
    const importedBackend = result.shapes.get(imported.id)! as OcctBackend;
    const drilledBackend = result.shapes.get(drilled.id)! as OcctBackend;
    const record = session.getRecords().find(candidate => candidate.id === imported.id)!;

    expect(record.kind).toBe('importedStl');
    expect(record.metadata).toMatchObject({
      sourceFormat: 'iges',
      geometryKind: 'mesh',
      triangleCount: 12,
      faceCount: 6,
      isSolid: true,
      linearDeflectionMm: 0.05,
      angularDeflectionRad: 0.5,
    });
    expect(importedBackend.volume()).toBeCloseTo(1000, 6);
    expect(importedBackend.surfaceArea()).toBeCloseTo(600, 6);
    expect(importedBackend.boundingBox()).toEqual({ min: [-5, 0, -5], max: [5, 10, 5] });
    expect(validBrep(importedBackend)).toBe(true);
    expect(drilledBackend.volume()).toBeCloseTo(1000 - 40 * Math.PI, 2);
    expect(validBrep(drilledBackend)).toBe(true);
    expect(result.diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toHaveLength(0);
  });

  it('reports an actionable error when the translated mesh exceeds the sewing triangle limit', async () => {
    const api = createModelingApi({ session: new CaptureSession(), scriptDir: dirname(fixture) });
    await expect(api.lib.fromIGES('cube-10x10mm.igs', { maxTriangles: 11 })).rejects.toMatchObject({
      hint: expect.stringContaining('fromIGES.too-many-triangles'),
    });
  });

  it('reports invalid tessellation options with the option path and received value', async () => {
    const api = createModelingApi({ session: new CaptureSession(), scriptDir: dirname(fixture) });
    await expect(api.lib.fromIGES('cube-10x10mm.igs', { angularDeflectionRad: 0 })).rejects.toMatchObject({
      name: 'KernelError',
      code: 'feature.invalid-args',
      message: expect.stringContaining(
        'lib.fromIGES(path, opts?): opts.angularDeflectionRad — got 0 (number); requires a finite positive number.',
      ),
      hint: expect.stringContaining('invalid-args.lib.fromIGES.options'),
    });
  });
});
