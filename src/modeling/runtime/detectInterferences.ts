// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/modeling/runtime/detectInterferences.ts
//
// Pure pairwise BREP interference detection over an already-resolved
// SceneBackend. The Scene-aware script-running wrapper that produces a
// SceneBackend from script source lives in `agent/script-runtime/
// checkInterference.ts`; it imports from this file. This split keeps the
// pure detection routine in the modeling/ layer (kernel + capture deps
// only) while the script wrapper lives one tier up where authoring/Scene
// is reachable.
//
// Pattern: for each part pair:
//   - bounding-box overlap pre-filter (cheap),
//   - clone each part's local-frame OCCT shape, apply its FK worldTransform,
//   - boolean intersect + volume measurement.
//
// Industry-standard clash detection — same primitive Fusion / Onshape /
// SolidWorks / CATIA expose under "Interference Detection". Output is a
// list of (part_a, part_b, volume_mm3) tuples; agents read it directly
// instead of inferring overlap visually from a render.

import type { SceneBackend } from '../../kernel/backends/sceneBackend';
import { OcctBackend, analysisBodyOf } from '../../kernel/backends/occt/occtBackend';
import type { Vec3 } from '../../shared/intent/types';
import type { CompilerDiagnostic } from '../../shared/diagnostics/diagnostic';
import { overlapThicknessMm } from './jointContactCap';
import { Transform } from '../../shared/runtime/se3';
import { relativePoseKey } from './sweepCollisionProxy';
import { hullsProveSeparated } from './convexHullBroadphase';
import { extractPosedWorldMesh, measureMeshPairOverlap, meshPairWorkWithinBudget } from './meshPairCheck';

/** A single (part_a, part_b) pair whose intersection has non-trivial volume. */
export interface InterferencePair {
  readonly a: string;
  readonly b: string;
  /** Intersection volume in mm³. Always > epsilon. */
  readonly volumeMm3: number;
  /** Mean thickness (mm) of the shared region, 2·V/A of the common solid.
   *  Tells face contact from a real overlap (`isActionableOverlap`). */
  readonly thicknessMm?: number;
  /** World-frame bounds of the shared region, when OCCT can compute them.
   *  Lets a diagnostic name WHERE the parts overlap instead of only how
   *  much. */
  readonly overlapBounds?: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] };
  /** A point on the exact common B-rep, when OCCT can provide one. */
  readonly witness?: Vec3;
}

/**
 * Incremental re-check input: pair results from a previous detection pass
 * plus the names of the parts that changed since then. Candidate pairs that
 * do not touch a changed part are reused verbatim (including "no overlap"
 * entries, stored as `null`); only pairs touching a changed part are
 * re-probed. This is the pose-sweep fast path: a one-joint nudge re-measures
 * the pairs involving that joint's subtree, not the whole assembly.
 */
export interface IncrementalInterferenceOptions {
  /** Every `pairKey()`-encoded pair from the previous pass. `null` means the
   *  pair was probed and did not overlap. */
  readonly previousResults: ReadonlyMap<string, InterferencePair | null>;
  /** Part names whose pose or geometry changed. Omit to re-probe everything. */
  readonly changedParts?: ReadonlySet<string>;
}

export interface CheckInterferenceResult {
  readonly pairs: InterferencePair[];
  readonly partCount: number;
  readonly comparisonCount: number;
  readonly diagnostics: CompilerDiagnostic[];
  /** Mesh-involving pairs that could not be measured because no triangle mesh
   *  could be extracted (empty/unreadable display mesh), or because the
   *  imported assembly is larger than the mesh-probe triangle budget. */
  readonly uncheckedPairs: Array<{
    readonly a: string;
    readonly b: string;
    readonly reason: 'display-mesh' | 'mesh-budget';
  }>;
  readonly partial: boolean;
  /** Exact BOOLEAN probes actually run this pass. Absent on legacy calls. */
  readonly probedPairCount?: number;
  /** Candidate pairs answered from `incremental.previousResults`. */
  readonly reusedPairCount?: number;
  /** Candidates whose exact boolean failed. Absent when every probe finished.
   *  A failed probe is not clearance. */
  readonly unconfirmedPairs?: readonly ExplicitProbeFailure[];
}

/** One explicit candidate the exact boolean could not confirm. */
export interface ExplicitProbeFailure {
  readonly a: string;
  readonly b: string;
  readonly message: string;
}

/** The subset of a transformed part the candidate pass reads: its name (for
 *  the symmetric ignore lookup) and its world-space AABB. */
export interface InterferenceCandidatePart {
  readonly name: string;
  readonly bbox: { min: [number, number, number]; max: [number, number, number] };
}

/**
 * AABB-pruned candidate generation — the cheap pre-filter that keeps the
 * exact boolean-volume probe off every pair whose bounding boxes cannot
 * overlap. This is the same candidate set `detectInterferences` probes; it
 * is exported so the mechanism-truth sweep and tests can exercise the
 * pruning without paying for a BREP boolean.
 *
 * Semantics preserved from the inline loop this replaces:
 *   - ignored pairs are skipped BEFORE the bbox test (an ignored pair never
 *     contributes to `comparisonCount`),
 *   - `bboxesOverlap` is inclusive on the boundary, so face-touching parts
 *     (zero shared volume but coincident planes) stay candidates — the
 *     exact volume > epsilon test still decides whether they clash.
 *
 * Returns `[i, j]` index pairs into `parts` with `i < j`, in the same order
 * the detector probes them (lexicographic over the upper triangle).
 */
export function collectInterferenceCandidates(
  parts: readonly InterferenceCandidatePart[],
  ignored: ReadonlySet<string> = new Set<string>(),
): Array<readonly [number, number]> {
  const candidates: Array<readonly [number, number]> = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      if (ignored.has(pairKey(parts[i].name, parts[j].name))) continue;
      if (!bboxesOverlap(parts[i].bbox, parts[j].bbox)) continue;
      candidates.push([i, j]);
    }
  }
  return candidates;
}

/**
 * Intersection volumes already measured, keyed by the two source part BREPs
 * (object identity) and their world transforms. The exact boolean-volume
 * probe dominates review time on dense parts (gears, threads), and one
 * review asks the same question several times — default pose, mechanical
 * validator, pose envelope, mechanism sweep all re-pose the SAME lowered
 * part BREPs. Weakly keyed, so it lives exactly as long as the shapes.
 */
interface OverlapMetrics {
  volumeMm3: number;
  thicknessMm?: number;
  bounds?: { min: [number, number, number]; max: [number, number, number] };
  witness?: Vec3;
}

const intersectionVolumeMemo = new WeakMap<object, WeakMap<object, Map<string, OverlapMetrics>>>();

/** Conservative overlap-volume upper bounds from `boundsProveBelowThreshold`,
 *  keyed like the exact-volume memo. A stored upper bound is safe to reuse
 *  at the same relative pose whenever it is still ≤ the caller's epsilon. */
const boundsUpperMemo = new WeakMap<object, WeakMap<object, Map<string, number>>>();

function measureOverlap(a: OcctBackend, b: OcctBackend): OverlapMetrics {
  if (typeof a.intersectionMetrics !== 'function') return { volumeMm3: a.intersectionVolume(b) };
  const m = a.intersectionMetrics(b);
  return {
    volumeMm3: m.volumeMm3,
    thicknessMm: overlapThicknessMm(m.volumeMm3, m.areaMm2),
    ...(m.bounds !== undefined ? { bounds: m.bounds } : {}),
    ...(m.witness !== undefined ? { witness: m.witness } : {}),
  };
}

/**
 * Overlap of two posed parts. When both are placements of the same
 * underlying shape (pattern instances), one is deep-copied so the boolean
 * never gets two operands that share geometry.
 */
function measureOverlapOfPosed(a: PosedPart, b: PosedPart): OverlapMetrics {
  if (!a.shape.sharesGeometryWith(b.shape)) return measureOverlap(a.shape, b.shape);
  const copy = (b.source as OcctBackend).clone().applyTransform(b.worldTransform);
  try {
    return measureOverlap(a.shape, copy);
  } finally {
    copy.dispose();
  }
}

function memoGet(a: object, b: object, key: string): OverlapMetrics | undefined {
  return intersectionVolumeMemo.get(a)?.get(b)?.get(key);
}

function memoSet(a: object, b: object, key: string, vol: OverlapMetrics): void {
  let inner = intersectionVolumeMemo.get(a);
  if (inner === undefined) {
    inner = new WeakMap();
    intersectionVolumeMemo.set(a, inner);
  }
  let byPose = inner.get(b);
  if (byPose === undefined) {
    byPose = new Map();
    inner.set(b, byPose);
  }
  byPose.set(key, vol);
}

function boundsUpperGet(a: object, b: object, key: string): number | undefined {
  return boundsUpperMemo.get(a)?.get(b)?.get(key);
}

function boundsUpperSet(a: object, b: object, key: string, upper: number): void {
  let inner = boundsUpperMemo.get(a);
  if (inner === undefined) {
    inner = new WeakMap();
    boundsUpperMemo.set(a, inner);
  }
  let byPose = inner.get(b);
  if (byPose === undefined) {
    byPose = new Map();
    inner.set(b, byPose);
  }
  byPose.set(key, upper);
}

/** Already-measured overlap at this relative pose, compared to `epsilonMm3`.
 *  `undefined` means the exact boolean has not run for this pair and pose. */
function overlapFromMemo(
  a: PosedPart,
  b: PosedPart,
  epsilonMm3: number,
): InterferencePair | null | undefined {
  const vol = memoGet(a.source, b.source, relativePoseKey(a.worldTransform, b.worldTransform));
  if (vol === undefined || !Number.isFinite(vol.volumeMm3)) return undefined;
  if (!(vol.volumeMm3 > epsilonMm3)) return null;
  return {
    a: a.name, b: b.name, volumeMm3: vol.volumeMm3,
    ...(vol.thicknessMm !== undefined && Number.isFinite(vol.thicknessMm) ? { thicknessMm: vol.thicknessMm } : {}),
    ...(vol.bounds !== undefined ? { overlapBounds: vol.bounds } : {}),
    ...(vol.witness !== undefined ? { witness: vol.witness } : {}),
  };
}

/** Pairs where at least one part is not an OCCT BRep. Each is measured by the
 *  triangle-BVH mesh engine (display meshes, or a BRep posed as triangles);
 *  a pair whose mesh cannot be extracted is reported unchecked instead of
 *  silently skipped. */
interface MeshPairSweep {
  readonly pairs: InterferencePair[];
  readonly unchecked: CheckInterferenceResult['uncheckedPairs'];
}

/** Total imported-mesh triangles this sweep will probe exactly. A triangle
 *  BVH + voxel integral per pair costs O(triangles), so the cost is bounded UP
 *  FRONT and the whole sweep is declined (every pair reported unchecked with
 *  reason 'mesh-budget', `partial: true`) rather than measured for an arbitrary
 *  prefix. See meshPairCheck.ts MESH_PAIR_TRIANGLE_BUDGET. */
function checkMeshInvolvingPairs(
  scene: SceneBackend,
  epsilonMm3: number,
  ignored: ReadonlySet<string>,
): MeshPairSweep {
  const pairs: InterferencePair[] = [];
  const unchecked: CheckInterferenceResult['uncheckedPairs'] = [];
  const budgetExceeded = !meshPairWorkWithinBudget(scene.parts.map((part) => part.shape));
  for (let i = 0; i < scene.parts.length; i++) {
    for (let j = i + 1; j < scene.parts.length; j++) {
      const a = scene.parts[i]!;
      const b = scene.parts[j]!;
      if (a.shape instanceof OcctBackend && b.shape instanceof OcctBackend) continue;
      if (ignored.has(pairKey(a.name, b.name))) continue;
      if (budgetExceeded) {
        unchecked.push({ a: a.name, b: b.name, reason: 'mesh-budget' });
        continue;
      }
      const meshA = extractPosedWorldMesh(a.shape, a.worldTransform);
      const meshB = extractPosedWorldMesh(b.shape, b.worldTransform);
      if (meshA === undefined || meshB === undefined) {
        unchecked.push({ a: a.name, b: b.name, reason: 'display-mesh' });
        continue;
      }
      const overlap = measureMeshPairOverlap(meshA, meshB, epsilonMm3);
      if (!overlap.intersecting) continue;
      pairs.push({
        a: a.name,
        b: b.name,
        volumeMm3: overlap.volumeMm3,
        thicknessMm: overlap.thicknessMm,
        ...(overlap.overlapBounds !== undefined ? { overlapBounds: overlap.overlapBounds } : {}),
      });
    }
  }
  return { pairs, unchecked };
}

/** Pure detection over an already-resolved SceneBackend. Exposed for tests
 *  and for callers that have a Scene in hand without re-running a script.
 *
 *  `explicitPairs` indexes the BRep parts in scene order. When it is passed,
 *  those pairs are the exact probes: source AABBs and the volume upper bound
 *  do not get another vote. The default call still uses the AABB pre-filter.
 *  An out-of-range index is an unconfirmed probe, not a clear pair. */
export function detectInterferences(
  scene: SceneBackend,
  epsilonMm3: number,
  ignored: ReadonlySet<string>,
  diagnostics: CompilerDiagnostic[] = [],
  incremental?: IncrementalInterferenceOptions,
  explicitPairs?: readonly (readonly [number, number])[],
): CheckInterferenceResult {
  // Place each part at its worldTransform once, up front, through a
  // location (`OcctBackend.located`): the posed shape shares the part's
  // geometry, so posing costs no copy. A deep copy per part per sampled pose
  // (applyTransform) cost ~8 MB and ~0.15 s for each 7k-face STL part of the
  // SO-100 arm and, with GC-deferred frees, fragmented the WASM heap until
  // OCCT aborted on pose 8 of 14. The originals are never touched.
  const meshSweep = checkMeshInvolvingPairs(scene, epsilonMm3, ignored);
  const uncheckedPairs = meshSweep.unchecked;
  // Each part is measured through its analysis body: a catalog fastener with
  // a modeled thread is checked as its nominal envelope (analysisBodyOf).
  const transformed: PosedPart[] = scene.parts.filter((p) => p.shape instanceof OcctBackend).map((p) => {
    const body = analysisBodyOf(p.shape) as OcctBackend;
    const posed = body.located(p.worldTransform);
    return {
      name: p.name,
      shape: posed,
      bbox: posed.boundingBox(),
      source: body as object,
      worldTransform: p.worldTransform,
      frameBounds: new Map<number, Bounds>(),
    };
  });

  // Free the posed handles when the probe is done rather than leaving them
  // to the GC (they reference the parts' shapes and, after a boolean, any
  // data OCCT attached to them).
  try {
    return probeCandidates(
      transformed, epsilonMm3, ignored, diagnostics, uncheckedPairs, meshSweep.pairs, incremental, explicitPairs,
    );
  } finally {
    for (const part of transformed) part.shape.dispose();
  }
}

interface PosedPart {
  name: string;
  shape: OcctBackend;
  worldTransform: SceneBackend['parts'][number]['worldTransform'];
  bbox: { min: [number, number, number]; max: [number, number, number] };
  source: object;
  frameBounds: Map<number, Bounds>;
}

function canReuseIncrementalPair(
  incremental: IncrementalInterferenceOptions | undefined,
  key: string,
  aName: string,
  bName: string,
): boolean {
  if (incremental === undefined || !incremental.previousResults.has(key)) return false;
  const changed = incremental.changedParts;
  return changed === undefined || (!changed.has(aName) && !changed.has(bName));
}

/** Conservative rigid-frame bounds prove some candidates cannot exceed the
 *  threshold. Returns false on any bound failure (the exact probe runs). */
function boundsProveBelowThreshold(a: PosedPart, b: PosedPart, epsilonMm3: number): boolean {
  const poseKey = relativePoseKey(a.worldTransform, b.worldTransform);
  const cached = boundsUpperGet(a.source, b.source, poseKey);
  if (cached !== undefined && cached <= epsilonMm3) return true;
  for (let frame = 0; frame < BOUND_FRAMES.length; frame++) {
    try {
      const upper = overlapVolumeUpperBound(boundsInFrame(a, frame), boundsInFrame(b, frame));
      if (Number.isFinite(upper) && upper <= epsilonMm3) {
        boundsUpperSet(a.source, b.source, poseKey, upper);
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function boundsInFrame(part: PosedPart, frame: number): Bounds {
  const cached = part.frameBounds.get(frame);
  if (cached) return cached;
  const basis = BOUND_FRAMES[frame];
  let bounds: Bounds;
  if (basis === null) {
    bounds = paddedBounds(part.shape);
  } else {
    const rotated = part.shape.located(Transform.rotationAxisAngleDeg(basis.axis, basis.degrees));
    try {
      bounds = paddedBounds(rotated);
    } finally {
      rotated.dispose();
    }
  }
  part.frameBounds.set(frame, bounds);
  return bounds;
}

function acceptedExplicitPairs(
  transformed: readonly PosedPart[],
  ignored: ReadonlySet<string>,
  explicitPairs: readonly (readonly [number, number])[],
  unconfirmed: ExplicitProbeFailure[],
): Array<readonly [number, number]> {
  const accepted: Array<readonly [number, number]> = [];
  for (const [i, j] of explicitPairs) {
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j <= i || j >= transformed.length) {
      unconfirmed.push({
        a: `#${i}`,
        b: `#${j}`,
        message: `interference candidate (${i}, ${j}) is not a BRep part pair`,
      });
      continue;
    }
    const a = transformed[i]!;
    const b = transformed[j]!;
    if (ignored.has(pairKey(a.name, b.name))) continue;
    accepted.push([i, j]);
  }
  return accepted;
}

function partsMarkedChanged(
  incremental: IncrementalInterferenceOptions | undefined,
  aName: string,
  bName: string,
): boolean {
  const changed = incremental?.changedParts;
  return changed !== undefined && (changed.has(aName) || changed.has(bName));
}

type CandidateMeasure =
  | { kind: 'reused'; pair: InterferencePair | null }
  | { kind: 'below-bounds' }
  | { kind: 'unconfirmed' }
  | { kind: 'hit'; pair: InterferencePair | null };

/** Pose-memo / bounds / exact boolean for one pair. `changedParts` skips the
 *  process-wide memo so incremental re-checks actually probe again. */
function measureCandidatePair(
  a: PosedPart,
  b: PosedPart,
  epsilonMm3: number,
  diagnostics: CompilerDiagnostic[],
  skipPoseMemo: boolean,
  allowBoundsFilter: boolean,
): CandidateMeasure {
  if (!skipPoseMemo) {
    const memoized = overlapFromMemo(a, b, epsilonMm3);
    if (memoized !== undefined) return { kind: 'reused', pair: memoized };
  }
  if (allowBoundsFilter && !skipPoseMemo && boundsProveBelowThreshold(a, b, epsilonMm3)) {
    return { kind: 'below-bounds' };
  }
  if (allowBoundsFilter && !skipPoseMemo && hullsProveSeparated(a.source, a.worldTransform, b.source, b.worldTransform)) {
    return { kind: 'below-bounds' };
  }
  const confirmed = confirmOverlap(a, b, epsilonMm3, diagnostics);
  if (confirmed === 'unconfirmed') return { kind: 'unconfirmed' };
  return { kind: 'hit', pair: confirmed };
}

function probeCandidates(
  transformed: PosedPart[],
  epsilonMm3: number,
  ignored: ReadonlySet<string>,
  diagnostics: CompilerDiagnostic[],
  uncheckedPairs: CheckInterferenceResult['uncheckedPairs'],
  meshPairs: readonly InterferencePair[],
  incremental?: IncrementalInterferenceOptions,
  explicitPairs?: readonly (readonly [number, number])[],
): CheckInterferenceResult {
  const pairs: InterferencePair[] = [...meshPairs];
  const unconfirmed: ExplicitProbeFailure[] = [];
  const candidates = explicitPairs === undefined
    ? collectInterferenceCandidates(transformed, ignored)
    : acceptedExplicitPairs(transformed, ignored, explicitPairs, unconfirmed);
  let probedPairCount = 0;
  let reusedPairCount = 0;
  for (const [i, j] of candidates) {
    const a = transformed[i]!;
    const b = transformed[j]!;
    const key = pairKey(a.name, b.name);
    if (canReuseIncrementalPair(incremental, key, a.name, b.name)) {
      const previous = incremental!.previousResults.get(key);
      if (previous !== undefined && previous !== null) pairs.push(previous);
      reusedPairCount += 1;
      continue;
    }
    const measured = measureCandidatePair(
      a,
      b,
      epsilonMm3,
      diagnostics,
      partsMarkedChanged(incremental, a.name, b.name),
      explicitPairs === undefined,
    );
    if (measured.kind === 'reused') {
      if (measured.pair !== null) pairs.push(measured.pair);
      reusedPairCount += 1;
      continue;
    }
    probedPairCount += 1;
    if (measured.kind === 'below-bounds') continue;
    if (measured.kind === 'unconfirmed') {
      unconfirmed.push({
        a: a.name,
        b: b.name,
        message: `interference probe failed on pair (${a.name}, ${b.name})`,
      });
      continue;
    }
    if (measured.pair !== null) pairs.push(measured.pair);
  }
  return {
    pairs,
    partCount: transformed.length,
    comparisonCount: candidates.length + meshPairs.length,
    diagnostics,
    uncheckedPairs,
    partial: uncheckedPairs.length > 0,
    probedPairCount,
    reusedPairCount,
    ...(unconfirmed.length > 0 ? { unconfirmedPairs: unconfirmed } : {}),
  };
}

/** Exact overlap, or null when the volume is at or below `epsilonMm3`.
 *  `'unconfirmed'` means the boolean failed and clearance was not shown. */
function confirmOverlap(
  a: PosedPart,
  b: PosedPart,
  epsilonMm3: number,
  diagnostics: CompilerDiagnostic[],
): InterferencePair | null | 'unconfirmed' {
  // Key on the RELATIVE pose of b in a's frame: the overlap of two rigid
  // bodies depends only on where one sits relative to the other. Parts
  // fastened into one rigid cluster keep their relative pose at every
  // sampled pose, so the sweep measures each such pair once instead of
  // once per pose; a pair whose relative pose changed still misses the
  // memo and is measured again.
  const memoKey = relativePoseKey(a.worldTransform, b.worldTransform);
  let vol: OverlapMetrics | undefined = memoGet(a.source, b.source, memoKey);
  try {
    if (vol === undefined) {
      vol = measureOverlapOfPosed(a, b);
      memoSet(a.source, b.source, memoKey, vol);
    }
  } catch (e) {
    recordProbeFailure(a, b, diagnostics, e);
    return 'unconfirmed';
  }
  if (vol === undefined || !Number.isFinite(vol.volumeMm3)) {
    recordProbeFailure(a, b, diagnostics, new Error('overlap volume was not finite'));
    return 'unconfirmed';
  }
  if (!(vol.volumeMm3 > epsilonMm3)) return null;
  return {
    a: a.name, b: b.name, volumeMm3: vol.volumeMm3,
    ...(vol.thicknessMm !== undefined && Number.isFinite(vol.thicknessMm) ? { thicknessMm: vol.thicknessMm } : {}),
    ...(vol.bounds !== undefined ? { overlapBounds: vol.bounds } : {}),
    ...(vol.witness !== undefined ? { witness: vol.witness } : {}),
  };
}

function recordProbeFailure(
  a: PosedPart,
  b: PosedPart,
  diagnostics: CompilerDiagnostic[],
  error: unknown,
): void {
  const detail = error instanceof Error ? error.message : String(error);
  diagnostics.push({
    target: 'export-occt', code: 'feature.kernel-failed', severity: 'warn',
    message: `interference probe failed on pair (${a.name}, ${b.name}): ${detail}; overlap not measured.`,
    hint: 'Check both parts for degenerate geometry with evaluate_script, or add the pair to the ignore list if its clearance is established another way.',
  });
}

/** `${a}\t${b}` with the names sorted, so the ignore-set lookup is symmetric. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\t${b}` : `${b}\t${a}`;
}

function bboxesOverlap(
  a: { min: [number, number, number]; max: [number, number, number] },
  b: { min: [number, number, number]; max: [number, number, number] },
): boolean {
  return (
    a.min[0] <= b.max[0] &&
    a.max[0] >= b.min[0] &&
    a.min[1] <= b.max[1] &&
    a.max[1] >= b.min[1] &&
    a.min[2] <= b.max[2] &&
    a.max[2] >= b.min[2]
  );
}

interface Bounds {
  min: Vec3;
  max: Vec3;
}
const BOUND_FRAMES: readonly ({ axis: Vec3; degrees: number } | null)[] = [
  null,
  ...[-45, 45].flatMap((degrees) =>
    (
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as Vec3[]
    ).map((axis) => ({ axis, degrees })),
  ),
];

function paddedBounds(shape: OcctBackend): Bounds {
  // Preserve Bnd_Box tolerance padding; boundingBox() removes that gap,
  // and boundingBox({ exact: true }) uses non-conservative tessellation.
  const [min, max] = shape.getReplicadShape().boundingBox.bounds;
  return { min: [...min] as Vec3, max: [...max] as Vec3 };
}

function overlapVolumeUpperBound(a: Bounds, b: Bounds): number {
  return [0, 1, 2].reduce(
    (volume, axis) =>
      volume *
      Math.max(
        0,
        Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]),
      ),
    1,
  );
}
