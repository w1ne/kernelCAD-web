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
import type { Shape } from '../../capture/proxy';

const fixtures = [
  ['ASCII', 'examples/interoperability/ply-l-bracket/l-bracket.ply'],
  ['ASCII with face texture coordinates', 'docs/demos/fromply-face-texcoord/l-bracket.ply'],
  ['big-endian', 'docs/demos/fromply-big-endian/l-bracket.ply'],
  ['Blender ASCII with a loose edge element', 'docs/demos/fromply-blender-edges/l-bracket.ply'],
] as const;
const L_BRACKET_VOLUME = (40 * 10 + 10 * 20) * 5;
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

describe('lib.fromPLY', () => {
  it.each(fixtures)('imports a %s polygon mesh as a valid faceted solid that accepts a boolean', async (_encoding, path) => {
    const fixture = resolve(process.cwd(), path);
    const session = new CaptureSession();
    const api = createModelingApi({ session, scriptDir: dirname(fixture) });
    const fromPLY = Reflect.get(api.lib, 'fromPLY') as ((path: string) => Promise<Shape>) | undefined;
    expect(fromPLY, 'lib.fromPLY(path) must be available for a closed PLY mesh').toBeTypeOf('function');

    const imported = await fromPLY!.call(api.lib, 'l-bracket.ply');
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
      sourceFormat: 'ply',
      geometryKind: 'mesh',
      triangleCount: 20,
      faceCount: 8,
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
});
