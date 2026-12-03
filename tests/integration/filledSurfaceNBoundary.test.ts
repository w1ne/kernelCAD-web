// N-sided filled surface: a closed loop of 3 or more boundary curves must
// build one valid filling face, not only the historical 4-edge Coons case.
// Geometry is checked against the analytic polygon area and the analytic
// prism volume after thickening.
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC } from 'replicad';
import { CaptureSession } from '../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../src/modeling/api';
import { initOcct } from '../../src/kernel/backends/occt/occtBackend';
import { isKernelError } from '../../src/shared/intent/kernelError';
import type { Curve3D } from '../../src/modeling/capture/curveProxy';
import type { Vec3 } from '../../src/shared/intent/types';

const v3 = (x: number, y: number): Vec3 => [x, y, 0];

function loopCurves(kcad: ReturnType<typeof createModelingApi>, points: Vec3[]): Curve3D[] {
  return points.map((point, i) =>
    kcad.nurbsCurve([point, points[(i + 1) % points.length]], { degree: 1 }),
  );
}

/** Shoelace area of a closed polygon in the XY plane. */
function polygonArea(points: Vec3[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(twice) / 2;
}

function isValidSolid(shape: unknown): boolean {
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(shape, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

describe('surfaceFromBoundary() with an N-sided loop', () => {
  beforeAll(async () => { await initOcct(); });

  it('accepts a three-curve triangular loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const triangle = [v3(0, 0), v3(20, 0), v3(0, 10)];
    const surface = kcad.surfaceFromBoundary(loopCurves(kcad, triangle));
    const rec = session.getSurfaceRecord(surface.id);
    expect(rec?.data.kind).toBe('coonsPatch');
    if (rec?.data.kind === 'coonsPatch') {
      expect(rec.data.curveIds).toHaveLength(3);
      expect(rec.data.continuity).toEqual(['C0', 'C0', 'C0']);
    }
    expect(rec?.diagnostics).toBeUndefined();
  });

  it('accepts a five-curve loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const pentagon = [v3(0, 0), v3(30, 0), v3(40, 15), v3(15, 30), v3(-10, 15)];
    const surface = kcad.surfaceFromBoundary(loopCurves(kcad, pentagon));
    const rec = session.getSurfaceRecord(surface.id);
    expect(rec?.data.kind).toBe('coonsPatch');
    if (rec?.data.kind === 'coonsPatch') {
      expect(rec.data.curveIds).toHaveLength(5);
      expect(rec.data.continuity).toEqual(['C0', 'C0', 'C0', 'C0', 'C0']);
    }
    expect(rec?.diagnostics).toBeUndefined();
  });

  it('builds a valid triangular patch with the polygon area and a prism volume', async () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const triangle = [v3(0, 0), v3(20, 0), v3(0, 10)];
    const surface = kcad.surfaceFromBoundary(loopCurves(kcad, triangle));

    const face = await surface.toShape().lower();
    const expectedArea = polygonArea(triangle);
    expect(face.surfaceArea()).toBeCloseTo(expectedArea, 4);

    const solid = await surface.thicken(2).lower();
    expect(isValidSolid((solid.getReplicadShape() as any).wrapped)).toBe(true);
    expect(solid.volume()).toBeCloseTo(expectedArea * 2, 2);
  }, 120_000);

  it('builds a valid five-sided patch with the polygon area and a prism volume', async () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const pentagon = [v3(0, 0), v3(30, 0), v3(40, 15), v3(15, 30), v3(-10, 15)];
    const surface = kcad.surfaceFromBoundary(loopCurves(kcad, pentagon));

    const face = await surface.toShape().lower();
    const expectedArea = polygonArea(pentagon);
    expect(face.surfaceArea()).toBeCloseTo(expectedArea, 4);

    const solid = await surface.thicken(2).lower();
    expect(isValidSolid((solid.getReplicadShape() as any).wrapped)).toBe(true);
    expect(solid.volume()).toBeCloseTo(expectedArea * 2, 2);
  }, 120_000);

  it('accepts a per-edge continuity array of the same length as the loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const triangle = [v3(0, 0), v3(20, 0), v3(0, 10)];
    const surface = kcad.surfaceFromBoundary(loopCurves(kcad, triangle), {
      continuity: ['C1', 'C0', 'C0'],
    });
    const rec = session.getSurfaceRecord(surface.id);
    if (rec?.data.kind === 'coonsPatch') {
      expect(rec.data.continuity).toEqual(['C1', 'C0', 'C0']);
    } else {
      throw new Error('expected coonsPatch record');
    }
  });

  it('rejects a continuity array whose length does not match the loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const triangle = [v3(0, 0), v3(20, 0), v3(0, 10)];
    try {
      kcad.surfaceFromBoundary(loopCurves(kcad, triangle), {
        continuity: ['C0', 'C0'] as Array<'C0' | 'C1' | 'C2'>,
      });
      throw new Error('expected throw');
    } catch (e) {
      expect(isKernelError(e)).toBe(true);
      if (isKernelError(e)) {
        expect(e.code).toBe('feature.invalid-args');
        expect(e.message).toMatch(/continuity array must have one grade per curve.*got 2 for 3 curves/);
      }
    }
  });

  it('reports a corner mismatch on an N-sided loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([v3(0, 0), v3(30, 0)], { degree: 1 });
    const c2 = kcad.nurbsCurve([v3(99, 99), v3(40, 15)], { degree: 1 });
    const c3 = kcad.nurbsCurve([v3(40, 15), v3(15, 30)], { degree: 1 });
    const c4 = kcad.nurbsCurve([v3(15, 30), v3(-10, 15)], { degree: 1 });
    const c5 = kcad.nurbsCurve([v3(-10, 15), v3(0, 0)], { degree: 1 });
    const surface = kcad.surfaceFromBoundary([c1, c2, c3, c4, c5]);
    const rec = session.getSurfaceRecord(surface.id);
    expect(rec?.diagnostics?.some((d) => d.code === 'feature.surface-from-boundary.corner-mismatch')).toBe(true);
  });
});
