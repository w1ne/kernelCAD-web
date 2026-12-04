// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// #1680: real geometry. A bar swings about a hinge through a post. In the
// hinge frame the bar is x in [0, 40], y in [-3, 3]; the post is the square
// [18, 26]^2. The leading edge reaches post corner (26, 18) at
// 34.695 - asin(3 / 31.623) = 29.251 deg and the trailing edge leaves corner
// (18, 26) at 60.749 deg. A 15 deg walk samples 15 (clear), 30 (hit),
// 60 (hit), 75 (clear); refinement must bracket both ends to 15 / 64 deg.

import { describe, expect, it, vi } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { detectInterferencesForPoses } from '../../../src/modeling/mates/poseEnvelope';
import { solveMates } from '../../../src/modeling/mates/solver';
import { LoopContinuation } from '../../../src/kinematic/loopContinuation';
import { DIAGNOSTIC_REGISTRY } from '../../../src/shared/diagnostics/registry';
import * as interference from '../../../src/modeling/runtime/detectInterferences';
import { MeshBackend } from '../../../src/kernel/backends/meshBackend';
import { MESH_PAIR_TRIANGLE_BUDGET } from '../../../src/modeling/runtime/meshPairCheck';
import { checkSweptCollision } from '../../../src/kinematic/checkSweptCollision';

vi.mock('../../../src/modeling/runtime/detectInterferences', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/modeling/runtime/detectInterferences')>();
  return { ...actual, detectInterferences: vi.fn(actual.detectInterferences) };
});

const START_DEG = 29.251;
const END_DEG = 60.749;

function swingingBar(opts: { fixedClamp?: boolean; fixedFollower?: boolean; connectedFollower?: boolean; followerAtPost?: boolean; stopPin?: boolean; limitsDeg?: [number, number]; coupled?: boolean; couplingRatio?: number; driveLimit?: number } = {}) {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const arm = kcad.assembly('swept-refine-hinge');
  const base = arm.part('base', kcad.box(20, 20, 8).union(kcad.box(8, 8, 20).translate(28, 28, 0)))
    .connector('hinge', {
      type: 'axis',
      origin: { kind: 'vec3', value: [10, 10, 8] },
      axis: [0, 0, 1],
    });
  const bar = arm.part('bar', kcad.box(40, 6, 6).translate(10, 7, 8), {
    connectors: { attachment: { origin: [34, 9, 9], axis: [0, 0, 1] } },
  })
    .connector('hinge', {
      type: 'axis',
      origin: { kind: 'vec3', value: [10, 10, 8] },
      axis: [0, 0, 1],
    });
  arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', { pose: opts.coupled ? 45 : 0, limitsDeg: opts.limitsDeg ?? [0, 90] });
  if (opts.fixedFollower) {
    const frame = { type: 'frame' as const, origin: { kind: 'vec3' as const, value: [30, 10, 8] as [number, number, number] } };
    bar.connector('attachment', frame);
    arm.part('follower', kcad.box(2, 2, 2).translate(opts.followerAtPost ? 34 : 30, 9, 9)).connector('attachment', frame);
    arm.mate('attach', 'bar.attachment', 'follower.attachment', 'fastened');
  }
  if (opts.connectedFollower) {
    arm.part('connected', kcad.box(2, 2, 2), {
      connectors: { attachment: { origin: [0, 0, 0], axis: [0, 0, 1] } },
      connect: { connector: 'attachment', to: bar.connector('attachment') },
    });
  }
  if (opts.coupled) {
    const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [-50, 0, 0] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
    arm.part('driver', kcad.box(2, 2, 2).translate(-50, 0, 0)).connector('axis', axis);
    base.connector('driver', axis);
    arm.mate('drive', 'base.driver', 'driver.axis', 'revolute', { limitsDeg: [0, opts.driveLimit ?? 200] });
    arm.coupleMates('swing', { source: 'drive', ratio: opts.couplingRatio ?? 4 });
  }
  // An unmated clamp sunk 1 mm into the base: it never moves relative to
  // the base, and the bar never reaches it.
  if (opts.fixedClamp) arm.part('clamp', kcad.box(6, 6, 6).translate(2, 2, 3));
  // An unmated 1 mm pin at hinge-frame radius 35 mm, 22.5 deg. The bar
  // (half-width 3 mm) reaches it only between the 15 and 30 deg samples.
  if (opts.stopPin) arm.part('pin', kcad.box(1, 1, 6).translate(41.84, 22.89, 8));
  return arm;
}

function plungingSquareAcrossLShapedOverlap() {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const arm = kcad.assembly('swept-nonconvex-overlap-witness');
  const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] }, axis: [0, 0, 1] as [number, number, number] };
  arm.part('l-plate', kcad.box(10, 2, 2).union(kcad.box(2, 10, 2)))
    .connector('slide', axis);
  arm.part('square', kcad.box(10, 10, 2).translate(0, 0, 1))
    .connector('slide', axis);
  arm.mate('plunge', 'l-plate.slide', 'square.slide', 'prismatic', { pose: 0, limitsMm: [0, 1] });
  return arm;
}

function swingingJointTree(fixedClamp = false) {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const arm = kcad.assembly('swept-full-turn-joint-tree');
  const base = arm.part('base', kcad.box(20, 20, 8).union(kcad.box(8, 8, 20).translate(28, 28, 0)));
  const bar = arm.part('bar', kcad.box(40, 6, 6).translate(0, -3, 0));
  arm.revolute('swing', base, bar, { axis: [0, 0, 1], origin: [10, 10, 8], limitsDeg: [0, 450] });
  if (fixedClamp) arm.part('clamp', kcad.box(6, 6, 6).translate(2, 2, 3));
  return arm;
}

// A slider carriage at z [16, 20] carries a 4 mm square pin down to z 8. It
// slides along +X over a rail (z [0, 4]) through a 10 mm block at x [30, 40],
// z [4, 14]. The pin (x in [p - 2, p + 2]) overlaps the block for p in
// (28, 42); the carriage clears the block top and the pin clears the rail.
function pinSliderThroughBlock() {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const arm = kcad.assembly('swept-refine-slider-pin');
  const axis = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 0, 0] as [number, number, number] }, axis: [1, 0, 0] as [number, number, number] };
  arm.part('base', kcad.box(100, 10, 4).union(kcad.box(10, 10, 10).translate(30, 0, 4)))
    .connector('rail', axis);
  arm.part('slider', kcad.box(10, 10, 4).translate(-5, 0, 16).union(kcad.box(4, 4, 8).translate(-2, 3, 8)))
    .connector('rail', axis);
  arm.mate('slide', 'base.rail', 'slider.rail', 'prismatic', { pose: 0, limitsMm: [0, 80] });
  return arm;
}

describe('checkSweptCollision overlap refinement (#1680)', () => {
  it('uses the requested finite refinement count on a measured overlap', async () => {
    const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [15, 30, 15], refineRounds: 2 });
    const walk = swept.walks![0];
    expect(walk.refineRounds).toBe(2);
    expect(walk.refinementSamples).toBe(2);
    expect(walk.overlaps[0].stretches[0].startResolution).toBeCloseTo(15 / 4, 9);
  });

  it('brackets the start and end of the overlap stretch and names the worst pose', async () => {
    const arm = swingingBar();
    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [0, 90, 15] });

    expect(swept.ok).toBe(false);
    expect(swept.posesSampled).toBe(7);
    expect(swept.walks).toHaveLength(1);
    const walk = swept.walks![0];
    expect(walk.joint).toBe('swing');
    expect(walk.step).toBe(15);
    expect(walk.unknown).toEqual([]);
    expect(walk.overlaps).toHaveLength(1);
    const pair = walk.overlaps[0];
    expect([pair.partA, pair.partB].sort()).toEqual(['bar', 'base']);
    expect(pair.stretches).toHaveLength(1);
    const [s] = pair.stretches;
    expect(s.startResolution).toBeCloseTo(15 / 64, 9);
    expect(s.endResolution).toBeCloseTo(15 / 64, 9);
    // The overlap-side end is inside the stretch and within one resolution
    // of the analytic contact angle (0.01 mm^3 tolerance moves it inward).
    expect(s.start).toBeGreaterThan(START_DEG);
    expect(s.start - START_DEG).toBeLessThan(s.startResolution + 0.05);
    expect(s.end).toBeLessThan(END_DEG);
    expect(END_DEG - s.end).toBeLessThan(s.endResolution + 0.05);

    // Worst overlap is mid-travel, and a single-pose probe there agrees.
    const worstAngle = Number(pair.worstPose.swing);
    expect(worstAngle).toBe(45);
    const single = await detectInterferencesForPoses(arm, { swing: worstAngle }, 0.01);
    const singleHit = single.find((p) => [p.a, p.b].sort().join() === 'bar,base');
    expect(pair.worstVolumeMm3).toBeCloseTo(singleHit!.volumeMm3, 5);
    // The witness lies on the post (world x, y in [28, 36]).
    expect(pair.witness).toBeDefined();
    expect(pair.witness![0]).toBeGreaterThan(27.9);
    expect(pair.witness![0]).toBeLessThan(36.1);
    expect(pair.witness![1]).toBeGreaterThan(27.9);
    expect(pair.witness![1]).toBeLessThan(36.1);
  }, 60_000);

  it('brackets a slider pin passing through a block in mm', async () => {
    const arm = pinSliderThroughBlock();
    // Samples 0, 20, 40, 60, 80 mm: only 40 overlaps the block.
    const swept = await checkSweptCollision(arm, { joint: 'slide', range: [0, 80, 20] });

    expect(swept.ok).toBe(false);
    expect(swept.posesSampled).toBe(5);
    const walk = swept.walks![0];
    expect(walk.joint).toBe('slide');
    expect(walk.unknown).toEqual([]);
    expect(walk.overlaps.map((p) => [p.partA, p.partB].sort().join('/'))).toEqual(['base/slider']);
    const pair = walk.overlaps[0];
    expect(pair.stretches).toHaveLength(1);
    const [s] = pair.stretches;
    expect(s.startResolution).toBeCloseTo(20 / 64, 9);
    expect(s.endResolution).toBeCloseTo(20 / 64, 9);
    expect(s.startsAtFirstSample).toBe(false);
    expect(s.endsAtLastSample).toBe(false);
    expect(s.startUnbounded).toBeUndefined();
    expect(s.endUnbounded).toBeUndefined();
    // Overlap-side ends lie inside (28, 42) mm, within one resolution of it.
    expect(s.start).toBeGreaterThan(28);
    expect(s.start - 28).toBeLessThan(s.startResolution + 0.01);
    expect(s.end).toBeLessThan(42);
    expect(42 - s.end).toBeLessThan(s.endResolution + 0.01);

    // Worst measured overlap: a single-pose probe there agrees, and the
    // witness lies in the pin/block shared region.
    const worst = Number(pair.worstPose.slide);
    expect(worst).toBeGreaterThanOrEqual(s.start);
    expect(worst).toBeLessThanOrEqual(s.end);
    const single = await detectInterferencesForPoses(arm, { slide: worst }, 0.01);
    const hit = single.find((p) => [p.a, p.b].sort().join() === 'base,slider');
    expect(pair.worstVolumeMm3).toBeCloseTo(hit!.volumeMm3, 5);
    expect(pair.worstVolumeMm3).toBeGreaterThanOrEqual(48 - 1e-6);
    const [x, y, z] = pair.witness!;
    expect(x).toBeGreaterThanOrEqual(Math.max(30, worst - 2) - 1e-6);
    expect(x).toBeLessThanOrEqual(Math.min(40, worst + 2) + 1e-6);
    expect(y).toBeGreaterThanOrEqual(3 - 1e-6);
    expect(y).toBeLessThanOrEqual(7 + 1e-6);
    expect(z).toBeGreaterThanOrEqual(8 - 1e-6);
    expect(z).toBeLessThanOrEqual(14 + 1e-6);
  }, 60_000);

  it('finds a slider collision at the upper limit of a partial final step', async () => {
    const swept = await checkSweptCollision(pinSliderThroughBlock(), { joint: 'slide', range: [0, 35, 20] });

    expect(swept.ok).toBe(false);
    expect(swept.posesSampled).toBe(3);
    expect(swept.collidingPoses).toMatchObject([
      { pose: { slide: 35 }, contacts: [{ partA: 'base', partB: 'slider' }] },
    ]);
    const walk = swept.walks![0];
    expect(walk).toMatchObject({ from: 0, to: 35, step: 20, unknown: [] });
    const [pair] = walk.overlaps;
    expect(pair.worstPose).toEqual({ slide: 35 });
    expect(pair.worstVolumeMm3).toBeCloseTo(96, 6);
    const [stretch] = pair.stretches;
    expect(stretch).toMatchObject({ end: 35, endsAtLastSample: true, endResolution: 0 });
    expect(stretch.startResolution).toBeCloseTo(15 / 64, 9);
  }, 60_000);

  it('returns a witness inside a non-convex shared overlap', async () => {
    const swept = await checkSweptCollision(plungingSquareAcrossLShapedOverlap(), {
      joint: 'plunge',
      range: [0, 1, 1],
      refineRounds: 0,
    });
    const pair = swept.walks![0].overlaps[0];

    expect(pair.worstVolumeMm3).toBeCloseTo(36, 6);
    expect(pair.overlapBounds).toMatchObject({ min: [0, 0, 1], max: [10, 10, 2] });
    expect(pair.witness).toBeDefined();
    const [x, y, z] = pair.witness!;
    const insideLPlate =
      (x >= 0 && x <= 10 && y >= 0 && y <= 2 && z >= 0 && z <= 2)
      || (x >= 0 && x <= 2 && y >= 0 && y <= 10 && z >= 0 && z <= 2);
    const insideSquare = x >= 0 && x <= 10 && y >= 0 && y <= 10 && z >= 1 && z <= 3;
    const insideSharedRegion = insideLPlate && insideSquare && z <= 2;
    expect(insideSharedRegion, `reported witness ${JSON.stringify(pair.witness)}`).toBe(true);
  }, 60_000);

  it('reports a pose whose exact check fails as unknown, never clear', async () => {
    const arm = swingingBar();
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    let call = 0;
    mocked.mockImplementation((...args) => {
      const result = actual(...args);
      call++;
      // The fourth sample (75 deg) is clear in geometry; fail its probe.
      if (call !== 4) return result;
      return { ...result, unconfirmedPairs: [{ a: 'bar', b: 'base', message: 'boolean failed' }] };
    });
    try {
      const swept = await checkSweptCollision(arm, { joint: 'swing', range: [30, 75, 15], refineRounds: 0 });
      expect(swept.ok).toBe(false);
      const walk = swept.walks![0];
      expect(walk.unknown).toEqual([
        { pose: { swing: 75 }, reason: 'exact interference check failed', pairs: [{ partA: 'bar', partB: 'base' }] },
      ]);
      const diag = swept.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
      expect(diag?.severity).toBe('error');
      expect(diag?.poseContext).toEqual({ swing: 75 });
      expect(diag?.message).toContain('1 sampled or refinement pose(s)');
      // The stretch end next to the unknown pose stays at one step.
      expect(walk.overlaps[0].stretches[0].endResolution).toBe(15);
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('does not report clearance when a mesh pair was left unchecked', async () => {
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    mocked.mockImplementation((...args) => ({
      ...actual(...args),
      uncheckedPairs: [{ a: 'bar', b: 'base', reason: 'mesh-budget' }],
      partial: true,
    }));
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [0, 15, 15] });
      expect(swept.ok).toBe(false);
      expect(swept.walks![0].unknown).toEqual([
        { pose: { swing: 0 }, reason: 'interference check failed or was unavailable', pairs: [{ partA: 'bar', partB: 'base' }] },
        { pose: { swing: 15 }, reason: 'interference check failed or was unavailable', pairs: [{ partA: 'bar', partB: 'base' }] },
      ]);
      expect(swept.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(true);
      const explicit = await checkSweptCollision(swingingBar(), { samples: [{ swing: 0 }] });
      expect(explicit.ok).toBe(false);
      expect(explicit.walks).toBeUndefined();
      const diagnostic = explicit.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
      expect(diagnostic?.message).toContain('interference check failed or was unavailable');
      expect(diagnostic?.message).toContain('bar ↔ base');
      expect(diagnostic?.message).not.toContain('result.walks');
      expect(diagnostic?.hint).toContain('when present');
      expect(diagnostic?.nextAction?.guidance).toContain('any walk unknowns');
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('keeps a measured moving collision and an unknown pair while filtering a fixed overlap', async () => {
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    let call = 0;
    mocked.mockImplementation((...args) => {
      const result = actual(...args);
      // The first pose is clear for bar/base; leave that pair unchecked there.
      if (++call !== 1) return result;
      return { ...result, uncheckedPairs: [{ a: 'bar', b: 'base', reason: 'display-mesh' }], partial: true };
    });
    try {
      const swept = await checkSweptCollision(swingingBar({ fixedClamp: true }), {
        joint: 'swing', range: [15, 30, 15], refineRounds: 0,
      });
      const walk = swept.walks![0];
      expect(swept.ok).toBe(false);
      expect(walk.fixedPairs).toBe(1);
      expect(walk.unknown).toEqual([
        { pose: { swing: 15 }, reason: 'interference check failed or was unavailable', pairs: [{ partA: 'bar', partB: 'base' }] },
      ]);
      expect(walk.overlaps.map(({ partA, partB }) => [partA, partB].sort().join('/'))).toEqual(['bar/base']);
      expect(swept.collidingPoses).toHaveLength(1);
      expect(swept.collidingPoses[0].pose).toEqual({ swing: 30 });
      expect(swept.collidingPoses[0].contacts.map(({ partA, partB }) => [partA, partB].sort().join('/'))).toEqual(['bar/base']);
      expect(swept.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(true);
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('propagates the detector’s actual mesh-budget refusal into the sweep', async () => {
    // Replace one posed body at the detector boundary with a synthetic mesh
    // just over the real budget. The detector itself is not stubbed.
    const indices = new Uint32Array((MESH_PAIR_TRIANGLE_BUDGET + 1) * 3);
    for (let i = 0; i < indices.length; i++) indices[i] = i % 3;
    const mesh = new MeshBackend(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices);
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    const refusals: string[] = [];
    mocked.mockImplementation((scene, epsilon, ignored, diagnostics) => {
      const withMesh = { ...scene, parts: scene.parts.map((part) =>
        part.name === 'bar' ? { ...part, shape: mesh } : part) };
      const result = actual(withMesh, epsilon, ignored, diagnostics);
      refusals.push(...result.uncheckedPairs.map((pair) => pair.reason));
      return result;
    });
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [0, 15, 15] });
      expect(refusals).toEqual(['mesh-budget', 'mesh-budget']);
      expect(swept.ok).toBe(false);
      expect(swept.walks![0].unknown).toHaveLength(2);
      expect(swept.walks![0].unknown.every((entry) =>
        entry.pairs?.some(({ partA, partB }) => [partA, partB].sort().join('/') === 'bar/base'),
      )).toBe(true);
      expect(swept.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(true);
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('reports an actual empty-mesh extraction failure as unknown', async () => {
    // Substitute an empty display mesh at the detector boundary; the real
    // detector must refuse the pair and the sweep must preserve that refusal.
    const mesh = new MeshBackend(new Float32Array(), new Uint32Array());
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    const refusals: string[] = [];
    mocked.mockImplementation((scene, epsilon, ignored, diagnostics) => {
      const withMesh = { ...scene, parts: scene.parts.map((part) =>
        part.name === 'bar' ? { ...part, shape: mesh } : part) };
      const result = actual(withMesh, epsilon, ignored, diagnostics);
      refusals.push(...result.uncheckedPairs.map((pair) => pair.reason));
      return result;
    });
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [0, 15, 15] });
      expect(refusals).toEqual(['display-mesh', 'display-mesh']);
      expect(swept.ok).toBe(false);
      expect(swept.walks![0].unknown).toEqual([0, 15].map((swing) => ({
        pose: { swing }, reason: 'interference check failed or was unavailable',
        pairs: [{ partA: 'base', partB: 'bar' }],
      })));
      expect(swept.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(true);
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('reports a loop-closure stop at a coarse pose as unknown', async () => {
    const originalStep = LoopContinuation.prototype.step;
    const lockupSpec = DIAGNOSTIC_REGISTRY['kinematic.loop.lockup'];
    const lockup = {
      code: 'kinematic.loop.lockup' as const,
      severity: 'error' as const,
      message: 'test loop cannot close at swing 15',
      hint: lockupSpec.hintTemplate,
      nextAction: lockupSpec.nextAction,
      source: 'local' as const,
      poseContext: { swing: 15 },
    };
    const step = vi.spyOn(LoopContinuation.prototype, 'step').mockImplementation(async function (this: LoopContinuation, poses) {
      if (poses.swing === 15) return { result: {} as never, stop: lockup };
      return originalStep.call(this, poses);
    });
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [0, 30, 15] });

      expect(swept.ok).toBe(false);
      expect(swept.walks![0].unknown).toEqual([
        { pose: { swing: 15 }, reason: 'joint closure could not reach the sampled pose' },
      ]);
      expect(swept.diagnostics.some((d) =>
        d.code === 'kinematic.collision.swept.unmeasured' && d.poseContext?.swing === 15,
      )).toBe(true);
    } finally {
      step.mockRestore();
    }
  }, 60_000);

  it('raises an unmeasured diagnostic when an exact refinement probe fails', async () => {
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    let call = 0;
    mocked.mockImplementation((...args) => {
      const result = actual(...args);
      // The first two calls are coarse poses 15 and 30; the third is 22.5.
      if (++call !== 3) return result;
      return { ...result, unconfirmedPairs: [{ a: 'bar', b: 'base', message: 'boolean failed' }] };
    });
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [15, 30, 15] });
      expect(swept.walks![0].unknown).toEqual([
        { pose: { swing: 22.5 }, reason: 'exact interference check failed', pairs: [{ partA: 'bar', partB: 'base' }] },
      ]);
      const diag = swept.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
      expect(diag?.severity).toBe('error');
      expect(diag?.poseContext).toEqual({ swing: 22.5 });
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('retains a fixed candidate when its measurement is unavailable at a refinement pose', async () => {
    const mocked = vi.mocked(interference.detectInterferences);
    const actual = mocked.getMockImplementation()!;
    let call = 0;
    mocked.mockImplementation((...args) => {
      const result = actual(...args);
      // Bar/base changes state between the two coarse poses, prompting a
      // refinement at 22.5 degrees. Only base/clamp is unavailable there.
      if (++call !== 3) return result;
      return {
        ...result,
        pairs: result.pairs.filter(({ a, b }) => [a, b].sort().join('/') !== 'base/clamp'),
        uncheckedPairs: [{ a: 'base', b: 'clamp', reason: 'display-mesh' }],
        partial: true,
      };
    });
    try {
      const swept = await checkSweptCollision(swingingBar({ fixedClamp: true }), {
        joint: 'swing', range: [15, 30, 15], refineRounds: 1,
      });
      const walk = swept.walks![0];
      expect(swept.ok).toBe(false);
      expect(walk.fixedPairs).toBe(0);
      expect(walk.unknown).toEqual([
        { pose: { swing: 22.5 }, reason: 'interference check failed or was unavailable', pairs: [{ partA: 'base', partB: 'clamp' }] },
      ]);
      expect(walk.overlaps.map(({ partA, partB }) => [partA, partB].sort().join('/')).sort())
        .toEqual(['bar/base', 'base/clamp']);
      expect(swept.collidingPoses.flatMap(({ contacts }) => contacts)
        .some(({ partA, partB }) => [partA, partB].sort().join('/') === 'base/clamp')).toBe(true);
      expect(swept.diagnostics.some((d) => d.code === 'kinematic.collision.swept.unmeasured')).toBe(true);
    } finally {
      mocked.mockImplementation(actual);
    }
  }, 60_000);

  it('raises an unmeasured diagnostic when a refinement pose cannot close', async () => {
    const originalStep = LoopContinuation.prototype.step;
    const lockupSpec = DIAGNOSTIC_REGISTRY['kinematic.loop.lockup'];
    const step = vi.spyOn(LoopContinuation.prototype, 'step').mockImplementation(async function (this: LoopContinuation, poses) {
      if (poses.swing === 22.5) return { result: {} as never, stop: {
        code: 'kinematic.loop.lockup', severity: 'error', message: 'test refinement lockup',
        hint: lockupSpec.hintTemplate, nextAction: lockupSpec.nextAction, source: 'local',
      } };
      return originalStep.call(this, poses);
    });
    try {
      const swept = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [15, 30, 15] });
      expect(swept.walks![0].unknown).toEqual([
        { pose: { swing: 22.5 }, reason: 'joint closure could not reach the refinement pose' },
      ]);
      const diag = swept.diagnostics.find((d) => d.code === 'kinematic.collision.swept.unmeasured');
      expect(diag?.severity).toBe('error');
      expect(diag?.poseContext).toEqual({ swing: 22.5 });
    } finally {
      step.mockRestore();
    }
  }, 60_000);

  it('leaves pairs that keep their relative pose to the static check', async () => {
    const swept = await checkSweptCollision(swingingBar({ fixedClamp: true }), { joint: 'swing', range: [0, 90, 15] });
    const walk = swept.walks![0];
    // base/bar and bar/clamp move; base/clamp keeps its place.
    expect(walk.movingPairs).toBe(2);
    expect(walk.fixedPairs).toBe(1);
    expect(walk.overlaps.map((p) => [p.partA, p.partB].sort().join('/'))).toEqual(['bar/base']);
    expect(walk.clearNote).toContain('1 structurally fixed pair(s) keep their relative pose');
    // Same refinement as without the clamp: the fixed overlap adds no bisection.
    const plain = await checkSweptCollision(swingingBar(), { joint: 'swing', range: [0, 90, 15] });
    expect(walk.refinementSamples).toBe(plain.walks![0].refinementSamples);
    expect(walk.overlaps[0].stretches).toEqual(plain.walks![0].overlaps[0].stretches);
    // The per-pose list contains the moving bar/base overlap, not the
    // stationary base/clamp overlap handled by the static interference check.
    expect(swept.collidingPoses).toHaveLength(3);
    expect(swept.collidingPoses.every((pose) => pose.contacts.every((contact) =>
      [contact.partA, contact.partB].sort().join('/') === 'bar/base',
    ))).toBe(true);
  }, 60_000);

  it('does not fail a sweep only because a fixed pair overlaps', async () => {
    const arm = swingingBar({ fixedClamp: true });
    const staticHits = await detectInterferencesForPoses(arm, { swing: 0 }, 0.01);
    expect(staticHits.some((pair) => [pair.a, pair.b].sort().join('/') === 'base/clamp')).toBe(true);

    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [0, 15, 15] });
    const walk = swept.walks![0];

    expect(walk.fixedPairs).toBe(1);
    expect(walk.overlaps).toEqual([]);
    expect(walk.clearNote).toContain('Pairs neither listed in overlaps nor assigned to the static interference check');
    expect(swept.collidingPoses).toEqual([]);
    expect(swept.ok).toBe(true);
    expect(swept.diagnostics.some((diagnostic) => diagnostic.code === 'kinematic.collision.swept')).toBe(false);

    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 0 }, { swing: 15 }] });
    expect(explicit.walks).toBeUndefined();
    expect(explicit.collidingPoses).toHaveLength(2);
    expect(explicit.collidingPoses.every((pose) => pose.contacts.some((contact) =>
      [contact.partA, contact.partB].sort().join('/') === 'base/clamp',
    ))).toBe(true);
  }, 60_000);

  it('leaves a fastened overlap to the static check even when both parts move in world space', async () => {
    const arm = swingingBar({ fixedFollower: true });
    const start = await solveMates(arm, { swing: 0 });
    const end = await solveMates(arm, { swing: 15 });
    const startMatrix = new Float64Array(16);
    const endMatrix = new Float64Array(16);
    start.poses.get('follower')!.writeTo(startMatrix);
    end.poses.get('follower')!.writeTo(endMatrix);
    expect([...endMatrix]).not.toEqual([...startMatrix]);

    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 0 }, { swing: 15 }] });
    expect(explicit.collidingPoses).toHaveLength(2);
    expect(explicit.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'bar/follower',
    ))).toBe(true);

    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [0, 15, 15] });
    expect(swept.ok).toBe(true);
    expect(swept.collidingPoses).toEqual([]);
    expect(swept.walks![0].fixedPairs).toBe(1);
  }, 60_000);

  it('measures overlapping bar poses at both ends of a full turn', async () => {
    const arm = swingingBar({ limitsDeg: [0, 450] });
    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses.map((entry) => entry.pose.swing)).toEqual([45, 405]);
    const reverse = await checkSweptCollision(arm, { samples: [{ swing: 405 }, { swing: 45 }] });
    expect(reverse.collidingPoses.map((entry) => entry.pose.swing)).toEqual([405, 45]);
  }, 60_000);

  it('retains a fastened follower collision with the base across a full turn', async () => {
    const arm = swingingBar({ limitsDeg: [0, 450], fixedFollower: true, followerAtPost: true });
    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses.map(({ pose }) => pose.swing)).toEqual([45, 405]);
    expect(explicit.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'base/follower',
    ))).toBe(true);
    expect(explicit.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'bar/follower',
    ))).toBe(true);
    // The pair is not directly connected by the swept joint: the follower
    // moves with the bar through a separate fastened mate.
    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [45, 405, 360] });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses).toHaveLength(2);
    expect(swept.walks![0].fixedPairs).toBe(1);
    expect(swept.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'base/follower',
    ))).toBe(true);
    expect(swept.collidingPoses.every(({ contacts }) => contacts.every(({ partA, partB }) =>
      [partA, partB].sort().join('/') !== 'bar/follower',
    ))).toBe(true);
  }, 60_000);

  it('retains an aliased collision of a connect-placed follower and the base', async () => {
    const arm = swingingBar({ limitsDeg: [0, 450], connectedFollower: true });
    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses).toHaveLength(2);
    expect(explicit.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'base/connected',
    ))).toBe(true);
    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [45, 405, 360] });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses).toHaveLength(2);
    expect(swept.collidingPoses.every(({ contacts }) => contacts.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'base/connected',
    ))).toBe(true);
  }, 60_000);

  // #1965: equal sampled transforms do not prove a pair is stationary.
  it('reports an overlapping moving pair when a full turn returns to the same pose', async () => {
    const swept = await checkSweptCollision(swingingBar({ limitsDeg: [0, 450] }), {
      joint: 'swing', range: [45, 405, 360],
    });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses.map((entry) => entry.pose.swing)).toEqual([45, 405]);
    expect(swept.walks![0].overlaps).toHaveLength(1);
  }, 60_000);

  it('reports the measured overlap when the full turn is swept in reverse', async () => {
    const swept = await checkSweptCollision(swingingBar({ limitsDeg: [0, 450] }), {
      joint: 'swing', range: [405, 45, -360],
    });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses.map((entry) => entry.pose.swing)).toEqual([405, 45]);
  }, 60_000);

  it('measures both full-turn endpoint overlaps in a joint tree', async () => {
    const explicit = await checkSweptCollision(swingingJointTree(), { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses.map((entry) => entry.pose.swing)).toEqual([45, 405]);
  }, 60_000);

  it('reports both full-turn endpoint overlaps in a joint tree range', async () => {
    const swept = await checkSweptCollision(swingingJointTree(), { joint: 'swing', range: [45, 405, 360] });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses.map((entry) => entry.pose.swing)).toEqual([45, 405]);
  }, 60_000);

  it('retains the moving joint-tree collision while excluding an overlapping fixed root', async () => {
    const arm = swingingJointTree(true);
    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses.map(({ contacts }) => contacts.map(({ partA, partB }) =>
      [partA, partB].sort().join('/')).sort())).toEqual([
      ['bar/base', 'base/clamp'],
      ['bar/base', 'base/clamp'],
    ]);

    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [45, 405, 360] });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses.map(({ pose, contacts }) => ({
      angle: pose.swing,
      pairs: contacts.map(({ partA, partB }) => [partA, partB].sort().join('/')).sort(),
    }))).toEqual([
      { angle: 45, pairs: ['bar/base'] },
      { angle: 405, pairs: ['bar/base'] },
    ]);
    expect(swept.walks![0].fixedPairs).toBe(1);
  }, 60_000);

  it('measures a coupled bar overlap at both ends and the midpoint of two turns', async () => {
    const arm = swingingBar({ limitsDeg: [0, 810], coupled: true });
    const explicit = await checkSweptCollision(arm, { samples: [11.25, 56.25, 101.25, 146.25, 191.25].map((drive) => ({ drive })) });
    expect(explicit.collidingPoses.map((entry) => entry.pose.drive)).toEqual([11.25, 101.25, 191.25]);
    expect(explicit.collidingPoses.every((entry) => entry.contacts.some((contact) =>
      [contact.partA, contact.partB].sort().join('/') === 'bar/base',
    ))).toBe(true);
  }, 60_000);

  it('reports a coupled moving pair even when both ends and midpoint alias', async () => {
    const arm = swingingBar({ limitsDeg: [0, 810], coupled: true });
    const swept = await checkSweptCollision(arm, { joint: 'drive', range: [11.25, 191.25, 180] });
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses.map((entry) => entry.pose.drive)).toEqual([11.25, 191.25]);
    expect(swept.walks![0].overlaps.some((pair) => [pair.partA, pair.partB].sort().join('/') === 'bar/base')).toBe(true);
  }, 60_000);

  it('retains coupled contacts at the density warning threshold', async () => {
    const arm = swingingBar({ limitsDeg: [0, 13050], coupled: true, couplingRatio: 36, driveLimit: 400 });
    const explicit = await checkSweptCollision(arm, { samples: [{ drive: 1.25 }, { drive: 361.25 }] });
    expect(explicit.collidingPoses.map(({ pose }) => pose.drive)).toEqual([1.25, 361.25]);

    const swept = await checkSweptCollision(arm, { joint: 'drive', range: [1.25, 361.25, 10] });
    expect(swept.posesSampled).toBe(37);
    expect(swept.diagnostics.some(({ code }) => code === 'kinematic.collision.swept.sample-density-warning')).toBe(false);
    expect(swept.ok).toBe(false);
    expect(swept.collidingPoses).toHaveLength(37);
    expect(swept.walks![0].overlaps.some(({ partA, partB }) =>
      [partA, partB].sort().join('/') === 'bar/base',
    )).toBe(true);
  }, 60_000);

  it('measures both the moving and fixed overlaps in the full-turn fixture', async () => {
    const arm = swingingBar({ limitsDeg: [0, 450], fixedClamp: true });
    const explicit = await checkSweptCollision(arm, { samples: [{ swing: 45 }, { swing: 405 }] });
    expect(explicit.collidingPoses.map(({ contacts }) => contacts.map(({ partA, partB }) =>
      [partA, partB].sort().join('/')).sort())).toEqual([
      ['bar/base', 'base/clamp'],
      ['bar/base', 'base/clamp'],
    ]);
  }, 60_000);

  it('retains the aliased moving overlap while excluding the fixed overlap', async () => {
    const arm = swingingBar({ limitsDeg: [0, 450], fixedClamp: true });
    const swept = await checkSweptCollision(arm, { joint: 'swing', range: [45, 405, 360] });
    expect(swept.collidingPoses.map(({ pose, contacts }) => ({
      angle: pose.swing,
      pairs: contacts.map(({ partA, partB }) => [partA, partB].sort().join('/')).sort(),
    }))).toEqual([
      { angle: 45, pairs: ['bar/base'] },
      { angle: 405, pairs: ['bar/base'] },
    ]);
    expect(swept.walks![0].fixedPairs).toBe(1);
    expect(swept.ok).toBe(false);
  }, 60_000);

  it("reports an overlap found only by another pair's refinement step", async () => {
    const swept = await checkSweptCollision(swingingBar({ stopPin: true }), { joint: 'swing', range: [0, 90, 15] });
    const walk = swept.walks![0];
    const byPair = new Map(walk.overlaps.map((p) => [[p.partA, p.partB].sort().join('/'), p]));
    expect([...byPair.keys()].sort()).toEqual(['bar/base', 'bar/pin']);
    // bar/pin is clear at samples 15 and 30; bisecting bar/base at 22.5 hits it.
    const pin = byPair.get('bar/pin')!;
    expect(pin.worstPose.swing).toBe(22.5);
    expect(swept.collidingPoses).toContainEqual({
      pose: { swing: 22.5 },
      contacts: [{ partA: pin.partA, partB: pin.partB, volumeMm3: pin.worstVolumeMm3 }],
    });
    expect(pin.stretches).toHaveLength(1);
    const [s] = pin.stretches;
    expect(s.start).toBe(22.5);
    expect(s.startResolution).toBe(7.5);
    expect(s.end).toBeGreaterThan(22.5);
    expect(s.end + s.endResolution).toBeLessThanOrEqual(30);
    expect(s.startsAtFirstSample).toBe(false);
    expect(s.endsAtLastSample).toBe(false);
  }, 60_000);

  it('does not refine an explicit pose list', async () => {
    const swept = await checkSweptCollision(swingingBar(), { samples: [{ swing: 0 }, { swing: 45 }] });
    expect(swept.walks).toBeUndefined();
    expect(swept.collidingPoses.map((p) => p.pose.swing)).toEqual([45]);
  }, 60_000);
});
