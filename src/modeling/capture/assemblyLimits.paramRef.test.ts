// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { describe, expect, it } from 'vitest';
import { CaptureSession } from './captureSession';
import { createModelingApi } from '../api';
import { buildPoseEnvelopeSamples } from '../mates/poseEnvelope';
import { initOcct } from '../../kernel/backends/occt/occtBackend';
import { resolveParams } from '../../shared/runtime/resolveParams';
import { assemblyToMjcf } from '../runtime/mjcfExport';
import { solveMates } from '../mates/solver';

function makeRig() {
  const session = new CaptureSession();
  const kcad = createModelingApi({ session });
  const travelSpan = kcad.param('travelSpan', 12, { min: 4, max: 24, unit: 'mm' });
  const swingLimit = kcad.param('swingLimit', 90, { min: 45, max: 120, unit: 'deg' });
  const axis = (origin: [number, number, number]) => ({
    type: 'axis' as const, origin: { kind: 'vec3' as const, value: origin }, axis: [1, 0, 0] as [number, number, number],
  });
  const arm = kcad.assembly('parametric-limit-rig');
  arm.part('base', kcad.box(30, 30, 10, true))
    .connector('rail', axis([0, 0, 0]))
    .connector('pivot', axis([0, 0, 5]));
  arm.part('slider', kcad.box(8, 8, 8, true)).connector('rail', axis([0, 0, 0]));
  arm.part('lid', kcad.box(12, 12, 4, true)).connector('pivot', axis([0, 0, 0]));
  arm.mate('travel', 'base.rail', 'slider.rail', 'prismatic', { limitsMm: [0, travelSpan] });
  arm.mate('swing', 'base.pivot', 'lid.pivot', 'revolute', {
    limitsDeg: [swingLimit.negate(), swingLimit],
  });
  return { arm, session };
}

describe('parametric assembly mate limits', () => {
  it('resolves current limits through mate kinematics, pose-envelope sampling, and Studio metadata updates', async () => {
    const { arm, session } = makeRig();
    expect(arm.__mates()).toMatchObject([
      { name: 'travel', limitsMm: [0, 12] },
      { name: 'swing', limitsDeg: [-90, 90] },
    ]);

    const metadata = arm.__buildMateMetadata();
    expect(metadata?.mates[0]?.limitsMm?.[1]).toMatchObject({ paramRef: 'travelSpan' });

    session.paramTable.set('travelSpan', 18);
    session.paramTable.set('swingLimit', 120);
    expect(arm.__mates()).toMatchObject([
      { name: 'travel', limitsMm: [0, 18] },
      { name: 'swing', limitsDeg: [-120, 120] },
    ]);
    const samples = buildPoseEnvelopeSamples(arm);
    expect(samples.find(sample => sample.name === 'travel:max')?.poses).toEqual({ travel: 18 });
    expect(samples.find(sample => sample.name === 'swing:max')?.poses).toEqual({ swing: 120 });

    const kinematics = await solveMates(arm, { travel: 18, swing: 120 });
    expect(kinematics.status).toBe('solved');
    expect(kinematics.poses.has('slider')).toBe(true);

    const studioMetadata = resolveParams(metadata, session.paramTable);
    expect(studioMetadata?.mates[0]?.limitsMm?.[1]?.evaluated).toBe(18);
    expect(studioMetadata?.mates[1]?.limitsDeg?.[0]?.evaluated).toBe(-120);

    const scene = await arm.solvedModel({ travel: 18, swing: 120 }, { validate: 'off' });
    expect(scene.mates).toMatchObject([
      { name: 'travel', limitsMm: [0, 18] },
      { name: 'swing', limitsDeg: [-120, 120] },
    ]);
  });

  it('exports edited parametric limits in MJCF after a Studio parameter update', async () => {
    await initOcct();
    const { arm, session } = makeRig();
    session.paramTable.set('travelSpan', 18);
    session.paramTable.set('swingLimit', 120);
    const { mjcf } = await assemblyToMjcf(arm);
    expect(mjcf).toMatch(/<joint name="travel"[^>]*range="0 0\.018000"/);
    expect(mjcf).toMatch(/<joint name="swing"[^>]*range="-2\.094395 2\.094395"/);
  }, 60000);
});
