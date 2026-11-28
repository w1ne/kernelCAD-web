// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { basename, dirname, resolve } from 'node:path';
import { getOC } from 'replicad';
import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../capture/captureSession';
import { createModelingApi } from '../../api';
import { RecomputeEngine } from '../../compute/recomputeEngine';
import { createOcctLowerer } from './occtLowerer';
import type { OcctBackend } from '../../../kernel/backends/occt/occtBackend';

// 40 x 30 mm L profile, 10 mm legs, 5 mm thick; both caps are non-convex hexagons.
const fixture = resolve(process.cwd(), 'examples/interoperability/obj-l-bracket/l-bracket.obj');
const L_BRACKET_VOLUME = (40 * 10 + 10 * 20) * 5;
// Two 600 mm^2 caps plus a 140 mm perimeter at 5 mm. A cap triangulated as a
// fan folds over itself: volume stays right, unsigned area does not.
const L_BRACKET_AREA = 2 * 600 + 140 * 5;

function validBrep(backend: OcctBackend): boolean {
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(backend.getReplicadShape().wrapped, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

describe('lib.fromOBJ', () => {
  it('imports a closed OBJ with non-convex n-gon caps as a valid solid that accepts a boolean', async () => {
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: dirname(fixture) });
    const imported = await api.lib.fromOBJ(basename(fixture));
    // A 4 mm through hole in the long leg at (25, 5).
    const drilled = imported.subtract(api.cylinder(7, 2).translate(25, 5, -1));
    const result = await new RecomputeEngine(createOcctLowerer(session)).run(
      session.getRecords(),
      { paramTable: session.paramTable },
    );
    const sourceBackend = result.shapes.get(imported.id)! as OcctBackend;
    const drilledBackend = result.shapes.get(drilled.id)! as OcctBackend;

    const record = session.getRecords().find(candidate => candidate.id === imported.id)!;
    expect(record.kind).toBe('importedStl');
    expect(record.metadata).toMatchObject({
      sourceFormat: 'obj',
      geometryKind: 'mesh',
      triangleCount: 20,
      isSolid: true,
    });
    expect(sourceBackend.volume()).toBeCloseTo(L_BRACKET_VOLUME, 6);
    expect(sourceBackend.surfaceArea()).toBeCloseTo(L_BRACKET_AREA, 6);
    expect(sourceBackend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(sourceBackend)).toBe(true);
    expect(drilledBackend.volume()).toBeCloseTo(L_BRACKET_VOLUME - 4 * Math.PI * 5, 2);
    expect(validBrep(drilledBackend)).toBe(true);
    expect(result.diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toHaveLength(0);
  });

  it('gives triangle-budget guidance when the bounded import limit is exceeded', async () => {
    const api = createModelingApi({ session: new CaptureSession(), scriptDir: dirname(fixture) });
    await expect(api.lib.fromOBJ(basename(fixture), { maxTriangles: 19 })).rejects.toMatchObject({
      hint: expect.stringContaining('fromOBJ.too-many-triangles'),
    });
  });
});
