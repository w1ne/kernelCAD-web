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

interface Boundary {
  /** Bracket end on the overlap side. */
  readonly hit: number;
  /** Bracket end on the clear side. */
  readonly clear: number;
}

/** A bisection position whose pair states were measured. */
interface RefinedPoint {
  readonly value: number;
  readonly state: PairState;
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
  const names = new Map<string, { a: string; b: string }>();
  const unknown: SweptUnknownPose[] = [];
  const noteHits = (state: PairState, value: number): void => {
    for (const [key, hit] of state.hits) {
      if (fixed.keys.has(key)) continue;
      names.set(key, { a: hit.a, b: hit.b });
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

  // Bisecting one pair's bracket measures every pair at that position, so it
  // can find another pair's overlap between two samples where it was clear.
  const refined: RefinedPoint[] = [];
  const measureAndKeep: MeasureAt<S> = async (value, seed) => {
    const measured = await measure(value, seed);
    if (measured !== undefined) refined.push({ value, state: measured.state });
    return measured;
  };
  const { boundaries, refinementSamples } = await refineBrackets(samples, measureAndKeep, rounds, noteHits, noteUnknown);

  const overlaps = [...worst].map(([key, w]) =>
    overlapPair(joint, names.get(key)!, w, stretchesFor(key, samples, boundaries.get(key), step, refined)));
  overlaps.sort((x, y) => y.worstVolumeMm3 - x.worstVolumeMm3);

  const values = samples.map((s) => s.value);
  return {
    joint,
    from: values[0] ?? Number.NaN,
    to: values[values.length - 1] ?? Number.NaN,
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

/** Bisect every step where a pair changes state. `boundaries.get(key).get(i)`
 *  is the refined bracket between samples i and i+1. */
async function refineBrackets<S>(
  samples: ReadonlyArray<WalkSample<S>>,
  measure: MeasureAt<S>,
  rounds: number,
  noteHits: (state: PairState, value: number) => void,
  noteUnknown: (state: PairState, value: number) => void,
): Promise<{ boundaries: Map<string, Map<number, Boundary>>; refinementSamples: number }> {
  const boundaries = new Map<string, Map<number, Boundary>>();
  let refinementSamples = 0;
  for (let i = 0; i + 1 < samples.length; i++) {
    const lo = samples[i];
    const hi = samples[i + 1];
    if (lo.unknownReason !== undefined || hi.unknownReason !== undefined) continue;
    const keys = new Set([...lo.hits.keys(), ...hi.hits.keys()]);
    for (const key of keys) {
      if (lo.unknownPairs.has(key) || hi.unknownPairs.has(key)) continue;
      if (lo.hits.has(key) === hi.hits.has(key)) continue;
      const { boundary, samplesTaken } = await bisectBracket(key, lo, hi, measure, rounds, noteHits, noteUnknown);
      refinementSamples += samplesTaken;
      const byIndex = boundaries.get(key) ?? new Map<number, Boundary>();
      byIndex.set(i, boundary);
      boundaries.set(key, byIndex);
    }
  }
  return { boundaries, refinementSamples };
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
  noteHits: (state: PairState, value: number) => void,
  noteUnknown: (state: PairState, value: number) => void,
): Promise<{ boundary: Boundary; samplesTaken: number }> {
  const hitLo = lo.hits.has(key);
  let a = lo.value;
  let b = hi.value;
  let seed = lo.seed;
  let samplesTaken = 0;
  for (let round = 0; round < rounds; round++) {
    const mid = (a + b) / 2;
    const measured = await measure(mid, seed);
    samplesTaken++;
    if (measured === undefined) {
      // Closed-loop walks can stop before reaching a refinement value. Keep
      // the coarse bracket, but do not let the unmeasured pose read as clear.
      noteUnknown(
        { hits: new Map(), unknownPairs: new Map(), unknownReason: 'joint closure could not reach the refinement pose' },
        mid,
      );
      break;
    }
    const { state } = measured;
    noteHits(state, mid);
    // Refining this pair can still measure its state when another pair's
    // exact check failed at the same pose. Preserve that partial uncertainty.
    if (state.unknownReason !== undefined || state.unknownPairs.size > 0) {
      noteUnknown(state, mid);
    }
    if (state.unknownReason !== undefined || state.unknownPairs.has(key)) {
      break;
    }
    if (state.hits.has(key) === hitLo) {
      a = mid;
      seed = measured.seed;
    } else {
      b = mid;
    }
  }
  return { boundary: hitLo ? { hit: a, clear: b } : { hit: b, clear: a }, samplesTaken };
}

function overlapPair(
  joint: string,
  names: { readonly a: string; readonly b: string },
  w: Worst,
  stretches: SweptOverlapStretch[],
): SweptOverlapPair {
  const bounds = w.hit.overlapBounds;
  return {
    partA: names.a,
    partB: names.b,
    stretches,
    worstVolumeMm3: w.hit.volumeMm3,
    worstPose: { [joint]: w.value },
    ...(bounds !== undefined ? { overlapBounds: bounds } : {}),
    ...(w.hit.witness !== undefined ? { witness: w.hit.witness } : {}),
  };
}

/** Contiguous overlap runs over the walk samples, with refined ends, split
 *  where another pair's bisection measured the pair clear, plus runs found
 *  only by such a bisection between two clear samples.
 *  Stretches are in walk order. */
function stretchesFor<S>(
  key: string,
  samples: ReadonlyArray<WalkSample<S>>,
  bounds: ReadonlyMap<number, Boundary> | undefined,
  step: number,
  refined: ReadonlyArray<RefinedPoint>,
): SweptOverlapStretch[] {
  const out: SweptOverlapStretch[] = [];
  let i = 0;
  while (i < samples.length) {
    if (!samples[i].hits.has(key)) {
      i++;
      continue;
    }
    const first = i;
    while (i + 1 < samples.length && samples[i + 1].hits.has(key)) i++;
    const last = i;
    const start = stretchEnd(key, samples, first, -1, bounds?.get(first - 1), step);
    const end = stretchEnd(key, samples, last, 1, bounds?.get(last), step);
    const run: SweptOverlapStretch = {
      start: start.value,
      end: end.value,
      startResolution: start.resolution,
      endResolution: end.resolution,
      startsAtFirstSample: first === 0,
      endsAtLastSample: last === samples.length - 1,
      ...(start.unbounded ? { startUnbounded: true as const } : {}),
      ...(end.unbounded ? { endUnbounded: true as const } : {}),
    };
    out.push(...splitAtRefinedClear(key, samples.slice(first, last + 1), refined, run));
    i++;
  }
  out.push(...refinementOnlyStretches(key, samples, refined));
  const origin = samples[0]?.value ?? 0;
  return out.sort((x, y) => Math.abs(x.start - origin) - Math.abs(y.start - origin));
}

/** Split a run of overlapping samples where a refinement position between
 *  them measured `key` clear. Inner ends are the nearest overlapping
 *  position, with the distance to the clear position as resolution; the
 *  run's outer ends are kept. A position where `key` was not measured does
 *  not split the run. */
function splitAtRefinedClear<S>(
  key: string,
  run: ReadonlyArray<WalkSample<S>>,
  refined: ReadonlyArray<RefinedPoint>,
  outer: SweptOverlapStretch,
): SweptOverlapStretch[] {
  const from = run[0].value;
  const span = run[run.length - 1].value - from;
  if (span === 0) return [outer];
  const inner = refined
    .map((p) => ({ value: p.value, t: (p.value - from) / span, state: p.state }))
    .filter((p) => p.t > 0 && p.t < 1)
    .filter((p) => p.state.unknownReason === undefined && !p.state.unknownPairs.has(key));
  if (inner.every((p) => p.state.hits.has(key))) return [outer];
  const points = [
    ...run.map((s) => ({ value: s.value, t: (s.value - from) / span, hit: true })),
    ...inner.map((p) => ({ value: p.value, t: p.t, hit: p.state.hits.has(key) })),
  ].sort((x, y) => x.t - y.t);
  const out: SweptOverlapStretch[] = [];
  for (let j = 0; j < points.length; j++) {
    if (!points[j].hit) continue;
    const first = j;
    while (j + 1 < points.length && points[j + 1].hit) j++;
    const atStart = first === 0;
    const atEnd = j === points.length - 1;
    out.push({
      start: atStart ? outer.start : points[first].value,
      end: atEnd ? outer.end : points[j].value,
      startResolution: atStart ? outer.startResolution : Math.abs(points[first].value - points[first - 1].value),
      endResolution: atEnd ? outer.endResolution : Math.abs(points[j + 1].value - points[j].value),
      ...outerEndFlags(outer, atStart, atEnd),
    });
  }
  return out;
}

/** Walk-end flags a split piece keeps only where it shares the run's end. */
function outerEndFlags(
  outer: SweptOverlapStretch,
  atStart: boolean,
  atEnd: boolean,
): Pick<SweptOverlapStretch, 'startsAtFirstSample' | 'endsAtLastSample' | 'startUnbounded' | 'endUnbounded'> {
  return {
    startsAtFirstSample: atStart && outer.startsAtFirstSample,
    endsAtLastSample: atEnd && outer.endsAtLastSample,
    ...(atStart && outer.startUnbounded ? { startUnbounded: true as const } : {}),
    ...(atEnd && outer.endUnbounded ? { endUnbounded: true as const } : {}),
  };
}

/** Overlap runs of `key` inside a step where both samples measured it clear.
 *  Each end's resolution is the distance to the nearest position on that
 *  side where the pair was measured clear. */
function refinementOnlyStretches<S>(
  key: string,
  samples: ReadonlyArray<WalkSample<S>>,
  refined: ReadonlyArray<RefinedPoint>,
): SweptOverlapStretch[] {
  const out: SweptOverlapStretch[] = [];
  const measuredClear = (s: PairState) =>
    s.unknownReason === undefined && !s.unknownPairs.has(key) && !s.hits.has(key);
  for (let i = 0; i + 1 < samples.length; i++) {
    const lo = samples[i];
    const hi = samples[i + 1];
    if (!measuredClear(lo) || !measuredClear(hi)) continue;
    const span = hi.value - lo.value;
    const inner = refined
      .map((p) => ({ ...p, t: (p.value - lo.value) / span }))
      .filter((p) => p.t > 0 && p.t < 1)
      .filter((p) => p.state.unknownReason === undefined && !p.state.unknownPairs.has(key));
    if (!inner.some((p) => p.state.hits.has(key))) continue;
    const points = [
      { value: lo.value, t: 0, hit: false },
      ...inner.map((p) => ({ value: p.value, t: p.t, hit: p.state.hits.has(key) })),
      { value: hi.value, t: 1, hit: false },
    ].sort((x, y) => x.t - y.t);
    for (let j = 1; j < points.length - 1; j++) {
      if (!points[j].hit) continue;
      const first = j;
      while (points[j + 1].hit) j++;
      out.push({
        start: points[first].value,
        end: points[j].value,
        startResolution: Math.abs(points[first].value - points[first - 1].value),
        endResolution: Math.abs(points[j + 1].value - points[j].value),
        startsAtFirstSample: false,
        endsAtLastSample: false,
      });
    }
  }
  return out;
}

/** One stretch end: the walk end itself, the refined bracket, or the
 *  overlapping sample with one step of doubt when no bracket was refined.
 *  Neighbours that did not measure `key` (unknown pose or failed pair
 *  check) are not clear: the doubt reaches the nearest sample past them
 *  that measured the pair, or the walk end, which is then `unbounded`. */
function stretchEnd<S>(
  key: string,
  samples: ReadonlyArray<WalkSample<S>>,
  index: number,
  dir: 1 | -1,
  bound: Boundary | undefined,
  step: number,
): { value: number; resolution: number; unbounded?: boolean } {
  const sampled = samples[index].value;
  let next = index + dir;
  if (next < 0 || next >= samples.length) return { value: sampled, resolution: 0 };
  if (bound !== undefined) return { value: bound.hit, resolution: Math.abs(bound.hit - bound.clear) };
  if (measuresPair(samples[next], key)) return { value: sampled, resolution: Math.abs(step) };
  while (next + dir >= 0 && next + dir < samples.length && !measuresPair(samples[next], key)) next += dir;
  const resolution = Math.abs(samples[next].value - sampled);
  return measuresPair(samples[next], key) ? { value: sampled, resolution } : { value: sampled, resolution, unbounded: true };
}

function measuresPair(state: PairState, key: string): boolean {
  return state.unknownReason === undefined && !state.unknownPairs.has(key);
}
