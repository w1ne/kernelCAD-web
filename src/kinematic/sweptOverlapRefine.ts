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
 *  position was measured; `unknownPairs` lists single pairs whose exact
 *  check failed. */
export interface PairState {
  readonly hits: ReadonlyMap<string, PairHit>;
  readonly unknownPairs: ReadonlyMap<string, { readonly a: string; readonly b: string }>;
  readonly unknownReason?: string;
  /** Relative pose key per BRep pair (the overlap memo's key). A pair whose
   *  key is the same at every measured sample keeps its place on the walk. */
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
): Promise<SweptWalkReport> {
  const fixed = findFixedPairs(samples);
  if (fixed.keys.size > 0) samples = samples.map((s) => withoutPairs(s, fixed.keys));
  const worst = new Map<string, Worst>();
  const unknown: SweptUnknownPose[] = [];
  const noteHits = (state: PairState, value: number): void => {
    for (const [key, hit] of state.hits) {
      if (fixed.keys.has(key)) continue;
      const prev = worst.get(key);
      if (prev === undefined || hit.volumeMm3 > prev.hit.volumeMm3) worst.set(key, { hit, value });
    }
  };
  const noteUnknown = (state: PairState, value: number): void => {
    if (state.unknownReason !== undefined) {
      unknown.push({ pose: { [joint]: value }, reason: state.unknownReason });
    } else if (state.unknownPairs.size > 0) {
      unknown.push({
        pose: { [joint]: value },
        reason: 'exact interference check failed',
        pairs: [...state.unknownPairs.values()].map((p) => ({ partA: p.a, partB: p.b })),
      });
    }
  };
  for (const s of samples) {
    noteHits(s, s.value);
    noteUnknown(s, s.value);
  }

  // Each bracket probe measures every pair. Keep these positions together
  // so a measured clear pose can split a stretch anywhere in the walk.
  const points: SweepPoint[] = samples.map((s) => ({ ...s, coarse: true }));
  const measureAndKeep: MeasureAt<S> = async (value, seed) => {
    const measured = await measure(value, seed);
    if (measured === undefined) {
      unknown.push({ pose: { [joint]: value }, reason: 'joint closure could not reach the refinement pose' });
    } else {
      const { state } = measured;
      points.push({ ...state, value });
      noteHits(state, value);
      noteUnknown(state, value);
    }
    return measured;
  };
  const refinementSamples = await refineBrackets(samples, measureAndKeep, rounds);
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
      `Pairs not listed in overlaps did not exceed the cutoff at any position checked (step ${step}). ` +
      'An overlap shorter than one step with no state change at a sample can be missed; ' +
      'positions in unknown were not measured.' +
      (fixed.keys.size > 0
        ? ` ${fixed.keys.size} pair(s) keep their relative pose along the walk and are left to the static interference check.`
        : ''),
  };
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

/** Pairs whose relative pose stays constant across a complete measured walk.
 *  A missing pose key, unknown pose, or failed pair check prevents that pair
 *  from being classified as fixed. `total` is omitted without pose keys. */
export function findFixedPairs(samples: ReadonlyArray<PairState>): FixedPairAnalysis {
  const maps = samples.map((sample) => sample.poseKeys);
  if (maps.some((poseKeys) => poseKeys === undefined)) return { keys: new Set() };
  const keyed = maps as ReadonlyArray<ReadonlyMap<string, string>>;
  if (keyed.length === 0) return { keys: new Set() };
  const [first, ...rest] = keyed;
  const total = new Set(keyed.flatMap((k) => [...k.keys()])).size;
  if (rest.length === 0) return { keys: new Set(), total };
  const keys = new Set<string>();
  for (const [pair, pose] of first) {
    if (samples.some((sample) => sample.unknownReason !== undefined || sample.unknownPairs.has(pair))) continue;
    if (rest.every((k) => k.get(pair) === pose)) keys.add(pair);
  }
  return { keys, total };
}

/** A fixed pair's overlap is the static check's finding. A failed exact
 *  check stays in `unknown`: it is not a clear result for any check. */
function withoutPairs<T extends PairState>(state: T, drop: ReadonlySet<string>): T {
  return { ...state, hits: new Map([...state.hits].filter(([key]) => !drop.has(key))) };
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

/** Measure an end bracket to the nearest sampled pose that checked the pair,
 *  or to the limit of the walk with an unbounded end if all were unknown. */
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
  return measuresPair(samples[next], key) ? { resolution } : { resolution, unbounded: true };
}

function measuresPair(state: PairState, key: string): boolean {
  return state.unknownReason === undefined && !state.unknownPairs.has(key);
}
