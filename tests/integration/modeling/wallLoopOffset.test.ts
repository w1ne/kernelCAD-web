// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// offsetFaces() refused any set that held a partial cylinder, so a rounded
// adjustment slot or an obround boss could not be widened or thinned in place.
// The whole wall loop now offsets as one prism ring. These tests pin the
// measured volume against the analytic rounded-rectangle area, the landed
// corner radii, validity, face count and the refusal of an incomplete loop.
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { readCylinderAxis } from '../../../src/kernel/backends/occt/cylindricalFaceOffset';
import { buildModel } from '../../../src/modeling/buildModel';

/** Area of a w × h rectangle with four corner radii r. */
const rounded = (w: number, h: number, r: number): number => w * h - (4 - Math.PI) * r * r;

function radii(shape: OcctBackend): number[] {
  return shape.getReplicadShape().faces.flatMap((face) => {
    const axis = readCylinderAxis(face);
    return axis ? [axis.radius] : [];
  });
}

async function edited(body: string, edit: string) {
  const before = await buildModel({ code: `${body} return body;`, fileName: 'wall-loop.kcad.ts' });
  const after = await buildModel({ code: `${body} return body.${edit};`, fileName: 'wall-loop.kcad.ts' });
  const last = (model: typeof after) => (model.rootShape ?? [...model.shapes.values()].at(-1)) as OcctBackend;
  return { before: last(before), after: last(after), diagnostics: after.diagnostics };
}

// A 60 × 30 × 10 mounting plate with a 30 × 12 mm R4 adjustment slot through it.
const SLOT_PLATE = `
  let body = box(60, 30, 10);
  body = body.subtract(extrudeRoundedRect(30, 12, 4, 20).translate(30, 15, -5));
`;
const SLOT_WALLS = `{ boundingBoxIn: { min: [14, 8, -1], max: [46, 22, 11] } }`;

// The same plate 5 mm thick with a 10 mm tall 30 × 12 mm R4 obround boss on top.
const BOSS_PLATE = `
  let body = box(60, 30, 5);
  body = body.union(extrudeRoundedRect(30, 12, 4, 10).translate(30, 15, 5));
`;
const BOSS_REGION = `{ min: [14, 8, 4.9], max: [46, 22, 15.1] }`;
const BOSS_WALLS = `[
  { boundingBoxIn: ${BOSS_REGION}, ofSurfaceType: 'CYLINDER' },
  { boundingBoxIn: ${BOSS_REGION}, byNormal: 'X' }, { boundingBoxIn: ${BOSS_REGION}, byNormal: '-X' },
  { boundingBoxIn: ${BOSS_REGION}, byNormal: 'Y' }, { boundingBoxIn: ${BOSS_REGION}, byNormal: '-Y' },
]`;

describe('offsetFaces on a closed loop of planar and cylindrical walls', () => {
  beforeAll(async () => {
    await initOcct();
  }, 120_000);

  it('widens a rounded through slot by 1 mm on every wall', async () => {
    const { before, after, diagnostics } = await edited(SLOT_PLATE, `offsetFaces(${SLOT_WALLS}, -1)`);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    try {
      // Before: partial cylinder refused (FACE_EDIT_INCONSISTENT), body unchanged.
      expect(after.volume() - before.volume()).toBeCloseTo(-(rounded(32, 14, 5) - rounded(30, 12, 4)) * 10, 6);
      expect(radii(after).filter((r) => Math.abs(r - 5) < 1e-6)).toHaveLength(4);
      expect(radii(after).filter((r) => Math.abs(r - 4) < 1e-6)).toHaveLength(0);
      expect(after.getReplicadShape().faces).toHaveLength(before.getReplicadShape().faces.length);
      expect(after.solidComponents()).toHaveLength(1);
      expect(isValidShape(getOC(), (after.getReplicadShape() as unknown as { wrapped: unknown }).wrapped)).toBe(true);
      expect(after.boundingBox()).toEqual(before.boundingBox());
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);

  it('narrows the same slot when the distance is positive', async () => {
    const { before, after, diagnostics } = await edited(SLOT_PLATE, `offsetFaces(${SLOT_WALLS}, 1)`);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    try {
      expect(after.volume() - before.volume()).toBeCloseTo((rounded(30, 12, 4) - rounded(28, 10, 3)) * 10, 6);
      expect(radii(after).filter((r) => Math.abs(r - 3) < 1e-6)).toHaveLength(4);
      expect(isValidShape(getOC(), (after.getReplicadShape() as unknown as { wrapped: unknown }).wrapped)).toBe(true);
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);

  it('grows and thins an obround boss without moving its top face', async () => {
    const grown = await edited(BOSS_PLATE, `offsetFaces(${BOSS_WALLS}, 1)`);
    const thinned = await edited(BOSS_PLATE, `offsetFaces(${BOSS_WALLS}, -1)`);
    expect([...grown.diagnostics, ...thinned.diagnostics].filter((d) => d.severity === 'error')).toEqual([]);
    try {
      expect(grown.after.volume()).toBeCloseTo(9000 + rounded(32, 14, 5) * 10, 6);
      expect(thinned.after.volume()).toBeCloseTo(9000 + rounded(28, 10, 3) * 10, 6);
      expect(radii(grown.after).filter((r) => Math.abs(r - 5) < 1e-6)).toHaveLength(4);
      expect(radii(thinned.after).filter((r) => Math.abs(r - 3) < 1e-6)).toHaveLength(4);
      for (const shape of [grown.after, thinned.after]) {
        expect(shape.boundingBox().max[2]).toBeCloseTo(15, 9);
        expect(shape.getReplicadShape().faces).toHaveLength(grown.before.getReplicadShape().faces.length);
        expect(isValidShape(getOC(), (shape.getReplicadShape() as unknown as { wrapped: unknown }).wrapped)).toBe(true);
      }
    } finally {
      for (const shape of [grown.before, grown.after, thinned.before, thinned.after]) shape.dispose?.();
    }
  }, 120_000);

  it('returns the slot unchanged for a zero distance', async () => {
    const { before, after, diagnostics } = await edited(SLOT_PLATE, `offsetFaces(${SLOT_WALLS}, 0)`);
    try {
      expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(after.volume()).toBeCloseTo(before.volume(), 9);
      expect(after.getReplicadShape().faces).toHaveLength(before.getReplicadShape().faces.length);
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);

  it('keeps the lineage of the straight slot walls and the corners', async () => {
    const { before, after } = await edited(SLOT_PLATE, `offsetFaces(${SLOT_WALLS}, -1)`);
    try {
      const walls = (shape: OcctBackend) => shape.getReplicadShape().faces
        .filter((face) => {
          const c = face.center;
          return c.x > 13 && c.x < 47 && c.y > 7 && c.y < 23 && c.z > 1 && c.z < 9;
        })
        .map((face) => shape.historyMap?.get(face.wrapped.HashCode(2147483647).toString(16))?.rootFeatureId);
      expect(walls(before)).toHaveLength(8);
      expect(walls(after)).toHaveLength(8);
      expect(walls(after).every((root) => root !== undefined && !root.startsWith('offsetFaces'))).toBe(true);
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);

  it('refuses a boss whose top edge is filleted instead of leaving a step', async () => {
    const region = `{ min: [14, 8, 4.9], max: [46, 22, 14.1] }`;
    const { before, after, diagnostics } = await edited(`
      let body = box(60, 30, 5);
      body = body.union(extrudeRoundedRect(30, 12, 4, 10).fillet(1, 'top').translate(30, 15, 5));
    `, `offsetFaces([
      { boundingBoxIn: ${region}, ofSurfaceType: 'CYLINDER' },
      { boundingBoxIn: ${region}, byNormal: 'X' }, { boundingBoxIn: ${region}, byNormal: '-X' },
      { boundingBoxIn: ${region}, byNormal: 'Y' }, { boundingBoxIn: ${region}, byNormal: '-Y' },
    ], 1)`);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    try {
      expect(errors).toHaveLength(1);
      expect(errors[0]!.message).toMatch(/not flat and square to the axis/);
      expect(after.volume()).toBeCloseTo(before.volume(), 9);
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);

  it('refuses the slot corners alone because they do not close a loop', async () => {
    const { before, after, diagnostics } = await edited(
      SLOT_PLATE,
      `offsetFaces({ boundingBoxIn: { min: [14, 8, -1], max: [46, 22, 11] }, ofSurfaceType: 'CYLINDER' }, -1)`,
    );
    const errors = diagnostics.filter((d) => d.severity === 'error');
    try {
      expect(errors).toHaveLength(1);
      expect(errors[0]!.code).toBe('feature.face-edit.rejected');
      expect(errors[0]!.message).toMatch(/do not close into one loop/);
      expect(after.volume()).toBeCloseTo(before.volume(), 9);
    } finally {
      before.dispose?.();
      after.dispose?.();
    }
  }, 120_000);
});
