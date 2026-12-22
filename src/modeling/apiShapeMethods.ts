// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { CaptureSession } from './capture/captureSession';
import type { Shape } from './capture/proxy';
import { makePath } from './capture/sketch';
import { validateFaceLabels } from './capture/faceLabels';
import {
  assertPlanetaryToothCompatibility,
  internalSpurGearBoreOutline,
  spurGearOutline,
  spurGearRadii,
  SpurGearProfileError,
  type PlanetaryToothCompatibility,
  type SpurGearOutline,
} from './spurGear';
import { isValidEditableNumber, type Param } from '../shared/intent/types';
import { invalidArgs } from '../shared/intent/invalidArgs';
import type { FaceLabelsMap } from '../shared/intent/featureRecord';
import { KernelError } from '../shared/intent/kernelError';
import { currentValue, toParam } from '../shared/runtime/editableHelpers';
import { isParamRef } from '../shared/runtime/paramRef';
import { collectParamRefs } from '../shared/runtime/resolveParams';
import { mm, ul, assertEditableNumber, assertPositiveFinite } from './apiSupport';
import type {
  KernelCadApi,
  SpringOptions,
  SpurGearOptions,
  InternalSpurGearOptions,
  PlanetaryToothCompatibilityOpts,
  ExtrudeOpts,
} from './api';

export function makePrimitiveMethods(
  session: CaptureSession,
): Pick<KernelCadApi, 'box' | 'cylinder' | 'sphere' | 'torus'> {
  return {
    box(x, y, z, centered = false, opts) {
      assertEditableNumber('box', 'x', x);
      assertEditableNumber('box', 'y', y);
      assertEditableNumber('box', 'z', z);
      assertNotOptionBag('box', centered);
      assertFaceLabelOptKeys('box', opts, "box(40, 30, 10, false, { faceLabels: { lid: 'top' } })");
      const faceLabels = validateFaceLabels(opts?.faceLabels, 'box');
      return session.createShape({
        kind: 'box',
        params: { x: mm(x), y: mm(y), z: mm(z), centered: ul(centered ? 1 : 0) },
        inputs: {},
        metadata: faceLabels ? { faceLabels } : undefined,
      });
    },
    cylinder(h, r, _segments, opts) {
      assertEditableNumber('cylinder', 'h', h);
      assertEditableNumber('cylinder', 'r', r);
      assertNotOptionBag('cylinder', _segments);
      assertFaceLabelOptKeys('cylinder', opts, "cylinder(20, 5, undefined, { faceLabels: { cap: 'top' } })");
      const faceLabels = validateFaceLabels(opts?.faceLabels, 'cylinder');
      return session.createShape({
        kind: 'cylinder',
        params: { h: mm(h), r: mm(r) },
        inputs: {},
        metadata: faceLabels ? { faceLabels } : undefined,
      });
    },
    sphere(r, opts) {
      assertEditableNumber('sphere', 'r', r);
      assertFaceLabelOptKeys('sphere', opts, 'sphere(5)');
      if (opts && 'faceLabels' in opts && opts.faceLabels !== undefined) {
        throw new KernelError(
          'feature.face-ref.not-applicable',
          'sphere does not support faceLabels (no canonical face names; query targets undefined). Use a different primitive if labels are needed.',
          'sphere',
          'Use a different primitive (box / cylinder / extrude / sketch-derived shape) when faceLabels are needed.',
        );
      }
      return session.createShape({
        kind: 'sphere',
        params: { r: mm(r) },
        inputs: {},
      });
    },
    torus(majorR, minorR, segments) {
      const badR = !Number.isFinite(majorR) || majorR <= 0
        ? (['majorR', majorR] as const)
        : !Number.isFinite(minorR) || minorR <= 0
          ? (['minorR', minorR] as const)
          : undefined;
      if (badR !== undefined) {
        invalidArgs({
          api: 'torus(majorR, minorR)',
          path: badR[0],
          got: badR[1],
          showType: typeof badR[1] !== 'number',
          requires: badR[0] === 'majorR'
            ? 'a finite number > 0 — the ring radius from the Z axis to the centre of the tube'
            : 'a finite number > 0 — the tube radius, not its diameter',
          unit: 'mm',
          example: 'torus(20, 5)',
          featureId: 'torus',
        });
      }
      if (minorR >= majorR) {
        invalidArgs({
          api: 'torus(majorR, minorR)',
          path: 'minorR',
          got: minorR,
          requires:
            `minorR < majorR — majorR is ${majorR} mm, so the tube radius must stay under that; at minorR ≥ majorR the profile circle crosses the rotation axis and the torus self-intersects (use 0.2–0.4 × majorR for a chunky ring)`,
          unit: 'mm',
          example: 'torus(20, 5)',
          featureId: 'torus',
        });
      }
      // Build the profile in the XY (sketch) plane as a circle centered at
      // (majorR, 0) — exact unless `segments` asks for a polygon. The session's revolve op rotates about
      // the Y axis of the sketch plane by default, which maps to world Z
      // after the standard XY sketch frame — producing a torus whose axis
      // is world Z.
      const profile = makePath(session).circle(majorR, 0, minorR, segments);
      return profile.revolve();
    },
  };
}

/** Reject an option object passed in the positional slot before the option
 *  bag. In `box`'s `centered` slot `{ centered: false }` or `{ faceLabels }`
 *  was truthy, so the box came out centred and the labels were dropped; in
 *  `cylinder`'s `segments` slot `{ centered: true }` was ignored. */
function assertNotOptionBag(api: 'box' | 'cylinder', value: unknown): void {
  if (value === null || typeof value !== 'object' || isParamRef(value)) return;
  invalidArgs(api === 'box'
    ? {
        api: 'box(x, y, z, centered, { faceLabels })',
        path: 'centered',
        got: value,
        showType: true,
        requires: 'a positional boolean; options such as faceLabels go in the fifth argument',
        example: "box(40, 30, 10, true, { faceLabels: { lid: 'top' } })",
        featureId: 'box',
      }
    : {
        api: 'cylinder(h, r, segments, { faceLabels })',
        path: 'segments',
        got: value,
        showType: true,
        requires: 'a number or undefined; options such as faceLabels go in the fourth argument, and there is no centered flag — use .translate(0, 0, -h / 2)',
        example: "cylinder(20, 5, undefined, { faceLabels: { cap: 'top' } })",
        featureId: 'cylinder',
      });
}

/** Reject a primitive option-bag key other than `faceLabels` instead of
 *  dropping it (`cylinder(h, r, 32, { centered: true })` was not centred). */
function assertFaceLabelOptKeys(api: 'box' | 'cylinder' | 'sphere', opts: unknown, example: string): void {
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) return;
  const unknownKey = Object.keys(opts).find((key) => key !== 'faceLabels');
  if (unknownKey === undefined) return;
  invalidArgs({
    api: api === 'sphere' ? 'sphere(r)' : `${api}(…, { faceLabels })`,
    path: `opts.${unknownKey}`,
    got: (opts as Record<string, unknown>)[unknownKey],
    requires: api === 'sphere'
      ? 'no option keys; sphere takes only the radius'
      : `a known option key; ${api} accepts only faceLabels${api === 'cylinder' ? ' and has no centered flag — use .translate(0, 0, -h / 2)' : ''}`,
    example,
    featureId: api,
  });
}

const SPRING_KEYS = new Set(['length', 'coilRadius', 'wireRadius', 'turns', 'axis', 'pointsPerTurn', 'endStyle', 'segments']);

/** Reject option keys `spring()` does not read. A misspelled `endStyle`
 *  (`ends`, `endstyle`) or an unsupported `pitch` used to be dropped, building
 *  open-ended or differently pitched coils with no diagnostic. */
function assertSpringKeys(opts: SpringOptions): void {
  if (!opts || typeof opts !== 'object') return;
  for (const key of Object.keys(opts)) {
    if (!SPRING_KEYS.has(key)) {
      invalidArgs({
        api: 'spring(opts)',
        path: `opts.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: `one of ${[...SPRING_KEYS].join(', ')}; pitch is length / turns`,
        example: "spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8, endStyle: 'closed' })",
        featureId: 'spring',
      });
    }
  }
}

/** Validate the four positive dimensions of `spring()` in call order. */
function resolveSpringSizing(opts: SpringOptions): {
  length: number;
  coilRadius: number;
  wireRadius: number;
  turns: number;
} {
  const length = assertPositiveFinite('spring', 'length', opts?.length);
  const coilRadius = assertPositiveFinite('spring', 'coilRadius', opts?.coilRadius);
  const wireRadius = assertPositiveFinite('spring', 'wireRadius', opts?.wireRadius);
  const turns = assertPositiveFinite('spring', 'turns', opts?.turns);
  if (coilRadius <= wireRadius) {
    invalidArgs({
      api: 'spring({ coilRadius, wireRadius })',
      path: 'opts.coilRadius',
      got: coilRadius,
      requires:
        `coilRadius > wireRadius — wireRadius is ${wireRadius} mm, so the coil centreline radius must exceed that or the turns swallow the bore; wireRadius is usually 15–30 % of coilRadius`,
      unit: 'mm',
      example: 'spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8 })',
      featureId: 'spring',
    });
  }
  return { length, coilRadius, wireRadius, turns };
}

/** Validate the `axis` option and apply its `'Z'` default. */
function resolveSpringAxis(opts: SpringOptions): 'X' | 'Y' | 'Z' {
  const axis = opts.axis ?? 'Z';
  if (axis !== 'X' && axis !== 'Y' && axis !== 'Z') {
    invalidArgs({
      api: 'spring({ axis })',
      path: 'opts.axis',
      got: axis,
      showType: typeof axis !== 'string',
      requires: "one of 'X', 'Y' or 'Z' — the coil axis, as an uppercase letter, not a vector",
      example: "spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8, axis: 'Z' })",
      featureId: 'spring',
    });
  }
  return axis;
}

/** Validate the discretisation options and apply their defaults. */
function resolveSpringSampling(opts: SpringOptions): {
  pointsPerTurn: number;
  cylinderSegments: number | undefined;
} {
  const pointsPerTurn = opts.pointsPerTurn ?? 24;
  if (!Number.isInteger(pointsPerTurn) || pointsPerTurn < 6) {
    invalidArgs({
      api: 'spring({ pointsPerTurn })',
      path: 'opts.pointsPerTurn',
      got: pointsPerTurn,
      showType: typeof pointsPerTurn !== 'number',
      requires:
        'an integer ≥ 6 — samples per turn of the helix rail (24 is the default); only touching coils are swept along the sampled rail',
      unit: 'count',
      example: 'spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8, pointsPerTurn: 24 })',
      featureId: 'spring',
    });
  }
  const cylinderSegments = opts.segments;
  if (cylinderSegments !== undefined && (!Number.isInteger(cylinderSegments) || cylinderSegments < 6)) {
    invalidArgs({
      api: 'spring({ segments })',
      path: 'opts.segments',
      got: cylinderSegments,
      showType: typeof cylinderSegments !== 'number',
      requires: 'an integer ≥ 6 — facets around the wire cross-section (omit it for an exact round wire; touching coils default to 16)',
      unit: 'count',
      example: 'spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8, segments: 12 })',
      featureId: 'spring',
    });
  }
  return { pointsPerTurn, cylinderSegments };
}

/** Validate the `endStyle` option and apply its `'open'` default. */
function resolveSpringEndStyle(opts: SpringOptions): 'open' | 'closed' {
  const endStyle = opts.endStyle ?? 'open';
  if (endStyle !== 'open' && endStyle !== 'closed') {
    invalidArgs({
      api: 'spring({ endStyle })',
      path: 'opts.endStyle',
      got: endStyle,
      showType: typeof endStyle !== 'string',
      requires: "'open' (bare wire ends, the default) or 'closed' (short integral end bars)",
      example: "spring({ length: 30, coilRadius: 5, wireRadius: 1, turns: 8, endStyle: 'closed' })",
      featureId: 'spring',
    });
  }
  return endStyle;
}

/** The wire cross-section in the axial plane: an exact ellipse, or a
 *  `segments`-sided polygon inscribed in it when the caller asks for facets. */
function wireSection(path: ReturnType<typeof makePath>, radial: number, axial: number, segments: number | undefined) {
  if (segments === undefined) return path.ellipse(0, 0, radial, axial);
  let p = path.moveTo(radial, 0);
  for (let i = 1; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    p = p.lineTo(radial * Math.cos(a), axial * Math.sin(a));
  }
  return p.close();
}

export function makeSpringMethod(
  session: CaptureSession,
  self: () => KernelCadApi,
): KernelCadApi['spring'] {
  return (opts) => {
    assertSpringKeys(opts);
    const { length, coilRadius, wireRadius, turns } = resolveSpringSizing(opts);
    const axis = resolveSpringAxis(opts);
    const { pointsPerTurn, cylinderSegments } = resolveSpringSampling(opts);
    const endStyle = resolveSpringEndStyle(opts);

    const orient = (axial: number, radialA: number, radialB: number): [number, number, number] => {
      if (axis === 'X') return [axial, radialA, radialB];
      if (axis === 'Y') return [radialA, axial, radialB];
      return [radialA, radialB, axial];
    };

    const cylinderBetween = (p0: [number, number, number], p1: [number, number, number], r: number): Shape => {
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dy, dz);
      return self().cylinder(len, r, cylinderSegments)
        .alongAxis([dx, dy, dz])
        .translate(p0[0], p0[1], p0[2]);
    };

    // An exact screw-motion sweep (spine: 'helix'), the construction threads
    // use. The profile lies in the axial plane through the start point, so a
    // round wire of radius r cuts it as an ellipse: r radially and
    // r / cos(helix angle) axially. That keeps the swept volume at
    // π·r²·(wire length). The earlier B-spline spine fitted through sampled
    // rail points failed outright from about ten turns at a 2–3 mm pitch
    // (`OCCT sweep failed: <pointer>`) and built a 16-gon wire by default.
    const pitch = length / turns;
    const axialRadius = wireRadius * Math.hypot(2 * Math.PI * coilRadius, pitch) / (2 * Math.PI * coilRadius);
    const rail = self().helix({ radius: coilRadius, pitch, turns, axis, pointsPerTurn });
    // Touching or overlapping coils (axial section at least one pitch tall)
    // cannot be a screw sweep, which refuses a section that reaches the next
    // turn. Those keep the sampled B-spline spine and a faceted wire.
    const closeWound = 2 * axialRadius >= pitch - 1e-3;
    let shape = closeWound
      ? makePath(session).circle(0, 0, wireRadius, cylinderSegments ?? 16).sweep(rail, { spine: 'smooth' })
      : wireSection(makePath(session), wireRadius, axialRadius, cylinderSegments).sweep(rail, { spine: 'helix' });
    if (endStyle === 'closed') {
      // Each bar ends half a wire radius inside the coil's outer diameter.
      // Ending it flush (coilRadius + wireRadius) put its flat cap tangent
      // to the wire's outermost point, and OCCT then threw a bare pointer
      // when meshing the fused solid, so STL export failed on every axis.
      const barHalf = coilRadius + 0.5 * wireRadius;
      shape = shape
        .union(cylinderBetween(orient(0, -barHalf, 0), orient(0, barHalf, 0), wireRadius))
        .union(cylinderBetween(orient(length, -barHalf, 0), orient(length, barHalf, 0), wireRadius));
    }
    return shape;
  };
}

const SPUR_GEAR_KEYS = new Set(['module', 'teeth', 'pressureAngle', 'faceWidth', 'bore', 'backlash']);

function assertSpurGearOptsObject(opts: SpurGearOptions): void {
  if (!opts || typeof opts !== 'object') {
    invalidArgs({
      api: 'spurGear(opts)',
      path: 'opts',
      got: opts,
      showType: true,
      requires:
        'an options object { module, teeth, faceWidth, pressureAngle?, bore?, backlash? } — spurGear takes no positional arguments',
      example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, bore: 5 })',
      featureId: 'spurGear',
    });
  }
  for (const key of Object.keys(opts)) {
    if (!SPUR_GEAR_KEYS.has(key)) {
      invalidArgs({
        api: 'spurGear(opts)',
        path: `opts.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: `one of ${[...SPUR_GEAR_KEYS].join(', ')}; use internalSpurGear() for a ring gear`,
        example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, bore: 5 })',
        featureId: 'spurGear',
      });
    }
  }
}

/** Gear maths (involute outline, radii, bore/rim checks) runs at capture
 *  time, so a numeric ParamRef in a gear slot is read through the live
 *  ParamTable with `currentValue`, the capture-time resolver `helix()`,
 *  rotate, scale and `path().circle` use. The params it reads are noted on
 *  the session so a warm edit of one is refused rather than left stale.
 *  Anything else passes through untouched so the slot's own check still
 *  rejects strings, NaN and non-numeric refs. */
function gearArg(session: CaptureSession, value: unknown): unknown {
  if (!isParamRef(value) || value._type !== 'number') return value;
  for (const name of collectParamRefs(value)) session.captureResolvedParams.add(name);
  return currentValue(value, session.paramTable);
}

function resolveSpurGearTeeth(teeth: unknown): number {
  if (typeof teeth !== 'number' || !Number.isInteger(teeth) || teeth < 6 || teeth > 400) {
    invalidArgs({
      api: 'spurGear({ teeth })',
      path: 'opts.teeth',
      got: teeth,
      showType: typeof teeth !== 'number',
      requires:
        'a whole tooth count in [6, 400]; pitch diameter is module × teeth, so size the gear through module, not through a fractional count (below ~17 teeth at 20° the root undercuts — still generated, just weaker)',
      unit: 'count',
      example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, bore: 5 })',
      featureId: 'spurGear',
    });
  }
  return teeth;
}

function resolveSpurGearPressureAngle(value: unknown): number {
  const pressureAngle = value ?? 20;
  if (typeof pressureAngle !== 'number' || !(pressureAngle >= 10 && pressureAngle <= 35)) {
    invalidArgs({
      api: 'spurGear({ pressureAngle })',
      path: 'opts.pressureAngle',
      got: pressureAngle,
      showType: typeof pressureAngle !== 'number',
      requires:
        'a number in [10, 35] — 20 (standard, the default), 14.5 (legacy) or 25 (high-load); both gears of a mesh need the same value',
      unit: 'deg',
      example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, pressureAngle: 20 })',
      featureId: 'spurGear',
    });
  }
  return pressureAngle;
}

function resolveSpurGearBacklash(value: unknown, module: number): number {
  const backlash = value ?? 0.05 * module;
  if (typeof backlash !== 'number' || !Number.isFinite(backlash) || backlash < 0 || backlash >= module) {
    invalidArgs({
      api: 'spurGear({ backlash })',
      path: 'opts.backlash',
      got: backlash,
      showType: typeof backlash !== 'number',
      requires:
        `a finite number in [0, module) — module is ${module} mm, so backlash must stay under that; it is the circular play at the pitch circle of a pair built with the same value (0.1–0.2 for FDM prints, default 0.05 × module)`,
      unit: 'mm',
      example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, backlash: 0.15 })',
      featureId: 'spurGear',
    });
  }
  return backlash;
}

function resolveSpurGearBore(value: unknown, module: number, root: number): number | undefined {
  if (value === undefined) return undefined;
  const bore = assertPositiveFinite('spurGear', 'bore', value);
  if (bore / 2 >= root - 0.5 * module) {
    invalidArgs({
      api: 'spurGear({ bore })',
      path: 'opts.bore',
      got: bore,
      requires:
        `bore < ${(2 * (root - 0.5 * module)).toFixed(2)} so a rim at least 0.5 × module thick survives under the teeth — the root diameter here is ${(2 * root).toFixed(3)} mm; otherwise raise teeth or module`,
      unit: 'mm',
      example: 'spurGear({ module: 1, teeth: 20, faceWidth: 6, bore: 5 })',
      featureId: 'spurGear',
    });
  }
  return bore;
}

/** Validate `spurGear()` options and apply defaults (20° pressure angle,
 *  backlash 0.05·module, no bore). */
function resolveSpurGearOpts(opts: SpurGearOptions, session: CaptureSession): {
  module: number;
  teeth: number;
  pressureAngle: number;
  faceWidth: number;
  bore: number | undefined;
  backlash: number;
} {
  assertSpurGearOptsObject(opts);
  const module = assertPositiveFinite('spurGear', 'module', gearArg(session, opts.module));
  const faceWidth = assertPositiveFinite('spurGear', 'faceWidth', gearArg(session, opts.faceWidth));
  const teeth = resolveSpurGearTeeth(gearArg(session, opts.teeth));
  const pressureAngle = resolveSpurGearPressureAngle(gearArg(session, opts.pressureAngle));
  const backlash = resolveSpurGearBacklash(gearArg(session, opts.backlash), module);
  const bore = resolveSpurGearBore(
    gearArg(session, opts.bore),
    module,
    spurGearRadii(module, teeth, pressureAngle).root,
  );
  return { module, teeth, pressureAngle, faceWidth, bore, backlash };
}

export function makeSpurGearMethod(
  session: CaptureSession,
  self: () => KernelCadApi,
): KernelCadApi['spurGear'] {
  return (opts) => {
    const { module, teeth, pressureAngle, faceWidth, bore, backlash } = resolveSpurGearOpts(opts, session);
    let outline: SpurGearOutline;
    try {
      outline = spurGearOutline({ module, teeth, pressureAngleDeg: pressureAngle, backlash });
    } catch (err) {
      if (err instanceof SpurGearProfileError) {
        throw new KernelError('feature.invalid-args', err.message, 'spurGear', err.hint);
      }
      throw err;
    }
    // Flanks are B-splines through the generated samples (1e-4 mm fit), tip
    // land and root are true arcs: ~6 faces per tooth instead of hundreds of
    // facets, which keeps booleans, meshing and STEP small.
    let path = makePath(session).moveTo(outline.start[0], outline.start[1]);
    for (const seg of outline.segments) {
      path = seg.kind === 'spline'
        ? path.spline(seg.points)
        : path.threePointsArc(seg.to[0], seg.to[1], seg.mid[0], seg.mid[1]);
    }
    const body = path.close().extrude(faceWidth);
    if (bore === undefined) return body;
    return body.subtract(self().cylinder(faceWidth + 2, bore / 2).translate(0, 0, -1));
  };
}

const INTERNAL_SPUR_GEAR_KEYS = new Set([
  'module', 'teeth', 'pressureAngle', 'faceWidth', 'backlash', 'rimThickness', 'profileShift',
]);

function assertInternalSpurGearOptsObject(opts: InternalSpurGearOptions): void {
  if (!opts || typeof opts !== 'object') {
    invalidArgs({
      api: 'internalSpurGear(opts)',
      path: 'opts',
      got: opts,
      showType: true,
      requires:
        'an options object { module, teeth, faceWidth, pressureAngle?, backlash?, rimThickness?, profileShift? } — no positional arguments; aliases are ringGear and internalGear',
      example: 'internalSpurGear({ module: 1, teeth: 54, faceWidth: 8, rimThickness: 4 })',
      featureId: 'internalSpurGear',
    });
  }
  for (const key of Object.keys(opts)) {
    if (!INTERNAL_SPUR_GEAR_KEYS.has(key)) {
      invalidArgs({
        api: 'internalSpurGear(opts)',
        path: `opts.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: `one of ${[...INTERNAL_SPUR_GEAR_KEYS].join(', ')}; bore is a spurGear-only option`,
        example: 'internalSpurGear({ module: 1, teeth: 54, faceWidth: 8, rimThickness: 4 })',
        featureId: 'internalSpurGear',
      });
    }
  }
}

function resolveInternalSpurGearOpts(opts: InternalSpurGearOptions, session: CaptureSession): {
  module: number;
  teeth: number;
  pressureAngle: number;
  faceWidth: number;
  backlash: number;
  rimThickness: number;
} {
  assertInternalSpurGearOptsObject(opts);
  const module = assertPositiveFinite('internalSpurGear', 'module', gearArg(session, opts.module));
  const faceWidth = assertPositiveFinite('internalSpurGear', 'faceWidth', gearArg(session, opts.faceWidth));
  const teeth = resolveSpurGearTeeth(gearArg(session, opts.teeth));
  // Reuse spurGear tooth-count message but retarget the feature name.
  const pressureAngle = resolveSpurGearPressureAngle(gearArg(session, opts.pressureAngle));
  const backlash = resolveSpurGearBacklash(gearArg(session, opts.backlash), module);
  const profileShift = gearArg(session, opts.profileShift);
  if (profileShift !== undefined && profileShift !== 0) {
    invalidArgs({
      api: 'internalSpurGear({ profileShift })',
      path: 'opts.profileShift',
      got: profileShift,
      requires:
        '0, or omit it — this version generates an unshifted basic rack, so a non-zero profile shift is not yet supported',
      unit: 'ratio',
      example: 'internalSpurGear({ module: 1, teeth: 54, faceWidth: 8, rimThickness: 4 })',
      featureId: 'internalSpurGear',
    });
  }
  const rimThickness = opts.rimThickness === undefined
    ? 2.5 * module
    : assertPositiveFinite('internalSpurGear', 'rimThickness', gearArg(session, opts.rimThickness));
  return { module, teeth, pressureAngle, faceWidth, backlash, rimThickness };
}

function outlineToExtrudedSolid(session: CaptureSession, outline: SpurGearOutline, faceWidth: number): Shape {
  let path = makePath(session).moveTo(outline.start[0], outline.start[1]);
  for (const seg of outline.segments) {
    path = seg.kind === 'spline'
      ? path.spline(seg.points)
      : path.threePointsArc(seg.to[0], seg.to[1], seg.mid[0], seg.mid[1]);
  }
  return path.close().extrude(faceWidth);
}

/** Build an internal / ring gear: outer rim disk minus an inverted involute bore. */
export function makeInternalSpurGearMethod(
  session: CaptureSession,
  self: () => KernelCadApi,
): KernelCadApi['internalSpurGear'] {
  return (opts) => {
    const { module, teeth, pressureAngle, faceWidth, backlash, rimThickness } =
      resolveInternalSpurGearOpts(opts, session);
    let boreOutline: SpurGearOutline;
    try {
      boreOutline = internalSpurGearBoreOutline({
        module,
        teeth,
        pressureAngleDeg: pressureAngle,
        backlash,
      });
    } catch (err) {
      if (err instanceof SpurGearProfileError) {
        throw new KernelError('feature.invalid-args', err.message, 'internalSpurGear', err.hint);
      }
      throw err;
    }
    // Outer radius clears the inverted root (deepest bore) by rimThickness.
    const outerR = boreOutline.radii.root + rimThickness;
    const outer = self().cylinder(faceWidth, outerR);
    // Bore cutter slightly taller so the subtract clears both ends cleanly.
    const bore = outlineToExtrudedSolid(session, boreOutline, faceWidth + 2).translate(0, 0, -1);
    return outer.subtract(bore);
  };
}

export function makeRingGearAlias(self: () => KernelCadApi): KernelCadApi['ringGear'] {
  return (opts) => self().internalSpurGear(opts);
}

export function makeInternalGearAlias(self: () => KernelCadApi): KernelCadApi['internalGear'] {
  return (opts) => self().internalSpurGear(opts);
}

export function makePlanetaryToothCompatibilityMethod(
  session: CaptureSession,
): KernelCadApi['planetaryToothCompatibility'] {
  return (opts: PlanetaryToothCompatibilityOpts) => {
    // The checker re-validates each count, so unresolved values still fail there.
    const counts = (opts && typeof opts === 'object'
      ? {
        sunTeeth: gearArg(session, opts.sunTeeth),
        planetTeeth: gearArg(session, opts.planetTeeth),
        ringTeeth: gearArg(session, opts.ringTeeth),
      }
      : opts) as PlanetaryToothCompatibility;
    try {
      assertPlanetaryToothCompatibility(counts);
    } catch (err) {
      if (err instanceof SpurGearProfileError) {
        throw new KernelError(
          'feature.invalid-args',
          err.message,
          'planetaryToothCompatibility',
          err.hint,
        );
      }
      throw err;
    }
  };
}

/** Option keys the primitive extrude builders accept. Anything else is a
 *  likely typo and is rejected with `feature.invalid-args` instead of being
 *  silently dropped, matching `Sketch.extrude`. */
const ALLOWED_PRIMITIVE_EXTRUDE_KEYS = new Set(['faceLabels', 'twistAngle', 'axis']);

/** Validate the shared options of `extrudeRect` / `extrudeCircle` /
 *  `extrudePolygon` / `extrudeRoundedRect` and box `twistAngle` as a `'deg'`
 *  Param (default 0). Mirrors `Sketch.extrude`'s guards. */
function resolvePrimitiveExtrudeOpts(
  method: string,
  opts: ExtrudeOpts | null | undefined,
): { faceLabels: FaceLabelsMap | undefined; twistAngle: Param; axis: 'x' | 'y' | 'z' } {
  // Tolerate an explicit `null` opts the same way `Sketch.extrude` does.
  opts ??= {};
  for (const key of Object.keys(opts)) {
    if (!ALLOWED_PRIMITIVE_EXTRUDE_KEYS.has(key)) {
      invalidArgs({
        api: `${method}(..., opts)`,
        path: `opts.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: `one of ${[...ALLOWED_PRIMITIVE_EXTRUDE_KEYS].join(', ')}; the size arguments are positional, not options`,
        example: `${method === 'extrudePolygon' ? 'extrudePolygon([[0, 0], [20, 0], [20, 10], [0, 10]], 5' : `${method}(40, 30, 10`}, { twistAngle: 0 })`,
        featureId: method,
      });
    }
  }
  if (opts.twistAngle !== undefined && !isValidEditableNumber(opts.twistAngle)) {
    invalidArgs({
      api: `${method}(..., { twistAngle })`,
      path: 'opts.twistAngle',
      got: opts.twistAngle,
      showType: true,
      requires:
        'a finite number, or a numeric ParamRef from param() — the TOTAL twist over the full extrude height, not per mm',
      unit: 'deg',
      example: `${method === 'extrudePolygon' ? 'extrudePolygon([[0, 0], [20, 0], [20, 10], [0, 10]], 5' : `${method}(40, 30, 10`}, { twistAngle: 15 })`,
      featureId: method,
    });
  }
  const axis = opts.axis ?? 'z';
  if (axis !== 'x' && axis !== 'y' && axis !== 'z') {
    invalidArgs({
      api: `${method}(..., { axis })`,
      path: 'opts.axis',
      got: axis,
      showType: true,
      requires: "one of 'x', 'y', 'z' — the direction the profile is swept",
      example: `extrudeRoundedRect(40, 30, 10, 3, { axis: 'y' })`,
      featureId: method,
    });
  }
  if (method !== 'extrudeRoundedRect' && opts.axis !== undefined) {
    invalidArgs({
      api: `${method}(..., { axis })`,
      path: 'opts.axis',
      got: opts.axis,
      showType: true,
      requires: `axis is only supported on extrudeRoundedRect; ${method} always sweeps +Z`,
      example: "extrudeRoundedRect(40, 30, 10, 3, { axis: 'y' })",
      featureId: method,
    });
  }
  return {
    faceLabels: validateFaceLabels(opts.faceLabels, 'extrude'),
    twistAngle: toParam(opts.twistAngle ?? 0, 'deg'),
    axis,
  };
}

export function makeExtrudeMethods(
  session: CaptureSession,
): Pick<KernelCadApi, 'extrudeRect' | 'extrudeCircle' | 'extrudePolygon' | 'extrudeRoundedRect' | 'union'> {
  return {
    extrudeRect(w, h, height, opts) {
      const { faceLabels, twistAngle } = resolvePrimitiveExtrudeOpts('extrudeRect', opts);
      return session.createShape({
        kind: 'extrude',
        params: {
          profileKind: { expression: "'rect'", unit: 'unitless', evaluated: 0 },
          w: mm(w), h: mm(h),
          height: mm(height),
          twistAngle,
        },
        inputs: {},
        metadata: faceLabels ? { faceLabels } : undefined,
      });
    },
    extrudeCircle(r, height, opts) {
      const { faceLabels, twistAngle } = resolvePrimitiveExtrudeOpts('extrudeCircle', opts);
      return session.createShape({
        kind: 'extrude',
        params: {
          profileKind: { expression: "'circle'", unit: 'unitless', evaluated: 0 },
          r: mm(r),
          height: mm(height),
          twistAngle,
        },
        inputs: {},
        metadata: faceLabels ? { faceLabels } : undefined,
      });
    },
    extrudePolygon(points, depth, opts) {
      const { faceLabels, twistAngle } = resolvePrimitiveExtrudeOpts('extrudePolygon', opts);
      return session.createShape({
        kind: 'extrude',
        inputs: {},
        params: {
          profileKind: { expression: "'polygon'", unit: 'unitless', evaluated: 0 },
          depth: mm(depth),
          twistAngle,
        },
        // Plain numbers stay plain; a ParamRef coordinate is boxed as a Param
        // so the dispatcher's pre-resolve substitutes it at lower time.
        metadata: {
          points: points.map((p) => (Array.isArray(p) ? p.map((c) => (typeof c === 'number' ? c : mm(c))) : p)),
          ...(faceLabels ? { faceLabels } : {}),
        },
      });
    },
    extrudeRoundedRect(width, height, radius, depth, opts) {
      const { faceLabels, twistAngle, axis } = resolvePrimitiveExtrudeOpts('extrudeRoundedRect', opts);
      return session.createShape({
        kind: 'extrude',
        inputs: {},
        params: {
          profileKind: { expression: "'rounded-rect'", unit: 'unitless', evaluated: 0 },
          width: mm(width), height: mm(height), radius: mm(radius), depth: mm(depth),
          twistAngle,
          axis: { expression: `'${axis}'`, unit: 'unitless', evaluated: 0 },
        },
        metadata: faceLabels ? { faceLabels } : undefined,
      });
    },
    union(...shapes) {
      if (shapes.length < 2) throw new Error('union() requires at least 2 shapes');
      const [first, ...rest] = shapes;
      return first.union(...rest);
    },
  };
}
