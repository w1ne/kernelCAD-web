// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { CaptureSession } from '../../capture/captureSession';
import { createModelingApi } from '../../api';
import { RecomputeEngine } from '../../compute/recomputeEngine';
import { createOcctLowerer } from './occtLowerer';
import type { OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import type { Shape } from '../../capture/proxy';

// Blender 4.0.2 open tube: 32 sides, radius 20 mm, height 30 mm, no end caps, normals outward.
const TUBE_DIR = resolve(process.cwd(), 'docs/demos/fromply-open-scan');
const SIDES = 32;
const T = 2;
// Each facet moves out by T, so the section is the annulus between two 32-gons whose apothems differ by T.
const APOTHEM = 20 * Math.cos(Math.PI / SIDES);
const TUBE_VOLUME = 30 * SIDES * Math.tan(Math.PI / SIDES) * ((APOTHEM + T) ** 2 - APOTHEM ** 2);

function measure(backend: OcctBackend) {
  const oc = getOC() as any;
  const shape = backend.getReplicadShape().wrapped;
  const props = new oc.GProp_GProps_1();
  const analyzer = new oc.BRepCheck_Analyzer(shape, false, false);
  let maxEdgeTolerance = 0;
  for (const edge of backend.getReplicadShape().edges) {
    maxEdgeTolerance = Math.max(maxEdgeTolerance, oc.BRep_Tool.Tolerance_2(edge.wrapped));
  }
  try {
    oc.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
    return { signedVolume: props.Mass() as number, valid: Boolean(analyzer.IsValid_2()), maxEdgeTolerance };
  } finally {
    props.delete?.();
    analyzer.delete?.();
  }
}

type Api = ReturnType<typeof createModelingApi>;

async function thickenObj(dir: string, file: string, bore: (api: Api) => Shape) {
  const session = new CaptureSession();
  const api = createModelingApi({ session, scriptDir: dir });
  const shell = await api.lib.fromOBJ(file, { allowOpen: true });
  const solid = shell.thicken(T);
  const bored = solid.subtract(bore(api));
  const result = await new RecomputeEngine(createOcctLowerer(session)).run(session.getRecords(), { paramTable: session.paramTable });
  expect(result.diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toHaveLength(0);
  return {
    solid: result.shapes.get(solid.id)! as OcctBackend,
    bored: result.shapes.get(bored.id)! as OcctBackend,
  };
}

// cylinder(h, r): a 6 mm bore along x through the +x tube wall.
const tubeBore = (api: Api) => api.cylinder(10, 3).rotate([0, 1, 0], 90).translate([15, 0, 15]);

describe('Shape.thicken on a polyhedral open shell', () => {
  it('thickens the faceted Blender tube to the mitered annulus volume with tight edges', async () => {
    const { solid } = await thickenObj(TUBE_DIR, 'open-tube.obj', tubeBore);
    const measured = measure(solid);
    expect(measured.valid).toBe(true);
    // MakeThickSolidBySimple: 5072.2 mm3 with 0.392 mm edge tolerance.
    expect(measured.signedVolume).toBeCloseTo(TUBE_VOLUME, 3);
    expect(measured.maxEdgeTolerance).toBeLessThan(1e-6);
    const box = solid.boundingBox();
    // Crease vertices sit on the bisector at T / cos(pi / SIDES) from the source vertex.
    expect(box.max[0]).toBeCloseTo(20 + T / Math.cos(Math.PI / SIDES), 5);
    expect(box.min[2]).toBeCloseTo(0, 6);
    expect(box.max[2]).toBeCloseTo(30, 6);
  }, 120_000);

  it('bores through the thickened tube wall', async () => {
    const { solid, bored } = await thickenObj(TUBE_DIR, 'open-tube.obj', tubeBore);
    const removed = solid.volume() - bored.volume();
    // The bore crosses a 2 mm wall at a crease: about pi * 3^2 * 2 = 56.5 mm3 (BySimple removed 40.1).
    expect(removed).toBeGreaterThan(Math.PI * 9 * T);
    expect(removed).toBeLessThan(Math.PI * 9 * T * 1.05);
    expect(measure(bored).valid).toBe(true);
  }, 120_000);

  it('miters a 90 degree crease of an L-shaped shell to the exact section', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kcad-thicken-l-'));
    // Floor (normal +z) and wall (normal +x) share the edge x = z = 0.
    writeFileSync(join(dir, 'l.obj'), [
      'v 0 0 0', 'v 10 0 0', 'v 10 10 0', 'v 0 10 0', 'v 0 10 10', 'v 0 0 10',
      'f 1 2 3 4', 'f 1 4 5 6',
    ].join('\n'));
    // A 6 mm bore down through the floor, clear of the wall.
    const { solid, bored } = await thickenObj(dir, 'l.obj', api => api.cylinder(10, 3).translate([5, 5, -1]));
    const measured = measure(solid);
    expect(measured.valid).toBe(true);
    // Section: 10 x 2 floor plus 2 x 8 wall above it, 10 mm deep.
    expect(measured.signedVolume).toBeCloseTo(360, 6);
    const box = solid.boundingBox();
    expect(box.min).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6), expect.closeTo(0, 6)]);
    expect(box.max).toEqual([expect.closeTo(10, 6), expect.closeTo(10, 6), expect.closeTo(10, 6)]);
    expect(bored.volume()).toBeCloseTo(360 - Math.PI * 9 * T, 4);
  }, 120_000);
});
