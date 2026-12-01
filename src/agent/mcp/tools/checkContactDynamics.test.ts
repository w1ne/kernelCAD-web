// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { describe, expect, it } from 'vitest';
import { callMcpTool } from '../toolRegistry';
import { parseContactDynamicsToolInput } from './contactDynamicsInput';
import type { CheckContactDynamicsOutput } from './checkContactDynamics';

const code = `
const arm = assembly('contact-rig');
const axis = (p, a) => ({ type: 'axis', origin: { kind: 'vec3', value: p }, axis: a });
const base = box(120, 100, 6, true).translate(30, 0, -20);
const driver = box(80, 8, 8, true).translate(40, 0, 0);
const follower = box(24, 8, 16, true);
arm.part('base', base)
  .connector('drive', axis([0, 0, 0], [0, 0, 1]))
  .connector('guide', axis([60, 18, 0], [0, 1, 0]));
arm.part('driver', driver, { massKg: 0.02 })
  .collision([driver]).connector('drive', axis([0, 0, 0], [0, 0, 1]));
arm.part('follower', follower, { massKg: 0.02 })
  .collision([follower]).connector('guide', axis([0, 0, 0], [0, 1, 0]));
arm.mate('drive', 'base.drive', 'driver.drive', 'revolute', { dampingNmmsPerDeg: 0.0174533 });
arm.mate('passive', 'base.guide', 'follower.guide', 'prismatic', { stiffnessNPerMm: 0.01, dampingNsPerMm: 0.00001 });
return arm.model();
`;
const directlyMatedContactCode = `
const arm = assembly('directly-mated-contact');
const axis = (origin, direction) => ({ type: 'axis', origin: { kind: 'vec3', value: origin }, axis: direction });
const base = box(30, 30, 10, true);
const slider = box(8, 8, 8, true);
arm.part('Base', base).collision([base]).connector('rail', axis([0, 0, 0], [1, 0, 0]));
arm.part('Slider', slider).collision([slider]).connector('rail', axis([0, 0, 0], [1, 0, 0]));
arm.mate('travel', 'Base.rail', 'Slider.rail', 'prismatic', { limitsMm: [0, 12] });
return arm.model();
`;
const dynamics = {
    steps: 1000, dt_seconds: 0.0005, efforts: { drive: 0.01 },
    contact_model: { friction: [1, 0.005, 0.0001], solref: [0.002, 1], solimp: [0.99, 0.999, 0.001] },
    pairs: [{ bodies: ['driver', 'follower'], min_episodes: 1, max_penetration_mm: 1 }],
};

describe('CAD contact dynamics MCP path', () => {
    it('rejects invalid dynamics before evaluating CAD', async () => {
        const result = await callMcpTool('verify', { check: 'physics', code: 'throw new Error("must not evaluate")',
            dynamics: { ...dynamics, dt_seconds: 0 } }) as CheckContactDynamicsOutput;
        expect(result.ok).toBe(false);
        expect(result).toMatchObject({ mode: 'contact-dynamics', error: expect.stringContaining('timestep') });
    });

    it.each([
        { field: 'contactModel', input: { ...dynamics, contact_model: undefined, contactModel: dynamics.contact_model } },
        { field: 'maxNormalForceN', input: { ...dynamics, pairs: [{ ...dynamics.pairs[0], maxNormalForceN: 0 }] } },
        { field: 'solreff', input: { ...dynamics, contact_model: { ...dynamics.contact_model, solreff: [0.002, 1] } } },
        { field: 'minCycles', input: { ...dynamics,
            pairs: [...dynamics.pairs, { ...dynamics.pairs[0], bodies: ['driver', 'other'] }],
            sequence: { order: [0, 1], min_cycles: 1, minCycles: 2 },
        } },
    ])('rejects unknown $field before evaluating CAD', async ({ field, input }) => {
        const result = await callMcpTool('verify', { check: 'physics', code: 'throw new Error("must not evaluate")',
            dynamics: input }) as CheckContactDynamicsOutput;
        expect(result).toMatchObject({ ok: false, mode: 'contact-dynamics',
            error: expect.stringContaining(`"${field}"`) });
    });

    it('preserves arbitrary effort names and recognized optional load limits', () => {
        const efforts = { 'wheel / drive': 0.01, 'follower.rod': 0 };
        const parsed = parseContactDynamicsToolInput({ ...dynamics, efforts,
            pairs: [{ ...dynamics.pairs[0], max_normal_force_n: 0, min_normal_force_n: 0 }],
        });
        expect(parsed.efforts).toEqual(efforts);
        expect(parsed.pairs[0]).toMatchObject({ maxNormalForceN: 0, minNormalForceN: 0 });
        expect(parsed.contactModel).toEqual(dynamics.contact_model);
    });

    it('runs native contact dynamics through the registry with arbitrary declared effort names', async () => {
        const namedCode = code.replace("arm.mate('drive',", "arm.mate('wheel / drive',")
            .replace("arm.mate('passive',", "arm.mate('follower.rod',");
        const study = { ...dynamics, efforts: { 'wheel / drive': 0.01, 'follower.rod': 0 } };
        const original = structuredClone(study);
        const result = await callMcpTool('verify', { check: 'physics', code: namedCode, dynamics: study }) as CheckContactDynamicsOutput;
        expect(study).toEqual(original);
        expect(result.ok).toBe(true);
        if (!('pairs' in result)) throw new Error(JSON.stringify(result));
        expect(result.pairs[0].peakNormalForceN).toBeGreaterThan(0.01);
        expect(result.finalJoints.find(j => j.kind === 'slide')?.appliedEffort).toBe(0);
        expect(Math.abs(result.finalJoints.find(j => j.kind === 'slide')!.position)).toBeGreaterThan(0.001);
    }, 60000);

    it('fails closed with a domain diagnostic for a requested pair excluded by a direct mate', async () => {
        const result = await callMcpTool('verify', { check: 'physics', code: directlyMatedContactCode,
            dynamics: { steps: 2, dt_seconds: 0.002, efforts: { travel: 1 },
                pairs: [{ bodies: ['Slider', 'Base'], min_episodes: 1, max_penetration_mm: 1 }] } }) as CheckContactDynamicsOutput;
        expect(result).toMatchObject({ ok: false, source: 'local', mode: 'contact-dynamics',
            errorCode: 'mechanism.contact-pair-excluded',
            error: "Requested contact pair 'Slider' / 'Base' is excluded by the mate contact policy, so its contact cannot be measured." });
    }, 60000);
});
