// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/lib/mates/mate.ts
//
// Mate record + capture-time connector-ref parser. A mate connects two named
// connectors with one of the 7 mate types from `mateTypes.ts`. Type-pair
// compatibility is checked at capture time (build123d-style early error), not
// at solve time — see `isCompatiblePair` in `mateTypes.ts`. The Assembly
// builder surfaces these records on `scene.mates` returned by
// `Assembly.model()` / `Assembly.solvedModel()`.

import type { Editable } from '../../shared/runtime/paramRef';
import { isParamRef } from '../../shared/runtime/paramRef';
import { currentValue } from '../../shared/runtime/editableHelpers';
import type { ParamTable } from '../../shared/runtime/paramTable';
import { invalidArgs } from '../../shared/intent/invalidArgs';
import type { ClevisStructuralModel } from '../joints/types';
import type { FastenerHandedness, FitKind, ToolEnvelope } from '../runtime/assemblyFastener';
import type { Vec3 } from '../../shared/intent/types';
import type { MateType } from './mateTypes';

/**
 * Optional articulation value on a mate. v0.6 T-pose extension to Pattern A FK.
 *  - revolute / prismatic / cylindrical / pin_slot: `Editable<number>`
 *    (degrees for rotational types, mm for prismatic)
 *  - ball: `[Editable<number>, Editable<number>, Editable<number>]`
 *    (XYZ Euler degrees, extrinsic — matches the v0.5 ball-joint pose triple)
 *  - fastened / planar: pose is not accepted (validated at capture time).
 *
 * Resolved at solve time by `solveMates(arm, numericPoses?)` against either a
 * numeric override or the session's ParamTable.
 */
export type MatePose =
  | Editable<number>
  | [Editable<number>, Editable<number>, Editable<number>];

export type MateLimitRange = readonly [number, number];
/** Authored mate limits may stay symbolic until the active ParamTable resolves them. */
export type MateLimitInputRange = readonly [Editable<number>, Editable<number>];

export interface MateLimitParams {
  readonly limitsDeg?: MateLimitInputRange;
  readonly limitsMm?: MateLimitInputRange;
}

export interface MateCapacityEnvelope {
  readonly maxResultantForceN: number;
  readonly maxResultantMomentNmm: number;
}

/** Declared mate ratings. An envelope comparison is not structural proof. */
export interface MateCapacity {
  readonly envelope?: MateCapacityEnvelope;
  readonly structure?: ClevisStructuralModel;
}

/**
 * @deprecated Legacy manual-load API. Use the unit-bearing
 * `MateCapacity.envelope` ratings for reaction comparisons.
 */
export interface MateLoadLimit {
  /** Maximum allowable applied force in Newtons. */
  readonly force?: number;
  /** Maximum allowable applied torque in Newton·metres. */
  readonly torque?: number;
}

/** Fastened-mate metadata that lets the assembly planner test a helical
 *  removal. `axis` is the removal/approach direction in the fastener part's
 *  own frame; `pitchMm` may be omitted and derived from catalog attributes. */
export interface FastenerMateMetadata {
  /** The fastener part. Defaults to the one threaded endpoint, then side A. */
  readonly part?: string;
  /** Removal/approach axis in the fastener part's frame. When omitted, the
   *  catalog `head-top`/`top-face` connector (else the mate connector) is used. */
  readonly axis?: Vec3;
  readonly pitchMm?: number;
  readonly handedness?: FastenerHandedness;
  readonly threadLengthMm?: number;
  readonly standard?: string;
  /** Explicit tool envelope, or null to declare that no tool is modelled. */
  readonly tool?: ToolEnvelope | null;
}

/** Declared press/snap fit metadata on a fastened mate. */
export interface FitMateMetadata {
  readonly kind: FitKind;
  /** The inserted part. Defaults to side B, then the fastener part. */
  readonly part?: string;
  /** Removal/approach axis in the inserted part's frame. */
  readonly axis?: Vec3;
}

export const ADHESIVE_FACES = ['left', 'right', 'front', 'back', 'top', 'bottom'] as const;

export interface AdhesiveMateMetadata {
  readonly faceA: typeof ADHESIVE_FACES[number];
  readonly faceB: typeof ADHESIVE_FACES[number];
}

export interface MateRecord {
  readonly adhesive?: AdhesiveMateMetadata;
  readonly name: string;
  /** "<partName>.<connectorName>" */
  readonly a: string;
  /** "<partName>.<connectorName>" */
  readonly b: string;
  readonly type: MateType;
  /** Optional capture-time pose (articulation value). May be a number, a
   *  ParamRef, or — for ball mates — an XYZ Euler triple of either. See
   *  `MatePose` for the per-type shape contract. */
  readonly pose?: MatePose;
  /** Rotational scalar pose limits in degrees for revolute/cylindrical/pin_slot mates. */
  readonly limitsDeg?: MateLimitRange;
  /** Linear scalar pose limits in mm for prismatic mates. */
  readonly limitsMm?: MateLimitRange;
  /** Original symbolic values retained for solve, kinematics and Studio relowering. */
  readonly limitParams?: MateLimitParams;
  /** Declared resultant rating; comparison against it is not structural proof. */
  readonly capacity?: MateCapacity;
  /** @deprecated legacy manual-load API */
  readonly maxLoad?: MateLoadLimit;
  /** Revolute torsional spring (N·mm per degree), >= 0. Torque is
   *  `-k·(θ - springRefDeg)`; exported to MJCF `<joint stiffness springref>`. */
  readonly stiffnessNmmPerDeg?: number;
  /** Angle (deg, same sign as `pose` / `limitsDeg`) where the spring torque
   *  is zero; may lie outside `limitsDeg` (preloads against an end stop).
   *  Default 0. */
  readonly springRefDeg?: number;
  /** Revolute viscous damping (N·mm·s per degree), >= 0. */
  readonly dampingNmmsPerDeg?: number;
  /** Prismatic linear spring (N per mm), >= 0; force is `-k·(x - springRefMm)`. */
  readonly stiffnessNPerMm?: number;
  /** Position (mm, same sign as `pose` / `limitsMm`) of zero spring force. Default 0. */
  readonly springRefMm?: number;
  /** Prismatic viscous damping (N·s per mm), >= 0. */
  readonly dampingNsPerMm?: number;
  /** Opt-in switch for the Gate 4 hinge-visibility check
   *  (`jointVisualExposure`). Default (undeclared): the check does not run.
   *  Declare `'exposed'` to require the revolute to read as a hinge (fork
   *  daylight + pin stickout). `'concealed'` is equivalent to undeclared. */
  readonly exposure?: 'exposed' | 'concealed';
  /** Fastened-mate fastener motion metadata (P2). */
  readonly fastener?: FastenerMateMetadata;
  /** Declared press/snap fit (P2). */
  readonly fit?: FitMateMetadata;
  /** Configuration of the part that owns connector `a`, when it has one. */
  readonly aConfiguration?: { readonly source: string; readonly name: string };
  /** Configuration of the part that owns connector `b`, when it has one. */
  readonly bConfiguration?: { readonly source: string; readonly name: string };
}

function resolveLimitRange(
  mateName: string,
  field: 'limitsDeg' | 'limitsMm',
  values: MateLimitInputRange,
  table: ParamTable,
): MateLimitRange {
  const min = currentValue(values[0], table);
  const max = currentValue(values[1], table);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    invalidArgs({
      api: `arm.mate('${mateName}', ...)`,
      path: `opts.${field}`,
      got: [min, max],
      requires: 'a finite [min, max] range with min <= max at the current parameter values',
      example: field === 'limitsDeg'
        ? "arm.mate('hinge', 'base.pin', 'lid.pin', 'revolute', { limitsDeg: [0, swing] })"
        : "arm.mate('slide', 'base.rail', 'carriage.rail', 'prismatic', { limitsMm: [0, travel] })",
      hintSlug: 'invalid-args.assembly.mate-invalid-limits',
    });
  }
  return [min, max];
}

/** Return a numeric view for consumers while the stored record retains refs. */
export function resolveMateRecordLimits(mate: MateRecord, table: ParamTable): MateRecord {
  if (mate.limitParams === undefined) return mate;
  const { limitParams: _refs, ...record } = mate;
  const limitsDeg = _refs.limitsDeg === undefined
    ? mate.limitsDeg
    : resolveLimitRange(mate.name, 'limitsDeg', _refs.limitsDeg, table);
  const limitsMm = _refs.limitsMm === undefined
    ? mate.limitsMm
    : resolveLimitRange(mate.name, 'limitsMm', _refs.limitsMm, table);
  return {
    ...record,
    ...(limitsDeg !== undefined ? { limitsDeg } : {}),
    ...(limitsMm !== undefined ? { limitsMm } : {}),
  };
}

/** True when a range contains at least one symbolic ParamRef. */
export function hasParametricLimit(values: MateLimitInputRange): boolean {
  return values.some(isParamRef);
}

export function parseConnectorRef(ref: string): { partName: string; connectorName: string } {
  const dot = ref.indexOf('.');
  if (dot < 1 || dot === ref.length - 1) {
    throw new Error(
      `assembly.mate.connector-not-found: '${ref}' is not a 'partName.connectorName' reference.`,
    );
  }
  return { partName: ref.slice(0, dot), connectorName: ref.slice(dot + 1) };
}
