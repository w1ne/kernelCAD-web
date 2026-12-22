// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { CaptureSession } from './capture/captureSession';
import { Shape } from './capture/proxy';
import { namedSurfaceFeatureIds, type SurfaceProxy } from './capture/surfaceProxy';
import type { Curve3D } from './capture/curveProxy';
import type { Sketch } from './capture/sketch';
import type { Vec3 } from '../shared/intent/types';
import type { BoundaryContinuity } from '../shared/intent/surfaceRecord';
import { KernelError } from '../shared/intent/kernelError';
import { invalidArgs } from '../shared/intent/invalidArgs';
import { solveHermiteG2 } from '../kernel/geometry/hermiteG2';
import { bridgeCurves } from './capture/bridgeCurves';
import {
  isRectangularGrid,
  describeGridShape,
  validateNurbsControls,
  validateNurbsDegree,
} from './apiSupport';
import type { KernelCadApi } from './api';

/** Leading arguments shown in the error signature. */
const OPTION_KEY_ARGS = {
  nurbsCurve: 'points',
  spline3d: 'points',
  variableSweep: 'spine, sections',
  surfaceFromBoundary: 'curves',
  sew: 'surfaces',
} as const;

/** Practical upper bound for one filled patch. A closed CAD boundary loop
 *  beyond this is a modelling error; refusing it avoids a 9000-segment fit. */
const MAX_FILL_BOUNDARY_CURVES = 64;

function optionSignature(
  api: 'nurbsSurface' | 'nurbsCurve' | 'spline3d' | 'variableSweep' | 'surfaceFromBoundary' | 'sew',
  unknownKey: boolean,
): string {
  if (api === 'nurbsSurface') return 'nurbsSurface(opts)';
  return `${api}(${OPTION_KEY_ARGS[api]}, opts${unknownKey ? '' : '?'})`;
}

/** Reject a non-object opts or an unknown key for the surface, curve, sweep,
 *  boundary-surface and sewing operations. `sew(surfaces, { requireClosd: true })`
 *  used to silently disable the closed-shell requirement. `spline3d(pts, 0.2)`
 *  and `spline3d(pts, { tensoin: 0.2 })` used to build with the default 0.5
 *  tension, `nurbsCurve(cp, { periodic: true })` built an open curve,
 *  `variableSweep(spine, sections, { continuty: 'C2' })` swept at C1 and
 *  `surfaceFromBoundary(curves, { samples: 40 })` filled at the default 15
 *  points, all with no diagnostic. */
function assertOptionKeys(
  api: 'nurbsSurface' | 'nurbsCurve' | 'spline3d' | 'variableSweep' | 'surfaceFromBoundary' | 'sew',
  keys: readonly string[],
  example: string,
  opts: unknown,
): void {
  if (opts === undefined || opts === null) return;
  if (typeof opts !== 'object' || Array.isArray(opts)) {
    invalidArgs({
      api: optionSignature(api, false),
      path: 'opts',
      got: opts,
      showType: true,
      requires: `an options object with ${keys.join(', ')}; options are not positional arguments`,
      example,
      featureId: api,
    });
  }
  for (const key of Object.keys(opts)) {
    if (!keys.includes(key)) {
      invalidArgs({
        api: optionSignature(api, true),
        path: `opts.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: `one of ${keys.join(', ')}`,
        example,
        featureId: api,
      });
    }
  }
}

export function makeNurbsSurfaceMethods(
  session: CaptureSession,
): Pick<KernelCadApi, 'nurbsSurface' | 'surfaceFromCurves' | 'nurbsCurve' | 'spline3d'> {
  return {
    nurbsSurface: opts => captureNurbsSurface(session, opts),

    surfaceFromCurves(sections) {
      if (!Array.isArray(sections) || sections.length < 2) {
        throw new KernelError(
          'feature.invalid-args',
          `surfaceFromCurves: need at least 2 sections; got ${sections?.length ?? 0}.`,
          undefined,
          'invalid-args.surfaceFromCurves.sections — pass at least 2 Sketch sections.',
        );
      }
      return session.addSurfaceFromCurves(sections.map(s => s.id));
    },

    nurbsCurve(controlPoints, opts) {
      assertOptionKeys('nurbsCurve', ['degree', 'weights', 'knots', 'closed'], 'nurbsCurve([[0, 0, 0], [10, 5, 0], [20, 0, 5]], { degree: 2 })', opts);
      const degree = opts?.degree ?? 3;
      return session.addCurve3D({
        metadata: {
          controlPoints,
          degree,
          ...(opts?.weights !== undefined ? { weights: opts.weights } : {}),
          ...(opts?.knots !== undefined ? { knots: opts.knots } : {}),
          closed: opts?.closed ?? false,
        },
      });
    },

    spline3d(points, opts) {
      // Catmull-Rom-to-cubic-Bezier conversion. The standard formula maps
      // four interpolation points (P0, P1, P2, P3) to four Bezier control
      // points (B0..B3) for the cubic segment connecting P1 and P2:
      //
      //   B0 = P1
      //   B1 = P1 + (P2 - P0) * (1 - τ) / 6
      //   B2 = P2 - (P3 - P1) * (1 - τ) / 6
      //   B3 = P2
      //
      // where τ ∈ [0, 1] is the tension (0 = standard Catmull-Rom, 1 =
      // straight-line; our default 0.5 is the canonical "centripetal" value).
      //
      // We then concatenate every Bezier segment into a single clamped
      // uniform cubic B-spline. For N input points we get (N - 1) segments
      // and (N - 1) * 3 + 1 control points (each adjacent pair of segments
      // shares one endpoint).
      //
      // Endpoint handling: we duplicate the first and last points (Phantom
      // Point approach) to define tangents at the ends — this preserves the
      // C1 property of Catmull-Rom interpolation at the boundary.
      if (!Array.isArray(points) || points.length < 2) {
        throw new KernelError(
          'feature.invalid-args',
          `spline3d: need at least 2 points; got ${points?.length ?? 0}.`,
          undefined,
          'invalid-args.spline3d.points — pass at least 2 Vec3 points to interpolate.',
        );
      }
      assertOptionKeys('spline3d', ['tension', 'closed'], 'spline3d([[0, 0, 0], [10, 5, 0], [20, 0, 5]], { tension: 0.2 })', opts);
      const tension = opts?.tension ?? 0.5;
      const scale = (1 - tension) / 6;
      if (opts?.closed === true) {
        return session.addCurve3D({
          metadata: { controlPoints: closedCatmullRomNet(points, scale), degree: 3, closed: true },
        });
      }

      // Extend with phantom endpoints (mirror across first/last actual point).
      const subt = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
      const scl = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

      const p0 = points[0];
      const pN = points[points.length - 1];
      const phantom0 = subt(p0, subt(points[1], p0));            // p0 - (p1 - p0)
      const phantomN = add(pN, subt(pN, points[points.length - 2])); // pN + (pN - p(N-1))
      const extended: Vec3[] = [phantom0, ...points, phantomN];

      // Build control net: every segment contributes 3 control points
      // (B0..B2); the final B3 of the last segment caps the net.
      const controlNet: Vec3[] = [];
      for (let i = 1; i < extended.length - 2; i++) {
        const P0 = extended[i - 1];
        const P1 = extended[i];
        const P2 = extended[i + 1];
        const P3 = extended[i + 2];
        const B0 = P1;
        const B1 = add(P1, scl(subt(P2, P0), scale));
        const B2 = subt(P2, scl(subt(P3, P1), scale));
        if (i === 1) controlNet.push(B0);
        // Each segment contributes B1, B2, and B3 (= P2). The next segment's
        // B0 IS this segment's B3, so we never push the shared endpoint twice.
        controlNet.push(B1, B2, P2);
      }

      return session.addCurve3D({
        metadata: {
          controlPoints: controlNet,
          degree: 3,
          closed: opts?.closed ?? false,
        },
      });
    },
  };
}

function captureNurbsSurface(
  session: CaptureSession,
  opts: Parameters<KernelCadApi['nurbsSurface']>[0],
): ReturnType<KernelCadApi['nurbsSurface']> {
  assertOptionKeys(
    'nurbsSurface',
    ['controls', 'weights', 'degree', 'knots', 'periodic'],
    'nurbsSurface({ controls: [[[0, 0, 0], [0, 10, 0]], [[10, 0, 0], [10, 10, 0]]], degree: { u: 1, v: 1 } })',
    opts,
  );
  validateNurbsControls(opts.controls);
  validateNurbsDegree(opts.controls, opts.degree);
  if (opts.weights && !isRectangularGrid(opts.weights as unknown[][])) {
    throw new KernelError(
      'feature.nurbs.degenerate-controls',
      `nurbsSurface: weights grid must be the same rectangular shape as controls; got ${describeGridShape(opts.weights)}.`,
      undefined,
      'nurbs.degenerate-controls — weights grid must match controls shape.',
    );
  }
  return session.addNurbsSurface({
    kind: 'nurbsSurface',
    controls: opts.controls,
    weights: opts.weights,
    degree: opts.degree,
    knots: opts.knots,
    periodic: opts.periodic,
  });
}

export function makeCurveMethods(
  session: CaptureSession,
): Pick<KernelCadApi, 'hermiteG2' | 'curveBridge' | 'surfaceIntersection'> {
  return {
    hermiteG2(a, b) {
      const controlPoints = solveHermiteG2(a, b);
      return session.addCurve3D({
        metadata: {
          controlPoints,
          degree: 5,
          closed: false,
        },
      });
    },

    curveBridge(a, b, opts) {
      return bridgeCurves(session, a, b, opts);
    },

    async surfaceIntersection(a, b) {
      const { sectionShapes, edgeToCurve3DMetadata } = await import(
        './backends/occt/surfaceIntersection'
      );
      const { OcctBackend } = await import('../kernel/backends/occt/occtBackend');
      type OcctShape = InstanceType<typeof OcctBackend>;
      const lowerOperand = async (op: Shape | SurfaceProxy, label: string): Promise<OcctShape> => {
        if (op instanceof Shape) {
          const lowered = await op.lower();
          if (!(lowered instanceof OcctBackend)) {
            throw new KernelError(
              'feature.kernel-failed',
              `surfaceIntersection: ${label} did not lower to an OcctBackend.`,
              op.id,
              'kernel-failed — check upstream diagnostics on this operand.',
            );
          }
          return lowered;
        }
        const shell = op.toShape();
        const lowered = await shell.lower();
        if (!(lowered instanceof OcctBackend)) {
          throw new KernelError(
            'feature.kernel-failed',
            `surfaceIntersection: ${label} surface did not lower to an OcctBackend.`,
            op.id,
            'kernel-failed — check upstream diagnostics on this operand.',
          );
        }
        return lowered;
      };
      const shapeA = await lowerOperand(a, 'a');
      const shapeB = await lowerOperand(b, 'b');
      const wrappedA = (shapeA.getReplicadShape() as { wrapped: unknown }).wrapped;
      const wrappedB = (shapeB.getReplicadShape() as { wrapped: unknown }).wrapped;
      let edges;
      try {
        edges = sectionShapes(wrappedA, wrappedB);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new KernelError(
          'feature.kernel-failed',
          `surfaceIntersection: BRepAlgoAPI_Section failed: ${msg}`,
          undefined,
          'kernel-failed — verify both operands lower to valid solids or faces.',
        );
      }
      if (edges.length === 0) {
        throw new KernelError(
          'feature.surface-intersection.none',
          'surfaceIntersection: the two operands do not intersect.',
          undefined,
          'surface-intersection.none — translate one operand so the faces cut, then retry.',
        );
      }
      return edges.map((edge) =>
        session.addCurve3D({ metadata: edgeToCurve3DMetadata(edge) }),
      );
    },
  };
}

export function makeSweepMethods(
  session: CaptureSession,
): Pick<KernelCadApi, 'variableSweep' | 'surfaceFromBoundary' | 'sew'> {
  return {
    variableSweep(spine, sections, opts) {
      assertOptionKeys('variableSweep', ['closed', 'continuity'], "variableSweep(spine, sections, { continuity: 'C2' })", opts);
      const spineId = resolveVariableSweepSpineId(session, spine);
      const sweepSections = requireVariableSweepSections(sections);

      const sweepId = session.addVariableSweep({
        spineId,
        sections: sweepSections.map((s) => ({ t: s.t, profileId: s.profile.id })),
        ...(opts?.closed !== undefined ? { closed: opts.closed } : {}),
        ...(opts?.continuity !== undefined ? { continuity: opts.continuity } : {}),
      });

      // Return a Shape proxy pointing at the new variableSweep record so
      // the agent can chain .fillet() / .union() / etc.
      return new Shape(sweepId, session);
    },

    surfaceFromBoundary(curves, opts) {
      // 1. Curve-count gate. Producing a SurfaceProxy here would force the
      //    caller into a wrong-arity contract, so we throw KernelError up
      //    front (matches the surfaceFromCurves pattern). Three curves is the
      //    smallest closed loop; there is no four-edge cap.
      if (!Array.isArray(curves) || curves.length < 3) {
        throw new KernelError(
          'feature.surface-from-boundary.too-few-curves',
          `surfaceFromBoundary: need at least 3 boundary curves; got ${curves?.length ?? 0}.`,
          undefined,
          'surface-from-boundary.too-few-curves — pass 3 or more Curve3D refs in loop order (each curve starts where the previous one ends).',
        );
      }
      if (curves.length > MAX_FILL_BOUNDARY_CURVES) {
        throw new KernelError(
          'feature.surface-from-boundary.too-many-curves',
          `surfaceFromBoundary: got ${curves.length} boundary curves; the maximum is ${MAX_FILL_BOUNDARY_CURVES}.`,
          undefined,
          `surface-from-boundary.too-many-curves — split a loop with more than ${MAX_FILL_BOUNDARY_CURVES} sides into adjacent patches.`,
        );
      }
      assertOptionKeys('surfaceFromBoundary', ['continuity', 'sampling'], "surfaceFromBoundary([bottom, right, top, left], { continuity: 'C1', sampling: 30 })", opts);
      // 2. Continuity normalisation: a single grade applies to every edge;
      //    an array must carry exactly one grade per curve.
      const contIn = opts?.continuity;
      let contArr: BoundaryContinuity[];
      if (contIn === undefined) {
        contArr = curves.map(() => 'C0' as const);
      } else if (Array.isArray(contIn)) {
        if (contIn.length !== curves.length) {
          throw new KernelError(
            'feature.invalid-args',
            `surfaceFromBoundary: continuity array must have one grade per curve; got ${contIn.length} for ${curves.length} curves.`,
            undefined,
            'invalid-args.surfaceFromBoundary.continuity — pass a single grade or an array with one grade per boundary curve.',
          );
        }
        contArr = [...contIn];
      } else {
        contArr = curves.map(() => contIn);
      }
      return session.addSurfaceFromBoundary({
        curveIds: curves.map((curve) => curve.id),
        continuity: contArr,
        ...(opts?.sampling !== undefined ? { sampling: opts.sampling } : {}),
      });
    },

    sew(surfaces, opts) {
      if (!Array.isArray(surfaces) || surfaces.length < 1) {
        throw new KernelError(
          'feature.invalid-args',
          `sew: need at least 1 surface; got ${Array.isArray(surfaces) ? surfaces.length : String(surfaces)}.`,
          undefined,
          'invalid-args.sew.surfaces — pass an array of at least 1 Surface returned by nurbsSurface() / surfaceFromCurves() / surfaceFromBoundary().',
        );
      }
      assertOptionKeys('sew', ['tolerance', 'requireClosed'], 'sew([surfaceA, surfaceB], { requireClosed: true })', opts);
      const inputs: Record<string, import('../shared/intent/types').FeatureRef> = {};
      for (let i = 0; i < surfaces.length; i++) {
        const surface = surfaces[i];
        inputs[`surface_${i}`] = { kind: 'surface', surfaceId: surface.id };
        for (const fid of surface.__trimDependencyIds()) {
          inputs[fid] = { kind: 'feature', id: fid };
        }
        for (const fid of namedSurfaceFeatureIds(session, surface.id)) {
          inputs[`src_${i}_${fid}`] = { kind: 'feature', id: fid };
        }
      }
      const tolerance = opts?.tolerance ?? 1e-6;
      const requireClosed = opts?.requireClosed ?? false;
      return session.createShape({
        kind: 'surfaceSew',
        inputs,
        params: {
          tolerance: { expression: String(tolerance), unit: 'mm', evaluated: tolerance },
        },
        metadata: { requireClosed },
      });
    },
  };
}

// Resolve spine to a FeatureId. Accepts: Curve3D, Sketch, or Vec3[].
function resolveVariableSweepSpineId(
  session: CaptureSession,
  spine: Curve3D | Sketch | Vec3[],
): import('../shared/intent/types').FeatureId {
  if (Array.isArray(spine)) {
    // Auto-convert Vec3[] to a nurbsCurve.
    if (spine.length < 2) {
      throw new KernelError(
        'feature.invalid-args',
        `variableSweep: spine Vec3[] needs at least 2 points; got ${spine.length}.`,
        undefined,
        'invalid-args.variableSweep.spine — pass at least 2 points or a Curve3D.',
      );
    }
    const curve = session.addCurve3D({
      metadata: {
        controlPoints: spine,
        degree: Math.min(3, spine.length - 1),
        closed: false,
      },
    });
    return curve.id;
  }
  if (typeof spine === 'object' && spine !== null && 'sample' in spine) {
    // Curve3D
    return (spine as Curve3D).id;
  }
  if (typeof spine === 'object' && spine !== null && 'id' in spine) {
    // Sketch (handled by the lowerer via its lifted wire).
    return (spine as Sketch).id;
  }
  throw new KernelError(
    'feature.invalid-args',
    `variableSweep: spine must be a Curve3D, Sketch, or Vec3[]; got ${typeof spine}.`,
    undefined,
    'invalid-args.variableSweep.spine — pass a Curve3D (nurbsCurve/spline3d), a Sketch (path().…close()), or a Vec3[].',
  );
}

function requireVariableSweepSections(
  sections: Array<{ t: number; profile: Sketch }>,
): Array<{ t: number; profile: Sketch }> {
  if (!Array.isArray(sections) || sections.length < 2) {
    throw new KernelError(
      'feature.invalid-args',
      `variableSweep: need at least 2 sections; got ${sections?.length ?? 0}.`,
      undefined,
      'invalid-args.variableSweep.sections — pass at least 2 { t, profile } sections.',
    );
  }
  return sections;
}

/**
 * Control net of a CLOSED Catmull-Rom spline through `points`, as one clamped
 * cubic B-spline that starts and ends at points[0] with the same tangent on
 * both sides of the seam (C1). Neighbours wrap around instead of the open
 * spline's mirrored phantom endpoints, and there is one extra segment from the
 * last point back to the first. A trailing duplicate of points[0] is ignored.
 *
 * The open-spline net with `closed: true` used to reach OCCT as a "periodic"
 * curve over a clamped knot vector, which it rejects, so every closed spine
 * (a ring band, a loop handle) failed to lower.
 */
function closedCatmullRomNet(input: readonly Vec3[], scale: number): Vec3[] {
  const first = input[0];
  const last = input[input.length - 1];
  const pts = input.length > 2 && first.every((v, k) => Math.abs(v - last[k]) < 1e-9)
    ? input.slice(0, -1)
    : input.slice();
  const n = pts.length;
  const at = (i: number): Vec3 => pts[((i % n) + n) % n];
  const net: Vec3[] = [at(0)];
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    net.push(
      [p1[0] + (p2[0] - p0[0]) * scale, p1[1] + (p2[1] - p0[1]) * scale, p1[2] + (p2[2] - p0[2]) * scale],
      [p2[0] - (p3[0] - p1[0]) * scale, p2[1] - (p3[1] - p1[1]) * scale, p2[2] - (p3[2] - p1[2]) * scale],
      p2,
    );
  }
  return net;
}
