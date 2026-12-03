import { describe, it, expect, beforeAll } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { isKernelError } from '../../../src/shared/intent/kernelError';
import type { Curve3D } from '../../../src/modeling/capture/curveProxy';

describe('surfaceFromBoundary()', () => {
  beforeAll(async () => {
    // Capture-time corner-coincidence validation runs the lazy curve
    // evaluators, which require OCCT for `pointAt(0)` / `pointAt(1)`. The
    // capture method also falls back to control-point endpoints if OCCT
    // isn't ready, but we exercise the canonical path here.
    await initOcct();
  });

  it('captures a SurfaceProxy from 4 line-segment boundary curves', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    const c2 = kcad.nurbsCurve([[10, 0, 0], [10, 10, 0]], { degree: 1 });
    const c3 = kcad.nurbsCurve([[10, 10, 0], [0, 10, 0]], { degree: 1 });
    const c4 = kcad.nurbsCurve([[0, 10, 0], [0, 0, 0]], { degree: 1 });

    const surface = kcad.surfaceFromBoundary([c1, c2, c3, c4]);
    expect(surface.id).toMatch(/^surface_/);
    const rec = session.getSurfaceRecord(surface.id);
    expect(rec).toBeDefined();
    expect(rec!.kind).toBe('coonsPatch');
    expect(rec!.data.kind).toBe('coonsPatch');
    if (rec!.data.kind === 'coonsPatch') {
      expect(rec!.data.curveIds).toEqual([c1.id, c2.id, c3.id, c4.id]);
      expect(rec!.data.continuity).toEqual(['C0', 'C0', 'C0', 'C0']);
    }
    expect(rec!.diagnostics).toBeUndefined();
  });

  it('emits feature.surface-from-boundary.corner-mismatch when endpoints do not coincide', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    // discontinuous start — does not match c1.end (10, 0, 0).
    const c2 = kcad.nurbsCurve([[99, 99, 99], [10, 10, 0]], { degree: 1 });
    const c3 = kcad.nurbsCurve([[10, 10, 0], [0, 10, 0]], { degree: 1 });
    const c4 = kcad.nurbsCurve([[0, 10, 0], [0, 0, 0]], { degree: 1 });

    const surface = kcad.surfaceFromBoundary([c1, c2, c3, c4]);
    const rec = session.getSurfaceRecord(surface.id);
    expect(rec).toBeDefined();
    expect(rec!.diagnostics?.some((d) => d.code === 'feature.surface-from-boundary.corner-mismatch')).toBe(true);
  });

  it('throws feature.surface-from-boundary.too-few-curves with fewer than 3 curves', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    const c2 = kcad.nurbsCurve([[10, 0, 0], [10, 10, 0]], { degree: 1 });
    try {
      // @ts-expect-error — intentionally passing wrong arity for runtime gate.
      kcad.surfaceFromBoundary([c1, c2]);
      throw new Error('expected throw');
    } catch (e) {
      expect(isKernelError(e)).toBe(true);
      if (isKernelError(e)) {
        expect(e.code).toBe('feature.surface-from-boundary.too-few-curves');
      }
    }
  });

  it('accepts a five-curve loop', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    const c2 = kcad.nurbsCurve([[10, 0, 0], [20, 5, 0]], { degree: 1 });
    const c3 = kcad.nurbsCurve([[20, 5, 0], [10, 20, 0]], { degree: 1 });
    const c4 = kcad.nurbsCurve([[10, 20, 0], [0, 10, 0]], { degree: 1 });
    const c5 = kcad.nurbsCurve([[0, 10, 0], [0, 0, 0]], { degree: 1 });
    const surface = kcad.surfaceFromBoundary([c1, c2, c3, c4, c5]);
    const rec = session.getSurfaceRecord(surface.id);
    if (rec?.data.kind === 'coonsPatch') {
      expect(rec.data.curveIds).toHaveLength(5);
      expect(rec.data.continuity).toEqual(['C0', 'C0', 'C0', 'C0', 'C0']);
    } else {
      throw new Error('expected coonsPatch record');
    }
  });

  it('accepts a per-edge continuity array', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    const c2 = kcad.nurbsCurve([[10, 0, 0], [10, 10, 0]], { degree: 1 });
    const c3 = kcad.nurbsCurve([[10, 10, 0], [0, 10, 0]], { degree: 1 });
    const c4 = kcad.nurbsCurve([[0, 10, 0], [0, 0, 0]], { degree: 1 });

    const surface = kcad.surfaceFromBoundary([c1, c2, c3, c4], {
      continuity: ['C1', 'C0', 'C1', 'C0'],
    });
    const rec = session.getSurfaceRecord(surface.id);
    if (rec?.data.kind === 'coonsPatch') {
      expect(rec.data.continuity).toEqual(['C1', 'C0', 'C1', 'C0']);
    } else {
      throw new Error('expected coonsPatch record');
    }
  });

  it('rejects a continuity array with one grade per curve missing', () => {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const c1 = kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 });
    const c2 = kcad.nurbsCurve([[10, 0, 0], [10, 10, 0]], { degree: 1 });
    const c3 = kcad.nurbsCurve([[10, 10, 0], [0, 0, 0]], { degree: 1 });
    expect(() => kcad.surfaceFromBoundary([c1, c2, c3], {
      continuity: ['C0', 'C0'],
    })).toThrow(/continuity array must have one grade per curve; got 2 for 3 curves/);
  });
});

describe('surfaceFromBoundary() option keys', () => {
  function quad() {
    const session = new CaptureSession();
    const kcad = createModelingApi({ session });
    const curves = [
      kcad.nurbsCurve([[0, 0, 0], [10, 0, 0]], { degree: 1 }),
      kcad.nurbsCurve([[10, 0, 0], [10, 10, 0]], { degree: 1 }),
      kcad.nurbsCurve([[10, 10, 0], [0, 10, 0]], { degree: 1 }),
      kcad.nurbsCurve([[0, 10, 0], [0, 0, 0]], { degree: 1 }),
    ] as [Curve3D, Curve3D, Curve3D, Curve3D];
    return { session, kcad, curves };
  }
  const surfaceCount = (session: CaptureSession) => session.getSurfaceRecords().length;

  it('rejects an unknown key such as samples instead of filling at the default', () => {
    const { session, kcad, curves } = quad();
    const before = surfaceCount(session);
    expect(() => kcad.surfaceFromBoundary(curves, { samples: 40 } as never)).toThrow(
      /surfaceFromBoundary\(curves, opts\): opts\.samples .*unknown option 'samples'.*continuity, sampling/,
    );
    expect(surfaceCount(session)).toBe(before);
  });

  it('rejects a positional continuity', () => {
    const { kcad, curves } = quad();
    expect(() => kcad.surfaceFromBoundary(curves, 'C1' as never)).toThrow(
      /surfaceFromBoundary\(curves, opts\?\): opts .*options object/,
    );
  });

  it('accepts every documented key', () => {
    const { kcad, curves } = quad();
    expect(() => kcad.surfaceFromBoundary(curves, { continuity: 'C1', sampling: 30 })).not.toThrow();
  });
});
