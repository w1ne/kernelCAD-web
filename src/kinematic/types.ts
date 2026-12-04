// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kinematic/types.ts
//
// T2 scaffolding for the kc.kinematic.* facade. Defines the per-entry
// result envelopes and option shapes; bodies for swept-collision /
// reachability / load-capacity land in T3/T4/T5/T6.
//
// All checks run in-process. Every result carries source: 'local' as an
// explicit honesty signal — the field exists for forward-compat with any
// future hosted compute path and to let agents confirm the check was
// resolved in this process.

import type { Vec3 } from '../shared/intent/types';
import type { NextAction } from '../shared/diagnostics/nextAction';
import type { DiagnosticCode } from '../shared/diagnostics/registry';
import type { AnyMaterialName } from '../shared/materials/engineeringMaterials';
import type {
  RequirementLimit,
  RequirementMeasured,
  RequirementSource,
  RequirementStatus,
  RequirementsLedger,
} from '../shared/intent/requirementRecord';

/**
 * Pose record — numeric joint values keyed by joint name (deg for revolute,
 * mm for prismatic). Mirrors the capture-time `NumericPoses` shape that
 * `forwardKinematics` consumes.
 */
export type NumericPoses = Readonly<Record<string, number>>;

/**
 * Diagnostic-record shape carried inside kc.kinematic.* result envelopes.
 *
 * Distinct from the `KernelError` exception class in
 * src/shared/intent/kernelError.ts — that class is a throwable; this is the
 * value shape returned in `result.diagnostics`. Substrate STUBs in
 * src/modeling/mates/ emit `ValidatorDiagnostic`; the kinematic wrappers
 * translate to this richer shape (carrying provenance and pose context).
 */
export interface KinematicDiagnostic {
  readonly code: DiagnosticCode;
  readonly severity: 'info' | 'warn' | 'error';
  readonly message: string;
  readonly hint: string;
  readonly nextAction: NextAction;
  /** Element name (partName / mateName / jointName) the diagnostic targets. */
  readonly element?: string;
  /** Axis discriminator on K3 kinematic.unreachable. */
  readonly axis?: 'position' | 'orientation' | 'both';
  /** Provenance — always 'local' for this layer. */
  readonly source: 'local';
  /** Pose at which the diagnostic fired (kinematic.collision.swept). */
  readonly poseContext?: NumericPoses;
}

/** Common envelope fields shared by every kc.kinematic.* result. */
interface KinematicResultBase {
  readonly ok: boolean;
  readonly diagnostics: ReadonlyArray<KinematicDiagnostic>;
  readonly source: 'local';
}

// ===== checkMountingHoleConsistency =====

export interface MountingHoleMismatch {
  readonly mateName: string;
  /** Per-side observed hole state (or 'unknown' when the side could not be
   *  inferred from the connector topology). */
  readonly sideA: MountingHoleSideState;
  readonly sideB: MountingHoleSideState;
  /** Short reason: 'diameter-mismatch' | 'no-hole-on-bound-face' |
   *  'misaligned'. Detail in the linked diagnostic.message. */
  readonly reason: string;
}

export interface MountingHoleSideState {
  readonly partName: string;
  readonly connectorName: string;
  readonly boundFaceName?: string;
  readonly hole?: {
    readonly diameterMm: number;
    readonly depth: number | 'through';
  };
}

export interface MountingHoleResult extends KinematicResultBase {
  readonly mismatches: ReadonlyArray<MountingHoleMismatch>;
  /** Number of fastened-mate interfaces actually examined by the gate. When
   *  0 the result is vacuous — a green `ok` verifies nothing, so the gate
   *  also emits a `kinematic.mounting-hole.no-coverage` info diagnostic. */
  readonly checked: number;
}

// ===== checkSweptCollision =====

export interface SweptCollisionOpts {
  /** Name of a joint or mate that supports a scalar sweep (the loop solver
   *  poses the rest on a closed loop). Omit to walk supported joints and
   *  independent articulated mates with declared limits. */
  readonly joint?: string;
  /** Inclusive [start, end, step] in joint-native units (deg or mm).
   *  Values must be finite and the nonzero step must run toward end. A range
   *  may request at most 2000 coarse poses per joint.
   *  The final sample is end even when the last interval is shorter than the step. */
  readonly range?: readonly [number, number, number];
  /** Explicit pose enumeration that overrides joint/range. */
  readonly samples?: ReadonlyArray<NumericPoses>;
  /** Finite, nonnegative overlap volume cutoff in mm³ (default 0.01). */
  readonly collisionToleranceMm3?: number;
  /** Pairs to skip during interference detection. */
  readonly ignored?: ReadonlySet<string>;
  /** Integer bisection rounds from 0 to 64 where a pair changes state
   *  between samples (default 6, i.e. interval width / 64).
   *  0 reports unrefined stretches. */
  readonly refineRounds?: number;
}

export interface SweptCollisionContact {
  readonly partA: string;
  readonly partB: string;
  readonly volumeMm3?: number;
}

/** One measured pose with swept part pairs that intersect. For a joint walk,
 *  pairs fixed across the walk are left to the static interference check.
 *  Explicit pose lists retain their measured contacts. */
export interface SweptCollidingPose {
  readonly pose: NumericPoses;
  readonly contacts: ReadonlyArray<SweptCollisionContact>;
}

/** One overlap stretch of a pair along a swept joint, in the joint's unit
 *  (deg or mm). Ends between two samples are bisected at the walk's volume
 *  cutoff; resolution is the remaining bracket width at that threshold. */
export interface SweptOverlapStretch {
  readonly start: number;
  readonly end: number;
  readonly startResolution: number;
  readonly endResolution: number;
  /** The overlap already holds at the first position the walk sampled. */
  readonly startsAtFirstSample: boolean;
  /** The overlap still holds at the last position the walk sampled. */
  readonly endsAtLastSample: boolean;
  /** No position before `start` measured this pair clear: the positions
   *  there were unknown up to the walk's first sample or up to another
   *  overlap, so the overlap may start earlier than `start - startResolution`. */
  readonly startUnbounded?: true;
  /** No position after `end` measured this pair clear (for example a
   *  closed-loop walk stopped there, or unknown poses lead to another
   *  overlap), so the overlap may continue past `end + endResolution`.
   *  A stretch on the walk's first or last sample is reported by
   *  `startsAtFirstSample` / `endsAtLastSample`, not by these flags. */
  readonly endUnbounded?: true;
}

/** Every overlap of one part pair along one swept joint. */
export interface SweptOverlapPair {
  readonly partA: string;
  readonly partB: string;
  readonly stretches: ReadonlyArray<SweptOverlapStretch>;
  /** Largest overlap volume measured (samples and refinement steps). */
  readonly worstVolumeMm3: number;
  readonly worstPose: NumericPoses;
  /** Point on the exact shared region at the worst pose, world frame (mm), when available. */
  readonly witness?: readonly [number, number, number];
  readonly overlapBounds?: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] };
}

/** A position whose overlap could not be measured. Never read as clear. */
export interface SweptUnknownPose {
  readonly pose: NumericPoses;
  readonly reason: string;
  /** Pairs whose exact check failed; absent when nothing was measured. */
  readonly pairs?: ReadonlyArray<{ readonly partA: string; readonly partB: string }>;
}

/** Overlap report for one swept joint walk. */
export interface SweptWalkReport {
  readonly joint: string;
  readonly from: number;
  readonly to: number;
  readonly step: number;
  /** Volume cutoff used to classify a pair as overlapping (mm³). */
  readonly collisionToleranceMm3: number;
  readonly samples: number;
  readonly refineRounds: number;
  readonly refinementSamples: number;
  /** Part pairs not assigned to the fixed-pair check. This includes pairs
   *  with too few or incomplete measurements to establish matching poses,
   *  so it does not necessarily mean their relative pose changed. Absent
   *  when the walk carried no pose keys. */
  readonly movingPairs?: number;
  /** Structurally rigid pairs with unchanged relative pose at all coarse and
   *  refined positions and no exact-check failure, left to the static check. */
  readonly fixedPairs?: number;
  readonly overlaps: ReadonlyArray<SweptOverlapPair>;
  readonly unknown: ReadonlyArray<SweptUnknownPose>;
  readonly clearNote: string;
}

export interface SweptCollisionResult extends KinematicResultBase {
  /** Coarse overlap poses and the worst measured pose for each refinement-only pair. */
  readonly collidingPoses: ReadonlyArray<SweptCollidingPose>;
  /** Number of coarse or explicit samples processed. */
  readonly posesSampled: number;
  /** One overlap report per single-joint walk (absent for explicit samples). */
  readonly walks?: ReadonlyArray<SweptWalkReport>;
}

// ===== checkReachable =====

export interface ReachableTarget {
  readonly position?: Vec3;
  readonly orientation?: Vec3;
  readonly positionToleranceMm?: number;
  readonly orientationToleranceRad?: number;
}

export interface ReachableOpts {
  /** Tip link name. (v1 string only; widened in a follow-up.) */
  readonly tipLink: string;
  readonly target: ReachableTarget;
  readonly preferSolver?: 'analytical' | 'numeric' | 'auto';
  readonly maxIterations?: number;
  /** Optional warm-start pose for the numeric path. Units match
   *  `NumericPoses`: **degrees for revolute joints, millimetres for prismatic
   *  joints** — the same convention as `arm.solvedModel({poses})` and
   *  `arm.revolute({ limitsDeg })`. Authors porting code from URDF/MoveIt/ROS
   *  must convert radians → degrees before passing values here. The
   *  analytical solver ignores the seed and returns its own branch choice. */
  readonly seed?: NumericPoses;
}

export interface ReachableResult extends KinematicResultBase {
  /** Pose found (analytical or numeric) when ok=true. */
  readonly pose?: NumericPoses;
  /** Best-error pose seen when ok=false (numeric path). */
  readonly closestApproach?: NumericPoses;
}

// ===== checkLoadCapacity =====

/** Material name for a loaded part: any accepted engineering-material
 *  spelling (a grade such as `mild-steel` / `aluminum-6061` / `nylon`, or a
 *  bulk alias such as `steel` / `aluminum`), resolved through the single
 *  registry in `engineeringMaterials.ts`; 'custom' lets the agent supply
 *  yield + modulus inline for materials not in the registry. */
export type MaterialKind = AnyMaterialName | 'custom';

/** Per-loaded-part material declaration. `material: 'custom'` requires
 *  `yieldStressMPa` + `youngsModulusGPa` set; the catalog kinds default
 *  every field from MATERIAL_CATALOG. */
export interface MaterialDeclarationEntry {
  readonly material: MaterialKind;
  readonly yieldStressMPa?: number;
  readonly youngsModulusGPa?: number;
  readonly density?: number;
}

/** Map of partName → material declaration. */
export type MaterialDeclaration = Readonly<
  Record<string, MaterialDeclarationEntry>
>;

/** Per-loaded-part applied-load declaration. Force is in N (world frame
 *  applied at the part's free end), torque is in N·m. */
export interface LoadEntry {
  readonly force?: Vec3;
  readonly torque?: Vec3;
}

/** Map of partName → applied-load entry. */
export type LoadDeclaration = Readonly<Record<string, LoadEntry>>;

export interface LoadCapacityOpts {
  /** 'beam' (default) runs the closed-form Euler-Bernoulli path; 'stub'
   *  re-exports the v0.7.4 mate-side `maxLoad`-vs-`externalLoads` magnitude
   *  check. */
  readonly mode?: 'stub' | 'beam';
  readonly materials?: MaterialDeclaration;
  /** Safety-factor floor — beam check fails the part when computed
   *  yield/stress falls below this value. Defaults to 1.5. */
  readonly safetyFactorThreshold?: number;
}

/** Per-part beam-mode compute record. One row per part for which the
 *  closed-form path actually evaluated (parts that fell back via K7 are
 *  represented in `failures` / `diagnostics`, not here). */
export interface LoadCapacityElementResult {
  readonly partName: string;
  readonly stressPa: number;
  readonly yieldPa: number;
  readonly safetyFactor: number;
}

/** Failed-element record returned in `result.failures[]`. */
export interface LoadCapacityFailure {
  /** partName (beam mode) or mateName (stub mode). */
  readonly element: string;
  readonly elementKind: 'part' | 'mate';
  /** Pa (beam-mode stress-exceeds-yield); omitted for joint-load. */
  readonly stress?: number;
  /** Pa material yield; omitted for joint-load. */
  readonly yieldStress?: number;
  /** N or N·m applied; omitted when not meaningful. */
  readonly load?: number;
  /** N or N·m capacity (beam: yieldStress·I/c; joint: maxLoad). */
  readonly capacity?: number;
  readonly reason:
    | 'stress-exceeds-yield'
    | 'joint-load-exceeded'
    | 'beam-deflection-excessive';
}

export interface LoadCapacityResult extends KinematicResultBase {
  /** Worst-of safety factor across every successfully-computed part.
   *  Infinity when no part was loaded. */
  readonly safetyFactor: number;
  /** Every part the beam path actually evaluated. Failed parts are also
   *  surfaced in `failures[]` with structured fault codes. */
  readonly elements: ReadonlyArray<LoadCapacityElementResult>;
  /** Structured fault records — one per failed part / mate. */
  readonly failures: ReadonlyArray<LoadCapacityFailure>;
}

// ===== checkStaticHold =====

/** Gravity vector, m/s^2, world frame. Defaults to [0, 0, -9.81]. */
export type GravityVec3 = Vec3;

export interface StaticHoldOpts {
  /** Which joint(s) to evaluate. Omit to evaluate every declared joint that
   *  carries an `actuator` declaration. */
  readonly joint?: string;
  /** Explicit pose(s) to check. A single pose checks only that pose; an
   *  array checks each. Omit to sample a grid across every evaluated
   *  joint's own declared range (other joints held at their range midpoint,
   *  or 0 for unbounded joints). */
  readonly pose?: NumericPoses | ReadonlyArray<NumericPoses>;
  /** Gravity vector, m/s^2, world frame. Defaults to [0, 0, -9.81]. */
  readonly gravity?: GravityVec3;
  /** Safety-margin floor as a percent of actuator capacity — fires
   *  `assembly.joint.static-hold.margin-low` when the worst-pose margin
   *  falls below this (but capacity is not exceeded). Defaults to 20. */
  readonly minTorqueMarginPct?: number;
  /** Grid density per evaluated joint when `pose` is omitted. Defaults to 9. */
  readonly rangeSamples?: number;
}

/** Per-joint static-hold compute record. */
export interface StaticHoldJointResult {
  readonly jointName: string;
  readonly kind: 'revolute' | 'prismatic';
  /** N·m (revolute) or N (prismatic) — the declared actuator capacity. */
  readonly actuatorCapacity: number;
  /** N·m or N — the worst (largest) required holding torque/force seen
   *  across the sampled poses. */
  readonly worstRequired: number;
  /** Percent: (capacity - worstRequired) / capacity * 100. Negative when
   *  the actuator is exceeded. */
  readonly marginPct: number;
  /** The pose at which `worstRequired` occurred. */
  readonly worstPose: NumericPoses;
}

export interface StaticHoldResult extends KinematicResultBase {
  readonly joints: ReadonlyArray<StaticHoldJointResult>;
  readonly posesSampled: number;
}

// ===== sweepTolerance =====

/** One swept parameter: an explicit value list, or a {min,max,steps} range. */
export type SweepParamSpec =
  | { readonly values: ReadonlyArray<number | string> }
  | { readonly min: number; readonly max: number; readonly steps: number };

export type SweepParamsDeclaration = Readonly<Record<string, SweepParamSpec>>;

export interface SweepGateSpec {
  readonly interference?: boolean;
  readonly mountingHoles?: boolean;
  readonly jointAxis?: boolean;
  readonly reachable?: {
    readonly tipLink: string;
    readonly targetPosition: Vec3;
    readonly targetOrientation?: Vec3;
  };
}

/** Compact ledger entry copied off an evaluated requirement. Selections are
 *  counted rather than repeated per combo so a 64-point sweep stays readable;
 *  the full entries (with fingerprints) are still on each evaluation. */
export interface SweepRequirementEntry {
  readonly name: string;
  readonly source: RequirementSource;
  readonly status: RequirementStatus;
  readonly measured: RequirementMeasured;
  readonly limit: RequirementLimit;
  readonly margin: number | null;
  readonly message?: string;
  readonly featureId?: string;
  readonly selectionCount: number;
}

export interface SweepComboResult {
  readonly combo: Readonly<Record<string, number | string>>;
  readonly gates: Readonly<Record<string, 'pass' | 'fail'>>;
  /** Every ledger requirement measured at this combo. Empty when the script
   *  declares none (or the build failed before the ledger ran). */
  readonly requirements: ReadonlyArray<SweepRequirementEntry>;
  /** Overall verdict: every gate passed and every ledger entry passed. A
   *  `not-evaluated` entry is never green, matching the S2 ledger contract. */
  readonly verdict: 'pass' | 'fail';
  readonly diagnostics: ReadonlyArray<{
    readonly gate: string;
    readonly code: string;
    readonly severity: string;
    readonly message: string;
  }>;
}

/** One pass/fail transition found on the coarse grid and bisected down to the
 *  requested parameter tolerance. */
export interface SweepBoundary {
  readonly parameter: string;
  /** Direction of the transition as the parameter increases. */
  readonly direction: 'pass-to-fail' | 'fail-to-pass';
  /** Coarse-grid endpoints that bracketed the transition. */
  readonly from: number;
  readonly to: number;
  /** Final bracket: the last known pass value and fail value. */
  readonly passValue: number;
  readonly failValue: number;
  /** Reported boundary (midpoint of the final bracket), in the parameter. */
  readonly value: number;
  /** Which side of the reported boundary fails. */
  readonly failureSide: 'below' | 'above';
  /** Requirements / gates that were failing on the fail side and passing on
   *  the pass side — the binding constraints at this boundary. */
  readonly binding: ReadonlyArray<string>;
  readonly bindingRequirements: ReadonlyArray<string>;
  readonly bindingGates: ReadonlyArray<string>;
  /** Other swept parameters held fixed for this slice. */
  readonly at: Readonly<Record<string, number | string>>;
  readonly evaluations: number;
  readonly withinTolerance: boolean;
  readonly exhausted: boolean;
  readonly message: string;
}

export interface SweepCoverage {
  /** Coarse-grid points actually evaluated (capped at 64). */
  readonly points: number;
  /** Boundaries found and bisected. */
  readonly boundaries: number;
  /** Extra evaluations spent on boundary bisection. */
  readonly boundaryEvaluations: number;
  /** Honest statement, never a proof claim. */
  readonly statement: string;
  readonly proven: false;
}

export interface SweepToleranceResult {
  readonly ok: boolean;
  readonly combosEvaluated: number;
  readonly combosCapped: boolean;
  readonly results: ReadonlyArray<SweepComboResult>;
  /** First failing combo per gate name — the fast-scan payload an agent
   *  reads before the full envelope table. */
  readonly firstFailure: Readonly<Record<string, SweepComboResult | undefined>>;
  /** First failing combo per ledger requirement name. */
  readonly firstRequirementFailure: Readonly<Record<string, SweepComboResult | undefined>>;
  /** Pass/fail transitions bisected down to `boundaryTolerance`. */
  readonly boundaries: ReadonlyArray<SweepBoundary>;
  readonly boundaryEvaluations: number;
  readonly boundaryBudget: number;
  readonly boundaryTolerance: number;
  readonly coverage: SweepCoverage;
  /** Sweep-level diagnostics (combo cap, boundary budget exhaustion). */
  readonly diagnostics: ReadonlyArray<{
    readonly code: DiagnosticCode;
    readonly severity: 'info' | 'warn' | 'error';
    readonly message: string;
  }>;
  readonly source: 'local';
}

// ===== sweepTolerance — injected script-evaluation seam =====

/** Minimal view of a script evaluation's diagnostic, as the sweep consumes
 *  it: the first diagnostic's code/message surface on a failed combo. */
export interface SweepEvaluationDiagnostic {
  readonly code?: string;
  readonly message?: string;
}

/** Minimal view of one evaluated script build, as the sweep consumes it. */
export interface SweepEvaluationResult {
  readonly exitCode: number;
  readonly diagnostics: ReadonlyArray<SweepEvaluationDiagnostic>;
  /** The S2 requirements ledger for this build. Absent only when the
   *  evaluator predates the ledger or the build failed before evaluating it. */
  readonly requirements?: RequirementsLedger;
}

/** Minimal view of the live session a built script exposes — the numeric
 *  precheck reads `paramTable`, each combo's gates read `assemblies`. */
export interface SweepEvaluationModel {
  readonly session: {
    readonly paramTable: {
      has(name: string): boolean;
      get(name: string): { readonly type: string };
    };
    readonly assemblies: ReadonlyMap<string, unknown>;
  };
}

export interface SweepEvaluation {
  readonly evaluation: SweepEvaluationResult;
  readonly model?: SweepEvaluationModel | undefined;
}

/**
 * Script-evaluation implementation injected into `sweepTolerance`. Owned by
 * kinematic so the sweep never imports agent or composition code; the
 * composition layer binds the implementation when it builds the script API
 * (`createScriptApi` in `src/composition/scriptApi.ts`), and direct callers
 * pass it explicitly.
 */
export interface SweepEvaluator {
  evaluate(code: string): Promise<SweepEvaluation>;
}

// ===== facade type — the kc.kinematic object surface =====

import type { Assembly } from '../modeling/capture/assembly';
import type { MotionLoadOpts, MotionLoadResult } from './motionLoad';
import type { SuggestJointRangesOpts, SuggestJointRangesResult } from './suggestJointRanges';

export interface KinematicFacade {
  checkMountingHoleConsistency(arm: Assembly): Promise<MountingHoleResult>;
  checkSweptCollision(
    arm: Assembly,
    opts?: SweptCollisionOpts,
  ): Promise<SweptCollisionResult>;
  /** Suggest revolute/prismatic limits from exact clearance. Does not edit the model. */
  suggestJointRanges(
    arm: Assembly,
    opts?: SuggestJointRangesOpts,
  ): Promise<SuggestJointRangesResult>;
  checkReachable(arm: Assembly, opts: ReachableOpts): Promise<ReachableResult>;
  checkLoadCapacity(
    arm: Assembly,
    loads?: LoadDeclaration,
    opts?: LoadCapacityOpts,
  ): Promise<LoadCapacityResult>;
  checkStaticHold(arm: Assembly, opts?: StaticHoldOpts): Promise<StaticHoldResult>;
  /** Per-joint loads along the animation tracks, a joint-limit range, or
   *  explicit named poses. Also returns the worst wrench per part so a
   *  `feaStudy({ loadsFrom })` can use it. */
  motionLoad(arm: Assembly, opts?: MotionLoadOpts): Promise<MotionLoadResult>;
  /** Alias of `motionLoad`; the MCP tool is named motion-load. */
  checkMotionLoad(arm: Assembly, opts?: MotionLoadOpts): Promise<MotionLoadResult>;
}
