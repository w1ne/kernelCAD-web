// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import { CaptureSession } from '../../capture/captureSession';
import { createModelingApi } from '../../api';
import { RecomputeEngine } from '../../compute/recomputeEngine';
import { createOcctLowerer } from './occtLowerer';
import type { Vec3 } from '../../../shared/intent/types';

// A 10 mm wide flat floor (z = 0, x in [-10, 0]) meets a radius 10 quarter
// cylinder (axis along y through x = 10, z = 0) at a 90 degree crease on x = z = 0.
const R = 10;
const W = 10;
const T = 2;

/** Thick side above the floor and outside the cylinder: the offsets cross at the concave crease. */
const CONCAVE_VOLUME = W * (40 + 11 * Math.PI - Math.sqrt(140) - 72 * Math.asin(1 / 6));
/** Thick side below the floor and inside the cylinder: a radius T arc fills the convex crease. */
const CONVEX_VOLUME = W * (2 * R + R * Math.PI);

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

async function thickenCreased(flip: boolean) {
  const session = new CaptureSession();
  const api = createModelingApi({ session, scriptDir: '.' });
  // Reversing the v rows flips both face normals, so thicken goes to the other side.
  const rows = (a: Vec3, b: Vec3): Vec3[] => (flip ? [b, a] : [a, b]);
  const floor = api.nurbsSurface({
    controls: [rows([-10, 0, 0], [-10, W, 0]), rows([0, 0, 0], [0, W, 0])],
    degree: { u: 1, v: 1 },
  });
  const quarter = api.nurbsSurface({
    controls: [rows([0, 0, 0], [0, W, 0]), rows([0, 0, R], [0, W, R]), rows([R, 0, R], [R, W, R])],
    weights: [[1, 1], [Math.SQRT1_2, Math.SQRT1_2], [1, 1]],
    degree: { u: 2, v: 1 },
  });
  const solid = api.sew([floor, quarter]).thicken(T);
  // cylinder(h, r): a 4 mm bore through the floor, clear of the crease.
  const bored = solid.subtract(api.cylinder(20, 2).translate([-5, 5, -5]));
  const result = await new RecomputeEngine(createOcctLowerer(session)).run(session.getRecords(), { paramTable: session.paramTable });
  expect(result.diagnostics.filter(diagnostic => diagnostic.severity === 'error')).toHaveLength(0);
  return {
    solid: result.shapes.get(solid.id)! as OcctBackend,
    bored: result.shapes.get(bored.id)! as OcctBackend,
  };
}

describe('Shape.thicken on a creased curved shell', () => {
  beforeAll(async () => { await initOcct(); }, 60_000);

  it('trims the offsets where they cross at a concave crease', async () => {
    const { solid, bored } = await thickenCreased(false);
    const measured = measure(solid);
    expect(measured.valid).toBe(true);
    // MakeThickSolidBySimple: 515.946 mm3 by BRepGProp (490.3 tessellated) with 2.83 mm edge tolerance.
    expect(measured.signedVolume).toBeCloseTo(CONCAVE_VOLUME, 4);
    expect(measured.maxEdgeTolerance).toBeLessThan(1e-4);
    const box = solid.boundingBox();
    expect(box.min).toEqual([expect.closeTo(-10, 3), expect.closeTo(0, 3), expect.closeTo(0, 3)]);
    expect(box.max).toEqual([expect.closeTo(R, 3), expect.closeTo(W, 3), expect.closeTo(R + T, 3)]);
    expect(solid.volume() - bored.volume()).toBeCloseTo(Math.PI * 4 * T, 3);
    expect(measure(bored).valid).toBe(true);
  }, 120_000);

  it('fills a convex crease with a radius-t arc', async () => {
    const { solid, bored } = await thickenCreased(true);
    const measured = measure(solid);
    expect(measured.valid).toBe(true);
    expect(measured.signedVolume).toBeCloseTo(CONVEX_VOLUME, 4);
    expect(measured.maxEdgeTolerance).toBeLessThan(1e-4);
    const box = solid.boundingBox();
    expect(box.min).toEqual([expect.closeTo(-10, 3), expect.closeTo(0, 3), expect.closeTo(-T, 3)]);
    expect(box.max).toEqual([expect.closeTo(R, 3), expect.closeTo(W, 3), expect.closeTo(R, 3)]);
    expect(solid.volume() - bored.volume()).toBeCloseTo(Math.PI * 4 * T, 3);
    expect(measure(bored).valid).toBe(true);
  }, 120_000);
});
