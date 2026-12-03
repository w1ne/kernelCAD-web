// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// `draft(angleDeg, { face })` used to accept exactly one face. Tapering a
// molded part therefore needed one `.draft()` call per wall, and an array was
// rejected as a malformed FaceQuery. These tests pin the multi-face form: one
// feature records `face`, `face_2`, … and tapers every selected face about one
// pull direction and one neutral plane.
//
// The expected volumes are analytic. A box W x D x H tapered by angle a about
// its bottom plane with pull +Z shrinks each drafted wall linearly, so the
// cross-section at height z is (W - 2 t z)(D - 2 t z) with t = tan(a).
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { buildModel, type BuiltModel } from '../../../src/modeling/buildModel';

const W = 40;
const D = 30;
const H = 20;
const BOX_VOLUME = W * D * H;
const ANGLE_DEG = 2;
const T = Math.tan((ANGLE_DEG * Math.PI) / 180);

// Four drafted walls: integral of (W - 2tz)(D - 2tz) dz from 0 to H.
const FOUR_FACE_VOLUME = BOX_VOLUME - 2 * T * (W + D) * (H * H) / 2 + 4 * T * T * (H * H * H) / 3;
// Two opposite walls: only the D dimension shrinks.
const TWO_FACE_VOLUME = BOX_VOLUME - 2 * T * W * (H * H) / 2;

function wrapped(shape: OcctBackend): unknown {
  return (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped;
}

async function modelOf(code: string): Promise<BuiltModel> {
  return buildModel({ code, fileName: 'draft-multiple-faces.kcad.ts' });
}

function root(model: BuiltModel): OcctBackend {
  return model.rootShape as OcctBackend;
}

function assertValidSingleSolid(shape: OcctBackend, expectedVolume: number): void {
  expect(shape.volume()).toBeCloseTo(expectedVolume, 4);
  expect(shape.solidComponents()).toHaveLength(1);
  const box = shape.boundingBox();
  expect(box.min[0]).toBeCloseTo(0, 4);
  expect(box.min[1]).toBeCloseTo(0, 4);
  expect(box.min[2]).toBeCloseTo(0, 4);
  expect(box.max[0]).toBeCloseTo(W, 4);
  expect(box.max[1]).toBeCloseTo(D, 4);
  expect(box.max[2]).toBeCloseTo(H, 4);
  expect(isValidShape(getOC(), wrapped(shape))).toBe(true);
}

describe('draft multiple faces', () => {
  beforeAll(async () => {
    await initOcct();
  }, 120_000);

  it('tapers two opposite faces in one feature and records face_2', async () => {
    const model = await modelOf(`
      const body = box(${W}, ${D}, ${H});
      return body.draft(${ANGLE_DEG}, { face: ['front', 'back'], neutralPlane: 'bottom', pullDir: [0, 0, 1] });
    `);
    expect(model.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const draft = model.records.find((r) => r.kind === 'draft');
    expect(draft).toBeDefined();
    expect(Object.keys(draft!.inputs).sort()).toEqual(['base', 'face', 'face_2']);

    const shape = root(model);
    try {
      assertValidSingleSolid(shape, TWO_FACE_VOLUME);
    } finally {
      shape.dispose?.();
    }
  }, 120_000);

  it('tapers all four side walls in one feature and matches the per-wall sequence', async () => {
    const multi = await modelOf(`
      const body = box(${W}, ${D}, ${H});
      return body.draft(${ANGLE_DEG}, {
        face: ['front', 'back', 'left', 'right'],
        neutralPlane: 'bottom',
        pullDir: [0, 0, 1],
      });
    `);
    const sequential = await modelOf(`
      let body = box(${W}, ${D}, ${H});
      for (const face of ['front', 'back', 'left', 'right']) {
        body = body.draft(${ANGLE_DEG}, { face, neutralPlane: 'bottom', pullDir: [0, 0, 1] });
      }
      return body;
    `);
    expect(multi.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(sequential.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const multiDraft = multi.records.find((r) => r.kind === 'draft');
    expect(Object.keys(multiDraft!.inputs).sort()).toEqual([
      'base', 'face', 'face_2', 'face_3', 'face_4',
    ]);

    const multiShape = root(multi);
    const sequentialShape = root(sequential);
    try {
      expect(multiShape.volume()).toBeCloseTo(FOUR_FACE_VOLUME, 4);
      expect(multiShape.volume()).toBeCloseTo(sequentialShape.volume(), 6);
      expect(multiShape.faceHashes()).toHaveLength(sequentialShape.faceHashes().length);
      assertValidSingleSolid(multiShape, FOUR_FACE_VOLUME);
    } finally {
      multiShape.dispose?.();
      sequentialShape.dispose?.();
    }
  }, 120_000);

  it('keeps a one-element array equivalent to the single-face form', async () => {
    const arrayForm = await modelOf(`
      return box(${W}, ${D}, ${H}).draft(${ANGLE_DEG}, { face: ['front'], neutralPlane: 'bottom', pullDir: [0, 0, 1] });
    `);
    const singleForm = await modelOf(`
      return box(${W}, ${D}, ${H}).draft(${ANGLE_DEG}, { face: 'front', neutralPlane: 'bottom', pullDir: [0, 0, 1] });
    `);
    expect(arrayForm.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(singleForm.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const a = root(arrayForm);
    const b = root(singleForm);
    try {
      expect(a.volume()).toBeCloseTo(b.volume(), 6);
    } finally {
      a.dispose?.();
      b.dispose?.();
    }
  }, 120_000);

  it('refuses an empty face array at capture time', async () => {
    await expect(modelOf(`
      return box(${W}, ${D}, ${H}).draft(${ANGLE_DEG}, { face: [] });
    `)).rejects.toMatchObject({ code: 'feature.invalid-args' });
  }, 120_000);
});
