// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// #1680: the swept walk bisects the step where a pair changes state and
// reports stretch ends, the worst overlap and unmeasured positions. These
// cases drive `refineWalk` with a closed-form overlap so the expected ends
// are exact; `checkSweptCollisionRefine.test.ts` checks real geometry.

import { describe, expect, it } from 'vitest';
import {
  pairKey,
  findFixedPairs,
  refineWalk,
  type MeasureAt,
  type PairState,
  type WalkSample,
} from '../../../src/kinematic/sweptOverlapRefine';

const KEY = pairKey('pin', 'block');
const OTHER_KEY = pairKey('bearing', 'frame');

/** Overlap of `pin` and `block` for joint value v: inside [lo, hi], with
 *  the largest volume at the centre. */
function stateAt(v: number, lo: number, hi: number, unknownAt?: (v: number) => boolean): PairState {
  if (unknownAt?.(v)) {
    return { hits: new Map(), unknownPairs: new Map([[KEY, { a: 'pin', b: 'block' }]]) };
  }
  const hits = new Map();
  if (v >= lo && v <= hi) {
    const centre = (lo + hi) / 2;
    hits.set(KEY, {
      a: 'pin',
      b: 'block',
      volumeMm3: 10 - Math.abs(v - centre),
      overlapBounds: { min: [v, 0, 0], max: [v + 2, 2, 2] },
      witness: [v + 1, 1, 1],
    });
  }
  return { hits, unknownPairs: new Map() };
}

function walk(values: number[], state: (v: number) => PairState): WalkSample<number>[] {
  return values.map((value) => ({ ...state(value), value, seed: value }));
}

function measureFor(state: (v: number) => PairState): { measure: MeasureAt<number>; calls: number[] } {
  const calls: number[] = [];
  const measure: MeasureAt<number> = async (value) => {
    calls.push(value);
    return { state: state(value), seed: value };
  };
  return { measure, calls };
}

describe('refineWalk (#1680)', () => {
  it('brackets both ends of an overlap stretch to step / 2^rounds', async () => {
    const state = (v: number) => stateAt(v, 23.3, 41.7);
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 6);

    expect(report.overlaps).toHaveLength(1);
    const pair = report.overlaps[0];
    expect(pair.stretches).toHaveLength(1);
    const [s] = pair.stretches;
    expect(s.startResolution).toBeCloseTo(10 / 64, 9);
    expect(s.endResolution).toBeCloseTo(10 / 64, 9);
    // The overlap-side bracket end lies inside the true stretch, within one
    // resolution of the true end.
    expect(s.start).toBeGreaterThanOrEqual(23.3);
    expect(s.start - 23.3).toBeLessThanOrEqual(s.startResolution);
    expect(s.end).toBeLessThanOrEqual(41.7);
    expect(41.7 - s.end).toBeLessThanOrEqual(s.endResolution);
    expect(s.startsAtFirstSample).toBe(false);
    expect(s.endsAtLastSample).toBe(false);
    expect(calls).toHaveLength(12);
    expect(report.refinementSamples).toBe(12);
    expect(report.samples).toBe(6);
    expect(report.unknown).toEqual([]);
    expect(report.collisionToleranceMm3).toBe(0.01);
    expect(report.clearNote).toContain('resolution is the final bisection bracket at that threshold');
  });

  it('keeps the largest measured overlap, its pose and a witness point', async () => {
    const state = (v: number) => stateAt(v, 20, 40);
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 4);
    const pair = report.overlaps[0];
    expect(pair.worstVolumeMm3).toBe(10);
    expect(pair.worstPose).toEqual({ slide: 30 });
    expect(pair.witness).toEqual([31, 1, 1]);
  });

  it('does not substitute an overlap-bounds midpoint when no exact witness is available', async () => {
    const state: PairState = {
      hits: new Map([[KEY, {
        a: 'pin',
        b: 'block',
        volumeMm3: 1,
        overlapBounds: { min: [0, 0, 0], max: [4, 4, 4] },
      }]]),
      unknownPairs: new Map(),
    };
    const { measure } = measureFor(() => state);
    const report = await refineWalk('slide', 1, walk([0], () => state), measure, 0);
    const pair = report.overlaps[0];

    expect(pair).not.toHaveProperty('witness');
    expect(pair.overlapBounds).toEqual({ min: [0, 0, 0], max: [4, 4, 4] });
  });

  it('marks a stretch that runs past the walk ends with zero resolution', async () => {
    const state = (v: number) => stateAt(v, -5, 12);
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20], state), measure, 3);
    const [s] = report.overlaps[0].stretches;
    expect(s.start).toBe(0);
    expect(s.startsAtFirstSample).toBe(true);
    expect(s.startResolution).toBe(0);
    expect(s.endResolution).toBeCloseTo(10 / 8, 9);
  });

  it('reports separate stretches and does not refine a step with no state change', async () => {
    const state = (v: number): PairState => {
      const a = stateAt(v, 5, 15);
      return a.hits.size > 0 ? a : stateAt(v, 35, 45);
    };
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 2);
    expect(report.overlaps[0].stretches.map((s) => [s.startsAtFirstSample, s.endsAtLastSample])).toEqual([
      [false, false],
      [false, false],
    ]);
    // Four state changes, two rounds each; 20 -> 30 stays clear.
    expect(report.refinementSamples).toBe(8);
  });

  it('lists an unmeasured position as unknown and widens the end past it', async () => {
    const unknownAt = (v: number) => v === 20;
    // The true start, 12, is outside the one-step bracket [20, 30]: the
    // unmeasured position at 20 is not a clear position.
    const state = (v: number) => stateAt(v, 12, 60, unknownAt);
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40], state), measure, 4);
    expect(report.unknown).toEqual([
      { pose: { slide: 20 }, reason: 'exact interference check failed', pairs: [{ partA: 'pin', partB: 'block' }] },
    ]);
    // 20 -> 30 has an unknown end, so it is not bisected.
    expect(calls).toEqual([]);
    const [s] = report.overlaps[0].stretches;
    expect(s.start).toBe(30);
    expect(s.startResolution).toBe(20);
    expect(s.start - s.startResolution).toBeLessThanOrEqual(12);
    expect(s.startUnbounded).toBeUndefined();
  });

  it('marks a stretch end unbounded when the walk stops at an unreached pose', async () => {
    const state = (v: number) => stateAt(v, 15, 60);
    const { measure, calls } = measureFor(state);
    const samples: WalkSample<number>[] = [
      ...walk([0, 10, 20, 30], state),
      { value: 40, seed: 40, hits: new Map(), unknownPairs: new Map(), unknownReason: 'joint closure could not reach the sampled pose' },
    ];
    const report = await refineWalk('slide', 10, samples, measure, 3);
    const [s] = report.overlaps[0].stretches;
    expect(s.end).toBe(30);
    expect(s.endsAtLastSample).toBe(false);
    expect(s.endUnbounded).toBe(true);
    expect(s.endResolution).toBe(10);
    expect(s.startUnbounded).toBeUndefined();
    expect(s.startResolution).toBeCloseTo(10 / 8, 9);
    expect(calls).toHaveLength(3);
  });

  it('marks a stretch start unbounded when no earlier position measured the pair', async () => {
    const unknownAt = (v: number) => v <= 10;
    const state = (v: number) => stateAt(v, -5, 25, unknownAt);
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30], state), measure, 3);
    const [s] = report.overlaps[0].stretches;
    expect(s.start).toBe(20);
    expect(s.startsAtFirstSample).toBe(false);
    expect(s.startUnbounded).toBe(true);
    expect(s.startResolution).toBe(20);
    expect(s.endUnbounded).toBeUndefined();
  });

  // An unknown pose between two overlaps is not a measured clear transition.
  it.each([
    ['ascending', [0, 10, 20, 30, 40]],
    ['descending', [40, 30, 20, 10, 0]],
  ])('leaves both ends unbounded across an unknown gap between overlaps (%s)', async (_, values) => {
    const state = (v: number) => stateAt(v, -10, 50, (x) => x === 20);
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk(values, state), measure, 4);
    expect(calls).toEqual([]);
    expect(report.unknown.map((u) => u.pose.slide)).toEqual([20]);
    const [first, second] = report.overlaps[0].stretches;
    expect([first.start, first.end, second.start, second.end]).toEqual([values[0], values[1], values[3], values[4]]);
    expect(first.endUnbounded).toBe(true);
    expect(second.startUnbounded).toBe(true);
    expect(first.endResolution).toBe(20);
    expect(second.startResolution).toBe(20);
    expect(first.startUnbounded).toBeUndefined();
    expect(second.endUnbounded).toBeUndefined();
  });

  it('records an unmeasured bisection step and stops refining that bracket', async () => {
    const unknownAt = (v: number) => v === 15;
    const state = (v: number) => stateAt(v, 12, 60, unknownAt);
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30], state), measure, 5);
    expect(calls).toEqual([15]);
    expect(report.unknown.map((u) => u.pose)).toEqual([{ slide: 15 }]);
    const [s] = report.overlaps[0].stretches;
    expect(s.start).toBe(20);
    expect(s.startResolution).toBe(10);
  });

  it("reports another pair's failed exact check while refining the target pair", async () => {
    const state = (v: number) => stateAt(v, 12, 60);
    const measure: MeasureAt<number> = async (value, seed) => {
      const measured = state(value);
      return {
        state: value === 15
          ? { ...measured, unknownPairs: new Map([[OTHER_KEY, { a: 'bearing', b: 'frame' }]]) }
          : measured,
        seed,
      };
    };
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30], state), measure, 5);

    expect(report.unknown).toEqual([
      { pose: { slide: 15 }, reason: 'exact interference check failed', pairs: [{ partA: 'bearing', partB: 'frame' }] },
    ]);
    expect(report.refinementSamples).toBe(5);
    expect(report.overlaps[0].stretches[0].startResolution).toBe(10 / 32);
  });

  it('reports an unreachable loop refinement pose as unknown', async () => {
    const state = (v: number) => stateAt(v, 12, 60);
    const calls: number[] = [];
    const measure: MeasureAt<number> = async (value, seed) => {
      calls.push(value);
      if (value === 15) return undefined;
      return { state: state(value), seed };
    };
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30], state), measure, 5);

    expect(calls).toEqual([15]);
    expect(report.unknown).toEqual([
      { pose: { slide: 15 }, reason: 'joint closure could not reach the refinement pose' },
    ]);
    const [stretch] = report.overlaps[0].stretches;
    expect(stretch.start).toBe(20);
    expect(stretch.startResolution).toBe(10);
  });

  it('reports a stretch for another pair found only by a refinement step', async () => {
    // `bearing`/`frame` overlaps in [24.5, 25.5]: clear at both coarse samples
    // 20 and 30, so only the bisection of the pin/block bracket at 25 finds it.
    const state = (v: number): PairState => {
      const base = stateAt(v, 23.3, 41.7);
      if (v < 24.5 || v > 25.5) return base;
      const hits = new Map(base.hits);
      hits.set(OTHER_KEY, { a: 'bearing', b: 'frame', volumeMm3: 3, witness: [v, 0, 0] });
      return { ...base, hits };
    };
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 6);

    expect(calls).toContain(25);
    const other = report.overlaps.find((p) => p.partA === 'bearing');
    expect(other?.worstPose).toEqual({ slide: 25 });
    expect(other?.stretches).toHaveLength(1);
    const [s] = other!.stretches;
    expect(s.start).toBe(25);
    expect(s.end).toBe(25);
    // Nearest clear positions measured: refinement 23.75 below, sample 30 above.
    expect(s.startResolution).toBeCloseTo(1.25, 9);
    expect(s.endResolution).toBe(5);
    expect(s.startsAtFirstSample).toBe(false);
    expect(s.endsAtLastSample).toBe(false);
  });

  it('orders a refinement-only stretch in walk order on a descending walk', async () => {
    // pin/block changes state between 30 and 20; its bisection measures 25
    // (other pair hit), then 22.5 (other pair clear).
    const state = (v: number): PairState => {
      const base = stateAt(v, 3.3, 21.7);
      if (v < 24 || v > 26) return base;
      const hits = new Map(base.hits);
      hits.set(OTHER_KEY, { a: 'bearing', b: 'frame', volumeMm3: 3 });
      return { ...base, hits };
    };
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', -10, walk([30, 20, 10, 0], state), measure, 6);

    const [s] = report.overlaps.find((p) => p.partA === 'bearing')!.stretches;
    expect(s.start).toBe(25);
    expect(s.end).toBe(25);
    expect(s.startResolution).toBe(5);
    expect(s.endResolution).toBe(2.5);
  });

  it('splits a stretch where a refinement step measured the pair clear', async () => {
    // pin/block overlaps over the whole walk except (24.5, 25.5): every
    // coarse sample overlaps, so only the bisection of the bearing/frame
    // bracket (20..30) at 25 finds the gap.
    const state = (v: number): PairState => {
      const hits = new Map();
      if (v < 24.5 || v > 25.5) hits.set(KEY, { a: 'pin', b: 'block', volumeMm3: 4 });
      if (v >= 23.3 && v <= 41.7) hits.set(OTHER_KEY, { a: 'bearing', b: 'frame', volumeMm3: 2 });
      return { hits, unknownPairs: new Map() };
    };
    const { measure, calls } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 6);

    expect(calls).toContain(25);
    const pin = report.overlaps.find((p) => p.partA === 'pin')!;
    expect(pin.stretches).toHaveLength(2);
    const [a, b] = pin.stretches;
    expect(a.start).toBe(0);
    expect(a.startsAtFirstSample).toBe(true);
    // Nearest overlapping position below the clear 25 is the refinement 23.75.
    expect(a.end).toBe(23.75);
    expect(a.endResolution).toBeCloseTo(1.25, 9);
    expect(a.endsAtLastSample).toBe(false);
    expect(b.start).toBe(30);
    expect(b.startResolution).toBe(5);
    expect(b.startsAtFirstSample).toBe(false);
    expect(b.end).toBe(50);
    expect(b.endsAtLastSample).toBe(true);
  });

  it('keeps one stretch when a refinement inside it could not measure the pair', async () => {
    const state = (v: number): PairState => {
      const hits = new Map();
      const unknownPairs = new Map();
      if (v === 25) unknownPairs.set(KEY, { a: 'pin', b: 'block' });
      else hits.set(KEY, { a: 'pin', b: 'block', volumeMm3: 4 });
      if (v >= 23.3 && v <= 41.7) hits.set(OTHER_KEY, { a: 'bearing', b: 'frame', volumeMm3: 2 });
      return { hits, unknownPairs };
    };
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 6);

    const pin = report.overlaps.find((p) => p.partA === 'pin')!;
    expect(pin.stretches).toHaveLength(1);
    expect(report.unknown.some((u) => u.pose.slide === 25)).toBe(true);
  });

  it('states that pairs not listed stayed below the overlap-volume cutoff', async () => {
    const state = (): PairState => ({ hits: new Map(), unknownPairs: new Map() });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 2.5, walk([0, 2.5, 5], state), measure);
    expect(report.overlaps).toEqual([]);
    expect(report.clearNote).toContain('did not exceed the cutoff at any position successfully measured for that pair (step 2.5)');
  });

  it('does not describe unknown positions or pairs as confirmed clear', async () => {
    const state = (v: number): PairState => v === 0
      ? { hits: new Map(), unknownPairs: new Map(), unknownReason: 'pose could not be lowered' }
      : { hits: new Map(), unknownPairs: new Map([[KEY, { a: 'pin', b: 'block' }]]) };
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 2.5, walk([0, 2.5], state), measure);

    expect(report.unknown).toHaveLength(2);
    expect(report.unknown[1].pairs).toEqual([{ partA: 'pin', partB: 'block' }]);
    expect(report.clearNote).toContain('at any position successfully measured for that pair');
    expect(report.clearNote).toContain('unknown positions or pairs have no confirmed clearance');
  });

  it('limits the cutoff claim to measurements of each pair when another pair fails', async () => {
    const FAILED = pairKey('bearing', 'frame');
    const state = (v: number): PairState => ({
      hits: new Map(),
      unknownPairs: v === 0 ? new Map([[FAILED, { a: 'bearing', b: 'frame' }]]) : new Map(),
      poseKeys: new Map([[KEY, `pin@${v}`], [FAILED, `bearing@${v}`]]),
    });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 2.5, walk([0, 2.5], state), measure);

    expect(report.overlaps).toEqual([]);
    expect(report.unknown).toEqual([{ pose: { slide: 0 }, reason: 'exact interference check failed', pairs: [{ partA: 'bearing', partB: 'frame' }] }]);
    expect(report.clearNote).toContain('at any position successfully measured for that pair');
    expect(report.clearNote).toContain('unknown positions or pairs have no confirmed clearance');
  });

  it('reports a caller-provided overlap-volume cutoff', async () => {
    const state = (): PairState => ({ hits: new Map(), unknownPairs: new Map() });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 2.5, walk([0, 2.5], state), measure, 6, 0.025);

    expect(report.collisionToleranceMm3).toBe(0.025);
    expect(report.clearNote).toContain('volume > 0.025 mm³');
  });

  it('counts pairs with a constant relative pose and leaves their overlap out', async () => {
    const FIXED = pairKey('frame', 'block');
    const state = (v: number): PairState => {
      const base = stateAt(v, 23.3, 41.7);
      const hits = new Map(base.hits);
      hits.set(FIXED, { a: 'frame', b: 'block', volumeMm3: 50 });
      return {
        ...base,
        hits,
        poseKeys: new Map([[KEY, `pin@${v}`], [FIXED, 'frame@0']]),
      };
    };
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10, 20, 30, 40, 50], state), measure, 6, 0.01, new Set([FIXED]));

    expect(report.movingPairs).toBe(1);
    expect(report.fixedPairs).toBe(1);
    expect(report.overlaps.map((p) => p.partA)).toEqual(['pin']);
    expect(report.overlaps[0].worstVolumeMm3).toBeLessThan(50);
    expect(report.clearNote).toContain('Pairs neither listed in overlaps nor assigned to the static interference check');
    expect(report.clearNote).toContain('structurally fixed pair(s)');
  });

  it('does not warn about discarded fixed-pair collisions when the measured pair moves', async () => {
    const state = (v: number): PairState => ({
      ...stateAt(v, 0, 10),
      poseKeys: new Map([[KEY, `pin@${v}`]]),
    });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10], state), measure);

    expect(report.fixedPairs).toBe(0);
    expect(report.overlaps).toHaveLength(1);
    expect(report.clearNote).not.toContain('a successful sweep can omit measured moving collisions');
    expect(report.clearNote).toContain('An overlap shorter than one step');
  });

  it('does not call a pair fixed from one measured sample', async () => {
    const state = (v: number): PairState => ({ ...stateAt(v, 0, 5), poseKeys: new Map([[KEY, 'same']]) });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0], state), measure, 6, 0.01, new Set([KEY]));
    expect(report.fixedPairs).toBe(0);
    expect(report.movingPairs).toBe(1);
    expect(report.overlaps).toHaveLength(1);
  });

  it('retains a measured hit when identical pose keys have no structural proof', async () => {
    const state = (v: number): PairState => ({ ...stateAt(v, 0, 10), poseKeys: new Map([[KEY, 'same']]) });
    const { measure } = measureFor(state);
    const report = await refineWalk('slide', 10, walk([0, 10], state), measure);
    expect(report.fixedPairs).toBe(0);
    expect(report.overlaps).toHaveLength(1);
  });

  it('does not classify an overlap as fixed when a pose or pair was unmeasured', () => {
    const FIXED = pairKey('frame', 'block');
    const measured: PairState = {
      hits: new Map([[FIXED, { a: 'frame', b: 'block', volumeMm3: 50 }]]),
      unknownPairs: new Map(),
      poseKeys: new Map([[FIXED, 'frame@0']]),
    };
    const poseUnknown: PairState = {
      ...measured,
      unknownReason: 'pose could not be lowered',
    };
    const pairUnknown: PairState = {
      ...measured,
      unknownPairs: new Map([[FIXED, { a: 'frame', b: 'block' }]]),
    };

    const rigid = new Set([FIXED]);
    expect(findFixedPairs([measured, measured], rigid).keys).toEqual(rigid);
    expect(findFixedPairs([measured, poseUnknown], rigid).keys).toEqual(new Set());
    expect(findFixedPairs([measured, pairUnknown], rigid).keys).toEqual(new Set());
  });

  it.each(['changed relative pose', 'failed exact check'] as const)(
    'retains a rigid candidate when a refinement probe has a %s',
    async (failure) => {
      const fixed = pairKey('frame', 'block');
      const state = (v: number): PairState => ({
        hits: new Map([
          ...(v === 5 && failure === 'failed exact check' ? [] : [[fixed, { a: 'frame', b: 'block', volumeMm3: 50 }] as const]),
          ...(v === 10 ? [[KEY, { a: 'pin', b: 'block', volumeMm3: 1 }] as const] : []),
        ]),
        unknownPairs: v === 5 && failure === 'failed exact check'
          ? new Map([[fixed, { a: 'frame', b: 'block' }]]) : new Map(),
        poseKeys: new Map([[fixed, v === 5 && failure === 'changed relative pose' ? 'different' : 'same'], [KEY, `pin@${v}`]]),
      });
      const { measure } = measureFor(state);
      const report = await refineWalk('slide', 10, walk([0, 10], state), measure, 1, 0.01, new Set([fixed]));

      expect(report.refinementSamples).toBe(1);
      expect(report.fixedPairs).toBe(0);
      expect(report.overlaps.some(({ partA, partB }) => partA === 'frame' && partB === 'block')).toBe(true);
      expect(report.unknown).toHaveLength(failure === 'failed exact check' ? 1 : 0);
    },
  );
});
