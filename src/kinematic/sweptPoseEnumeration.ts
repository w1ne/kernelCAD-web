// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kinematic/sweptPoseEnumeration.ts
//
// Pure pose enumeration for the swept-collision loop. Three branches:
//
//   1. opts.samples present       → forward the explicit list verbatim.
//   2. opts.joint + opts.range    → walk a single joint across [lo, hi].
//   3. neither                    → walk every declared joint at the default
//                                    step (1° revolute / 1 mm prismatic) over
//                                    each joint's declared limits. A mate that
//                                    coupleMates drives is not walked alone.
//
// Reports a `sparseJoints` list — joint names for which the (range, step)
// product fell below the D3 safe floor (< 36 samples for revolute, < 25
// for prismatic). The checkSweptCollision wrapper emits one
// kinematic.collision.swept.sample-density-warning per entry.

import type { Assembly } from '../modeling/capture/assembly';
import { invalidArgs } from '../shared/intent/invalidArgs';
import type { NumericPoses, SweptCollisionOpts } from './types';

/** D3: safe-floor sample counts per joint kind. Below this the swept loop
 *  may miss mid-range collisions; checkSweptCollision emits K2 warn. */
export const REVOLUTE_SAFE_FLOOR = 36;
export const PRISMATIC_SAFE_FLOOR = 25;

/** Default step sizes when the caller does not supply a range. */
const DEFAULT_REVOLUTE_STEP_DEG = 1;
const DEFAULT_PRISMATIC_STEP_MM = 1;

/** Limit allocation and exact collision work for one requested range. */
const MAX_RANGE_POSES = 2000;

/** Default limit fallback when a joint declares no limitsDeg/limitsMm. */
const DEFAULT_REVOLUTE_LIMITS: readonly [number, number] = [-180, 180];
const DEFAULT_PRISMATIC_LIMITS: readonly [number, number] = [0, 100];

export interface EnumeratedPoses {
  readonly poses: ReadonlyArray<NumericPoses>;
  readonly sparseJoints: ReadonlyArray<string>;
  /** The same poses grouped by walk: one group per swept joint (each walk
   *  starts again from the as-built pose), or a single group for explicit
   *  samples. Closed-loop continuation runs within a group. */
  readonly walks: ReadonlyArray<ReadonlyArray<NumericPoses>>;
  /** Articulated mates the default walk skipped because they declare no
   *  limits (#1986). Empty when the caller names a joint or passes samples. */
  readonly unwalked: ReadonlyArray<string>;
}

/** A sweepable joint: a joint-graph revolute/prismatic, or an articulated
 *  scalar mate (revolute / prismatic / cylindrical / pin_slot). */
interface Sweepable {
  readonly name: string;
  readonly kind: 'revolute' | 'prismatic';
  readonly limits?: readonly [number, number];
}

function sweepables(arm: Assembly): Sweepable[] {
  const out: Sweepable[] = [];
  for (const j of arm.__joints()) {
    if (j.kind === 'revolute') out.push({ name: j.name, kind: 'revolute', limits: j.limitsDeg });
    else if (j.kind === 'prismatic') out.push({ name: j.name, kind: 'prismatic', limits: j.limitsMm });
  }
  for (const m of arm.__mates?.() ?? []) {
    if (m.type === 'prismatic') out.push({ name: m.name, kind: 'prismatic', limits: m.limitsMm });
    else if (m.type === 'revolute' || m.type === 'cylindrical' || m.type === 'pin_slot') {
      out.push({ name: m.name, kind: 'revolute', limits: m.limitsDeg });
    }
  }
  return out;
}

/**
 * Enumerate the joint poses that the swept-collision loop will sample.
 * Pure: never lowers geometry, never runs FK — just expands the option
 * shape into a flat list of `NumericPoses` records.
 */
export function enumeratePoses(
  arm: Assembly,
  opts: SweptCollisionOpts | undefined,
): EnumeratedPoses {
  // Branch 1: explicit samples win.
  if (opts?.samples && opts.samples.length > 0) {
    const poses = opts.samples.map((p) => ({ ...p }));
    return { poses, sparseJoints: [], walks: [poses], unwalked: [] };
  }

  const range = opts?.range;
  validateRange(range);
  const all = sweepables(arm);
  const jointNames = new Set(arm.__joints().map((j) => j.name));
  // A coupleMates driven mate follows its source, so walking it alone holds
  // the source still: a pose the mechanism cannot reach. The source walk
  // moves it.
  const driven = new Set((arm.__mateCouplings?.() ?? []).map((c) => c.driven));
  // Branch 2/3: pick which joints we walk. The default walk covers every
  // joint-graph joint and every independent articulated mate that declares
  // limits.
  const independent = all.filter((j) => !driven.has(j.name));
  const targets = opts?.joint !== undefined
    ? [opts.joint]
    : independent
        .filter((j) => jointNames.has(j.name) || j.limits !== undefined)
        .map((j) => j.name);
  const unwalked = opts?.joint !== undefined
    ? []
    : independent.filter((j) => !targets.includes(j.name)).map((j) => j.name);

  const walks: NumericPoses[][] = [];
  const sparseJoints: string[] = [];
  for (const jointName of targets) {
    const joint = all.find((j) => j.name === jointName);
    if (joint === undefined) {
      invalidArgs({
        api: 'kinematic.checkSweptCollision(arm, opts)',
        path: 'opts.joint',
        got: jointName,
        requires: 'the name of a revolute or prismatic joint, or a revolute, prismatic, cylindrical, or pin-slot mate on this assembly',
        example: 'await kinematic.checkSweptCollision(arm)',
      });
    }
    const [start, end, step] = range ?? defaultRange(joint);
    if (isSparse(joint.kind, [start, end, step])) sparseJoints.push(jointName);
    walks.push(sampleJointRange(jointName, start, end, step));
  }

  return { poses: walks.flat(), sparseJoints, walks, unwalked };
}

function validateRange(range: unknown): void {
  if (range === undefined) return;
  if (Array.isArray(range) && range.length === 3) {
    const [start, end, step] = range;
    if (
      [start, end, step].every(Number.isFinite) &&
      step !== 0 &&
      (start === end || (end > start) === (step > 0))
    ) return;
  }
  invalidArgs({
    api: 'kinematic.checkSweptCollision(arm, opts)',
    path: 'opts.range',
    got: range,
    requires: 'three finite numbers [start, end, step] with a nonzero step toward end',
    unit: 'deg or mm',
    example: 'await kinematic.checkSweptCollision(arm, { range: [0, 25, 5] })',
  });
}

function sampleJointRange(jointName: string, start: number, end: number, step: number): NumericPoses[] {
  const intervals = (end - start) / step;
  const count = Math.floor(intervals) + 1;
  const endpointOnGrid = end === start || (count > 1 && intervals - (count - 1) <= Number.EPSILON * intervals);
  if (!Number.isFinite(intervals) || count + (endpointOnGrid ? 0 : 1) > MAX_RANGE_POSES) {
    invalidArgs({
      api: 'kinematic.checkSweptCollision(arm, opts)',
      path: 'opts.range',
      got: [start, end, step],
      requires: `a representable range of at most ${MAX_RANGE_POSES} coarse poses per joint; increase the step or narrow the range`,
      example: 'await kinematic.checkSweptCollision(arm, { range: [0, 25, 5] })',
    });
  }
  const walk = Array.from({ length: count }, (_, i) => ({ [jointName]: start + i * step }));
  if (end !== start) {
    const last = walk.length - 1;
    const endpoint = { [jointName]: end };
    // Use the exact end pose even when rounding put a grid sample
    // just short of it. Otherwise measure the shorter final interval.
    if (endpointOnGrid) walk[last] = endpoint;
    else walk.push(endpoint);
  }
  return walk;
}

/**
 * Sparse-density predicate. Per D3 the safe floor for the swept walk is
 * 36 samples for a revolute joint and 25 for a prismatic. Sample count is
 * `(end - start) / step` — endpoint inclusivity adds one but the floor check
 * compares against the bare ratio per spec.
 */
export function isSparse(
  kind: 'revolute' | 'prismatic',
  range: readonly [number, number, number],
): boolean {
  const [start, end, step] = range;
  const samples = (end - start) / step;
  const floor = kind === 'revolute' ? REVOLUTE_SAFE_FLOOR : PRISMATIC_SAFE_FLOOR;
  return samples < floor;
}

function defaultRange(joint: Sweepable): [number, number, number] {
  if (joint.kind === 'revolute') {
    const [lo, hi] = joint.limits ?? DEFAULT_REVOLUTE_LIMITS;
    return [lo, hi, DEFAULT_REVOLUTE_STEP_DEG];
  }
  const [lo, hi] = joint.limits ?? DEFAULT_PRISMATIC_LIMITS;
  return [lo, hi, DEFAULT_PRISMATIC_STEP_MM];
}
