// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadMujocoSession } from './mujocoSession';
import { createMujocoSession } from './mujocoSessionCore';
import { readCompiledJointLimitFlags } from './mujocoJointLimits';

const BODIES = ['floating', 'off', 'on', 'automatic', 'inherited'];
const NAMES = BODIES.slice(1);
const JOINTS = NAMES.map((name) => ({ mjcfName: name, mateName: `mate_${name}` }));

function modelXml(disableGlobalLimits = false): string {
    return `<mujoco><compiler angle="radian"/>
      <option gravity="0 0 0">${disableGlobalLimits ? '<flag limit="disable"/>' : ''}</option>
      <default><default class="no_limits"><joint limited="false"/></default></default>
      <worldbody>
        <body name="floating" pos="-2 0 0"><freejoint/><geom type="sphere" size=".1" mass="1"/></body>
        ${NAMES.map((name, i) => `<body name="${name}" pos="${i} 0 0">
          <joint name="${name}" type="hinge" range="-0.25 0.25" ${['limited="false"', 'limited="true"', '', 'class="no_limits"'][i]}/>
          <geom type="sphere" size=".1" mass="1"/>
        </body>`).join('')}
      </worldbody></mujoco>`;
}

describe('compiled MuJoCo joint limits (real WASM)', () => {
    it('reports the compiled flags for disabled, enabled, auto and inherited joints with identical ranges', async () => {
        const session = await loadMujocoSession(modelXml(), BODIES, JOINTS);
        try {
            const joints = session.compiledJointStates();
            expect(session.njnt).toBe(5); // Includes the preceding free joint.
            expect(joints.map(({ name, mate, qposAdr, limited, range }) => ({ name, mate, qposAdr, limited, range })))
                .toEqual(NAMES.map((name, i) => ({ name, mate: `mate_${name}`, qposAdr: 7 + i, limited: [false, true, true, false][i], range: [-0.25, 0.25] })));
            const pose = [...session.getQpos()];
            for (const joint of joints) pose[joint.qposAdr] = 0.5;
            session.setPose(pose);
            session.stepFixed(100, 0.001);
            const after = session.compiledJointStates();
            expect(after.map((joint) => joint.limited)).toEqual([false, true, true, false]);
            expect(after[0].qpos).toBeCloseTo(0.5, 12);
            expect(after[3].qpos).toBeCloseTo(0.5, 12);
            expect(after[1].qpos).toBeLessThan(0.35);
            expect(after[2].qpos).toBeLessThan(0.35);
        } finally {
            session.dispose();
        }
    });

    it('keeps per-joint metadata separate from globally disabled limit constraints', async () => {
        const session = await loadMujocoSession(modelXml(true), BODIES, JOINTS);
        try {
            const joints = session.compiledJointStates();
            expect(joints.map((joint) => joint.limited)).toEqual([false, true, true, false]);
            const pose = [...session.getQpos()];
            for (const joint of joints) pose[joint.qposAdr] = 0.5;
            session.setPose(pose);
            session.stepFixed(100, 0.001);
            expect(session.compiledJointStates().map((joint) => joint.qpos)).toEqual([0.5, 0.5, 0.5, 0.5]);
        } finally {
            session.dispose();
        }
    });
});

describe('compiled limit inspection fallback', () => {
    let mujoco: any;
    beforeAll(async () => {
        const directory = dirname(createRequire(import.meta.url).resolve('@mujoco/mujoco'));
        const specifier = '@mujoco/mujoco';
        mujoco = await (await import(specifier)).default({
            wasmBinary: await readFile(join(directory, 'mujoco.wasm')),
            print: () => undefined, printErr: () => undefined,
        });
    });

    it('inspects once per compiled model while each position observation stays live', () => {
        let prints = 0;
        const api = Object.create(mujoco);
        api.mj_printModel = (model: unknown, filename: string) => {
            prints++;
            mujoco.mj_printModel(model, filename);
        };
        const first = createMujocoSession(api, modelXml(), BODIES, JOINTS);
        const second = createMujocoSession(api, modelXml(), BODIES, JOINTS);
        try {
            expect(prints).toBe(0);
            expect(first.compiledJointStates()[0].limited).toBe(false);
            expect(prints).toBe(1);
            const pose = [...first.getQpos()];
            pose[7] = 0.45;
            first.setPose(pose);
            first.stepFixed(2, 0.001);
            expect(first.compiledJointStates()[0]).toMatchObject({ limited: false, qpos: 0.45 });
            expect(first.timeSeconds).toBeCloseTo(0.002, 12);
            expect(prints).toBe(1);
            expect(second.compiledJointStates()[0]).toMatchObject({ limited: false, qpos: 0 });
            expect(prints).toBe(2);
        } finally {
            first.dispose();
            second.dispose();
        }
    });

    it.each(['NaN', 'Infinity', 'unknown', '2'])('rejects %s instead of guessing from a retained range and removes the VFS file', (badFlag) => {
        const model = mujoco.MjModel.from_xml_string(modelXml());
        let filename = '';
        try {
            const flags = { get jnt_limited(): never { throw new Error('bool view unavailable'); } };
            const api = {
                FS: mujoco.FS,
                mj_printModel: (_model: unknown, path: string) => {
                    filename = path;
                    mujoco.mj_printModel(model, path);
                    const text = mujoco.FS.readFile(path, { encoding: 'utf8' }) as string;
                    mujoco.FS.writeFile(path, text.replace(/(jnt_limited\s+)[01]/, `$1${badFlag}`));
                },
            };
            expect(() => readCompiledJointLimitFlags(api, flags, Number(model.njnt))).toThrow(/invalid/);
            expect(filename).not.toBe('');
            expect(mujoco.FS.analyzePath(filename).exists).toBe(false);
        } finally {
            model.delete();
        }
    });

    it('rejects an incomplete official dump and cleans it up', () => {
        const model = mujoco.MjModel.from_xml_string(modelXml());
        let filename = '';
        try {
            const flags = { get jnt_limited(): never { throw new Error('bool view unavailable'); } };
            const api = {
                FS: mujoco.FS,
                mj_printModel: (_model: unknown, path: string) => {
                    filename = path;
                    mujoco.mj_printModel(model, path);
                    const text = mujoco.FS.readFile(path, { encoding: 'utf8' }) as string;
                    mujoco.FS.writeFile(path, text.replace(/^\s+jnt_limited\s+[01]\s*$/m, ''));
                },
            };
            expect(() => readCompiledJointLimitFlags(api, flags, Number(model.njnt))).toThrow(/incomplete/);
            expect(mujoco.FS.analyzePath(filename).exists).toBe(false);
        } finally {
            model.delete();
        }
    });

    it('fails explicitly when neither supported inspection route exists', () => {
        const flags = { get jnt_limited(): never { throw new Error('bool view unavailable'); } };
        expect(() => readCompiledJointLimitFlags({}, flags, 1)).toThrow(/unavailable/);
    });

    it('validates a supported direct compiled flag view without a dump', () => {
        expect(readCompiledJointLimitFlags({}, { jnt_limited: [0, true, 1, false] }, 4)).toEqual([false, true, true, false]);
        expect(() => readCompiledJointLimitFlags({}, { jnt_limited: [1, NaN] }, 2)).toThrow(/not boolean/);
        expect(() => readCompiledJointLimitFlags({}, { jnt_limited: [1] }, 2)).toThrow(/count mismatch/);
    });
});
