// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kinematic/sweptOverlapRefine.ts
//
// Overlap report for one swept-joint walk (#1680). The walk samples the
// joint at a fixed step; between two samples it knows nothing. Where a pair
// changes between overlap and no overlap from one sample to the next, this
// module bisects that step (a bounded number of rounds) and reports where
// each overlap stretch starts and ends, with the bracket width left over.
// It also keeps the largest measured overlap per pair and every position
// that could not be measured, so an unmeasured position never reads clear.
//
// Pure orchestration: the caller supplies `measure`, which solves and
// measures one joint value. `S` is the caller's walk state at a sample (a
// loop-continuation fork), handed on so a bisection step continues from the
// lower end of its bracket.

import type {
  SweptOverlapPair,
  SweptOverlapStretch,
  SweptUnknownPose,
  SweptWalkReport,
} from './types';
import type { Vec3 } from '../shared/intent/types';

/** One measured pair overlap at one position. */
export interface PairHit {
  readonly a: string;
  readonly b: string;
  readonly volumeMm3: number;
  readonly overlapBounds?: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] };
  readonly witness?: Vec3;
}

/** Pair results at one position. `unknownReason` set means nothing at this
 *  position was measured; `unknownPairs` lists pairs whose interference
 *  check failed or could not be performed. */
export interface PairState {
  readonly hits: ReadonlyMap<string, PairHit>;
  readonly unknownPairs: ReadonlyMap<string, { readonly a: string; readonly b: string; readonly unavailable?: boolean }>;
  readonly unknownReason?: string;
  /** Relative pose key per BRep pair (the overlap memo's key). */
  readonly poseKeys?: ReadonlyMap<string, string>;
}

export interface WalkSample<S> extends PairState {
  readonly value: number;
  readonly seed: S;
}

export interface FixedPairAnalysis {
  readonly keys: Set<string>;
  readonly total?: number;
}

/** Measure one joint value, continuing from `seed`. `undefined` means the
 *  walk cannot reach that value (loop stop); the bracket stays unrefined. */
export type MeasureAt<S> = (value: number, seed: S) => Promise<{ state: PairState; seed: S } | undefined>;

export const DEFAULT_REFINE_ROUNDS = 6;
export const DEFAULT_COLLISION_TOLERANCE_MM3 = 0.01;

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

/** Describe a pose that could not be measured, including any affected pairs. */
export function unknownPose(pose: SweptUnknownPose['pose'], state: PairState): SweptUnknownPose | undefined {
  if (state.unknownReason !== undefined) return { pose, reason: state.unknownReason };
  if (state.unknownPairs.size === 0) return undefined;
  return {
    pose,
    reason: [...state.unknownPairs.values()].some((p) => p.unavailable)
      ? 'interference check failed or was unavailable'
      : 'exact interference check failed',
    pairs: [...state.unknownPairs.values()].map((p) => ({ partA: p.a, partB: p.b })),
  };
}

interface SweepPoint extends PairState {
  readonly value: number;
  readonly coarse?: true;
}

interface Worst {
  hit: PairHit;
  value: number;
}

/**
 * Refine and summarise one single-joint walk. `samples` are in walk order
 * (the order the joint was stepped). Bisection rounds run only where both
 * bracket ends were measured for the pair and its state changes.
 */
export async function refineWalk<S>(
  joint: string,
  step: number,
  samples: ReadonlyArray<WalkSample<S>>,
  measure: MeasureAt<S>,
  rounds: number = DEFAULT_REFINE_ROUNDS,
  collisionToleranceMm3: number = DEFAULT_COLLISION_TOLERANCE_MM3,
  rigidPairs: ReadonlySet<string> = new Set(),
): Promise<SweptWalkReport> {
  // Keep the measurements from every probe. A coupled joint can make a full
  // turn between coarse samples and change a pair's pose only at a probe.
  const points: SweepPoint[] = samples.map((s) => ({ ...s, coarse: true }));
  const refinementSamples = await refineBrackets(samples, async (value, seed) => {
    const measured = await measure(value, seed);
    const state = measured?.state ?? {
      hits: new Map(),
      unknownPairs: new Map(),
      unknownReason: 'joint closure could not reach the refinement pose',
    };
    points.push({ ...state, value });
    return measured;
  }, rounds);
  const fixed = findFixedPairs(points, rigidPairs);
  const worst = worstHits(points, fixed.keys);
  const unknown: SweptUnknownPose[] = [];
  for (const point of points) {
    const entry = unknownPose({ [joint]: point.value }, point);
    if (entry !== undefined) unknown.push(entry);
  }

  const from = samples[0]?.value ?? Number.NaN;
  const to = samples.at(-1)?.value ?? Number.NaN;
  if (to < from) points.sort((a, b) => b.value - a.value);
  else points.sort((a, b) => a.value - b.value);

  const overlaps = [...worst].map(([key, w]) => overlapPair(joint, w, stretchesFor(key, points)));
  overlaps.sort((x, y) => y.worstVolumeMm3 - x.worstVolumeMm3);

  return {
    joint,
    from,
    to,
    step,
    collisionToleranceMm3,
    samples: samples.length,
    refineRounds: rounds,
    refinementSamples,
    ...(fixed.total === undefined ? {} : { movingPairs: fixed.total - fixed.keys.size, fixedPairs: fixed.keys.size }),
    overlaps,
    unknown,
    clearNote:
      `Overlap state uses volume > ${collisionToleranceMm3} mm³; reported resolution is the final bisection bracket at that threshold, not a bound on sub-threshold geometric slivers. ` +
      `Pairs neither listed in overlaps nor assigned to the static interference check did not exceed the cutoff at any position successfully measured for that pair (step ${step}). ` +
      'An overlap shorter than one step with no state change at a sample can be missed; ' +
      'unknown positions or pairs have no confirmed clearance.' +
      (fixed.keys.size > 0
        ? ` ${fixed.keys.size} structurally fixed pair(s) keep their relative pose at all sampled and refined positions and are left to the static interference check.`
        : ''),
  };
}

function worstHits(points: ReadonlyArray<SweepPoint>, fixed: ReadonlySet<string>): Map<string, Worst> {
  const worst = new Map<string, Worst>();
  for (const { hits, value } of points) {
    for (const [key, hit] of hits) {
      if (fixed.has(key)) continue;
      const previous = worst.get(key);
      if (previous === undefined || hit.volumeMm3 > previous.hit.volumeMm3) worst.set(key, { hit, value });
    }
  }
  return worst;
}

/** Bisect every coarse step where a pair changes state. */
async function refineBrackets<S>(
  samples: ReadonlyArray<WalkSample<S>>,
  measure: MeasureAt<S>,
  rounds: number,
): Promise<number> {
  let refinementSamples = 0;
  for (let i = 0; i + 1 < samples.length; i++) {
    const lo = samples[i];
    const hi = samples[i + 1];
    if (lo.unknownReason !== undefined || hi.unknownReason !== undefined) continue;
    const keys = new Set([...lo.hits.keys(), ...hi.hits.keys()]);
    for (const key of keys) {
      if (lo.unknownPairs.has(key) || hi.unknownPairs.has(key)) continue;
      if (lo.hits.has(key) === hi.hits.has(key)) continue;
      refinementSamples += await bisectBracket(key, lo, hi, measure, rounds);
    }
  }
  return refinementSamples;
}

/** Structurally rigid pairs whose relative pose stays constant across a
 *  complete measured walk. Missing keys or failed measurements prevent a
 *  fixed classification. `total` is omitted without pose keys. */
export function findFixedPairs(samples: ReadonlyArray<PairState>, rigidPairs: ReadonlySet<string> = new Set()): FixedPairAnalysis {
  const maps = samples.map((sample) => sample.poseKeys);
  if (maps.some((poseKeys) => poseKeys === undefined)) return { keys: new Set() };
  const keyed = maps as ReadonlyArray<ReadonlyMap<string, string>>;
  if (keyed.length === 0) return { keys: new Set() };
  const [first, ...rest] = keyed;
  const pairs = new Set<string>();
  for (const map of keyed) for (const pair of map.keys()) pairs.add(pair);
  if (rest.length === 0) return { keys: new Set(), total: pairs.size };
  const keys = new Set<string>();
  for (const [pair, pose] of first) {
    if (!rigidPairs.has(pair)) continue;
    if (samples.some((sample) => sample.unknownReason !== undefined || sample.unknownPairs.has(pair))) continue;
    if (rest.every((k) => k.get(pair) === pose)) keys.add(pair);
  }
  return { keys, total: pairs.size };
}

/** Bisect one bracket where `key` changes state. The lower end (walk
 *  order) moves forward only, so its seed stays a continuation of it. */
async function bisectBracket<S>(
  key: string,
  lo: WalkSample<S>,
  hi: WalkSample<S>,
  measure: MeasureAt<S>,
  rounds: number,
): Promise<number> {
  const hitLo = lo.hits.has(key);
  let a = lo.value;
  let b = hi.value;
  let seed = lo.seed;
  let samplesTaken = 0;
  for (let round = 0; round < rounds; round++) {
    const mid = (a + b) / 2;
    const measured = await measure(mid, seed);
    samplesTaken++;
    if (measured === undefined) break;
    const { state } = measured;
    if (!measuresPair(state, key)) break;
    if (state.hits.has(key) === hitLo) {
      a = mid;
      seed = measured.seed;
    } else {
      b = mid;
    }
  }
  return samplesTaken;
}

function overlapPair(
  joint: string,
  w: Worst,
  stretches: SweptOverlapStretch[],
): SweptOverlapPair {
  const bounds = w.hit.overlapBounds;
  return {
    partA: w.hit.a,
    partB: w.hit.b,
    stretches,
    worstVolumeMm3: w.hit.volumeMm3,
    worstPose: { [joint]: w.value },
    ...(bounds !== undefined ? { overlapBounds: bounds } : {}),
    ...(w.hit.witness !== undefined ? { witness: w.hit.witness } : {}),
  };
}

/** Assemble overlap runs from all measured positions in travel order.
 *  Keep unknown coarse samples to bound the unchecked span. Unknown
 *  refinement probes are reported separately and cannot split a run. */
function stretchesFor(key: string, points: ReadonlyArray<SweepPoint>): SweptOverlapStretch[] {
  const samples = points.filter((point) => point.coarse || measuresPair(point, key));
  const out: SweptOverlapStretch[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (!samples[i].hits.has(key)) continue;
    const first = i;
    while (i + 1 < samples.length && samples[i + 1].hits.has(key)) i++;
    const start = stretchEnd(key, samples, first, -1);
    const end = stretchEnd(key, samples, i, 1);
    out.push({
      start: samples[first].value,
      end: samples[i].value,
      startResolution: start.resolution,
      endResolution: end.resolution,
      startsAtFirstSample: first === 0,
      endsAtLastSample: i === samples.length - 1,
      ...(start.unbounded ? { startUnbounded: true as const } : {}),
      ...(end.unbounded ? { endUnbounded: true as const } : {}),
    });
  }
  return out;
}

/** Measure an end bracket to the nearest sampled pose that checked the pair.
 *  The end is bounded only when that pose measured the pair clear; reaching
 *  the walk limit or another overlap across unknown poses is unbounded. */
function stretchEnd(
  key: string,
  samples: ReadonlyArray<SweepPoint>,
  index: number,
  dir: 1 | -1,
): { resolution: number; unbounded?: boolean } {
  let next = index + dir;
  if (next < 0 || next >= samples.length) return { resolution: 0 };
  while (next + dir >= 0 && next + dir < samples.length && !measuresPair(samples[next], key)) next += dir;
  const resolution = Math.abs(samples[next].value - samples[index].value);
  const clear = measuresPair(samples[next], key) && !samples[next].hits.has(key);
  return clear ? { resolution } : { resolution, unbounded: true };
}

function measuresPair(state: PairState, key: string): boolean {
  return state.unknownReason === undefined && !state.unknownPairs.has(key);
}
